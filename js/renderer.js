/* =========================================================
   NEON DISTRICT — world renderer (core + streets)
   ========================================================= */
(function () {
  'use strict';
  const NH = window.NH;
  const U = NH.util;
  const TAU = U.TAU;
  const METERS = 18;

  const hash01 = (n) => {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  function roundRect(ctx, x, y, w, h, r) {
    const rr = typeof r === 'number' ? Math.min(r, w / 2, h / 2) : r;
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  class Renderer {
    constructor(world) {
      this.world = world;
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas.getContext('2d', { alpha: false });
      this.gauge = document.getElementById('gauge');
      this.gaugeCtx = this.gauge.getContext('2d');
      this.minimap = document.getElementById('minimap');
      this.minimapCtx = this.minimap.getContext('2d');
      this.w = 0;
      this.h = 0;
      this.dpr = 1;
      this.time = 0;
      this.rain = [];
      this.glowCache = new Map();
      this.viewRadius = 1000;
      this.cam = { x: 2400, y: 2700, rotation: 0, zoom: 1, shakeX: 0, shakeY: 0 };
      this.patterns = this.makePatterns();
      this.headlight = this.makeHeadlightSprite('rgba(224, 249, 255, 0.55)');
      this.headlightWarm = this.makeHeadlightSprite('rgba(255, 197, 119, 0.32)');
      this.roadRanges = this.makeRoadRanges();
      this.routePath = this.makeRoutePath();
      this.mapBase = null;
      this.resize();
      this.initRain();
      this.buildMinimapBase();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w * h * dpr * dpr > 6.2e6) dpr = Math.max(1, Math.sqrt(6.2e6 / (w * h)));
      if (w === this.w && h === this.h && dpr === this.dpr) return;
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      // The CSS already sizes the canvas to the viewport; don't pin inline
      // dimensions or a transient layout size would letterbox the scene.
      if (this.rain.length) this.initRain();
    }

    makePatterns() {
      const rng = U.mulberry32(512492);
      const asphalt = document.createElement('canvas');
      asphalt.width = asphalt.height = 256;
      let c = asphalt.getContext('2d');
      c.fillStyle = '#161b20';
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2600; i++) {
        const v = 12 + Math.floor(rng() * 28);
        c.fillStyle = `rgba(${v},${v + 3},${v + 6},${0.15 + rng() * 0.3})`;
        c.fillRect(rng() * 256, rng() * 256, 1 + rng() * 1.5, 1 + rng() * 1.5);
      }
      c.strokeStyle = 'rgba(4,7,9,0.16)';
      c.lineWidth = 1;
      for (let i = 0; i < 5; i++) {
        c.beginPath();
        let x = rng() * 256, y = rng() * 256;
        c.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (rng() - 0.5) * 38;
          y += 8 + rng() * 22;
          c.lineTo(x, y);
        }
        c.stroke();
      }
      const pavement = document.createElement('canvas');
      pavement.width = pavement.height = 128;
      c = pavement.getContext('2d');
      c.fillStyle = '#11171c';
      c.fillRect(0, 0, 128, 128);
      c.strokeStyle = 'rgba(43,55,63,0.42)';
      c.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        c.beginPath();
        c.moveTo(i * 32, 0);
        c.lineTo(i * 32, 128);
        c.moveTo(0, i * 32);
        c.lineTo(128, i * 32);
        c.stroke();
      }
      for (let i = 0; i < 850; i++) {
        const v = 16 + Math.floor(rng() * 20);
        c.fillStyle = `rgba(${v},${v + 4},${v + 7},${0.14 + rng() * 0.2})`;
        c.fillRect(rng() * 128, rng() * 128, 1, 1);
      }
      return {
        asphalt: this.ctx.createPattern(asphalt, 'repeat'),
        pavement: this.ctx.createPattern(pavement, 'repeat')
      };
    }

    makeHeadlightSprite(color) {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 200;
      const x = c.getContext('2d');
      x.globalCompositeOperation = 'lighter';
      const grad = x.createLinearGradient(0, 100, 320, 100);
      grad.addColorStop(0, color);
      grad.addColorStop(0.18, color.replace(/[\d.]+\)$/, '0.18)'));
      grad.addColorStop(0.62, color.replace(/[\d.]+\)$/, '0.055)'));
      grad.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
      x.fillStyle = grad;
      x.beginPath();
      x.moveTo(2, 82);
      x.lineTo(318, 0);
      x.lineTo(318, 200);
      x.lineTo(2, 118);
      x.closePath();
      x.fill();
      const core = x.createRadialGradient(12, 100, 0, 12, 100, 45);
      core.addColorStop(0, 'rgba(255,255,255,0.75)');
      core.addColorStop(0.25, color);
      core.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = core;
      x.fillRect(0, 50, 60, 100);
      return c;
    }

    makeRoadRanges() {
      const { grid, roadHalf } = NH.CONFIG;
      const b = this.world.bounds;
      const min = b.x, max = b.x + b.w;
      const ranges = [];
      let start = min;
      for (const g of grid) {
        const end = g - roadHalf;
        if (end - start > 8) ranges.push([start, end]);
        start = g + roadHalf;
      }
      if (max - start > 8) ranges.push([start, max]);
      return ranges;
    }

    makeRoutePath() {
      const p = new Path2D();
      const pts = this.world.route.points;
      if (!pts.length) return p;
      p.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) p.lineTo(pts[i].x, pts[i].y);
      p.closePath();
      return p;
    }

    getGlow(color) {
      let sprite = this.glowCache.get(color);
      if (sprite) return sprite;
      const size = 128;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const x = c.getContext('2d');
      const grad = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, U.rgba(color, 0.9));
      grad.addColorStop(0.16, U.rgba(color, 0.48));
      grad.addColorStop(0.48, U.rgba(color, 0.13));
      grad.addColorStop(1, U.rgba(color, 0));
      x.fillStyle = grad;
      x.fillRect(0, 0, size, size);
      this.glowCache.set(color, c);
      return c;
    }

    drawGlow(ctx, x, y, radius, color, alpha = 1, stretchY = 1, stretchX = 1) {
      const sprite = this.getGlow(color);
      const oldAlpha = ctx.globalAlpha;
      ctx.globalAlpha = oldAlpha * alpha;
      const w = radius * 2 * stretchX;
      const h = radius * 2 * stretchY;
      ctx.drawImage(sprite, x - w / 2, y - h / 2, w, h);
      ctx.globalAlpha = oldAlpha;
    }

    visible(x, y, pad = 0) {
      const dx = x - this.cam.x;
      const dy = y - this.cam.y;
      const r = this.viewRadius + pad;
      return dx * dx + dy * dy < r * r;
    }

    visibleRect(x, y, w, h) {
      const dx = Math.abs(x + w / 2 - this.cam.x) - w / 2;
      const dy = Math.abs(y + h / 2 - this.cam.y) - h / 2;
      const r = this.viewRadius + Math.max(w, h) * 0.4;
      return dx * dx + dy * dy < r * r;
    }

    render(game, dt) {
      this.resize();
      this.time = game.time;
      const ctx = this.ctx;
      const cam = game.camera;
      this.cam = cam;
      this.viewRadius = Math.hypot(this.w / 2, this.h / 2) / Math.max(0.55, cam.zoom) + 130;

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = '#02050a';
      ctx.fillRect(0, 0, this.w, this.h);

      ctx.save();
      ctx.translate(this.w / 2 + (cam.shakeX || 0), this.h / 2 + (cam.shakeY || 0));
      ctx.scale(cam.zoom, cam.zoom);
      ctx.rotate(cam.rotation);
      ctx.translate(-cam.x, -cam.y);

      this.drawCityBase(ctx, game);
      this.drawRoadMarks(ctx, game);
      this.drawPuddles(ctx);
      if (game.state !== 'menu') this.drawRoutePath(ctx, game);
      this.drawStartLine(ctx, game);
      if (game.state !== 'menu') this.drawCheckpointGates(ctx, game);
      this.drawLightPools(ctx);
      this.drawBuildingShadows(ctx);
      this.drawBuildings(ctx);
      this.drawStreetFurniture(ctx, game);
      this.drawSkidMarks(ctx, game);
      this.drawVehicleLighting(ctx, game);
      this.drawVehicleBodies(ctx, game);
      this.drawParticles(ctx, game);

      ctx.restore();

      this.drawRain(ctx, dt);
      this.drawSpeedEffects(ctx, game);
      if (game.showHud) {
        this.drawCheckpointArrow(ctx, game);
      }
      if (game.showHud) {
        this.drawGauge(game);
        this.drawMinimap(game);
      }
    }

    /* ---------------- city ground ---------------- */
    drawCityBase(ctx, game) {
      const b = this.world.bounds;
      // dark water / outer district
      ctx.fillStyle = '#03080e';
      ctx.fillRect(-2600, -2600, 10000, 10000);
      const waterGrad = ctx.createLinearGradient(b.x, b.y, b.x + b.w * 0.4, b.y + b.h);
      waterGrad.addColorStop(0, 'rgba(2,6,12,0.6)');
      waterGrad.addColorStop(0.48, 'rgba(7,18,26,0.12)');
      waterGrad.addColorStop(1, 'rgba(2,5,9,0.8)');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(-2600, -2600, 10000, 10000);

      // faint harbour reflections outside the seawall
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 16; i++) {
        const x = b.x - 1300 + i * 420;
        if (!this.visible(x, b.y + b.h + 300, 500)) continue;
        ctx.fillStyle = `rgba(35,111,137,${0.012 + (i % 3) * 0.008})`;
        ctx.fillRect(x, b.y + b.h + 120, 240, 650);
      }
      ctx.restore();

      // city land plate
      ctx.fillStyle = '#0b1117';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = 'rgba(69,116,134,0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);

      // blocks
      for (const block of this.world.blocks) {
        if (!this.visibleRect(block.x, block.y, block.w, block.h)) continue;
        ctx.fillStyle = this.patterns.pavement;
        ctx.fillRect(block.x, block.y, block.w, block.h);
        ctx.fillStyle = 'rgba(6,10,14,0.18)';
        ctx.fillRect(block.x, block.y, block.w, 4);
        const inner = block.inner;
        if (block.type === 'park') {
          ctx.fillStyle = '#0c1814';
          ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
          this.drawParkBase(ctx, block);
        } else if (block.type === 'lot') {
          ctx.fillStyle = '#10151a';
          ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
          this.drawLotBase(ctx, block);
        } else if (block.type === 'plaza') {
          ctx.fillStyle = '#141a1f';
          ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
          this.drawPlazaBase(ctx, block);
        } else if (block.type === 'industrial') {
          ctx.fillStyle = '#0f1419';
          ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
          ctx.strokeStyle = 'rgba(121,142,151,0.08)';
          ctx.lineWidth = 1;
          for (let y = inner.y + 24; y < inner.y + inner.h; y += 48) {
            ctx.beginPath(); ctx.moveTo(inner.x, y); ctx.lineTo(inner.x + inner.w, y); ctx.stroke();
          }
        } else {
          ctx.fillStyle = 'rgba(8,12,16,0.42)';
          ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
        }
        ctx.strokeStyle = 'rgba(56,73,82,0.48)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(block.x + 1, block.y + 1, block.w - 2, block.h - 2);
        ctx.strokeStyle = 'rgba(31,42,49,0.8)';
        ctx.strokeRect(inner.x, inner.y, inner.w, inner.h);
      }

      this.drawRoads(ctx);
      this.drawCrosswalks(ctx);
      this.drawSidewalkDetails(ctx);
    }

    drawParkBase(ctx, block) {
      const i = block.inner;
      const cx = i.x + i.w / 2, cy = i.y + i.h / 2;
      ctx.strokeStyle = 'rgba(35,48,43,0.8)';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(i.x, cy);
      ctx.lineTo(i.x + i.w, cy);
      ctx.moveTo(cx, i.y);
      ctx.lineTo(cx, i.y + i.h);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(72,86,72,0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = 'rgba(13,27,21,0.8)';
      ctx.beginPath();
      ctx.arc(cx, cy, 33, 0, TAU);
      ctx.fill();
    }

    drawLotBase(ctx, block) {
      const i = block.inner;
      ctx.strokeStyle = 'rgba(155,181,192,0.09)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let x = i.x + 14; x < i.x + i.w - 12; x += 34) {
        ctx.moveTo(x, i.y + 8);
        ctx.lineTo(x, i.y + 55);
      }
      ctx.stroke();
      ctx.beginPath();
      for (let x = i.x + 14; x < i.x + i.w - 12; x += 34) {
        ctx.moveTo(x, i.y + i.h - 55);
        ctx.lineTo(x, i.y + i.h - 8);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(155,181,192,0.05)';
      ctx.strokeRect(i.x + 8, i.y + 8, i.w - 16, i.h - 16);
    }

    drawPlazaBase(ctx, block) {
      const i = block.inner;
      const cx = i.x + i.w / 2, cy = i.y + i.h / 2;
      ctx.strokeStyle = 'rgba(94,123,134,0.11)';
      ctx.lineWidth = 1;
      for (let r = 30; r < Math.min(i.w, i.h) * 0.55; r += 24) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(9,14,18,0.5)';
      ctx.beginPath();
      ctx.arc(cx, cy, 23, 0, TAU);
      ctx.fill();
    }

    drawRoads(ctx) {
      const { roadHalf, grid } = NH.CONFIG;
      const b = this.world.bounds;
      ctx.fillStyle = this.patterns.asphalt;
      for (const y of grid) {
        for (const range of this.roadRanges) {
          ctx.fillRect(range[0], y - roadHalf, range[1] - range[0], roadHalf * 2);
        }
      }
      for (const x of grid) {
        for (const range of this.roadRanges) {
          ctx.fillRect(x - roadHalf, range[0], roadHalf * 2, range[1] - range[0]);
        }
      }
      // intersection plates
      for (const y of grid) {
        for (const x of grid) {
          if (!this.visible(x, y, 160)) continue;
          ctx.fillRect(x - roadHalf, y - roadHalf, roadHalf * 2, roadHalf * 2);
        }
      }
      // faint wet gradient across the asphalt
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const y of grid) {
        const grad = ctx.createLinearGradient(0, y - roadHalf, 0, y + roadHalf);
        grad.addColorStop(0, 'rgba(93,162,182,0.015)');
        grad.addColorStop(0.48, 'rgba(173,229,242,0.045)');
        grad.addColorStop(1, 'rgba(40,78,95,0.02)');
        ctx.fillStyle = grad;
        ctx.fillRect(b.x, y - roadHalf, b.w, roadHalf * 2);
      }
      for (const x of grid) {
        const grad = ctx.createLinearGradient(x - roadHalf, 0, x + roadHalf, 0);
        grad.addColorStop(0, 'rgba(93,162,182,0.015)');
        grad.addColorStop(0.48, 'rgba(173,229,242,0.045)');
        grad.addColorStop(1, 'rgba(40,78,95,0.02)');
        ctx.fillStyle = grad;
        ctx.fillRect(x - roadHalf, b.y, roadHalf * 2, b.h);
      }
      ctx.restore();
    }

    drawCrosswalks(ctx) {
      ctx.fillStyle = 'rgba(205,222,228,0.11)';
      for (const bar of this.world.crosswalks) {
        if (this.visible(bar.x + bar.w / 2, bar.y + bar.h / 2, 80)) {
          ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
        }
      }
      // tactile curb edge highlights
      const { roadHalf, grid } = NH.CONFIG;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(110,201,220,0.075)';
      ctx.lineWidth = 1;
      for (const x of grid) {
        for (const range of this.roadRanges) {
          ctx.beginPath();
          ctx.moveTo(x - roadHalf + 2, range[0]);
          ctx.lineTo(x - roadHalf + 2, range[1]);
          ctx.moveTo(x + roadHalf - 2, range[0]);
          ctx.lineTo(x + roadHalf - 2, range[1]);
          ctx.stroke();
        }
      }
      for (const y of grid) {
        for (const range of this.roadRanges) {
          ctx.beginPath();
          ctx.moveTo(range[0], y - roadHalf + 2);
          ctx.lineTo(range[1], y - roadHalf + 2);
          ctx.moveTo(range[0], y + roadHalf - 2);
          ctx.lineTo(range[1], y + roadHalf - 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    drawSidewalkDetails(ctx) {
      // gutter shadow along every street edge
      const { roadHalf, grid } = NH.CONFIG;
      ctx.strokeStyle = 'rgba(2,5,8,0.52)';
      ctx.lineWidth = 5;
      for (const x of grid) {
        for (const range of this.roadRanges) {
          ctx.beginPath();
          ctx.moveTo(x - roadHalf - 3, range[0]);
          ctx.lineTo(x - roadHalf - 3, range[1]);
          ctx.moveTo(x + roadHalf + 3, range[0]);
          ctx.lineTo(x + roadHalf + 3, range[1]);
          ctx.stroke();
        }
      }
      for (const y of grid) {
        for (const range of this.roadRanges) {
          ctx.beginPath();
          ctx.moveTo(range[0], y - roadHalf - 3);
          ctx.lineTo(range[1], y - roadHalf - 3);
          ctx.moveTo(range[0], y + roadHalf + 3);
          ctx.lineTo(range[1], y + roadHalf + 3);
          ctx.stroke();
        }
      }
    }

    drawRoadMarks(ctx) {
      const { roadHalf, grid } = NH.CONFIG;
      ctx.save();
      ctx.lineCap = 'butt';
      // double amber center lines
      ctx.strokeStyle = 'rgba(224,170,83,0.19)';
      ctx.lineWidth = 2;
      for (const y of grid) {
        for (const range of this.roadRanges) {
          ctx.beginPath();
          ctx.moveTo(range[0], y - 3);
          ctx.lineTo(range[1], y - 3);
          ctx.moveTo(range[0], y + 3);
          ctx.lineTo(range[1], y + 3);
          ctx.stroke();
        }
      }
      for (const x of grid) {
        for (const range of this.roadRanges) {
          ctx.beginPath();
          ctx.moveTo(x - 3, range[0]);
          ctx.lineTo(x - 3, range[1]);
          ctx.moveTo(x + 3, range[0]);
          ctx.lineTo(x + 3, range[1]);
          ctx.stroke();
        }
      }
      // lane divider dashes
      ctx.setLineDash([22, 26]);
      ctx.strokeStyle = 'rgba(204,224,230,0.07)';
      ctx.lineWidth = 1.5;
      for (const y of grid) {
        for (const range of this.roadRanges) {
          ctx.beginPath();
          ctx.moveTo(range[0], y - 40);
          ctx.lineTo(range[1], y - 40);
          ctx.moveTo(range[0], y + 40);
          ctx.lineTo(range[1], y + 40);
          ctx.stroke();
        }
      }
      for (const x of grid) {
        for (const range of this.roadRanges) {
          ctx.beginPath();
          ctx.moveTo(x - 40, range[0]);
          ctx.lineTo(x - 40, range[1]);
          ctx.moveTo(x + 40, range[0]);
          ctx.lineTo(x + 40, range[1]);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      // stop bars at major crossroads
      ctx.fillStyle = 'rgba(220,234,239,0.09)';
      for (const y of grid) {
        for (const x of grid) {
          if ((Math.round(x / 600) + Math.round(y / 600)) % 2 !== 0) continue;
          if (!this.visible(x, y, 150)) continue;
          ctx.fillRect(x + roadHalf + 4, y + roadHalf + 10, 3, 112);
          ctx.fillRect(x - roadHalf - 7, y - roadHalf - 122, 3, 112);
        }
      }
      ctx.restore();
    }

    drawPuddles(ctx) {
      for (const p of this.world.puddles) {
        if (!this.visible(p.x, p.y, 100)) continue;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = `rgba(2,7,11,${p.alpha * 0.9 + 0.14})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(128,196,216,0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.rx * 0.97, p.ry * 0.94, 0, Math.PI * 0.9, Math.PI * 2.05);
        ctx.stroke();
        ctx.fillStyle = `rgba(170,234,248,${0.035 + p.alpha * 0.07})`;
        ctx.beginPath();
        ctx.ellipse(-p.rx * 0.24, -p.ry * 0.18, p.rx * 0.45, p.ry * 0.24, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    drawRoutePath(ctx, game) {
      if (!this.routePath) return;
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(21, 181, 209, 0.045)';
      ctx.lineWidth = 28;
      ctx.stroke(this.routePath);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(99, 243, 255, 0.14)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([18, 30]);
      ctx.lineDashOffset = -this.time * 26;
      ctx.stroke(this.routePath);
      ctx.setLineDash([]);
      ctx.restore();

      // brighter trail to the next checkpoint
      const player = game.player;
      if (!player) return;
      const cp = game.getTargetCheckpoint();
      if (!cp) return;
      let start = player.routeDistance || 0;
      let end = cp.distance;
      if (end < start) end += this.world.route.length;
      if (end - start > this.world.route.length * 0.5) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(102,245,255,0.32)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([12, 22]);
      ctx.lineDashOffset = -this.time * 36;
      ctx.beginPath();
      const step = 28;
      for (let d = start; d <= end; d += step) {
        const p = this.world.route.pointAt(d);
        if (d === start) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      const last = this.world.route.pointAt(end);
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
      ctx.restore();
    }

    drawStartLine(ctx, game) {
      const route = this.world.route;
      if (!this.visible(route.start.x, route.start.y, 200)) return;
      ctx.save();
      ctx.translate(route.start.x, route.start.y);
      ctx.rotate(Math.atan2(route.start.dy, route.start.dx));
      const across = NH.CONFIG.roadHalf * 2 - 22;
      const cells = 11;
      const cell = across / cells;
      ctx.globalAlpha = 0.55;
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < cells; col++) {
          if ((row + col) % 2 === 0) {
            ctx.fillStyle = 'rgba(221,241,248,0.62)';
          } else {
            ctx.fillStyle = 'rgba(5,10,14,0.5)';
          }
          ctx.fillRect(-cell * 1.5 + row * cell, -across / 2 + col * cell, cell, cell);
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(101,245,255,0.52)';
      ctx.font = '600 12px "Rajdhani", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.save();
      ctx.translate(0, -across / 2 - 14);
      ctx.fillText('START / FINISH', 0, 0);
      ctx.restore();
      ctx.restore();
    }

    drawCheckpointGates(ctx, game) {
      if (game.state !== 'racing' && game.state !== 'countdown' && game.state !== 'finished') return;
      const cp = game.getTargetCheckpoint();
      if (!cp) return;
      const pulse = 0.55 + Math.sin(this.time * 4.2) * 0.18;
      const isFinish = !!cp.isFinish;
      const color = isFinish ? '#ffbf5a' : '#5ff5ff';
      const x = cp.x, y = cp.y;
      const angle = Math.atan2(cp.dy, cp.dx);
      const half = NH.CONFIG.roadHalf - 8;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      this.drawGlow(ctx, x, y, 120, color, 0.18 * pulse, 1.6);
      ctx.translate(x, y);
      ctx.rotate(angle);

      const grad = ctx.createLinearGradient(-8, 0, 8, 0);
      grad.addColorStop(0, U.rgba(color, 0));
      grad.addColorStop(0.5, U.rgba(color, 0.17 * pulse));
      grad.addColorStop(1, U.rgba(color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(-8, -half, 16, half * 2);

      // checker band
      if (isFinish) {
        const cells = 9;
        const cell = (half * 2) / cells;
        ctx.globalAlpha = 0.42;
        for (let i = 0; i < cells; i++) {
          for (let row = 0; row < 2; row++) {
            ctx.fillStyle = (i + row) % 2 === 0 ? U.rgba(color, 0.9) : 'rgba(5,10,14,0.2)';
            ctx.fillRect(-cell + row * cell, -half + i * cell, cell, cell);
          }
        }
        ctx.globalAlpha = 1;
      }

      // gate pylons
      for (const side of [-1, 1]) {
        const py = side * half;
        this.drawGlow(ctx, 0, py, 22, color, 0.7 * pulse);
        ctx.fillStyle = U.rgba(color, 0.9);
        ctx.beginPath();
        ctx.arc(0, py, 3.5, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = U.rgba(color, 0.25);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(0, py - side * 26);
        ctx.stroke();
      }

      // chevrons on the tarmac
      ctx.strokeStyle = U.rgba(color, 0.5 * pulse);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let c = 0; c < 2; c++) {
        const ox = -80 - c * 34;
        ctx.beginPath();
        ctx.moveTo(ox - 14, -26);
        ctx.lineTo(ox, 0);
        ctx.lineTo(ox - 14, 26);
        ctx.stroke();
      }
      ctx.restore();

      // pulsing ring on ground
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = U.rgba(color, 0.34 + pulse * 0.22);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 52 + Math.sin(this.time * 4.2) * 3, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    drawLightPools(ctx) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const l of this.world.streetlights) {
        if (!this.visible(l.x, l.y, 160)) continue;
        const flicker = 0.92 + Math.sin(this.time * 1.7 + l.phase) * 0.04;
        this.drawGlow(ctx, l.x, l.y, 104, l.color, 0.12 * flicker, 1.18);
        ctx.fillStyle = U.rgba(l.color, 0.45);
        ctx.beginPath();
        ctx.arc(l.x, l.y, 2.3, 0, TAU);
        ctx.fill();
      }
      for (const l of this.world.neonLights) {
        if (!this.visible(l.x, l.y, l.r + 140)) continue;
        const flicker = 0.88 + Math.sin(this.time * 2.15 + l.x * 0.031) * 0.1;
        this.drawGlow(ctx, l.x, l.y, l.r, l.color, l.intensity * flicker, 1.75, 1.18);
        this.drawGlow(ctx, l.x, l.y, l.r * 0.45, l.color, l.intensity * 1.3, 1.2);
      }
      for (const t of this.world.trafficLights) {
        if (!this.visible(t.x, t.y, 120)) continue;
        const green = Math.floor((this.time + t.phase) / 4) % 2 === 0;
        const c = green ? '#63ffb0' : '#ff4d56';
        this.drawGlow(ctx, t.x, t.y, 52, c, 0.18, 1);
      }
      ctx.restore();
    }

    drawSkidMarks(ctx, game) {
      const marks = game.skidmarks;
      if (!marks || !marks.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      for (const m of marks) {
        if (!this.visible(m.x, m.y, 60)) continue;
        ctx.globalAlpha = U.clamp(m.life / m.maxLife, 0, 1) * 0.36;
        ctx.strokeStyle = '#030507';
        ctx.lineWidth = m.width;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - Math.cos(m.angle) * 10, m.y - Math.sin(m.angle) * 10);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawParticles(ctx, game) {
      const parts = game.particles.items;
      if (!parts.length) return;
      ctx.save();
      for (const p of parts) {
        if (!this.visible(p.x, p.y, 80)) continue;
        const a = U.clamp(p.life / p.maxLife, 0, 1);
        if (p.type === 'smoke') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = a * 0.28;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
        } else if (p.type === 'spray') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a * 0.45;
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        } else if (p.type === 'spark') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.018, p.y - p.vy * 0.018);
          ctx.stroke();
        } else if (p.type === 'boost') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a * 0.82;
          this.drawGlow(ctx, p.x, p.y, p.size * 2.8, p.color, 0.26);
        }
      }
      ctx.restore();
    }
  }

  NH.Renderer = Renderer;
  NH.renderHelpers = { roundRect, hash01, METERS };
})();

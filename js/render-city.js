/* =========================================================
   NEON DISTRICT — buildings + street-level city detail
   ========================================================= */
(function () {
  'use strict';
  const NH = window.NH;
  const U = NH.util;
  const TAU = U.TAU;
  const hash01 = (n) => {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  const R = NH.Renderer.prototype;

  R.drawBuildingShadows = function (ctx) {
    for (const b of this.world.buildings) {
      const pad = Math.max(b.w, b.h) * 0.8 + b.height * 0.25;
      if (!this.visible(b.x + b.w / 2, b.y + b.h / 2, pad)) continue;
      const ox = 8 + b.height * 0.17;
      const oy = 11 + b.height * 0.24;
      ctx.fillStyle = 'rgba(0, 3, 7, 0.23)';
      ctx.fillRect(b.x + ox, b.y + oy, b.w, b.h);
      ctx.fillStyle = 'rgba(0, 2, 5, 0.2)';
      ctx.fillRect(b.x + ox * 0.45, b.y + oy * 0.45, b.w, b.h);
    }
  };

  R.drawBuildings = function (ctx) {
    for (const b of this.world.buildings) {
      const pad = Math.max(b.w, b.h) * 0.85 + b.height * 0.25;
      if (!this.visible(b.x + b.w / 2, b.y + b.h / 2, pad)) continue;
      this.drawBuilding(ctx, b);
    }
  };

  R.drawBuilding = function (ctx, b) {
    const pal = b.palette;
    const time = this.time;

    // Roof slab — subtle vertical light falloff, no expensive blur.
    const grad = ctx.createLinearGradient(b.x, b.y, b.x + b.w * 0.7, b.y + b.h);
    grad.addColorStop(0, pal.roofLit);
    grad.addColorStop(0.35, pal.roof);
    grad.addColorStop(1, U.shade(pal.roof, -0.035));
    ctx.fillStyle = grad;
    ctx.fillRect(b.x, b.y, b.w, b.h);

    // A hint of the facade catching the street glow.
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(b.x + 3, b.y + b.h - 5, b.w - 6, 5);
    ctx.fillRect(b.x + b.w - 5, b.y + 3, 5, b.h - 6);

    if (b.neonTrim) {
      const pulse = 0.2 + Math.sin(time * 1.8 + b.seed * 0.0002) * 0.055;
      ctx.strokeStyle = U.rgba(b.trimColor, pulse);
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3);
      ctx.strokeStyle = U.rgba(b.trimColor, pulse * 0.28);
      ctx.lineWidth = 5;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    }

    // Parapet / inset roof plate
    ctx.fillStyle = 'rgba(2,6,9,0.18)';
    ctx.fillRect(b.x + 5, b.y + 5, b.w - 10, b.h - 10);
    ctx.strokeStyle = 'rgba(190,220,230,0.065)';
    ctx.lineWidth = 1;
    ctx.strokeRect(b.x + 5.5, b.y + 5.5, b.w - 11, b.h - 11);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(b.x + 5, b.y + b.h - 9, b.w - 10, 4);
    ctx.fillRect(b.x + b.w - 9, b.y + 5, 4, b.h - 10);

    // Rooftop floodlights / edge windows; batched into a tiny number of paths.
    this.drawRoofEdgeLights(ctx, b);

    // AC units, vents, tanks, skylights
    for (const d of b.roofDetails) {
      this.drawRoofDetail(ctx, b, d);
    }

    if (b.garden) {
      const gx = b.x + b.w * 0.62, gy = b.y + b.h * 0.36;
      const r = Math.min(28, b.w * 0.18);
      ctx.fillStyle = 'rgba(16,43,30,0.8)';
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, TAU);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + b.seed * 0.0001;
        ctx.fillStyle = i % 2 ? '#1b4b37' : '#255c42';
        ctx.beginPath();
        ctx.arc(gx + Math.cos(a) * r * 0.52, gy + Math.sin(a) * r * 0.52, r * 0.3, 0, TAU);
        ctx.fill();
      }
    }

    if (b.helipad) {
      const hx = b.x + b.w * 0.5, hy = b.y + b.h * 0.52;
      const r = Math.min(34, b.w * 0.2);
      ctx.fillStyle = 'rgba(5,10,14,0.45)';
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,194,94,0.34)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, r - 3, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,214,143,0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(hx - r * 0.26, hy - r * 0.35);
      ctx.lineTo(hx - r * 0.26, hy + r * 0.35);
      ctx.moveTo(hx + r * 0.26, hy - r * 0.35);
      ctx.lineTo(hx + r * 0.26, hy + r * 0.35);
      ctx.moveTo(hx - r * 0.26, hy);
      ctx.lineTo(hx + r * 0.26, hy);
      ctx.stroke();
    }

    // Parapet highlight
    ctx.strokeStyle = 'rgba(211,236,243,0.075)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(b.x + 2, b.y + 2);
    ctx.lineTo(b.x + b.w - 2, b.y + 2);
    ctx.moveTo(b.x + 2, b.y + 2);
    ctx.lineTo(b.x + 2, b.y + b.h - 2);
    ctx.stroke();

    if (b.billboard) this.drawBillboard(ctx, b);
    if (b.sign) this.drawSign(ctx, b);
    if (b.tower) this.drawAntenna(ctx, b);
  };

  R.drawRoofEdgeLights = function (ctx, b) {
    const perimeter = (b.w + b.h) * 2;
    const count = Math.min(34, Math.floor(perimeter / 22));
    if (count < 4) return;
    const seed = b.seed || 1;
    const warm = [];
    const cool = [];
    for (let i = 0; i < count; i++) {
      const h = hash01(seed + i * 13.71);
      if (h < 0.64) continue;
      const pos = hash01(seed + i * 7.13) * perimeter;
      let x, y, w, hgt;
      if (pos < b.w) { x = b.x + pos; y = b.y + 2.5; w = 4; hgt = 2; }
      else if (pos < b.w + b.h) { x = b.x + b.w - 3.5; y = b.y + pos - b.w; w = 2; hgt = 4; }
      else if (pos < b.w * 2 + b.h) { x = b.x + (pos - b.w - b.h); y = b.y + b.h - 3.5; w = 4; hgt = 2; }
      else { x = b.x + 2.5; y = b.y + (pos - b.w * 2 - b.h); w = 2; hgt = 4; }
      const target = hash01(seed + i * 3.17) > 0.58 ? cool : warm;
      target.push([x, y, w, hgt, 0.35 + h * 0.55]);
    }
    if (warm.length) {
      ctx.fillStyle = 'rgba(255,201,123,0.54)';
      for (const l of warm) {
        ctx.globalAlpha = l[4];
        ctx.fillRect(l[0], l[1], l[2], l[3]);
      }
    }
    if (cool.length) {
      ctx.fillStyle = 'rgba(132,229,255,0.5)';
      for (const l of cool) {
        ctx.globalAlpha = l[4];
        ctx.fillRect(l[0], l[1], l[2], l[3]);
      }
    }
    ctx.globalAlpha = 1;
  };

  R.drawRoofDetail = function (ctx, b, d) {
    const x = d.x, y = d.y, r = d.r;
    if (d.type === 'tank') {
      ctx.fillStyle = 'rgba(2,5,8,0.3)';
      ctx.beginPath();
      ctx.arc(x + 2, y + 3, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1c252a';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(160,190,198,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r - 2, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(155,189,199,0.12)';
      ctx.beginPath();
      ctx.moveTo(x - r * 0.8, y);
      ctx.lineTo(x + r * 0.8, y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(190,223,230,0.15)';
      ctx.fillRect(x - r * 0.2, y - r * 0.2, r * 0.4, r * 0.4);
    } else if (d.type === 'skylight') {
      const w = r * 2.1, h = r * 1.15;
      ctx.fillStyle = 'rgba(0,4,7,0.32)';
      ctx.fillRect(x - w / 2 + 2, y - h / 2 + 2, w, h);
      ctx.fillStyle = 'rgba(54,124,140,0.36)';
      ctx.fillRect(x - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = 'rgba(149,233,244,0.32)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = 'rgba(199,250,255,0.14)';
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 2, y + h / 2 - 2);
      ctx.lineTo(x + w / 2 - 2, y - h / 2 + 2);
      ctx.stroke();
    } else {
      const ac = d.type === 'ac';
      const w = ac ? r * 1.8 : r * 1.35;
      const h = ac ? r * 1.35 : r * 0.9;
      ctx.fillStyle = 'rgba(0,3,6,0.28)';
      ctx.fillRect(x - w / 2 + 2, y - h / 2 + 2, w, h);
      ctx.fillStyle = ac ? '#1b2329' : '#171e23';
      ctx.fillRect(x - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = 'rgba(168,194,202,0.13)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - w / 2 + 0.5, y - h / 2 + 0.5, w - 1, h - 1);
      if (ac) {
        ctx.strokeStyle = 'rgba(122,161,171,0.2)';
        ctx.beginPath();
        ctx.arc(x, y, Math.min(w, h) * 0.28, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - w * 0.28, y);
        ctx.lineTo(x + w * 0.28, y);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(145,177,185,0.1)';
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(x - w * 0.35, y + i * h * 0.2);
          ctx.lineTo(x + w * 0.35, y + i * h * 0.2);
          ctx.stroke();
        }
      }
    }
  };

  R.drawBillboard = function (ctx, b) {
    const bb = b.billboard;
    const w = Math.min(b.w * 0.65, 126);
    const h = Math.min(30, Math.max(22, b.h * 0.16));
    ctx.save();
    ctx.translate(bb.x, bb.y);
    ctx.rotate(bb.angle);
    ctx.fillStyle = 'rgba(0,3,6,0.4)';
    ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w, h);
    ctx.fillStyle = '#0a1117';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = U.rgba(bb.color, 0.7);
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = U.rgba(bb.color, 0.18);
    ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, 3);
    ctx.font = '800 16px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(241,253,255,0.88)';
    ctx.fillText(bb.text, 0, 1);
    ctx.restore();
  };

  R.drawSign = function (ctx, b) {
    const s = b.sign;
    const flicker = 0.88 + Math.sin(this.time * 3.1 + b.seed * 0.001) * 0.1
      + (hash01(b.seed + Math.floor(this.time * 8)) > 0.985 ? -0.55 : 0);
    const w = s.length;
    const h = s.thickness;
    ctx.save();
    ctx.translate(s.x, s.y);
    if (s.vertical) ctx.rotate(-Math.PI / 2);
    ctx.globalAlpha = U.clamp(flicker, 0.35, 1);
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 10;
    ctx.fillStyle = 'rgba(4,8,12,0.92)';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = U.rgba(s.color, 0.82);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.shadowBlur = 4;
    ctx.fillStyle = U.rgba(s.color, 0.95);
    ctx.font = `700 ${Math.max(8, Math.min(12, h * 0.78))}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.text, 0, 1);
    ctx.fillStyle = U.rgba(s.color, 0.2);
    ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, 1.5);
    ctx.restore();
  };

  R.drawAntenna = function (ctx, b) {
    const h = hash01(b.seed + 2.7);
    if (h < 0.46) return;
    const x = b.x + b.w * (0.32 + h * 0.34);
    const y = b.y + b.h * (0.28 + hash01(b.seed + 9.1) * 0.4);
    ctx.strokeStyle = 'rgba(121,148,158,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 9, y - 9);
    ctx.stroke();
    const blink = (Math.sin(this.time * 2.8 + b.seed * 0.002) + 1) / 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.drawGlow(ctx, x + 9, y - 9, 16, '#ff4d56', 0.16 + blink * 0.25);
    ctx.fillStyle = `rgba(255,80,91,${0.55 + blink * 0.45})`;
    ctx.beginPath();
    ctx.arc(x + 9, y - 9, 1.6, 0, TAU);
    ctx.fill();
    ctx.restore();
  };

  /* ---------------- street furniture ---------------- */

  R.drawStreetFurniture = function (ctx, game) {
    // trees behind everything on the pavement
    for (const tree of this.world.trees) {
      if (!this.visible(tree.x, tree.y, tree.r + 36)) continue;
      this.drawTree(ctx, tree);
    }

    this.drawStreetPoles(ctx, game);
    this.drawTrafficLights(ctx);
    this.drawPedestrians(ctx);
    this.drawProps(ctx, game);
    this.drawPerimeter(ctx);

    for (const car of this.world.parkedCars) {
      if (!this.visible(car.x, car.y, 70)) continue;
      this.drawParkedCar(ctx, car);
    }
  };

  R.drawTree = function (ctx, tree) {
    const sway = Math.sin(this.time * 0.7 + tree.sway) * 0.9;
    const x = tree.x + sway, y = tree.y;
    const r = tree.r;
    ctx.fillStyle = 'rgba(1,4,7,0.3)';
    ctx.beginPath();
    ctx.ellipse(x + 5, y + 6, r * 1.15, r * 0.8, 0.25, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#241c13';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.6, r * 0.12), 0, TAU);
    ctx.fill();
    const hue = tree.hue;
    const greens = [
      ['#0d2119', '#153527', '#1d4934'],
      ['#122117', '#1b3524', '#285338'],
      ['#101f1b', '#1a3530', '#22534a']
    ][Math.floor(hue * 3) % 3];
    ctx.fillStyle = greens[0];
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.06, r * 0.67, 0, TAU);
    ctx.arc(x + r * 0.37, y + r * 0.08, r * 0.56, 0, TAU);
    ctx.arc(x + r * 0.02, y - r * 0.34, r * 0.55, 0, TAU);
    ctx.fill();
    ctx.fillStyle = greens[1];
    ctx.beginPath();
    ctx.arc(x - r * 0.14, y - r * 0.18, r * 0.53, 0, TAU);
    ctx.arc(x + r * 0.28, y + r * 0.02, r * 0.38, 0, TAU);
    ctx.fill();
    ctx.fillStyle = greens[2];
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(x - r * 0.18, y - r * 0.3, r * 0.27, 0, TAU);
    ctx.arc(x + r * 0.18, y - r * 0.16, r * 0.2, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(146,207,180,0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x - r * 0.16, y - r * 0.25, r * 0.55, Math.PI * 1.08, Math.PI * 1.72);
    ctx.stroke();
  };

  R.drawStreetPoles = function (ctx, game) {
    const { grid } = NH.CONFIG;
    for (const l of this.world.streetlights) {
      if (!this.visible(l.x, l.y, 80)) continue;
      let towardX = 0, towardY = 0;
      let nearest = Infinity;
      for (const g of grid) {
        const dy = g - l.y;
        if (Math.abs(dy) < nearest) { nearest = Math.abs(dy); towardY = Math.sign(dy); }
      }
      for (const g of grid) {
        const dx = g - l.x;
        if (Math.abs(dx) < nearest) { nearest = Math.abs(dx); towardX = Math.sign(dx); towardY = 0; }
      }
      const armX = l.x + towardX * 20;
      const armY = l.y + towardY * 20;
      ctx.strokeStyle = 'rgba(4,8,12,0.8)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(armX, armY);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(132,161,171,0.42)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(armX, armY);
      ctx.stroke();
      ctx.fillStyle = 'rgba(4,7,10,0.9)';
      ctx.beginPath();
      ctx.arc(l.x, l.y, 3.8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = U.rgba(l.color, 0.9);
      ctx.beginPath();
      ctx.arc(armX, armY, 2.5, 0, TAU);
      ctx.fill();
    }
  };

  R.drawTrafficLights = function (ctx) {
    for (const t of this.world.trafficLights) {
      if (!this.visible(t.x, t.y, 100)) continue;
      const x = t.x + NH.CONFIG.roadHalf + 5;
      const y = t.y + NH.CONFIG.roadHalf + 5;
      const green = Math.floor((this.time + t.phase) / 4) % 2 === 0;
      ctx.fillStyle = 'rgba(2,5,8,0.9)';
      ctx.fillRect(x - 2, y - 28, 4, 28);
      ctx.fillRect(x - 2, y - 28, 20, 4);
      ctx.fillStyle = green ? '#60ffb0' : '#ff4d56';
      ctx.beginPath();
      ctx.arc(x + 17, y - 24, 2.6, 0, TAU);
      ctx.fill();
    }
  };

  R.drawPedestrians = function (ctx) {
    for (const p of this.world.peds) {
      if (!this.visible(p.ax + (p.bx - p.ax) * p.t, p.ay + (p.by - p.ay) * p.t, 40)) continue;
      const x = p.ax + (p.bx - p.ax) * p.t;
      const y = p.ay + (p.by - p.ay) * p.t;
      const bob = Math.sin(this.time * 5.2 + p.phase) * 1.2;
      const s = p.scale;
      const len = Math.hypot(p.bx - p.ax, p.by - p.ay) || 1;
      const dx = (p.bx - p.ax) / len, dy = (p.by - p.ay) / len;
      const faceLeft = dx * p.dir < 0;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(faceLeft ? -1 : 1, 1);
      ctx.fillStyle = 'rgba(1,4,6,0.3)';
      ctx.beginPath();
      ctx.ellipse(3, 3, 6.5 * s, 3.5 * s, 0.2, 0, TAU);
      ctx.fill();
      // legs
      ctx.strokeStyle = '#0a1014';
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(-1 * s, 1 * s);
      ctx.lineTo(-4 * s, 6 * s + bob * 0.5);
      ctx.moveTo(1.5 * s, 1 * s);
      ctx.lineTo(4 * s, 6 * s - bob * 0.5);
      ctx.stroke();
      // body
      ctx.fillStyle = p.coat;
      ctx.beginPath();
      ctx.ellipse(0, -2 * s, 4.6 * s, 7 * s, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(209,227,231,0.16)';
      ctx.beginPath();
      ctx.ellipse(-1.2 * s, -4.5 * s, 2.2 * s, 3.6 * s, 0.2, 0, TAU);
      ctx.fill();
      // head
      ctx.fillStyle = '#7f5f4d';
      ctx.beginPath();
      ctx.arc(0.4 * s, -9 * s, 2.6 * s, 0, TAU);
      ctx.fill();
      if (p.umbrella) {
        ctx.fillStyle = p.umbrella;
        ctx.beginPath();
        ctx.arc(-1 * s, -10.5 * s, 9.5 * s, Math.PI, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(3,7,10,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-1 * s, -10.5 * s);
        ctx.lineTo(-1 * s, -18 * s);
        ctx.stroke();
        ctx.strokeStyle = p.umbrella;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-1 * s, -10.5 * s);
        ctx.lineTo(1 * s, -2 * s);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  R.drawProps = function (ctx, game) {
    for (const p of this.world.props) {
      if (!this.visible(p.x, p.y, 70)) continue;
      if (p.type === 'fountain') {
        ctx.fillStyle = 'rgba(1,5,8,0.35)';
        ctx.beginPath();
        ctx.arc(p.x + 3, p.y + 4, p.r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#202d32';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(159,210,218,0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r - 4, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(15,47,59,0.95)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.66, 0, TAU);
        ctx.fill();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this.drawGlow(ctx, p.x, p.y, p.r * 0.9, '#57dcef', 0.12 + Math.sin(this.time + p.phase) * 0.02);
        ctx.strokeStyle = 'rgba(129,233,244,0.2)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const r = p.r * (0.25 + ((this.time * 0.1 + i * 0.33 + p.phase) % 1) * 0.5);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.type === 'bench') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = 'rgba(1,4,6,0.3)';
        ctx.fillRect(-13, -4, 27, 9);
        ctx.fillStyle = '#3d2e20';
        ctx.fillRect(-13, -4, 26, 6);
        ctx.fillStyle = 'rgba(175,197,195,0.18)';
        ctx.fillRect(-11, -4, 22, 1.5);
        ctx.restore();
      } else if (p.type === 'hydrant') {
        ctx.fillStyle = 'rgba(1,4,6,0.25)';
        ctx.beginPath();
        ctx.arc(p.x + 1.5, p.y + 2, 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#8c2933';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,120,128,0.45)';
        ctx.fillRect(p.x - 1.5, p.y - 1.5, 1.5, 1.5);
      } else if (p.type === 'bin') {
        ctx.fillStyle = 'rgba(0,3,5,0.3)';
        ctx.beginPath();
        ctx.arc(p.x + 1.5, p.y + 2, 5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#243137';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.2, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(132,160,169,0.2)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.6, 0, TAU);
        ctx.stroke();
      } else if (p.type === 'dumpster') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = 'rgba(1,4,6,0.34)';
        ctx.fillRect(-16, -8, 34, 19);
        ctx.fillStyle = '#23312f';
        ctx.fillRect(-16, -9, 32, 18);
        ctx.strokeStyle = 'rgba(119,154,150,0.2)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-16, -9, 32, 18);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(-13, -6, 26, 2);
        ctx.restore();
      } else if (p.type === 'barrierLight') {
        const blink = (Math.sin(this.time * 2.2 + p.phase) + 1) / 2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this.drawGlow(ctx, p.x, p.y, 24, blink > 0.5 ? '#ffb44f' : '#ff504f', 0.25);
        ctx.fillStyle = blink > 0.5 ? 'rgba(255,188,90,0.85)' : 'rgba(255,76,84,0.55)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'puddle') {
        ctx.fillStyle = 'rgba(2,8,12,0.36)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      }
    }
  };

  R.drawPerimeter = function (ctx) {
    if (!this.world.perimeter) return;
    ctx.strokeStyle = 'rgba(89,130,145,0.18)';
    ctx.lineWidth = 5;
    for (const p of this.world.perimeter) {
      if (!this.visibleRect(p.x, p.y, p.w, p.h)) continue;
      ctx.strokeRect(p.x, p.y, p.w, p.h);
    }
    ctx.strokeStyle = 'rgba(234,188,90,0.12)';
    ctx.lineWidth = 1;
    ctx.setLineDash([16, 22]);
    for (const p of this.world.perimeter) {
      if (!this.visibleRect(p.x, p.y, p.w, p.h)) continue;
      ctx.strokeRect(p.x, p.y, p.w, p.h);
    }
    ctx.setLineDash([]);
  };
})();

/* =========================================================
   NEON DISTRICT — weather, gauge, minimap & guidance
   ========================================================= */
(function () {
  'use strict';
  const NH = window.NH;
  const U = NH.util;
  const TAU = U.TAU;
  const R = NH.Renderer.prototype;
  const METERS = 18;
  const MAX_KMH = 260;

  R.initRain = function () {
    const count = Math.round(U.clamp((this.w * this.h) / 11000, 110, 230));
    this.rain = [];
    for (let i = 0; i < count; i++) {
      this.rain.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        len: 8 + Math.random() * 20,
        speed: 700 + Math.random() * 900,
        alpha: 0.06 + Math.random() * 0.2,
        thick: Math.random() < 0.16 ? 1.5 : 0.8,
        depth: Math.random()
      });
    }
  };

  R.drawRain = function (ctx, dt) {
    const speedBoost = this.cam && this.cam.speed ? Math.min(1.8, 1 + this.cam.speed / 1500) : 1;
    for (const d of this.rain) {
      d.y += d.speed * speedBoost * dt;
      d.x -= d.speed * 0.15 * speedBoost * dt;
      if (d.y > this.h + 30) {
        d.y = -30 - Math.random() * 80;
        d.x = Math.random() * (this.w + 120);
      }
      if (d.x < -30) d.x = this.w + 30;
    }
    ctx.save();
    ctx.lineCap = 'round';
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      for (const d of this.rain) {
        if ((d.depth > 0.42) !== (layer === 1)) continue;
        const slant = d.len * 0.2;
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - slant, d.y + d.len);
      }
      ctx.strokeStyle = layer === 1 ? 'rgba(192,235,246,0.24)' : 'rgba(161,216,235,0.13)';
      ctx.lineWidth = layer === 1 ? 1.15 : 0.8;
      ctx.stroke();
    }
    ctx.restore();

    // soft wet lens bloom at the edges
    const grad = ctx.createLinearGradient(0, 0, 0, this.h);
    grad.addColorStop(0, 'rgba(89,155,177,0.035)');
    grad.addColorStop(0.34, 'rgba(89,155,177,0)');
    grad.addColorStop(1, 'rgba(89,155,177,0.025)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);
  };

  R.drawSpeedEffects = function (ctx, game) {
    if (!game.player || game.state === 'menu') return;
    const speed = game.player.speed || 0;
    const boost = game.player.boosting ? 1 : 0;
    if (speed < 560 && !boost) return;
    const strength = U.clamp((speed - 520) / 560, 0, 1) * 0.65 + boost * 0.35;
    const cx = this.w / 2, cy = this.h / 2;
    const radius = Math.hypot(cx, cy);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * TAU + Math.sin(this.time * 0.8 + i) * 0.01;
      const inner = radius * (0.55 + ((i * 7) % 10) * 0.025);
      const outer = radius * (0.7 + ((i * 3) % 7) * 0.02);
      const alpha = strength * (0.05 + ((i * 13) % 7) * 0.008);
      ctx.strokeStyle = boost ? `rgba(120,250,255,${alpha * 1.5})` : `rgba(183,226,236,${alpha})`;
      ctx.lineWidth = i % 4 === 0 ? 1.6 : 0.8;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }
    ctx.restore();
  };

  R.drawCheckpointArrow = function (ctx, game) {
    const cp = game.getTargetCheckpoint();
    const player = game.player;
    if (!cp || !player || game.state !== 'racing') return;
    const cam = this.cam;
    const cos = Math.cos(cam.rotation);
    const sin = Math.sin(cam.rotation);
    const dx = cp.x - cam.x;
    const dy = cp.y - cam.y;
    let sx = (dx * cos - dy * sin) * cam.zoom + this.w / 2 + (cam.shakeX || 0);
    let sy = (dx * sin + dy * cos) * cam.zoom + this.h / 2 + (cam.shakeY || 0);
    const inset = this.w < 700 ? 68 : 100;
    const topInset = this.h < 650 ? 92 : 150;
    const bottomInset = this.w < 700 ? 82 : 116;
    if (sx > inset && sx < this.w - inset && sy > topInset && sy < this.h - bottomInset) return;

    const cx = this.w / 2, cy = this.h / 2;
    const vx = sx - cx, vy = sy - cy;
    const maxX = Math.max(30, this.w / 2 - inset);
    const maxY = Math.max(30, this.h / 2 - (vy < 0 ? topInset : bottomInset));
    const tX = vx !== 0 ? maxX / Math.abs(vx) : Infinity;
    const tY = vy !== 0 ? maxY / Math.abs(vy) : Infinity;
    const t = Math.min(tX, tY, 1);
    const x = cx + vx * t;
    const y = cy + vy * t;
    const angle = Math.atan2(vy, vx);
    const distMeters = Math.round(U.dist(cp.x, cp.y, player.x, player.y) / METERS);
    const distKm = distMeters > 999 ? (distMeters / 1000).toFixed(1) + 'K' : distMeters + 'M';

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalCompositeOperation = 'lighter';
    const col = cp.isFinish ? '255,190,90' : '95,245,255';
    ctx.strokeStyle = `rgba(${col},0.24)`;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-15, -16);
    ctx.lineTo(0, 0);
    ctx.lineTo(-15, 16);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${col},0.9)`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-15, -16);
    ctx.lineTo(0, 0);
    ctx.lineTo(-15, 16);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 11px "Rajdhani", sans-serif';
    ctx.fillStyle = cp.isFinish ? 'rgba(255,201,112,0.9)' : 'rgba(127,250,255,0.88)';
    ctx.fillText(distKm, x, y + 27);
    ctx.restore();
  };

  R.drawGauge = function (game) {
    const ctx = this.gaugeCtx;
    const size = this.gauge.width;
    const cx = size / 2, cy = size / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const car = game.player;
    if (!car) return;
    const speed = car.speed || 0;
    const kmh = speed * 0.235;
    const ratio = U.clamp(kmh / MAX_KMH, 0, 1);
    const start = Math.PI * 0.76;
    const end = Math.PI * 2.24;
    const radius = size * 0.405;

    // hub glass
    const bg = ctx.createRadialGradient(cx, cy, size * 0.2, cx, cy, size * 0.49);
    bg.addColorStop(0, 'rgba(2,7,11,0.15)');
    bg.addColorStop(0.72, 'rgba(4,10,15,0.38)');
    bg.addColorStop(1, 'rgba(2,6,10,0.7)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.495, 0, TAU);
    ctx.fill();

    // outer hairline
    ctx.strokeStyle = 'rgba(152,220,237,0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.46, 0, TAU);
    ctx.stroke();

    // track
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(171,217,231,0.09)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, end);
    ctx.stroke();

    // redline
    ctx.strokeStyle = 'rgba(255,105,95,0.22)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start + (end - start) * 0.82, end);
    ctx.stroke();

    // active
    if (ratio > 0.008) {
      const color = car.boosting ? '#b8ffff' : ratio > 0.82 ? '#ffb45c' : '#65f5ff';
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, start, start + (end - start) * ratio);
      ctx.stroke();
      ctx.restore();
      const a = start + (end - start) * ratio;
      const px = cx + Math.cos(a) * radius;
      const py = cy + Math.sin(a) * radius;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      this.drawGlow(ctx, px, py, 20, color, 0.5);
      ctx.fillStyle = '#f5ffff';
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // ticks
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i <= 24; i++) {
      const a = start + (i / 24) * (end - start);
      const major = i % 4 === 0;
      const inner = radius + (major ? 17 : 21);
      const outer = radius + 26;
      ctx.strokeStyle = major ? 'rgba(207,239,246,0.38)' : 'rgba(176,217,228,0.15)';
      ctx.lineWidth = major ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
      ctx.stroke();
    }
    ctx.restore();

    // inner hairline
    ctx.strokeStyle = 'rgba(137,211,228,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 15, 0, TAU);
    ctx.stroke();

    if (car.boosting) {
      ctx.strokeStyle = `rgba(128,250,255,${0.14 + Math.sin(this.time * 10) * 0.08})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.475, start - 0.1, end + 0.1);
      ctx.stroke();
    }
  };

  R.buildMinimapBase = function () {
    const size = this.minimap.width;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const pad = size * 0.055;
    const scale = (size - pad * 2) / NH.CONFIG.world;
    const mx = (x) => pad + x * scale;
    const my = (y) => pad + y * scale;

    ctx.fillStyle = '#050b10';
    ctx.fillRect(0, 0, size, size);
    const b = this.world.bounds;
    ctx.fillStyle = '#0a1218';
    ctx.fillRect(mx(b.x), my(b.y), b.w * scale, b.h * scale);
    ctx.strokeStyle = 'rgba(91,159,177,0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx(b.x), my(b.y), b.w * scale, b.h * scale);

    // blocks
    for (const block of this.world.blocks) {
      ctx.fillStyle = block.type === 'park' ? '#0b1a15' : '#0b141b';
      ctx.fillRect(mx(block.x), my(block.y), block.w * scale, block.h * scale);
    }
    // roads
    ctx.strokeStyle = '#273741';
    ctx.lineWidth = NH.CONFIG.roadHalf * 2 * scale;
    ctx.lineCap = 'square';
    for (const x of NH.CONFIG.grid) {
      ctx.beginPath();
      ctx.moveTo(mx(x), my(b.y));
      ctx.lineTo(mx(x), my(b.y + b.h));
      ctx.stroke();
    }
    for (const y of NH.CONFIG.grid) {
      ctx.beginPath();
      ctx.moveTo(mx(b.x), my(y));
      ctx.lineTo(mx(b.x + b.w), my(y));
      ctx.stroke();
    }

    // route
    ctx.strokeStyle = 'rgba(70,224,244,0.5)';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const pts = this.world.route.points;
    ctx.moveTo(mx(pts[0].x), my(pts[0].y));
    for (let i = 1; i < pts.length; i += 3) {
      ctx.lineTo(mx(pts[i].x), my(pts[i].y));
    }
    ctx.closePath();
    ctx.stroke();

    // start notch
    ctx.fillStyle = 'rgba(234,251,255,0.9)';
    const s = this.world.route.start;
    ctx.fillRect(mx(s.x) - 2.5, my(s.y) - 2.5, 5, 5);

    // vignette
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.25, size / 2, size / 2, size * 0.52);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.8, 'rgba(0,0,0,0.18)');
    grad.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    this.mapBase = c;
    this.mapScale = scale;
    this.mapPad = pad;
  };

  R.drawMinimap = function (game) {
    if (!this.mapBase) this.buildMinimapBase();
    const ctx = this.minimapCtx;
    const size = this.minimap.width;
    const scale = this.mapScale;
    const pad = this.mapPad;
    const mx = (x) => pad + x * scale;
    const my = (y) => pad + y * scale;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.mapBase, 0, 0);

    // traffic
    ctx.fillStyle = 'rgba(197,217,223,0.46)';
    for (const t of game.traffic) {
      ctx.beginPath();
      ctx.arc(mx(t.x), my(t.y), 1.8, 0, TAU);
      ctx.fill();
    }

    // checkpoint
    const cp = game.getTargetCheckpoint();
    if (cp) {
      const pulse = 0.5 + Math.sin(this.time * 4) * 0.5;
      ctx.save();
      ctx.strokeStyle = cp.isFinish ? `rgba(255,190,90,${0.35 + pulse * 0.4})` : `rgba(95,245,255,${0.35 + pulse * 0.4})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(mx(cp.x), my(cp.y), 4.5 + pulse * 2.4, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = cp.isFinish ? '#ffc05e' : '#7ffbff';
      ctx.beginPath();
      ctx.arc(mx(cp.x), my(cp.y), 2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // rivals
    for (const car of game.racers) {
      if (car.isPlayer) continue;
      ctx.fillStyle = car.style.accent;
      ctx.beginPath();
      ctx.arc(mx(car.x), my(car.y), 3.3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(2,8,12,0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // player triangle
    const p = game.player;
    if (p) {
      const x = mx(p.x), y = my(p.y);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.angle + Math.PI / 2);
      ctx.save();
      ctx.shadowColor = '#67f6ff';
      ctx.shadowBlur = 9;
      ctx.fillStyle = '#a8fdff';
      ctx.beginPath();
      ctx.moveTo(0, -6.4);
      ctx.lineTo(4.4, 5.4);
      ctx.lineTo(0, 3.1);
      ctx.lineTo(-4.4, 5.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(4,15,19,0.8)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }

    // scanline sheen
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sweep = ((this.time * 0.08) % 1) * size;
    const grad = ctx.createLinearGradient(0, sweep - 30, 0, sweep + 30);
    grad.addColorStop(0, 'rgba(100,230,248,0)');
    grad.addColorStop(0.5, 'rgba(100,230,248,0.035)');
    grad.addColorStop(1, 'rgba(100,230,248,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.restore();
  };
})();

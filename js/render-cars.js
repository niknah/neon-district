/* =========================================================
   NEON DISTRICT — vehicles, lighting and previews
   ========================================================= */
(function () {
  'use strict';
  const NH = window.NH;
  const U = NH.util;
  const TAU = U.TAU;
  const R = NH.Renderer.prototype;
  const roundRect = NH.renderHelpers.roundRect;

  R.drawCarShadow = function (ctx, car) {
    const scale = car.renderScale || 1;
    ctx.save();
    ctx.translate(car.x + 5, car.y + 7);
    ctx.rotate(car.angle);
    ctx.fillStyle = 'rgba(0, 3, 6, 0.42)';
    roundRect(ctx, -38 * scale, -18 * scale, 76 * scale, 36 * scale, 9 * scale);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 2, 4, 0.22)';
    roundRect(ctx, -34 * scale, -15 * scale, 70 * scale, 32 * scale, 8 * scale);
    ctx.fill();
    ctx.restore();
  };

  R.drawVehicleLighting = function (ctx, game) {
    const all = game.traffic.concat(game.racers);
    for (const car of all) {
      if (!this.visible(car.x, car.y, 270)) continue;
      this.drawCarShadow(ctx, car);
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const car of all) {
      if (!this.visible(car.x, car.y, 300)) continue;
      const isPlayer = car.isPlayer;
      const isRace = car.isAI || isPlayer;
      const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
      const alpha = isPlayer ? 0.78 : isRace ? 0.62 : 0.42;
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);
      const sprite = isRace ? this.headlight : this.headlightWarm;
      ctx.globalAlpha = alpha * (car.isFinished ? 0.35 : 1);
      const scale = car.lengthScale || 1;
      ctx.drawImage(sprite, 22, -76 * scale, 285 * scale, 152 * scale);
      ctx.restore();

      // headlight bloom
      const hx1 = car.x + fx * 34 - fy * 11;
      const hy1 = car.y + fy * 34 + fx * 11;
      const hx2 = car.x + fx * 34 + fy * 11;
      const hy2 = car.y + fy * 34 - fx * 11;
      ctx.globalAlpha = alpha * 0.8;
      this.drawGlow(ctx, hx1, hy1, 19, isRace ? '#dffcff' : '#ffd39a', 0.7);
      this.drawGlow(ctx, hx2, hy2, 19, isRace ? '#dffcff' : '#ffd39a', 0.7);

      // tail light wash
      ctx.globalAlpha = 0.55;
      this.drawGlow(ctx, car.x - fx * 36, car.y - fy * 36, 26, '#ff3446', isRace ? 0.34 : 0.2, 0.8);

      if (isRace) {
        const accent = car.style.accent;
        ctx.globalAlpha = isPlayer ? 0.46 : 0.27;
        this.drawGlow(ctx, car.x, car.y, 48, accent, 0.48, 0.62);
      }
      if (isPlayer && car.boosting) {
        const bx = car.x - fx * 45;
        const by = car.y - fy * 45;
        ctx.globalAlpha = 0.6;
        this.drawGlow(ctx, bx, by, 36, '#6ffaff', 0.7, 0.55);
      }
    }
    ctx.restore();
  };

  R.drawVehicleBodies = function (ctx, game) {
    for (const car of game.traffic) {
      if (!this.visible(car.x, car.y, 100)) continue;
      const style = this.trafficStyle(car);
      car.lengthScale = 0.9;
      car.renderScale = 0.9;
      this.drawCar(ctx, car, style, { traffic: true, scale: 0.9 });
    }
    // races cars last, so the heroes read clearly
    const racers = game.racers.slice().sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of racers) {
      if (!this.visible(car.x, car.y, 100)) continue;
      car.lengthScale = 1;
      car.renderScale = 1;
      this.drawCar(ctx, car, car.style, { player: car.isPlayer, ai: car.isAI });
    }
  };

  R.trafficStyle = function (car) {
    if (car._renderStyle) return car._renderStyle;
    car._renderStyle = {
      body: car.color,
      bodyDark: car.dark,
      accent: '#ffb08a',
      glow: 'rgba(255,90,80,0.2)',
      rim: '#d5dde0',
      stripe: 'rgba(255,255,255,0.22)',
      number: ''
    };
    return car._renderStyle;
  };

  R.drawCar = function (ctx, car, style, opts = {}) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    this.drawCarBodyLocal(ctx, style, {
      steer: car.steerVisual || 0,
      wheelSpin: car.wheelSpin || 0,
      player: !!opts.player,
      traffic: !!opts.traffic,
      damage: car.damage || 0,
      number: car.number,
      boosting: car.boosting,
      scale: opts.scale || 1,
      finished: car.finished
    });
    ctx.restore();
  };

  R.drawCarBodyLocal = function (ctx, style, opts) {
    const scale = opts.scale || 1;
    const steer = opts.steer || 0;
    const player = opts.player;
    const traffic = opts.traffic;
    const damage = opts.damage || 0;
    const boosting = opts.boosting;
    const body = style.body;
    const dark = style.bodyDark;
    const accent = style.accent;
    const L = 76, W = 36;
    const halfL = L / 2, halfW = W / 2;

    ctx.save();
    ctx.scale(scale, scale);

    // tires
    const wheel = (x, y, front) => {
      ctx.save();
      ctx.translate(x, y);
      if (front) ctx.rotate(steer * 0.44);
      ctx.fillStyle = '#06090c';
      roundRect(ctx, -6.5, -3.8, 13, 7.6, 2.4);
      ctx.fill();
      ctx.fillStyle = 'rgba(127,151,159,0.19)';
      ctx.fillRect(-4.8, -3.2, 9.6, 1.1);
      ctx.restore();
    };
    wheel(23, -halfW, true);
    wheel(23, halfW, true);
    wheel(-23, -halfW, false);
    wheel(-23, halfW, false);

    // body
    const grad = ctx.createLinearGradient(0, -halfW, 0, halfW);
    grad.addColorStop(0, U.mixHex(body, '#ffffff', 0.15));
    grad.addColorStop(0.28, body);
    grad.addColorStop(0.78, body);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    roundRect(ctx, -halfL, -halfW, L, W, 9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(2,5,8,0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // nose / tail shading
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    roundRect(ctx, -halfL + 3, -halfW + 3, 10, W - 6, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(-halfL + 5, -halfW + 3, 30, 1.2);

    // racing stripe
    ctx.fillStyle = style.stripe;
    ctx.globalAlpha = player ? 0.95 : traffic ? 0.35 : 0.72;
    ctx.fillRect(14, -2.5, 23, 5);
    ctx.fillRect(-34, -2.5, 17, 5);
    ctx.globalAlpha = 1;

    // hood vents
    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(24, -11); ctx.lineTo(30, -11);
    ctx.moveTo(24, -7); ctx.lineTo(30, -7);
    ctx.moveTo(24, 7); ctx.lineTo(30, 7);
    ctx.moveTo(24, 11); ctx.lineTo(30, 11);
    ctx.stroke();

    // cabin glass + roof
    ctx.fillStyle = 'rgba(5,12,18,0.93)';
    ctx.beginPath();
    ctx.moveTo(15, -12.5);
    ctx.lineTo(22, -9.5);
    ctx.lineTo(22, 9.5);
    ctx.lineTo(15, 12.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(41,92,112,0.38)';
    ctx.beginPath();
    ctx.moveTo(16, -10.6);
    ctx.lineTo(20.5, -8.3);
    ctx.lineTo(20.5, 8.3);
    ctx.lineTo(16, 10.6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = U.shade(body, -0.055);
    roundRect(ctx, -16, -13.5, 31, 27, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // rear glass
    ctx.fillStyle = 'rgba(4,10,15,0.92)';
    ctx.beginPath();
    ctx.moveTo(-24, -11);
    ctx.lineTo(-16, -13);
    ctx.lineTo(-16, 13);
    ctx.lineTo(-24, 11);
    ctx.closePath();
    ctx.fill();

    // glass reflections
    const glassGrad = ctx.createLinearGradient(0, -12, 0, 12);
    glassGrad.addColorStop(0, 'rgba(186,245,255,0.2)');
    glassGrad.addColorStop(0.36, 'rgba(186,245,255,0.02)');
    glassGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glassGrad;
    ctx.beginPath();
    ctx.moveTo(15, -12.5);
    ctx.lineTo(22, -9.5);
    ctx.lineTo(22, 9.5);
    ctx.lineTo(15, 12.5);
    ctx.closePath();
    ctx.fill();

    // roof number / livery
    if (opts.number && !traffic) {
      ctx.fillStyle = U.rgba(accent, 0.92);
      ctx.font = '800 13px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.number, -1, 0.5);
      ctx.strokeStyle = U.rgba(accent, 0.3);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-10, -9);
      ctx.lineTo(9, -9);
      ctx.moveTo(-10, 9);
      ctx.lineTo(9, 9);
      ctx.stroke();
    }

    // side mirrors
    ctx.fillStyle = dark;
    ctx.fillRect(16, -halfW - 2.5, 5, 2.2);
    ctx.fillRect(16, halfW + 0.3, 5, 2.2);

    // headlights
    ctx.fillStyle = traffic ? 'rgba(255,231,188,0.72)' : 'rgba(233,254,255,0.97)';
    roundRect(ctx, 32.5, -13.5, 4.2, 6, 1.5);
    ctx.fill();
    roundRect(ctx, 32.5, 7.5, 4.2, 6, 1.5);
    ctx.fill();
    // headlight glow inside lens
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(34.8, -12.4, 1.2, 3.8);
    ctx.fillRect(34.8, 8.6, 1.2, 3.8);

    // tail lights
    ctx.fillStyle = 'rgba(255,50,64,0.96)';
    roundRect(ctx, -36.2, -13.4, 3.2, 5.3, 1.2);
    ctx.fill();
    roundRect(ctx, -36.2, 8.1, 3.2, 5.3, 1.2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,190,192,0.6)';
    ctx.fillRect(-35.4, -12.6, 1, 2.8);
    ctx.fillRect(-35.4, 8.9, 1, 2.8);

    // bumpers
    ctx.fillStyle = 'rgba(5,9,12,0.55)';
    roundRect(ctx, 35.2, -14, 3.4, W - 2, 1.5);
    ctx.fill();
    roundRect(ctx, -38, -13, 3.2, W - 4, 1.2);
    ctx.fill();

    if (damage > 25) {
      ctx.strokeStyle = `rgba(255,210,150,${Math.min(0.24, damage * 0.002)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-12, -17);
      ctx.lineTo(-3, -8);
      ctx.lineTo(-8, 3);
      ctx.stroke();
      ctx.fillStyle = 'rgba(12,12,12,0.3)';
      ctx.beginPath();
      ctx.arc(8, -8, 3.5, 0, TAU);
      ctx.fill();
    }

    if (boosting) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flame = ctx.createRadialGradient(-38, 0, 0, -38, 0, 24);
      flame.addColorStop(0, 'rgba(255,255,255,0.8)');
      flame.addColorStop(0.25, U.rgba(accent, 0.7));
      flame.addColorStop(0.65, U.rgba(accent, 0.15));
      flame.addColorStop(1, U.rgba(accent, 0));
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.ellipse(-44, 0, 18, 8, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  };

  R.drawParkedCar = function (ctx, car) {
    const style = {
      body: car.color,
      bodyDark: U.shade(car.color, -0.18),
      accent: '#c3d4da',
      stripe: 'rgba(220,232,236,0.18)',
      rim: '#aebec5',
      number: ''
    };
    const scale = (car.length || 60) / 76;
    ctx.save();
    ctx.translate(car.x + 3, car.y + 5);
    ctx.rotate(car.angle);
    ctx.fillStyle = 'rgba(0,3,6,0.38)';
    roundRect(ctx, -38 * scale, -18 * scale, 76 * scale, 36 * scale, 8 * scale);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    this.drawCarBodyLocal(ctx, style, { scale, traffic: true, steer: 0, number: '' });
    ctx.restore();
  };

  R.drawCarPreview = function (canvas, style) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.58, 2, w * 0.5, h * 0.58, w * 0.44);
    grad.addColorStop(0, U.rgba(style.accent, 0.15));
    grad.addColorStop(0.5, U.rgba(style.accent, 0.035));
    grad.addColorStop(1, U.rgba(style.accent, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w * 0.5 - 8, h * 0.55);
    ctx.scale(1.06, 1.06);
    ctx.fillStyle = 'rgba(0,3,6,0.55)';
    roundRect(ctx, -36, -14, 78, 34, 9);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.56, 2, w * 0.5, h * 0.56, 58);
    glow.addColorStop(0, U.rgba(style.accent, 0.24));
    glow.addColorStop(1, U.rgba(style.accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(w * 0.5 - 70, h * 0.5 - 40, 140, 80);
    ctx.restore();

    ctx.save();
    ctx.translate(w * 0.5 - 8, h * 0.53);
    this.drawCarBodyLocal(ctx, style, { scale: 1.06, steer: 0, number: style.numbers || '', player: true });
    ctx.restore();

    ctx.strokeStyle = U.rgba(style.accent, 0.24);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * 0.16, h * 0.82);
    ctx.lineTo(w * 0.84, h * 0.82);
    ctx.stroke();
  };
})();

/* =========================================================
   NEON DISTRICT — race orchestration & simulation
   ========================================================= */
(function () {
  'use strict';
  const NH = window.NH;
  const U = NH.util;
  const KMH = 0.235;

  class Game {
    constructor() {
      this.world = new NH.World();
      this.renderer = new NH.Renderer(this.world);
      this.sound = new NH.Sound();
      this.particles = new NH.Particles();
      this.TOTAL_LAPS = 3;
      this.state = 'menu';
      this.time = 0;
      this.raceTime = 0;
      this.lapStart = 0;
      this.bestLap = null;
      this.lastLap = null;
      this.newBest = false;
      this.player = null;
      this.racers = [];
      this.traffic = [];
      this.aiDrivers = [];
      this.finishOrder = [];
      this.showHud = false;
      this.resultsShown = false;
      this.finishTimer = 0;
      this.playerPosition = 1;
      this.skidmarks = [];
      this.wrongWayTimer = 0;
      this.shake = 0;
      this.lastImpactSound = -10;
      this.lastTrafficSound = -10;
      this.selectedCar = U.clamp(U.storage.get('car', 0), 0, U.CAR_STYLES.length - 1);
      this.cameraMode = U.storage.get('camera', 'chase');
      this.camera = {
        x: 2200, y: 4050, rotation: 0, zoom: 1,
        shakeX: 0, shakeY: 0, speed: 0
      };
      this.keys = {};
      this.touch = { steer: 0, gas: false, brake: false, drift: false, boost: false };
      this.countdown = { elapsed: 0, step: -1, goTimer: 0 };
      this.trafficSeed = 9931;
      this.isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      this.lastFrame = performance.now();
      this._loop = this.loop.bind(this);

      this.cacheDom();
      this.bindEvents();
      this.buildPreviews();
      this.setupMenuScene(true);
      this.lastFrame = performance.now();
      requestAnimationFrame(this._loop);
    }

    loop(now) {
      const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
      this.lastFrame = now;
      this.update(dt);
      this.renderer.render(this, dt);
      requestAnimationFrame(this._loop);
    }

    update(dt) {
      this.time += dt;
      if (this.state === 'menu') {
        this.updateMenu(dt);
      } else if (this.state === 'countdown') {
        this.updateCountdown(dt);
      } else if (this.state === 'racing') {
        this.updateRace(dt);
      } else if (this.state === 'finished') {
        this.updateFinished(dt);
      } else if (this.state === 'paused') {
        // Simulation is intentionally frozen; only camera drift stops too.
      }
      if (this.state !== 'paused') {
        this.updateCamera(dt);
      }
      this.sound.update(dt, this.telemetry());
      this.updateHud(dt);
    }

    telemetry() {
      if (!this.player) return null;
      let rpm = this.player.rpm;
      if (this.state === 'countdown') {
        rpm = 0.16 + (this.inputThrottle() || 0) * 0.55;
      }
      return {
        rpm,
        speed: this.player.speed,
        throttle: this.state === 'countdown' ? this.inputThrottle() : this.player.controls.throttle,
        drift: this.player.driftAmount,
        boost: this.player.boosting
      };
    }

    inputThrottle() {
      let value = 0;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) value = 1;
      if (this.touch.gas) value = 1;
      return value;
    }

    /* ---------------- scene setup ---------------- */

    setupMenuScene(snap = false) {
      this.state = 'menu';
      this.showHud = false;
      this.resultsShown = false;
      this.raceTime = 0;
      this.lapStart = 0;
      this.bestLap = null;
      this.finishOrder = [];
      this.skidmarks.length = 0;
      this.particles.clear();
      this.createRacers();
      this.createTraffic(17);
      this.wrongWayTimer = 0;
      this.inputReset();
      this.sound.stopEngine();
      this.dom.body.classList.remove('race-active');
      this.dom.hud.classList.add('is-hidden');
      this.dom.pause.classList.add('is-hidden');
      this.dom.results.classList.add('is-hidden');
      this.dom.countdown.classList.add('is-hidden');
      this.dom.menu.classList.remove('is-hidden');
      this.dom.menu.classList.remove('is-leaving');
      this.dom.touch.classList.add('is-hidden');
      this.dom.wrongWay.classList.remove('is-visible');
      if (snap) this.snapMenuCamera();
      else this.snapMenuCamera();
    }

    createRacers() {
      const route = this.world.route;
      const style = U.CAR_STYLES[this.selectedCar];
      const start = route.start;
      const normalX = -start.dy, normalY = start.dx;
      const baseX = start.x + 138;
      const baseY = start.y;
      const lane = 30;
      const angle = start.angle;

      const makeGridCar = (index, isPlayer, driverDef) => {
        const front = index < 2;
        const side = index % 2 === 0 ? 1 : -1;
        const x = baseX + (front ? 0 : -78);
        const y = baseY + normalY * lane * side;
        const carStyle = isPlayer ? style : this.makeAIStyle(driverDef);
        const carStats = isPlayer ? style.stats : {
          topSpeed: 952 + (driverDef.persona === 'aggressive' ? 20 : 0),
          accel: 575,
          grip: 8.65,
          turn: 2.92,
          mass: 1.06,
          nitro: 80
        };
        const car = new NH.Car({
          x, y, angle,
          stats: { ...carStats },
          style: carStyle,
          name: isPlayer ? 'YOU' : driverDef.name,
          isPlayer,
          isAI: !isPlayer,
          number: isPlayer ? style.numbers : ['11', '24', '99'][index - 1]
        });
        car.colors = carStyle;
        return car;
      };

      this.player = makeGridCar(0, true, null);
      this.player.nextCheckpoint = 0;
      this.player.lap = 1;
      this.player.nitro = this.player.nitroMax;
      this.player.lastLapAt = -10;
      this.player.damage = 0;
      const pProj = route.project(this.player.x, this.player.y);
      this.player.routeHint = pProj.index;
      this.player.routeDistance = pProj.distance;

      const aiCars = U.AI_DEFS.map((def, i) => makeGridCar(i + 1, false, def));
      this.aiDrivers = aiCars.map((car, i) => new NH.AIDriver(car, this.world, U.AI_DEFS[i], i));
      this.racers = [this.player, ...aiCars];
      this.finishOrder = [];
      this.playerPosition = 1;
      this.bestLap = null;
      this.lastLap = null;
      this.newBest = false;
      this.raceTime = 0;
      this.lapStart = 0;
    }

    makeAIStyle(def) {
      return {
        body: def.color,
        bodyDark: def.bodyDark,
        accent: def.accent,
        glow: U.rgba(def.accent, 0.38),
        rim: def.accent,
        stripe: def.accent,
        numbers: ''
      };
    }

    createTraffic(count = 17) {
      this.trafficSeed = (this.trafficSeed * 1664525 + 1013904223) >>> 0;
      const rng = U.mulberry32(this.trafficSeed);
      const traffic = [];
      const start = this.world.route.start;
      let guard = 0;
      while (traffic.length < count && guard < 300) {
        guard++;
        const car = new NH.TrafficCar(this.world, rng);
        if (U.dist(car.x, car.y, start.x, start.y) < 520) continue;
        if (this.racers.some((r) => U.dist(car.x, car.y, r.x, r.y) < 160)) continue;
        if (traffic.some((t) => U.dist(car.x, car.y, t.x, t.y) < 95)) continue;
        traffic.push(car);
      }
      this.traffic = traffic;
    }

    resetRace() {
      this.createRacers();
      this.createTraffic(18);
      this.skidmarks.length = 0;
      this.particles.clear();
      this.finishOrder = [];
      this.finishTimer = 0;
      this.resultsShown = false;
      this.raceTime = 0;
      this.lapStart = 0;
      this.bestLap = null;
      this.lastLap = null;
      this.wrongWayTimer = 0;
      this.playerPosition = 1;
      this.player.nextCheckpoint = 0;
      this.player.lap = 1;
      this.player.lastLapAt = -10;
      this.player.damage = 0;
      this.player.nitro = this.player.nitroMax;
      this.shake = 0;
      this.buildCpDots();
    }

    beginCountdown() {
      this.state = 'countdown';
      this.resultsShown = false;
      this.showHud = true;
      this.countdown = { elapsed: 0, step: 0, goTimer: 0 };
      this.dom.countdown.classList.remove('is-hidden');
      this.dom.pause.classList.add('is-hidden');
      this.dom.results.classList.add('is-hidden');
      this.dom.hud.classList.remove('is-hidden');
      this.dom.wrongWay.classList.remove('is-visible');
      this.dom.body.classList.add('race-active');
      this.dom.touch.classList.toggle('is-hidden', !this.isTouch);
      this.showCountdownStep(0);
      this.snapRaceCamera();
      this.sound.startEngine();
    }

    /* ---------------- simulation ---------------- */

    updateMenu(dt) {
      this.world.update(dt);
      for (const t of this.traffic) t.update(dt, this);
      this.particles.update(dt);
      this.updateSkidmarks(dt);
    }

    updateCountdown(dt) {
      const c = this.countdown;
      c.elapsed += dt;
      const step = Math.min(3, Math.floor(c.elapsed));
      if (step !== c.step) {
        c.step = step;
        this.showCountdownStep(step);
        this.sound.countdownTick(step === 3);
      }
      for (const t of this.traffic) t.update(dt, this);
      this.particles.update(dt);
      this.world.update(dt);
      this.updateSkidmarks(dt);
      if (c.elapsed >= 3) {
        this.state = 'racing';
        this.raceTime = 0;
        this.lapStart = 0;
        c.goTimer = 0.9;
      }
    }

    updateRace(dt) {
      this.raceTime += dt;
      this.world.update(dt);
      if (this.countdown.goTimer > 0) {
        this.countdown.goTimer -= dt;
        if (this.countdown.goTimer <= 0) {
          this.dom.countdown.classList.add('is-hidden');
        }
      }

      const controls = this.playerControls();
      this.player.setControls(controls);
      const impacts = this.player.update(dt, this.world);
      this.handleImpacts(this.player, impacts);
      this.updateCarFX(this.player, dt);
      this.updateRouteProgress(this.player);

      for (const driver of this.aiDrivers) {
        driver.update(dt, this);
        const aiImpacts = driver.car.groundImpacts || [];
        this.handleImpacts(driver.car, aiImpacts, true);
        this.updateCarFX(driver.car, dt);
      }

      for (const t of this.traffic) {
        t.update(dt, this);
        if (t.speed > 230 && Math.random() < dt * 6) {
          this.particles.spray(t.x - Math.cos(t.angle) * 18, t.y - Math.sin(t.angle) * 18, -Math.cos(t.angle) * 30, -Math.sin(t.angle) * 30, 0.4);
        }
      }

      this.resolveCarPairs();

      // Keep cars out of architecture after vehicle-to-vehicle shoves.
      for (const car of this.racers) {
        if (car.isPlayer) continue;
        const extra = this.world.resolveCar(car);
        if (extra.length) this.handleImpacts(car, extra, true);
      }

      this.updateRouteProgress(this.player);
      this.checkCheckpoints();
      this.updateWrongWay(dt);
      this.particles.update(dt);
      this.updateSkidmarks(dt);

      this.playerPosition = this.computePosition();
    }

    updateFinished(dt) {
      this.finishTimer += dt;
      this.player.setControls({ throttle: 0, brake: 0.25, steer: 0 });
      const impacts = this.player.update(dt, this.world);
      this.handleImpacts(this.player, impacts);
      this.updateCarFX(this.player, dt);
      for (const t of this.traffic) t.update(dt, this);
      this.particles.update(dt);
      this.world.update(dt);
      this.updateSkidmarks(dt);
      if (!this.resultsShown && this.finishTimer > 1.25) {
        this.resultsShown = true;
        this.showResults();
      }
    }

    playerControls() {
      let throttle = 0, brake = 0;
      if (this.keys['KeyW'] || this.keys['ArrowUp'] || this.touch.gas) throttle = 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown'] || this.touch.brake) brake = 1;
      let steer = 0;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) steer -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) steer += 1;
      steer += this.touch.steer;
      const handbrake = !!(this.keys['Space'] || this.touch.drift);
      const boost = !!(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touch.boost);
      return {
        throttle: U.clamp(throttle, 0, 1),
        brake: U.clamp(brake, 0, 1),
        steer: U.clamp(steer, -1, 1),
        handbrake,
        boost
      };
    }

    updateRouteProgress(car) {
      const proj = this.world.route.project(car.x, car.y, car.routeHint);
      car.routeHint = proj.index;
      car.routeDistance = proj.distance;
      car.routeTangent = { x: proj.dx, y: proj.dy };
    }

    checkCheckpoints() {
      const p = this.player;
      const route = this.world.route;
      const cps = route.checkpoints;
      if (p.nextCheckpoint < cps.length) {
        const cp = cps[p.nextCheckpoint];
        if (U.dist(p.x, p.y, cp.x, cp.y) < cp.radius) {
          p.nextCheckpoint++;
          p.nitro = Math.min(p.nitroMax, p.nitro + 16);
          this.sound.checkpoint();
          this.particles.boost(cp.x, cp.y, p.angle + Math.PI, p.style.accent);
          this.toast(p.nextCheckpoint >= cps.length ? 'FINISH LINE AHEAD' : `CHECKPOINT ${p.nextCheckpoint} / ${cps.length}`);
          this.updateCpDots();
        }
      } else {
        const start = route.start;
        const d = U.dist(p.x, p.y, start.x, start.y);
        const facing = p.forwardX * start.dx + p.forwardY * start.dy;
        if (d < 168 && facing > 0.15 && this.raceTime - (p.lastLapAt || -10) > 3) {
          p.lastLapAt = this.raceTime;
          this.completeLap();
        }
      }
    }

    completeLap() {
      const p = this.player;
      const lapTime = this.raceTime - this.lapStart;
      this.lastLap = lapTime;
      if (!this.bestLap || lapTime < this.bestLap) this.bestLap = lapTime;
      this.lapStart = this.raceTime;
      p.lap++;
      p.nextCheckpoint = 0;
      p.nitro = Math.min(p.nitroMax, p.nitro + 20);
      this.sound.lap();
      this.updateCpDots();

      if (p.lap > this.TOTAL_LAPS) {
        this.finishRace();
        return;
      }
      const remaining = this.TOTAL_LAPS - p.lap;
      if (remaining === 0) this.toast('FINAL LAP');
      else this.toast(`LAP ${p.lap} / ${this.TOTAL_LAPS}`);
      this.playerPosition = this.computePosition();
    }

    finishRace() {
      if (this.state === 'finished') return;
      this.state = 'finished';
      this.finishTimer = 0;
      this.resultsShown = false;
      this.showHud = true;
      this.player.finished = true;
      this.player.finishTime = this.raceTime;
      this.player.lap = this.TOTAL_LAPS + 1;
      this.finishOrder.push({ car: this.player, time: this.raceTime, isPlayer: true });
      this.playerPosition = this.finishOrder.length;
      this.sound.finish(this.playerPosition === 1);
      this.sound.stopEngine();
      const bestKey = 'bestLap.' + U.CAR_STYLES[this.selectedCar].id;
      const oldBest = U.storage.get(bestKey, null);
      if (!oldBest || this.bestLap < oldBest) {
        U.storage.set(bestKey, this.bestLap);
        this.newBest = true;
      }
      this.toast(this.playerPosition === 1 ? 'RACE WON' : 'RACE COMPLETE');
    }

    onAIFinish(driver) {
      if (!driver || driver._recordedFinish) return;
      driver._recordedFinish = true;
      this.finishOrder.push({ car: driver.car, time: this.raceTime, isPlayer: false });
      if (this.state === 'racing') {
        this.toast(`${driver.car.name} FINISHED`);
      }
    }

    computePosition() {
      if (!this.player) return 1;
      const entries = this.racers.map((car) => {
        if (car.finished) {
          const finished = this.finishOrder.find((f) => f.car === car);
          return { car, progress: 1e12 - (finished ? finished.time : 9999) };
        }
        return { car, progress: (car.lap - 1) * this.world.route.length + car.routeDistance };
      });
      entries.sort((a, b) => b.progress - a.progress);
      const idx = entries.findIndex((e) => e.car === this.player);
      return idx < 0 ? 1 : idx + 1;
    }

    playerLapProgress() {
      if (!this.player) return 0;
      if (this.player.finished) return this.TOTAL_LAPS * this.world.route.length;
      return (this.player.lap - 1) * this.world.route.length + this.player.routeDistance;
    }

    resolveCarPairs() {
      const all = this.racers.concat(this.traffic);
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i], b = all[j];
          let dx = b.x - a.x, dy = b.y - a.y;
          let d = Math.hypot(dx, dy);
          const min = (a.radius || 27) + (b.radius || 25);
          if (d >= min || d === 0) continue;
          const nx = dx / d, ny = dy / d;
          const overlap = min - d;
          const ma = a.isAI || a.isPlayer ? 1.05 : 0.82;
          const mb = b.isAI || b.isPlayer ? 1.05 : 0.82;
          const total = ma + mb;
          a.x -= nx * overlap * (mb / total);
          a.y -= ny * overlap * (mb / total);
          b.x += nx * overlap * (ma / total);
          b.y += ny * overlap * (ma / total);

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          let force = 0;
          if (vn < 0) {
            const e = 0.26;
            const jimp = -(1 + e) * vn / (1 / ma + 1 / mb);
            a.vx -= (jimp / ma) * nx;
            a.vy -= (jimp / ma) * ny;
            b.vx += (jimp / mb) * nx;
            b.vy += (jimp / mb) * ny;
            force = Math.abs(vn);
            a.vx *= 0.93; a.vy *= 0.93;
            b.vx *= 0.93; b.vy *= 0.93;
          }
          a.speed = Math.hypot(a.vx, a.vy);
          b.speed = Math.hypot(b.vx, b.vy);

          const playerInvolved = a.isPlayer || b.isPlayer;
          if (playerInvolved && force > 45) {
            this.shake = Math.min(13, this.shake + force * 0.023);
            if (this.time - this.lastImpactSound > 0.12) {
              this.sound.impact(U.clamp(force / 420, 0.18, 1));
              this.lastImpactSound = this.time;
            }
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
            this.particles.sparks(mx, my, nx, ny, U.clamp(force / 300, 0.3, 1.4));
            const player = a.isPlayer ? a : b;
            player.damage = Math.min(100, player.damage + force * 0.022);
          } else if (force > 150) {
            this.particles.sparks((a.x + b.x) / 2, (a.y + b.y) / 2, nx, ny, 0.4);
          }
          for (const car of [a, b]) {
            if (!car.isAI && !car.isPlayer) {
              car.stun = Math.max(car.stun || 0, Math.min(2, 0.5 + force / 700));
            }
          }
        }
      }
    }

    handleImpacts(car, impacts, quiet = false) {
      if (!impacts || !impacts.length) return;
      for (const impact of impacts) {
        if (!impact || impact.force < 45) continue;
        const force = impact.force;
        if (car.isPlayer) {
          this.shake = Math.min(17, this.shake + force * 0.032);
          if (this.time - this.lastImpactSound > 0.12) {
            this.sound.impact(U.clamp(force / 620, 0.15, 1));
            this.lastImpactSound = this.time;
          }
        }
        if (force > 70) {
          this.particles.sparks(impact.x, impact.y, impact.nx, impact.ny, U.clamp(force / 500, 0.2, 1.4));
          if (Math.random() < 0.3) {
            this.particles.smoke(impact.x, impact.y, -impact.nx * 40, -impact.ny * 40, 'rgba(140,153,160,0.24)', 6, 0.6);
          }
        }
        if (car.isPlayer && !quiet) car.damage = Math.min(100, car.damage + force * 0.012);
      }
    }

    updateCarFX(car, dt) {
      const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
      const rx = -fy, ry = fx;
      const rearX = car.x - fx * 24;
      const rearY = car.y - fy * 24;
      const speed = car.speed || 0;

      if (speed > 200 && car.onRoad) {
        car._sprayTimer = (car._sprayTimer || 0) + dt;
        if (car._sprayTimer > 0.055) {
          car._sprayTimer = 0;
          const side = Math.random() < 0.5 ? -1 : 1;
          this.particles.spray(
            rearX + rx * 12 * side + (Math.random() - 0.5) * 8,
            rearY + ry * 12 * side + (Math.random() - 0.5) * 8,
            -fx * (25 + Math.random() * 40) + (Math.random() - 0.5) * 35,
            -fy * (25 + Math.random() * 40) + (Math.random() - 0.5) * 35,
            U.clamp(speed / 700, 0.2, 1)
          );
        }
      }

      if (car.drifting || (car.controls.handbrake && speed > 120)) {
        car._skidTimer = (car._skidTimer || 0) + dt;
        if (car._skidTimer > 0.018) {
          car._skidTimer = 0;
          for (const side of [-1, 1]) {
            this.addSkid(rearX + rx * 12 * side, rearY + ry * 12 * side, car.angle, 6.4);
          }
        }
        if (Math.random() < dt * 46) {
          const side = Math.random() < 0.5 ? -1 : 1;
          this.particles.smoke(
            rearX + rx * 13 * side, rearY + ry * 13 * side,
            -car.vx * 0.08 + (Math.random() - 0.5) * 30,
            -car.vy * 0.08 + (Math.random() - 0.5) * 30,
            'rgba(173,198,208,0.25)',
            7 + Math.random() * 8, 0.7 + Math.random() * 0.5
          );
        }
      }

      if (car.boosting && Math.random() < dt * 55) {
        this.particles.boost(car.x, car.y, car.angle, car.style.accent);
      }

      if (car.damage > 52 && Math.random() < dt * (car.damage / 16)) {
        this.particles.smoke(
          car.x + (Math.random() - 0.5) * 18,
          car.y + (Math.random() - 0.5) * 18,
          -car.vx * 0.1, -car.vy * 0.1,
          car.damage > 80 ? 'rgba(50,58,60,0.4)' : 'rgba(110,120,124,0.28)',
          8, 0.9
        );
      }
    }

    addSkid(x, y, angle, width) {
      if (this.skidmarks.length > 620) this.skidmarks.shift();
      this.skidmarks.push({ x, y, angle, width, life: 13, maxLife: 13 });
    }

    updateSkidmarks(dt) {
      for (let i = this.skidmarks.length - 1; i >= 0; i--) {
        const s = this.skidmarks[i];
        s.life -= dt;
        if (s.life <= 0) this.skidmarks.splice(i, 1);
      }
    }

    updateWrongWay(dt) {
      const p = this.player;
      if (!p || !p.routeTangent) {
        this.wrongWayTimer = 0;
        return;
      }
      const dot = (p.vx * p.routeTangent.x + p.vy * p.routeTangent.y) / Math.max(1, p.speed);
      if (p.speed > 95 && dot < -0.28) this.wrongWayTimer += dt;
      else this.wrongWayTimer = Math.max(0, this.wrongWayTimer - dt * 2.2);
      this.dom.wrongWay.classList.toggle('is-visible', this.wrongWayTimer > 0.65);
    }

    /* ---------------- camera ---------------- */

    menuCameraTarget() {
      const t = this.time;
      return {
        x: 2210 + Math.sin(t * 0.09) * 25,
        y: 4060 + Math.sin(t * 0.13 + 1.2) * 16,
        rotation: 0.045 + Math.sin(t * 0.07) * 0.014,
        zoom: 0.96
      };
    }

    snapMenuCamera() {
      const target = this.menuCameraTarget();
      this.camera.x = target.x;
      this.camera.y = target.y;
      this.camera.rotation = target.rotation;
      this.camera.zoom = target.zoom;
      this.camera.shakeX = this.camera.shakeY = 0;
    }

    snapRaceCamera() {
      if (!this.player) return;
      const p = this.player;
      const look = 70;
      this.camera.x = p.x + p.forwardX * look;
      this.camera.y = p.y + p.forwardY * look;
      this.camera.rotation = this.cameraMode === 'chase' ? -p.angle - Math.PI / 2 : 0;
      this.camera.zoom = this.baseZoom(true);
      this.camera.shakeX = this.camera.shakeY = 0;
    }

    baseZoom(snap = false) {
      const h = this.renderer.h || window.innerHeight;
      const speed = this.player ? this.player.speed : 0;
      const base = U.clamp(h / 900, 0.7, 1.18);
      if (snap) return base * 0.97;
      return base * (1 - U.clamp(speed / 1120, 0, 1) * 0.15);
    }

    updateCamera(dt) {
      const cam = this.camera;
      let tx, ty, tr, tz, lambda = 4.4, rotLambda = 3.0;
      if (this.state === 'menu') {
        const target = this.menuCameraTarget();
        tx = target.x; ty = target.y; tr = target.rotation; tz = target.zoom;
        lambda = 1.2; rotLambda = 1.2;
      } else if (this.state === 'finished') {
        const p = this.player;
        const orbit = this.time * 0.2;
        tx = p.x + Math.cos(orbit) * 155;
        ty = p.y + Math.sin(orbit * 0.8) * 95;
        tr = 0.02;
        tz = this.baseZoom() * (0.94 + Math.sin(this.time * 0.2) * 0.02);
        lambda = 1.5; rotLambda = 1.2;
      } else if (this.state === 'paused') {
        return;
      } else {
        const p = this.player;
        if (!p) return;
        const speed = p.speed;
        const look = this.cameraMode === 'chase' ? 52 + speed * 0.13 : 25 + speed * 0.06;
        tx = p.x + p.forwardX * look;
        ty = p.y + p.forwardY * look;
        tr = this.cameraMode === 'chase' ? -p.angle - Math.PI / 2 : 0;
        tz = this.baseZoom();
        if (this.state === 'countdown') { tx = p.x; ty = p.y; tz = this.baseZoom(true); }
        lambda = this.state === 'countdown' ? 3.0 : 4.8;
        rotLambda = this.state === 'countdown' ? 3.5 : 2.9;
      }
      cam.x = U.damp(cam.x, tx, lambda, dt);
      cam.y = U.damp(cam.y, ty, lambda, dt);
      cam.rotation = U.dampAngle(cam.rotation, tr, rotLambda, dt);
      cam.zoom = U.damp(cam.zoom, tz, 3.2, dt);
      cam.speed = this.player ? this.player.speed : 0;

      this.shake = Math.max(0, this.shake - dt * 34);
      if (this.shake > 0.3) {
        cam.shakeX = (Math.random() * 2 - 1) * this.shake;
        cam.shakeY = (Math.random() * 2 - 1) * this.shake;
      } else {
        cam.shakeX = U.damp(cam.shakeX, 0, 12, dt);
        cam.shakeY = U.damp(cam.shakeY, 0, 12, dt);
      }
    }

    toggleCamera() {
      this.cameraMode = this.cameraMode === 'chase' ? 'north' : 'chase';
      U.storage.set('camera', this.cameraMode);
      this.toast(this.cameraMode === 'chase' ? 'CAMERA: CHASE' : 'CAMERA: NORTH-UP');
      this.sound.click();
    }

    getTargetCheckpoint() {
      if (!this.player) return null;
      const route = this.world.route;
      if (this.player.nextCheckpoint < route.checkpoints.length) {
        return route.checkpoints[this.player.nextCheckpoint];
      }
      const s = route.start;
      return {
        x: s.x, y: s.y, dx: s.dx, dy: s.dy,
        distance: 0, isFinish: true
      };
    }

    inputReset() {
      this.keys = {};
      this.touch = { steer: 0, gas: false, brake: false, drift: false, boost: false };
      if (this.dom && this.dom.joystickKnob) this.dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
      for (const btn of document.querySelectorAll('.pedal')) btn.classList.remove('is-active');
    }

    /* ---------------- DOM & input ---------------- */

    cacheDom() {
      const $ = (id) => document.getElementById(id);
      this.dom = {
        body: document.body,
        app: $('app'),
        canvas: $('game-canvas'),
        menu: $('menu'),
        hud: $('hud'),
        countdown: $('countdown'),
        countdownNumber: $('countdown-number'),
        countdownCaption: document.querySelector('.countdown-caption'),
        countdownLights: Array.from(document.querySelectorAll('.start-lights i')),
        pause: $('pause'),
        results: $('results'),
        touch: $('touch-controls'),
        joystick: $('joystick'),
        joystickKnob: $('joystick-knob'),
        touchGas: $('touch-gas'),
        touchBrake: $('touch-brake'),
        touchDrift: $('touch-drift'),
        touchBoost: $('touch-boost'),
        startButton: $('start-race'),
        carSelect: $('car-select'),
        carCards: Array.from(document.querySelectorAll('.car-card')),
        carCanvases: Array.from(document.querySelectorAll('.car-thumb canvas')),
        positionNum: $('position-num'),
        positionSuffix: $('position-suffix'),
        positionTotal: $('position-total'),
        lapCurrent: $('lap-current'),
        cpCurrent: $('cp-current'),
        cpTotal: $('cp-total'),
        cpDots: $('cp-dots'),
        raceTime: $('race-time'),
        lapTime: $('lap-time'),
        wrongWay: $('wrong-way'),
        centerToast: $('center-toast'),
        districtName: $('district-name'),
        radioStation: $('radio-station'),
        boostFill: $('boost-fill'),
        boostValue: $('boost-value'),
        speedValue: $('speed-value'),
        gearValue: $('gear-value'),
        flash: $('flash'),
        muteButton: $('mute-button'),
        globalMute: $('global-mute'),
        resumeButton: $('resume-race'),
        restartButton: $('restart-race'),
        quitButton: $('quit-race'),
        raceAgain: $('race-again'),
        backGarage: $('back-garage'),
        resultsHeading: $('results-heading'),
        resultsCopy: $('results-copy'),
        resultsPosition: $('results-position'),
        resultsSuffix: $('results-suffix'),
        resultsTime: $('results-time'),
        resultsBest: $('results-best'),
        resultsSpeed: $('results-speed'),
        standings: $('standings')
      };
      this._toastTimer = 0;
      this._districtTimer = 0;
    }

    bindEvents() {
      window.addEventListener('resize', () => this.renderer.resize());
      window.addEventListener('orientationchange', () => setTimeout(() => this.renderer.resize(), 180));

      document.addEventListener('keydown', (e) => {
        const code = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
          e.preventDefault();
        }
        if (e.repeat) {
          this.keys[code] = true;
          return;
        }
        this.keys[code] = true;
        this.sound.ensure();

        if (code === 'Enter') {
          if (this.state === 'menu') this.startRace();
          else if (this.state === 'finished' && this.resultsShown) this.raceAgain();
        } else if (code === 'Escape' || code === 'KeyP') {
          if (this.state === 'paused') this.resumeRace();
          else if (this.state === 'racing' || this.state === 'countdown') this.pauseRace();
        } else if (code === 'KeyR') {
          if (this.state === 'paused' || this.state === 'finished') this.raceAgain();
        } else if (code === 'KeyC') {
          if (this.state === 'racing' || this.state === 'countdown') this.toggleCamera();
        } else if (code === 'KeyM') {
          this.toggleMute();
        }
      });

      document.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });

      window.addEventListener('blur', () => {
        this.keys = {};
        if (this.state === 'racing' || this.state === 'countdown') this.pauseRace();
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden && (this.state === 'racing' || this.state === 'countdown')) {
          this.pauseRace();
        }
      });

      if (this.dom.startButton) {
        this.dom.startButton.addEventListener('click', () => {
          this.sound.ensure();
          this.sound.click();
          this.startRace();
        });
      }

      for (const card of this.dom.carCards) {
        card.addEventListener('click', () => {
          const idx = Number(card.dataset.car) || 0;
          this.selectCar(idx);
          this.sound.ensure();
          this.sound.click();
        });
      }

      for (const btn of [this.dom.muteButton, this.dom.globalMute]) {
        if (btn) btn.addEventListener('click', () => this.toggleMute());
      }

      if (this.dom.resumeButton) this.dom.resumeButton.addEventListener('click', () => this.resumeRace());
      if (this.dom.restartButton) this.dom.restartButton.addEventListener('click', () => this.raceAgain());
      if (this.dom.quitButton) this.dom.quitButton.addEventListener('click', () => this.quitToGarage());
      if (this.dom.raceAgain) this.dom.raceAgain.addEventListener('click', () => this.raceAgain());
      if (this.dom.backGarage) this.dom.backGarage.addEventListener('click', () => this.quitToGarage());

      this.bindTouch();
      this.dom.canvas.addEventListener('pointerdown', () => this.sound.ensure());
    }

    bindTouch() {
      const stick = this.dom.joystick;
      const knob = this.dom.joystickKnob;
      if (!stick || !knob) return;
      let activeId = null;

      const updateStick = (event) => {
        const rect = stick.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const max = rect.width * 0.34;
        let dx = event.clientX - cx;
        let dy = event.clientY - cy;
        const d = Math.hypot(dx, dy);
        if (d > max) {
          dx = (dx / d) * max;
          dy = (dy / d) * max;
        }
        this.touch.steer = U.clamp(dx / max, -1, 1);
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      };

      const endStick = () => {
        activeId = null;
        this.touch.steer = 0;
        knob.style.transform = 'translate(-50%, -50%)';
        stick.classList.remove('is-active');
      };

      stick.addEventListener('pointerdown', (e) => {
        activeId = e.pointerId;
        stick.setPointerCapture(e.pointerId);
        stick.classList.add('is-active');
        this.sound.ensure();
        updateStick(e);
        e.preventDefault();
      });
      stick.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activeId) return;
        updateStick(e);
        e.preventDefault();
      });
      stick.addEventListener('pointerup', (e) => {
        if (e.pointerId === activeId) endStick();
      });
      stick.addEventListener('pointercancel', endStick);

      const bindPedal = (el, key) => {
        if (!el) return;
        const down = (e) => {
          el.setPointerCapture(e.pointerId);
          this.touch[key] = true;
          el.classList.add('is-active');
          this.sound.ensure();
          e.preventDefault();
        };
        const up = () => {
          this.touch[key] = false;
          el.classList.remove('is-active');
        };
        el.addEventListener('pointerdown', down);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
        el.addEventListener('pointerleave', (e) => {
          if (e.buttons === 0) up();
        });
      };
      bindPedal(this.dom.touchGas, 'gas');
      bindPedal(this.dom.touchBrake, 'brake');
      bindPedal(this.dom.touchDrift, 'drift');
      bindPedal(this.dom.touchBoost, 'boost');
    }

    selectCar(index) {
      this.selectedCar = U.clamp(index, 0, U.CAR_STYLES.length - 1);
      U.storage.set('car', this.selectedCar);
      for (const card of this.dom.carCards) {
        const on = Number(card.dataset.car) === this.selectedCar;
        card.classList.toggle('is-selected', on);
        card.setAttribute('aria-checked', on ? 'true' : 'false');
      }
      const style = U.CAR_STYLES[this.selectedCar];
      if (this.dom.menu) this.dom.menu.style.setProperty('--selected-accent', style.accent);
    }

    buildPreviews() {
      this.dom.carCanvases.forEach((canvas, i) => {
        const style = U.CAR_STYLES[i % U.CAR_STYLES.length];
        this.renderer.drawCarPreview(canvas, style);
      });
      this.selectCar(this.selectedCar);
    }

    toggleMute() {
      this.sound.ensure();
      const muted = this.sound.toggleMute();
      this.toast(muted ? 'AUDIO MUTED' : 'AUDIO ON');
    }

    /* ---------------- flow ---------------- */

    startRace() {
      if (this.state === 'countdown' || this.state === 'racing') return;
      this.resetRace();
      this.beginCountdown();
      this.dom.menu.classList.add('is-leaving');
      setTimeout(() => {
        if (this.state !== 'menu') this.dom.menu.classList.add('is-hidden');
      }, 420);
    }

    pauseRace() {
      if (this.state !== 'racing' && this.state !== 'countdown') return;
      this._resumeState = this.state;
      this.state = 'paused';
      this.inputReset();
      this.dom.pause.classList.remove('is-hidden');
      this.dom.body.classList.remove('race-active');
      this.sound.stopEngine();
      this.sound.click();
    }

    resumeRace() {
      if (this.state !== 'paused') return;
      this.state = this._resumeState || 'racing';
      this.dom.pause.classList.add('is-hidden');
      this.dom.body.classList.add('race-active');
      this.sound.ensure();
      this.sound.startEngine();
      this.sound.click();
      this.lastFrame = performance.now();
    }

    raceAgain() {
      this.dom.pause.classList.add('is-hidden');
      this.dom.results.classList.add('is-hidden');
      this.dom.menu.classList.add('is-hidden');
      this.resultsShown = false;
      this.resetRace();
      this.beginCountdown();
    }

    quitToGarage() {
      this.dom.pause.classList.add('is-hidden');
      this.dom.results.classList.add('is-hidden');
      this.dom.menu.classList.remove('is-hidden', 'is-leaving');
      this.resetRace();
      this.setupMenuScene(true);
      this.sound.stopEngine();
      this.sound.startMusic();
    }

    /* ---------------- countdown / HUD ---------------- */

    showCountdownStep(step) {
      const el = this.dom.countdownNumber;
      if (!el) return;
      el.classList.remove('go', 'pop');
      if (step >= 3) {
        el.textContent = 'GO';
        el.classList.add('go');
        if (this.dom.countdownCaption) this.dom.countdownCaption.textContent = 'FULL SEND';
      } else {
        el.textContent = String(3 - step);
        if (this.dom.countdownCaption) this.dom.countdownCaption.textContent = 'HOLD THE LINE';
      }
      void el.offsetWidth;
      el.classList.add('pop');
      if (this.dom.countdownLights) {
        this.dom.countdownLights.forEach((lamp, i) => {
          if (lamp.classList.contains('green')) {
            lamp.classList.toggle('on', step >= 3);
          } else {
            lamp.classList.toggle('on', step >= 0 && i <= step);
          }
        });
      }
    }

    buildCpDots() {
      if (!this.dom.cpDots) return;
      const count = this.world.route.checkpoints.length;
      this.dom.cpDots.innerHTML = '';
      for (let i = 0; i < count; i++) {
        const dot = document.createElement('i');
        this.dom.cpDots.appendChild(dot);
      }
      if (this.dom.cpTotal) this.dom.cpTotal.textContent = String(count);
      this.updateCpDots();
    }

    updateCpDots() {
      if (!this.dom.cpDots || !this.player) return;
      const next = this.player.nextCheckpoint;
      const dots = this.dom.cpDots.children;
      for (let i = 0; i < dots.length; i++) {
        dots[i].className = i < next ? 'passed' : (i === next ? 'next' : '');
      }
      if (this.dom.cpCurrent) this.dom.cpCurrent.textContent = String(Math.min(next, dots.length));
    }

    toast(message) {
      const el = this.dom.centerToast;
      if (!el) return;
      el.textContent = message;
      el.classList.remove('is-showing');
      void el.offsetWidth;
      el.classList.add('is-showing');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => el.classList.remove('is-showing'), 1850);
    }

    updateHud(dt) {
      if (!this.showHud || !this.player) return;
      const d = this.dom;
      const p = this.player;
      const place = U.clamp(this.playerPosition, 1, this.racers.length);
      if (d.positionNum.textContent !== String(place)) d.positionNum.textContent = String(place);
      if (d.positionSuffix) d.positionSuffix.textContent = U.ordinalSuffix(place);
      if (d.positionTotal) d.positionTotal.textContent = String(this.racers.length);
      const lap = U.clamp(p.lap, 1, this.TOTAL_LAPS);
      if (d.lapCurrent.textContent !== String(lap)) d.lapCurrent.textContent = String(lap);

      const currentLap = Math.max(0, this.raceTime - this.lapStart);
      d.raceTime.textContent = U.formatTime(this.raceTime);
      d.lapTime.textContent = 'LAP ' + U.formatTime(this.state === 'finished' && this.bestLap ? this.bestLap : currentLap);

      const kmh = Math.round(p.speed * KMH);
      d.speedValue.textContent = String(kmh);
      d.gearValue.textContent = String(p.gear);
      const nitro = U.clamp(p.nitro / p.nitroMax, 0, 1);
      d.boostFill.style.transform = `scaleX(${nitro.toFixed(3)})`;
      d.boostValue.textContent = String(Math.round(nitro * 100));

      this._districtTimer = (this._districtTimer || 0) - dt;
      if (this._districtTimer <= 0) {
        this._districtTimer = 0.4;
        const name = this.world.getDistrictName(p.x, p.y);
        if (d.districtName && d.districtName.textContent !== name) d.districtName.textContent = name;
      }
    }

    showResults() {
      const standings = this.getStandings();
      const place = Math.max(1, standings.findIndex((s) => s.isPlayer) + 1);
      const style = U.CAR_STYLES[this.selectedCar];
      const d = this.dom;

      if (d.resultsPosition) d.resultsPosition.textContent = String(place);
      if (d.resultsSuffix) d.resultsSuffix.textContent = U.ordinalSuffix(place);
      if (d.resultsHeading) {
        d.resultsHeading.textContent = place === 1 ? 'NIGHT CLAIMED' : place <= 3 ? 'PODIUM SECURED' : 'RACE COMPLETE';
      }
      if (d.resultsCopy) {
        d.resultsCopy.textContent = place === 1
          ? 'You own these streets. The city will remember.'
          : place <= 3
            ? 'A clean run through the rain. The podium is yours.'
            : 'The night got away. Tune up and take it back.';
      }
      if (d.resultsTime) d.resultsTime.textContent = U.formatTime(this.raceTime);
      if (d.resultsBest) d.resultsBest.textContent = U.formatTime(this.bestLap || 0);
      if (d.resultsSpeed) d.resultsSpeed.textContent = Math.round(this.player.maxSpeedReached * KMH) + ' KM/H';

      if (d.standings) {
        d.standings.innerHTML = '';
        standings.forEach((entry, i) => {
          const row = document.createElement('div');
          row.className = 'standing-row' + (entry.isPlayer ? ' is-player' : '');
          const pos = document.createElement('span');
          pos.className = 'standing-pos';
          pos.textContent = String(i + 1).padStart(2, '0');
          const marker = document.createElement('span');
          marker.className = 'standing-marker';
          marker.style.background = entry.car.style.accent;
          marker.style.boxShadow = `0 0 8px ${entry.car.style.accent}`;
          const name = document.createElement('span');
          name.className = 'standing-name';
          name.textContent = entry.isPlayer ? 'YOU' : entry.car.name;
          const time = document.createElement('span');
          time.className = 'standing-time';
          if (entry.finished) time.textContent = U.formatTime(entry.time);
          else time.textContent = 'ON TRACK';
          row.appendChild(pos);
          row.appendChild(marker);
          row.appendChild(name);
          row.appendChild(time);
          d.standings.appendChild(row);
        });
      }

      if (this.newBest) this.toast('NEW BEST LAP — ' + U.formatTime(this.bestLap));
      d.results.classList.remove('is-hidden');
      d.pause.classList.add('is-hidden');
    }

    /* ---------------- results data ---------------- */

    getStandings() {
      const entries = this.racers.map((car) => {
        const finished = this.finishOrder.find((f) => f.car === car);
        return {
          car,
          isPlayer: car === this.player,
          finished: !!finished,
          time: finished ? finished.time : null,
          progress: (car.lap - 1) * this.world.route.length + car.routeDistance
        };
      });
      entries.sort((a, b) => {
        if (a.finished && b.finished) return a.time - b.time;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.progress - a.progress;
      });
      return entries;
    }
  }

  NH.Game = Game;

  const boot = () => {
    if (window.game) return;
    window.game = new Game();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();

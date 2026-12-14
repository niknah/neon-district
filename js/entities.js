/* =========================================================
   NEON DISTRICT — vehicles, rivals, traffic & particles
   ========================================================= */
(function () {
  'use strict';
  const NH = window.NH;
  const U = NH.util;
  const TAU = U.TAU;

  const DIRS = [
    { x: 1, y: 0, angle: 0 },
    { x: 0, y: 1, angle: Math.PI / 2 },
    { x: -1, y: 0, angle: Math.PI },
    { x: 0, y: -1, angle: -Math.PI / 2 }
  ];

  /* ---------------------------------------------------------
     Player / rival car physics
     --------------------------------------------------------- */
  class Car {
    constructor(opts) {
      this.x = opts.x;
      this.y = opts.y;
      this.angle = opts.angle || 0;
      this.vx = 0;
      this.vy = 0;
      this.steer = 0;
      this.steerVisual = 0;
      this.wheelSpin = 0;
      this.radius = 27;
      this.stats = opts.stats;
      this.style = opts.style;
      this.name = opts.name || 'YOU';
      this.isPlayer = !!opts.isPlayer;
      this.isAI = !!opts.isAI;
      this.number = opts.number || '07';
      this.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
      this.speed = 0;
      this.forwardSpeed = 0;
      this.lateralSpeed = 0;
      this.drifting = false;
      this.driftAmount = 0;
      this.boosting = false;
      this.nitro = this.stats.nitro;
      this.nitroMax = this.stats.nitro;
      this.damage = 0;
      this.impactFlash = 0;
      this.onRoad = true;
      this.rpm = 0.1;
      this.gear = 1;
      this.lastSkidTime = 0;
      this.lastSprayTime = 0;
      this.headlightFlicker = Math.random() * TAU;
      this.odometer = 0;
      this.finished = false;
      this.finishTime = 0;
      this.routeHint = null;
      this.routeDistance = 0;
      this.lap = 1;
      this.maxSpeedReached = 0;
      this.floor = 0;
    }

    get forwardX() { return Math.cos(this.angle); }
    get forwardY() { return Math.sin(this.angle); }
    get rightX() { return -Math.sin(this.angle); }
    get rightY() { return Math.cos(this.angle); }

    setControls(ctrl) {
      this.controls.throttle = U.clamp(ctrl.throttle || 0, 0, 1);
      this.controls.brake = U.clamp(ctrl.brake || 0, 0, 1);
      this.controls.steer = U.clamp(ctrl.steer || 0, -1, 1);
      this.controls.handbrake = !!ctrl.handbrake;
      this.controls.boost = !!ctrl.boost;
    }

    update(dt, world) {
      const stats = this.stats;
      const ctrl = this.controls;
      const fx = Math.cos(this.angle), fy = Math.sin(this.angle);
      const rx = -fy, ry = fx;
      let forward = this.vx * fx + this.vy * fy;
      let lateral = this.vx * rx + this.vy * ry;

      const speedRatio = U.clamp(Math.abs(forward) / stats.topSpeed, 0, 1.2);
      const steerSpeed = U.clamp(Math.abs(forward) / 160, 0, 1);
      this.steer = U.damp(this.steer, ctrl.steer, ctrl.handbrake ? 6 : 11, dt);
      this.steerVisual = U.damp(this.steerVisual, ctrl.steer, 12, dt);

      // Allow a slow pivot even when pinned against a wall at a standstill.
      // Without this a car nose-first into architecture can never steer out.
      const canPivot = ctrl.throttle > 0.05 || ctrl.brake > 0.05;
      if (Math.abs(forward) > 4 || canPivot) {
        const direction = forward >= 0 ? 1 : -1;
        const highSpeedStability = 1 - U.clamp(speedRatio, 0, 1) * 0.45;
        const lowSpeedAssist = 0.3 + 0.7 * U.clamp(Math.abs(forward) / 120, 0, 1);
        const turnRate = stats.turn * (0.38 + 0.62 * steerSpeed) * highSpeedStability;
        this.angle += this.steer * turnRate * lowSpeedAssist * dt * direction * (ctrl.handbrake ? 1.14 : 1);
      }

      this.onRoad = world.isOnRoad(this.x, this.y);
      const surfaceGrip = this.onRoad ? 1 : 0.7;
      const surfaceDrag = this.onRoad ? 1 : 1.15;

      let accel = 0;
      const canBoost = ctrl.boost && ctrl.throttle > 0.15 && this.nitro > 0.5 && forward > -5;
      this.boosting = canBoost;
      if (canBoost) {
        this.nitro = Math.max(0, this.nitro - 32 * dt);
        accel += stats.accel * 1.55;
      } else {
        this.nitro = Math.min(this.nitroMax, this.nitro + 1.7 * dt);
      }

      if (ctrl.throttle > 0.01) {
        if (forward < -5) {
          accel += stats.accel * 1.25 * ctrl.throttle; // braking out of reverse
        } else {
          const engineFalloff = 1 - U.clamp(forward / (stats.topSpeed * (canBoost ? 1.1 : 1)), 0, 0.96);
          accel += stats.accel * ctrl.throttle * (0.42 + 0.58 * engineFalloff);
        }
      }
      if (ctrl.brake > 0.01) {
        if (forward > 12) {
          accel -= 780 * ctrl.brake;
        } else {
          accel -= 320 * ctrl.brake;
        }
      }
      if (ctrl.handbrake) {
        forward *= 1 - 0.83 * dt;
        accel *= 0.45;
      }

      forward += accel * dt;
      const maxForward = stats.topSpeed * (canBoost ? 1.1 : 1);
      if (forward > maxForward) forward = U.damp(forward, maxForward, 4, dt);
      if (forward < -240) forward = U.damp(forward, -240, 4, dt);

      // rolling + aero drag
      const drag = (ctrl.throttle > 0.01 || ctrl.brake > 0.01) ? 0.105 : 0.42;
      forward *= Math.exp(-drag * surfaceDrag * dt);
      if (Math.abs(forward) < 1.4 && ctrl.throttle < 0.01 && ctrl.brake < 0.01) forward = 0;

      const grip = (ctrl.handbrake ? 1.55 : stats.grip) * surfaceGrip;
      lateral *= Math.exp(-grip * dt);
      if (ctrl.handbrake) {
        lateral += (ctrl.steer * Math.abs(forward) * 0.35) * dt;
      }

      this.vx = fx * forward + rx * lateral;
      this.vy = fy * forward + ry * lateral;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.forwardSpeed = forward;
      this.lateralSpeed = lateral;
      this.speed = Math.hypot(this.vx, this.vy);
      this.maxSpeedReached = Math.max(this.maxSpeedReached, this.speed);
      this.odometer += this.speed * dt;

      const slip = Math.abs(lateral);
      this.driftAmount = U.clamp((slip - 26) / 165, 0, 1);
      this.drifting = this.driftAmount > 0.1 && this.speed > 110;

      const speedNorm = U.clamp(this.speed / (stats.topSpeed * 1.03), 0, 1);
      this.rpm = U.clamp(0.12 + speedNorm * 0.78 + ctrl.throttle * 0.08, 0, 1);
      if (this.speed < 24) this.gear = forward < -4 ? 0 : 1;
      else this.gear = U.clamp(Math.ceil(speedNorm * 6.4), 1, 6);
      if (this.gear === 0) this.gear = 'R';
      this.impactFlash = Math.max(0, this.impactFlash - dt * 3.4);
      this.damage = Math.min(100, this.damage + Math.max(0, this.speed - 550) * dt * 0.0001);

      // recompute on-road after movement for spray
      this.onRoad = world.isOnRoad(this.x, this.y);

      // world collision
      const impacts = world.resolveCar(this);
      this.groundImpact = 0;
      for (const impact of impacts) {
        if (impact.force > 30) {
          this.groundImpact = Math.max(this.groundImpact, impact.force);
          this.speed = Math.hypot(this.vx, this.vy);
          this.maxSpeedReached = Math.max(this.maxSpeedReached, this.speed);
        }
      }
      return impacts;
    }
  }

  /* ---------------------------------------------------------
     Autonomous rival
     --------------------------------------------------------- */
  class AIDriver {
    constructor(car, world, def, index) {
      this.car = car;
      this.world = world;
      this.def = def;
      this.index = index;
      this.lap = 1;
      this.routeDistance = 0;
      this.prevRouteDistance = 0;
      this.routeHint = null;
      this.stuckTimer = 0;
      this.reverseTimer = 0;
      this.laneBias = (index % 2 === 0 ? -1 : 1) * (10 + index * 5);
      this.targetSpeed = 400;
      this.rubberBand = 1;
      this.finished = false;
      this.finishTime = 0;
      this.maxSpeedReached = 0;
      this.startDelay = 0.1 + index * 0.04;
      const proj = world.route.project(car.x, car.y);
      this.routeDistance = proj.distance;
      this.prevRouteDistance = proj.distance;
      this.routeHint = proj.index;
      car.routeDistance = this.routeDistance;
      car.routeHint = this.routeHint;
      car.lap = 1;
    }

    update(dt, game) {
      const car = this.car;
      if (this.finished) {
        car.setControls({ throttle: 0, brake: 0.35, steer: 0 });
        car.update(dt, this.world);
        return;
      }
      if (game.state === 'countdown' || game.raceTime < this.startDelay) {
        car.setControls({ throttle: 0, brake: 0, steer: 0 });
        car.update(dt, this.world);
        this.updateRoute();
        return;
      }

      const route = this.world.route;
      const p = route.project(car.x, car.y, this.routeHint);
      const startDistance = p.distance;
      this.prevRouteDistance = startDistance;
      this.routeHint = p.index;
      car.routeHint = p.index;
      car.routeDistance = startDistance;

      // rubber banding, subtle and civilised
      const playerProgress = game.playerLapProgress();
      const myProgress = (this.lap - 1) * route.length + p.distance;
      const gap = playerProgress - myProgress;
      this.rubberBand = 1 + U.clamp(gap / 3000, -0.07, 0.09);
      const skill = this.def.skill;
      const top = car.stats.topSpeed * this.rubberBand * skill;

      const speed = car.speed;
      const look = 108 + speed * 0.19;
      const targetPoint = route.pointAt(p.distance + look);
      const nx = -targetPoint.dy, ny = targetPoint.dx;
      const lane = this.laneBias * U.clamp(speed / 500, 0.25, 1);
      const tx = targetPoint.x + nx * lane;
      const ty = targetPoint.y + ny * lane;
      let desired = Math.atan2(ty - car.y, tx - car.x);
      let headingErr = U.angleDelta(car.angle, desired);

      // look ahead to upcoming curvature
      const tangentNow = route.pointAt(p.distance + 45);
      let maxCurve = 0;
      for (const ahead of [130, 230, 340, 470]) {
        const t = route.pointAt(p.distance + ahead + speed * 0.12);
        const curve = Math.abs(U.angleDelta(tangentNow.angle, t.angle));
        if (curve > maxCurve) maxCurve = curve;
      }
      let targetSpeed = top * U.clamp(1 - maxCurve * 0.66, 0.36, 1);
      if (Math.abs(headingErr) > 0.4) targetSpeed *= 0.72;
      if (Math.abs(headingErr) > 0.8) targetSpeed *= 0.7;

      // basic avoidance: don't drive through a rival's boot
      for (const other of game.racers) {
        if (other === car) continue;
        const dx = other.x - car.x, dy = other.y - car.y;
        const d = Math.hypot(dx, dy);
        if (d < 150) {
          const ahead = (dx * car.forwardX + dy * car.forwardY);
          if (ahead > 20) {
            const side = dx * car.rightX + dy * car.rightY;
            headingErr += side > 0 ? -0.26 : 0.26;
            if (d < 95) targetSpeed *= 0.88;
          }
        }
      }

      // recovery if wedged on geometry
      if (speed < 25 && game.raceTime > 2.2) this.stuckTimer += dt;
      else this.stuckTimer = Math.max(0, this.stuckTimer - dt * 0.6 );

      let throttle = 1, brake = 0, steer = U.clamp(headingErr * 1.8, -1, 1);
      if (this.stuckTimer > 1.35) {
        this.reverseTimer = 1.0;
        this.stuckTimer = 0;
      }
      if (this.reverseTimer > 0) {
        this.reverseTimer -= dt;
        throttle = 0;
        brake = 1;
        steer = -steer;
      } else if (speed > targetSpeed * 1.04) {
        throttle = 0.12;
        brake = U.clamp((speed - targetSpeed) / 160, 0.2, 1);
      } else if (speed > targetSpeed * 0.9) {
        throttle = 0.35;
      }
      const handbrake = maxCurve > 1.15 && speed > 470 && this.def.persona === 'drifter';

      car.setControls({ throttle, brake, steer, handbrake, boost: false });
      car.update(dt, this.world);
      this.targetSpeed = targetSpeed;
      this.maxSpeedReached = Math.max(this.maxSpeedReached, car.speed);

      if (game.state === 'racing' && !this.finished) {
        // Project *after* movement so a line crossing is compared against the
        // position the car had when this frame started.
        const np = route.project(car.x, car.y, p.index);
        this.routeDistance = np.distance;
        this.routeHint = np.index;
        car.routeDistance = np.distance;
        car.routeHint = np.index;
        car.lap = this.lap;

        if (startDistance > route.length * 0.76 && np.distance < route.length * 0.24 &&
            car.vx * np.dx + car.vy * np.dy > 2) {
          this.lap++;
          car.lap = this.lap;
          if (this.lap > game.TOTAL_LAPS) {
            this.finished = true;
            this.finishTime = game.raceTime;
            car.finished = true;
            car.finishTime = this.finishTime;
            game.onAIFinish(this);
          }
        }
      }
    }

    updateRoute() {
      const car = this.car;
      const p = this.world.route.project(car.x, car.y, this.routeHint);
      this.routeDistance = p.distance;
      this.routeHint = p.index;
      car.routeDistance = p.distance;
      car.routeHint = p.index;
    }

    progress() {
      return (this.lap - 1) * this.world.route.length + this.routeDistance;
    }
  }

  /* ---------------------------------------------------------
     Civilian traffic
     --------------------------------------------------------- */
  class TrafficCar {
    constructor(world, rng, spawn) {
      this.world = world;
      this.rng = rng;
      const grid = NH.CONFIG.grid;
      this.roadHalf = NH.CONFIG.roadHalf;
      this.lane = 38;
      this.radius = 25;
      this.speed = 115 + rng() * 85;
      this.baseSpeed = this.speed;
      this.color = U.pick(rng, ['#657278', '#884c56', '#455b70', '#5a5a6e', '#726544', '#425d57', '#898d90', '#6d455d']);
      this.dark = U.shade(this.color, -0.24);
      this.angle = 0;
      this.vx = 0;
      this.vy = 0;
      this.stun = 0;
      this.honkCooldown = 1 + rng() * 3;
      this.ix = 0; this.iy = 0;
      this.dir = 0;
      this.targetX = 0; this.targetY = 0;
      this.turning = false;
      this.headlights = true;

      // choose a road segment away from spawn
      const horizontal = rng() < 0.5;
      const dirSign = rng() < 0.5 ? -1 : 1;
      if (horizontal) {
        const row = Math.floor(rng() * grid.length);
        this.iy = row;
        this.dir = dirSign > 0 ? 0 : 2;
        this.x = NH.CONFIG.margin + 350 + rng() * (NH.CONFIG.world - NH.CONFIG.margin * 2 - 700);
        this.y = grid[row] + (this.dir === 0 ? this.lane : -this.lane);
        this.ix = this.nearestGridIndex(this.x);
        if (this.ix <= 0 || this.ix >= grid.length - 1) this.dir = this.ix <= 0 ? 0 : 2;
      } else {
        const col = Math.floor(rng() * grid.length);
        this.ix = col;
        this.dir = dirSign > 0 ? 1 : 3;
        this.y = NH.CONFIG.margin + 350 + rng() * (NH.CONFIG.world - NH.CONFIG.margin * 2 - 700);
        this.x = grid[col] + (this.dir === 3 ? this.lane : -this.lane);
        this.iy = this.nearestGridIndex(this.y);
        if (this.iy <= 0 || this.iy >= grid.length - 1) this.dir = this.iy <= 0 ? 1 : 3;
      }
      if (spawn) {
        this.x = spawn.x;
        this.y = spawn.y;
        this.dir = spawn.dir == null ? this.dir : spawn.dir;
      }
      this.angle = DIRS[this.dir].angle;
      this.pickNextTarget();
    }

    nearestGridIndex(value) {
      const grid = NH.CONFIG.grid;
      let best = 0, bd = Infinity;
      for (let i = 0; i < grid.length; i++) {
        const d = Math.abs(grid[i] - value);
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    }

    pickNextTarget() {
      const grid = NH.CONFIG.grid;
      // choose a fresh direction when arriving at a node; keep it simple at map edges
      const options = [];
      for (let k = 0; k < 4; k++) {
        if (k === (this.dir + 2) % 4) continue;
        const dd = DIRS[k];
        const tx = this.ix + dd.x, ty = this.iy + dd.y;
        if (tx >= 0 && ty >= 0 && tx < grid.length && ty < grid.length) options.push(k);
      }
      if (options.length && this.rng() < 0.44) {
        const straight = options.includes(this.dir);
        this.dir = straight && this.rng() < 0.58 ? this.dir : U.pick(this.rng, options);
      }
      let d = DIRS[this.dir];
      let nx = this.ix + d.x;
      let ny = this.iy + d.y;
      if (nx < 0 || ny < 0 || nx >= grid.length || ny >= grid.length) {
        this.dir = (this.dir + 2) % 4;
        d = DIRS[this.dir];
        nx = this.ix + d.x;
        ny = this.iy + d.y;
      }
      this.nextIx = nx;
      this.nextIy = ny;
      if (d.x !== 0) {
        this.targetX = grid[nx];
        this.targetY = grid[this.iy] + (d.x > 0 ? this.lane : -this.lane);
      } else {
        this.targetX = grid[this.ix] + (d.y > 0 ? -this.lane : this.lane);
        this.targetY = grid[ny];
      }
    }

    update(dt, game) {
      this.honkCooldown = Math.max(0, this.honkCooldown - dt);
      if (this.stun > 0) {
        this.stun -= dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.vx *= Math.exp(-2.2 * dt);
        this.vy *= Math.exp(-2.2 * dt);
        this.angle += dt * 2.4;
        if (this.stun <= 0) {
          this.pickNextTarget();
          this.speed = this.baseSpeed * 0.6;
        }
        return;
      }
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const d = Math.hypot(dx, dy);
      if (d < 22) {
        this.ix = this.nextIx;
        this.iy = this.nextIy;
        this.pickNextTarget();
      }
      const desired = Math.atan2(dy, dx);
      const err = Math.abs(U.angleDelta(this.angle, desired));
      this.angle = U.dampAngle(this.angle, desired, 3.6, dt);
      const turnSlow = U.clamp(1 - err * 0.46, 0.46, 1);
      const targetSpeed = this.baseSpeed * turnSlow;
      this.speed = U.damp(this.speed, targetSpeed, 1.4, dt);
      this.x += Math.cos(this.angle) * this.speed * dt;
      this.y += Math.sin(this.angle) * this.speed * dt;
      this.vx = Math.cos(this.angle) * this.speed;
      this.vy = Math.sin(this.angle) * this.speed;

      // keep off the pavement
      if (this.stun <= 0) {
        // simple corridor correction: aim back at the lane midpoint
        if (this.dir === 0 || this.dir === 2) {
          const rowY = NH.CONFIG.grid[this.iy] + (this.dir === 0 ? this.lane : -this.lane);
          this.y = U.damp(this.y, rowY, 0.75, dt);
        } else {
          const colX = NH.CONFIG.grid[this.ix] + (this.dir === 1 ? -this.lane : this.lane);
          this.x = U.damp(this.x, colX, 0.75, dt);
        }
      }

      if (this.honkCooldown <= 0 && game && game.player) {
        const pd = U.dist(this.x, this.y, game.player.x, game.player.y);
        if (pd < 110 && Math.random() < dt * 0.55) {
          game.sound.horn();
          this.honkCooldown = 5;
        }
      }
    }

    knock(nx, ny, force) {
      this.vx = nx * force;
      this.vy = ny * force;
      this.stun = Math.min(2.2, 0.65 + force / 900);
      this.angle += (Math.random() - 0.5) * 1.2;
    }
  }

  /* ---------------------------------------------------------
     Particles
     --------------------------------------------------------- */
  class Particles {
    constructor() {
      this.items = [];
      this.max = 480;
    }

    add(p) {
      if (this.items.length >= this.max) this.items.shift();
      this.items.push(p);
    }

    smoke(x, y, vx, vy, tint = 'rgba(188,210,218,0.3)', size = 12, life = 0.9) {
      this.add({
        type: 'smoke', x, y,
        vx: vx + (Math.random() - 0.5) * 25,
        vy: vy + (Math.random() - 0.5) * 25,
        life, maxLife: life, size, grow: 24 + Math.random() * 24,
        color: tint, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 0.5
      });
    }

    spray(x, y, vx, vy, intensity = 1) {
      const count = Math.max(1, Math.round(intensity * 2));
      for (let i = 0; i < count; i++) {
        const life = 0.2 + Math.random() * 0.4;
        this.add({
          type: 'spray', x, y,
          vx: vx + (Math.random() - 0.5) * 120,
          vy: vy + (Math.random() - 0.5) * 120,
          life, maxLife: life, size: 1.5 + Math.random() * 2.5,
          color: 'rgba(181,241,255,0.5)'
        });
      }
    }

    sparks(x, y, nx, ny, force = 1) {
      const count = 7 + Math.floor(force * 5);
      for (let i = 0; i < count; i++) {
        const life = 0.18 + Math.random() * 0.48;
        const angle = Math.atan2(ny, nx) + (Math.random() - 0.5) * 2.4;
        const speed = 90 + Math.random() * 260 * force;
        this.add({
          type: 'spark', x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life, maxLife: life, size: 1.2 + Math.random() * 1.8,
          color: Math.random() < 0.25 ? '#ffffff' : '#ffc466'
        });
      }
    }

    boost(x, y, angle, color) {
      const life = 0.12 + Math.random() * 0.16;
      const back = angle + Math.PI + (Math.random() - 0.5) * 0.45;
      const side = (Math.random() - 0.5) * 20;
      this.add({
        type: 'boost', x: x + Math.cos(angle + Math.PI) * 25 + Math.cos(angle + Math.PI / 2) * side,
        y: y + Math.sin(angle + Math.PI) * 25 + Math.sin(angle + Math.PI / 2) * side,
        vx: Math.cos(back) * (90 + Math.random() * 140),
        vy: Math.sin(back) * (90 + Math.random() * 140),
        life, maxLife: life, size: 7 + Math.random() * 8,
        color
      });
    }

    rainSpark(x, y) {
      const life = 0.2 + Math.random() * 0.25;
      this.add({
        type: 'spray', x, y,
        vx: (Math.random() - 0.5) * 30,
        vy: (Math.random() - 0.5) * 30,
        life, maxLife: life, size: 1 + Math.random() * 1.6,
        color: 'rgba(171,227,244,0.28)'
      });
    }

    update(dt) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        const p = this.items[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.items.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.type === 'smoke') {
          p.vx *= Math.exp(-1.9 * dt);
          p.vy *= Math.exp(-1.9 * dt);
          p.size += p.grow * dt;
          p.rot += p.vr * dt;
        } else if (p.type === 'spark') {
          p.vx *= Math.exp(-3 * dt);
          p.vy *= Math.exp(-3 * dt);
          p.vy += 110 * dt;
        } else if (p.type === 'spray') {
          p.vx *= Math.exp(-4.5 * dt);
          p.vy *= Math.exp(-4.5 * dt);
        } else if (p.type === 'boost') {
          p.vx *= Math.exp(-4 * dt);
          p.vy *= Math.exp(-4 * dt);
        }
      }
    }

    clear() { this.items.length = 0; }
  }

  NH.Car = Car;
  NH.AIDriver = AIDriver;
  NH.TrafficCar = TrafficCar;
  NH.Particles = Particles;
})();

/* =========================================================
   NEON DISTRICT — procedural city + race route
   ========================================================= */
(function () {
  'use strict';
  const NH = window.NH;
  const U = NH.util;
  const TAU = U.TAU;

  const CONFIG = {
    seed: 8675309,
    world: 4800,
    margin: 220,
    grid: [600, 1200, 1800, 2400, 3000, 3600, 4200],
    roadHalf: 82,
    sidewalk: 28,
    lane: 40,
    routeRadius: 62
  };

  const SIGN_WORDS = [
    'NOODLE', 'MOTEL', 'ARCADE', 'PAWN', 'VINYL', 'RAMEN', 'HOTEL', '24/7',
    'DINER', 'TATTOO', 'NEON', 'CLUB', 'SUSHI', 'BODEGA', 'GARAGE', 'LIQUOR',
    'CYBER', 'KARAOKE', 'PIZZA', 'LIVE', 'DISCO', 'MARKET', 'PHARMACY', 'CINEMA'
  ];
  const SIGN_COLORS = ['#ff3f9c', '#59f6ff', '#ffb246', '#a17dff', '#64ffb1', '#ff6b5e'];
  const PED_COATS = ['#49545f', '#5b3f49', '#3d4f5d', '#6a5a42', '#403e5a', '#315351'];
  const UMBRELLAS = ['#d7e5e9', '#ff5e9b', '#4bd7e7', '#e6b45e', '#a584ed'];
  const TRAFFIC_PAINT = ['#b7c5ca', '#6f7d85', '#a34c58', '#475e78', '#bd9a52', '#4e6b60', '#7d6188'];
  const PARKED_PAINT = ['#59666e', '#7d4d55', '#465c70', '#5c5a70', '#716546', '#3f5c55', '#8c8f91'];

  const PALETTES = [
    { roof: '#1b242b', roofLit: '#2e3c45', wall: '#0b1015', trim: '#485963', glass: '#7092a2' },
    { roof: '#201e26', roofLit: '#332e3a', wall: '#0e0b11', trim: '#554b5e', glass: '#927b9a' },
    { roof: '#192226', roofLit: '#29383c', wall: '#080f12', trim: '#3f5a5c', glass: '#66a6a8' },
    { roof: '#25221f', roofLit: '#3e3731', wall: '#120f0d', trim: '#675a4c', glass: '#b19773' },
    { roof: '#1a1f2b', roofLit: '#2c3447', wall: '#090c13', trim: '#455574', glass: '#6686b8' }
  ];

  /* ---------------------------------------------------------
     Route
     --------------------------------------------------------- */
  class RaceRoute {
    constructor(coarsePoints, radius) {
      this.coarse = coarsePoints;
      const raw = this.buildRaw(coarsePoints, radius);
      this.buildSamples(raw, 11);
      this.checkpoints = this.makeCheckpoints([0.125, 0.255, 0.385, 0.515, 0.645, 0.775, 0.885, 0.965]);
      this.start = this.pointAt(0);
      this.startTangent = this.tangentAt(0);
    }

    buildRaw(points, radius) {
      const n = points.length;
      const raw = [];
      for (let i = 0; i < n; i++) {
        const cur = points[i];
        const prev = points[(i - 1 + n) % n];
        const next = points[(i + 1) % n];
        let ix = cur.x - prev.x, iy = cur.y - prev.y;
        let ox = next.x - cur.x, oy = next.y - cur.y;
        const il = Math.hypot(ix, iy) || 1;
        const ol = Math.hypot(ox, oy) || 1;
        ix /= il; iy /= il; ox /= ol; oy /= ol;
        const dot = U.clamp(ix * ox + iy * oy, -1, 1);
        const turn = Math.acos(dot);
        if (turn < 0.03 || radius < 1) {
          raw.push({ x: cur.x, y: cur.y });
          continue;
        }
        const trim = radius * Math.tan(turn * 0.5);
        const entry = { x: cur.x - ix * trim, y: cur.y - iy * trim };
        const exit = { x: cur.x + ox * trim, y: cur.y + oy * trim };
        raw.push(entry);
        const steps = 12;
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const mt = 1 - t;
          raw.push({
            x: mt * mt * entry.x + 2 * mt * t * cur.x + t * t * exit.x,
            y: mt * mt * entry.y + 2 * mt * t * cur.y + t * t * exit.y
          });
        }
      }
      return raw;
    }

    buildSamples(raw, step) {
      const pts = [];
      let total = 0;
      const n = raw.length;
      for (let i = 0; i < n; i++) {
        const a = raw[i];
        const b = raw[(i + 1) % n];
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        const count = Math.max(1, Math.ceil(len / step));
        for (let s = 0; s < count; s++) {
          const t = s / count;
          pts.push({ x: a.x + dx * t, y: a.y + dy * t, d: total + len * t });
        }
        total += len;
      }
      this.length = total;
      this.points = pts;
    }

    tangentAt(distance) {
      const p = this.pointAt(distance);
      return p;
    }

    pointAt(distance) {
      let d = distance % this.length;
      if (d < 0) d += this.length;
      const pts = this.points;
      let lo = 0, hi = pts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (pts[mid].d <= d) lo = mid;
        else hi = mid - 1;
      }
      const a = pts[lo];
      const b = pts[(lo + 1) % pts.length];
      const segLen = (b.d > a.d ? b.d - a.d : this.length - a.d + b.d) || 1;
      const t = U.clamp((d - a.d) / segLen, 0, 1);
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      let dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      return { x, y, dx, dy, angle: Math.atan2(dy, dx), index: lo, distance: d };
    }

    project(x, y, hintIndex) {
      const pts = this.points;
      let best = null;
      const count = pts.length;
      const search = hintIndex == null ? count : 70;
      const start = hintIndex == null ? 0 : hintIndex - search;
      for (let k = 0; k < (hintIndex == null ? count : search * 2 + 1); k++) {
        const i = ((start + k) % count + count) % count;
        const a = pts[i];
        const b = pts[(i + 1) % count];
        const dx = b.x - a.x, dy = b.y - a.y;
        const len2 = dx * dx + dy * dy || 1;
        let t = ((x - a.x) * dx + (y - a.y) * dy) / len2;
        t = U.clamp(t, 0, 1);
        const px = a.x + dx * t, py = a.y + dy * t;
        const d2 = (x - px) * (x - px) + (y - py) * (y - py);
        if (!best || d2 < best.d2) {
          const len = Math.sqrt(len2);
          const segLen = len;
          best = {
            d2, index: i, x: px, y: py, t,
            distance: a.d + segLen * t,
            dx: dx / len, dy: dy / len,
            lateral: ((x - a.x) * (-dy / len) + (y - a.y) * (dx / len))
          };
        }
      }
      return best;
    }

    makeCheckpoints(fractions) {
      return fractions.map((f, i) => {
        const d = this.length * f;
        const p = this.pointAt(d);
        const px = -p.dy, py = p.dx;
        return {
          index: i,
          fraction: f,
          distance: d,
          x: p.x,
          y: p.y,
          dx: p.dx,
          dy: p.dy,
          nx: px,
          ny: py,
          radius: 118,
          gateHalf: CONFIG.roadHalf - 10
        };
      });
    }
  }

  /* ---------------------------------------------------------
     City
     --------------------------------------------------------- */
  class World {
    constructor(seed = CONFIG.seed) {
      this.seed = seed;
      this.rng = U.mulberry32(seed);
      this.config = CONFIG;
      this.sunAngle = -2.28;
      this.bounds = { x: 180, y: 180, w: 4440, h: 4440 };
      this.roads = CONFIG.grid;
      this.buildings = [];
      this.blocks = [];
      this.parkedCars = [];
      this.trees = [];
      this.streetlights = [];
      this.neonLights = [];
      this.trafficLights = [];
      this.puddles = [];
      this.peds = [];
      this.props = [];
      this.lots = [];
      this.crosswalks = [];
      this.route = new RaceRoute([
        { x: 1950, y: 4200 },
        { x: 3600, y: 4200 },
        { x: 3600, y: 3000 },
        { x: 3000, y: 3000 },
        { x: 3000, y: 1200 },
        { x: 1200, y: 1200 },
        { x: 1200, y: 3000 },
        { x: 1800, y: 3000 },
        { x: 1800, y: 4200 }
      ], CONFIG.routeRadius);

      this.buildBlocks();
      this.generateBuildings();
      this.buildSpatialIndex();
      this.generateStreetlights();
      this.generateCrosswalks();
      this.generateRoadLife();
      this.generatePuddles();
      this.generatePedestrians();
      this.time = 0;
    }

    buildBlocks() {
      const { grid, roadHalf, margin, world } = CONFIG;
      const edges = [];
      edges.push([margin, grid[0] - roadHalf]);
      for (let i = 0; i < grid.length - 1; i++) {
        edges.push([grid[i] + roadHalf, grid[i + 1] - roadHalf]);
      }
      edges.push([grid[grid.length - 1] + roadHalf, world - margin]);
      let id = 0;
      for (let ry = 0; ry < edges.length; ry++) {
        for (let rx = 0; rx < edges.length; rx++) {
          const [x0, x1] = edges[rx];
          const [y0, y1] = edges[ry];
          if (x1 - x0 < 130 || y1 - y0 < 130) continue;
          const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
          const core = 1 - U.clamp(Math.hypot(cx - 2400, cy - 2400) / 2800, 0, 1);
          let type = 'urban';
          const roll = this.rng();
          if (ry === 0 || rx === 0 || ry === edges.length - 1 || rx === edges.length - 1) {
            type = roll < 0.34 ? 'lot' : roll < 0.55 ? 'park' : 'industrial';
          } else if (roll < 0.095) type = 'park';
          else if (roll < 0.18) type = 'lot';
          else if (roll < 0.25) type = 'plaza';
          else if (roll < 0.34 && core < 0.5) type = 'industrial';
          this.blocks.push({
            id: id++,
            x: x0, y: y0, w: x1 - x0, h: y1 - y0,
            inner: { x: x0 + CONFIG.sidewalk, y: y0 + CONFIG.sidewalk, w: x1 - x0 - CONFIG.sidewalk * 2, h: y1 - y0 - CONFIG.sidewalk * 2 },
            type, core, cx, cy
          });
        }
      }
    }

    generateBuildings() {
      for (const block of this.blocks) {
        if (block.type === 'park') {
          this.makePark(block);
        } else if (block.type === 'lot') {
          this.makeLot(block);
        } else {
          this.makeUrbanBlock(block);
        }
      }
      // Outer edge warehouses / fences
      this.makePerimeter();
    }

    makeUrbanBlock(block) {
      const rng = this.rng;
      const inner = block.inner;
      let cols = 1, rows = 1;
      if (inner.w > 250 && inner.h > 250) {
        const r = rng();
        if (r < 0.42) { cols = 2; rows = 2; }
        else if (r < 0.66) { cols = 2; rows = 1; }
        else if (r < 0.86) { cols = 1; rows = 2; }
      } else if (inner.w > 350) cols = 2;
      else if (inner.h > 350) rows = 2;

      const gap = 5 + Math.floor(rng() * 10);
      const cellW = (inner.w - gap * (cols - 1)) / cols;
      const cellH = (inner.h - gap * (rows - 1)) / rows;

      for (let ry = 0; ry < rows; ry++) {
        for (let rx = 0; rx < cols; rx++) {
          const skip = rng() < 0.055 && (cols > 1 || rows > 1);
          if (skip) {
            this.props.push({
              type: 'dumpster',
              x: inner.x + rx * (cellW + gap) + cellW * 0.5,
              y: inner.y + ry * (cellH + gap) + cellH * 0.5,
              angle: rng() * TAU
            });
            continue;
          }
          const inset = 3 + rng() * 8;
          const bx = inner.x + rx * (cellW + gap) + inset;
          const by = inner.y + ry * (cellH + gap) + inset;
          const bw = cellW - inset * 2;
          const bh = cellH - inset * 2;
          if (bw < 42 || bh < 42) continue;
          const coreBoost = block.core * 85;
          const height = 14 + rng() * 46 + coreBoost * (0.35 + rng() * 0.9);
          const palette = U.pick(rng, PALETTES);
          const b = {
            x: bx, y: by, w: bw, h: bh,
            height,
            palette,
            roofTone: rng(),
            seed: Math.floor(rng() * 1e9),
            block,
            trimColor: U.pick(rng, SIGN_COLORS),
            windows: [],
            roofDetails: [],
            neonTrim: rng() < 0.2,
            garden: rng() < 0.07 && bh > 90,
            helipad: height > 86 && rng() < 0.2,
            billboard: null,
            sign: null,
            tower: height > 70
          };
          this.addRoofDetails(b, rng);
          this.addSign(b, block, rng);
          this.buildings.push(b);
        }
      }
      // alley cover
      if (rows * cols > 1) {
        this.props.push({
          type: 'puddle',
          x: inner.x + inner.w * 0.5,
          y: inner.y + inner.h * 0.5,
          r: 18 + rng() * 18
        });
      }
    }

    addRoofDetails(b, rng) {
      const count = 1 + Math.floor(rng() * 4);
      for (let i = 0; i < count; i++) {
        const typeRoll = rng();
        let type = 'vent';
        if (typeRoll > 0.72) type = 'ac';
        else if (typeRoll > 0.6) type = 'skylight';
        else if (typeRoll > 0.53) type = 'tank';
        const size = type === 'tank' ? 8 + rng() * 7 : 5 + rng() * 10;
        b.roofDetails.push({
          type,
          x: b.x + 12 + rng() * Math.max(1, b.w - 24),
          y: b.y + 12 + rng() * Math.max(1, b.h - 24),
          r: size,
          rot: rng() * TAU
        });
      }
      if (b.billboard || b.helipad) b.roofDetails = b.roofDetails.slice(0, 2);
    }

    addSign(b, block, rng) {
      if (rng() > 0.52) return;
      const distances = [
        { side: 'left', d: b.x - block.x },
        { side: 'right', d: block.x + block.w - (b.x + b.w) },
        { side: 'top', d: b.y - block.y },
        { side: 'bottom', d: block.y + block.h - (b.y + b.h) }
      ];
      distances.sort((a, c) => a.d - c.d);
      const side = distances[0].d < 50 ? distances[0].side : U.pick(rng, ['left', 'right', 'top', 'bottom']);
      const vertical = side === 'left' || side === 'right';
      const color = U.pick(rng, SIGN_COLORS);
      const text = U.pick(rng, SIGN_WORDS);
      let x, y, nx, ny;
      const half = Math.min(vertical ? b.h : b.w, 84) * 0.33;
      if (side === 'left') {
        x = b.x - 3; y = b.y + b.h * (0.25 + rng() * 0.4);
        nx = x - 55; ny = y;
      } else if (side === 'right') {
        x = b.x + b.w + 3; y = b.y + b.h * (0.25 + rng() * 0.4);
        nx = x + 55; ny = y;
      } else if (side === 'top') {
        x = b.x + b.w * (0.25 + rng() * 0.4); y = b.y - 3;
        nx = x; ny = y - 55;
      } else {
        x = b.x + b.w * (0.25 + rng() * 0.4); y = b.y + b.h + 3;
        nx = x; ny = y + 55;
      }
      b.sign = {
        side, x, y, nx, ny, color, text, vertical,
        length: 42 + rng() * 62,
        thickness: 10 + rng() * 7,
        intensity: 0.35 + rng() * 0.4
      };
      this.neonLights.push({
        x: nx, y: ny, r: 80 + rng() * 80, color, intensity: 0.16 + rng() * 0.14, kind: 'sign'
      });
      if (b.tower && rng() < 0.3) {
        b.billboard = {
          text: U.pick(rng, ['ND', 'NIGHTWAVE', 'GO LOUD', 'SVC', 'NO SLEEP', '88.1']),
          color: U.pick(rng, SIGN_COLORS),
          x: b.x + b.w * 0.5,
          y: b.y + b.h * 0.22,
          angle: rng() < 0.5 ? 0 : Math.PI / 2
        };
      }
    }

    makePark(block) {
      const rng = this.rng;
      const inner = block.inner;
      const count = Math.floor((inner.w * inner.h) / 6200);
      for (let i = 0; i < count; i++) {
        const x = inner.x + 18 + rng() * (inner.w - 36);
        const y = inner.y + 18 + rng() * (inner.h - 36);
        this.trees.push({
          x, y, r: 14 + rng() * 17, hue: rng(),
          sway: rng() * TAU
        });
      }
      const fountainX = inner.x + inner.w * (0.35 + rng() * 0.3);
      const fountainY = inner.y + inner.h * (0.35 + rng() * 0.3);
      this.props.push({ type: 'fountain', x: fountainX, y: fountainY, r: 24 + rng() * 16, phase: rng() * TAU });
      for (let i = 0; i < 4; i++) {
        this.props.push({
          type: 'bench',
          x: inner.x + 14 + rng() * (inner.w - 28),
          y: inner.y + 14 + rng() * (inner.h - 28),
          angle: rng() * TAU
        });
      }
      this.lots.push({ type: 'park', x: inner.x, y: inner.y, w: inner.w, h: inner.h });
    }

    makeLot(block) {
      const rng = this.rng;
      const inner = block.inner;
      this.lots.push({ type: 'lot', x: inner.x, y: inner.y, w: inner.w, h: inner.h });
      // small corner service building
      if (rng() < 0.7) {
        const bw = Math.min(inner.w * 0.38, 150);
        const bh = Math.min(inner.h * 0.34, 110);
        const b = {
          x: inner.x + 4, y: inner.y + 4, w: bw, h: bh,
          height: 18 + rng() * 20,
          palette: U.pick(rng, PALETTES),
          roofTone: rng(), seed: Math.floor(rng() * 1e9), block,
          trimColor: U.pick(rng, SIGN_COLORS), windows: [],
          roofDetails: [], neonTrim: rng() < 0.2, garden: false, helipad: false,
          billboard: null, sign: null, tower: false
        };
        this.addRoofDetails(b, rng);
        this.addSign(b, block, rng);
        this.buildings.push(b);
      }
      for (let i = 0; i < 2; i++) {
        this.parkedCars.push({
          x: inner.x + 24 + rng() * (inner.w - 48),
          y: inner.y + inner.h * 0.65 + rng() * 30 - 15,
          angle: (rng() < 0.5 ? 0 : Math.PI) + (rng() - 0.5) * 0.1,
          color: U.pick(rng, PARKED_PAINT),
          length: 60,
          width: 27,
          lot: block
        });
      }
    }

    makePerimeter() {
      const rng = this.rng;
      const m = CONFIG.margin;
      const W = CONFIG.world;
      const sides = [
        { x: m + 16, y: m + 16, w: W - m * 2 - 32, h: 24 },
        { x: m + 16, y: W - m - 40, w: W - m * 2 - 32, h: 24 },
        { x: m + 16, y: m + 16, w: 24, h: W - m * 2 - 32 },
        { x: W - m - 40, y: m + 16, w: 24, h: W - m * 2 - 32 }
      ];
      // perimeter is rendered as a fence/barrier, not buildings
      this.perimeter = sides;
      for (let i = 0; i < 34; i++) {
        const side = i % 4;
        let x, y;
        if (side === 0) { x = m + 40 + rng() * (W - m * 2 - 80); y = m + 15; }
        else if (side === 1) { x = m + 40 + rng() * (W - m * 2 - 80); y = W - m - 15; }
        else if (side === 2) { x = m + 15; y = m + 40 + rng() * (W - m * 2 - 80); }
        else { x = W - m - 15; y = m + 40 + rng() * (W - m * 2 - 80); }
        this.props.push({ type: 'barrierLight', x, y, side, phase: rng() * TAU });
      }
    }

    buildSpatialIndex() {
      this.cellSize = 180;
      this.spatial = new Map();
      const add = (key, index) => {
        let arr = this.spatial.get(key);
        if (!arr) { arr = []; this.spatial.set(key, arr); }
        arr.push(index);
      };
      this.buildings.forEach((b, i) => {
        const minX = Math.floor(b.x / this.cellSize);
        const maxX = Math.floor((b.x + b.w) / this.cellSize);
        const minY = Math.floor(b.y / this.cellSize);
        const maxY = Math.floor((b.y + b.h) / this.cellSize);
        for (let gy = minY; gy <= maxY; gy++) {
          for (let gx = minX; gx <= maxX; gx++) add(gx + ',' + gy, i);
        }
      });
    }

    queryBuildings(x, y, radius) {
      const cs = this.cellSize;
      const minX = Math.floor((x - radius) / cs);
      const maxX = Math.floor((x + radius) / cs);
      const minY = Math.floor((y - radius) / cs);
      const maxY = Math.floor((y + radius) / cs);
      const result = [];
      const seen = new Set();
      for (let gy = minY; gy <= maxY; gy++) {
        for (let gx = minX; gx <= maxX; gx++) {
          const arr = this.spatial.get(gx + ',' + gy);
          if (!arr) continue;
          for (const idx of arr) {
            if (!seen.has(idx)) {
              seen.add(idx);
              result.push(this.buildings[idx]);
            }
          }
        }
      }
      return result;
    }

    generateStreetlights() {
      const rng = this.rng;
      const warm = ['#ffc47d', '#ffd39b', '#ffb56a'];
      const cool = ['#87ecff', '#a8f5ff', '#75d8f4'];
      const { grid, roadHalf } = CONFIG;
      grid.forEach((road, ri) => {
        const spacing = 325;
        for (let p = 300; p < CONFIG.world - 300; p += spacing) {
          if (ri % 2 === 0) {
            this.streetlights.push({ x: p, y: road - roadHalf - 8, color: U.pick(rng, warm), phase: rng() * TAU, dir: -1 });
            if (rng() < 0.7) this.streetlights.push({ x: road + roadHalf + 8, y: p + 80, color: U.pick(rng, cool), phase: rng() * TAU, dir: 1 });
          } else {
            this.streetlights.push({ x: p + 110, y: road + roadHalf + 8, color: U.pick(rng, warm), phase: rng() * TAU, dir: 1 });
            if (rng() < 0.7) this.streetlights.push({ x: road - roadHalf - 8, y: p, color: U.pick(rng, cool), phase: rng() * TAU, dir: -1 });
          }
        }
      });
      // traffic lights at some intersections
      for (let yi = 0; yi < grid.length; yi++) {
        for (let xi = 0; xi < grid.length; xi++) {
          if ((xi + yi) % 3 !== 0) continue;
          const x = grid[xi], y = grid[yi];
          this.trafficLights.push({
            x, y, phase: rng() * TAU,
            color: (xi + yi) % 2 === 0 ? '#ff4d56' : '#63ffb0'
          });
        }
      }
    }

    generateCrosswalks() {
      const { grid, roadHalf, world } = CONFIG;
      for (const x of grid) {
        for (const y of grid) {
          // four approaches
          for (let side = 0; side < 4; side++) {
            const dir = side;
            for (let i = -2; i <= 2; i++) {
              const bar = { dir, x: 0, y: 0, w: 0, h: 0 };
              if (dir === 0) { // road on north of intersection: crosswalk across vertical? approach from south
                bar.x = x - roadHalf + 8 + (i + 2) * 28;
                bar.y = y + roadHalf + 12;
                bar.w = 20;
                bar.h = 52;
              } else if (dir === 1) {
                bar.x = x - roadHalf - 64;
                bar.y = y - roadHalf + 8 + (i + 2) * 28;
                bar.w = 52;
                bar.h = 20;
              } else if (dir === 2) {
                bar.x = x - roadHalf + 8 + (i + 2) * 28;
                bar.y = y - roadHalf - 64;
                bar.w = 20;
                bar.h = 52;
              } else {
                bar.x = x + roadHalf + 12;
                bar.y = y - roadHalf + 8 + (i + 2) * 28;
                bar.w = 52;
                bar.h = 20;
              }
              this.crosswalks.push(bar);
            }
          }
        }
      }
    }

    generateRoadLife() {
      const rng = this.rng;
      const { grid, roadHalf } = CONFIG;
      // Parked cars hugging the curbs.
      for (let i = 0; i < 64; i++) {
        const horizontal = rng() < 0.5;
        const road = U.pick(rng, grid);
        const along = 260 + rng() * (CONFIG.world - 520);
        const side = rng() < 0.5 ? -1 : 1;
        let x, y, angle;
        if (horizontal) {
          x = along;
          y = road + side * (roadHalf - 27);
          angle = side < 0 ? Math.PI : 0;
        } else {
          x = road + side * (roadHalf - 27);
          y = along;
          angle = side < 0 ? -Math.PI / 2 : Math.PI / 2;
        }
        if (this.nearIntersection(x, y, 135)) continue;
        this.parkedCars.push({
          x, y, angle,
          color: U.pick(rng, PARKED_PAINT),
          length: 58 + rng() * 8,
          width: 26,
          solid: true
        });
      }
      // Sidewalk trees
      for (let i = 0; i < 95; i++) {
        const horizontal = rng() < 0.5;
        const road = U.pick(rng, grid);
        const along = 250 + rng() * (CONFIG.world - 500);
        const side = rng() < 0.5 ? -1 : 1;
        let x, y;
        if (horizontal) { x = along; y = road + side * (roadHalf + 17); }
        else { x = road + side * (roadHalf + 17); y = along; }
        if (this.nearIntersection(x, y, 95)) continue;
        if (this.buildings.some((b) => x > b.x - 14 && x < b.x + b.w + 14 && y > b.y - 14 && y < b.y + b.h + 14)) continue;
        this.trees.push({ x, y, r: 9 + rng() * 7, hue: rng(), sway: rng() * TAU });
      }
      // small urban props
      for (let i = 0; i < 65; i++) {
        const horizontal = rng() < 0.5;
        const road = U.pick(rng, grid);
        const along = 260 + rng() * (CONFIG.world - 520);
        const side = rng() < 0.5 ? -1 : 1;
        const x = horizontal ? along : road + side * (roadHalf + 10);
        const y = horizontal ? road + side * (roadHalf + 10) : along;
        if (this.nearIntersection(x, y, 80)) continue;
        this.props.push({ type: rng() < 0.58 ? 'hydrant' : 'bin', x, y, angle: rng() * TAU });
      }
    }

    generatePuddles() {
      const rng = this.rng;
      const { grid, roadHalf } = CONFIG;
      for (let i = 0; i < 120; i++) {
        const horizontal = rng() < 0.5;
        const road = U.pick(rng, grid);
        const along = 260 + rng() * (CONFIG.world - 520);
        const off = (rng() * 2 - 1) * (roadHalf - 34);
        const x = horizontal ? along : road + off;
        const y = horizontal ? road + off : along;
        if (this.nearIntersection(x, y, 110)) continue;
        this.puddles.push({
          x, y,
          rx: 20 + rng() * 70,
          ry: 8 + rng() * 22,
          rot: (horizontal ? 0 : Math.PI / 2) + (rng() - 0.5) * 0.4,
          alpha: 0.12 + rng() * 0.2,
          seed: rng() * TAU
        });
      }
    }

    generatePedestrians() {
      const rng = this.rng;
      const candidates = this.blocks.filter((b) => b.w > 150 && b.h > 150);
      for (let i = 0; i < 54; i++) {
        const block = U.pick(rng, candidates);
        const side = Math.floor(rng() * 4);
        let ax, ay, bx, by;
        const inset = 12 + rng() * 8;
        if (side === 0) { ax = block.x + 20; ay = block.y + inset; bx = block.x + block.w - 20; by = ay; }
        else if (side === 1) { ax = block.x + block.w - inset; ay = block.y + 20; bx = ax; by = block.y + block.h - 20; }
        else if (side === 2) { ax = block.x + block.w - 20; ay = block.y + block.h - inset; bx = block.x + 20; by = ay; }
        else { ax = block.x + inset; ay = block.y + block.h - 20; bx = ax; by = block.y + 20; }
        this.peds.push({
          ax, ay, bx, by,
          t: rng(),
          dir: rng() < 0.5 ? 1 : -1,
          speed: (9 + rng() * 15) / Math.max(1, Math.hypot(bx - ax, by - ay)),
          coat: U.pick(rng, PED_COATS),
          umbrella: rng() < 0.62 ? U.pick(rng, UMBRELLAS) : null,
          phase: rng() * TAU,
          scale: 0.85 + rng() * 0.25
        });
      }
    }

    nearIntersection(x, y, threshold) {
      const { grid } = CONFIG;
      for (const gx of grid) {
        for (const gy of grid) {
          if (Math.abs(x - gx) < threshold && Math.abs(y - gy) < threshold) return true;
        }
      }
      return false;
    }

    update(dt) {
      this.time += dt;
      for (const p of this.peds) {
        p.t += p.speed * p.dir * dt;
        if (p.t > 1) { p.t = 1; p.dir = -1; }
        if (p.t < 0) { p.t = 0; p.dir = 1; }
      }
    }

    /* ---------- collisions ---------- */
    resolveCar(car) {
      const impacts = [];
      const radius = car.radius;
      // city bounds
      const b = this.bounds;
      if (car.x - radius < b.x) {
        impacts.push(this.collideBoundary(car, b.x + radius, car.y, 1, 0));
      } else if (car.x + radius > b.x + b.w) {
        impacts.push(this.collideBoundary(car, b.x + b.w - radius, car.y, -1, 0));
      }
      if (car.y - radius < b.y) {
        impacts.push(this.collideBoundary(car, car.x, b.y + radius, 0, 1));
      } else if (car.y + radius > b.y + b.h) {
        impacts.push(this.collideBoundary(car, car.x, b.y + b.h - radius, 0, -1));
      }

      const near = this.queryBuildings(car.x, car.y, radius + 8);
      for (const bld of near) {
        const cx = U.clamp(car.x, bld.x, bld.x + bld.w);
        const cy = U.clamp(car.y, bld.y, bld.y + bld.h);
        let dx = car.x - cx;
        let dy = car.y - cy;
        let d = Math.hypot(dx, dy);
        if (d < radius) {
          let nx, ny, push;
          if (d < 0.001) {
            // center inside rect: push toward closest edge
            const dl = car.x - bld.x, dr = bld.x + bld.w - car.x;
            const dt = car.y - bld.y, db = bld.y + bld.h - car.y;
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) { nx = -1; ny = 0; push = dl + radius; }
            else if (m === dr) { nx = 1; ny = 0; push = dr + radius; }
            else if (m === dt) { nx = 0; ny = -1; push = dt + radius; }
            else { nx = 0; ny = 1; push = db + radius; }
          } else {
            nx = dx / d;
            ny = dy / d;
            push = radius - d;
          }
          car.x += nx * push;
          car.y += ny * push;
          impacts.push(this.collideNormal(car, nx, ny, bld));
        }
      }

      // parked cars near player
      for (const park of this.parkedCars) {
        if (!park.solid && park.lot) continue;
        const rr = radius + 24;
        let dx = car.x - park.x, dy = car.y - park.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 1;
          const nx = dx / d, ny = dy / d;
          car.x += nx * (rr - d);
          car.y += ny * (rr - d);
          impacts.push(this.collideNormal(car, nx, ny, park));
        }
      }
      return impacts;
    }

    collideBoundary(car, nx, ny, normalX, normalY) {
      car.x = nx;
      car.y = ny;
      return this.collideNormal(car, normalX, normalY, null);
    }

    collideNormal(car, nx, ny, object) {
      const vn = car.vx * nx + car.vy * ny;
      if (vn < 0) {
        const speed = Math.hypot(car.vx, car.vy);
        car.vx -= (1.25) * vn * nx;
        car.vy -= (1.25) * vn * ny;
        car.vx *= 0.84;
        car.vy *= 0.84;
        car.impactFlash = Math.min(1, Math.abs(vn) / 500 + 0.08);
        if (Math.abs(vn) > 150) {
          car.damage = Math.min(100, car.damage + Math.abs(vn) * 0.025);
        }
        return { force: Math.abs(vn), x: car.x - nx * car.radius, y: car.y - ny * car.radius, nx, ny, object, speed };
      }
      return { force: 0, x: car.x, y: car.y, nx, ny, object };
    }

    isOnRoad(x, y) {
      const half = CONFIG.roadHalf + 6;
      for (const gx of CONFIG.grid) if (Math.abs(x - gx) < half) return true;
      for (const gy of CONFIG.grid) if (Math.abs(y - gy) < half) return true;
      return false;
    }

    getDistrictName(x, y) {
      if (y > 3600) return 'THE STRIP';
      if (x > 3000 && y > 2400) return 'EAST HARBOR';
      if (x < 1800 && y < 2400) return 'LITTLE TOKYO';
      if (x > 3000 && y < 2400) return 'MERIDIAN HILLS';
      if (x < 1800 && y > 2400) return 'FOUNDRY ROW';
      if (x > 2400) return 'NEON MILE';
      return 'CIVIC CENTER';
    }
  }

  NH.CONFIG = CONFIG;
  NH.RaceRoute = RaceRoute;
  NH.World = World;
})();

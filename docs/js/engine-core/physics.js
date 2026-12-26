// 불씨 엔진 바탕 — 물리 (B4.1 한 벌). 파이썬 game_world.py 의 World 물리를 한 줄씩 옮긴 것이에요.
// 물체 값은 칸마다 한 배열(구조 배열)에 있어요: 파이썬·C++ 겉은 틱마다 배열을 통째로 주고받아요.
// 결과가 파이썬판과 같아야 해요(tests/apps/dev/core-physics.test.mjs 가 같은 장면을 둘 다 돌려 비교해요).
//
// 공개: World — add(spec) → 번호, remove(번호), addMap(spec) → 지도 번호, setTile, step(dt), get/set 칸,
//       order(살아 있는 물체 번호, 넣은 차례), beginPairs(이번 틱에 닿기 시작한 짝).

export const STEP = 1 / 60;
const EPS = 0.01;
const CELL = 64;
export const BODY = { none: 0, dynamic: 1, static: 2, kinematic: 3 };
const FIELDS = ["x", "y", "vx", "vy", "w", "h", "gravity", "bounce", "friction", "drag", "mass", "maxSpeed", "dx", "dy", "uid"];

const floor = Math.floor;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
// 파이썬 math.hypot 과 같은 값을 내려고 sqrt 로(두 값의 hypot 은 둘 다 정확히 반올림한 sqrt(x*x+y*y)와 거의 같아요)
const hypot = (a, b) => Math.sqrt(a * a + b * b);

export class World {
  constructor(cap = 1024) {
    this.cap = 0;
    this.grow(cap);
    this.free = [];
    this.next = 0;
    this.list = [];            // 살아 있는 물체 번호, 넣은 차례 (파이썬 world.actors 차례)
    this.maps = [];
    this.gx = 0; this.gy = 0;
    this.bounds = null;        // [x, y, w, h]
    this.rest = 1;
    this.pairs = new Set();
    this.beginPairs = [];
  }

  grow(cap) {
    const old = this.cap;
    for (const f of FIELDS) {
      const a = new Float64Array(cap);
      if (old) a.set(this[f]);
      this[f] = a;
    }
    for (const [f, T] of [["body", Uint8Array], ["shape", Uint8Array], ["sensor", Uint8Array], ["oneway", Uint8Array],
      ["alive", Uint8Array], ["onGround", Uint8Array], ["onCeiling", Uint8Array], ["onWall", Int8Array],
      ["support", Uint8Array], ["carrier", Int32Array]]) {
      const a = new T(cap);
      if (old) a.set(this[f]);
      this[f] = a;
    }
    this.cap = cap;
  }

  // ----- 넣고 빼기 -----
  add(s = {}) {
    let i = this.free.length ? this.free.pop() : this.next++;
    if (i >= this.cap) this.grow(this.cap * 2);
    this.x[i] = s.x || 0; this.y[i] = s.y || 0; this.vx[i] = s.vx || 0; this.vy[i] = s.vy || 0;
    this.w[i] = s.w ?? 32; this.h[i] = s.h ?? 32;
    this.gravity[i] = s.gravity ?? 1; this.bounce[i] = s.bounce || 0; this.friction[i] = s.friction || 0;
    this.drag[i] = s.drag || 0; this.mass[i] = s.mass ?? 1; this.maxSpeed[i] = s.maxSpeed || 0;
    this.dx[i] = 0; this.dy[i] = 0; this.uid[i] = s.uid ?? i;
    this.body[i] = typeof s.body === "number" ? s.body : BODY[s.body || "none"];
    this.shape[i] = s.shape === "circle" || s.shape === 1 ? 1 : 0;
    this.sensor[i] = s.sensor ? 1 : 0; this.oneway[i] = s.oneway ? 1 : 0;
    this.alive[i] = 1; this.onGround[i] = 0; this.onCeiling[i] = 0; this.onWall[i] = 0;
    this.support[i] = 0; this.carrier[i] = -1;
    this.list.push(i);
    return i;
  }

  remove(i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0;
    const k = this.list.indexOf(i);
    if (k >= 0) this.list.splice(k, 1);
    const u = this.uid[i];
    for (const key of [...this.pairs]) if (key.startsWith(u + ",") || key.endsWith("," + u)) this.pairs.delete(key);
    this.free.push(i);
  }

  // 겉이 틱마다 물체 n개를 배열로 통째로 넣을 때: 0..n-1 번이 살아 있는 물체(차례 = 겉의 물체 목록 차례).
  // 닿기 짝(pairs)은 uid 로 이어지므로 틱마다 번호가 바뀌어도 괜찮아요.
  load(n) {
    if (n > this.cap) { let c = this.cap; while (c < n) c *= 2; this.grow(c); }
    this.alive.fill(0);
    this.alive.fill(1, 0, n);
    this.list = Array.from({ length: n }, (_, k) => k);
    this.next = n; this.free = [];
  }

  // 지도를 통째로 바꿔요: [{rows, size, solid, oneway, x, y}, …]
  setMaps(maps) {
    this.maps = [];
    for (const m of maps) this.addMap(m);
  }

  clear() {
    for (const i of this.list) { this.alive[i] = 0; this.free.push(i); }
    this.list = [];
    this.pairs = new Set();
  }

  // 지도: rows = 글자 줄들, solid·oneway = 글자 모음
  addMap({ rows, size = 32, solid = "", oneway = "", x = 0, y = 0 }) {
    const width = Math.max(...rows.map((r) => r.length));
    const m = { grid: rows.map((r) => r.padEnd(width, ".").split("")), size: Math.max(1, size), x, y,
      solid: new Set(solid), oneway: new Set(oneway), live: true };
    this.maps.push(m);
    return this.maps.length - 1;
  }

  setTile(mapId, col, row, ch) { this.maps[mapId].grid[row][col] = ch; }
  removeMap(mapId) { const m = this.maps[mapId]; if (m) m.live = false; }

  // ----- 한 틱의 물리 (파이썬 World.step 의 물리 부분) -----
  step(dt, { events = true } = {}) {
    const list = this.list;
    for (const a of list) { this.onGround[a] = 0; this.onCeiling[a] = 0; this.onWall[a] = 0; }
    const n = Math.max(1, Math.ceil(dt / STEP - 1e-9));
    const h = dt / n;
    const statics = list.filter((a) => this.body[a] === BODY.static && !this.sensor[a]);
    const grid = statics.length ? this.makeGrid(statics, 0) : null;
    for (let k = 0; k < n; k++) this.physics(h, grid);
    this.beginPairs = events ? this.events() : (this.pairs = new Set(), []);
  }

  makeGrid(items, pad) {
    const g = new Map();
    for (const it of items) {
      const hw = this.w[it] * 0.5 + pad, hh = this.h[it] * 0.5 + pad;
      const x0 = floor((this.x[it] - hw) / CELL), x1 = floor((this.x[it] + hw) / CELL);
      const y0 = floor((this.y[it] - hh) / CELL), y1 = floor((this.y[it] + hh) / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
        const key = cx + "," + cy;
        const cell = g.get(key);
        if (cell) cell.push(it); else g.set(key, [it]);
      }
    }
    return g;
  }

  physics(h, grid) {
    const { gx, gy, list, body, sensor, alive, x, y, vx, vy } = this;
    this.rest = Math.abs(gy) * h * 3 + Math.abs(gx) * h * 3 + 1.0;
    const kin = [];
    for (const a of list) {
      if (body[a] === BODY.kinematic && alive[a]) {
        this.dx[a] = vx[a] * h; this.dy[a] = vy[a] * h;
        x[a] += this.dx[a]; y[a] += this.dy[a];
        if (!sensor[a]) kin.push(a);
      }
    }
    const dyn = [];
    for (const a of list) {
      const b = body[a];
      if (!alive[a] || b === BODY.static || b === BODY.kinematic) continue;
      if (b === BODY.dynamic) {
        vx[a] += gx * this.gravity[a] * h;
        vy[a] += gy * this.gravity[a] * h;
      }
      if (this.drag[a]) {
        const f = Math.max(0, 1 - this.drag[a] * h);
        vx[a] *= f; vy[a] *= f;
      }
      if (this.maxSpeed[a]) {
        const sp = hypot(vx[a], vy[a]);
        if (sp > this.maxSpeed[a]) { vx[a] = vx[a] / sp * this.maxSpeed[a]; vy[a] = vy[a] / sp * this.maxSpeed[a]; }
      }
      let dx = vx[a] * h, dy = vy[a] * h;
      if (b === BODY.dynamic && !sensor[a]) {
        this.support[a] = 0;
        const c = this.carrier[a];
        this.carrier[a] = -1;
        if (c >= 0 && alive[c] && body[c] === BODY.kinematic) { dx += this.dx[c]; dy += this.dy[c]; }
        if (this.shape[a] === 1) this.moveCircle(a, dx, dy, grid, kin);
        else this.moveRect(a, dx, dy, grid, kin);
        this.keepInside(a);
        if (this.onGround[a] && this.friction[a]) vx[a] *= Math.max(0, 1 - this.friction[a] * 10 * h);
        dyn.push(a);
      } else {
        x[a] += dx; y[a] += dy;
      }
    }
    if (dyn.length > 1) {
      this.resolveDynamic(dyn);
      for (const a of dyn) {
        if (this.shape[a] === 1) this.moveCircle(a, 0, 0, grid, kin);
        else this.unstickRect(a, grid, kin);
        this.keepInside(a);
      }
    }
  }

  // 장애물: [l, t, r, b, 종류(0 지도 벽, 1 한쪽 발판, 2 물체 벽), 물체 번호 또는 -1]
  obstacles(l, t, r, b, grid, kin, exclude) {
    const out = [];
    for (const m of this.maps) {
      if (m.live && (m.solid.size || m.oneway.size)) this.mapHits(m, l, t, r, b, out);
    }
    if (grid) {
      const seen = new Set();
      for (let cx = floor(l / CELL); cx <= floor(r / CELL); cx++) {
        for (let cy = floor(t / CELL); cy <= floor(b / CELL); cy++) {
          const cell = grid.get(cx + "," + cy);
          if (!cell) continue;
          for (const o of cell) {
            if (!seen.has(o) && this.alive[o]) { seen.add(o); out.push(this.obstacle(o)); }
          }
        }
      }
    }
    for (const o of kin) if (o !== exclude) out.push(this.obstacle(o));
    return out;
  }

  obstacle(o) {
    const hw = this.w[o] * 0.5, hh = this.h[o] * 0.5;
    return [this.x[o] - hw, this.y[o] - hh, this.x[o] + hw, this.y[o] + hh, this.oneway[o] ? 1 : 2, o];
  }

  mapHits(m, l, t, r, b, out) {
    const s = m.size, grid = m.grid;
    const c0 = Math.max(0, floor((l - m.x) / s));
    const c1 = Math.min(grid[0].length - 1, floor((r - EPS - m.x) / s));
    const r0 = Math.max(0, floor((t - m.y) / s));
    const r1 = Math.min(grid.length - 1, floor((b - EPS - m.y) / s));
    for (let row = r0; row <= r1; row++) {
      const line = grid[row], ty = m.y + row * s;
      for (let col = c0; col <= c1; col++) {
        const ch = line[col];
        if (m.solid.has(ch)) { const tx = m.x + col * s; out.push([tx, ty, tx + s, ty + s, 0, -1]); }
        else if (m.oneway.has(ch)) { const tx = m.x + col * s; out.push([tx, ty, tx + s, ty + s, 1, -1]); }
      }
    }
  }

  bounced(v, bounce) {
    const nv = -v * bounce;
    return Math.abs(nv) > this.rest ? nv : 0;
  }

  moveRect(a, dx, dy, grid, kin) {
    const { x, y } = this;
    const hw = this.w[a] * 0.5, hh = this.h[a] * 0.5;
    const limit = Math.max(1, Math.min(hw, hh));
    const steps = Math.min(16, Math.trunc(Math.max(Math.abs(dx), Math.abs(dy)) / limit) + 1);
    let sx = dx / steps, sy = dy / steps;
    for (let k = 0; k < steps; k++) {
      if (sx) {
        const prevL = x[a] - hw, prevR = x[a] + hw;
        x[a] += sx;
        let hit = null;
        for (const o of this.obstacles(x[a] - hw, y[a] - hh, x[a] + hw, y[a] + hh, grid, kin, a)) {
          const [l, t, r, b, kind] = o;
          if (kind === 1 || !(y[a] - hh < b - EPS && y[a] + hh > t + EPS)) continue;
          if (sx > 0) {
            if (l >= prevR - EPS && x[a] + hw > l + EPS && (hit === null || l < hit[0])) hit = o;
          } else if (r <= prevL + EPS && x[a] - hw < r - EPS && (hit === null || r > hit[2])) hit = o;
        }
        if (hit !== null) {
          if (sx > 0) { x[a] = hit[0] - hw; this.onWall[a] = 1; }
          else { x[a] = hit[2] + hw; this.onWall[a] = -1; }
          this.vx[a] = this.bounced(this.vx[a], this.bounce[a]);
          sx = 0;
        }
      }
      if (sy) {
        const prevT = y[a] - hh, prevB = y[a] + hh;
        y[a] += sy;
        let hit = null;
        for (const o of this.obstacles(x[a] - hw, y[a] - hh, x[a] + hw, y[a] + hh, grid, kin, a)) {
          const [l, t, r, b, kind] = o;
          if (!(x[a] - hw < r - EPS && x[a] + hw > l + EPS)) continue;
          if (sy > 0) {
            if (t >= prevB - 0.5 && y[a] + hh > t + EPS && (hit === null || t < hit[1])) hit = o;
          } else if (kind !== 1 && b <= prevT + EPS && y[a] - hh < b - EPS && (hit === null || b > hit[3])) hit = o;
        }
        if (hit !== null) {
          if (sy > 0) {
            y[a] = hit[1] - hh;
            this.onGround[a] = 1; this.support[a] = 1;
            if (hit[5] >= 0 && this.body[hit[5]] === BODY.kinematic) this.carrier[a] = hit[5];
          } else {
            y[a] = hit[3] + hh;
            this.onCeiling[a] = 1;
          }
          this.vy[a] = this.bounced(this.vy[a], this.bounce[a]);
          sy = 0;
        }
      }
    }
    this.unstickRect(a, grid, kin);
  }

  unstickRect(a, grid, kin) {
    const { x, y } = this;
    const hw = this.w[a] * 0.5, hh = this.h[a] * 0.5;
    for (const o of this.obstacles(x[a] - hw, y[a] - hh, x[a] + hw, y[a] + hh, grid, kin, a)) {
      const [l, t, r, b, kind, ref] = o;
      if (kind === 1) continue;
      const ox = Math.min(x[a] + hw, r) - Math.max(x[a] - hw, l);
      const oy = Math.min(y[a] + hh, b) - Math.max(y[a] - hh, t);
      if (ox <= EPS || oy <= EPS) continue;
      if (ox < oy) {
        if (x[a] < (l + r) / 2) { x[a] -= ox; this.onWall[a] = 1; this.vx[a] = Math.min(this.vx[a], 0); }
        else { x[a] += ox; this.onWall[a] = -1; this.vx[a] = Math.max(this.vx[a], 0); }
      } else if (y[a] < (t + b) / 2) {
        y[a] -= oy;
        this.onGround[a] = 1; this.support[a] = 1;
        this.vy[a] = Math.min(this.vy[a], 0);
        if (ref >= 0 && this.body[ref] === BODY.kinematic) this.carrier[a] = ref;
      } else {
        y[a] += oy;
        this.onCeiling[a] = 1;
        this.vy[a] = Math.max(this.vy[a], 0);
      }
    }
  }

  moveCircle(a, dx, dy, grid, kin) {
    const { x, y, vx, vy } = this;
    const rad = this.w[a] * 0.5;
    const steps = Math.min(16, Math.trunc(Math.max(Math.abs(dx), Math.abs(dy)) / Math.max(1, rad)) + 1);
    const sx = dx / steps, sy = dy / steps;
    for (let k = 0; k < steps; k++) {
      const prevB = y[a] + rad;
      x[a] += sx; y[a] += sy;
      for (const o of this.obstacles(x[a] - rad, y[a] - rad, x[a] + rad, y[a] + rad, grid, kin, a)) {
        const [l, t, r, b, kind, ref] = o;
        if (kind === 1 && (vy[a] < 0 || prevB > t + 0.5)) continue;
        let nx, ny, pen;
        if (ref >= 0 && this.shape[ref] === 1) {
          const ddx = x[a] - x[ref], ddy = y[a] - y[ref];
          const d = hypot(ddx, ddy);
          pen = rad + this.w[ref] * 0.5 - d;
          if (pen <= 0) continue;
          if (d > 1e-9) { nx = ddx / d; ny = ddy / d; } else { nx = 0; ny = -1; }
        } else {
          const px = x[a] < l ? l : x[a] > r ? r : x[a];
          const py = y[a] < t ? t : y[a] > b ? b : y[a];
          const ddx = x[a] - px, ddy = y[a] - py;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 >= rad * rad) continue;
          if (d2 > 1e-12) {
            const d = Math.sqrt(d2);
            nx = ddx / d; ny = ddy / d; pen = rad - d;
          } else { // 가운데가 벽 속: 가장 가까운 면으로 (파이썬 min(튜플) 과 같은 차례)
            const cand = [[x[a] - l, -1, 0], [r - x[a], 1, 0], [y[a] - t, 0, -1], [b - y[a], 0, 1]];
            let best = cand[0];
            for (const c of cand) if (c[0] < best[0] || (c[0] === best[0] && (c[1] < best[1] || (c[1] === best[1] && c[2] < best[2])))) best = c;
            [, nx, ny] = best;
            pen = best[0] + rad;
          }
        }
        x[a] += nx * pen; y[a] += ny * pen;
        const vn = vx[a] * nx + vy[a] * ny;
        if (vn < 0) {
          const e = Math.abs(vn) * this.bounce[a] > this.rest ? this.bounce[a] : 0;
          vx[a] -= (1 + e) * vn * nx;
          vy[a] -= (1 + e) * vn * ny;
        }
        if (ny < -0.5) {
          this.onGround[a] = 1; this.support[a] = 1;
          if (ref >= 0 && this.body[ref] === BODY.kinematic) this.carrier[a] = ref;
        } else if (ny > 0.5) this.onCeiling[a] = 1;
        if (nx < -0.5) this.onWall[a] = 1;
        else if (nx > 0.5) this.onWall[a] = -1;
      }
    }
  }

  keepInside(a) {
    const bd = this.bounds;
    if (!bd) return;
    const [bx, by, bw, bh] = bd;
    const { x, y, vx, vy } = this;
    const hw = this.w[a] * 0.5, hh = this.h[a] * 0.5;
    if (x[a] - hw < bx) {
      x[a] = bx + hw;
      vx[a] = vx[a] < 0 ? -this.bounced(-vx[a], this.bounce[a]) : vx[a];
      this.onWall[a] = -1;
    } else if (x[a] + hw > bx + bw) {
      x[a] = bx + bw - hw;
      vx[a] = vx[a] > 0 ? this.bounced(vx[a], this.bounce[a]) : vx[a];
      this.onWall[a] = 1;
    }
    if (y[a] - hh < by) {
      y[a] = by + hh;
      vy[a] = vy[a] < 0 ? -this.bounced(-vy[a], this.bounce[a]) : vy[a];
      this.onCeiling[a] = 1;
    } else if (y[a] + hh > by + bh) {
      y[a] = by + bh - hh;
      vy[a] = vy[a] > 0 ? this.bounced(vy[a], this.bounce[a]) : vy[a];
      this.onGround[a] = 1; this.support[a] = 1;
    }
  }

  gridPairs(items, pad) {
    const pairs = [], done = new Set();
    for (const cell of this.makeGrid(items, pad).values()) {
      if (cell.length < 2) continue;
      for (let i = 0; i < cell.length; i++) for (let j = i + 1; j < cell.length; j++) {
        const a = cell[i], b = cell[j];
        const key = a < b ? a + "," + b : b + "," + a;
        if (!done.has(key)) { done.add(key); pairs.push([a, b, key]); }
      }
    }
    return pairs;
  }

  resolveDynamic(dyn) {
    const pairs = this.gridPairs(dyn, 1.0);
    if (!pairs.length) return;
    const y = this.y;
    pairs.sort((p, q) => -Math.max(y[p[0]], y[p[1]]) - -Math.max(y[q[0]], y[q[1]]));
    for (let k = 0; k < 4; k++) for (const [a, b] of pairs) this.resolvePair(a, b);
  }

  resolvePair(a, b) {
    const { x, y, w, h, vx, vy } = this;
    const ac = this.shape[a] === 1, bc = this.shape[b] === 1;
    let nx, ny, pen;
    if (ac && bc) {
      const dx = x[b] - x[a], dy = y[b] - y[a];
      const d = hypot(dx, dy);
      pen = w[a] * 0.5 + w[b] * 0.5 - d;
      if (pen <= 0) return;
      if (d > 1e-9) { nx = dx / d; ny = dy / d; } else { nx = 0; ny = 1; }
    } else if (ac || bc) {
      const c = ac ? a : b, rr = ac ? b : a;
      const hw = w[rr] * 0.5, hh = h[rr] * 0.5;
      const px = clamp(x[c], x[rr] - hw, x[rr] + hw);
      const py = clamp(y[c], y[rr] - hh, y[rr] + hh);
      const dx = x[c] - px, dy = y[c] - py;
      const d = hypot(dx, dy);
      const rad = w[c] * 0.5;
      if (d >= rad) return;
      if (d > 1e-9) { nx = dx / d; ny = dy / d; pen = rad - d; }
      else {
        const ox = hw - Math.abs(x[c] - x[rr]), oy = hh - Math.abs(y[c] - y[rr]);
        if (ox < oy) { nx = x[c] > x[rr] ? 1 : -1; ny = 0; pen = ox + rad; }
        else { nx = 0; ny = y[c] > y[rr] ? 1 : -1; pen = oy + rad; }
      }
      if (c === a) { nx = -nx; ny = -ny; }
    } else {
      const ox = (w[a] + w[b]) * 0.5 - Math.abs(x[a] - x[b]);
      const oy = (h[a] + h[b]) * 0.5 - Math.abs(y[a] - y[b]);
      if (ox <= 0 || oy <= 0) return;
      if (ox < oy) { nx = x[b] > x[a] ? 1 : -1; ny = 0; pen = ox; }
      else { nx = 0; ny = y[b] > y[a] ? 1 : -1; pen = oy; }
    }
    let ia = 1 / this.mass[a], ib = 1 / this.mass[b];
    if (ny > 0.5 && this.support[b] && !this.support[a]) { ib = 0; this.support[a] = 1; }
    else if (ny < -0.5 && this.support[a] && !this.support[b]) { ia = 0; this.support[b] = 1; }
    const corr = pen / (ia + ib);
    x[a] -= nx * corr * ia; y[a] -= ny * corr * ia;
    x[b] += nx * corr * ib; y[b] += ny * corr * ib;
    const vn = (vx[b] - vx[a]) * nx + (vy[b] - vy[a]) * ny;
    if (vn < 0) {
      let e = Math.max(this.bounce[a], this.bounce[b]);
      if (Math.abs(vn) * e <= this.rest) e = 0;
      const j = -(1 + e) * vn / (ia + ib);
      vx[a] -= j * ia * nx; vy[a] -= j * ia * ny;
      vx[b] += j * ib * nx; vy[b] += j * ib * ny;
    }
    if (ny > 0.5) { this.onGround[a] = 1; this.onCeiling[b] = 1; }
    else if (ny < -0.5) { this.onGround[b] = 1; this.onCeiling[a] = 1; }
    if (nx > 0.5) { this.onWall[a] = 1; this.onWall[b] = -1; }
    else if (nx < -0.5) { this.onWall[a] = -1; this.onWall[b] = 1; }
  }

  overlap(a, b, pad) {
    const { x, y, w, h } = this;
    const ac = this.shape[a] === 1, bc = this.shape[b] === 1;
    if (ac && bc) { const rr = w[a] / 2 + w[b] / 2 + pad; return (x[a] - x[b]) ** 2 + (y[a] - y[b]) ** 2 < rr * rr; }
    if (ac) return circleRect(x[a], y[a], w[a] / 2 + pad, x[b] - w[b] / 2, y[b] - h[b] / 2, x[b] + w[b] / 2, y[b] + h[b] / 2);
    if (bc) return circleRect(x[b], y[b], w[b] / 2 + pad, x[a] - w[a] / 2, y[a] - h[a] / 2, x[a] + w[a] / 2, y[a] + h[a] / 2);
    return Math.abs(x[a] - x[b]) * 2 < w[a] + w[b] + 2 * pad && Math.abs(y[a] - y[b]) * 2 < h[a] + h[b] + 2 * pad;
  }

  // 닿기 시작한 짝 [a, b] (파이썬 World._events 의 차례 그대로). 부르기(on_hit 등)는 겉이 해요.
  events() {
    const cur = new Set(), order = [];
    for (const cell of this.makeGrid(this.list.filter((a) => this.alive[a]), 1.0).values()) {
      if (cell.length < 2) continue;
      for (let i = 0; i < cell.length; i++) for (let j = i + 1; j < cell.length; j++) {
        const a = cell[i], b = cell[j], ua = this.uid[a], ub = this.uid[b];
        const key = ua < ub ? ua + "," + ub : ub + "," + ua;
        if (cur.has(key) || !this.overlap(a, b, 0.5)) continue;
        cur.add(key);
        if (!this.pairs.has(key)) order.push([a, b]);
      }
    }
    this.pairs = cur;
    return order;
  }
}

function circleRect(cx, cy, r, l, t, rr, b) {
  const px = cx < l ? l : cx > rr ? rr : cx;
  const py = cy < t ? t : cy > b ? b : cy;
  return (cx - px) ** 2 + (cy - py) ** 2 < r * r;
}

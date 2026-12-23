// B4.1 확정 시험용 엔진 바탕(시제품). 진짜 바탕이 아니라 "한 벌 JS 바탕이 빠를 수 있나"를 재는 최소 꼴이에요.
// 물체 값은 칸마다 한 배열(구조 배열 SoA): 언어 쪽은 틱마다 배열을 한 번에 주고받아요.
export class Core {
  constructor(cap = 32768) {
    this.cap = cap; this.n = 0;
    this.x = new Float64Array(cap); this.y = new Float64Array(cap);
    this.vx = new Float64Array(cap); this.vy = new Float64Array(cap);
    this.w = new Float64Array(cap); this.h = new Float64Array(cap);
    this.parts = new Uint8Array(cap);      // 비트: 1 몸, 2 그리기, 4 무게(중력)
    this.color = new Uint32Array(cap);
    this.hits = 0;
    this.cell = 64; this.gw = 0; this.gh = 0; this.head = null; this.next = new Int32Array(cap);
    this.cmds = new Float32Array(cap * 5); this.ncmd = 0;
    this.worldW = 960; this.worldH = 540;
  }
  add(x, y, w = 16, h = 16, parts = 0) {
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.w[i] = w; this.h[i] = h; this.parts[i] = parts;
    this.vx[i] = 0; this.vy[i] = 0; this.color[i] = 0xffcc00;
    return i;
  }
  // 한 틱: 무게 → 움직임 → 벽 → 겹침(격자) → 그리기 명령
  tick(dt) {
    const { n, x, y, vx, vy, w, h, parts } = this;
    for (let i = 0; i < n; i++) {
      const p = parts[i];
      if (p === 0) continue;
      if (p & 4) vy[i] += 600 * dt;
      if (p & 1) {
        x[i] += vx[i] * dt; y[i] += vy[i] * dt;
        if (x[i] < 0) { x[i] = 0; vx[i] = -vx[i]; } else if (x[i] + w[i] > this.worldW) { x[i] = this.worldW - w[i]; vx[i] = -vx[i]; }
        if (y[i] < 0) { y[i] = 0; vy[i] = -vy[i]; } else if (y[i] + h[i] > this.worldH) { y[i] = this.worldH - h[i]; vy[i] = -vy[i] * 0.5; }
      }
    }
    this.collide();
    this.draw();
  }
  collide() {
    const { n, x, y, w, h, parts, cell, next } = this;
    const gw = Math.ceil(this.worldW / cell) + 1, gh = Math.ceil(this.worldH / cell) + 1;
    if (!this.head || this.head.length !== gw * gh) this.head = new Int32Array(gw * gh);
    const head = this.head; head.fill(-1);
    for (let i = 0; i < n; i++) {
      if (!(parts[i] & 1)) continue;
      const c = Math.min(gw - 1, Math.max(0, (x[i] / cell) | 0)) + Math.min(gh - 1, Math.max(0, (y[i] / cell) | 0)) * gw;
      next[i] = head[c]; head[c] = i;
    }
    let hits = 0;
    for (let i = 0; i < n; i++) {
      if (!(parts[i] & 1)) continue;
      const cx = Math.min(gw - 1, Math.max(0, (x[i] / cell) | 0)), cy = Math.min(gh - 1, Math.max(0, (y[i] / cell) | 0));
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const gx = cx + ox, gy = cy + oy;
        if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
        for (let j = head[gx + gy * gw]; j !== -1; j = next[j]) {
          if (j <= i) continue;
          if (x[i] < x[j] + w[j] && x[j] < x[i] + w[i] && y[i] < y[j] + h[j] && y[j] < y[i] + h[i]) hits++;
        }
      }
    }
    this.hits = hits;
  }
  draw() {
    const { n, x, y, w, h, parts, cmds } = this;
    let k = 0;
    for (let i = 0; i < n; i++) {
      if (!(parts[i] & 2)) continue;
      cmds[k++] = x[i]; cmds[k++] = y[i]; cmds[k++] = w[i]; cmds[k++] = h[i]; cmds[k++] = this.color[i];
    }
    this.ncmd = k / 5;
  }
  checksum() {
    let s = 0;
    for (let i = 0; i < this.n; i++) s = (s * 31 + Math.round(this.x[i] * 1000) + Math.round(this.y[i] * 1000) * 7) % 2147483647;
    return s;
  }
}

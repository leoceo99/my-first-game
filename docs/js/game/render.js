// 게임 그리기 (워커 안에서 OffscreenCanvas 에 그려요).
// 파이썬(py/game.py)이 매 프레임 넘겨주는 명령 목록을 그대로 실행해요.
// 나중에 C/C++(N3)도 같은 명령 목록을 만들면 이 코드를 그대로 써요. 명령 형식은 design/game-engine.md.

const CHUNK = 16; // 타일맵을 미리 그려 둘 조각 크기 (칸 수)
const FONT = 'system-ui, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

export class Renderer {
  constructor(canvas, dpr = 1) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.dpr = Math.max(1, Math.min(3, dpr || 1));
    this.width = 960;
    this.height = 540;
    this.images = new Map(); // 이름 → ImageBitmap 또는 OffscreenCanvas
    this.sizes = {}; // 새로 다 불러온 그림 크기 (다음 프레임에 파이썬에게 알려줘요)
    this.problems = []; // 그림을 못 불러온 까닭 (실행 결과 탭에 보여줘요)
    this.scratch = null; // 어둠(darkness) 그릴 때 쓰는 종이
    this.maps = new Map(); // 타일맵 번호 → { rows, size, looks, chunks }
    this.imageVersion = 0; // 그림을 새로 불러올 때마다 +1 (타일 조각을 다시 그리게)
    this.resize(960, 540);
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
  }

  /** 다 불러온 그림 크기를 한 번만 꺼내 가요 */
  takeSizes() {
    const sizes = this.sizes;
    this.sizes = {};
    return sizes;
  }

  takeProblems() {
    const p = this.problems;
    this.problems = [];
    return p;
  }

  request(req) {
    if (req[0] === "load") this.loadImage(req[1], req[2]);
    else if (req[0] === "pixels") this.pixelArt(req[1], req[2], req[3], req[4]);
    else if (req[0] === "tilemap") this.maps.set(req[1], { rows: req[2].map((r) => [...r]), size: req[3], looks: req[4], chunks: new Map() });
    else if (req[0] === "tile") this.setTile(req[1], req[2], req[3], req[4]);
    else if (req[0] === "paper") this.drawPaper(req[1], req[2], req[3], req[4], req[5]);
  }

  /**
   * 도화지: 그린 것이 남아 있는 그림. ["paper", 이름, 너비, 높이, 지우기, 명령들]
   * 명령들을 도화지 위에 한 번만 그리고, 화면에는 image 명령으로 붙여요 (거북이 그림, 그림판 놀이 …).
   */
  drawPaper(name, w, h, wipe, cmds) {
    let paper = this.images.get(name);
    const pw = Math.max(1, Math.round(w * this.dpr));
    const ph = Math.max(1, Math.round(h * this.dpr));
    if (!paper || !paper.paperScale || paper.width !== pw || paper.height !== ph) {
      paper = new OffscreenCanvas(pw, ph);
      paper.paperScale = this.dpr;
      this.images.set(name, paper);
      this.sizes[name] = [w, h];
    }
    const saved = [this.canvas, this.ctx];
    this.canvas = paper;
    this.ctx = paper.getContext("2d");
    try {
      if (wipe) this.ctx.clearRect(0, 0, pw, ph);
      if (cmds && cmds.length) this.draw(cmds);
    } finally {
      [this.canvas, this.ctx] = saved;
    }
  }

  setTile(id, col, row, ch) {
    const map = this.maps.get(id);
    if (!map || !map.rows[row]) return;
    map.rows[row][col] = ch;
    map.chunks.delete(`${Math.floor(col / CHUNK)},${Math.floor(row / CHUNK)}`);
  }

  async loadImage(name, url) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bitmap = await createImageBitmap(await response.blob());
      this.images.set(name, bitmap);
      this.sizes[name] = [bitmap.width, bitmap.height];
      this.imageVersion += 1;
    } catch (err) {
      this.problems.push(`그림 '${name}'을(를) 불러오지 못했어요 (${url}): ${err && err.message ? err.message : err}`);
    }
  }

  pixelArt(name, rows, palette, pixel) {
    const w = Math.max(...rows.map((r) => r.length)) * pixel;
    const h = rows.length * pixel;
    const canvas = new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
    const ctx = canvas.getContext("2d");
    rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        const color = palette[ch];
        if (!color) return;
        ctx.fillStyle = color;
        ctx.fillRect(x * pixel, y * pixel, pixel, pixel);
      });
    });
    this.images.set(name, canvas);
    this.sizes[name] = [w, h];
    this.imageVersion += 1;
  }

  /** 한 프레임 그리기 */
  draw(cmds) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.imageSmoothingEnabled = false; // 글자 그림(픽셀 아트)이 흐려지지 않게
    let depth = 0;
    for (const c of cmds) {
      switch (c[0]) {
        case "clear":
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = "source-over";
          ctx.fillStyle = c[1];
          ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
          ctx.restore();
          break;
        case "rect": {
          const [, x, y, w, h, color, line, round] = c;
          ctx.beginPath();
          if (round > 0 && ctx.roundRect) ctx.roundRect(x, y, w, h, round);
          else ctx.rect(x, y, w, h);
          this.paint(color, line);
          break;
        }
        case "circle":
          ctx.beginPath();
          ctx.arc(c[1], c[2], c[3], 0, Math.PI * 2);
          this.paint(c[4], c[5]);
          break;
        case "ellipse":
          ctx.beginPath();
          ctx.ellipse(c[1], c[2], c[3], c[4], 0, 0, Math.PI * 2);
          this.paint(c[5], c[6]);
          break;
        case "line":
          ctx.beginPath();
          ctx.moveTo(c[1], c[2]);
          ctx.lineTo(c[3], c[4]);
          ctx.strokeStyle = c[5];
          ctx.lineWidth = c[6];
          ctx.lineCap = "round";
          ctx.stroke();
          break;
        case "poly": {
          const pts = c[1];
          ctx.beginPath();
          ctx.moveTo(pts[0], pts[1]);
          for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
          ctx.closePath();
          this.paint(c[2], c[3]);
          break;
        }
        case "text":
          this.drawText(c);
          break;
        case "dots":
          this.drawDots(c[1], c[2]);
          break;
        case "tiles":
          this.drawTiles(c[1], c[2], c[3]);
          break;
        case "image":
          this.drawImage(c);
          break;
        case "dark":
          this.drawDarkness(c[1], c[2], c[3]);
          break;
        case "push":
          ctx.save();
          depth += 1;
          break;
        case "pop":
          if (depth > 0) {
            ctx.restore();
            depth -= 1;
          }
          break;
        case "translate":
          ctx.translate(c[1], c[2]);
          break;
        case "rotate":
          ctx.rotate(c[1]);
          break;
        case "scale":
          ctx.scale(c[1], c[2]);
          break;
        case "alpha":
          ctx.globalAlpha = c[1];
          break;
        case "blend":
          ctx.globalCompositeOperation = c[1];
          break;
        default:
          break;
      }
    }
    while (depth-- > 0) ctx.restore();
  }

  /** 글자: width 가 있으면 줄 바꿈, reveal 이 0 이상이면 그 글자 수만큼만 (대화 상자의 한 자씩 나오기) */
  drawText(c) {
    const [, s, x, y, size, color, align, bold, width = 0, reveal = -1] = c;
    const ctx = this.ctx;
    ctx.font = `${bold ? "700 " : ""}${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    ctx.fillStyle = color;
    let lines = String(s).split("\n");
    if (width > 0) lines = lines.flatMap((line) => this.wrap(line, width));
    let left = reveal >= 0 ? reveal : Infinity;
    for (let i = 0; i < lines.length && left > 0; i++) {
      const line = lines[i].length > left ? lines[i].slice(0, left) : lines[i];
      left -= lines[i].length;
      ctx.fillText(line, x, y + i * size * 1.3);
    }
  }

  /** 너비에 맞춰 줄 나누기: 띄어쓰기에서 먼저 나누고, 한 낱말이 너무 길면 글자 단위로 */
  wrap(line, width) {
    const ctx = this.ctx;
    if (ctx.measureText(line).width <= width) return [line];
    const out = [];
    let cur = "";
    for (const word of line.split(/(?<= )/)) {
      if (ctx.measureText(cur + word).width <= width) {
        cur += word;
        continue;
      }
      if (cur) out.push(cur);
      cur = "";
      for (const ch of word) {
        if (cur && ctx.measureText(cur + ch).width > width) {
          out.push(cur);
          cur = "";
        }
        cur += ch;
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  /** 파티클: 같은 색 알갱이를 한꺼번에 [x, y, 반지름, 불투명도, ...] */
  drawDots(color, flat) {
    const ctx = this.ctx;
    const base = ctx.globalAlpha;
    ctx.fillStyle = color;
    for (let i = 0; i < flat.length; i += 4) {
      const r = flat[i + 2];
      ctx.globalAlpha = base * flat[i + 3];
      if (r < 1.5) ctx.fillRect(flat[i] - r, flat[i + 1] - r, r * 2, r * 2);
      else {
        ctx.beginPath();
        ctx.arc(flat[i], flat[i + 1], r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = base;
  }

  /** 타일맵: 16×16 칸씩 조각으로 미리 그려 두고, 화면에 보이는 조각만 그려요 (큰 지도도 빠르게) */
  drawTiles(id, ox, oy) {
    const map = this.maps.get(id);
    if (!map) return;
    const ctx = this.ctx;
    const inv = ctx.getTransform().inverse();
    const { width, height } = this.canvas;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [px, py] of [[0, 0], [width, 0], [0, height], [width, height]]) {
      const p = inv.transformPoint({ x: px, y: py });
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const span = map.size * CHUNK;
    const cols = map.rows[0] ? map.rows[0].length : 0;
    const c0 = Math.max(0, Math.floor((minX - ox) / span)), c1 = Math.min(Math.ceil(cols / CHUNK) - 1, Math.floor((maxX - ox) / span));
    const r0 = Math.max(0, Math.floor((minY - oy) / span)), r1 = Math.min(Math.ceil(map.rows.length / CHUNK) - 1, Math.floor((maxY - oy) / span));
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const chunk = this.chunk(map, cx, cy);
        if (chunk) ctx.drawImage(chunk, ox + cx * span, oy + cy * span, span, span);
      }
    }
  }

  chunk(map, cx, cy) {
    const key = `${cx},${cy}`;
    let entry = map.chunks.get(key);
    if (entry && (entry.version === this.imageVersion || !entry.usesImages)) return entry.canvas;
    const scale = Math.min(this.dpr, 2048 / (map.size * CHUNK));
    const px = Math.max(1, Math.round(map.size * CHUNK * scale));
    const canvas = entry ? entry.canvas : new OffscreenCanvas(px, px);
    const g = canvas.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingEnabled = false;
    const k = canvas.width / (map.size * CHUNK);
    let usesImages = false;
    for (let r = 0; r < CHUNK; r++) {
      const row = map.rows[cy * CHUNK + r];
      if (!row) break;
      for (let c = 0; c < CHUNK; c++) {
        const ch = row[cx * CHUNK + c];
        const look = ch === undefined ? null : map.looks[ch];
        if (!look) continue;
        const x = Math.floor(c * map.size * k), y = Math.floor(r * map.size * k);
        const s = Math.ceil(map.size * k);
        if (look[1]) {
          usesImages = true;
          const img = this.images.get(look[1]);
          if (img) g.drawImage(img, x, y, s, s);
        } else if (look[0]) {
          g.fillStyle = look[0];
          g.fillRect(x, y, s, s);
        }
      }
    }
    entry = { canvas, version: this.imageVersion, usesImages };
    map.chunks.set(key, entry);
    return canvas;
  }

  paint(color, line) {
    const ctx = this.ctx;
    if (line > 0) {
      ctx.strokeStyle = color;
      ctx.lineWidth = line;
      ctx.lineJoin = "round";
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  drawImage(c) {
    const [, name, x, y, w, h, angle, alpha, flip, center, part] = c;
    const img = this.images.get(name);
    if (!img || w === 0 || h === 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate((angle * Math.PI) / 180);
    if (flip) ctx.scale(-1, 1);
    if (alpha < 1) ctx.globalAlpha *= alpha;
    const dx = center ? -w / 2 : flip ? -w : 0;
    const dy = center ? -h / 2 : 0;
    const k = img.paperScale || 1; // 도화지는 화면 배율로 크게 그려 두었어요
    if (part) ctx.drawImage(img, part[0] * k, part[1] * k, part[2] * k, part[3] * k, dx, dy, w, h);
    else ctx.drawImage(img, dx, dy, w, h);
    ctx.restore();
  }

  /** 화면을 어둡게 덮고 빛 자리만 뚫어요. 빛 자리는 지금의 위치·확대(카메라)를 따라가요. */
  drawDarkness(color, amount, lights) {
    const ctx = this.ctx;
    const { width, height } = this.canvas;
    if (!this.scratch || this.scratch.width !== width || this.scratch.height !== height) {
      this.scratch = new OffscreenCanvas(width, height);
    }
    const s = this.scratch.getContext("2d");
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalCompositeOperation = "source-over";
    s.clearRect(0, 0, width, height);
    s.globalAlpha = amount;
    s.fillStyle = color;
    s.fillRect(0, 0, width, height);
    s.globalAlpha = 1;
    s.globalCompositeOperation = "destination-out";
    const m = ctx.getTransform();
    const zoom = Math.hypot(m.a, m.b);
    for (const [lx, ly, r, soft] of lights) {
      const p = m.transformPoint({ x: lx, y: ly });
      const radius = r * zoom;
      if (radius <= 0) continue;
      const g = s.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(Math.max(0, Math.min(0.99, 1 - soft)), "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      s.fillStyle = g;
      s.beginPath();
      s.arc(p.x, p.y, radius, 0, Math.PI * 2);
      s.fill();
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.scratch, 0, 0);
    ctx.restore();
  }

  /** 테스트용: (x, y) 자리의 색 [r, g, b, a] (게임 속 단위) */
  peek(x, y) {
    const d = this.ctx.getImageData(Math.floor(x * this.dpr), Math.floor(y * this.dpr), 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  }
}

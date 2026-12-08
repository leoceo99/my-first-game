// 게임 그리기 (워커 안에서 OffscreenCanvas 에 그려요).
// 파이썬(py/game.py)이 매 프레임 넘겨주는 명령 목록을 그대로 실행해요.
// 나중에 C/C++(N3)도 같은 명령 목록을 만들면 이 코드를 그대로 써요. 명령 형식은 design/game-engine.md.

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
  }

  async loadImage(name, url) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bitmap = await createImageBitmap(await response.blob());
      this.images.set(name, bitmap);
      this.sizes[name] = [bitmap.width, bitmap.height];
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
        case "text": {
          const [, s, x, y, size, color, align, bold] = c;
          ctx.font = `${bold ? "700 " : ""}${size}px ${FONT}`;
          ctx.textAlign = align;
          ctx.textBaseline = "top";
          ctx.fillStyle = color;
          const lines = String(s).split("\n");
          lines.forEach((line, i) => ctx.fillText(line, x, y + i * size * 1.25));
          break;
        }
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
    if (part) ctx.drawImage(img, part[0], part[1], part[2], part[3], dx, dy, w, h);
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

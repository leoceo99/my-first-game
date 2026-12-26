// 게임 화면 (메인 스레드): 그림판 만들기, 입력 받기, 소리 내기, 화면 버튼, 전체 화면.
// 실제 그리기는 워커 안에서 해요 (js/game/render.js). 설계: design/game-engine.md

// ---------- 키 이름 ----------
// 글자판 배치(한글 입력 등)와 상관없이 같은 자리면 같은 이름이 되게 e.code 를 써요.
const CODE_NAMES = {
  ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
  Space: "space", Enter: "enter", NumpadEnter: "enter", Escape: "escape", Tab: "tab", Backspace: "backspace",
  ShiftLeft: "shift", ShiftRight: "shift", ControlLeft: "ctrl", ControlRight: "ctrl",
  AltLeft: "alt", AltRight: "alt", MetaLeft: "meta", MetaRight: "meta",
  Comma: ",", Period: ".", Slash: "/", Minus: "-", Equal: "=",
};

export function keyName(e) {
  if (CODE_NAMES[e.code]) return CODE_NAMES[e.code];
  let m = /^Key([A-Z])$/.exec(e.code || "");
  if (m) return m[1].toLowerCase();
  m = /^(?:Digit|Numpad)(\d)$/.exec(e.code || "");
  if (m) return m[1];
  const k = (e.key || "").toLowerCase();
  return k.length === 1 ? k : k || null;
}

// ---------- 소리 ----------
// 아이패드는 사용자가 누른 순간에만 소리를 켤 수 있어서, [실행]을 누를 때 unlock() 을 불러 둬요.
class Sound {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.project = new Map();   // 사운드실에서 만든 소리: 이름 → 주소(또는 ArrayBuffer) — setProjectSounds 로 채워요
    this.onMissing = null;      // 없는 소리 이름 알림 (이름마다 한 번)
    this.missing = new Set();
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = self.AudioContext || self.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
    } catch { /* 소리를 못 켜도 게임은 돼요 */ }
  }

  play(list) {
    if (!this.ctx) return;
    for (const item of list) {
      try {
        if (item[0] === "tone") this.tone(item[1], item[2], item[3], item[4]);
        else if (item[0] === "sound") this.sound(item[1], item[2]);
      } catch { /* 소리 하나가 실패해도 계속 */ }
    }
  }

  /** 음 하나: 주파수 freq 에서 to 까지 미끄러지듯 */
  tone(freq, seconds, wave = "square", volume = 0.3, to = null, delay = 0) {
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + seconds);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  noise(seconds, volume, from = 2000, to = 200) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t);
  }

  /** 들어 있는 소리, 또는 소리 파일 주소 */
  sound(name, volume = 1) {
    const v = 0.25 * volume;
    switch (name) {
      case "coin": this.tone(988, 0.08, "square", v); this.tone(1319, 0.25, "square", v, null, 0.08); return;
      case "jump": this.tone(300, 0.22, "square", v, 700); return;
      case "hit": this.noise(0.18, v * 1.6, 3000, 300); this.tone(180, 0.12, "square", v * 0.6, 90); return;
      case "boom": this.noise(0.7, v * 2.4, 1200, 60); return;
      case "laser": this.tone(1400, 0.18, "sawtooth", v * 0.7, 220); return;
      case "powerup": [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.12, "square", v, null, i * 0.07)); return;
      case "click": this.tone(1800, 0.03, "square", v * 0.6); return;
      default: {
        if (this.project.has(name)) return void this.file(name, volume, this.project.get(name));
        if (name.includes("/") || /\.(wav|mp3|ogg|m4a|webm|flac)$/i.test(name)) return void this.file(name, volume);
        if (!this.missing.has(name)) { this.missing.add(name); if (this.onMissing) this.onMissing(name); }
      }
    }
  }

  /** 사운드실 소리 목록을 바꿔요: {이름: 주소 또는 ArrayBuffer(WAV)} */
  setProject(map) {
    this.project = new Map(Object.entries(map || {}));
    this.buffers.clear();
    this.missing.clear();
  }

  async file(key, volume, source = key) {
    let buffer = this.buffers.get(key);
    if (!buffer) {
      const bytes = source instanceof ArrayBuffer ? source.slice(0) : await (await fetch(source)).arrayBuffer();
      buffer = await this.ctx.decodeAudioData(bytes);
      this.buffers.set(key, buffer);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(this.ctx.destination);
    src.start();
  }
}

// ---------- 게임 화면 ----------
export class GameView {
  /**
   * @param {HTMLElement} panel 게임 탭 칸 (#game)
   */
  constructor(panel) {
    this.panel = panel;
    this.stage = panel.querySelector(".game-stage");
    this.pad = panel.querySelector(".game-pad");
    this.fpsEl = panel.querySelector(".game-fps");
    this.canvas = null;
    this.engine = null;
    this.active = false;
    this.width = 960;
    this.height = 540;
    this.sound = new Sound();
    // 없는 소리 이름: 개발 중 알림(앱이 콘솔 칸으로 바꿔 끼울 수 있어요)
    this.sound.onMissing = (name) => console.warn(`소리 "${name}"이 없어요 — 사운드실에서 그 이름으로 만들었는지 봐요`);
    this.padKeys = new Map(); // 게임패드로 누르고 있는 키
    this.onKey = this.onKey.bind(this);
    this.onBlur = () => this.send([{ t: "blur" }]);
    this.pollPads = this.pollPads.bind(this);
    this.setupPad();
    panel.querySelector(".game-full-btn")?.addEventListener("click", () => this.toggleFull());
    panel.querySelector(".game-pad-btn")?.addEventListener("click", () => this.showPad(this.pad.hidden));
  }

  /** 새 그림판을 만들어 워커로 넘길 OffscreenCanvas 를 돌려줘요. 이 기기가 못 하면 null */
  /** 사운드실에서 만든 소리를 게임이 이름으로 부를 수 있게 (D1.5.2): {이름: 주소 또는 WAV ArrayBuffer} */
  setProjectSounds(map) {
    this.sound.setProject(map);
  }

  newCanvas() {
    const canvas = document.createElement("canvas");
    canvas.className = "game-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "게임 그림판");
    if (typeof canvas.transferControlToOffscreen !== "function") return null;
    this.canvas?.remove();
    this.canvas = canvas;
    this.stage.prepend(canvas);
    this.listen(canvas);
    return { canvas: canvas.transferControlToOffscreen(), dpr: Math.min(window.devicePixelRatio || 1, 2) };
  }

  attach(engine) {
    this.engine = engine;
  }

  start({ width, height, still }) {
    this.setSize(width, height);
    if (still) return;
    this.active = true;
    this.panel.classList.add("playing");
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKey);
    window.addEventListener("blur", this.onBlur);
    // 편집기에 있던 키보드를 게임으로 가져와요
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    this.canvas?.focus({ preventScroll: true });
    requestAnimationFrame(this.pollPads);
  }

  end() {
    this.active = false;
    this.panel.classList.remove("playing");
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKey);
    window.removeEventListener("blur", this.onBlur);
    this.padKeys.clear();
    this.showPad(false);
    if (this.fpsEl) this.fpsEl.textContent = "";
  }

  setSize(width, height) {
    this.width = width;
    this.height = height;
    this.stage.style.setProperty("--gw", String(width));
    this.stage.style.setProperty("--gh", String(height));
  }

  stats(fps) {
    if (this.fpsEl && this.active) this.fpsEl.textContent = `${Math.round(fps)} FPS`;
  }

  ui(cfg) {
    if ("controls" in cfg) this.showPad(cfg.controls, cfg.buttons);
  }

  send(events) {
    if (this.active && this.engine) this.engine.sendGame({ type: "game-input", events });
  }

  // ---------- 손가락·마우스 ----------
  listen(canvas) {
    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.round(((e.clientX - r.left) / r.width) * this.width * 10) / 10,
        y: Math.round(((e.clientY - r.top) / r.height) * this.height * 10) / 10,
      };
    };
    canvas.addEventListener("pointerdown", (e) => {
      canvas.focus({ preventScroll: true });
      if (!this.active) return;
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      this.send([{ t: "pd", id: e.pointerId, touch: e.pointerType !== "mouse", ...pos(e) }]);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (this.active) this.send([{ t: "pm", id: e.pointerId, ...pos(e) }]);
    });
    const up = (e) => {
      if (this.active) this.send([{ t: "pu", id: e.pointerId, mouse: e.pointerType === "mouse", ...pos(e) }]);
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", (e) => {
      if (this.active && e.pointerType === "mouse") this.send([{ t: "pl" }]);
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // ---------- 키보드 ----------
  onKey(e) {
    const target = e.target;
    // 편집기·글상자에 쓰는 중이면 게임이 가로채지 않아요
    if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable)) return;
    if (e.metaKey && e.type === "keydown") return; // ⌘ 단축키(실행 등)는 앱이 써요
    const name = keyName(e);
    if (!name) return;
    if (e.type === "keydown" && e.repeat) {
      e.preventDefault();
      return;
    }
    if (name === "escape" && document.body.classList.contains("game-full")) this.toggleFull(false);
    e.preventDefault();
    this.send([{ t: e.type === "keydown" ? "kd" : "ku", k: name }]);
  }

  // ---------- 화면 버튼 (◀▲▼▶ A B) ----------
  setupPad() {
    if (!this.pad) return;
    this.pad.addEventListener("contextmenu", (e) => e.preventDefault());
    for (const btn of this.pad.querySelectorAll("[data-key]")) {
      const down = (e) => {
        e.preventDefault();
        btn.setPointerCapture?.(e.pointerId);
        btn.classList.add("down");
        this.send([{ t: "kd", k: btn.dataset.key }]);
      };
      const up = () => {
        if (!btn.classList.contains("down")) return;
        btn.classList.remove("down");
        this.send([{ t: "ku", k: btn.dataset.key }]);
      };
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointercancel", up);
      btn.addEventListener("lostpointercapture", up);
    }
  }

  showPad(on, buttons) {
    if (!this.pad) return;
    this.pad.hidden = !on;
    if (buttons) {
      this.pad.querySelectorAll(".pad-action").forEach((btn, i) => {
        btn.hidden = i >= buttons.length;
        if (buttons[i]) btn.textContent = buttons[i];
      });
    }
  }

  // ---------- 게임패드 ----------
  pollPads() {
    if (!this.active) return;
    const want = new Set();
    for (const pad of navigator.getGamepads ? navigator.getGamepads() : []) {
      if (!pad) continue;
      const b = (i) => pad.buttons[i] && pad.buttons[i].pressed;
      const [ax = 0, ay = 0] = pad.axes;
      if (b(14) || ax < -0.5) want.add("left");
      if (b(15) || ax > 0.5) want.add("right");
      if (b(12) || ay < -0.5) want.add("up");
      if (b(13) || ay > 0.5) want.add("down");
      ["pad_a", "pad_b", "pad_x", "pad_y"].forEach((name, i) => { if (b(i)) want.add(name); });
      if (b(9)) want.add("enter"); // 시작 버튼
    }
    const events = [];
    for (const k of want) if (!this.padKeys.has(k)) { this.padKeys.set(k, true); events.push({ t: "kd", k }); }
    for (const k of [...this.padKeys.keys()]) if (!want.has(k)) { this.padKeys.delete(k); events.push({ t: "ku", k }); }
    if (events.length) this.send(events);
    requestAnimationFrame(this.pollPads);
  }

  // ---------- 전체 화면 ----------
  toggleFull(on = !document.body.classList.contains("game-full")) {
    document.body.classList.toggle("game-full", on);
    const btn = this.panel.querySelector(".game-full-btn");
    if (btn) btn.textContent = on ? "작게 보기" : "크게 보기";
    this.canvas?.focus({ preventScroll: true });
  }
}

// 사운드실 D1.3 손잡이 — 손잡이 값의 꼴·범위 검사·끝값에서 멈춤. 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/D-sound/D1.3.md
// 값 = { wave, duty, pitch, slide, jumpTime, jumpSemis, vibDepth, vibRate,
//        attack, sustain, decay, volume, lowpass, highpass, noise }
// 함수는 값을 바꾸지 않고 새 값을 돌려줘요.

export const WAVES = [
  { id: "square", label: "네모", hint: "네모: 옛 게임기 같은 소리" },
  { id: "sawtooth", label: "톱니", hint: "톱니: 날카로운 소리" },
  { id: "triangle", label: "세모", hint: "세모: 부드럽고 약간 또렷" },
  { id: "sine", label: "둥근", hint: "둥근: 가장 순한 소리" },
  { id: "noise", label: "잡음", hint: "잡음: 치익, 쾅에 좋아요" },
];
export const WAVE_IDS = WAVES.map((w) => w.id);

export const MIN_PITCH = 30;
export const MAX_PITCH = 4000;
export const MIN_LENGTH = 0.02;
export const MAX_LENGTH = 3;
export const ENV_KEYS = ["attack", "sustain", "decay"];

const knob = (label, min, max, step, def, extra = {}) => ({ label, min, max, step, def, ...extra });

export const KNOBS = {
  duty: knob("네모 폭", 0.1, 0.9, 0.01, 0.5),
  pitch: knob("높이", MIN_PITCH, MAX_PITCH, 0.01, 440, { log: true }),
  slide: knob("올라가는 높이", -48, 48, 0.01, 0),
  jumpTime: knob("뛰는 때", 0, 1, 0.01, 0, { more: true }),
  jumpSemis: knob("중간에 뛰기", -24, 24, 0.01, 0, { more: true }),
  vibDepth: knob("떨림 깊이", 0, 2, 0.01, 0, { more: true }),
  vibRate: knob("떨림 빠르기", 1, 30, 0.1, 8, { more: true }),
  attack: knob("커짐", 0, 1, 0.01, 0),
  sustain: knob("유지", 0, 2, 0.01, 0.1),
  decay: knob("꼬리", 0, 2, 0.01, 0.2),
  volume: knob("크기", 0, 100, 0.1, 50),
  lowpass: knob("먹먹함", 0, 100, 1, 0),
  highpass: knob("얇게", 0, 100, 1, 0),
  noise: knob("잡음 섞기", 0, 100, 1, 0),
};
export const KNOB_KEYS = Object.keys(KNOBS);
export const ALL_KEYS = ["wave", ...KNOB_KEYS];

/** 잡음 모양에서는 높이 손잡이 이름이 "거칠기"예요. */
export const knobLabel = (key, params) =>
  key === "pitch" && params?.wave === "noise" ? "거칠기" : (KNOBS[key]?.label ?? (key === "wave" ? "모양" : key));

const round = (v, step) => {
  const inv = Math.round(1 / step);
  return Math.round(v * inv) / inv;
};

/** 손잡이 하나의 값을 범위 안·눈금 위로. 숫자가 아니면 기본값. */
export function clampKnob(key, value) {
  const k = KNOBS[key];
  if (typeof value !== "number" || Number.isNaN(value)) return k.def;
  return round(Math.min(k.max, Math.max(k.min, value)), k.step);
}

export const lengthOf = (p) => round(p.attack + p.sustain + p.decay, 0.01);

/** 크기 곡선 합을 0.02~3초로. 넘치면 꼬리→유지 차례로 줄이고, 모자라면 유지를 늘려요. */
function fitLength(p) {
  let over = round(lengthOf(p) - MAX_LENGTH, 0.01);
  for (const key of ["decay", "sustain", "attack"]) {
    if (over <= 0) break;
    const cut = Math.min(over, p[key]);
    p[key] = round(p[key] - cut, 0.01);
    over = round(over - cut, 0.01);
  }
  const under = round(MIN_LENGTH - lengthOf(p), 0.01);
  if (under > 0) p.sustain = round(p.sustain + under, 0.01);
  return p;
}

/** 어떤 값 묶음이 와도 올바른 값 묶음으로. clamped = 끝값으로 맞춘 손잡이. 모르는 손잡이는 버려요. */
export function checkParams(input = {}) {
  const params = { wave: WAVE_IDS.includes(input.wave) ? input.wave : "square" };
  const clamped = [];
  if (input.wave !== undefined && input.wave !== params.wave) clamped.push("wave");
  for (const key of KNOB_KEYS) {
    const given = input[key] ?? KNOBS[key].def;
    params[key] = clampKnob(key, given);
    if (typeof given !== "number" || !(given >= KNOBS[key].min && given <= KNOBS[key].max)) clamped.push(key);
  }
  const before = ENV_KEYS.map((k) => params[k]);
  fitLength(params);
  ENV_KEYS.forEach((k, i) => { if (params[k] !== before[i] && !clamped.includes(k)) clamped.push(k); });
  return { params, clamped };
}

export const normalizeParams = (input) => checkParams(input).params;
export const newParams = (patch = {}) => normalizeParams(patch);

/** 손잡이 하나를 돌려요. 크기 곡선은 합이 3초에서 멈추고, 모두 0이면 0.02초가 돼요. */
export function setKnob(params, key, value) {
  if (key === "wave") return WAVE_IDS.includes(value) ? { ...params, wave: value } : params;
  if (!KNOBS[key]) return params;
  let v = clampKnob(key, value);
  if (ENV_KEYS.includes(key)) {
    const others = lengthOf({ ...params, [key]: 0 });
    v = Math.min(v, round(MAX_LENGTH - others, 0.01));
    v = Math.max(v, round(Math.max(0, MIN_LENGTH - others), 0.01));
  }
  return v === params[key] ? params : { ...params, [key]: v };
}

/** 숫자 칸에 쓴 글. 숫자가 아니면 앞 값 그대로. */
export function parseKnobInput(params, key, text) {
  const s = String(text).trim();
  const v = Number(s);
  return s === "" || !Number.isFinite(v) ? params : setKnob(params, key, v);
}

/** 두 번 누르기 — 틀(또는 처음 만든 때)의 값으로. */
export const resetKnob = (params, key, initial) =>
  setKnob(params, key, initial?.[key] ?? KNOBS[key]?.def);

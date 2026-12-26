// 사운드실 D1 소리 합성 — 손잡이 값 → Float32Array 샘플(48kHz 모노). Web Audio 없이 계산만 해요.
// 같은 값 + 같은 씨앗 → 같은 샘플. 여기서는 1을 넘는 값을 자르지 않아요(깨짐 표시·크기 맞추기용).
import { rng, mixSeed } from "./rng.js";
import { MIN_PITCH, MAX_PITCH, lengthOf, normalizeParams } from "./params.js";

export const SAMPLE_RATE = 48000;
export const CEILING_DB = -1; // 소리 최고값 한계(dBTP)
export const AUDIBLE_PEAK = 0.02;

export const dbToLinear = (db) => 10 ** (db / 20);
export const toDb = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);

/** t초 때의 높이(Hz). 미끄러짐·뛰기·떨림을 더하고 30~4000Hz 끝에서 멈춰요. */
export function pitchAt(p, t) {
  let semis = p.slide * t;
  if (p.jumpSemis !== 0 && t >= p.jumpTime) semis += p.jumpSemis;
  if (p.vibDepth > 0) semis += p.vibDepth * Math.sin(2 * Math.PI * p.vibRate * t);
  const f = p.pitch * 2 ** (semis / 12);
  return Math.min(MAX_PITCH, Math.max(MIN_PITCH, f));
}

/** 크기 곡선: 커짐(직선) → 유지 → 꼬리(부드럽게 사라짐). */
export function envelopeAt(p, t) {
  if (t < p.attack) return t / p.attack;
  const after = t - p.attack - p.sustain;
  if (after < 0) return 1;
  if (after >= p.decay) return 0;
  return (1 - after / p.decay) ** 2;
}

// 2차 거르개(RBJ) 두 번 = 4차.
function biquad(data, type, cutoff, rate) {
  const w = (2 * Math.PI * cutoff) / rate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const edge = type === "low" ? (1 - cos) / 2 : (1 + cos) / 2;
  const b0 = edge / a0;
  const b1 = ((type === "low" ? 2 : -2) * edge) / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[i] = y;
  }
}

/** 먹먹함 0~100 → 깎는 자리 20000~300Hz, 얇게 0~100 → 20~2000Hz (고른 눈금). */
export const lowpassHz = (v) => 20000 * (300 / 20000) ** (v / 100);
export const highpassHz = (v) => 20 * (2000 / 20) ** (v / 100);

function oscillate(wave, phase, duty) {
  if (wave === "square") return phase < duty ? 1 : -1;
  if (wave === "sawtooth") return 2 * phase - 1;
  if (wave === "triangle") return 1 - 4 * Math.abs(phase - 0.5);
  return Math.sin(2 * Math.PI * phase);
}

const FADE_IN = 48; // 1ms — 튀는 소리 막기
const FADE_OUT = 96; // 2ms

/** 손잡이 값 → 샘플. */
export function render(input, seed = 1, rate = SAMPLE_RATE) {
  const p = normalizeParams(input);
  const n = Math.round(lengthOf(p) * rate);
  const out = new Float32Array(n);
  const rough = rng(mixSeed(seed, "결"));
  const white = rng(mixSeed(seed, "섞기"));
  const mix = p.noise / 100;
  let phase = 0;
  let held = rough() * 2 - 1;
  let hold = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const f = pitchAt(p, t);
    let v;
    if (p.wave === "noise") {
      // 거칠기: 높이의 16배 빠르기로 새 값을 뽑아 붙잡아요.
      hold += (f * 16) / rate;
      if (hold >= 1) {
        hold %= 1;
        held = rough() * 2 - 1;
      }
      v = held;
    } else {
      v = oscillate(p.wave, phase, p.duty);
      phase = (phase + f / rate) % 1;
    }
    out[i] = v * (1 - mix) + (white() * 2 - 1) * mix;
  }
  if (p.lowpass > 0) {
    biquad(out, "low", lowpassHz(p.lowpass), rate);
    biquad(out, "low", lowpassHz(p.lowpass), rate);
  }
  if (p.highpass > 0) {
    biquad(out, "high", highpassHz(p.highpass), rate);
    biquad(out, "high", highpassHz(p.highpass), rate);
  }
  const gain = p.volume / 100;
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, i / FADE_IN, (n - 1 - i) / FADE_OUT);
    out[i] *= envelopeAt(p, i / rate) * gain * fade;
  }
  return out;
}

// ── 크기 재기 ───────────────────────────────────────────

export function peak(samples) {
  let m = 0;
  for (let i = 0; i < samples.length; i++) m = Math.max(m, Math.abs(samples[i]));
  return m;
}

export function rms(samples) {
  let s = 0;
  for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  return samples.length ? Math.sqrt(s / samples.length) : 0;
}

// 4배로 잘게 본 최고값(dBTP용). 창을 씌운 sinc 16점.
const TAPS = 16;
const PHASES = [0.25, 0.5, 0.75].map((frac) => {
  const c = Array.from({ length: TAPS }, (_, k) => {
    const x = k - (TAPS / 2 - 1) - frac;
    const hann = 0.5 + 0.5 * Math.cos((Math.PI * x) / (TAPS / 2));
    return (Math.sin(Math.PI * x) / (Math.PI * x)) * hann;
  });
  const sum = c.reduce((a, b) => a + b, 0);
  return c.map((v) => v / sum);
});

// 사이 값은 (둘레 최고값 × 계수 절댓값 합)을 못 넘어요 — 넘을 수 없는 자리는 건너뛰어요.
const SPREAD = Math.max(...PHASES.map((c) => c.reduce((a, v) => a + Math.abs(v), 0)));

export function truePeak(samples) {
  let m = peak(samples);
  const floor = m;
  const near = TAPS / 2;
  let last = -Infinity; // 둘레에서 마지막으로 큰 값이 있던 자리
  let scanned = 0;
  for (let i = -1; i < samples.length; i++) {
    for (; scanned <= Math.min(samples.length - 1, i + near); scanned++) {
      if (Math.abs(samples[scanned]) * SPREAD > floor) last = scanned;
    }
    if (last < i - near) continue;
    for (const c of PHASES) {
      let v = 0;
      for (let k = 0; k < TAPS; k++) v += c[k] * (samples[i + k - (TAPS / 2 - 1)] ?? 0);
      m = Math.max(m, Math.abs(v));
    }
  }
  return m;
}

export const measure = (samples, rate = SAMPLE_RATE) => ({
  seconds: samples.length / rate,
  peak: peak(samples),
  rms: rms(samples),
  peakDb: toDb(peak(samples)),
  rmsDb: toDb(rms(samples)),
  truePeakDb: toDb(truePeak(samples)),
});

export const isClipping = (samples) => peak(samples) > 1;

export const isAudible = (samples, rate = SAMPLE_RATE) =>
  samples.length >= Math.round(0.02 * rate) && peak(samples) >= AUDIBLE_PEAK;

export const silentWarning = (samples) => (isAudible(samples) ? null : "들리는 소리가 없어요");

/** 최고값이 -1 dBTP를 넘으면 전체를 줄여요(새 배열). lowered = 줄였는지. */
export function limit(samples, ceilingDb = CEILING_DB) {
  const ceiling = dbToLinear(ceilingDb);
  if (peak(samples) * SPREAD <= ceiling) return { samples, lowered: false };
  const tp = truePeak(samples);
  if (tp <= ceiling) return { samples, lowered: false };
  const g = (ceiling / tp) * 0.999;
  return { samples: samples.map((v) => v * g), lowered: true };
}

/** [크기 맞추기]: 크기 손잡이를 낮춰 -1 dBTP 아래로. */
export function fitVolume(params, seed = 1) {
  const tp = truePeak(render(params, seed));
  const ceiling = dbToLinear(CEILING_DB);
  if (tp <= ceiling) return params;
  return { ...params, volume: Math.floor(params.volume * (ceiling / tp) * 10 - 0.01) / 10 };
}

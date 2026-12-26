// 사운드실 D1.4 층 섞기 — 4층까지 겹치고 게임용 소리 하나로 굽기. 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/D-sound/D1.4.md
// 층 = { id, name, params, seed, gain(0~100), delay(ms), pitch(반음), on, solo } — 값 사본이라 원본을 지워도 남아요.
import { normalizeParams, MIN_PITCH, MAX_PITCH } from "./params.js";
import { render, limit, SAMPLE_RATE } from "./synth.js";
import { encodeWAV } from "./wav.js";

export const MAX_LAYERS = 4;
export const MAX_DELAY_MS = 1000;
export const FULL_NOTICE = "4층까지 겹칠 수 있어요";
export const NONE_NOTICE = "들리는 층이 없어요";
export const LOWERED_NOTICE = "합친 소리가 커서 조금 낮췄어요";

let seq = 0;
export const newLayer = (sound, name = sound.name ?? "층") => ({
  id: `y${Date.now().toString(36)}${(seq++).toString(36)}`,
  name,
  params: { ...sound.params },
  seed: sound.seed,
  gain: 100,
  delay: 0,
  pitch: 0,
  on: true,
  solo: false,
});

const clamp = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

/** 층 값을 범위 안으로. 늦춤은 10ms 단위. */
export function layerValues({ gain = 100, delay = 0, pitch = 0 }) {
  return {
    gain: Math.round(clamp(gain, 0, 100, 100)),
    delay: Math.round(clamp(delay, 0, MAX_DELAY_MS, 0) / 10) * 10,
    pitch: Math.round(clamp(pitch, -24, 24, 0)),
  };
}

export const canAdd = (layers) => layers.length < MAX_LAYERS;
export const canRemove = (layers) => layers.length > 1;
export const addLayer = (layers, sound, name) => (canAdd(layers) ? [...layers, newLayer(sound, name)] : layers);
export const removeLayer = (layers, id) => (canRemove(layers) ? layers.filter((l) => l.id !== id) : layers);

export function setLayer(layers, id, patch) {
  return layers.map((l) => {
    if (l.id !== id) return l;
    const next = { ...l, ...patch };
    return { ...next, ...layerValues(next), params: normalizeParams(next.params) };
  });
}

const shifted = (params, semis) =>
  semis === 0 ? params : { ...params, pitch: Math.min(MAX_PITCH, Math.max(MIN_PITCH, params.pitch * 2 ** (semis / 12))) };

/** 층을 합쳐요. solo = true(듣기)면 [S] 켠 층만. 늘 -1 dBTP 아래. */
export function mixLayers(layers, { solo = false } = {}) {
  const soloed = solo ? layers.filter((l) => l.solo) : [];
  const used = soloed.length ? soloed : layers.filter((l) => l.on);
  const parts = used.map((l) => ({
    at: Math.round((l.delay / 1000) * SAMPLE_RATE),
    gain: l.gain / 100,
    data: render(shifted(l.params, l.pitch), l.seed),
  }));
  const out = new Float32Array(parts.reduce((n, p) => Math.max(n, p.at + p.data.length), 0));
  for (const p of parts) for (let i = 0; i < p.data.length; i++) out[p.at + i] += p.data[i] * p.gain;
  return limit(out);
}

/** 저장 단추를 눌렀을 때: 게임용 WAV. 모두 끄면 저장 못 함. */
export function bake(layers) {
  if (!layers.some((l) => l.on)) return { ok: false, notice: NONE_NOTICE };
  const { samples, lowered } = mixLayers(layers);
  return { ok: true, samples, wav: encodeWAV(samples), seconds: samples.length / SAMPLE_RATE, notice: lowered ? LOWERED_NOTICE : null };
}

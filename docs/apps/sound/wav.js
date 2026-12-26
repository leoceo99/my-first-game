// 사운드실 D1 내보내기 — 샘플(-1~1) → WAV 파일 바이트(16비트 PCM, 모노). 의존성 없음.
import { SAMPLE_RATE } from "./synth.js";

export const toInt16 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);

export function encodeWAV(samples, rate = SAMPLE_RATE) {
  const size = samples.length * 2;
  const out = new Uint8Array(44 + size);
  const view = new DataView(out.buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  text(0, "RIFF");
  view.setUint32(4, 36 + size, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // 한 줄기
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, size, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, toInt16(samples[i]), true);
  return out;
}

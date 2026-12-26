// 사운드실 D1.3.5 되돌리기·견주기 — 지금 소리 { params, seed } 를 고치는 상태. 화면 없이 도는 바탕 로직.
// 되돌리기는 아트실 것과 같은 방식(100번, 한 번 끌기 = 한 걸음)이라 그대로 가져다 써요.
import { newHistory, record, beginDrag, endDrag, undo, redo, MAX_UNDO } from "../art/history.js";
import { setKnob, resetKnob } from "./params.js";
import { fitVolume } from "./synth.js";

export { MAX_UNDO };

/** sound = { params, seed }. before = "바꾸기 전"(연 때 또는 마지막으로 이름 붙여 저장한 값). */
export const openEditor = (sound, initial = sound.params) => {
  const now = { params: sound.params, seed: sound.seed };
  return { h: newHistory(now), before: now, initial };
};

export const current = (ed) => ed.h.present;

const change = (ed, next) =>
  next.params === ed.h.present.params && next.seed === ed.h.present.seed ? ed : { ...ed, h: record(ed.h, next) };

export const turn = (ed, key, value) => change(ed, { ...current(ed), params: setKnob(current(ed).params, key, value) });
export const reset = (ed, key) => change(ed, { ...current(ed), params: resetKnob(current(ed).params, key, ed.initial) });
/** 흔들기 칸 가져오기. */
export const take = (ed, item) => change(ed, { params: item.params, seed: item.seed });
export const fit = (ed) => change(ed, { ...current(ed), params: fitVolume(current(ed).params, current(ed).seed) });

export const startDrag = (ed) => ({ ...ed, h: beginDrag(ed.h) });
export const stopDrag = (ed) => ({ ...ed, h: endDrag(ed.h) });
export const undoEdit = (ed) => ({ ...ed, h: undo(ed.h) });
export const redoEdit = (ed) => ({ ...ed, h: redo(ed.h) });
export const canUndo = (ed) => ed.h.past.length > 0;
export const canRedo = (ed) => ed.h.future.length > 0;

/** "바꾸기 전"을 누르고 있는 동안 들을 소리. 지금 값은 안 바뀌어요. */
export const compareSound = (ed, holding) => (holding ? ed.before : current(ed));
export const markNamed = (ed) => ({ ...ed, before: current(ed) });

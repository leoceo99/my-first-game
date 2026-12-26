// 아트실 시험 도우미.
import * as P from "../../../docs/apps/art/pixel.js";

/** 글 그림으로 만들기: "." 빈 칸, 숫자·a~f = 색 번호. */
export function picOf(rows, opts) {
  const pic = P.newPicture(rows[0].length, rows.length, opts);
  rows.join("").split("").forEach((c, i) => { pic.layers[0].cells[i] = c === "." ? 0 : parseInt(c, 16); });
  return pic;
}
export const rowsOf = (pic, layer = 0) => Array.from({ length: pic.h }, (_, y) =>
  Array.from({ length: pic.w }, (_, x) => P.getCell(pic, x, y, layer).toString(16).replace("0", ".")).join(""));
export const count = (cells, v) => cells.reduce((n, c) => n + (c === v ? 1 : 0), 0);
export const solid = (w, h, rgba = [255, 0, 0, 255]) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  return { width: w, height: h, data };
};
export const pixel = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

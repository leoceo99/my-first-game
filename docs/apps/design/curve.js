// 기획실 A2.3.3 곡선 칸 — 손잡이 곡선의 값 읽기와 손잡이 다루기. 화면 없이 돌아요.
// 곡선 = { min, max, ymin, ymax, shape: "직선"|"부드럽게"|"계단", points: [{x, y}] }

export const CURVE_MAX_POINTS = 16;
export const CURVE_MAX_X = 10000;
export const CURVE_SHAPES = ["직선", "부드럽게", "계단"];

export function newCurve({ min = 0, max = 100, ymin = 0, ymax = 100, shape = "직선", points } = {}) {
  const hi = Math.min(max, min + CURVE_MAX_X);
  return { min, max: hi, ymin, ymax, shape, points: points ?? [{ x: min, y: ymin }, { x: hi, y: ymax }] };
}

export function isCurve(v) {
  return !!v && Array.isArray(v.points) && v.points.length >= 2 && v.points.length <= CURVE_MAX_POINTS
    && CURVE_SHAPES.includes(v.shape)
    && v.points.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
}

/** x 자리의 값. 범위 밖이면 끝 값. */
export function curveValue(curve, x) {
  const p = curve.points;
  if (x <= p[0].x) return p[0].y;
  if (x >= p[p.length - 1].x) return p[p.length - 1].y;
  let i = 0;
  while (x >= p[i + 1].x) i++;
  const a = p[i], b = p[i + 1];
  if (curve.shape === "계단") return a.y;
  const h = b.x - a.x, t = (x - a.x) / h;
  if (curve.shape === "직선") return a.y + (b.y - a.y) * t;
  // 부드럽게: 넘치지 않는 3차 곡선(손잡이 사이에서 값이 튀지 않아요)
  const slope = (j) => (p[j + 1].y - p[j].y) / (p[j + 1].x - p[j].x);
  const tangent = (j) => {
    if (j === 0) return slope(0);
    if (j === p.length - 1) return slope(j - 1);
    const s0 = slope(j - 1), s1 = slope(j);
    return s0 * s1 <= 0 ? 0 : (2 * s0 * s1) / (s0 + s1);
  };
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a.y + (t3 - 2 * t2 + t) * h * tangent(i)
    + (-2 * t3 + 3 * t2) * b.y + (t3 - t2) * h * tangent(i + 1);
}

/** 값 표: 가로 범위를 step씩. */
export function curveTable(curve, step = 1) {
  const out = [];
  for (let x = curve.min; x <= curve.max; x += step) out.push({ x, y: curveValue(curve, x) });
  return out;
}

const sorted = (points) => [...points].sort((a, b) => a.x - b.x);
const freeX = (curve, x, others) => {
  const taken = new Set(others.map((p) => p.x));
  let v = Math.min(curve.max, Math.max(curve.min, x));
  while (taken.has(v) && v < curve.max) v += 1;
  while (taken.has(v) && v > curve.min) v -= 1;
  return v;
};

/** 손잡이 넣기. 같은 가로 자리면 1칸 옆으로 밀어요. */
export function addPoint(curve, x, y) {
  if (curve.points.length >= CURVE_MAX_POINTS) {
    return { ok: false, curve, message: `손잡이는 ${CURVE_MAX_POINTS}개까지예요` };
  }
  const point = { x: freeX(curve, x, curve.points), y };
  const points = sorted([...curve.points, point]);
  return { ok: true, curve: { ...curve, points }, index: points.indexOf(point) };
}

/** 손잡이 옮기기. 양 끝 손잡이는 위아래로만 움직여요. */
export function movePoint(curve, index, x, y) {
  const end = index === 0 || index === curve.points.length - 1;
  const others = curve.points.filter((_, i) => i !== index);
  const point = { x: end ? curve.points[index].x : freeX(curve, x, others), y };
  const points = sorted([...others, point]);
  return { curve: { ...curve, points }, index: points.indexOf(point) };
}

export function removePoint(curve, index) {
  if (index <= 0 || index >= curve.points.length - 1) return { ok: false, curve };
  return { ok: true, curve: { ...curve, points: curve.points.filter((_, i) => i !== index) } };
}

/** 키보드만으로 다루기. state = { curve, index } */
export function curveKey(state, key, { shift = false } = {}) {
  const { curve, index } = state;
  const n = curve.points.length, p = curve.points[index], d = shift ? 10 : 1;
  const move = (dx, dy) => movePoint(curve, index, p.x + dx, p.y + dy);
  switch (key) {
    case "Tab": return { curve, index: (index + (shift ? n - 1 : 1)) % n };
    case "ArrowLeft": return move(-d, 0);
    case "ArrowRight": return move(d, 0);
    case "ArrowUp": return move(0, d);
    case "ArrowDown": return move(0, -d);
    case "Insert": {
      // 고른 손잡이와 다음 손잡이의 가운데에 넣어요.
      const i = Math.min(index, n - 2);
      const x = Math.round((curve.points[i].x + curve.points[i + 1].x) / 2);
      const r = addPoint(curve, x, curveValue(curve, x));
      return r.ok ? { curve: r.curve, index: r.index } : state;
    }
    case "Delete": {
      const r = removePoint(curve, index);
      return r.ok ? { curve: r.curve, index: index - 1 } : state;
    }
    default: return state;
  }
}

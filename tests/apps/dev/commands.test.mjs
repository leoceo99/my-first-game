// B4.11.1 명령 원본(docs/js/engine-core/commands.json) 시험.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const data = JSON.parse(readFileSync(path.join(ROOT, "docs/js/engine-core/commands.json"), "utf8"));

test("B4.11.1.1 명령-원본: 파일이 지금 파이썬·C++ 코드와 같아요", () => {
  const r = spawnSync("python3", [path.join(ROOT, "tools/commands/build.py"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("B4.11.1 설명: 모든 명령·멤버에 한국어 설명이 있어요", () => {
  const missing = [];
  for (const c of data.commands) {
    if (c.kind !== "value" && !c.ko) missing.push(c.name);
    for (const m of c.members || []) if (!m.ko) missing.push(`${c.name}.${m.name}`);
  }
  assert.deepEqual(missing, []);
});

test("B4.11.1 C++ 명령은 모두 파이썬에도 있어요(언어별 짝 c_only 빼고)", () => {
  const known = new Set(["camera_end", "height", "image_frame", "image_height", "image_width", "light", "paper_begin", "paper_end",
    "random", "random_int", "rgb", "rgba", "time", "touch", "touch_count", "width"]);
  assert.deepEqual(data.c_only.filter((n) => !known.has(n)), [], "새 C 전용 명령은 파이썬 짝을 만들거나 이 목록에 이유와 함께 더해요");
});

test("B4.11.1.2 빠진 것(진행 중): C++에 없는 파이썬 명령 수가 늘지 않아요", () => {
  // 바탕을 옮기며(B4.1) 물체·장면·시간 명령이 C++에도 생기면 이 수가 0으로 줄어요(그때 '빠진 것 0' 시험으로 바꿔요).
  // 27 → 35 (2026-12-26): A3 블록 부탁으로 파이썬 먼저 넣은 것 — choice·table·data·state·save·load·slots·delete_save.
  const pyOnly = data.commands.filter((c) => !c.cpp).map((c) => c.name);
  assert.ok(pyOnly.length <= 35, `C++에 없는 명령 ${pyOnly.length}개: ${pyOnly.join(", ")}`);
});

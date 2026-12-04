// C++ 코드를 이 앱의 C++ 실행기로 돌려요 (파이썬 테스트에서 써요).
// 표준 입력: {"code": "...", "inputs": ["줄1", "줄2", null]}  → 표준 출력: {"status", "out", "error"}
import { runC } from "../../docs/js/c/index.js";

let text = "";
process.stdin.on("data", (d) => { text += d; });
process.stdin.on("end", () => {
  const { code, inputs } = JSON.parse(text);
  const answers = [];
  let out = "";
  let result;
  for (let round = 0; round < 500; round++) {
    result = runC(code, { dialect: "cpp", answers: [...answers], startTime: 1700000000, onOutput: (t) => { out += t; }, onInput: (p) => { out += p; } });
    if (result.status !== "waiting") break;
    if (answers.length >= inputs.length) { answers.push(null); continue; }
    answers.push(inputs[answers.length]);
  }
  process.stdout.write(JSON.stringify({ status: result.status, out, error: result.error || null }));
});

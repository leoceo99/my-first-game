// C++ 게임을 이 앱의 C++ 실행기로 몇 프레임 돌려서 프레임마다 나온 명령을 돌려줘요 (파이썬 테스트에서 써요).
// 표준 입력: {"code": "...", "frames": [{dt, data}, …]} → 표준 출력: {"status", "first", "frames": [...], "error", "out"}
import { runC } from "../../docs/js/c/index.js";

let text = "";
process.stdin.on("data", (d) => { text += d; });
process.stdin.on("end", () => {
  const { code, frames } = JSON.parse(text);
  let out = "";
  const result = runC(code, { dialect: "cpp", startTime: 1700000000, onOutput: (t) => { out += t; } });
  if (result.status !== "game") {
    process.stdout.write(JSON.stringify({ status: result.status, error: result.error || null, out, picture: result.picture || null }));
    return;
  }
  const outs = [];
  for (const { dt, data } of frames) {
    const f = result.session.step(dt, data);
    outs.push(f);
    if (f.quit || f.error) break;
  }
  const end = result.session.end("stopped");
  process.stdout.write(JSON.stringify({ status: "game", first: result.first, frames: outs, end: { status: end.status, error: end.error || null }, out }));
});

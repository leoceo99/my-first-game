// A3 블록 시험이 같이 쓰는 것. commands.json 은 fs 로 읽어서 넘겨요.
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as P from "../../../docs/apps/design/blocks-palette.js";
import * as M from "../../../docs/apps/design/blocks-model.js";
import * as V from "../../../docs/apps/design/blocks-values.js";
import * as R from "../../../docs/apps/design/blocks-run.js";
import * as C from "../../../docs/apps/design/blocks-codegen.js";

export const root = fileURLToPath(new URL("../../../", import.meta.url));
export const commands = JSON.parse(fs.readFileSync(`${root}docs/js/engine-core/commands.json`, "utf8"));
export const palette = (project, code = []) => P.buildPalette(commands, { project, code });

export const B = (name, args = {}, extra = {}) => M.newBlock(name, args, extra);
export const L = (event, actions = [], extra = {}) => M.newLine({ event, actions, ...extra });
export const on = (name, args) => B(name, args);

/** 값을 만들고 [프로젝트, {이름: 블록 칸 값}] */
export function withValues(defs, extra = {}) {
  let project = M.newProject(extra);
  const v = {};
  for (const d of defs) {
    const r = V.addValue(project, d);
    if (!r.ok) throw new Error(r.message);
    project = r.project;
    v[d.name] = { value: r.value.id, of: d.scope === "object" ? "나" : null };
  }
  return [project, v];
}

export const player = (items) => M.newBoard("주인공", { kind: "object", name: "player" }, items);
export const sceneBoard = (items, scene = "처음") => M.newBoard("장면 규칙", { kind: "scene", name: scene }, items);

export const E = (project, text, container) => {
  const r = V.parseSlot(project, container, { kind: "any" }, text);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

/** 프로젝트를 가짜 game 위에서 시작해요. */
export function boot(project, objects = [{ tag: "player" }], options = {}) {
  const game = R.createFakeGame(objects);
  const pal = options.palette ?? palette(project, options.codeBlocks);
  const rt = R.createRuntime({ project, palette: pal, game, ...options });
  rt.start();
  return { game, rt, pal, objects: [...game.objects] };
}

export const generate = (project, options, code) => C.generatePython(project, palette(project, code), commands, options);

const RUNNER = `
import json, sys, textwrap
job = json.load(sys.stdin)
sys.path.insert(0, job["root"] + "docs/py")
import runner

class Bridge:
    def __init__(self): self.out = []
    def post_output(self, stream, text): self.out.append(text)
    def post_input_request(self, prompt): raise AssertionError("input")

runner.install_game(open(job["root"] + "docs/py/game.py", encoding="utf-8").read(),
                    open(job["root"] + "docs/py/game_world.py", encoding="utf-8").read())
bridge = Bridge()
result = json.loads(runner.run(job["code"], "[]", 1, "replay", bridge, "{}"))
assert result["status"] in ("ok", "game"), (result, "".join(bridge.out))
sounds = list(result.get("first", {}).get("sounds", []))
for frame in job["frames"]:
    out = json.loads(runner.game_step(1 / 60, json.dumps(frame)))
    assert "error" not in out, (runner._session.get("error"), "".join(bridge.out))
    sounds += out.get("sounds", [])
ns = runner._session["namespace"]
print("@@" + json.dumps({"report": {k: eval(v, ns) for k, v in job["report"].items()},
                          "sounds": sounds, "out": "".join(bridge.out)}, ensure_ascii=False))
`;

/**
 * 만든 파이썬을 진짜 파이썬 엔진(docs/py)에서 화면 없이 돌려요.
 * actors = [{ tag, x, y }], frames = 프레임 수 또는 입력 목록, report = { 이름: 파이썬 식 }
 */
export function runPython(project, { actors = [{ tag: "player" }], frames = 5, report = {}, preamble = "", code: blocks } = {}) {
  const { code } = generate(project, { run: false }, blocks);
  const scene = `장면_${C.ident(project.scenes[0])}`;
  const make = actors.map((a) => `        game.Actor(${a.x ?? 0}, ${a.y ?? 0}, tag="${a.tag}")`).join("\n") || "        pass";
  const full = `${preamble}\n${code}\nclass _시험(${scene}):\n    def start(self):\n${make}\n        super().start()\n\ngame.run(_시험)\n`;
  const list = typeof frames === "number" ? Array.from({ length: frames }, () => ({})) : frames;
  const r = spawnSync("python3", ["-c", RUNNER], {
    input: JSON.stringify({ root, code: full, frames: list, report }), encoding: "utf8",
  });
  if (r.status !== 0) throw new Error(`${r.stderr}\n--- 코드 ---\n${full}`);
  return JSON.parse(r.stdout.slice(r.stdout.lastIndexOf("@@") + 2));
}

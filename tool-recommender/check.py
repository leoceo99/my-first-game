import itertools, io, contextlib, builtins
src = open("tool.py", encoding="utf-8").read()
setup = src.split("# %% 4. 실행")[0]
ns = {}
with contextlib.redirect_stdout(io.StringIO()):
    exec(setup, ns)
T, Q, R, S, I = ns["TOOLS"], ns["QUESTIONS"], ns["RULES"], ns["STEPS"], ns["INSTEAD"]
err = 0
for p, cond, tool, need, why in R:
    if tool not in T: print("없는 공구:", tool); err += 1
for p, cond, *_ in R + S:
    if p not in Q: print("없는 목적:", p); err += 1; continue
    opts = {k: o for k, _, o, _ in Q[p]}
    for k, vals in cond.items():
        if k not in opts: print("없는 질문:", p, k); err += 1
        else:
            for v in vals:
                if v not in opts[k]: print("없는 답:", p, k, v); err += 1
for t, info in T.items():
    if info[2] and t not in I: print("대안 없는 전동:", t); err += 1
used = {r[2] for r in R}
print("안 쓰는 공구:", [t for t in T if t not in used])
# 모든 조합 실행 (여러 개 고르기는 1개씩, 전부)
combos = 0; empty = []
for p, qs in Q.items():
    choices = []
    for k, _, opts, many in qs:
        c = [[o] for o in opts] + ([opts] if many else [])
        choices.append([(k, x) for x in c])
    for combo in itertools.product(*choices):
        answers = dict(combo)
        for power in (True, False):
            with contextlib.redirect_stdout(io.StringIO()):
                picked = ns["collect"](p, answers)
                ns["show_tools"](picked, power)
                ns["show_steps"](p, answers)
            combos += 1
            if not any(v[0] for v in picked.values()): empty.append((p, answers))
print("조합", combos, "오류", err, "꼭 필요 없는 조합", empty[:5])

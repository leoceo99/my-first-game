# 1단계 형태: 회색 점토 상태. 말뚝·가로대·자루 머리·헌옷 몸통·밀짚모자·짚 다발·땅·보리 줄기(인스턴스).
import math, random
import common as C

def apply(ctx):
    sc = ctx["sc"]
    rng = random.Random(7)
    C.ground(60)  .name = "땅";  C.tag(C.bpy.data.objects["땅"], "soil")
    # 말뚝(아래가 약간 가늘고 위가 굵음)과 가로대
    C.tag(C.cyl("말뚝", 0.055, 2.3, (0, 0, 1.15), r2=0.07, verts=10), "wood")
    C.tag(C.cyl("가로대", 0.04, 1.65, (0, 0, 1.68), rot=(0, math.pi / 2, 0), verts=8), "wood")
    # 몸통: 헌옷(어깨는 좁고 아래로 퍼지며 끝이 너덜)
    C.tag(C.loft("헌옷", [(1.10, 0.27, 0.15), (1.25, 0.23, 0.13), (1.50, 0.21, 0.125), (1.70, 0.24, 0.13), (1.76, 0.10, 0.08)],
                 seg=16, jitter=0.05, seed=3, cap_top=False), "cloth")
    # 소매: 가로대를 감싼 천통
    for s in (-1, 1):
        C.tag(C.loft(f"소매{s}", [(0.0, 0.07, 0.07), (0.35, 0.065, 0.065), (0.68, 0.06, 0.06)], seg=10, loc=(0.1 * s, 0, 1.68), rot=(0, s * math.pi / 2, 0), jitter=0.06, seed=5 + s), "cloth")
    # 머리: 자루(목이 졸린 모양)
    C.tag(C.loft("머리", [(1.78, 0.045, 0.045), (1.84, 0.11, 0.11), (1.97, 0.165, 0.16), (2.07, 0.14, 0.14), (2.14, 0.06, 0.06)], seg=14, jitter=0.035, seed=9), "sack")
    # 목·허리 새끼줄
    C.tag(C.tube("목줄", [(math.cos(a) * 0.05, math.sin(a) * 0.05, 1.79) for a in [i * math.tau / 12 for i in range(13)]], 0.012, 0.012, verts=5), "rope")
    # 밀짚모자: 챙이 넓고 머리 위가 둥근 모양
    C.tag(C.loft("모자", [(2.06, 0.43, 0.43), (2.085, 0.35, 0.35), (2.10, 0.17, 0.17), (2.17, 0.15, 0.15), (2.25, 0.11, 0.11)], seg=20, jitter=0.03, seed=11), "straw")
    # 짚 다발: 소매 끝, 옷자락, 목
    straw = C.tube("짚_원형", [(0, 0, 0), (0.01, 0, 0.1), (0.03, 0.005, 0.21)], 0.004, 0.002, verts=4)
    C.tag(straw, "straw")
    for s in (-1, 1):
        for i in range(26):
            x = 0.82 * s + rng.uniform(-0.03, 0.03)
            C.instance(straw, "소매짚", (x, rng.uniform(-0.03, 0.03), 1.64 + rng.uniform(-0.05, 0.0)),
                       (math.pi + rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0, 6.3)), (1, 1, rng.uniform(1.2, 2.4)))
    for i in range(40):
        a = rng.uniform(0, math.tau)
        C.instance(straw, "옷자락짚", (math.cos(a) * 0.25, math.sin(a) * 0.14, 1.12), (math.pi + rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0, 6.3)), (1, 1, rng.uniform(1.5, 3.0)))
    # 보리(밭 안): 줄기 하나를 만들어 인스턴스 600개
    stalk = C.tube("보리_원형", [(0, 0, 0), (0.01, 0, 0.45), (0.025, 0.01, 0.85), (0.05, 0.015, 1.0)], 0.006, 0.0035, verts=4)
    ear = C.tube("보리이삭_원형", [(0.05, 0.015, 0.98), (0.06, 0.017, 1.07)], 0.014, 0.004, verts=5)
    C.tag(stalk, "barley"); C.tag(ear, "barley_ear")
    stalk.hide_render = ear.hide_render = True
    for i in range(650):
        x, y = rng.uniform(-3.2, 3.2), rng.uniform(-2.2, 6.0)
        if abs(x) < 0.55 and abs(y) < 0.55: continue
        sx = rng.uniform(0.85, 1.15); rz = rng.uniform(0, 6.3); tl = (rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), rz)
        C.instance(stalk, "보리", (x, y, 0), tl, (1, 1, sx * ctx.get("barley_h", 1.0)))
        C.instance(ear, "보리이삭", (x, y, 0), tl, (1, 1, sx * ctx.get("barley_h", 1.0)))
    # 점토 재질 + 점토 조명 + 카메라
    clay = C.flat_mat("점토", (0.42, 0.42, 0.42), 0.9)
    for o in C.bpy.data.objects:
        if o.type == 'MESH':
            o.data.materials.clear(); o.data.materials.append(clay)
    C.set_sky(sc, (0.22, 0.22, 0.22), (0.30, 0.30, 0.30), 1.0)
    s = C.add_sun(35, 50, 2.5, (1, 1, 1), 8); s.name = "점토조명"
    C.camera((0.0, -3.3, 1.10), (0, 0, 1.62), 30)      # 열 살 눈높이 1.1m에서 올려다봄
    C.setup_render(sc, (480, 640), 36)
    ctx["export"] = lambda: [o for o in C.bpy.data.objects if o.type == 'MESH' and o.name not in ("땅",) and not o.name.startswith("보리") and not o.name.startswith("구름")]

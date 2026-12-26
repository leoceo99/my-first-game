# 1단계 형태: 긴 집(폭 5m × 길이 9m, R-003의 13세기 농가 비율). 벽·초가 지붕·기둥·문·덧창·연기구멍·장작·땅·풀.
import math, random
import common as C
L, W, WALL_H, RIDGE = 9.0, 5.0, 1.9, 4.5

def apply(ctx):
    sc = ctx["sc"]; rng = random.Random(4)
    g = C.ground(80); g.name = "땅"; C.tag(g, "soil")
    # 흙벽(욋가지+흙 반죽)
    C.tag(C.box("벽", (L, W, WALL_H), (0, 0, WALL_H / 2)), "wall")
    # 목재 뼈대: 네 모서리 기둥 + 위 도리 + 아래 문턱
    for sx in (-1, 1):
        for sy in (-1, 1):
            C.tag(C.box("기둥", (0.22, 0.22, WALL_H + 0.1), (sx * (L / 2 + 0.02), sy * (W / 2 + 0.02), (WALL_H + 0.1) / 2)), "wood")
    for sy in (-1, 1):
        C.tag(C.box("도리", (L + 0.3, 0.2, 0.2), (0, sy * (W / 2 + 0.03), WALL_H + 0.05)), "wood")
        C.tag(C.box("문턱", (L + 0.3, 0.2, 0.18), (0, sy * (W / 2 + 0.03), 0.09)), "wood")
    # 초가 지붕: 두꺼운 박공 단면을 길이 방향으로 늘림(처마가 둥글게 말린 모양은 처마 다발로)
    prof = [(-W / 2 - 0.75, 1.45), (-W / 2 - 0.75, 1.85), (-0.12, RIDGE - 0.12), (0, RIDGE), (0.12, RIDGE - 0.12), (W / 2 + 0.75, 1.85), (W / 2 + 0.75, 1.45)]
    xs = (-L / 2 - 0.6, L / 2 + 0.6)
    vs = [(x, y, z) for x in xs for (y, z) in prof]
    n = len(prof); fs = []
    for i in range(n):
        j = (i + 1) % n
        fs.append((i, j, n + j, n + i))
    fs.append(tuple(range(n - 1, -1, -1))); fs.append(tuple(n + i for i in range(n)))
    C.tag(C.mesh_obj("초가지붕", vs, fs, smooth=False), "thatch")
    for sy in (-1, 1):   # 말린 처마 다발
        C.tag(C.cyl("처마", 0.17, L + 1.3, (0, sy * (W / 2 + 0.73), 1.55), rot=(0, math.pi / 2, 0), verts=8, smooth=True), "thatch")
    C.tag(C.cyl("용마루", 0.2, L + 1.4, (0, 0, RIDGE + 0.02), rot=(0, math.pi / 2, 0), verts=8, smooth=True), "thatch")
    # 문(앞면 y=-W/2), 문틀, 디딤돌, 덧창(열림), 연기구멍(뒤 박공 꼭대기 근처)
    fy = -W / 2 - 0.05
    C.tag(C.box("문", (0.95, 0.07, 1.65), (1.3, fy - 0.02, 0.85)), "wood")
    C.tag(C.box("문틀", (1.15, 0.12, 0.12), (1.3, fy - 0.03, 1.75)), "wood")
    for sx in (-1, 1): C.tag(C.box("문설주", (0.12, 0.12, 1.75), (1.3 + sx * 0.55, fy - 0.03, 0.88)), "wood")
    C.tag(C.box("디딤돌", (1.2, 0.7, 0.18), (1.3, fy - 0.45, 0.09)), "stone")
    C.tag(C.box("창구멍", (0.55, 0.08, 0.5), (-2.4, fy, 1.15)), "void")
    C.tag(C.box("덧창", (0.5, 0.05, 0.48), (-2.0, fy - 0.4, 1.15), (0, 0, 0.9)), "wood")
    C.tag(C.box("연기구멍", (0.05, 0.6, 0.45), (L / 2 + 0.62, 0, RIDGE - 0.75)), "void")
    # 장작더미(벽에 기대어)
    for i in range(14):
        row, col = i // 5, i % 5
        C.tag(C.cyl("장작", 0.09, 1.0, (-3.4 + col * 0.19, fy - 0.2 - row * 0.0, 0.1 + row * 0.17), rot=(math.pi / 2, 0, 0), verts=8, smooth=True), "wood")
    # 풀(집 둘레 포기 인스턴스)
    tuft = C.blade_tuft("풀_원형", 10, 0.45, 0.10, seed=2); C.tag(tuft, "grass"); tuft.hide_render = True
    for i in range(520):
        x, y = rng.uniform(-16, 16), rng.uniform(-16, 14)
        if abs(x) < L / 2 + 0.5 and abs(y) < W / 2 + 0.6: continue
        if abs(y + 9) < 1.0 + 0.4 * math.sin(x * 0.3): continue          # 흙길(앞쪽)
        C.instance(tuft, "풀", (x, y, 0), (0, 0, rng.uniform(0, 6.3)), (1, 1, rng.uniform(0.7, 1.4)))
    clay = C.flat_mat("점토", (0.42, 0.42, 0.42), 0.9)
    for o in C.bpy.data.objects:
        if o.type == 'MESH':
            o.data.materials.clear(); o.data.materials.append(clay)
    C.set_sky(sc, (0.22, 0.22, 0.22), (0.30, 0.30, 0.30), 1.0)
    s = C.add_sun(-40, 50, 2.5, (1, 1, 1), 8); s.name = "점토조명"
    C.camera((-7.0, -11.5, 1.10), (0.3, 0, 2.2), 26)    # 열 살 눈높이에서 올려다봄
    C.setup_render(sc, (640, 480), 40)
    ctx["export"] = lambda: [o for o in C.bpy.data.objects if o.type == 'MESH' and o.get("role") in ("wall", "wood", "thatch", "stone", "void")]

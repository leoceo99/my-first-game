# 1단계 형태: 보리 한 포기(줄기 7가닥 + 처진 이삭)를 한 번만 만들고 수천 번 복제(인스턴스). 곡식길(폭 2.4m, 굽이)이 밭을 가른다.
import math, random
import common as C

def path_x(y):           # 곡식길 중심선(굽이)
    return 2.2 * math.sin(y * 0.22) + 0.04 * y

def apply(ctx):
    sc = ctx["sc"]; rng = random.Random(12)
    H = ctx.get("barley_h", 1.0)
    g = C.ground(90); g.name = "땅"; C.tag(g, "soil")
    # 보리 한 포기: 줄기 7가닥(휘어짐) / 이삭 7개(고개 숙임)
    sv, sf, ev, ef = [], [], [], []
    for i in range(7):
        a = rng.uniform(0, math.tau); r = rng.uniform(0.0, 0.11); bx, by = math.cos(a) * r, math.sin(a) * r
        h = H * rng.uniform(0.88, 1.08); la = rng.uniform(0, math.tau); lean = rng.uniform(0.04, 0.16)
        dx, dy = math.cos(la) * lean, math.sin(la) * lean
        stem = [(bx, by, 0), (bx + dx * 0.15, by + dy * 0.15, h * 0.45), (bx + dx * 0.6, by + dy * 0.6, h * 0.85), (bx + dx, by + dy, h * 0.97)]
        v, f = C.tube_geom(stem, 0.006, 0.0035, 4, base=len(sv)); sv += v; sf += f
        top = stem[-1]
        ear = [top, (top[0] + dx * 0.2, top[1] + dy * 0.2, top[2] + 0.05 * H), (top[0] + dx * 0.9, top[1] + dy * 0.9, top[2] + 0.09 * H), (top[0] + dx * 1.4, top[1] + dy * 1.4, top[2] + 0.075 * H)]
        v, f = C.tube_geom(ear, 0.013, 0.004, 5, base=len(ev)); ev += v; ef += f
    stem = C.mesh_obj("보리줄기_원형", sv, sf, smooth=True); C.tag(stem, "barley")
    ear = C.mesh_obj("보리이삭_원형", ev, ef, smooth=True); C.tag(ear, "barley_ear")
    stem.hide_render = ear.hide_render = True
    # 곡식길(밟아 다져진 흙, 폭 2.4m)
    pv, pf = [], []
    ys = [y * 0.5 for y in range(-8, 60)]
    for i, y in enumerate(ys):
        pv += [(path_x(y) - 1.2, y, 0.004), (path_x(y) + 1.2, y, 0.004)]
        if i: pf.append((2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i))
    C.tag(C.mesh_obj("곡식길", pv, pf), "path")
    # 인스턴스 배치: 간격 0.34m + 흔들림, 길과 가장자리 제외
    inst = []
    xs = [x * 0.34 for x in range(-60, 61)]
    for x0 in xs:
        for yi in range(-6, 80):
            y0 = yi * 0.34 + 2
            x, y = x0 + rng.uniform(-0.12, 0.12), y0 + rng.uniform(-0.12, 0.12)
            if abs(x - path_x(y)) < 1.35: continue
            if y > 24 or y < -2.0: continue
            sz = rng.uniform(0.9, 1.12); rz = rng.uniform(0, 6.28)
            inst.append((x, y, rz, sz))
    for (x, y, rz, sz) in inst:
        C.instance(stem, "보리", (x, y, 0), (0, 0, rz), (1, 1, sz)); C.instance(ear, "보리이삭", (x, y, 0), (0, 0, rz), (1, 1, sz))
    ctx["instances"] = inst
    clay = C.flat_mat("점토", (0.42, 0.42, 0.42), 0.9)
    for o in C.bpy.data.objects:
        if o.type == 'MESH':
            o.data.materials.clear(); o.data.materials.append(clay)
    C.set_sky(sc, (0.22, 0.22, 0.22), (0.30, 0.30, 0.30), 1.0)
    s = C.add_sun(35, 50, 2.5, (1, 1, 1), 8); s.name = "점토조명"
    px = path_x(0.5)
    C.camera((px, -1.2, 1.10), (path_x(9.0), 9.0, 1.15 + 0.25 * (H - 1.0)), 28)   # 곡식길 위, 열 살 눈높이 1.1m, 앞을 봄
    C.setup_render(sc, (640, 480), 36)
    ctx["export"] = lambda: [stem, ear]

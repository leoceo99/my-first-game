# R-016 공통 도구 — 내려받은 모델·질감 없이 코드만으로 장면을 쌓는 데 쓰는 함수 모음.
# 실행: <venv>/bin/python run.py <소품> <단계수1~8> <출력폴더>   (bpy = Blender 5.3.1 파이썬 꾸러미)
import bpy, bmesh, math, random, os, json
import numpy as np
from mathutils import Vector

STAGES = ["s1_form", "s2_color", "s3_texture", "s4_material", "s5_light", "s6_fog", "s7_weather", "s8_post"]
STAGE_NAMES = ["1 형태", "2 기본색", "3 질감", "4 재질 반응", "5 조명", "6 안개", "7 날씨", "8 후처리"]

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.world = bpy.data.worlds.new("world")
    sc.world.use_nodes = True
    return sc

# ---------- 재질 ----------
def principled(mat):
    mat.use_nodes = True
    return mat.node_tree.nodes["Principled BSDF"]

def flat_mat(name, color, rough=0.85):
    m = bpy.data.materials.new(name)
    b = principled(m)
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    return m

def set_role_material(role, mat):
    for o in role_objs(role):
        o.data.materials.clear()
        o.data.materials.append(mat)

def role_objs(role):
    return [o for o in bpy.data.objects if o.type == 'MESH' and o.get("role") == role]

def roles():
    return sorted({o.get("role") for o in bpy.data.objects if o.type == 'MESH' and o.get("role")})

def tag(o, role):
    o["role"] = role
    return o

# ---------- 도형 ----------
def _link(o):
    bpy.context.collection.objects.link(o)
    return o

def mesh_obj(name, verts, faces, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    o.location, o.rotation_euler, o.scale = loc, rot, scale
    return _link(o)

def bm_obj(name, build, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), smooth=False):
    bm = bmesh.new()
    build(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    o.location, o.rotation_euler, o.scale = loc, rot, scale
    return _link(o)

def cyl(name, r, depth, loc, rot=(0, 0, 0), verts=12, r2=None, scale=(1, 1, 1), smooth=False):
    def b(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts, radius1=r, radius2=(r if r2 is None else r2), depth=depth)
    return bm_obj(name, b, loc, rot, scale, smooth)

def box(name, size, loc, rot=(0, 0, 0)):
    def b(bm):
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    return bm_obj(name, b, loc, rot)

def sphere(name, r, loc, scale=(1, 1, 1), seg=16, rings=10, smooth=True):
    def b(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    return bm_obj(name, b, loc, (0, 0, 0), scale, smooth)

def plane(name, sx, sy, loc=(0, 0, 0), subdiv=0):
    def b(bm):
        bmesh.ops.create_grid(bm, x_segments=max(1, subdiv), y_segments=max(1, subdiv), size=1.0)
        bmesh.ops.scale(bm, vec=(sx, sy, 1), verts=bm.verts)
    return bm_obj(name, b, loc)

def tube_geom(pts, r0, r1, verts=6, base=0):
    """점들을 따라 가는 관의 꼭짓점·면 목록(여러 가닥을 한 메시로 합칠 때 사용)."""
    vs, fs = [], []
    n = len(pts)
    for i, p in enumerate(pts):
        t = Vector(pts[min(i + 1, n - 1)]) - Vector(pts[max(i - 1, 0)])
        t.normalize()
        a = Vector((0, 0, 1)) if abs(t.z) < 0.95 else Vector((1, 0, 0))
        u = t.cross(a); u.normalize(); v = t.cross(u); v.normalize()
        r = r0 + (r1 - r0) * i / max(1, n - 1)
        for k in range(verts):
            ang = 2 * math.pi * k / verts
            vs.append(tuple(Vector(p) + (u * math.cos(ang) + v * math.sin(ang)) * r))
    for i in range(n - 1):
        for k in range(verts):
            a, b = base + i * verts + k, base + i * verts + (k + 1) % verts
            fs.append((a, b, b + verts, a + verts))
    fs.append(tuple(base + k for k in range(verts - 1, -1, -1)))
    fs.append(tuple(base + (n - 1) * verts + k for k in range(verts)))
    return vs, fs

def tube(name, pts, r0, r1, verts=6, smooth=True):
    vs, fs = tube_geom(pts, r0, r1, verts)
    return mesh_obj(name, vs, fs, smooth=smooth)

def instance(src, name, loc, rot=(0, 0, 0), scale=(1, 1, 1)):
    o = bpy.data.objects.new(name, src.data)   # 같은 메시를 공유 = 인스턴스
    o.location, o.rotation_euler, o.scale = loc, rot, scale
    if src.get("role"): o["role"] = src["role"]
    return _link(o)

def shade_smooth_all(role=None):
    for o in bpy.data.objects:
        if o.type == 'MESH' and (role is None or o.get("role") == role):
            o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))

# ---------- 절차 질감(그림 파일 없이 노드로) ----------
def _n(nt, t, **kw):
    n = nt.nodes.new(t)
    for k, v in kw.items():
        setattr(n, k, v)
    return n

def ramp(nt, fac, stops):
    r = _n(nt, "ShaderNodeValToRGB")
    while len(r.color_ramp.elements) < len(stops):
        r.color_ramp.elements.new(0.5)
    for e, (pos, col) in zip(r.color_ramp.elements, stops):
        e.position = pos; e.color = (*col, 1)
    nt.links.new(fac, r.inputs["Fac"])
    return r.outputs["Color"]

def textured(name, kind, base, rough=0.85, scale=20.0, bump=0.3, stretch=(1, 1, 1), contrast=None):
    """kind: noise(거친 결) | streak(길게 늘어난 결: 나무·짚·초가) | patch(얼룩 + 갈라짐: 흙·회벽) | weave(천)"""
    m = bpy.data.materials.new(name)
    b = principled(m); nt = m.node_tree
    b.inputs["Roughness"].default_value = rough
    tc = _n(nt, "ShaderNodeTexCoord")
    mp = _n(nt, "ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale * stretch[0], scale * stretch[1], scale * stretch[2])
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    cc = 0.45 if contrast is None else contrast
    dark = tuple(c * (1 - cc) for c in base); light = tuple(min(1.0, c * (1 + cc * 0.7)) for c in base)
    if kind == "streak":
        n1 = _n(nt, "ShaderNodeTexNoise"); n1.inputs["Detail"].default_value = 6; n1.inputs["Roughness"].default_value = 0.65
        nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])
        fac = n1.outputs["Fac"]
        n2 = _n(nt, "ShaderNodeTexNoise"); n2.inputs["Scale"].default_value = 3.0
        nt.links.new(tc.outputs["Object"], n2.inputs["Vector"])
        mix = _n(nt, "ShaderNodeMath", operation="MULTIPLY"); mix.use_clamp = True
        nt.links.new(fac, mix.inputs[0]); nt.links.new(n2.outputs["Fac"], mix.inputs[1])
        mix2 = _n(nt, "ShaderNodeMath", operation="ADD"); mix2.use_clamp = True
        nt.links.new(fac, mix2.inputs[0]); nt.links.new(mix.outputs["Value"], mix2.inputs[1]); mix2.inputs[1].default_value = 0
        nt.links.new(mix.outputs["Value"], mix2.inputs[1])
        fac2 = mix2.outputs["Value"]
    elif kind == "patch":
        n1 = _n(nt, "ShaderNodeTexNoise"); n1.inputs["Detail"].default_value = 8
        nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])
        v = _n(nt, "ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE"); v.inputs["Scale"].default_value = scale * 0.6
        nt.links.new(tc.outputs["Object"], v.inputs["Vector"])
        mix = _n(nt, "ShaderNodeMath", operation="ADD"); mix.use_clamp = True
        nt.links.new(n1.outputs["Fac"], mix.inputs[0]); nt.links.new(v.outputs["Distance"], mix.inputs[1])
        fac2 = mix.outputs["Value"]
    elif kind == "weave":
        br = _n(nt, "ShaderNodeTexBrick"); br.inputs["Scale"].default_value = scale; br.inputs["Mortar Size"].default_value = 0.02
        nt.links.new(tc.outputs["Object"], br.inputs["Vector"])
        n1 = _n(nt, "ShaderNodeTexNoise"); n1.inputs["Scale"].default_value = 15; n1.inputs["Detail"].default_value = 4
        nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])
        mix = _n(nt, "ShaderNodeMath", operation="ADD"); mix.use_clamp = True; mix.inputs[1].default_value = 0
        nt.links.new(n1.outputs["Fac"], mix.inputs[0]); nt.links.new(br.outputs["Fac"], mix.inputs[1])
        fac2 = mix.outputs["Value"]
    else:  # noise
        n1 = _n(nt, "ShaderNodeTexNoise"); n1.inputs["Detail"].default_value = 7
        nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])
        fac2 = n1.outputs["Fac"]
    col = ramp(nt, fac2, [(0.25, dark), (0.75, light)])
    nt.links.new(col, b.inputs["Base Color"])
    bp = _n(nt, "ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.05
    nt.links.new(fac2, bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m

# ---------- 하늘·빛·안개 ----------
def set_sky(sc, top, horizon, strength=1.0):
    w = sc.world; nt = w.node_tree
    for n in list(nt.nodes):
        if n.type not in ("OUTPUT_WORLD",):
            nt.nodes.remove(n)
    out = nt.nodes["World Output"]
    bg = _n(nt, "ShaderNodeBackground"); bg.inputs["Strength"].default_value = strength
    tc = _n(nt, "ShaderNodeTexCoord"); sp = _n(nt, "ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sp.inputs["Vector"])
    mr = _n(nt, "ShaderNodeMapRange"); mr.inputs["From Min"].default_value = 0.45; mr.inputs["From Max"].default_value = 0.85
    nt.links.new(sp.outputs["Z"], mr.inputs["Value"])
    col = ramp(nt, mr.outputs["Result"], [(0.0, horizon), (1.0, top)])
    nt.links.new(col, bg.inputs["Color"]); nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

def add_sun(az_deg, elev_deg, energy, color, angle_deg=1.5):
    bpy.ops.object.light_add(type='SUN')
    s = bpy.context.object
    s.rotation_euler = (math.radians(90 - elev_deg), 0, math.radians(az_deg))
    s.data.energy = energy; s.data.color = color; s.data.angle = math.radians(angle_deg)
    s.name = "해"
    return s

def sun_direction(sun):
    bpy.context.view_layer.update()
    return sun.matrix_world.to_quaternion() @ Vector((0, 0, 1))   # 해 쪽을 가리키는 방향

def set_fog(sc, density, color=(0.8, 0.82, 0.85), aniso=0.35, size=(80.0, 80.0, 14.0), center=(0, 20, 6.0)):
    """안개 = 장면을 감싸는 큰 상자 안의 산란 부피. (세계 전체에 안개를 두면 끝없이 늘어나 화면이 까맣게 됨)"""
    def b(bm):
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    o = bm_obj("안개", b, center)
    m = bpy.data.materials.new("안개재질"); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = _n(nt, "ShaderNodeOutputMaterial")
    vs = _n(nt, "ShaderNodeVolumeScatter")
    vs.inputs["Density"].default_value = density; vs.inputs["Color"].default_value = (*color, 1); vs.inputs["Anisotropy"].default_value = aniso
    nt.links.new(vs.outputs["Volume"], out.inputs["Volume"])
    o.data.materials.append(m)
    o.visible_shadow = False
    sc.cycles.volume_bounces = 2
    sc.cycles.volume_step_rate = 1.5
    sc.cycles.volume_max_steps = 256
    return o

def cloud_layer_with_hole(sun, target, hole_r, z=60.0, size=400.0, soft=False):
    """구름 한 겹(카메라엔 안 보임, 그림자만 드리움)에 구멍을 뚫어 목표 위에만 빛기둥을 만든다."""
    d = sun_direction(sun)
    t = (z - target[2]) / d.z
    c = Vector(target) + d * t
    def b(bm):
        bmesh.ops.create_grid(bm, x_segments=2, y_segments=2, size=1.0)
        bmesh.ops.scale(bm, vec=(size, size, 1), verts=bm.verts)
    o = bm_obj("구름층", b, (0, 0, z))
    # 구멍: 불리언 대신 원판을 뺀 평면을 직접 만든다
    bpy.data.objects.remove(o)
    segs = 32; outer = size
    vs = [(c.x + math.cos(2 * math.pi * i / segs) * hole_r, c.y + math.sin(2 * math.pi * i / segs) * hole_r, z) for i in range(segs)]
    vs += [(c.x + math.cos(2 * math.pi * i / segs) * outer, c.y + math.sin(2 * math.pi * i / segs) * outer, z) for i in range(segs)]
    fs = [(i, (i + 1) % segs, segs + (i + 1) % segs, segs + i) for i in range(segs)]
    o = mesh_obj("구름층", vs, fs)
    o.visible_camera = False
    return o

# ---------- 카메라·렌더 ----------
def look_at(o, target):
    d = Vector(target) - o.location
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

def camera(loc, target, lens=35):
    bpy.ops.object.camera_add(location=loc)
    c = bpy.context.object
    look_at(c, target); c.data.lens = lens
    bpy.context.scene.camera = c
    return c

def setup_render(sc, res=(480, 640), samples=40):
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'; sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try: sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception: pass
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'AgX'
    try: sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    sc.render.image_settings.file_format = 'PNG'

def render(sc, path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

# ---------- 후처리(numpy: 번짐·비네팅·필름 입자·색 보정) ----------
def post_process(path, bloom=0.35, vignette=0.35, grain=0.02, warm=(1.04, 1.0, 0.94), seed=3):
    img = bpy.data.images.load(path)
    w, h = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    rgb = a[..., :3]
    lum = rgb.mean(axis=2)
    bright = np.clip(lum - 0.65, 0, None)[..., None] * rgb
    def blur(x, r):
        k = np.exp(-0.5 * (np.arange(-r * 3, r * 3 + 1) / r) ** 2); k /= k.sum()
        x = np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 0, x)
        return np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 1, x)
    glow = np.stack([blur(bright[..., c], max(2, w // 60)) for c in range(3)], axis=2)
    out = rgb + glow * bloom * 3.0
    yy, xx = np.mgrid[0:h, 0:w]
    r2 = ((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2
    out = out * (1 - vignette * np.clip(r2 - 0.25, 0, None))[..., None]
    out = out * np.array(warm, dtype=np.float32)
    rng = np.random.default_rng(seed)
    out = out + rng.normal(0, grain, out.shape[:2])[..., None]
    out = np.clip(out, 0, 1)
    # 대비를 살짝 올림
    out = np.clip((out - 0.5) * 1.08 + 0.5, 0, 1)
    a[..., :3] = out; a[..., 3] = 1
    img.pixels = a.ravel().tolist()
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)

# ---------- 측정 ----------
def triangles(objs=None):
    dg = bpy.context.evaluated_depsgraph_get()
    total = 0
    seen = {}
    for o in (objs or [o for o in bpy.data.objects if o.type == 'MESH']):
        eo = o.evaluated_get(dg)
        me = eo.to_mesh()
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        eo.to_mesh_clear()
        total += n
    return total

def export_glb(path, objs=None):
    bpy.ops.object.select_all(action='DESELECT')
    objs = objs or [o for o in bpy.data.objects if o.type == 'MESH' and o.visible_camera]
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True)
    return os.path.getsize(path)

def loft(name, rings, seg=14, loc=(0, 0, 0), rot=(0, 0, 0), smooth=True, cap_top=True, cap_bottom=True, jitter=0.0, seed=1):
    """rings = [(z, rx, ry), ...] 위로 쌓은 단면 타원들을 이어 붙인 천·자루·초가 모양."""
    rng = random.Random(seed)
    vs, fs = [], []
    for (z, rx, ry) in rings:
        for k in range(seg):
            a = 2 * math.pi * k / seg
            j = 1 + rng.uniform(-jitter, jitter)
            vs.append((math.cos(a) * rx * j, math.sin(a) * ry * j, z))
    for i in range(len(rings) - 1):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            fs.append((a, b, b + seg, a + seg))
    if cap_bottom: fs.append(tuple(range(seg - 1, -1, -1)))
    if cap_top: fs.append(tuple((len(rings) - 1) * seg + k for k in range(seg)))
    return mesh_obj(name, vs, fs, loc, rot, smooth=smooth)

def ground(size=60.0, subdiv=1):
    return plane("땅", size, size, (0, 0, 0), subdiv)

def blade_tuft(name, n=9, h=0.35, spread=0.08, seed=1, width=0.012):
    """풀 한 포기 = 납작한 잎 n장(잎 하나 삼각형 4개)을 한 메시로 합친 것."""
    rng = random.Random(seed)
    vs, fs = [], []
    for i in range(n):
        a = rng.uniform(0, math.tau); r = rng.uniform(0, spread)
        bx, by = math.cos(a) * r, math.sin(a) * r
        hh = h * rng.uniform(0.6, 1.2); lean = rng.uniform(0.05, 0.35); da = rng.uniform(0, math.tau)
        d = (math.cos(da), math.sin(da))
        base = len(vs)
        for k, t in enumerate((0.0, 0.5, 1.0)):
            w = width * (1 - t * 0.9)
            cx, cy, cz = bx + d[0] * lean * hh * t * t, by + d[1] * lean * hh * t * t, hh * t
            px, py = -d[1] * w, d[0] * w
            vs += [(cx - px, cy - py, cz), (cx + px, cy + py, cz)]
        for k in range(2):
            a0 = base + 2 * k
            fs.append((a0, a0 + 1, a0 + 3, a0 + 2))
    return mesh_obj(name, vs, fs)

def smoke_plume(loc, height=3.0, r0=0.15, r1=0.9, density=0.9, color=(0.75, 0.75, 0.78)):
    """연기 기둥: 위로 넓어지는 원뿔 모양 부피 + 소음 무늬로 밀도를 흔든다(눈으로 보이는 면은 없음)."""
    o = cyl("연기", r0, height, (loc[0], loc[1], loc[2] + height / 2), r2=r1, verts=20)
    m = bpy.data.materials.new("연기재질"); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = _n(nt, "ShaderNodeOutputMaterial")
    vs = _n(nt, "ShaderNodeVolumeScatter"); vs.inputs["Color"].default_value = (*color, 1); vs.inputs["Anisotropy"].default_value = 0.3
    tc = _n(nt, "ShaderNodeTexCoord"); mp = _n(nt, "ShaderNodeMapping"); mp.inputs["Scale"].default_value = (3.5, 3.5, 2.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nz = _n(nt, "ShaderNodeTexNoise"); nz.inputs["Detail"].default_value = 5
    nt.links.new(mp.outputs["Vector"], nz.inputs["Vector"])
    sp = _n(nt, "ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Generated"], sp.inputs["Vector"])
    fade = _n(nt, "ShaderNodeMapRange"); fade.inputs["From Min"].default_value = 0.0; fade.inputs["From Max"].default_value = 1.0
    fade.inputs["To Min"].default_value = 1.0; fade.inputs["To Max"].default_value = 0.1
    nt.links.new(sp.outputs["Z"], fade.inputs["Value"])
    mul = _n(nt, "ShaderNodeMath", operation="MULTIPLY")
    nt.links.new(nz.outputs["Fac"], mul.inputs[0]); nt.links.new(fade.outputs["Result"], mul.inputs[1])
    mul2 = _n(nt, "ShaderNodeMath", operation="MULTIPLY"); mul2.inputs[1].default_value = density * 6
    nt.links.new(mul.outputs["Value"], mul2.inputs[0]); nt.links.new(mul2.outputs["Value"], vs.inputs["Density"])
    nt.links.new(vs.outputs["Volume"], out.inputs["Volume"])
    o.data.materials.append(m); o.visible_shadow = False
    return o

# 시험: 코드만으로 허수아비 하나를 만들고(내려받은 모델·질감 0개), 렌더 + glb 내보내기
import bpy, math, random, sys
out = sys.argv[sys.argv.index("--")+1]
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mat(name, color, rough=0.8, noise=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough
    if noise:  # 결에 따라 색이 흔들리게 (나무결·짚결)
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = noise
        r = nt.nodes.new("ShaderNodeValToRGB")
        r.color_ramp.elements[0].color = (*[c*0.6 for c in color], 1)
        r.color_ramp.elements[1].color = (*[min(1, c*1.25) for c in color], 1)
        nt.links.new(n.outputs["Fac"], r.inputs["Fac"]); nt.links.new(r.outputs["Color"], b.inputs["Base Color"])
    return m

wood = mat("나무", (0.28, 0.18, 0.10), 0.9, 40)
sack = mat("자루천", (0.55, 0.45, 0.30), 0.95, 120)
straw = mat("짚", (0.78, 0.62, 0.30), 0.85, 60)
cloth = mat("헌옷", (0.25, 0.22, 0.20), 0.95, 80)
soil = mat("흙", (0.20, 0.15, 0.10), 1.0, 8)
barley = mat("보리", (0.70, 0.60, 0.32), 0.8, 30)

def add(obj, m): obj.data.materials.append(m); return obj
# 땅
bpy.ops.mesh.primitive_plane_add(size=30); add(bpy.context.object, soil)
# 기둥·가로대
bpy.ops.mesh.primitive_cylinder_add(radius=0.05, depth=2.2, location=(0,0,1.1)); add(bpy.context.object, wood)
bpy.ops.mesh.primitive_cylinder_add(radius=0.04, depth=1.5, location=(0,0,1.55), rotation=(0, math.pi/2, 0)); add(bpy.context.object, wood)
# 몸통(헌옷)
bpy.ops.mesh.primitive_cylinder_add(radius=0.22, depth=0.7, location=(0,0,1.3), vertices=12)
o = bpy.context.object; o.scale = (1, 0.7, 1); add(o, cloth)
# 머리(자루)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.18, location=(0,0,1.95)); o = bpy.context.object; o.scale = (1, 0.95, 1.1); add(o, sack)
bpy.ops.object.shade_smooth()
# 밀짚모자
bpy.ops.mesh.primitive_cone_add(radius1=0.38, radius2=0.12, depth=0.16, location=(0,0,2.15)); add(bpy.context.object, straw)
# 소매 끝 짚 다발
for sx in (-0.75, 0.75):
    for i in range(14):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.006, depth=0.25, location=(sx+random.uniform(-.03,.03), random.uniform(-.04,.04), 1.5+random.uniform(-.05,.0)),
            rotation=(random.uniform(-.5,.5), random.uniform(-.5,.5)+math.pi/2*0.2, 0))
        add(bpy.context.object, straw)
# 보리밭 (얇은 줄기 수백 개 — 실제 게임에선 인스턴스로)
for i in range(700):
    x, y = random.uniform(-6, 6), random.uniform(-2, 8)
    if abs(x) < 0.8 and abs(y) < 0.8: continue
    h = random.uniform(0.8, 1.1)
    bpy.ops.mesh.primitive_cylinder_add(vertices=4, radius=0.008, depth=h, location=(x, y, h/2), rotation=(random.uniform(-.15,.15), random.uniform(-.15,.15), 0))
    add(bpy.context.object, barley)
# 빛: 해 질 녘 낮은 해 + 차가운 하늘
bpy.ops.object.light_add(type='SUN', rotation=(math.radians(78), 0, math.radians(-40))); s = bpy.context.object.data; s.energy = 3.5; s.color = (1.0, 0.72, 0.45)
w = bpy.data.worlds.new("하늘"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.25, 0.30, 0.42, 1); w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
# 카메라: 아이 눈높이 1.1m, 허수아비를 올려다봄
bpy.ops.object.camera_add(location=(0, -4.2, 1.1), rotation=(math.radians(88), 0, 0)); sc.camera = bpy.context.object
sc.camera.data.lens = 35
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.device = 'CPU'
sc.render.resolution_x, sc.render.resolution_y = 540, 720
sc.view_settings.look = 'AgX - Medium High Contrast' if 'AgX - Medium High Contrast' in [l for l in []] else sc.view_settings.look
sc.render.filepath = out + "/scarecrow.png"
bpy.ops.render.render(write_still=True)
bpy.ops.export_scene.gltf(filepath=out + "/scarecrow.glb", export_format='GLB')
print("완료")

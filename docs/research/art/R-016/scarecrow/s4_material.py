# 4단계 재질 반응: 아침 이슬 맺힌 보리(매끈한 막), 눅눅한 흙, 천의 보풀(결 빛), 짚의 속 비침.
import common as C
def P(role):
    o = C.role_objs(role)[0]
    return o.data.materials[0].node_tree.nodes["Principled BSDF"]
def apply(ctx):
    b = P("barley");  b.inputs["Coat Weight"].default_value = 0.6;  b.inputs["Coat Roughness"].default_value = 0.08   # 이슬 막
    b = P("barley_ear"); b.inputs["Coat Weight"].default_value = 0.4; b.inputs["Coat Roughness"].default_value = 0.1
    b = P("soil");    b.inputs["Roughness"].default_value = 0.55; b.inputs["Coat Weight"].default_value = 0.25; b.inputs["Coat Roughness"].default_value = 0.2  # 젖은 흙
    b = P("cloth");   b.inputs["Sheen Weight"].default_value = 0.8; b.inputs["Sheen Roughness"].default_value = 0.4
    b = P("sack");    b.inputs["Sheen Weight"].default_value = 0.6
    for r in ("straw", "rope"):
        b = P(r); b.inputs["Subsurface Weight"].default_value = 0.12; b.inputs["Subsurface Radius"].default_value = (0.4, 0.25, 0.1); b.inputs["Roughness"].default_value = 0.6
    b = P("wood");    b.inputs["Roughness"].default_value = 0.75

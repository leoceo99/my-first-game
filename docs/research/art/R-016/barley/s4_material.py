# 4단계 재질 반응: 이슬 맺힌 줄기(얇은 막), 아침에 젖은 흙, 이삭의 속 비침.
import common as C
def P(role): return C.role_objs(role)[0].data.materials[0].node_tree.nodes["Principled BSDF"]
def apply(ctx):
    b = P("barley"); b.inputs["Coat Weight"].default_value = 0.6; b.inputs["Coat Roughness"].default_value = 0.08
    b = P("barley_ear"); b.inputs["Coat Weight"].default_value = 0.4; b.inputs["Coat Roughness"].default_value = 0.1
    b.inputs["Subsurface Weight"].default_value = 0.12; b.inputs["Subsurface Radius"].default_value = (0.4, 0.25, 0.1)
    b = P("soil"); b.inputs["Roughness"].default_value = 0.55; b.inputs["Coat Weight"].default_value = 0.25
    b = P("path"); b.inputs["Roughness"].default_value = 0.6; b.inputs["Coat Weight"].default_value = 0.2

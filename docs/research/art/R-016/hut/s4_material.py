# 4단계 재질 반응: 이슬·젖은 땅, 초가의 속 비침과 보송한 털, 회벽의 칠, 풀의 얇은 막.
import common as C
def P(role):
    return C.role_objs(role)[0].data.materials[0].node_tree.nodes["Principled BSDF"]
def apply(ctx):
    b = P("thatch"); b.inputs["Sheen Weight"].default_value = 0.5; b.inputs["Sheen Roughness"].default_value = 0.35
    b.inputs["Subsurface Weight"].default_value = 0.1; b.inputs["Subsurface Radius"].default_value = (0.5, 0.3, 0.1); b.inputs["Roughness"].default_value = 0.8
    b = P("soil"); b.inputs["Roughness"].default_value = 0.55; b.inputs["Coat Weight"].default_value = 0.3; b.inputs["Coat Roughness"].default_value = 0.25
    b = P("grass"); b.inputs["Coat Weight"].default_value = 0.5; b.inputs["Coat Roughness"].default_value = 0.08
    b = P("wall"); b.inputs["Roughness"].default_value = 0.95
    b = P("wood"); b.inputs["Roughness"].default_value = 0.7
    b = P("stone"); b.inputs["Roughness"].default_value = 0.65; b.inputs["Coat Weight"].default_value = 0.15

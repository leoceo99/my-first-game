# 7단계 날씨: 구름 사이로 밭 가운데에만 빛기둥, 바람에 함께 기운 보리(같은 방향으로 기울어 물결치는 느낌).
import math, random
import common as C
def apply(ctx):
    C.cloud_layer_with_hole(ctx["sun"], (0.0, 9.0, 0.8), 6.0, z=45, size=300)
    rng = random.Random(5)
    for o in C.bpy.data.objects:
        if o.get("role") in ("barley", "barley_ear") and not o.name.endswith("_원형"):
            wave = 0.10 + 0.08 * math.sin(o.location.y * 0.5 + o.location.x * 0.3)
            o.rotation_euler[0] += wave + rng.uniform(-0.03, 0.03)
            o.rotation_euler[1] += 0.04 * math.sin(o.location.y * 0.5)

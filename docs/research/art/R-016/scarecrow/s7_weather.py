# 7단계 날씨: 구름 한 겹이 해를 가리고 허수아비 위에만 구멍(빛기둥), 바람에 기운 보리.
import math, random
import common as C
def apply(ctx):
    sun = ctx["sun"]
    C.cloud_layer_with_hole(sun, (0.0, 0.0, 1.5), 1.6, z=40, size=300)
    rng = random.Random(21)
    for o in C.bpy.data.objects:
        if o.get("role") in ("barley", "barley_ear") and o.name in ("보리", "보리이삭") or o.name.startswith("보리") and o.name != "보리_원형" and o.name != "보리이삭_원형":
            o.rotation_euler[0] += 0.10 + rng.uniform(-0.04, 0.04)   # 바람 방향으로 함께 기움
            o.rotation_euler[1] += 0.05 + rng.uniform(-0.03, 0.03)

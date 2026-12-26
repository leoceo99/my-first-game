# 7단계 날씨: 구름 사이로 오두막에만 빛기둥, 연기구멍에서 오르는 연기, 바람에 기운 풀.
import random
import common as C
def apply(ctx):
    C.cloud_layer_with_hole(ctx["sun"], (0.0, 0.0, 2.0), 7.0, z=45, size=300)
    C.smoke_plume((5.2, 0.0, 3.5), height=3.2, r0=0.12, r1=1.0, density=0.8)
    rng = random.Random(8)
    for o in C.bpy.data.objects:
        if o.get("role") == "grass" and o.name.startswith("풀") and o.name != "풀_원형":
            o.rotation_euler[0] += 0.14 + rng.uniform(-0.05, 0.05)

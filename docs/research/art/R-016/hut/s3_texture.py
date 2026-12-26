# 3단계 질감: 흙벽(얼룩+갈라짐), 초가(길게 늘어난 짚결), 나무결, 돌, 풀.
import common as C
from hut.s2_color import COL
def apply(ctx):
    spec = {"soil": ("patch", 5, 0.9, 1.0, (1, 1, 1)), "wall": ("patch", 7, 0.9, 0.95, (1, 1, 1)),
            "wood": ("streak", 10, 0.6, 0.9, (1, 1, 0.08)), "thatch": ("streak", 60, 2.5, 0.9, (0.2, 0.2, 1.0)),
            "stone": ("noise", 6, 0.8, 0.9, (1, 1, 1)), "grass": ("streak", 8, 0.2, 0.7, (1, 1, 0.2))}
    for r, (k, s, bump, rough, st) in spec.items():
        C.set_role_material(r, C.textured("질감_" + r, k, COL[r], rough, s, bump, st, contrast=(0.65 if r == "thatch" else None)))

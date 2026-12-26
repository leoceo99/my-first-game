# 3단계 질감: 줄기 결(위로 늘어난 줄무늬), 흙 얼룩, 길의 다져진 알갱이.
import common as C
from barley.s2_color import COL
def apply(ctx):
    spec = {"soil": ("patch", 5, 0.9, 1.0, (1, 1, 1)), "path": ("patch", 9, 0.7, 1.0, (1, 1, 1)),
            "barley": ("streak", 30, 0.2, 0.8, (1, 1, 0.1)), "barley_ear": ("streak", 50, 0.3, 0.8, (1, 1, 0.2))}
    for r, (k, s, bump, rough, st) in spec.items():
        C.set_role_material(r, C.textured("질감_" + r, k, COL[r], rough, s, bump, st, contrast=0.5))

# 3단계 질감: 그림 파일 없이 노드(소음·결·땜질)로 결·얼룩·때를 만든다.
import common as C
from scarecrow.s2_color import COL
def apply(ctx):
    spec = {"wood": ("streak", 12, 0.5, 0.9, (1, 1, 0.08)), "cloth": ("weave", 55, 0.25, 0.95, (1, 1, 1)),
            "sack": ("weave", 80, 0.35, 0.95, (1, 1, 1)), "straw": ("streak", 40, 0.4, 0.8, (1, 1, 0.1)),
            "rope": ("streak", 60, 0.3, 0.9, (1, 1, 0.15)), "soil": ("patch", 6, 0.8, 1.0, (1, 1, 1)),
            "barley": ("streak", 30, 0.2, 0.8, (1, 1, 0.1)), "barley_ear": ("streak", 50, 0.2, 0.8, (1, 1, 0.2))}
    for r, (k, sc_, bump, rough, st) in spec.items():
        C.set_role_material(r, C.textured("질감_" + r, k, COL[r], rough, sc_, bump, st, contrast=0.5))

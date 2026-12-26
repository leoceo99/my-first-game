# 2단계 기본색: 물체마다 한 가지 색(질감 없음).
import common as C
COL = {"wood": (0.30, 0.20, 0.12), "cloth": (0.30, 0.27, 0.24), "sack": (0.58, 0.48, 0.34), "straw": (0.76, 0.62, 0.30),
       "rope": (0.55, 0.45, 0.28), "soil": (0.22, 0.16, 0.10), "barley": (0.66, 0.60, 0.32), "barley_ear": (0.80, 0.66, 0.30)}
def apply(ctx):
    for r, c in COL.items():
        C.set_role_material(r, C.flat_mat("색_" + r, c, 0.85))

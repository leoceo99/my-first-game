# 2단계 기본색
import common as C
COL = {"soil": (0.24, 0.18, 0.11), "wall": (0.52, 0.42, 0.30), "wood": (0.30, 0.20, 0.12), "thatch": (0.55, 0.44, 0.22),
       "stone": (0.45, 0.43, 0.40), "void": (0.01, 0.01, 0.01), "grass": (0.30, 0.38, 0.14)}
def apply(ctx):
    for r, c in COL.items():
        C.set_role_material(r, C.flat_mat("색_" + r, c, 0.9))

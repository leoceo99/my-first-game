# 2단계 기본색
import common as C
COL = {"soil": (0.22, 0.16, 0.10), "path": (0.38, 0.29, 0.18), "barley": (0.62, 0.58, 0.30), "barley_ear": (0.78, 0.64, 0.28)}
def apply(ctx):
    for r, c in COL.items():
        C.set_role_material(r, C.flat_mat("색_" + r, c, 0.85))

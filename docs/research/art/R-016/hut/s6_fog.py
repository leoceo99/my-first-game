# 6단계 안개
import common as C
def apply(ctx):
    C.set_fog(ctx["sc"], 0.012, (0.88, 0.86, 0.84), 0.5, size=(90, 90, 16), center=(0, 0, 7))

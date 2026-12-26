# 6단계 안개: 아침 안개 + 설계서의 시야 50m 안팎
import common as C
def apply(ctx):
    C.set_fog(ctx["sc"], 0.016, (0.88, 0.86, 0.84), 0.5, size=(90, 90, 16), center=(0, 20, 7))

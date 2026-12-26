# 6단계 안개: 이른 아침 안개(공기 속 빛 번짐). 설계서의 가시거리 50m 안팎을 흉내.
import common as C
def apply(ctx):
    C.set_fog(ctx["sc"], 0.022, (0.88, 0.86, 0.84), 0.5)

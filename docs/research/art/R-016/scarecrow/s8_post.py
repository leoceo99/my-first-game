# 8단계 후처리: 빛 번짐·가장자리 어둡힘·필름 입자·따뜻한 색 보정(numpy로 코드 처리).
def apply(ctx):
    ctx["post"] = dict(bloom=0.22, vignette=0.28, grain=0.010, warm=(1.05, 1.0, 0.93))

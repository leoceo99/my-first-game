# 8단계 후처리
def apply(ctx):
    ctx["post"] = dict(bloom=0.22, vignette=0.28, grain=0.010, warm=(1.05, 1.0, 0.93))

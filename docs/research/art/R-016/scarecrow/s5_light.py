# 5단계 조명: 점토 조명을 지우고 이른 아침 해(낮고 따뜻함) + 차가운 하늘빛을 둔다. 가장 크게 달라지는 단계.
import common as C
def apply(ctx):
    sc = ctx["sc"]
    for o in list(C.bpy.data.objects):
        if o.type == 'LIGHT': C.bpy.data.objects.remove(o)
    C.set_sky(sc, (0.30, 0.42, 0.62), (0.95, 0.80, 0.62), 0.9)
    ctx["sun"] = C.add_sun(62, 17, 6.0, (1.0, 0.78, 0.52), 1.2)
    sc.view_settings.exposure = 0.3       # 설계서: 해 고도 15~20도

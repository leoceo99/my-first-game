# 5단계 조명: 이른 아침의 낮은 해(고도 17도, 길 쪽으로 비껴 듦)
import common as C
def apply(ctx):
    sc = ctx["sc"]
    for o in list(C.bpy.data.objects):
        if o.type == 'LIGHT': C.bpy.data.objects.remove(o)
    C.set_sky(sc, (0.30, 0.42, 0.62), (0.95, 0.80, 0.62), 0.7)
    ctx["sun"] = C.add_sun(70, 17, 5.5, (1.0, 0.78, 0.52), 1.2)

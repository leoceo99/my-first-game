# 사용: <venv>/bin/python run.py <소품 폴더 이름> <단계 수 1~8> <출력 폴더>
import sys, os, importlib, time, json
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)
import common as C
prop, upto, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
os.makedirs(out, exist_ok=True)
sc = C.reset()
ctx = {"sc": sc, "out": out, "prop": prop, "post": None, "barley_h": float(os.environ.get("BARLEY_H", "1.0")), "tag": os.environ.get("TAG", "")}
t0 = time.time()
for i in range(upto):
    importlib.import_module(f"{prop}.{C.STAGES[i]}").apply(ctx)
png = os.path.join(out, f"{prop}{ctx['tag']}_{C.STAGES[upto-1]}.png")
C.render(sc, png)
if ctx.get("post"):
    C.post_process(png, **ctx["post"])
stats = {"소품": prop, "단계": C.STAGE_NAMES[upto - 1], "삼각형_렌더씬": C.triangles(), "렌더초": round(time.time() - t0, 1)}
if upto == 8 and ctx.get("export"):
    objs = ctx["export"]()
    stats["glb_바이트"] = C.export_glb(os.path.join(out, f"{prop}{ctx['tag']}.glb"), objs)
    stats["glb_삼각형"] = C.triangles(objs)
print("STATS", json.dumps(stats, ensure_ascii=False))

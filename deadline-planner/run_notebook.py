import json, io, sys, base64, contextlib, os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

path = sys.argv[1]
figdir = sys.argv[2]
os.makedirs(figdir, exist_ok=True)
nb = json.load(open(path, encoding="utf-8"))
ns = {"__name__": "__main__"}
count = 0
nfig = 0
for cell in nb["cells"]:
    if cell["cell_type"] != "code":
        continue
    count += 1
    outputs = []
    buf = io.StringIO()

    def flush():
        if buf.getvalue():
            outputs.append({"output_type": "stream", "name": "stdout", "text": buf.getvalue().splitlines(True)})
            buf.seek(0); buf.truncate()

    def show(*a, **k):
        global nfig
        flush()
        nfig += 1
        f = os.path.join(figdir, f"fig{nfig}.png")
        plt.gcf().savefig(f, dpi=100)
        plt.gcf().savefig(f.replace(".png", "@2x.png"), dpi=200)
        plt.close("all")
        outputs.append({"output_type": "display_data", "metadata": {},
                        "data": {"image/png": base64.b64encode(open(f, "rb").read()).decode(), "text/plain": ["<Figure>"]}})

    plt.show = show
    with contextlib.redirect_stdout(buf):
        exec(compile("".join(cell["source"]), f"cell{count}", "exec"), ns)
    flush()
    cell["outputs"] = outputs
    cell["execution_count"] = count
json.dump(nb, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("cells", count, "figs", nfig)

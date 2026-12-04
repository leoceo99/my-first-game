import json, io, sys, contextlib

path, answers = sys.argv[1], sys.argv[2].split(",")
nb = json.load(open(path, encoding="utf-8"))
buf = io.StringIO()


def fake_input(prompt=""):
    a = answers.pop(0)
    print(prompt + a)
    return a


ns = {"__name__": "__main__", "input": fake_input}
count = 0
for cell in nb["cells"]:
    if cell["cell_type"] != "code":
        continue
    count += 1
    buf.seek(0); buf.truncate()
    with contextlib.redirect_stdout(buf):
        exec(compile("".join(cell["source"]), f"cell{count}", "exec"), ns)
    cell["outputs"] = [{"output_type": "stream", "name": "stdout", "text": buf.getvalue().splitlines(True)}]
    cell["execution_count"] = count
assert not answers, answers
json.dump(nb, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("cells", count)

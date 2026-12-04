import json, re, sys

src = open(sys.argv[1], encoding="utf-8").read()
blocks = re.split(r"^# %%", src, flags=re.M)[1:]
cells = []
for b in blocks:
    head, _, body = b.partition("\n")
    body = body.strip("\n")
    if head.strip().startswith("[markdown]"):
        text = "\n".join(l[2:] if l.startswith("# ") else l.lstrip("#") for l in body.split("\n"))
        cells.append({"cell_type": "markdown", "metadata": {}, "source": text.splitlines(True)})
    else:
        cells.append({"cell_type": "markdown", "metadata": {}, "source": [f"## {head.strip()}"]})
        cells.append({"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
                      "source": body.splitlines(True)})
nb = {"cells": cells, "metadata": {"colab": {"provenance": []},
      "kernelspec": {"name": "python3", "display_name": "Python 3"},
      "language_info": {"name": "python"}}, "nbformat": 4, "nbformat_minor": 0}
out = sys.argv[2]
json.dump(nb, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(out, len(cells), "cells")

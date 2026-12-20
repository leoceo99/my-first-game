# game.py와 template.html을 묶어서, 파이썬 파일 하나로 실행할 수 있는 판을 만듦
#   등불_실행.py  : 콜랩·주피터에 붙여 넣거나, 컴퓨터 파이썬으로 실행
#   등불.ipynb    : 콜랩에서 바로 여는 노트북
import json

CDN = "https://cdn.jsdelivr.net/npm/brython@3.12.4/"

page = open("template.html", encoding="utf-8").read()
code = open("game.py", encoding="utf-8").read()
for text in (page, code):
    assert "'''" not in text and not text.rstrip().endswith("\\")

# 브라이썬(브라우저에서 파이썬을 돌리는 도구)은 같은 폴더 대신 인터넷에서 불러옴
page = page.replace('src="brython/', 'src="' + CDN)
assert CDN + "brython.min.js" in page and CDN + "brython_stdlib.js" in page
# 노트북 안 액자(iframe)의 주소는 'about:srcdoc'이라 브라이썬이 주소로 못 알아봄 → 그럴 때만 주소 읽기를 고쳐 줌
FIX = ('<script>{const B=__BRYTHON__,f=B.strip_host;'
       'B.strip_host=u=>/:\\/\\//.test(u)?f(u):String(u).replace(/^[a-z]+:/,"");}</script>\n')
tag = '<script src="' + CDN + 'brython.min.js"></script>\n'
page = page.replace(tag, tag + FIX)
assert FIX in page

runner = r'''# ============================================================
# 등불 — 파이썬 파일 하나로 실행하기
#
#  · 구글 콜랩 / 주피터: 이 칸을 실행하면 바로 아래에 게임 화면이 나와요.
#  · 컴퓨터 파이썬: 실행하면 '등불.html'을 만들고 브라우저로 열어 줘요.
#  · 그 밖의 곳: '등불.html' 파일을 만들어 두니, 그 파일을 브라우저로 열면 돼요.
#
#  게임 코드(GAME_CODE)는 파이썬이고, 브라우저 안에서 브라이썬(Brython)이
#  실행해요. 그래서 인터넷이 연결되어 있어야 해요.
# ============================================================
import html
import os
import sys

GAME_CODE = r\'\'\'
#CODE#\'\'\'

PAGE = r\'\'\'#PAGE#\'\'\'


def make_page():
    """화면(HTML) 안에 게임 코드를 넣어서 완성된 웹 페이지를 만듦"""
    return PAGE.replace("#GAME_CODE#", GAME_CODE)


def in_notebook():
    """콜랩이나 주피터 안에서 실행 중인지 확인"""
    try:
        from IPython import get_ipython
    except ImportError:
        return False
    shell = get_ipython()
    return shell is not None and "Terminal" not in type(shell).__name__


def main():
    page = make_page()
    if in_notebook():
        from IPython.display import HTML, display
        # 게임을 액자(iframe)에 따로 넣어야 노트북 화면과 섞이지 않음
        frame = ('<div><iframe srcdoc="' + html.escape(page, quote=True) + '" '
                 'style="width:100%;max-width:1000px;height:680px;border:0;border-radius:12px" '
                 'allow="autoplay"></iframe></div>')
        display(HTML(frame))
        print("게임 화면이 안 보이면 이 칸을 한 번 더 실행해 주세요. (인터넷 연결 필요)")
        return
    path = os.path.abspath("등불.html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(page)
    print("등불.html 파일을 만들었어요:", path)
    if sys.platform != "emscripten":  # 브라우저 안 파이썬이 아니면 바로 열어 봄
        import webbrowser
        if webbrowser.open("file://" + path):
            print("브라우저에서 게임을 열었어요.")
            return
    print("이 파일을 브라우저(크롬, 사파리 등)로 열면 게임을 할 수 있어요.")


main()
'''

runner = runner.replace("\\'", "'")
out = runner.replace("#PAGE#", page).replace("#CODE#", code)
compile(out, "등불_실행.py", "exec")
open("등불_실행.py", "w", encoding="utf-8").write(out)

nb = {
    "nbformat": 4, "nbformat_minor": 5,
    "metadata": {"colab": {"name": "등불.ipynb"}, "kernelspec": {"name": "python3", "display_name": "Python 3"},
                 "language_info": {"name": "python"}},
    "cells": [
        {"cell_type": "markdown", "id": "intro", "metadata": {}, "source": [
            "# 등불\n",
            "빛이 닿는 곳만 땅이 되는 세계를 작은 등불과 함께 건너는 퍼즐 게임.\n\n",
            "**아래 칸의 ▶ 버튼을 누르면** 바로 밑에 게임 화면이 나와요. (인터넷 연결 필요, 처음 불러올 때 몇 초 걸려요)\n\n",
            "게임 코드는 파이썬이고, 브라우저 안에서 브라이썬(Brython)이 실행해요."]},
        {"cell_type": "code", "id": "game", "metadata": {}, "execution_count": None, "outputs": [],
         "source": out.splitlines(keepends=True)},
    ],
}
json.dump(nb, open("등불.ipynb", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("만듦: 등불_실행.py, 등불.ipynb")

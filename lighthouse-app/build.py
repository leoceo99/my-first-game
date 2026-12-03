# game.py 내용을 index.html 안에 직접 넣어 줌 (앱 공간에서는 .py 파일을 따로 불러올 수 없어서)
page = open("template.html", encoding="utf-8").read()
code = open("game.py", encoding="utf-8").read()
assert "</script" not in code
open("index.html", "w", encoding="utf-8").write(page.replace("#GAME_CODE#", code))

"""앱 아이콘 그림(SVG) 만들기.

뜻: 불씨 = 코드 한 줄에서 피어나는 작은 불씨가 큰 게임이 돼요.
  - 코드 입력 자리(프롬프트 '>')와 깜빡이는 커서 '_', 그 커서에서 불꽃이 피어올라요. 불티가 위로 날려요.
  - 색은 게임 「등불」의 밤하늘(#03020a → #0c0e26 → #121634 → 검정, 별)과 등불 빛(따뜻한 금빛·주황).
  - '>' 는 JetBrains Mono(SIL OFL) 글꼴의 모양을 선(path)으로 바꿔 넣어서, SVG 만으로 어디서나 똑같이 보여요.

사용법: python3 tools/make-icon-svg.py   (fonttools 필요: pip install fonttools, 인터넷으로 글꼴을 받아요)
결과: docs/icons/icon.svg (둥근 모서리, 웹용), docs/icons/icon-square.svg (모서리 없음, 앱 아이콘용)
그다음 node tools/make-icons.mjs 로 크기별 PNG 를 만들어요.
"""
import io
import math
import pathlib
import re
import urllib.parse
import urllib.request

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SIZE = 1024


def load_font(family, weight, text):
    query = f"family={family.replace(' ', '+')}:wght@{weight}&text={urllib.parse.quote(text)}"
    request = urllib.request.Request(f"https://fonts.googleapis.com/css2?{query}", headers={"User-Agent": "Wget/1.0"})
    css = urllib.request.urlopen(request).read().decode()
    ttf = urllib.request.urlopen(re.search(r"url\((https://[^)]+)\)", css).group(1)).read()
    return TTFont(io.BytesIO(ttf))


def text_path(font, text, height, center_x, baseline):
    """글자들을 SVG 경로 하나로. 가운데가 center_x, 바닥선이 baseline 이 되게 놓아요."""
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    scale = height / font["head"].unitsPerEm
    x, cmds, lo, hi = 0.0, [], math.inf, -math.inf
    for ch in text:
        glyph = glyphs[cmap[ord(ch)]]
        bounds = BoundsPen(glyphs)
        glyph.draw(bounds)
        if bounds.bounds:
            lo, hi = min(lo, x + bounds.bounds[0] * scale), max(hi, x + bounds.bounds[2] * scale)
        pen = SVGPathPen(glyphs)
        glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, 0)))  # 글꼴은 위가 +y 라서 뒤집어요
        cmds.append(pen.getCommands())
        x += glyph.width * scale
    return f'<path transform="translate({center_x - (lo + hi) / 2:.1f} {baseline})" d="{" ".join(cmds)}"/>'


def flame(cx, bottom, h, w):
    """위가 뾰족하고 아래가 둥근 불꽃 (왼쪽에 작은 혀가 하나 있어요)"""
    t, s = bottom - h, w / 2
    return (f"M{cx} {t} C{cx + s * .35} {t + h * .22} {cx + s} {t + h * .40} {cx + s} {t + h * .66} "
            f"C{cx + s} {bottom - h * .12} {cx + s * .55} {bottom} {cx} {bottom} "
            f"C{cx - s * .55} {bottom} {cx - s} {bottom - h * .12} {cx - s} {t + h * .66} "
            f"C{cx - s} {t + h * .48} {cx - s * .72} {t + h * .38} {cx - s * .6} {t + h * .22} "
            f"C{cx - s * .42} {t + h * .36} {cx - s * .22} {t + h * .42} {cx - s * .12} {t + h * .48} "
            f"C{cx - s * .18} {t + h * .28} {cx - s * .08} {t + h * .12} {cx} {t} Z")


def build(rounded):
    font = load_font("JetBrains Mono", 800, ">")
    prompt = text_path(font, ">", 470, 340, 780)
    fx, cursor_y = 670, 720  # 불꽃(커서) 자리
    outer = flame(fx, cursor_y - 8, 440, 262)
    inner = flame(fx, cursor_y - 18, 230, 120)
    cursor = f'<rect x="{fx - 105}" y="{cursor_y}" width="210" height="58" rx="17" fill="url(#gold)"/>'

    stars = []
    for i in range(30):
        def r(n):
            v = math.sin(i * 127.1 + n * 311.7) * 43758.5453
            return v - math.floor(v)
        stars.append(f'<circle cx="{r(1) * SIZE:.0f}" cy="{r(2) * 560:.0f}" r="{1.2 + r(3) * 2.2:.1f}" '
                     f'fill="#fff" opacity="{0.18 + r(4) * 0.5:.2f}"/>')
    sparks = "".join(
        f'<rect x="{x - z / 2}" y="{y - z / 2}" width="{z}" height="{z}" rx="{z / 4}" fill="#ffd685" '
        f'opacity="{o}" transform="rotate(45 {x} {y})"/>'
        for x, y, z, o in ((800, 260, 18, .9), (852, 368, 11, .7), (578, 230, 13, .8), (735, 160, 10, .6), (900, 220, 8, .5)))

    clip = f'<clipPath id="round"><rect width="{SIZE}" height="{SIZE}" rx="230"/></clipPath>' if rounded else ""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}">
<!-- 불씨 아이콘: 코드 프롬프트의 커서에서 피어나는 불씨, 게임 「등불」의 밤하늘. tools/make-icon-svg.py 로 만들어요 -->
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#03020a"/><stop offset=".62" stop-color="#0c0e26"/>
    <stop offset=".72" stop-color="#121634"/><stop offset="1" stop-color="#000"/>
  </linearGradient>
  <linearGradient id="fire" gradientUnits="userSpaceOnUse" x1="0" y1="{cursor_y - 450}" x2="0" y2="{cursor_y}">
    <stop offset="0" stop-color="#ff9a3c"/><stop offset=".45" stop-color="#ffc35e"/><stop offset="1" stop-color="#ffe2aa"/>
  </linearGradient>
  <linearGradient id="core" gradientUnits="userSpaceOnUse" x1="0" y1="{cursor_y - 250}" x2="0" y2="{cursor_y}">
    <stop offset="0" stop-color="#ffe9b8"/><stop offset="1" stop-color="#fffaf0"/>
  </linearGradient>
  <linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="0" y1="360" x2="0" y2="800">
    <stop offset="0" stop-color="#ffe2aa"/><stop offset="1" stop-color="#ffb04a"/>
  </linearGradient>
  <radialGradient id="lamp">
    <stop offset="0" stop-color="#ffd08a" stop-opacity=".6"/><stop offset=".35" stop-color="#ffb060" stop-opacity=".18"/>
    <stop offset="1" stop-color="#ffb060" stop-opacity="0"/>
  </radialGradient>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="22"/></filter>
  {clip}
</defs>
<g{' clip-path="url(#round)"' if rounded else ''}>
  <rect width="{SIZE}" height="{SIZE}" fill="url(#sky)"/>
  {"".join(stars)}
  <circle cx="{fx - 40}" cy="560" r="440" fill="url(#lamp)"/>
  <g filter="url(#glow)" opacity=".85"><path d="{outer}" fill="#ff9a3c"/><g fill="#ffb455">{prompt}</g></g>
  <g fill="url(#gold)">{prompt}</g>
  {cursor}
  <path d="{outer}" fill="url(#fire)"/>
  <path d="{inner}" fill="url(#core)"/>
  {sparks}
</g>
</svg>
'''


if __name__ == "__main__":
    (ROOT / "docs/icons/icon.svg").write_text(build(rounded=True))
    (ROOT / "docs/icons/icon-square.svg").write_text(build(rounded=False))
    print("docs/icons/icon.svg, docs/icons/icon-square.svg")

"""앱 아이콘 그림(SVG) 만들기: 붓글씨 '파이브릿지' + 등불의 밤하늘.

- 글씨: Google Fonts 의 East Sea Dokdo(동해 독도) 붓글씨체에서 글자 모양을 꺼내 선(path)으로 바꿔 넣어요.
  그래서 SVG 만으로 어디서나 똑같이 보여요 (글꼴 파일이 필요 없어요).
- 색: 게임 '등불'의 배경(밤하늘 #03020a → #0c0e26 → #121634 → 검정, 별)과 등불 빛(따뜻한 금빛).

사용법: python3 tools/make-icon-svg.py   (fonttools 필요: pip install fonttools)
결과: docs/icons/icon.svg (둥근 모서리, 웹용), docs/icons/icon-square.svg (모서리 없음, 앱 아이콘용)
그다음 node tools/make-icons.mjs 로 PNG 들을 만들어요.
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
LINES = ["파이", "브릿지"]
FAMILY = "East Sea Dokdo"
SIZE = 1024


def load_font():
    text = urllib.parse.quote("".join(LINES))
    css_url = f"https://fonts.googleapis.com/css2?family={FAMILY.replace(' ', '+')}&text={text}"
    css = urllib.request.urlopen(urllib.request.Request(css_url, headers={"User-Agent": "Wget/1.0"})).read().decode()
    ttf = urllib.request.urlopen(re.search(r"url\((https://[^)]+)\)", css).group(1)).read()
    return TTFont(io.BytesIO(ttf))


def line_shape(font, text, height):
    """한 줄의 글자들을 (경로, 너비)로. height = 글자 높이(px)에 맞춰 크기를 정해요."""
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font["head"].unitsPerEm
    scale = height / upm
    x = 0.0
    parts = []
    xmin, xmax = math.inf, -math.inf
    for ch in text:
        name = cmap[ord(ch)]
        g = glyphs[name]
        bp = BoundsPen(glyphs)
        g.draw(bp)
        if bp.bounds:
            xmin = min(xmin, x + bp.bounds[0] * scale)
            xmax = max(xmax, x + bp.bounds[2] * scale)
        pen = SVGPathPen(glyphs)
        # 글꼴은 위가 +y 라서 뒤집어요
        g.draw(TransformPen(pen, (scale, 0, 0, -scale, x, 0)))
        parts.append(pen.getCommands())
        x += g.width * scale * 0.9  # 붓글씨는 조금 붙여 써야 어울려요
    return " ".join(parts), xmin, xmax


def build(rounded):
    font = load_font()
    stars = []
    for i in range(40):
        def r(n):
            v = math.sin(i * 127.1 + n * 311.7) * 43758.5453
            return v - math.floor(v)
        stars.append(f'<circle cx="{r(1) * SIZE:.0f}" cy="{r(2) * 560:.0f}" r="{1.2 + r(3) * 2.6:.1f}" '
                     f'fill="#fff" opacity="{0.25 + r(4) * 0.6:.2f}"/>')

    # 위 줄 '파이' 는 크게, 아래 줄 '브릿지' 는 조금 작게. 두 줄의 가운데를 맞춰요
    top, t0, t1 = line_shape(font, LINES[0], 560)
    bottom, b0, b1 = line_shape(font, LINES[1], 400)
    ty, by = 520, 800
    tx = SIZE / 2 - (t0 + t1) / 2
    bx = SIZE / 2 - (b0 + b1) / 2 + 10

    clip = f'<clipPath id="r"><rect width="{SIZE}" height="{SIZE}" rx="230"/></clipPath>' if rounded else ""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}">
<!-- 파이브릿지 아이콘: 붓글씨 '파이브릿지' (East Sea Dokdo, SIL OFL) + 게임 '등불'의 밤하늘. tools/make-icon-svg.py 로 만들어요 -->
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#03020a"/><stop offset=".62" stop-color="#0c0e26"/>
    <stop offset=".72" stop-color="#121634"/><stop offset="1" stop-color="#000"/>
  </linearGradient>
  <radialGradient id="lamp" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#ffe2aa" stop-opacity=".30"/>
    <stop offset=".5" stop-color="#ffc878" stop-opacity=".08"/>
    <stop offset="1" stop-color="#ffc878" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="ink" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff6e2"/><stop offset=".55" stop-color="#ffe2aa"/><stop offset="1" stop-color="#ffc35e"/>
  </linearGradient>
  <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur stdDeviation="22"/>
  </filter>
  {clip}
</defs>
<g{' clip-path="url(#r)"' if rounded else ''}>
  <rect width="{SIZE}" height="{SIZE}" fill="url(#sky)"/>
  {"".join(stars)}
  <circle cx="512" cy="540" r="500" fill="url(#lamp)"/>
  <g fill="#ffb455" opacity=".75" filter="url(#glow)">
    <path transform="translate({tx:.1f} {ty})" d="{top}"/>
    <path transform="translate({bx:.1f} {by})" d="{bottom}"/>
  </g>
  <g fill="url(#ink)">
    <path transform="translate({tx:.1f} {ty})" d="{top}"/>
    <path transform="translate({bx:.1f} {by})" d="{bottom}"/>
  </g>
</g>
</svg>
'''


if __name__ == "__main__":
    (ROOT / "docs/icons/icon.svg").write_text(build(rounded=True))
    (ROOT / "docs/icons/icon-square.svg").write_text(build(rounded=False))
    print("docs/icons/icon.svg, docs/icons/icon-square.svg")

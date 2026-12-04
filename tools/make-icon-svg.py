"""앱 아이콘 그림(SVG) 만들기.

뜻: 파이브릿지 = 파이썬(Py)과 C/C++ 를 잇는 다리.
  - 'Py' 와 'C' 가 강 양쪽 기슭에 서 있고, 금빛 아치 다리가 둘을 이어요.
  - 다리 한가운데에 등불이 매달려 있어요. 물에 다리와 글자가 비쳐요.
  - 색은 게임 「등불」의 밤하늘(#03020a → #0c0e26 → #121634 → 검정, 별)과 등불 빛(따뜻한 금빛).
  - 글자는 JetBrains Mono(SIL OFL) 글꼴의 모양을 선(path)으로 바꿔 넣어서, SVG 만으로 어디서나 똑같이 보여요.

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


def arch_y(x, x0, x1, y_end, y_peak):
    t = (x - x0) / (x1 - x0)
    return y_end - 4 * t * (1 - t) * (y_end - y_peak)


def build(rounded):
    font = load_font("JetBrains Mono", 800, "PyC")
    base, deck_y = 636, 730
    words = text_path(font, "Py", 330, 290, base) + text_path(font, "C", 330, 750, base)

    x0, x1, y_end, y_peak = 262, 778, 420, 228
    points = " ".join(f"{x},{arch_y(x, x0, x1, y_end, y_peak):.1f}" for x in range(x0, x1 + 1, 4))
    arch = f'<polyline points="{points}" fill="none" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>'
    deck = f'<rect x="130" y="{deck_y}" width="764" height="30" rx="15" stroke="none"/>'
    lantern = ('<line x1="520" y1="236" x2="520" y2="318" stroke-width="8"/>'
               '<rect x="490" y="300" width="60" height="22" rx="8" stroke="none"/>'
               '<rect x="494" y="318" width="52" height="74" rx="18" stroke="none"/>'
               '<rect x="500" y="388" width="40" height="14" rx="6" stroke="none"/>')
    shape = words + arch + deck + lantern

    stars = []
    for i in range(34):
        def r(n):
            v = math.sin(i * 127.1 + n * 311.7) * 43758.5453
            return v - math.floor(v)
        stars.append(f'<circle cx="{r(1) * SIZE:.0f}" cy="{r(2) * 520:.0f}" r="{1.2 + r(3) * 2.4:.1f}" '
                     f'fill="#fff" opacity="{0.2 + r(4) * 0.55:.2f}"/>')
    ripples = "".join(f'<rect x="{x}" y="{y}" width="{w}" height="5" rx="2.5" fill="#ffd685" opacity=".3"/>'
                      for x, y, w in ((310, 790, 120), (560, 812, 170), (400, 850, 90), (640, 880, 60)))

    clip = f'<clipPath id="round"><rect width="{SIZE}" height="{SIZE}" rx="230"/></clipPath>' if rounded else ""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}">
<!-- 파이브릿지 아이콘: Py 와 C 를 잇는 등불 다리, 게임 「등불」의 밤하늘. tools/make-icon-svg.py 로 만들어요 -->
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#03020a"/><stop offset=".62" stop-color="#0c0e26"/>
    <stop offset=".72" stop-color="#121634"/><stop offset="1" stop-color="#000"/>
  </linearGradient>
  <linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="0" y1="220" x2="0" y2="760">
    <stop offset="0" stop-color="#fff3d6"/><stop offset="1" stop-color="#ffc35e"/>
  </linearGradient>
  <radialGradient id="lamp">
    <stop offset="0" stop-color="#ffe2aa" stop-opacity=".55"/><stop offset=".35" stop-color="#ffc878" stop-opacity=".16"/>
    <stop offset="1" stop-color="#ffc878" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
  <mask id="water"><rect x="0" y="{deck_y + 30}" width="{SIZE}" height="400" fill="url(#fade)"/></mask>
  <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="16"/></filter>
  {clip}
</defs>
<g{' clip-path="url(#round)"' if rounded else ''}>
  <rect width="{SIZE}" height="{SIZE}" fill="url(#sky)"/>
  {"".join(stars)}
  <circle cx="520" cy="350" r="330" fill="url(#lamp)"/>
  <circle cx="520" cy="355" r="120" fill="url(#lamp)"/>
  <g mask="url(#water)" opacity=".28">
    <g transform="translate(0 {2 * deck_y + 60}) scale(1 -1)" fill="url(#gold)" stroke="url(#gold)">{words + arch + lantern}</g>
  </g>
  {ripples}
  <g fill="#ffb455" stroke="#ffb455" opacity=".7" filter="url(#glow)">{shape}</g>
  <g fill="url(#gold)" stroke="url(#gold)">{shape}</g>
</g>
</svg>
'''


if __name__ == "__main__":
    (ROOT / "docs/icons/icon.svg").write_text(build(rounded=True))
    (ROOT / "docs/icons/icon-square.svg").write_text(build(rounded=False))
    print("docs/icons/icon.svg, docs/icons/icon-square.svg")

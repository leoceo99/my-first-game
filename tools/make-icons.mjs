// 앱 아이콘 PNG 만들기: tools/make-icon-svg.py 가 만든 SVG 를 크기별 PNG 로 그려요.
// 앱용은 모서리 없는 정사각형(icon-square.svg)으로 그려요 (아이폰·안드로이드가 모서리를 알아서 깎아요).
// 사용법: node tools/make-icons.mjs   (Playwright 의 Chromium, 파이썬 Pillow 가 필요해요)
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const square = readFileSync(join(root, "docs/icons/icon-square.svg"), "utf8");
const rounded = readFileSync(join(root, "docs/icons/icon.svg"), "utf8");

const targets = [
  ["apps/ios/PyBridge.swiftpm/Assets.xcassets/AppIcon.appiconset/icon-1024.png", 1024, square],
  ...[["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]].map(([d, s]) => [
    `apps/android/app/src/main/res/mipmap-${d}/ic_launcher.png`, s, square,
  ]),
  // 웹 (홈 화면에 추가했을 때)
  ["docs/icons/apple-touch-icon.png", 180, square],
  ["docs/icons/icon-512.png", 512, square],
  ["docs/icons/icon-192.png", 192, rounded],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [out, size, svg] of targets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  mkdirSync(dirname(join(root, out)), { recursive: true });
  await page.screenshot({ path: join(root, out), omitBackground: svg === rounded });
  console.log(out);
}
await browser.close();

// 앱스토어는 투명 채널(알파)이 있는 아이콘을 받지 않아서 RGB 로 바꿔요 (파이썬 Pillow 필요)
execFileSync("python3", ["-c",
  "import sys; from PIL import Image\nfor p in sys.argv[1:]: Image.open(p).convert('RGB').save(p, optimize=True)",
  ...targets.filter(([, , svg]) => svg === square).map(([out]) => join(root, out))], { stdio: "inherit" });

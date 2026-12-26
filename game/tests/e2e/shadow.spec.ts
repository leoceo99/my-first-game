import { expect, test, type Page } from '@playwright/test';

/** 주인공의 그림자를 껐다 켤 때 어두워지는 화면 픽셀 수 = 주인공 그림자가 실제로 그려졌는가 */
async function heroShadowPixels(page: Page) {
  const grab = () => page.evaluate(() => new Promise<number[]>((done) => {
    // 두 프레임 뒤에 읽어야 바뀐 설정으로 그린 화면이다
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const c = document.createElement('canvas'); c.width = 320; c.height = 180;
      const ctx = c.getContext('2d')!; ctx.drawImage(document.querySelector('#app canvas') as HTMLCanvasElement, 0, 0, 320, 180);
      const d = ctx.getImageData(0, 0, 320, 180).data;
      const lum: number[] = [];
      for (let i = 0; i < d.length; i += 4) lum.push((d[i] + d[i + 1] + d[i + 2]) / 3);
      done(lum);
    }));
  }));
  const on = await grab();
  await page.evaluate(() => (window as any).__dev.setHeroShadow(false));
  const off = await grab();
  await page.evaluate(() => (window as any).__dev.setHeroShadow(true));
  let n = 0;
  for (let i = 0; i < on.length; i++) n += off[i] - on[i] > 12 ? 1 : off[i] - on[i] < -12 ? -1 : 0; // 숨쉬기 동작의 흔들림은 상쇄
  return n;
}

test('지도 가장자리에서도 주인공 그림자가 그려진다', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?q=medium');
  await page.waitForFunction(() => ((window as any).__game?.frames ?? 0) > 10);
  for (const [x, z] of [[0, 2], [35, 35], [-37, -37]]) {
    await page.evaluate(([x, z]) => (window as any).__dev.setPlayer(x, z, 0), [x, z]);
    await page.waitForTimeout(1500); // 카메라가 따라올 때까지
    const s = await page.evaluate(() => (window as any).__dev.shadow());
    expect(s.range).toBe(48);
    expect(s.covers).toBe(true);
    const pixels = await heroShadowPixels(page);
    console.log(`(${x}, ${z}) 주인공 그림자 픽셀:`, pixels);
    expect(pixels).toBeGreaterThan(40);
    await page.screenshot({ path: `test-results/shadow-${x}_${z}.png` });
  }
  expect(errors).toEqual([]);
});

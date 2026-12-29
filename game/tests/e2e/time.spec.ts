import { expect, test, type Page } from '@playwright/test';

const state = (page: Page) => page.evaluate(() => (window as any).__game);
const exposure = (page: Page) => page.evaluate(() => (window as any).__dev.renderer.toneMappingExposure as number);
const hourBg = (page: Page) => page.evaluate(() => (window as any).__dev.scene.background.getHex() as number);

test('하루 시간대: 주소 ?time= 으로 고정, 버튼으로 넘기기, 시간 흐름', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // 낮(기본 13시)과 한밤(?time=midnight)은 빛과 배경이 다르다
  await page.goto('/?q=low');
  await page.waitForFunction(() => ((window as any).__game?.frames ?? 0) > 10);
  let s = await state(page);
  expect(s.look).toBe('day');
  expect(s.hour).toBe(13);
  const dayExp = await exposure(page), dayBg = await hourBg(page);

  await page.goto('/?q=low&time=midnight');
  await page.waitForFunction(() => ((window as any).__game?.frames ?? 0) > 10);
  s = await state(page);
  expect(s.look).toBe('midnight');
  expect(s.hour).toBe(1.5);
  expect(await exposure(page)).toBeGreaterThan(dayExp);
  expect(await hourBg(page)).not.toBe(dayBg);
  await expect(page.locator('#clock')).toContainText('01:30');

  // 숫자 시각도 받는다 (예전 ?look= 도 받는다)
  await page.goto('/?q=low&time=19');
  await page.waitForFunction(() => ((window as any).__game?.frames ?? 0) > 10);
  expect((await state(page)).hour).toBe(19);
  await page.goto('/?q=low&look=dusk');
  await page.waitForFunction(() => ((window as any).__game?.frames ?? 0) > 10);
  expect((await state(page)).look).toBe('dusk');

  // 시간대 버튼: 해 질 녘(18.5) → 밤(21.5)
  await page.click('#btn-time');
  await page.waitForTimeout(300);
  expect((await state(page)).look).toBe('night');

  // 시간 흐름: 시계를 켜면 시각이 달라진다
  await page.keyboard.press('KeyT');
  const h0 = (await state(page)).hour;
  await page.waitForTimeout(1500);
  const h1 = (await state(page)).hour;
  expect(h1).not.toBe(h0);
  expect((await state(page)).clock).toBeGreaterThan(0);
  await page.keyboard.press('KeyT');
  expect((await state(page)).clock).toBe(0);
  expect(errors).toEqual([]);
});

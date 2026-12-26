import { expect, test } from '@playwright/test';

test('죽으면 삶이 잠기고 되감기며, 새로 고침해도 되살릴 수 없다', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?q=low');
  await page.waitForFunction(() => ((window as any).__game?.frames ?? 0) > 10);
  await page.evaluate(() => (window as any).__dev.setPlayer(10, 30, 0));
  await page.keyboard.press('KeyK');
  await expect(page.locator('#toast')).toHaveText('저장했습니다');

  await page.evaluate(() => (window as any).__dev.die('test', 'tutorial'));
  await expect(page.locator('#toast')).toHaveText('쓰러졌습니다. 목숨은 줄지 않습니다');
  expect(await page.evaluate(() => (window as any).__dev.run().livesLeft)).toBe(3);

  await page.evaluate(() => (window as any).__dev.die());
  await expect(page.locator('#toast')).toContainText('2번째 삶, 남은 목숨 2');

  await page.reload();
  await page.waitForFunction(() => ((window as any).__game?.frames ?? 0) > 10);
  await page.keyboard.press('KeyL');
  await expect(page.locator('#toast')).toHaveText('불러왔습니다');
  const s = await page.evaluate(() => ({ run: (window as any).__dev.run(), player: (window as any).__game.player }));
  expect(s.run.life).toBe(2);
  expect(s.run.lives[0].sealed).toBe(true);
  expect(s.player.x).toBeCloseTo(0, 1); // 죽기 전 자리(10, 30)가 아니라 요람의 날
  expect(s.player.z).toBeCloseTo(2, 1);

  await page.evaluate(() => { (window as any).__dev.die(); (window as any).__dev.die(); });
  await expect(page.locator('#toast')).toContainText('엔딩');
  await page.keyboard.press('KeyK');
  await expect(page.locator('#toast')).toHaveText('끝난 판에는 저장할 수 없습니다');
  expect(errors).toEqual([]);
});

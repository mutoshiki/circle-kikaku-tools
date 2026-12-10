import { test, expect } from '@playwright/test';
import { createNormalLotteryRoom } from '../helpers/normal-lottery-room.mjs';
function shot(page, testInfo, number, name) {
  return page.mouse.move(1, 1).then(() => page.screenshot({
    path: testInfo.outputPath(`${String(number).padStart(2, '0')}-${name}.png`),
  }));
}
test('capture form-linked and registration UI states', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const viewports = testInfo.project.name.includes('mobile')
    ? [['mobile', { width: 390, height: 844 }]]
    : [['desktop', { width: 1440, height: 1000 }]];
  for (const [viewportName, viewport] of viewports) {
    await page.setViewportSize(viewport);
    const room = `UI-AUDIT-FORM-${viewportName}`;
    const initial = createNormalLotteryRoom({ cars: 4, extraApplicants: 1 });
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
      key: `sanpo-react:v1:${room}:room`, value: initial,
    });
    await page.goto(`/?room=${room}`);
    await page.getByRole('tab', { name: '参加者', exact: true }).click();
    await page.getByRole('button', { name: '参加者を追加', exact: true }).click();
    await shot(page, testInfo, 37, 'participant-registration-modal');
    await page.getByRole('radio', { name: '回答表を貼り付け', exact: true }).check({ force: true });
    await page.getByRole('button', { name: '貼り付け方を見る', exact: true }).click();
    await page.waitForTimeout(500);
    await shot(page, testInfo, 38, 'participant-registration-help-expanded');
    await page.getByRole('button', { name: 'キャンセル', exact: true }).click();

    await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
    await page.getByRole('button', { name: '抽選する', exact: true }).click();
    await expect(page.getByRole('region', { name: '抽選結果' }).locator('.lottery-result-row')).toHaveCount(20);
    await shot(page, testInfo, 39, 'form-linked-lottery-results-before-confirm');
    await page.getByRole('button', { name: 'この20人で確定', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('tab', { name: '参加者', exact: true }).click();
    await shot(page, testInfo, 40, 'form-linked-participants-confirmed');
    const guidance = page.getByRole('button', { name: '発表文を作成', exact: true });
    if (await guidance.count()) {
      await guidance.click();
      await shot(page, testInfo, 41, 'guidance-modal');
      const guidanceDialog = page.getByRole('dialog', { name: '参加者発表文を作成' });
      await guidanceDialog.getByRole('button', { name: '閉じる', exact: true }).last().click();
    }
    const handoff = page.getByRole('button', { name: '学務書類用CSVを作成', exact: true });
    if (await handoff.count()) await shot(page, testInfo, 42, 'handoff-disabled-state');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

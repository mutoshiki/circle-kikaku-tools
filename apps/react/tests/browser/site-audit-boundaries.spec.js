import { test, expect } from '@playwright/test';
import { fixture } from '../reference.mjs';

test('participant name tap stays separate from the right-edge action menu on mobile', async ({ page }) => {
  await page.addInitScript(room => localStorage.setItem('sanpo-react:v1:AUDIT-ROW-HIT:room', JSON.stringify(room)), fixture);
  await page.goto('/?room=AUDIT-ROW-HIT&view=participants');
  const row = page.locator('.participant-row').filter({ hasText: '仮参加者A' }).first();
  const name = row.locator('.participant-row-title > span').first();
  const nameBounds = await name.boundingBox();
  await page.mouse.click(nameBounds.x + 2, nameBounds.y + nameBounds.height / 2);
  await expect(page.getByRole('menuitem', { name: '編集', exact: true })).toHaveCount(0);
  await row.getByRole('button', { name: '仮参加者Aの操作' }).click();
  await expect(page.getByRole('menuitem', { name: '編集', exact: true })).toBeVisible();
});

test('participant actions reflow and duplicate-name fields remain usable in both themes', async ({ page }) => {
  await page.addInitScript(room => localStorage.setItem('sanpo-react:v1:AUDIT-BOUNDS:room', JSON.stringify(room)), fixture);
  await page.goto('/?room=AUDIT-BOUNDS&view=participants');
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: '参加者を追加', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '参加者を登録', exact: true });
    await dialog.getByRole('radio', { name: '回答表を貼り付け', exact: true }).check({ force: true });
    await dialog.getByRole('textbox', { name: '回答表', exact: true }).fill('名前\t学年\n同じ名前\t2\n同じ名前\t3');
    const nameField = dialog.getByLabel('2行目の表示名', { exact: true });
    await expect(nameField).toBeVisible();
    const geometry = await dialog.evaluate(element => {
      const footer = element.querySelector('.cds--modal-footer').getBoundingClientRect();
      const input = element.querySelector('#registration-display-name-2');
      return { footerBottom: footer.bottom, height: innerHeight, fontSize: parseFloat(getComputedStyle(input).fontSize), overflow: document.documentElement.scrollWidth > innerWidth };
    });
    expect(geometry.footerBottom).toBeLessThanOrEqual(geometry.height + 1);
    expect(geometry.fontSize).toBeGreaterThanOrEqual(14);
    expect(geometry.overflow).toBe(false);
    await nameField.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: '参加者を追加', exact: true })).toBeFocused();
  }
});

test('alias cancel restores focus and a failed save keeps the entered alias', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('sanpokai_portal_project_history_v1', JSON.stringify({ version: 1, projects: [{ roomId: 'ALIAS-ERROR', name: '確認企画' }] })));
  await page.goto('/');
  const launcher = page.getByRole('button', { name: '確認企画（ALIAS-ERROR）の別名を編集', exact: true });
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'この端末での別名', exact: true });
  const input = dialog.getByLabel('別名', { exact: true });
  expect(await input.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(14);
  await input.fill('保存前の別名');
  await input.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(launcher).toBeFocused();
  await launcher.click();
  await expect(input).toHaveValue('');
  await input.fill('保存したい別名');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('sanpo-react:project-alias:v1:')) throw new DOMException('full', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByText(/別名を保存できませんでした/)).toBeVisible();
  await expect(input).toHaveValue('保存したい別名');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

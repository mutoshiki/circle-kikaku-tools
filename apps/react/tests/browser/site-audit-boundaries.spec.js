import { test, expect } from '@playwright/test';
import { fixture } from '../reference.mjs';

test('participant name tap stays separate from the right-edge action menu on mobile', async ({ page }) => {
  const confirmed = structuredClone(fixture);
  confirmed.meta.participantSelectionConfirmed = true;
  confirmed.meta.applicantParticipantIds = { 'fixture-response-a': 'p_1xeyc8h' };
  await page.addInitScript(room => localStorage.setItem('sanpo-react:v1:AUDIT-ROW-HIT:room', JSON.stringify(room)), confirmed);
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

test('project list keeps long names and its only row action readable in both themes', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sanpokai_portal_project_history_v1', JSON.stringify({ version: 1, projects: [
    { roomId: 'LONG', name: '長い企画名の表示と開くボタンが重ならないことを確認する山歩き合宿企画' },
    { roomId: 'SHORT', name: '山歩き合宿（下見）' },
  ] })));
  await page.goto('/');
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    const geometry = await page.locator('.project-list-item').evaluateAll(rows => rows.map(row => {
      const title = row.querySelector('strong');
      const action = row.querySelector('a');
      const text = title.getBoundingClientRect();
      const button = action.getBoundingClientRect();
      const style = getComputedStyle(title);
      return { separated: text.right <= button.left, buttonWidth: button.width, buttonHeight: button.height, fontSize: style.fontSize, lineHeight: style.lineHeight, weight: style.fontWeight, spacing: style.letterSpacing };
    }));
    for (const row of geometry) {
      expect(row.separated).toBe(true);
      expect(row.buttonWidth).toBeGreaterThanOrEqual(44);
      expect(row.buttonHeight).toBeGreaterThanOrEqual(40);
      expect(row.fontSize).toBe('14px');
      expect(parseFloat(row.lineHeight)).toBeCloseTo(18, 2);
      expect(row.weight).toBe('400');
      expect(row.spacing).not.toBe('');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole('link', { name: /を開く（別タブ）/ })).toHaveCount(2);
  }
});

import { isToolUnderMaintenance } from '../../src/services/project-workspace.js';
import { test, expect } from '@playwright/test';
import { fixture } from '../reference.mjs';
import { createAllocatedNormalLotteryRoom } from '../helpers/normal-lottery-room.mjs';

async function expectTextStyle(locator, { fontSize, fontWeight, lineHeight }) {
  const style = await locator.evaluate(element => {
    const computed = getComputedStyle(element);
    return [computed.fontSize, computed.fontWeight, Number.parseFloat(computed.lineHeight)];
  });
  expect(style.slice(0, 2)).toEqual([fontSize, fontWeight]);
  expect(style[2]).toBeCloseTo(lineHeight, 2);
}

const roomId = 'PARTICIPANT-RC';
const storageKey = `sanpo-react:v1:${roomId}:room`;
function confirmedFixture() {
  const room = structuredClone(fixture);
  room.meta.participantSelectionConfirmed = true;
  return room;
}

async function saved(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
}

test('participant summaries, names and follow-up actions use shared hierarchy', async ({ page }) => {
  await page.addInitScript(({ key, room }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(room));
  }, { key: storageKey, room: confirmedFixture() });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?room=${roomId}`);
  await page.getByRole('tab', { name: '参加者', exact: true }).click();

  const summary = page.locator('.participants-page > .section-heading h2');
  await expect(summary).toBeVisible();
  await expectTextStyle(summary, { fontSize: '14px', fontWeight: '400', lineHeight: 20 });
  expect(await summary.locator('strong').count()).toBe(0);

  const followUp = page.locator('.participants-post-confirm');
  await expect(followUp).toBeVisible();
  for (const heading of [followUp.locator('h2'), followUp.locator('h3').first()]) {
    await expectTextStyle(heading, { fontSize: '16px', fontWeight: '600', lineHeight: 22 });
  }
  const task = followUp.locator('.participants-post-confirm__item').filter({ has: page.getByRole('heading', { name: '参加者発表', exact: true }) });
  expect(await task.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  const action = task.getByRole('button', { name: '発表文を作成', exact: true });
  await expect(action).toBeVisible();
  expect((await action.boundingBox()).width).toBeLessThan((await task.boundingBox()).width);
  expect((await action.boundingBox()).height).toBeGreaterThanOrEqual(40);

  const firstName = page.locator('.participant-row-title > span').first();
  await expect(firstName).toBeVisible();
  await expectTextStyle(firstName, { fontSize: '14px', fontWeight: '400', lineHeight: 20 });
  expect(await page.locator('.participant-row-title > strong').count()).toBe(0);
});

test('manual rosters have individual actions without selection controls', async ({ page }) => {
  const initial = structuredClone(fixture); delete initial.meta.applicationSync;
  await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key: storageKey, room: initial });
  await page.goto(`/?room=${roomId}&view=participants`);
  await expect(page.locator('.participant-row').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '参加者を選び直す', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '参加者を抽選', exact: true })).toHaveCount(0);
  await expect(page.locator('.participant-list input[type="checkbox"]')).toHaveCount(0);
  await page.locator('.participant-row').first().getByRole('button').click();
  await expect(page.getByRole('menuitem', { name: '編集', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: '削除', exact: true })).toBeVisible();
});

test('form applicants can be drawn and confirmed while deletion remains persistent', async ({ page }) => {
  await page.addInitScript(({ key, room }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(room)); }, { key: storageKey, room: confirmedFixture() });
  await page.goto(`/?room=${roomId}&view=participants`);
  await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
  if (isToolUnderMaintenance('submission-documents')) {
    await expect(page.getByRole('button', { name: '引き継ぎデータを作成', exact: true })).toHaveCount(0);
  } else {
    await expect(page.getByRole('button', { name: '引き継ぎデータを作成', exact: true })).toBeDisabled();
  }
  await page.getByRole('button', { name: 'もう一度抽選', exact: true }).click();
  await page.getByLabel('参加人数', { exact: true }).fill('7');
  await page.getByRole('button', { name: '抽選する', exact: true }).click();
  await expect(page.getByRole('region', { name: '抽選結果' }).getByText('仮参加者G', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /この\d+人で確定/, exact: true }).click();
  await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
  const before = await saved(page);
  const id = before.meta.applicantParticipantIds['fixture-response-g'];
  expect(before.participants[id].name).toBe('仮参加者G');
  await page.getByRole('button', { name: '仮参加者Gの操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '削除', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '参加者を削除', exact: true }).click();
  await page.reload();
  const after = await saved(page);
  expect(after.participants[id]).toBeUndefined();
  expect(after.participantTombstones[id]).toBeTruthy();
});

test('legacy confirmed rosters retain announcement and CSV actions without reconfirming', async ({ page }, testInfo) => {
  if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
  const roomId = 'LEGACY-CONFIRMED-POST-SELECTION';
  const room = createAllocatedNormalLotteryRoom({ cars: 4 });
  delete room.meta.participantSelectionConfirmed;
  const handoffToken = `h_${'c'.repeat(48)}`;
  await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key: `sanpo-react:v1:${roomId}:room`, room });
  await page.goto(`/?room=${roomId}&view=participants&handoff=${handoffToken}`);
  await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '発表文を作成', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '発表文を作成', exact: true }).click();
  const announcement = page.getByRole('dialog', { name: '参加者発表文を作成', exact: true });
  await expect(announcement.getByRole('textbox', { name: '発表文', exact: true })).toHaveValue(/参加者は20人です。/);
  await announcement.getByRole('button', { name: '閉じる', exact: true }).last().click();
  const csv = page.getByRole('button', { name: '引き継ぎデータを作成', exact: true });
  if (isToolUnderMaintenance('submission-documents')) {
    await expect(csv).toHaveCount(0);
    const handoff = page.locator('.participants-post-confirm__item').filter({ hasText: '書類用の引き継ぎ' });
    await expect(handoff).toContainText('改修中');
    return;
  }
  await expect(csv).toBeEnabled();
  await csv.click();
  await expect(page.getByRole('dialog', { name: '書類作成用の引き継ぎデータ', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).not.toContainText('参加者を確定してください');
});

test('participant list shows assigned driver role and participant editor can toggle it', async ({ page }) => {
  const roomId = `PARTICIPANT-DRIVER-ROLE-${Date.now()}`;
  await page.goto(`/?room=${roomId}&view=participants`);
  await page.getByRole('button', { name: '参加者を追加', exact: true }).click();
  const registration = page.getByRole('dialog', { name: '参加者を登録' });
  await registration.getByRole('textbox', { name: '参加者の名前', exact: true }).fill('運転手属性 確認');
  await registration.getByText('学年・車出しを設定（任意）', { exact: true }).click();
  const registrationDriver = registration.getByRole('checkbox', { name: '運転手属性 確認を車出しに指定', exact: true });
  await registrationDriver.focus();
  await registrationDriver.press('Space');
  await expect(registrationDriver).toBeChecked();
  await registration.getByRole('button', { name: '参加者を登録', exact: true }).click();

  const row = page.locator('.participant-row').filter({ hasText: '運転手属性 確認' });
  await expect(row.getByText('運転手', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: '運転手属性 確認の操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '編集', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '参加者を編集' });
  const organizer = editor.getByRole('checkbox', { name: '企画者（抽選で必ず参加）', exact: true });
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await expect(organizer).toBeVisible();
    const layout = await editor.evaluate(dialog => {
      const label = dialog.querySelector('label[for="participant-edit-organizer"]');
      const rect = label.getBoundingClientRect();
      return { fontSize: getComputedStyle(label).fontSize, left: rect.left, right: rect.right, dialogRight: dialog.getBoundingClientRect().right, dialogOverflow: dialog.scrollWidth > dialog.clientWidth };
    });
    expect(layout.fontSize).toMatch(/^\d+(\.\d+)?px$/);
    expect(layout.left).toBeGreaterThanOrEqual(0);
    expect(layout.right).toBeLessThanOrEqual(layout.dialogRight + 1);
    expect(layout.dialogOverflow).toBe(false);
  }
  await organizer.focus();
  await organizer.press('Space');
  await expect(organizer).toBeChecked();
  const driver = editor.getByRole('checkbox', { name: '運転手', exact: true });
  await expect(driver).toBeChecked();
  await driver.focus();
  await driver.press('Space');
  await expect(driver).not.toBeChecked();
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(row.getByText('運転手', { exact: true })).toHaveCount(0);
  await expect(row.getByText('企画者', { exact: true })).toBeVisible();

  await row.getByRole('button', { name: '運転手属性 確認の操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '編集', exact: true }).click();
  const secondEditor = page.getByRole('dialog', { name: '参加者を編集' });
  const secondOrganizer = secondEditor.getByRole('checkbox', { name: '企画者（抽選で必ず参加）', exact: true });
  await expect(secondOrganizer).toBeChecked();
  await secondOrganizer.focus();
  await secondOrganizer.press('Space');
  await expect(secondOrganizer).not.toBeChecked();
  const secondDriver = secondEditor.getByRole('checkbox', { name: '運転手', exact: true });
  await secondDriver.focus();
  await secondDriver.press('Space');
  await expect(secondDriver).toBeChecked();
  await secondEditor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(row.getByText('運転手', { exact: true })).toBeVisible();
  await expect(row.getByText('企画者', { exact: true })).toHaveCount(0);
  await page.reload();
  await page.getByRole('tab', { name: '参加者', exact: true }).click();
  const reloadedRow = page.locator('.participant-row').filter({ hasText: '運転手属性 確認' });
  await expect(reloadedRow.getByText('運転手', { exact: true })).toBeVisible();
  await expect(reloadedRow.getByText('企画者', { exact: true })).toHaveCount(0);
});

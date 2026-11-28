import { test, expect } from '@playwright/test';
import { fixture } from '../reference.mjs';

test('a populated manual roster can register another participant', async ({ page }) => {
  const room = structuredClone(fixture);
  delete room.meta.applicationSync;
  await page.addInitScript(room => localStorage.setItem('sanpo-react:v1:AUDIT-ADD:room', JSON.stringify(room)), room);
  await page.goto('/?room=AUDIT-ADD&view=participants');
  await page.getByRole('button', { name: '参加者を追加', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '参加者を登録', exact: true });
  await dialog.getByLabel('参加者の名前', { exact: true }).fill('追加参加者');
  await dialog.getByRole('button', { name: '参加者を登録', exact: true }).click();
  await expect(page.getByText('追加参加者', { exact: true })).toBeVisible();
});

test('confirmed roster hides unselected applicants until selection is reopened', async ({ page }) => {
  const confirmedRoom = structuredClone(fixture);
  confirmedRoom.meta.participantSelectionConfirmed = true;
  await page.addInitScript(room => localStorage.setItem('sanpo-react:v1:AUDIT-ROSTER:room', JSON.stringify(room)), confirmedRoom);
  await page.goto('/?room=AUDIT-ROSTER&view=participants');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByText('仮参加者G', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '参加者を選び直す', exact: true }).click();
  await expect(page.getByText('仮参加者G', { exact: true })).toBeVisible();
});

test('an unchanged applicant selection can be explicitly confirmed and persists after reload', async ({ page }) => {
  const room = structuredClone(fixture);
  room.meta.participantSelectionConfirmed = false;
  await page.addInitScript(initial => {
    const key = 'sanpo-react:v1:AUDIT-CONFIRM:room';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(initial));
  }, room);
  await page.goto('/?room=AUDIT-CONFIRM&view=participants');
  await expect(page.getByText('仮参加者G', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '参加者を確定', exact: true }).click();
  await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sanpo-react:v1:AUDIT-CONFIRM:room')).meta.participantSelectionConfirmed)).toBe(true);
  await page.reload();
  await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
  await expect(page.getByText('仮参加者G', { exact: true })).toHaveCount(0);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sanpo-react:v1:AUDIT-CONFIRM:room')));
  expect(stored.meta.participantSelectionConfirmed).toBe(true);
});

test('vehicle payout records persist through reload independently of collection', async ({ page }) => {
  const initial = structuredClone(fixture);
  initial.settlement.driverPaid = {};
  initial.settlement.paid = {};
  await page.addInitScript(room => {
    const key = 'sanpo-react:v1:AUDIT-PAYOUT:room';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(room));
  }, initial);
  await page.goto('/?room=AUDIT-PAYOUT&view=seisan');
  const checkbox = page.getByRole('checkbox', { name: '仮参加者A車への支払いを記録', exact: true });
  await expect(checkbox).not.toBeChecked();
  await page.getByText('仮参加者A車への支払いを記録', { exact: true }).click();
  await expect(checkbox).toBeChecked();
  await page.reload();
  await expect(checkbox).toBeChecked();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sanpo-react:v1:AUDIT-PAYOUT:room')).settlement);
  expect(Object.values(stored.driverPaidByParticipantId)).toContain(true);
  expect(Object.values(stored.paidByParticipantId)).not.toContain(true);
  await page.getByText('仮参加者A車への支払いを記録', { exact: true }).click();
  await expect(checkbox).not.toBeChecked();
  await page.reload();
  await expect(checkbox).not.toBeChecked();
});

test('project aliases distinguish identical names and remain local after reload', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'sanpokai_portal_project_history_v1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, projects: [
      { roomId: 'AUDIT-ONE', name: '同名企画' }, { roomId: 'AUDIT-TWO', name: '同名企画' },
    ] }));
  });
  await page.goto('/');
  await page.getByRole('button', { name: '同名企画（AUDIT-ONE）の別名を編集', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'この端末での別名', exact: true });
  await expect(dialog.getByLabel('別名', { exact: true })).toBeFocused();
  await dialog.getByLabel('別名', { exact: true }).fill('11月の企画');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('link', { name: /11月の企画/ })).toHaveCount(1);
  await expect(page.getByRole('link', { name: '同名企画を別タブで開く', exact: true })).toHaveAttribute('href', /room=AUDIT-TWO/);
});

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
  await page.getByRole('button', { name: 'もう一度抽選', exact: true }).click();
  await page.getByRole('button', { name: '抽選条件を変更', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: '仮参加者Gを固定', exact: true })).toBeVisible();
});

test('an unchanged applicant selection can be explicitly confirmed and persists after reload', async ({ page }) => {
  const room = structuredClone(fixture);
  room.meta.participantSelectionConfirmed = false;
  room.meta.applicantParticipantIds = { 'fixture-response-a': 'p_1xeyc8h' };
  await page.addInitScript(initial => {
    const key = 'sanpo-react:v1:AUDIT-CONFIRM:room';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(initial));
  }, room);
  await page.goto('/?room=AUDIT-CONFIRM&view=participants');
  await expect(page.getByText('仮参加者G', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
  await page.getByLabel('参加人数', { exact: true }).fill('6');
  await page.getByRole('button', { name: '抽選条件を変更', exact: true }).click();
  await page.getByRole('button', { name: '自分で選ぶ', exact: true }).click();
  await page.getByRole('button', { name: /この\d+人で確定/, exact: true }).click();
  await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sanpo-react:v1:AUDIT-CONFIRM:room')).meta.participantSelectionConfirmed)).toBe(true);
  await page.reload();
  await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
});

test('vehicle payout records persist through reload independently of collection', async ({ page }) => {const initial=structuredClone(fixture);initial.settlement.driverPaid={};initial.settlement.paid={};await page.addInitScript(room=>{const key='sanpo-react:v1:AUDIT-PAYOUT:room';if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(room));},initial);await page.goto('/?room=AUDIT-PAYOUT&view=seisan');const car=page.locator('.settlement-car').first();await car.getByRole('button',{name:'支払いを記録',exact:true}).click();await page.reload();await expect(car.getByText(/受け渡し済み/)).toBeVisible();const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('sanpo-react:v1:AUDIT-PAYOUT:room')).settlement);expect(Object.values(stored.driverPaidByParticipantId)).toContain(true);expect(Object.values(stored.paidByParticipantId)).not.toContain(true);expect(Object.keys(stored.transferAccounts)).toHaveLength(1);await car.locator('.settlement-car-toggle').click();await car.getByRole('button',{name:'受け渡し履歴を確認'}).click();await page.getByRole('dialog',{name:/受け渡し記録/}).getByRole('button',{name:/の記録を取り消す/}).click();await page.reload();await expect(car.getByRole('button',{name:'支払いを記録',exact:true})).toBeVisible();});

test('duplicate project names are numbered only in the list and open the matching project', async ({ page, context }) => {
  const projects = [
    { roomId: 'AUDIT-TWO', name: '同名企画', lastOpenedAt: 2000 },
    { roomId: 'AUDIT-ONE', name: '同名企画', lastOpenedAt: 1000 },
    { roomId: 'UNIQUE', name: '山歩き合宿（下見）' },
  ];
  await page.addInitScript(projects => {
    const key = 'sanpokai_portal_project_history_v1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, projects }));
    localStorage.setItem('sanpo-react:project-alias:v1:AUDIT-ONE', '古い別名');
  }, projects);
  await page.goto('/');
  await expect(page.getByText('別名を編集', { exact: true })).toHaveCount(0);
  await expect(page.getByText('古い別名', { exact: true })).toHaveCount(0);
  await expect(page.getByText('山歩き合宿（下見）', { exact: true })).toBeVisible();
  const open = page.getByRole('link', { name: '同名企画（1）を開く（別タブ）', exact: true });
  await expect(open).toHaveText('開く');
  await expect(open).toHaveAttribute('href', /room=AUDIT-ONE/);
  await expect(page.getByRole('link', { name: '同名企画（2）を開く（別タブ）', exact: true })).toHaveAttribute('href', /room=AUDIT-TWO/);
  const popupPromise = context.waitForEvent('page');
  await open.focus();
  await page.keyboard.press('Enter');
  const popup = await popupPromise;
  await popup.waitForURL(/room=AUDIT-ONE/);
  await popup.close();
  await page.evaluate(projects => localStorage.setItem('sanpokai_portal_project_history_v1', JSON.stringify({ version: 1, projects: projects.map(p => ({ ...p, lastOpenedAt: p.roomId === 'AUDIT-ONE' ? 3000 : p.lastOpenedAt })) })), projects);
  await page.reload();
  await expect(open).toHaveAttribute('href', /room=AUDIT-ONE/);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sanpokai_portal_project_history_v1')));
  expect(stored.projects.filter(p => p.roomId.startsWith('AUDIT')).map(p => p.name)).toEqual(['同名企画', '同名企画']);
});

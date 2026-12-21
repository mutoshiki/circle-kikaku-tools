import { test, expect } from '@playwright/test';
import { collectionDialog } from './transfer-actions.js';

const projectNav = page => page.getByRole('navigation', { name: '企画内の移動', exact: true });
const settlementNav = page => page.getByRole('navigation', { name: '精算の作業', exact: true });
const openTask = (page, label) => settlementNav(page).getByText(label, { exact: true }).click();
const funding = page => page.locator('#settlement-funding');
const closeCollection = page => collectionDialog(page).getByRole('button', { name: '閉じる', exact: true }).last().click();

test('the same navigation opens project tools directly and supports returning', async ({ page }) => {
  await page.goto('/?debugStage=hike:confirmed');
  const nav = projectNav(page);
  const destinations = ['企画ホームへ', '応募フォーム', '参加者', '車割', '班割', '登山計画書', '学務の引き継ぎ', '精算'];
  await expect(nav.getByRole('link')).toHaveText(destinations);
  await nav.getByRole('link', { name: '班割', exact: true }).click();
  await expect(page).toHaveURL(/[?&]view=team/);
  await expect(nav.getByRole('link')).toHaveText(destinations);
  await nav.getByRole('link', { name: '精算', exact: true }).click();
  await expect(page).toHaveURL(/[?&]view=seisan/);
  await expect(nav.getByRole('link')).toHaveText(destinations);
  await page.goBack();
  await expect(page).toHaveURL(/[?&]view=team/);
  await nav.getByRole('link', { name: '企画ホームへ', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: /黒斑山登山/ })).toBeVisible();

  for (const type of ['ski', 'outing']) {
    await page.goto(`/?debugStage=${type}:new`);
    await expect(nav.getByRole('link')).toHaveText(['企画ホームへ', '応募フォーム', '参加者', '車割', '精算']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  }
});

test('driver payments can be recorded before the club money arrives', async ({ page }) => {
  await page.goto('/?debugStage=ski:funding');
  const nav = projectNav(page);
  await nav.getByRole('link', { name: '精算', exact: true }).click();
  await openTask(page, '部費');
  await expect(funding(page).getByRole('status')).toContainText('受け取り待ち');
  await openTask(page, '運転手への支払い');
  const payout = page.getByRole('button', { name: '支払いを記録', exact: true });
  await expect(payout.first()).toBeEnabled();
  while (await payout.count()) await payout.first().click();

  const settlement = page.getByRole('region', { name: '精算', exact: true });
  await expect(settlement.getByText('精算が完了しました', { exact: true })).toHaveCount(0);
  await nav.getByRole('link', { name: '企画ホームへ', exact: true }).click();
  await expect(page.getByRole('region', { name: '今やること' })).toContainText('部費の受け取り待ち');
  await page.reload();
  await nav.getByRole('link', { name: '精算', exact: true }).click();
  await openTask(page, '運転手への支払い');
  expect(await page.locator('.settlement-transfer-summary').getByText(/受け渡し済み/).count()).toBeGreaterThan(0);
  await expect(payout).toHaveCount(0);

  await openTask(page, '部費');
  await funding(page).getByRole('button', { name: '部費を受け取った', exact: true }).click();
  await funding(page).getByRole('textbox', { name: 'これまでに受け取った部費の合計（円）' }).fill('1200');
  await funding(page).getByRole('button', { name: '受取額を保存', exact: true }).click();
  await expect(settlement.getByText('精算が完了しました', { exact: true })).toBeVisible();
});

test('changing costs leaves actual collections and their history intact', async ({ page }) => {
  await page.goto('/?debugStage=ski:funding');
  const nav = projectNav(page);
  await nav.getByRole('link', { name: '精算', exact: true }).click();
  await openTask(page, '集金・返金');
  const collection = collectionDialog(page);
  await expect(collection).toBeVisible();
  const readRow = collection.locator('.settlement-collection-row').filter({ hasText: '受け渡し済み' }).first();
  const name = (await readRow.locator('strong').first().innerText()).trim();
  const row = collection.locator('.settlement-collection-row').filter({ has: page.getByText(name, { exact: true }) });
  const actual = (await row.getByText(/受け渡し済み ¥/).innerText()).trim();
  await closeCollection(page);

  await openTask(page, '車の費用');
  await page.locator('.settlement-car-toggle').first().click();
  await page.getByRole('button', { name: /の費用を編集$/ }).first().click();
  const expense = page.getByRole('dialog');
  await expense.getByRole('button', { name: /の計算条件を編集/ }).click();
  await expense.getByLabel('移動距離（km）').fill('1000');
  await expense.getByRole('button', { name: '保存', exact: true }).click();
  await expense.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();

  await openTask(page, '金額の確認');
  await expect(page.getByRole('button', { name: '費用と精算額を確認した', exact: true })).toBeVisible();
  await openTask(page, '集金・返金');
  await expect(collection.getByRole('tab', { name: /^未精算（/ })).toHaveAttribute('aria-selected', 'true');
  await collection.getByRole('tab', { name: 'すべて', exact: true }).click();
  await expect(row.getByText(actual, { exact: true })).toBeVisible();
  await row.getByRole('button', { name: '受け渡し記録を確認', exact: true }).click();
  const transfer = page.getByRole('dialog', { name: `${name}の受け渡し記録`, exact: true });
  await expect(transfer.getByRole('region', { name: '受け渡し履歴' })).toContainText(actual.replace('受け渡し済み ', ''));
  await expect(transfer.getByText(/新しい受け渡しを記録する前に/)).toBeVisible();
  await transfer.getByRole('button', { name: '閉じる', exact: true }).last().click();
  await closeCollection(page);
  await page.reload();
  await openTask(page, '集金・返金');
  await collection.getByRole('tab', { name: 'すべて', exact: true }).click();
  await expect(row.getByText(actual, { exact: true })).toBeVisible();
});

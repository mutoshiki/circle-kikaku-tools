import { test, expect } from '@playwright/test';
import { collectionDialog } from './transfer-actions.js';

const projectNav = page => page.getByRole('navigation', { name: '企画内の移動', exact: true });
const settlementNav = page => page.getByRole('navigation', { name: '精算の作業', exact: true });
const openTask = (page, label) => settlementNav(page).getByRole('tab', { name: label, exact: true }).click();
async function openSettlement(page) {
  const homeLink = page.getByRole('region', { name: '機能' }).getByRole('button', { name: '精算', exact: true });
  if (await homeLink.isVisible()) await homeLink.click();
  else { await projectNav(page).getByRole('link', { name: '企画ホームへ', exact: true }).click(); await homeLink.click(); }
}
const funding = page => page.locator('#settlement-funding');
const closeCollection = page => collectionDialog(page).getByRole('button', { name: '閉じる', exact: true }).last().click();

test('the same navigation opens project tools directly and supports returning', async ({ page }) => {
  await page.goto('/?debugStage=hike:confirmed');
  const nav = projectNav(page);
  await expect(nav).toHaveCount(0);
  await page.getByRole('region', { name: '機能' }).getByRole('button', { name: '車割', exact: true }).click();
  await nav.getByRole('link', { name: '企画ホームへ', exact: true }).click();
  await page.getByRole('region', { name: '機能' }).getByRole('button', { name: '班割', exact: true }).click();
  await expect(page).toHaveURL(/[?&]view=team/);
  await expect(nav.getByRole('link')).toHaveText(['企画ホームへ']);
  await openSettlement(page);
  await expect(page).toHaveURL(/[?&]view=seisan/);
  await page.goBack();
  await expect(nav).toHaveCount(0);
  await page.goForward();
  await nav.getByRole('link', { name: '企画ホームへ', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: '企画ホーム' })).toBeVisible();
  await expect(page.getByRole('banner')).toContainText('黒斑山登山');
});

test('driver payments can be recorded before the club money arrives', async ({ page }) => {
  await page.goto('/?debugStage=ski:funding');
  const nav = projectNav(page);
  await openSettlement(page);
  await openTask(page, '部費');
  await expect(funding(page).getByRole('status')).toContainText('受け取り待ち');
  await openTask(page, '支払い');
  const payout = page.getByRole('button', { name: '支払いを記録', exact: true });
  await expect(payout.first()).toBeEnabled();
  while (await payout.count()) await payout.first().click();

  const settlement = page.getByRole('region', { name: '精算', exact: true });
  await expect(settlement.getByText('精算が完了しました', { exact: true })).toHaveCount(0);
  await nav.getByRole('link', { name: '企画ホームへ', exact: true }).click();
  await expect(page.getByRole('region', { name: '今できる作業' })).toContainText('部費の受け取り待ち');
  await page.reload();
  await openSettlement(page);
  await openTask(page, '支払い');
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
  await openSettlement(page);
  await openTask(page, '集金・返金');
  await page.getByRole('button', { name: '集金を記録する', exact: true }).click();
  const collection = collectionDialog(page);
  await expect(collection).toBeVisible();
  const readRow = collection.locator('.settlement-collection-row').filter({ hasText: '受け渡し済み' }).first();
  const name = (await readRow.locator('strong').first().innerText()).trim();
  const row = collection.locator('.settlement-collection-row').filter({ has: page.getByText(name, { exact: true }) });
  const actual = (await row.getByText(/受け渡し済み ¥/).innerText()).trim();
  await closeCollection(page);

  await openTask(page, '車の費用');
  await page.getByRole('button', { name: /の費用を編集$/ }).first().click();
  const expense = page.getByRole('dialog');
  await expense.getByRole('button', { name: /の計算条件を編集/ }).click();
  await expense.getByLabel('移動距離（km）').fill('1000');
  await expense.getByRole('button', { name: '保存', exact: true }).click();
  await expense.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();

  await openTask(page, '車の費用');
  await expect(page.getByRole('button', { name: '費用と精算額を確認した', exact: true })).toBeVisible();
  await openTask(page, '集金・返金');
  await page.getByRole('button', { name: '集金予定額を見る', exact: true }).click();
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
  await page.getByRole('button', { name: '集金予定額を見る', exact: true }).click();
  await collection.getByRole('tab', { name: 'すべて', exact: true }).click();
  await expect(row.getByText(actual, { exact: true })).toBeVisible();
});

test('debug controls stay at the bottom and remain open across switches', async ({ page }) => {
  await page.goto('/?debugStage=ski:new');
  const panel = page.locator('details.project-debug-controls');
  await expect(panel).not.toHaveAttribute('open', '');
  await panel.getByText('デバッグ用の企画・段階を選ぶ', { exact: true }).click();
  await panel.getByLabel('企画の種類').selectOption('hike');
  await expect(panel).toHaveAttribute('open', '');
  await panel.getByLabel('進み具合').selectOption('funding');
  await expect(panel).toHaveAttribute('open', '');
  await expect(page.getByRole('heading', { name: '今できる作業' })).toBeVisible();
  await expect(page.locator('#main-content > :last-child')).toHaveClass('project-debug-controls');
  await openSettlement(page);
  await expect(panel).toHaveAttribute('open', '');
});

test('provisional collections link back to cost approval and suppress the unpaid list copy', async ({ page }) => {
  await page.goto('/?debugStage=ski:expenses');
  const tasks = page.getByRole('region', { name: '今できる作業' });
  await expect(tasks.getByRole('button', { name: '支払い予定額を見る' })).toBeVisible();
  await tasks.getByRole('button', { name: '集金予定額を見る' }).click();
  const collection = collectionDialog(page);
  await expect(collection.getByText('金額は暫定です。車の費用を確認すると集金を記録できます。')).toBeVisible();
  await expect(collection.getByRole('button', { name: '未精算の人の名前をコピー' })).toHaveCount(0);
  await collection.getByRole('button', { name: '費用と精算額の確認へ' }).click();
  await expect(collection).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '精算額の確認', exact: true })).toBeVisible();
});

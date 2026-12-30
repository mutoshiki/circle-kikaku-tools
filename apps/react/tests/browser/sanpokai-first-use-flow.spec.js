import { test, expect } from '@playwright/test';
import { collect, collectionDialog } from './transfer-actions.js';

test('a first-time organizer follows the project home from recruitment to settlement', async ({ page }) => {
  const name = '架空の初めてのスキー企画';
  await page.addInitScript(() => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { async writeText(value) { copied = value; }, async readText() { return copied; } },
    });
  });
  await page.goto('/?screen=create');
  await page.getByRole('textbox', { name: '企画名（任意）' }).fill(name);
  await page.locator('label[for="project-type-ski"]').click();
  await page.getByRole('button', { name: '企画を作成', exact: true }).click();
  await expect(page.getByRole('banner').getByText(name, { exact: true })).toBeVisible();
  const url = new URL(page.url());
  const home = () => page.getByRole('link', { name: '企画ホームへ', exact: true }).click();
  const open = label => page.getByRole('button', { name: label, exact: true }).click();
  const next = label => page.getByRole('region', { name: '今できる作業' })
    .getByRole('button', { name: label, exact: true }).click();

  await next('応募フォームを作る');
  await expect(page.getByRole('form', { name: '応募フォームの作成' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'このプレビューではフォームを作成できません。' })).toBeVisible();
  await expect(page.getByRole('button', { name: '応募フォームを作成', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: '回答表から名前を貼り付ける' })).toBeVisible();

  // Emulate a completed link and incoming answers. Nothing contacts Google.
  const formUrl = 'https://docs.google.com/forms/d/e/SyntheticFirstUse/viewform';
  await page.evaluate(({ id, formUrl }) => {
    const key = 'sanpo-react:v1:' + id + ':room';
    const room = JSON.parse(localStorage.getItem(key));
    room.meta = { ...room.meta, participantSelectionConfirmed: false, applicationDeadline: '2021-02-01', applicationSync: {
      kind: 'formApplicationSync', version: 2, formId: 'SyntheticFirstUseSource', projectId: id, formUrl,
      eventDate: '2027-02-14', responseCount: 2, applicants: {
        driver: { name: '架空の運転手', grade: 4, canDrive: true, capacity: 3 },
        passenger: { name: '架空の同乗者', grade: 2, canDrive: false },
      },
    } };
    localStorage.setItem(key, JSON.stringify(room));
  }, { id: url.searchParams.get('room'), formUrl });
  await home();
  await page.reload();
  await next('応募者を確認して参加者を決める');
  await expect(page.getByRole('link', { name: 'Googleフォームの回答を開く' })).toHaveAttribute('href', /SyntheticFirstUseSource/);
  await open('参加者を抽選');
  await open('抽選する');
  await open('この2人で確定');
  await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
  await home();
  await open('発表文を作る');
  const announcement = page.getByRole('dialog', { name: '参加者発表文を作成' });
  await expect(announcement.getByRole('textbox', { name: '発表文（確認してからコピー）' })).toHaveValue(/架空の同乗者/);
  await announcement.getByRole('button', { name: '発表文をコピー', exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('架空の同乗者');
  await page.keyboard.press('Escape');
  await expect(announcement).toHaveCount(0);

  await next('車割を作る');
  await open('ランダムに割り当てる');
  await page.getByRole('dialog', { name: 'ランダム割り当て' }).getByRole('button', { name: '割り当てる', exact: true }).click();
  await expect(page.getByText('全員割り当て済み', { exact: true })).toBeVisible();
  await home();
  await next('車の費用を入力する');
  await page.getByRole('button', { name: /の費用を入力$/ }).first().click();
  const expense = page.getByRole('dialog');
  await expense.getByRole('button', { name: /ガソリン代の計算条件を(?:入力|編集)/ }).click();
  await expense.getByLabel('移動距離（km）').fill('100');
  await expense.getByLabel('燃費（km/L）').fill('10');
  await expense.getByLabel('ガソリン単価（円/L）').fill('200');
  await expense.getByRole('button', { name: '保存', exact: true }).click();
  await open('新しい費用を追加');
  await expense.getByLabel('費用名').fill('駐車場代');
  await expense.getByLabel('金額（円）').fill('1200');
  await expense.getByRole('radio', { name: '部費', exact: true }).check({ force: true });
  await expense.getByRole('button', { name: '保存', exact: true }).click();
  await expense.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  await home();
  await next('費用と精算額を確認する');
  await open('費用と精算額を確認した');
  await home();
  await next('集金・返金を記録する');
  await collectionDialog(page).getByRole('tab', { name: /^未精算（/ }).click();
  await collect(page, '架空の同乗者');
  await collectionDialog(page).getByRole('button', { name: '閉じる', exact: true }).last().click();
  await home();
  await next('部費を確認する');
  await open('後日受け取る・LINE用の文面を表示');
  await expect(page.getByRole('textbox', { name: 'LINE用の文面' })).toHaveValue(/1,200円/);
  await open('LINE用の文面をコピー');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(url.searchParams.get('room'));
  await open('LINEで連絡した');
  await home();
  await page.reload();
  await next('部費の受け取りを記録する');
  await open('部費を受け取った');
  await page.getByRole('textbox', { name: 'これまでに受け取った部費の合計（円）' }).fill('1200');
  await open('受取額を保存');
  await home();
  await next('ドライバーへの支払いを記録する');
  await open('支払いを記録');
  await expect(page.getByText('精算が完了しました', { exact: true }).filter({ visible: true })).toBeVisible();
  await home();
  await expect(page.getByRole('region', { name: '今できる作業' }).getByText('精算が完了しました', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

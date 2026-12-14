import {collectionDialog,cancelCollection} from './transfer-actions.js';
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync(new URL('../fixtures/legacy-v4.json', import.meta.url)));

test.beforeEach(async ({ page }, testInfo) => {
  const roomId = `MODAL-ACCESS-${testInfo.project.name}-${testInfo.retry}`;
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: `sanpo-react:v1:${roomId}:room`, value: structuredClone(fixture),
  });
  await page.goto(`/?room=${roomId}`);
});

test('vehicle expense dialog name includes the vehicle and current task', async ({ page }) => {
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  const car = page.locator('.settlement-car').filter({ has: page.getByRole('heading', { name: /仮参加者A車/ }) });
  await car.getByRole('button', { name: /支払い内訳/ }).click();
  await car.getByRole('button', { name: /仮参加者A車の費用を編集/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(page.getByRole('dialog', { name: '仮参加者A車：費用一覧' })).toBeVisible();
  await dialog.getByRole('button', { name: '高速代を編集' }).click();
  await expect(page.getByRole('dialog', { name: '仮参加者A車：費用を編集' })).toBeVisible();
  await expect(dialog.getByLabel('金額（円）')).toHaveValue('2400');
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '仮参加者A車：費用一覧' })).toBeVisible();
  await dialog.getByRole('button', { name: 'ガソリン代の計算条件を編集' }).click();
  const movement = page.getByRole('dialog', { name: '仮参加者A車：ガソリン代を設定' });
  await expect(movement).toBeVisible();
  await expect(movement.getByRole('region', { name: '仮参加者A車：ガソリン代を設定の内容' })).toBeVisible();
  await movement.getByRole('button', { name: 'Googleマップで距離を確認' }).click();
  const guide = page.getByRole('dialog', { name: '仮参加者A車：Googleマップで移動距離を確認' });
  await expect(guide).toBeVisible();
  await expect(guide.getByRole('link', { name: 'Googleマップを開く' })).toBeFocused();
  await expect(guide.locator('.distance-guide__step')).toHaveCount(4);
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(page.getByRole('dialog', { name: '仮参加者A車：ガソリン代を設定' })).toBeVisible();
  await movement.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '仮参加者A車：費用一覧' })).toBeVisible();
  const launcher = page.getByRole('button', { name: /仮参加者A車の費用を(?:入力|編集)/ });
  await dialog.locator('.cds--modal-close').click();
  await expect(launcher).toBeFocused();
});

test('collection rows use one action tab stop and Enter records the exact amount', async ({ page }) => {await page.getByRole('tab',{name:'精算',exact:true}).click();await page.getByRole('button',{name:'集金を記録する',exact:true}).click(); const dialog=collectionDialog(page); await dialog.getByRole('tab',{name:'すべて',exact:true}).click(); const row=dialog.locator('.settlement-collection-row').filter({hasText:'仮参加者C'}); const action=row.getByRole('button',{name:'集金を記録',exact:true});await action.focus();await page.keyboard.press('Tab');await expect(dialog.locator('.settlement-collection-row').filter({hasText:'仮参加者E'}).getByRole('button')).toBeFocused();await action.focus();await action.press('Enter');await expect(row.getByText('集金済み',{exact:true})).toBeVisible();await expect(row.getByRole('button')).toHaveCount(1); await cancelCollection(page,'仮参加者C');await expect(row.getByRole('button',{name:'集金を記録',exact:true})).toBeVisible();});

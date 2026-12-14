import { test, expect } from '@playwright/test';
import { fixture } from '../reference.mjs';

test('saving unchanged settlement settings preserves existing inputs and the calculated amount', async ({ page }) => {
  const roomId = 'SETTLEMENT-DEFAULTS-EXISTING-CALCULATION';
  const room = structuredClone(fixture);
  await page.addInitScript(({ id, value }) => localStorage.setItem(`sanpo-react:v1:${id}:room`, JSON.stringify(value)), { id: roomId, value: room });
  await page.goto(`/?room=${roomId}&view=seisan`);
  const amount = page.locator('.settlement-collection-summary__amount');
  const beforeAmount = await amount.textContent();
  const key = `sanpo-react:v1:${roomId}:room`;
  const beforeSettlement = await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)).settlement, key);

  await page.getByRole('button', { name: '精算設定', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '精算設定を編集', exact: true });
  await expect(settings.getByRole('radio', { name: '100円単位', exact: true })).toBeChecked();
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await expect(settings.getByLabel('1台あたりの協力代（円）')).toHaveValue('500');
  await expect(settings.getByRole('radio', { name: '参加者で割勘', exact: true })).toBeChecked();
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await expect(settings.getByRole('radio', { name: '車への支払額から差し引く', exact: true })).toBeChecked();
  await expect(settings.getByRole('combobox', { name: '企画者', exact: true })).toHaveValue('仮参加者B');
  await expect(settings.getByRole('group', { name: '企画者から集金するか', exact: true }).getByRole('radio', { name: '集金する', exact: true })).toBeChecked();
  await settings.getByRole('button', { name: '保存', exact: true }).click();

  await expect(amount).toHaveText(beforeAmount.trim());
  const afterSettlement = await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)).settlement, key);
  for (const field of ['rounding', 'organizerFree', 'organizerName', 'driverCollectionOffset', 'driverCollectionFree', 'driverReward', 'driverRewardType']) {
    expect(afterSettlement[field]).toEqual(beforeSettlement[field]);
  }
  await page.reload();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  await expect(page.locator('.settlement-collection-summary__amount')).toHaveText(beforeAmount.trim());
});

test('count-only first use retains the current rounding and expense defaults for the selected counts', async ({ page }) => {
  const roomId = 'SETTLEMENT-DEFAULTS-COUNT-ONLY';
  await page.goto(`/?room=${roomId}&view=participants`);
  await page.getByRole('button', { name: '人数だけで精算', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '精算設定を編集', exact: true });
  await settings.getByRole('spinbutton', { name: '運転手の人数' }).fill('1');
  await settings.getByRole('spinbutton', { name: '同乗者の人数' }).fill('2');
  await expect(settings.getByRole('radio', { name: '100円単位', exact: true })).toBeChecked();
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await expect(settings.getByLabel('1台あたりの協力代（円）')).toHaveValue('0');
  await expect(settings.getByRole('radio', { name: '参加者で割勘', exact: true })).toBeChecked();
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await expect(settings.getByRole('radio', { name: '集金する', exact: true })).toBeChecked();
  await settings.getByRole('button', { name: '保存', exact: true }).click();

  await expect(page.locator('.settlement-collection-summary__amount')).toHaveText('¥0');
  await page.reload();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  await expect(page.locator('.settlement-collection-summary__amount')).toHaveText('¥0');
  await page.getByRole('button', { name: '精算設定', exact: true }).click();
  const reloadedSettings = page.getByRole('dialog', { name: '精算設定を編集', exact: true });
  await expect(reloadedSettings.getByRole('radio', { name: '100円単位', exact: true })).toBeChecked();
  await reloadedSettings.getByRole('button', { name: '次へ', exact: true }).click();
  await expect(reloadedSettings.getByLabel('1台あたりの協力代（円）')).toHaveValue('0');
  await expect(reloadedSettings.getByRole('radio', { name: '参加者で割勘', exact: true })).toBeChecked();
  await reloadedSettings.getByRole('button', { name: '次へ', exact: true }).click();
  await expect(reloadedSettings.getByRole('radio', { name: '集金する', exact: true })).toBeChecked();
  await reloadedSettings.getByRole('button', { name: 'キャンセル', exact: true }).click();
});

test('count-only settlement hides unrelated tools, retains Tools, survives reload, and restores participant workflow', async ({ page }) => {
  const roomId = 'SETTLEMENT-ENTRY-MODE-ROUNDTRIP';
  const room = structuredClone(fixture);
  await page.addInitScript(({ id, value }) => { const key = `sanpo-react:v1:${id}:room`; if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value)); }, { id: roomId, value: room });
  await page.goto(`/?room=${roomId}`);
  await expect(page.getByRole('tab', { name: '参加者', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  await expect(page.getByRole('tab', { name: '精算', exact: true })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: '精算設定', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '精算設定を編集', exact: true });
  await settings.getByRole('radio', { name: '人数だけで精算', exact: true }).check({ force: true });
  await expect(settings.getByRole('spinbutton', { name: '運転手の人数' })).toHaveValue('0');
  await expect(settings.getByRole('spinbutton', { name: '同乗者の人数' })).toHaveValue('0');
  await settings.getByRole('spinbutton', { name: '運転手の人数' }).fill('1');
  await settings.getByRole('spinbutton', { name: '同乗者の人数' }).fill('2');
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await settings.getByRole('button', { name: '保存', exact: true }).click();
  await expect(settings).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveText(['精算', 'タブを編集']);
  await expect(page.locator('.settlement-car').first().locator('.settlement-car-toggle')).toBeVisible();

  await page.goto(`/?room=${roomId}&view=participants`);
  await expect(page.getByRole('tab')).toHaveText(['精算', 'タブを編集']);
  await expect(page.locator('.settlement-car').first().locator('.settlement-car-toggle')).toBeVisible();

  await page.getByRole('button', { name: '精算設定', exact: true }).click();
  const returnSettings = page.getByRole('dialog', { name: '精算設定を編集', exact: true });
  await returnSettings.getByRole('radio', { name: '参加者を登録して精算', exact: true }).check({ force: true });
  await returnSettings.getByRole('button', { name: '次へ', exact: true }).click();
  await returnSettings.getByRole('button', { name: '次へ', exact: true }).click();
  await returnSettings.getByRole('button', { name: '保存', exact: true }).click();
  await expect(returnSettings).toHaveCount(0);
  await expect(page.getByRole('tab', { name: '精算', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '参加者', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: '参加者', exact: true }).click();
  await expect(page.getByRole('tabpanel', { name: '参加者', exact: true }).getByRole('heading', { name: /参加者 \d+人/ })).toBeVisible();
});

test('count-only passengers without drivers can open the driver-count settings directly', async ({ page }) => {
  const roomId = 'SETTLEMENT-ENTRY-MODE-NO-DRIVERS';
  const room = structuredClone(fixture);
  room.settlement.standalone = { enabled: true, driverCount: '0', memberCount: '2', driverNames: [] };
  await page.addInitScript(({ id, value }) => { const key = `sanpo-react:v1:${id}:room`; if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value)); }, { id: roomId, value: room });
  await page.goto(`/?room=${roomId}&view=seisan`);
  await expect(page.getByText('車が登録されていません', { exact: true })).toBeVisible();
  const setup = page.getByRole('button', { name: '運転手の人数を設定', exact: true });
  await setup.click();
  const settings = page.getByRole('dialog', { name: '精算設定を編集', exact: true });
  await expect(settings.getByRole('radio', { name: '人数だけで精算', exact: true })).toBeChecked();
  await expect(settings.getByRole('spinbutton', { name: '運転手の人数' })).toHaveValue('0');
  await expect(settings.getByRole('spinbutton', { name: '同乗者の人数' })).toHaveValue('2');
  await settings.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(setup).toBeFocused();
});

test('opening a count-only room with zero counts asks for counts without showing normal settlement data', async ({ page }) => {
  const roomId = 'SETTLEMENT-ENTRY-MODE-ZERO';
  const room = structuredClone(fixture);
  room.settlement.standalone = { enabled: true, driverCount: '0', memberCount: '0', driverNames: [] };
  await page.addInitScript(({ id, value }) => localStorage.setItem(`sanpo-react:v1:${id}:room`, JSON.stringify(value)), { id: roomId, value: room });
  await page.goto(`/?room=${roomId}&view=participants`);
  await expect(page.getByRole('tab')).toHaveText(['精算', 'タブを編集']);
  await expect(page.getByRole('heading', { name: '人数を設定してください', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '人数を設定', exact: true })).toBeVisible();
});

test('count-only setup starts at zero without driver names and keeps vehicle-name and passenger-collector inputs', async ({ page }) => {
  await page.goto('/?room=SETTLEMENT-ENTRY-COUNT-INPUTS');
  await page.getByRole('button', { name: '人数だけで精算', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '精算設定を編集', exact: true });
  const drivers = settings.getByRole('spinbutton', { name: '運転手の人数' });
  const passengers = settings.getByRole('spinbutton', { name: '同乗者の人数' });
  await expect(drivers).toHaveValue('0');
  await expect(passengers).toHaveValue('0');
  await expect(settings.getByRole('button', { name: '運転手の人数を増やす', exact: true })).toBeVisible();
  await expect(settings.getByRole('button', { name: '運転手の人数を減らす', exact: true })).toBeVisible();
  await expect(settings.getByRole('button', { name: '同乗者の人数を増やす', exact: true })).toBeVisible();
  await expect(settings.getByRole('button', { name: '同乗者の人数を減らす', exact: true })).toBeVisible();
  await expect(settings.getByRole('textbox', { name: /運転手\d+の名前/ })).toHaveCount(0);
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await expect(settings.getByText('運転手または同乗者の人数を入力してください。', { exact: true })).toBeVisible();
  await drivers.fill('1');
  await passengers.fill('1');
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await settings.getByRole('button', { name: '次へ', exact: true }).click();
  await settings.getByRole('button', { name: '保存', exact: true }).click();
  await expect(settings).toHaveCount(0);

  const initialDriverCar = page.locator('.settlement-car').first();
  const initialDriverToggle = initialDriverCar.locator('.settlement-car-toggle');
  await expect(initialDriverToggle).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: '車出し1車の操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '運転手の名前を編集', exact: true }).click();
  const nameDialog = page.getByRole('dialog', { name: '運転手の名前を編集', exact: true });
  await nameDialog.getByRole('textbox', { name: '運転手の名前（任意）' }).fill('運転手の任意名');
  await nameDialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(nameDialog).toHaveCount(0);
  const driverCar = initialDriverCar;
  const namedDriverToggle = driverCar.locator('.settlement-car-toggle');
  await expect(namedDriverToggle).toBeVisible();
  await expect(namedDriverToggle).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: '運転手の任意名車の費用を入力', exact: true }).click();
  const carEditor = page.getByRole('dialog');
  await expect(carEditor).toBeVisible();
  await carEditor.getByRole('button', { name: '新しい費用を追加', exact: true }).click();
  const expense = carEditor.locator('.settlement-cost-editor-form').last();
  await expense.getByLabel('費用名').fill('初回車費用');
  await expense.getByRole('textbox', { name: /金額（円）/ }).fill('300');
  await carEditor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(carEditor.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await expect(carEditor.locator('.settlement-cost-list-item').filter({ hasText: '初回車費用' })).toBeVisible();
  await carEditor.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(carEditor).toHaveCount(0);
  const savedExpenseAction = driverCar.getByRole('button', { name: '運転手の任意名車の費用を編集', exact: true });
  await expect(namedDriverToggle).toBeFocused();
  await expect(namedDriverToggle).toHaveAttribute('aria-expanded', 'false');
  await namedDriverToggle.click();
  await expect(namedDriverToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(savedExpenseAction).toBeVisible();

  await page.getByRole('button', { name: '集金を記録する', exact: true }).click();
  const collection = page.getByRole('dialog', { name: '集金状況', exact: true });
  await collection.locator('.cds--content-switcher-btn').first().click();
  const payerCount = await collection.locator('.settlement-collection-row:not(.excluded)').count();
  await collection.locator('.settlement-collection-row').filter({ hasText: '参加者1' }).getByRole('button',{name:'集金を記録',exact:true}).click();
  const collectorPrompt = page.getByRole('dialog', { name: '集金済みにする', exact: true });
  await expect(collection).toHaveCount(0);
  const collectorInput = collectorPrompt.getByRole('textbox', { name: '支払った人の名前（任意）' });
  await collectorInput.fill('集金担当');
  await expect(collectorInput).toHaveValue('集金担当');
  await collectorPrompt.getByRole('button', { name: '集金済みにする', exact: true }).click();
  await expect(collectorPrompt).toHaveCount(0);
  await expect(collection).toBeVisible();
  await collection.getByRole('tab', { name: 'すべて', exact: true }).click();
  await expect(collection.locator('.settlement-collection-row').filter({ hasText: '集金担当' })).toContainText('集金済み');
  await expect(page.locator('.settlement-collection-summary__progress')).toHaveText(`${payerCount}人中1人から集金済み`);
  await collection.getByRole('button', { name: '閉じる', exact: true }).last().click();
});

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const roomFixture = JSON.parse(readFileSync(new URL('../fixtures/legacy-v4.json', import.meta.url)));

test.beforeEach(async ({ page }, testInfo) => {
  const projectId = testInfo.project.name === 'chromium-mobile' ? 'M' : 'D';
  const caseId = testInfo.title.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase();
  const roomId = `SETVAL${projectId}${caseId}${testInfo.retry}`;
  await page.addInitScript(({ key, value }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value)); }, {
    key: `sanpo-react:v1:${roomId}:room`, value: structuredClone(roomFixture),
  });
  await page.goto(`/?room=${roomId}`);
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
});

async function openFirstExpenseEditor(page) {
  const car = page.locator('.settlement-car').first();
  const action = car.getByRole('button', { name: /費用を(?:入力|編集)/ });
  if (!await action.isVisible()) await car.getByRole('button', { name: /支払い内訳/ }).click();
  await action.click();
}

test('expense editor rejects negative values and a zero-value row preserves settlement results', async ({ page }) => {
  const firstCar = page.locator('.settlement-car').first();
  const paymentView = async car => JSON.stringify({
    amounts: (await car.locator('.settlement-car-amounts').innerText()).replace(/\s+/g, ''),
    breakdown: (await car.locator('.settlement-cost-list').innerText()).replace(/\s+/g, ''),
  });
  const originalBreakdown = await paymentView(firstCar);
  await openFirstExpenseEditor(page);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '新しい費用を追加' }).click();
  await dialog.getByLabel('費用名').fill('E2Eゼロ円');
  const amount = dialog.getByRole('textbox', { name: /金額（円）/ });
  await amount.fill('-250');

  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await amount.fill('1000000000');
  await expect(amount).not.toHaveAttribute('aria-invalid', 'true');
  await amount.fill('-250');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByText('金額は0円以上で入力してください。', { exact: true })).toBeVisible();
  await amount.fill('abc');
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await amount.fill('0');
  await expect(amount).not.toHaveAttribute('aria-invalid', 'true');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();

  expect(await paymentView(firstCar)).toBe(originalBreakdown);
  await page.reload();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  const reloadedCar = page.locator('.settlement-car').first();
  expect(await paymentView(reloadedCar)).toBe(originalBreakdown);
  await openFirstExpenseEditor(page);
  const reloadedDialog = page.getByRole('dialog');
  await reloadedDialog.getByRole('button', { name: 'E2Eゼロ円を編集' }).click();
  await expect(reloadedDialog.getByRole('textbox', { name: /金額（円）/ })).toHaveValue('0');
  await expect(reloadedDialog.getByLabel('費用名')).toHaveValue('E2Eゼロ円');
});

test('movement fields allow blanks and zero where valid, and reject negatives inline', async ({ page }) => {
  await openFirstExpenseEditor(page);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'ガソリン代の計算条件を編集' }).click();
  const cases = [
    ['移動距離（km）', '-10', '移動距離は0以上を入力してください。'],
    ['燃費（km/L）', '-12', '燃費は0より大きい値を入力してください。'],
    ['ガソリン単価（円/L）', '-172', 'ガソリン単価は0以上を入力してください。'],
  ];
  for (const [label, value, message] of cases) {
    const input = dialog.getByLabel(label);
    await input.fill(value);
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.locator('.cds--form-requirement').filter({ hasText: message })).toBeVisible();
    await input.fill(label === '移動距離（km）' ? '132' : label === '燃費（km/L）' ? '12' : '172');
  }
  const distance = dialog.getByLabel('移動距離（km）');
  await distance.fill('1000000');
  await expect(distance).not.toHaveAttribute('aria-invalid', 'true');
  await distance.fill('0');
  await expect(distance).not.toHaveAttribute('aria-invalid', 'true');
  const efficiency = dialog.getByLabel('燃費（km/L）');
  await efficiency.fill('0');
  await expect(efficiency).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('燃費は0より大きい値を入力してください。', { exact: true })).toBeVisible();
  await efficiency.fill('12');
  const price = dialog.getByLabel('ガソリン単価（円/L）');
  await price.fill('abc');
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('ガソリン単価は数値で入力してください。', { exact: true })).toBeVisible();
  await price.fill('0');
  await expect(price).not.toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: '費用一覧' })).toBeVisible();
  await dialog.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
});

test('standalone counts and driver cooperation money reject negatives inline', async ({ page }) => {
  await page.getByRole('button', { name: '精算設定' }).click();
  const dialog = page.getByRole('dialog', { name: '精算設定を編集' });
  await dialog.getByText('人数だけで精算', { exact: true }).click();
  const driverCount = dialog.locator('#settlement-driver-count');
  await driverCount.fill('-1');
  await expect(driverCount).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('人数は0以上で入力してください。')).toBeVisible();
  await expect(dialog.getByRole('button', { name: '次へ' })).toBeDisabled();
  await driverCount.fill('1');
  await expect(dialog.getByRole('button', { name: '次へ' })).toBeEnabled();
  await dialog.getByRole('button', { name: '次へ' }).click();
  const reward = dialog.getByLabel('1台あたりの協力代（円）');
  await reward.fill('-300');
  await expect(reward).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('金額は0円以上で入力してください。')).toBeVisible();
  await expect(dialog.getByRole('button', { name: '次へ' })).toBeDisabled();
});

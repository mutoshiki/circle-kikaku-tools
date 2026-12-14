import { expect } from '@playwright/test';
export const collectionDialog = page => page.getByRole('dialog', { name: '集金状況', exact: true });
export const collectionRow = (page, name) => collectionDialog(page).locator('.settlement-collection-row').filter({ has: page.getByText(name, { exact: true }) });
export async function collect(page, name) {
  const row = collectionRow(page, name);
  const filtered = await collectionDialog(page).getByRole('tab', {name:/未精算（/}).getAttribute('aria-selected') === 'true';
  await row.getByRole('button', { name: /^(集金を記録|追加集金を記録)$/ }).click();
  if (filtered) await expect(row).toHaveCount(0);
  else await expect(row.getByText('集金済み', { exact: true })).toBeVisible();
}
export async function correctActual(page, name, amount) {
  const row = collectionRow(page, name);
  await row.getByRole('button').click();
  const record = page.getByRole('dialog', { name: `${name}の受け渡し記録`, exact: true });
  const edit = record.getByRole('button', { name: '受け渡し済み額を訂正', exact: true });
  if (await edit.isVisible()) await edit.click();
  await record.getByRole('spinbutton', { name: '受け渡し済み額（円）' }).fill(String(amount));
  await record.getByRole('button', { name: '金額を確認して保存', exact: true }).click();
  await expect(collectionDialog(page)).toBeVisible();
}
export async function cancelCollection(page, name) {
  await collectionRow(page, name).getByRole('button', { name: '記録を確認', exact: true }).click();
  const record = page.getByRole('dialog', { name: `${name}の受け渡し記録`, exact: true });
  await record.getByRole('button', { name: /の記録を取り消す/ }).last().click();
  await expect(collectionDialog(page)).toBeVisible();
}

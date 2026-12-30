import { test, expect } from '@playwright/test';

const starts = [
  { label: '応募フォームで募集を始める', submit: '企画を作成して募集へ', start: 'application', route: 'application-form' },
  { label: '参加者を登録する', submit: '作成して参加者を登録', start: 'participants', route: 'participants' },
  { label: '人数だけで精算する', submit: '作成して人数を入力', start: 'settlement', route: 'seisan' },
];

for (const flow of starts) {
  test(`${flow.label} opens the matching creation path without requiring unrelated setup`, async ({ page }) => {
    await page.goto('/?screen=create&start=' + flow.start);
    await expect(page.getByRole('heading', { name: flow.label, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '使うタブを変更' })).toHaveCount(0);
    if (flow.start === 'application') await page.locator('label[for="project-type-outing"]').click();
    if (flow.start !== 'settlement') await page.getByRole('textbox', { name: '企画名（任意）' }).fill(`初回導線 ${flow.start}`);
    await page.getByRole('button', { name: flow.submit, exact: true }).click();
    if (flow.start === 'application') {
      await expect(page.getByRole('link', { name: '企画ホームへ', exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole('tab', { name: flow.route === 'seisan' ? '精算' : '参加者', exact: true })).toHaveAttribute('aria-selected', 'true');
    }

    if (flow.start === 'participants') {
      await expect(page.getByRole('dialog', { name: '参加者を登録' })).toBeVisible();
      await expect(page.getByRole('heading', { name: /応募フォーム/ })).toHaveCount(0);
    } else if (flow.start === 'settlement') {
      await expect(page.getByRole('dialog', { name: '精算設定' })).toBeVisible();
      const count = page.getByRole('spinbutton', { name: '運転手の人数' });
      await expect(count).toBeFocused();
      await expect(page.getByRole('radio', { name: '人数だけで精算', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: '精算方法を変更' }).click();
      await expect(page.getByRole('radio', { name: '人数だけで精算', exact: true })).toBeChecked();
    } else {
      await expect(page.getByRole('tablist')).toHaveCount(0);
      await expect(page.getByRole('form', { name: '応募フォームの作成' })).toBeVisible();
      await expect(page.getByRole('button', { name: '応募フォームを作成', exact: true })).toBeVisible();
    }
    expect(new URL(page.url()).searchParams.get('room')).toMatch(/^[A-Z0-9]{8}$/);
  });
}

test('the project list only offers ordinary creation and recently opened projects', async ({ page }) => {
  await page.goto('/?room=FIRST-USE-RECENT&view=participants');
  await expect(page.getByRole('tab', { name: '参加者', exact: true })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: '新しい企画を作成' })).toBeVisible();
  await expect(page.getByRole('link', { name: /を開く（別タブ）/ }).first()).toHaveAttribute('href', /room=FIRST-USE-RECENT/);
  await expect(page.getByText('目的から始める', { exact: true })).toHaveCount(0);
  await expect(page.getByText('共有リンクから開く', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '共有された企画リンク' })).toHaveCount(0);
});

test('an existing deep link opens its requested tool without the first-use entry', async ({ page }) => {
  await page.goto('/?room=FIRST-USE-EXISTING&view=car');
  await expect(page.getByRole('tab', { name: '車割', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('link', { name: '応募フォームで募集を始める' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '企画一覧', exact: true })).toHaveCount(0);
});

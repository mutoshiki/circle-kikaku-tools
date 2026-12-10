import { test, expect } from '@playwright/test';

const starts = [
  { label: '応募フォームで募集を始める', start: 'application', route: 'application-form' },
  { label: '参加者を登録する', start: 'participants', route: 'participants' },
  { label: '人数だけで精算する', start: 'settlement', route: 'seisan' },
];

for (const flow of starts) {
  test(`${flow.label} opens the matching creation path without requiring unrelated setup`, async ({ page }) => {
    await page.goto('/');
    const action = page.getByRole('link', { name: flow.label, exact: true });
    await expect(action).toHaveAttribute('target', '_blank');
    const href = await action.getAttribute('href');
    expect(new URL(href, page.url()).searchParams.get('start')).toBe(flow.start);
    await page.goto(href);
    await expect(page.getByRole('heading', { name: /企画/ })).toBeVisible();

    if (flow.start === 'participants') {
      await expect(page.getByText('企画名はあとから変更できます。この操作は名前を設定せずに進められます。')).toBeVisible();
    }

    await page.getByRole('textbox', { name: '企画名（任意）' }).fill(`初回導線 ${flow.start}`);
    await page.getByRole('button', { name: '企画を作成', exact: true }).click();
    await expect(page.getByRole('tab', { name: flow.route === 'seisan' ? '精算' : flow.route === 'application-form' ? '応募フォーム' : '参加者', exact: true })).toHaveAttribute('aria-selected', 'true');

    if (flow.start === 'participants') {
      await expect(page.getByRole('dialog', { name: '参加者を登録' })).toBeVisible();
      await expect(page.getByRole('heading', { name: /応募フォーム/ })).toHaveCount(0);
    } else if (flow.start === 'settlement') {
      await expect(page.getByRole('dialog', { name: '精算設定' })).toBeVisible();
      await expect(page.getByRole('spinbutton', { name: '運転手の人数' })).toBeVisible();
    } else {
      await expect(page.getByRole('form', { name: '応募フォームの作成' })).toBeVisible();
      await expect(page.getByRole('button', { name: '応募フォームを作成', exact: true })).toBeVisible();
    }
    expect(new URL(page.url()).searchParams.get('room')).toMatch(/^[A-Z0-9]{8}$/);
  });
}

test('an existing deep link opens its requested tool without the first-use entry', async ({ page }) => {
  await page.goto('/?room=FIRST-USE-EXISTING&view=car');
  await expect(page.getByRole('tab', { name: '車割', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('link', { name: '応募フォームで募集を始める' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '企画一覧', exact: true })).toHaveCount(0);
});

test('a same-site shared project link opens the selected tool in a separate tab', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: '共有された企画リンク' }).fill(`${new URL(page.url()).origin}/?room=SHARED-LINK-ROOM&view=participants`);
  const open = page.getByRole('link', { name: '共有された企画リンクを開く', exact: true });
  await expect(open).toHaveAttribute('target', '_blank');
  await expect(open).toHaveAttribute('rel', /noopener/);
  await expect(open).toHaveAttribute('href', /room=SHARED-LINK-ROOM.*view=participants/);
});

test('a link to a different site cannot be opened as a project', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: '共有された企画リンク' }).fill('https://example.com/?room=SHARED-LINK-ROOM');
  await expect(page.getByRole('link', { name: '共有された企画リンクを開く', exact: true })).toHaveCount(0);
  await expect(page.locator('#shared-project-link-error-msg')).toHaveText('このサイトの企画リンクを入力してください。');
});

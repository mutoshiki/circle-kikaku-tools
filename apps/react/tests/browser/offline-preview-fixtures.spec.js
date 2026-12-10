import { test, expect } from '@playwright/test';

test('offline synthetic preview keeps edits on reload and opens a fresh fixture from its entry again', async ({ page }) => {
  test.setTimeout(60000);
  const externalRequests = [];
  page.on('request', request => {
    if (/firebaseio\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|script\.google\.com|forms\.google\.com/i.test(request.url())) externalRequests.push(request.url());
  });

  await page.goto('/?debugSample=all-tools&view=participants');
  await expect(page.getByRole('heading', { name: '秋の登山企画（サンプル）' })).toBeVisible();
  const firstRoomId = new URL(page.url()).searchParams.get('room');
  expect(firstRoomId).toMatch(/^DEBUG-[A-F0-9]{16}$/);
  await page.getByRole('button', { name: '参加者を追加', exact: true }).click();
  const registration = page.getByRole('dialog', { name: '参加者を登録', exact: true });
  await registration.getByRole('textbox', { name: '参加者の名前', exact: true }).fill('preview-onlyの架空参加者');
  await registration.getByRole('button', { name: '参加者を登録', exact: true }).click();
  await expect(page.locator('.participant-row').filter({ hasText: 'preview-onlyの架空参加者' })).toBeVisible();
  const firstStoredRoom = await page.evaluate(roomId => {
    const key = `sanpo-debug-sample:all-tools:v2:${roomId}:sanpo-react:v1:${roomId}:room`;
    return JSON.parse(sessionStorage.getItem(key));
  }, firstRoomId);

  await page.reload();
  await expect(page.locator('.participant-row').filter({ hasText: 'preview-onlyの架空参加者' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('room')).toBe(firstRoomId);
  expect(await page.evaluate(roomId => {
    const key = `sanpo-debug-sample:all-tools:v2:${roomId}:sanpo-react:v1:${roomId}:room`;
    return JSON.parse(sessionStorage.getItem(key));
  }, firstRoomId)).toEqual(firstStoredRoom);

  await page.goto('/?debugSample=all-tools&view=participants');
  await expect(page.getByRole('heading', { name: '秋の登山企画（サンプル）' })).toBeVisible();
  const reopenedRoomId = new URL(page.url()).searchParams.get('room');
  expect(reopenedRoomId).toMatch(/^DEBUG-[A-F0-9]{16}$/);
  expect(reopenedRoomId).not.toBe(firstRoomId);
  await expect(page.locator('.participant-row').filter({ hasText: 'preview-onlyの架空参加者' })).toHaveCount(0);
  expect(externalRequests).toEqual([]);
});

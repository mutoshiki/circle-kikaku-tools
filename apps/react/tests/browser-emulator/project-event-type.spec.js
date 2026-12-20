import { test, expect } from '@playwright/test';

test('a new typed project opens on another device and survives a legacy workspace replacement', async ({ page, browser, request }, testInfo) => {
  await page.goto('/?screen=create');
  await page.locator('label[for="project-type-outing"]').click();
  await page.getByRole('textbox', { name: '企画名（任意）' }).fill('共有するお出かけ');
  await page.getByRole('button', { name: '企画を作成', exact: true }).click();
  const home = { name: '参加者を集める', exact: true };
  await expect(page.getByRole('heading', home)).toBeVisible();

  const url = new URL(page.url());
  const roomId = url.searchParams.get('room');
  const workspaceUrl = `http://127.0.0.1:9008/projectWorkspacesV1/${roomId}.json?ns=demo-circle-react-default-rtdb`;
  const eventTypeUrl = workspaceUrl.replace('/projectWorkspacesV1/', '/projectEventTypesV1/');
  const adminHeaders = { Authorization: 'Bearer owner' };
  const existing = await (await request.get(workspaceUrl, { headers: adminHeaders })).json();
  expect(existing.template.id).toBe('custom');
  expect(existing.tools.team.pinned).toBe(false);

  // Simulate an older client replacing the full tabs node using its existing schema.
  const replacement = { ...existing, updatedAt: existing.updatedAt + 1, revision: existing.revision + 1 };
  const legacySignIn = await request.post('http://127.0.0.1:9098/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key', {
    data: { returnSecureToken: true },
  });
  expect(legacySignIn.ok()).toBe(true);
  const { idToken } = await legacySignIn.json();
  const write = await request.put(workspaceUrl, { params: { auth: idToken }, data: replacement });
  expect(write.ok()).toBe(true);
  expect(await (await request.get(eventTypeUrl, { headers: adminHeaders })).json()).toBe('outing');

  const context = await browser.newContext(testInfo.project.use);
  try {
    const collaborator = await context.newPage();
    await collaborator.goto(url.href);
    await expect(collaborator.getByRole('heading', home)).toBeVisible();
    await expect(collaborator.getByRole('heading', { name: '共有するお出かけ' })).toBeVisible();
    await collaborator.getByRole('button', { name: '作業一覧' }).click();
    await expect(collaborator.getByRole('button', { name: '班割を確認' })).toHaveCount(0);
    url.searchParams.set('view', 'car');
    await collaborator.goto(url.href);
    await expect(collaborator.getByRole('heading', { name: '参加者を決める', exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

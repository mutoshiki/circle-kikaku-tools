import { test, expect } from '@playwright/test';
import { createRoomStore } from '../../src/store/room-store.js';
import { createEventWorkspace } from '../../src/services/project-workspace.js';
import { fixture } from '../reference.mjs';

test('another browser updating a receipt invalidates an open LINE draft and an open receipt editor', async ({ page, browser, request }, testInfo) => {
  const roomId = 'FUNDING-UI-' + crypto.randomUUID();
  const database = 'http://127.0.0.1:9008';
  const headers = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
  const nodes = [
    ['rooms', createRoomStore({ initial: fixture }).getSnapshot()],
    ['projectWorkspacesV1', createEventWorkspace('hike')],
    ['projectEventTypesV1', 'hike'],
  ];
  const endpoint = node => database + '/' + node + '/' + roomId + '.json?ns=demo-circle-react-default-rtdb';
  const secondContext = await browser.newContext(testInfo.project.use);
  try {
    for (const [node, data] of nodes) {
      const response = await request.put(endpoint(node), { headers, data: JSON.stringify(data) });
      expect(response.ok(), node + ' seed: ' + response.status()).toBe(true);
    }
    const second = await secondContext.newPage();
    const route = '/?room=' + roomId + '&view=seisan';
    await page.goto(route);
    await second.goto(route);
    await page.getByRole('button', { name: '費用と精算額を確認した' }).click();
    await page.getByRole('tab', { name: '部費', exact: true }).click();
    await second.getByRole('tab', { name: '部費', exact: true }).click();
    const firstFunding = page.getByRole('region', { name: '部費を受け取る' });
    const secondFunding = second.getByRole('region', { name: '部費を受け取る' });
    const beginReceipt = '手元にある・受取額を記録';
    const amountLabel = 'これまでに受け取った部費の合計（円）';
    await firstFunding.getByRole('button', { name: '後日受け取る・LINE用の文面を表示' }).click();
    const message = firstFunding.getByRole('textbox', { name: 'LINE用の文面', exact: true });
    const draft = await message.inputValue();
    await secondFunding.getByRole('button', { name: beginReceipt, exact: true }).click();
    await secondFunding.getByLabel(amountLabel).fill('100');
    await secondFunding.getByRole('button', { name: '受取額を保存' }).click();
    await expect(firstFunding.getByText('入力中に精算の記録が更新されました')).toBeVisible();
    await expect(message).toHaveValue(draft);
    await expect(firstFunding.getByRole('button', { name: 'LINE用の文面をコピー' })).toBeDisabled();
    await expect(firstFunding.getByRole('button', { name: 'LINEで連絡した' })).toBeDisabled();
    await firstFunding.getByRole('button', { name: '閉じる', exact: true }).click();

    await firstFunding.getByRole('button', { name: beginReceipt, exact: true }).click();
    await firstFunding.getByLabel(amountLabel).fill('150');
    await secondFunding.getByRole('button', { name: beginReceipt, exact: true }).click();
    await secondFunding.getByLabel(amountLabel).fill('200');
    await secondFunding.getByRole('button', { name: '受取額を保存' }).click();
    await expect(firstFunding.getByText('入力中に精算の記録が更新されました')).toBeVisible();
    await expect(firstFunding.getByLabel(amountLabel)).toHaveValue('150');
    await expect(firstFunding.getByRole('button', { name: '受取額を保存' })).toBeDisabled();
    const saved = await (await request.get(endpoint('rooms'), { headers })).json();
    expect(saved.settlement.funding.receipt.amount).toBe(200);
    expect(saved.settlement.funding.request).toBeUndefined();
  } finally {
    await secondContext.close();
    for (const [node] of [...nodes].reverse()) await request.delete(endpoint(node), { headers });
  }
});

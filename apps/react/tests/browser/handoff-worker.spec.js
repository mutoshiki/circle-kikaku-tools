import { test, expect } from '@playwright/test';
import { createRoomStore } from '../../src/store/room-store.js';
import { createTemplateWorkspace, workspaceCacheKey } from '../../src/services/project-workspace.js';
import { createAllocatedNormalLotteryRoom } from '../helpers/normal-lottery-room.mjs';

const token = `h_${'R'.repeat(48)}`;

test('participant page does not start academic handoff during maintenance even with its token', async ({ page }, testInfo) => {
  const roomId = `HANDOFF-${testInfo.project.name}-${testInfo.retry}`;
  const store = createRoomStore({ initial: createAllocatedNormalLotteryRoom({ cars: 4 }) });
  store.command('addParticipants', { people: [{ name: '手入力追加 太郎', grade: 2 }] });
  const room = structuredClone(store.getSnapshot());
  room.meta.applicationSync.handoffVersion = 1;

  await page.addInitScript(({ key, value, workspaceCacheKeyForRoom, workspace }) => {
    localStorage.setItem(key, JSON.stringify(value));
    localStorage.setItem(workspaceCacheKeyForRoom, JSON.stringify(workspace));
    window.__handoffCalls = [];
    window.__REACT_EXTERNAL_ADAPTERS__ = {
      async handoff(payload) {
        window.__handoffCalls.push(payload);
        await new Promise(resolve => setTimeout(resolve, 80));
        return {
          ok: true,
          downloadUrl: 'https://drive.google.com/uc?export=download&id=drive-file-123456',
          count: 1,
        };
      },
    };
  }, { key: `sanpo-react:v1:${roomId}:room`, value: room, workspaceCacheKeyForRoom: workspaceCacheKey(roomId), workspace: createTemplateWorkspace({ templateId: 'circle-mountain' }) });

  await page.goto(`/?room=${roomId}&view=sheet&allocation=car&handoff=${token}`);
  await expect(page).toHaveURL(new RegExp(`\\?room=${roomId}$`));
  await page.getByRole('tab', { name: '参加者', exact: true }).click();
  const handoff = page.locator('.participants-post-confirm__item').filter({ has: page.getByRole('heading', { name: '書類用の引き継ぎ', exact: true }) });
  await expect(handoff).toContainText('改修中です。');
  await expect(handoff.getByRole('button')).toHaveCount(0);
  expect(await page.evaluate(() => window.__handoffCalls)).toEqual([]);
});

test('direct academic handoff shows maintenance and never submits a request', async ({ page }, testInfo) => {
  const roomId = `HANDOFF-MANUAL-NO-TOKEN-${testInfo.project.name}-${testInfo.retry}`;
  const store = createRoomStore({ initial: {} });
  store.command('addParticipants', { people: [{ name: '手入力 太郎', grade: 2 }] });
  const room = structuredClone(store.getSnapshot());
  room.meta.applicationSync = {
    kind: 'formApplicationSync', version: 2, formId: 'manual-only-no-token', title: '手入力を含む企画',
    responseCount: 0, handoffVersion: 1, applicants: {},
  };
  room.meta.participantSelectionConfirmed = true;

  await page.addInitScript(({ key, value, workspaceCacheKeyForRoom, workspace }) => {
    localStorage.setItem(workspaceCacheKeyForRoom, JSON.stringify(workspace));
    localStorage.setItem(key, JSON.stringify(value));
    window.__handoffCalls = [];
    window.__REACT_EXTERNAL_ADAPTERS__ = {
      async handoff(payload) {
        window.__handoffCalls.push(payload);
        return { ok: false, error: 'token required' };
      },
    };
  }, { key: `sanpo-react:v1:${roomId}:room`, value: room, workspaceCacheKeyForRoom: workspaceCacheKey(roomId), workspace: createTemplateWorkspace({ templateId: 'circle-mountain' }) });

  await page.goto(`/?room=${roomId}&view=submission-documents`);
  await expect(page.getByRole('heading', { name: '書類用の引き継ぎは改修中です', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'CSVを作成', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => window.__handoffCalls)).toEqual([]);
});

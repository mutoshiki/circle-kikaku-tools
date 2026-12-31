import { isToolUnderMaintenance } from '../../src/services/project-workspace.js';
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createTemplateWorkspace, workspaceCacheKey } from '../../src/services/project-workspace.js';

const fixture = JSON.parse(readFileSync(new URL('../fixtures/legacy-v4.json', import.meta.url)));
delete fixture.meta.applicationSync;

async function height(locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box.height;
}

test('mobile controls keep readable type and touch targets across integrated tools', async ({ page }) => {
  const roomId = 'MOBILE-CONTROLS-AUDIT';
  const workspace = createTemplateWorkspace({ templateId: 'circle-mountain' });
  workspace.tools['application-form'] = { enabled: true, pinned: true };
  if (!workspace.tabOrder.includes('application-form')) workspace.tabOrder.push('application-form');
  await page.addInitScript(({ key, value, workspaceKey, workspace }) => {
    localStorage.setItem(key, JSON.stringify(value));
    localStorage.setItem(workspaceKey, JSON.stringify(workspace));
  }, {
    key: `sanpo-react:v1:${roomId}:room`, value: fixture,
    workspaceKey: workspaceCacheKey(roomId), workspace,
  });
  await page.goto(`/?room=${roomId}&view=seisan`);
  await page.setViewportSize({ width: 393, height: 852 });

  const summary = page.locator('.settlement-car-toggle').first();
  await expect(summary).toBeVisible();
  expect(await height(summary)).toBeGreaterThanOrEqual(44);
  expect(Number.parseFloat(await summary.evaluate(el => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);

  if (await summary.getAttribute('aria-expanded') !== 'true') await summary.click();
  const edit = page.locator('.settlement-car-edit-action').first();
  await expect(edit).toBeVisible();
  expect(await height(edit)).toBeGreaterThanOrEqual(44);

  await page.getByRole('button', { name: '精算設定', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '精算設定を編集' });
  await expect(settings).toBeVisible();
  expect(await height(settings.locator('.cds--radio-button-wrapper').first())).toBeGreaterThanOrEqual(44);
  expect(await height(settings.locator('.cds--modal-footer .cds--btn').first())).toBeGreaterThanOrEqual(44);
  await settings.getByRole('button', { name: 'キャンセル' }).click();

  await page.getByRole('tab', { name: '車割', exact: true }).click();
  const randomize = page.getByRole('button', { name: /ランダムに(割り当てる|組み直す)/ });
  expect(await height(randomize)).toBeGreaterThanOrEqual(44);

  await page.getByRole('tab', { name: '登山計画書', exact: true }).click();
  if (isToolUnderMaintenance('mountain-plan')) {
    await expect(page.getByRole('heading', { name: '登山計画書メーカーは改修中です' })).toBeVisible();
  } else {
    const progress = page.locator('.mountain-plan-inline .progress__step').first();
    await expect(progress).toBeVisible();
    expect(await height(progress)).toBeGreaterThanOrEqual(44);
    expect(Number.parseFloat(await progress.evaluate(el => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
    const planInput = page.locator('.mountain-plan-inline input').first();
    expect(Number.parseFloat(await planInput.evaluate(el => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    const disclosure = page.locator('.mountain-plan-inline .details-panel summary').first();
    expect(await height(disclosure)).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole('tab', { name: '応募フォーム', exact: true }).click();
  const formName = page.getByRole('textbox', { name: '企画名' });
  await expect(formName).toBeVisible();
  expect(await height(formName)).toBeGreaterThanOrEqual(48);
  expect(Number.parseFloat(await formName.evaluate(el => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  const formNameBox = await formName.boundingBox();
  expect(formNameBox.width).toBeGreaterThanOrEqual(320);

  await page.getByRole('tab', { name: 'タブを編集', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'タブを編集', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '順番を変更', exact: true }).click();
  const reorder = page.getByRole('button', { name: '応募フォームを上へ', exact: true });
  expect(await height(reorder)).toBeGreaterThanOrEqual(44);

  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: '企画へ戻る', exact: true }).click();
  await page.getByRole('tab', { name: '精算', exact: true }).click();
  expect(await height(page.locator('.settlement-car-toggle').first())).toBeGreaterThanOrEqual(44);
});

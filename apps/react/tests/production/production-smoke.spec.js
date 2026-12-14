import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture, createReference } from '../reference.mjs';
import { openDistanceGuideFromMovementSettings, openVehicleExpenseEditor, returnToMovementSettingsFromDistanceGuide } from '../browser/settlement-smoke-actions.mjs';
import { cleanupProductionSmokeRoom, productionSmokeRoomId, seedProductionSmokeRoom } from './firebase-smoke-room.mjs';
import { createSmokeDiagnostics, isExpectedFirebaseLongPollDisconnectPageError } from './production-smoke-diagnostics.mjs';

const mode = process.env.REACT_PRODUCTION_SMOKE_MODE;
const baseURL = process.env.REACT_PRODUCTION_SMOKE_BASE_URL || '';
const smokeMarker = process.env.REACT_PRODUCTION_SMOKE_MARKER || '';
const roomId = productionSmokeRoomId(smokeMarker);
const expectedBuildSha = process.env.REACT_PRODUCTION_BUILD_SHA || '';
const expectedAssetDigest = process.env.REACT_PRODUCTION_ASSET_DIGEST || '';
const diagnosticPath = process.env.REACT_PRODUCTION_DIAGNOSTICS_PATH || '';
function getDiagnosticsPath() {
  if (!diagnosticPath) return '';
  if (diagnosticPath.endsWith('.json')) return diagnosticPath;
  return `${diagnosticPath}/${mode}-${test.info().project.name}.json`;
}
async function captureFailureScreenshot(page) {
  const outputPath = getDiagnosticsPath();
  if (!outputPath || page.isClosed()) return false;
  try {
    const screenshotPath = outputPath.replace(/\.json$/i, '.failure.png');
    await mkdir(path.dirname(screenshotPath), { recursive: true });
    await writeFile(screenshotPath, await page.screenshot({ animations: 'disabled' }));
    return true;
  } catch {
    return false;
  }
}
const config = {
  apiKey: process.env.REACT_FIREBASE_API_KEY || '',
  authDomain: 'sanpokai-tool.firebaseapp.com',
  databaseURL: 'https://sanpokai-tool-default-rtdb.firebaseio.com',
  projectId: 'sanpokai-tool',
  storageBucket: 'sanpokai-tool.firebasestorage.app',
  messagingSenderId: '79505558920',
  appId: '1:79505558920:web:3f9a9a333fc77de7a7fe3d',
};
const productionPath = mode === 'compatibility' ? '/circle-kikaku-tools/react/' : '/circle-kikaku-tools/';

function assertProductionSmokeTarget() {
  if (process.env.REACT_PRODUCTION_RELEASE !== 'true'
    || !roomId
    || !/^react-(?:release|diagnostic)-\d+-\d+$/.test(smokeMarker)
    || !/^[a-f0-9]{40}$/.test(expectedBuildSha)
    || !/^[a-f0-9]{64}$/.test(expectedAssetDigest)
    || config.projectId !== 'sanpokai-tool'
    || config.databaseURL !== 'https://sanpokai-tool-default-rtdb.firebaseio.com') {
    throw new Error('Production smoke target guard rejected this run.');
  }
}

async function waitForProductionBuildManifest(page) {
  const expectedManifest = { sourceSha: expectedBuildSha, assetDigest: expectedAssetDigest };
  await expect.poll(async () => page.evaluate(async () => {
    const manifestUrl = new URL('release-build.json', window.location.href);
    manifestUrl.searchParams.set('releaseCheck', `${Date.now()}-${Math.random()}`);
    const response = await fetch(manifestUrl, { cache: 'no-store' });
    if (!response.ok) return { error: `Build identity manifest request failed: ${response.status}` };
    return response.json();
  }), {
    message: 'Wait for GitHub Pages to serve the release that was just deployed.',
    timeout: 120_000,
    intervals: [1_000, 2_000, 5_000],
  }).toEqual(expectedManifest);
}

async function waitForSmokeRoomReady(page, expectedRoomName) {
  await expect(page.locator('.application')).toBeVisible();
  await expect(page.locator('#project-heading')).toHaveText(expectedRoomName);
}

async function openLegacyAlias(page, { roomId, view, expectedRoomName }) {
  const legacyUrl = new URL('/circle-kikaku-tools/legacy/', 'https://mutoshiki.github.io');
  legacyUrl.searchParams.set('room', roomId);
  legacyUrl.searchParams.set('view', view);
  legacyUrl.hash = 'compatibility-check';
  await page.goto(legacyUrl.toString());

  const destination = new URL(page.url());
  expect(destination.pathname).toBe('/circle-kikaku-tools/');
  expect(destination.searchParams.get('room')).toBe(roomId);
  expect(destination.searchParams.get('view')).toBe(view);
  expect(destination.hash).toBe('#compatibility-check');
  await waitForSmokeRoomReady(page, expectedRoomName);
}

test('production app, Firebase compatibility, manual distance guidance, and key tasks work without touching another room', async ({ page }) => {
  assertProductionSmokeTarget();
  let roomSeeded = false;
  const consoleErrors = [];
  const diagnostics = createSmokeDiagnostics(page.context(), { browserName: test.info().project.name });
  diagnostics.trackPage(page);
  let failurePage = page;
  let failureScreenshotCaptured = false;
  const identityToolkitDiagnostics = [];
  const identityToolkitResponseTasks = [];
  const forbiddenResponses = [];
  let smokePhase = 'initial app load';
  const setSmokePhase = value => { smokePhase = value; diagnostics.setPhase(value); };
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const location = message.location();
    let source = '';
    try {
      if (location.url) {
        const url = new URL(location.url);
        source = ` [${url.origin}${url.pathname}:${location.lineNumber}:${location.columnNumber}]`;
      }
    } catch {}
    const messageText = message.text().replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]');
    consoleErrors.push(`${messageText}${source}`);
  });
  page.on('pageerror', error => {
    if (isExpectedFirebaseLongPollDisconnectPageError(error)) return;
    consoleErrors.push(error.message);
  });
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    if (url.hostname !== 'identitytoolkit.googleapis.com') return;
    identityToolkitDiagnostics.push(`${smokePhase}: ${request.method()} ${url.origin}${url.pathname} failed (${request.failure()?.errorText || 'unknown'})`);
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.hostname !== 'identitytoolkit.googleapis.com' || response.status() < 400) return;
    const responsePhase = smokePhase;
    identityToolkitResponseTasks.push((async () => {
      let detail = '';
      try { detail = ((await response.json())?.error?.message || '').replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]'); } catch {}
      identityToolkitDiagnostics.push(`${responsePhase}: HTTP ${response.status()} ${url.origin}${url.pathname}${detail ? ` (${detail})` : ''}`);
    })());
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.status() === 403 && /(?:googleapis\.com|google\.com)$/.test(url.hostname)) {
      forbiddenResponses.push(`${url.hostname}${url.pathname}`);
    } else if (url.hostname === 'mutoshiki.github.io' && response.status() >= 400 && /\.(?:js|css)$/.test(url.pathname)) {
      forbiddenResponses.push(`${url.hostname}${url.pathname}:${response.status()}`);
    }
  });

  try {
    const initial = createReference().migrateAppData(fixture);
    initial.roomName = smokeMarker;
    setSmokePhase('initial app load');
    const initialEntryUrl = new URL(baseURL);
    initialEntryUrl.searchParams.set('release', expectedBuildSha);
    await page.goto(initialEntryUrl.toString());
    await waitForProductionBuildManifest(page);
    await expect(page.locator('.application')).toBeVisible();
    await expect(page.getByRole('heading', { name: '企画一覧', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '新しい企画を作成', exact: true })).toHaveAttribute('target', '_blank');
    setSmokePhase('smoke room seed helper');
    await seedProductionSmokeRoom(page, { config, roomId, marker: smokeMarker, data: initial });
    roomSeeded = true;
    setSmokePhase('React room entry');
    await page.goto(`${baseURL}?room=${roomId}&view=participants`);
    await expect(page).toHaveTitle('サークル企画ツール');
    await waitForProductionBuildManifest(page);
    setSmokePhase('React room readiness');
    await waitForSmokeRoomReady(page, smokeMarker);
    setSmokePhase('React room reload');
    await page.reload();
    await waitForProductionBuildManifest(page);
    await waitForSmokeRoomReady(page, smokeMarker);
    await page.getByRole('button', { name: 'その他の操作' }).click();
    await page.getByRole('menuitem', { name: '企画名を変更' }).click();
    const projectName = page.getByRole('textbox', { name: '企画名' });
    const updatedSmokeMarker = `${smokeMarker}-updated`;
    await projectName.fill(updatedSmokeMarker);
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.locator('#project-heading')).toHaveText(updatedSmokeMarker);

    await page.getByRole('tab', { name: '車割', exact: true }).click();
    await expect(page.getByRole('region', { name: '車割', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: '班割', exact: true }).click();
    await expect(page.getByRole('tabpanel', { name: '班割', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: '精算', exact: true }).click();
    await expect(page.getByRole('tabpanel', { name: '精算', exact: true })).toBeVisible();

    const editor = await openVehicleExpenseEditor(page, { carLabel: '仮参加者A車', action: '編集' });
    await expect(editor.getByRole('heading', { name: '費用一覧' })).toBeVisible();
    await editor.getByRole('button', { name: 'ガソリン代の計算条件を編集' }).click();
    await expect(editor.getByRole('heading', { name: 'ガソリン代を設定' })).toBeVisible();
    await openDistanceGuideFromMovementSettings(editor);
    await expect(editor.locator('.distance-guide__step')).toHaveCount(4);
    await expect(editor.getByRole('link', { name: 'Googleマップを開く' })).toHaveAttribute('href', 'https://www.google.com/maps');
    expect(forbiddenResponses).toEqual([]);
    await returnToMovementSettingsFromDistanceGuide(editor);
    await expect(editor.getByRole('heading', { name: 'ガソリン代を設定' })).toBeVisible();
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(editor.getByRole('heading', { name: '費用一覧' })).toBeVisible();
    await editor.locator('.cds--modal-footer').getByRole('button', { name: '閉じる', exact: true }).click();
    await expect(editor).toHaveCount(0);

    setSmokePhase('React recorded amount persistence and cancellation');
    const paymentCar = page.locator('.settlement-car').filter({ has: page.locator('.settlement-car-name', { hasText: '仮参加者D車' }) });
    const expectedPayment = (await paymentCar.locator('.settlement-car-total strong').textContent()).trim();
    await paymentCar.getByRole('button', { name: '支払いを記録', exact: true }).click();
    await expect(paymentCar.getByRole('button', { name: '記録を確認', exact: true })).toBeEnabled();
    await expect(paymentCar.getByText(`受け渡し済み ${expectedPayment}`, { exact: true })).toBeVisible();
    await page.reload();
    await waitForSmokeRoomReady(page, updatedSmokeMarker);
    await expect(paymentCar.getByText(`受け渡し済み ${expectedPayment}`, { exact: true })).toBeVisible();
    await paymentCar.getByRole('button', { name: '記録を確認', exact: true }).click();
    const receiptDialog = page.getByRole('dialog', { name: '仮参加者Dの受け渡し記録', exact: true });
    await receiptDialog.getByRole('button', { name: `${expectedPayment}の記録を取り消す`, exact: true }).click();
    await expect(paymentCar.getByRole('button', { name: '支払いを記録', exact: true })).toBeEnabled();
    await page.reload();
    await waitForSmokeRoomReady(page, updatedSmokeMarker);
    await expect(paymentCar.getByText('未払い', { exact: true })).toBeVisible();

    setSmokePhase('React persistence reload');
    await page.reload();
    await waitForSmokeRoomReady(page, updatedSmokeMarker);

    if (mode === 'root') {
      setSmokePhase('React alias validation');
      const routePage = await page.context().newPage();
      failurePage = routePage;
      try {
        const reactAlias = new URL('/circle-kikaku-tools/react/', 'https://mutoshiki.github.io');
        reactAlias.searchParams.set('room', roomId);
        await routePage.goto(reactAlias.toString());
        await waitForProductionBuildManifest(routePage);
        await waitForSmokeRoomReady(routePage, updatedSmokeMarker);
        setSmokePhase('React alias reload');
        await routePage.reload();
        await waitForProductionBuildManifest(routePage);
        await waitForSmokeRoomReady(routePage, updatedSmokeMarker);

        setSmokePhase('legacy URL compatibility');
        await openLegacyAlias(routePage, { roomId, view: 'seisan', expectedRoomName: updatedSmokeMarker });
      } catch (error) {
        await diagnostics.capturePage(routePage);
        failureScreenshotCaptured = await captureFailureScreenshot(routePage);
        throw error;
      } finally {
        await routePage.close();
        failurePage = page;
      }
    }

    if (mode === 'compatibility') {
      setSmokePhase('legacy URL compatibility');
      await openLegacyAlias(page, { roomId, view: 'seisan', expectedRoomName: updatedSmokeMarker });
      await page.goto(`${productionPath}?room=${roomId}&view=seisan`);
      await expect(page.getByRole('tabpanel', { name: '精算', exact: true })).toBeVisible();
    }
    await Promise.all(identityToolkitResponseTasks);
    expect(consoleErrors, [
      'Unexpected browser console/page errors:',
      consoleErrors.join('\n'),
      'Identity Toolkit request diagnostics (query strings omitted):',
      identityToolkitDiagnostics.join('\n') || '(none)',
    ].join('\n')).toEqual([]);
    expect(forbiddenResponses).toEqual([]);
  } catch (error) {
    await diagnostics.capturePage(failurePage);
    if (!failureScreenshotCaptured) await captureFailureScreenshot(failurePage);
    throw error;
  } finally {
    try {
      if (roomSeeded) {
        setSmokePhase('smoke room cleanup');
        const context = page.context();
        if (!page.isClosed()) await page.close();
        const cleanupPage = await context.newPage();
        try {
          await cleanupPage.goto('https://mutoshiki.github.io/circle-kikaku-tools/', { waitUntil: 'domcontentloaded' });
          await cleanupProductionSmokeRoom(cleanupPage, { config, roomId, marker: smokeMarker });
        } finally {
          await cleanupPage.close();
        }
      }
    } finally {
      diagnostics.dispose();
      await diagnostics.flush(getDiagnosticsPath());
    }
  }
});

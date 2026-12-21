import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createEventWorkspace, projectEventTypeCacheKey, workspaceCacheKey } from '../../src/services/project-workspace.js';
import { createNormalLotteryRoom } from '../helpers/normal-lottery-room.mjs';

test('a confirmed hike reaches allocation, plan prefill, and local CSV export', async ({ page }) => {
  const roomId = 'SYNTHETIC-HIKE-HANDOFF';
  const room = createNormalLotteryRoom({ cars: 2 });
  const sync = room.meta.applicationSync;
  Object.assign(sync, { title: room.roomName, eventDate: '2027-04-25', responseCount: Object.keys(sync.applicants).length });
  const studentIds = Object.fromEntries(Object.keys(sync.applicants).map((key, index) => [key, '26T9' + String(index + 1).padStart(3, '0') + 'A']));
  await page.addInitScript(({ entries, applicants, studentIds }) => {
    for (const [key, value] of entries) if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    window.addEventListener('tozan:runtime-ready', event => {
      if (event.detail?.runtime) window.__fixturePlan = event.detail.runtime;
    });
    window.__REACT_EXTERNAL_ADAPTERS__ = {
      async handoff(payload) {
        window.__fixtureHandoff = payload;
        return { ok: true, filename: 'synthetic-hike-participants.csv', participants: payload.responses.split(',').map(key => ({ name: applicants[key].name, studentId: studentIds[key] })) };
      },
    };
  }, { entries: [
    [projectEventTypeCacheKey(roomId), 'hike'],
    [workspaceCacheKey(roomId), JSON.stringify(createEventWorkspace('hike'))],
    ['sanpo-react:v1:' + roomId + ':room', JSON.stringify(room)],
  ], applicants: sync.applicants, studentIds });

  await page.goto('/?room=' + roomId + '&view=participants&handoff=h_' + 'A'.repeat(48));
  await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
  await page.getByRole('button', { name: '抽選する', exact: true }).click();
  await page.getByRole('button', { name: 'この10人で確定', exact: true }).click();
  await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: '企画ホームへ' }).click();
  await page.getByRole('button', { name: '車割を作る', exact: true }).click();
  await page.getByRole('button', { name: 'ランダムに割り当てる', exact: true }).click();
  await page.getByRole('dialog', { name: 'ランダム割り当て' }).getByRole('button', { name: '割り当てる', exact: true }).click();
  await expect.poll(() => page.evaluate(id => Object.values(JSON.parse(localStorage.getItem('sanpo-react:v1:' + id + ':room')).allocations.car.placements).filter(item => item.kind === 'member').length, roomId)).toBe(10);

  await page.getByRole('link', { name: '企画ホームへ' }).click();
  await page.getByRole('button', { name: '班割を作る', exact: true }).click();
  for (const [index, name] of ['佐藤 太郎', '鈴木 花子'].entries()) {
    await page.getByRole('button', { name: index === 0 ? '班を作る' : '班を追加', exact: true }).click();
    const team = page.getByRole('dialog', { name: '班を追加', exact: true });
    await team.getByRole('combobox', { name: '班長', exact: true }).selectOption({ label: name });
    await team.getByRole('spinbutton', { name: '定員（班長を含む）' }).fill('5');
    await team.getByRole('button', { name: '班を追加', exact: true }).click();
  }
  await page.getByRole('button', { name: 'ランダムに割り当てる', exact: true }).click();
  await page.getByRole('dialog', { name: 'ランダム割り当て' }).getByRole('button', { name: '割り当てる', exact: true }).click();
  await expect.poll(() => page.evaluate(id => Object.values(JSON.parse(localStorage.getItem('sanpo-react:v1:' + id + ':room')).allocations.team.placements).filter(item => item.kind === 'member').length, roomId)).toBe(10);

  await page.getByRole('link', { name: '企画ホームへ' }).click();
  await page.getByRole('button', { name: '登山計画書を作る・確認する', exact: true }).click();
  await expect(page.locator('#eventDate')).toHaveValue('2027-04-25');
  await page.evaluate(() => {
    const values = {
      meetingTime: '07:30', meetingPlace: '架空駅 東口', rainPolicy: '雨天中止', plannerStudentId: '26T9000A',
      plannerName: '架空 企画者', plannerPhone: '090-0000-0000', baseName: '架空 留守本部', basePhone: '090-0000-0001',
      mountainName: '架空山', areaMunicipality: '架空町', drinkLiters: '2.0', durationMinutes: '160',
      distanceKm: '4.4', ascentM: '220', descentM: '220', police1Name: '架空警察署', police1Phone: '026-000-0000',
    };
    for (const [id, value] of Object.entries(values)) document.getElementById(id).value = value;
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 400;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 400, 400);
    context.strokeRect(40, 40, 320, 320);
    const route = canvas.toDataURL();
    const app = window.__fixturePlan;
    app.state.metrics = { durationMinutes: 160, distanceKm: 4.4, ascentM: 220, descentM: 220 };
    app.state.routeImage = route;
    app.state.itinerary = [
      { time: '08:00', place: '架空登山口', major: true, restMinutes: 0 },
      { time: '09:20', place: '架空山頂', major: true, restMinutes: 0 },
    ];
    app.state.uploads = [{ id: 'route', name: 'route.png', url: route, kind: 'route', classification: 'route', routeSource: true }];
    app.state.step = 2;
    app.state.maxReachedStep = 2;
    app.goToStep(3);
  });
  await expect(page.locator('#document-preview')).toContainText('架空山登山計画書');
  await expect(page.locator('#document-preview')).toContainText('架空登山口');

  await page.getByRole('link', { name: '企画ホームへ' }).click();
  await page.getByRole('button', { name: '学務担当への引き継ぎを作る', exact: true }).click();
  await page.getByRole('button', { name: 'CSVを作成', exact: true }).click();
  const exported = page.waitForEvent('download');
  await page.getByRole('dialog', { name: '学務書類用CSV' }).getByRole('button', { name: 'CSVを作成', exact: true }).click();
  const download = await exported;
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv).toMatch(/^\uFEFF"学籍番号","氏名"\r\n/);
  expect(csv.trim().split(/\r?\n/)).toHaveLength(11);
  const payload = await page.evaluate(() => window.__fixtureHandoff);
  expect(payload.responses.split(',')).toHaveLength(9);
  for (const key of Object.keys(sync.applicants)) {
    if (payload.responses.split(',').includes(key)) expect(csv).toContain(studentIds[key]);
    else expect(csv).not.toContain(studentIds[key]);
  }
  if (process.env.SANPO_SYNTHETIC_HANDOFF_PATH) await download.saveAs(process.env.SANPO_SYNTHETIC_HANDOFF_PATH);
});

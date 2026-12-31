import { isToolUnderMaintenance } from '../../src/services/project-workspace.js';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createEventWorkspace, projectEventTypeCacheKey, workspaceCacheKey } from '../../src/services/project-workspace.js';
import { createNormalLotteryRoom } from '../helpers/normal-lottery-room.mjs';

for (const route of ['external applicants', 'already selected participants']) {
  test(`${route} can be announced and exported for a hike`, async ({ page }) => {
    const drawLottery = route === 'external applicants';
    const names = ['架空 花子', '架空 太郎', '架空 次郎'];
    let selected = names.slice(0, 2);
    await page.addInitScript(() => {
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { async writeText(value) { copied = value; }, async readText() { return copied; } },
      });
    });
    const button = name => page.getByRole('button', { name, exact: true });
    const home = () => page.getByRole('link', { name: '企画ホームへ', exact: true }).click();
    await page.goto('/?screen=create');
    await page.locator('label[for="project-type-hike"]').click();
    await button('企画を作成').click();
    await button('既に別のGoogleフォームで募集した場合はこちら').click();
    const registration = page.getByRole('dialog', { name: '参加者を登録' });
    await registration.getByText(drawLottery ? 'まだ参加者を決めていない（応募者）' : '参加が決まった人', { exact: true }).click();
    await registration.getByRole('textbox', { name: '回答表', exact: true }).fill(['氏名', ...(drawLottery ? names : selected)].join('\n'));
    await button('読み取り結果を確認').click();
    await registration.getByRole('button', { name: drawLottery ? '応募者を取り込む' : '参加者を登録', exact: true }).click();
    await expect(registration).toHaveCount(0);

    if (drawLottery) {
      await home();
      await expect(button('発表文を作る')).toHaveCount(0);
      await button('書類用の引き継ぎ').click();
      await expect(page.getByRole('heading', { name: isToolUnderMaintenance('submission-documents') ? '書類用の引き継ぎは改修中です' : '先に参加者を確定する' })).toBeVisible();
      await expect(button('CSVを作成')).toHaveCount(0);
      if (isToolUnderMaintenance('submission-documents')) {
        await home();
        await button('応募者を確認して参加者を決める').click();
      } else {
        await button('参加者を開く').click();
      }
      await button('参加者を抽選').click();
      await page.getByRole('spinbutton', { name: '参加人数' }).fill('2');
      await button('抽選する').click();
      const results = page.getByRole('region', { name: '抽選結果', exact: true });
      selected = await results.getByText(/^架空 /).allTextContents();
      expect(selected).toHaveLength(2);
      await button('この2人で確定').click();
      await page.getByRole('dialog', { name: '参加者を確定しますか？' }).getByRole('button', { name: '確定する', exact: true }).click();
      await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
    }

    await home();
    await page.reload();
    await button('発表文を作る').click();
    const announcement = page.getByRole('textbox', { name: '発表文' });
    const generated = await announcement.inputValue();
    for (const name of names) {
      expect(generated.includes(name)).toBe(selected.includes(name));
    }
    const edited = generated + '\n当日の連絡事項';
    await announcement.fill(edited);
    await button('発表文をコピー').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(edited);
    await page.keyboard.press('Escape');

    await button('書類用の引き継ぎ').click();
    if (isToolUnderMaintenance('submission-documents')) {
      await expect(page.getByRole('heading', { name: '書類用の引き継ぎは改修中です' })).toBeVisible();
      await expect(button('CSVを作成')).toHaveCount(0);
      return;
    }
    await button('CSVを作成').click();
    const exportDialog = page.getByRole('dialog', { name: '手元の名簿をCSVで保存' });
    const downloaded = page.waitForEvent('download');
    await exportDialog.getByRole('button', { name: 'CSVを保存', exact: true }).click();
    const download = await downloaded;
    const csv = await readFile(await download.path(), 'utf8');
    const [header, ...rows] = csv.trimEnd().split('\r\n');
    expect(header).toBe('\uFEFF"学籍番号","氏名"');
    expect(rows.sort()).toEqual(selected.map(name => `"","${name}"`).sort());
  });
}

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
  await page.getByRole('region', { name: '機能', exact: true }).getByRole('button', { name: '登山計画書', exact: true }).click();
  if (isToolUnderMaintenance('mountain-plan')) {
    await expect(page.getByRole('heading', { name: '登山計画書メーカーは改修中です' })).toBeVisible();
    return;
  }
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
  await page.getByRole('region', { name: '機能', exact: true }).getByRole('button', { name: '書類用の引き継ぎ', exact: true }).click();
  await page.getByRole('button', { name: 'CSVを作成', exact: true }).click();
  const exported = page.waitForEvent('download');
  await page.getByRole('dialog', { name: '書類作成用の引き継ぎデータ' }).getByRole('button', { name: 'CSVを作成', exact: true }).click();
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

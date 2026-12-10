import { test, expect } from '@playwright/test';
import { createRoomStore } from '../../src/store/room-store.js';
import { lotteryConditionsKey, lotteryCandidates } from '../../src/services/participant-lottery.js';
import { createNormalLotteryRoom, normalHostName } from '../helpers/normal-lottery-room.mjs';
import { createTemplateWorkspace, workspaceCacheKey } from '../../src/services/project-workspace.js';
const roomId='LOTTERY-BROWSER'; const key=`sanpo-react:v1:${roomId}:room`;
const initial=createNormalLotteryRoom();
async function start(page, initialRoom=initial){
 await page.addInitScript(({key,initial})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(initial));},{key,initial:initialRoom});
 await page.goto(`/?room=${roomId}&view=participants`);
 await page.getByRole('button',{name:'参加者を抽選',exact:true}).click();
}
for (const cars of [4, 5]) test(`ordinary ${cars}-car room draws a full roster and fills every seat through normal car allocation`,async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await start(page,createNormalLotteryRoom({cars}));
 await expect(page.getByLabel('参加人数',{exact:true})).toHaveValue(String(cars*5));
 await expect(page.getByRole('checkbox',{name:'佐藤 太郎の車を使う',exact:true})).toBeHidden();
 await expect(page.getByRole('button',{name:'自分で選ぶ',exact:true})).toBeHidden();
 for(const colorScheme of ['light','dark']){await page.emulateMedia({colorScheme});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 await expect(page.locator('.lottery-results .lottery-result-row')).toHaveCount(cars*5);
 await expect(page.locator('.lottery-results input[type="checkbox"]')).toHaveCount(0);
 await expect(page.getByRole('region',{name:'抽選結果'}).getByText('佐藤 太郎',{exact:true})).toBeVisible();
 expect(Object.keys((await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)).participants)).toHaveLength(1);
 await page.getByRole('button',{name:'名簿へ戻る',exact:true}).click();
 await page.getByRole('button',{name:'参加者を抽選',exact:true}).click();
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 await page.getByRole('button',{name:`この${cars*5}人で確定`,exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByText('確定済み',{exact:true})).toBeVisible();
 await page.getByRole('tab',{name:'車割',exact:true}).click();
 await page.getByRole('button',{name:'ランダムに割り当てる',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:'割り当てる',exact:true}).click();
 await expect(page.getByText('全員割り当て済み',{exact:true})).toBeVisible();
 await page.reload();
 const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 expect(Object.keys(saved.participants)).toHaveLength(cars*5);
 const groups=Object.values(saved.allocations.car.groups);expect(groups).toHaveLength(cars);
 for(const group of groups)expect(Object.values(saved.allocations.car.placements).filter(p=>p.kind==='member'&&p.groupId===group.id)).toHaveLength(5);
 expect(errors).toEqual([]);
});
test('optional conditions and member edits open only when requested',async({page})=>{
 await start(page);
 await page.getByRole('button',{name:'抽選条件を変更',exact:true}).click();
 await page.getByRole('checkbox',{name:'鈴木 花子の車を使う',exact:true}).uncheck({force:true});
 await expect(page.getByLabel('参加人数',{exact:true})).toHaveValue('15');
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 await page.getByRole('button',{name:'抽選結果の操作',exact:true}).click();
 await page.getByRole('menuitem',{name:'メンバーを変更',exact:true}).click();
 const driver=page.getByRole('checkbox',{name:'佐藤 太郎を参加者に含める',exact:true});await expect(driver).toBeDisabled();await expect(driver).toBeChecked();
 await page.getByRole('button',{name:'抽選結果の操作',exact:true}).click();
 await page.getByRole('menuitem',{name:'抽選条件を変更',exact:true}).click();
 await expect(page.getByRole('region',{name:'抽選結果'})).toHaveCount(0);
});
test('missing capacity and invalid counts block drawing',async({page})=>{
 await start(page);
 await page.getByRole('button',{name:'抽選条件を変更',exact:true}).click();
 await page.getByLabel('佐藤 太郎の同乗可能人数',{exact:true}).fill('');
 await expect(page.getByRole('button',{name:'抽選する',exact:true})).toBeDisabled();
 await page.getByLabel('佐藤 太郎の同乗可能人数',{exact:true}).fill('0');
 await page.getByLabel('参加人数',{exact:true}).fill('1');
 await expect(page.getByRole('button',{name:'抽選する',exact:true})).toBeDisabled();
 await page.getByLabel('参加人数',{exact:true}).fill('20');
 await expect(page.getByText('参加人数が車の乗車可能人数を超えています',{exact:true})).toBeVisible();
});
test('removing an existing vehicle still requires impact confirmation and cancel returns focus',async({page})=>{
 const store=createRoomStore({initial});const candidates=lotteryCandidates(store.getSnapshot(),store.domain.applicants);
 store.command('confirmLottery',{conditionsKey:lotteryConditionsKey(store.getSnapshot()),selectedKeys:candidates.map(c=>c.key),vehicles:Object.fromEntries(candidates.filter(c=>c.vehicle).map(c=>[c.key,{enabled:true,capacity:c.capacity}]))});
 await start(page,structuredClone(store.getSnapshot()));
 await page.getByRole('button',{name:'抽選条件を変更',exact:true}).click();
 await page.getByRole('checkbox',{name:'鈴木 花子の車を使う',exact:true}).uncheck({force:true});
 await page.getByLabel('参加人数',{exact:true}).fill('25');
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 const button=page.getByRole('button',{name:'この25人で確定',exact:true});await button.click();
 const dialog=page.getByRole('dialog',{name:'参加者を確定しますか？',exact:true});await expect(dialog).toContainText('鈴木 花子');await expect(dialog).toContainText('未割り当て');
 await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();await expect(button).toBeFocused();
});

test('tab editor is a permanent tab with keyboard navigation even when every tool is hidden',async({page})=>{
 const workspace=createTemplateWorkspace({templateId:'personal'});
 for(const tool of Object.values(workspace.tools))tool.pinned=false;
 await page.addInitScript(({key,workspace})=>localStorage.setItem(key,JSON.stringify(workspace)),{key:workspaceCacheKey('LOTTERY-TABS'),workspace});
 await page.goto('/?room=LOTTERY-TABS&view=tools');
 const edit=page.getByRole('tab',{name:'タブを編集',exact:true});
 await expect(edit).toHaveAttribute('aria-selected','true');
 await expect(page.getByRole('tab')).toHaveCount(1);
 await page.getByRole('button',{name:'その他の操作',exact:true}).click();
 await expect(page.getByRole('menuitem',{name:'タブを編集',exact:true})).toHaveCount(0);
 await page.keyboard.press('Escape');
 await page.getByRole('checkbox',{name:'参加者',exact:true}).check({force:true});
 const participants=page.getByRole('tab',{name:'参加者',exact:true});
 await expect(participants).toBeVisible();
 await edit.focus();await page.keyboard.press('ArrowLeft');await page.keyboard.press('Enter');
 await expect(participants).toHaveAttribute('aria-selected','true');
});

test('zero-person confirmation has its own empty state',async({page})=>{
 await start(page);
 await page.getByRole('button',{name:'抽選条件を変更',exact:true}).click();
 await page.getByRole('checkbox',{name:`${normalHostName}を固定`,exact:true}).uncheck({force:true});
 for(const name of ['佐藤 太郎の車を使う','鈴木 花子の車を使う','高橋 健の車を使う','田中 葵の車を使う']) await page.getByRole('checkbox',{name,exact:true}).uncheck({force:true});
 await page.getByLabel('参加人数',{exact:true}).fill('0');
 await page.getByRole('button',{name:'抽選する',exact:true}).click();
 await page.getByRole('button',{name:'この0人で確定',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:'確定する',exact:true}).click();
 await expect(page.getByText('参加者は0人で確定しています。「参加者を抽選」から変更できます。',{exact:true})).toBeVisible();
});

test('duplicate applicant names remain separate and are flagged for review', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const roomId = 'LOTTERY-DUPLICATE-NAMES';
 const room = createNormalLotteryRoom();
 room.meta.applicationSync.applicants['driver-1'].name = '佐藤 太郎';
 room.meta.applicationSync.applicants['driver-2'].name = '佐藤  太郎';
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect(page.getByText('同じ氏名の応募者がいます', { exact: true })).toBeVisible();
 const duplicateRows = page.locator('.participant-row').filter({ hasText: '佐藤 太郎' });
 await expect(duplicateRows).toHaveCount(2);
 await expect(duplicateRows.getByText('同名', { exact: true })).toHaveCount(2);
 await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
 await expect(page.locator('.lottery-settings')).toHaveCount(1);
 await expect(page.getByText('同名の回答と参加者の対応を確認してください。フォームの表示名を区別してからやり直してください。', { exact: true })).toBeVisible();
 await expect(page.getByRole('button', { name: '抽選する', exact: true })).toBeDisabled();
});

test('a manual roster name conflicting with a response is warned before opening lottery', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const roomId = 'LOTTERY-MANUAL-RESPONSE-NAME-CONFLICT';
 const room = createNormalLotteryRoom();
 room.participants = { manual: { id: 'manual', name: '佐藤太郎', grade: 2, canDrive: false, capacity: 0 } };
 room.allocations.car.placements = {};
 room.allocations.team.placements = {};
 room.meta.applicationSync.applicants = { response1: { name: '佐藤 太郎', grade: 2, canDrive: false, capacity: 0 } };
 room.meta.applicationSync.responseCount = 1;
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect(page.getByText('同じ氏名の応募者と参加者がいます', { exact: true })).toBeVisible();
 const conflictRows = page.locator('.participant-row').filter({ hasText: /佐藤\s*太郎/ });
 await expect(conflictRows).toHaveCount(2);
 await expect(conflictRows.getByText('同名', { exact: true })).toHaveCount(2);
 await expect(page.getByRole('button', { name: '参加者を抽選', exact: true })).toBeEnabled();
 await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
 await expect(page.getByText('同名の回答と参加者の対応を確認してください。フォームの表示名を区別してからやり直してください。', { exact: true })).toBeVisible();
 await expect(page.getByRole('button', { name: '抽選する', exact: true })).toBeDisabled();
});

test('responses mapped to the same participant are flagged in the roster before lottery', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const roomId = 'LOTTERY-SHARED-APPLICANT-ID';
 const room = createNormalLotteryRoom();
 const participantId = Object.keys(room.participants)[0];
 room.meta.applicantParticipantIds = { 'driver-1': participantId, 'driver-2': participantId };
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect(page.getByText('応募者が同じ参加者に結び付いています', { exact: true })).toBeVisible();
 const mappedRows = page.locator('.participant-row').filter({ hasText: /佐藤 太郎|鈴木 花子/ });
 await expect(mappedRows).toHaveCount(2);
 await expect(mappedRows.getByText('対応重複', { exact: true })).toHaveCount(2);
 await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
 await expect(page.getByText('同名の回答と参加者の対応を確認してください。フォームの表示名を区別してからやり直してください。', { exact: true })).toBeVisible();
 await expect(page.getByRole('button', { name: '抽選する', exact: true })).toBeDisabled();
});

test('same-name applicants with distinct explicit participant IDs are resolved and remain drawable', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const roomId = 'LOTTERY-DISTINCT-IDS-SAME-NAME';
 const room = createNormalLotteryRoom();
 const firstId = 'mapped-applicant-a';
 const secondId = 'mapped-applicant-b';
 room.participants = {
  [firstId]: { id: firstId, name: '応募者 A', grade: 2, canDrive: false, capacity: 0 },
  [secondId]: { id: secondId, name: '応募者 B', grade: 2, canDrive: false, capacity: 0 },
 };
 room.allocations.car.groups = {}; room.allocations.car.placements = {};
 room.allocations.team.groups = {}; room.allocations.team.placements = {};
 room.meta.applicationSync.applicants = {
  'response-1': { name: '佐藤 太郎', grade: 2, canDrive: false, capacity: 0 },
  'response-2': { name: '佐藤　太郎', grade: 2, canDrive: false, capacity: 0 },
 };
 room.meta.applicationSync.responseCount = 2;
 room.meta.participantSelectionConfirmed = false;
 room.meta.applicantParticipantIds = { 'response-1': firstId, 'response-2': secondId };
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect(page.locator('[role=status]').filter({ hasText: '同じ氏名' })).toHaveCount(0);
 const duplicateRows = page.locator('.participant-row').filter({ hasText: /佐藤\s*太郎/ });
 await expect(duplicateRows).toHaveCount(2);
 await expect(duplicateRows.getByText('同名', { exact: true })).toHaveCount(0);
 await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
 await page.getByLabel('参加人数', { exact: true }).fill('2');
 await expect(page.getByRole('button', { name: '抽選する', exact: true })).toBeEnabled();
 await page.getByRole('button', { name: '抽選する', exact: true }).click();
 await page.getByRole('button', { name: 'この2人で確定', exact: true }).click();
 if (await page.getByRole('dialog', { name: '参加者を確定しますか？', exact: true }).count()) await page.getByRole('dialog').getByRole('button', { name: '確定する', exact: true }).click();
 await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
 await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)).meta.participantSelectionConfirmed, key)).toBe(true);
 const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
 expect(Object.keys(saved.participants)).toHaveLength(2);
 expect(saved.meta.applicantParticipantIds).toEqual({ 'response-1': firstId, 'response-2': secondId });
 expect(saved.meta.participantSelectionConfirmed).toBe(true);
});

test('duplicate manual participants unrelated to applicants do not create a lottery conflict', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const roomId = 'LOTTERY-MANUAL-ONLY-DUPLICATES';
 const room = createNormalLotteryRoom();
 const [ownerId, owner] = Object.entries(room.participants)[0];
 room.participants = {
  [ownerId]: owner,
  'manual-hanako-a': { id: 'manual-hanako-a', name: '手動 花子', grade: 2, canDrive: false, capacity: 0 },
  'manual-hanako-b': { id: 'manual-hanako-b', name: '手動花子', grade: 2, canDrive: false, capacity: 0 },
 };
 room.allocations.car.placements = {};
 room.allocations.team.placements = {};
 room.meta.applicationSync.applicants = {
  unrelated1: { name: '応募 花子', grade: 2, canDrive: true, capacity: 4 },
  unrelated2: { name: '応募 太郎', grade: 2, canDrive: false, capacity: 0 },
 };
 room.meta.applicationSync.responseCount = 2;
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect.soft(page.locator('[role=status]').filter({ hasText: '同じ氏名' })).toHaveCount(0);
 const manualRows = page.locator('.participant-row').filter({ hasText: /手動\s*花子/ });
 await expect(manualRows).toHaveCount(2);
 await expect.soft(manualRows.getByText('同名', { exact: true })).toHaveCount(0);
 await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
 await expect.soft(page.getByRole('button', { name: '抽選する', exact: true })).toBeEnabled();
});

test('an unknown linked-form response count does not claim that there are no applicants', async ({ page }) => {
 const roomId = 'LOTTERY-UNKNOWN-RESPONSE-COUNT';
 const store = createRoomStore({ initial: {} });
 store.command('rename', { name: '回答数未確認の企画' });
 store.receiveApplicationMetadata({ kind: 'formApplicationSync', version: 2, formId: 'unknown-count-form', formUrl: 'https://docs.google.com/forms/d/unknown-count/viewform', applicants: {} });
 const room = store.getSnapshot();
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect(page.getByRole('heading', { name: '応募者数を確認できません', exact: true })).toBeVisible();
 await expect(page.getByRole('heading', { name: '応募フォームへの回答はまだありません', exact: true })).toHaveCount(0);
});

test('an unknown linked-form count stays unknown when a manual participant is present', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const roomId = 'LOTTERY-UNKNOWN-COUNT-WITH-MANUAL';
 const store = createRoomStore({ initial: {} });
 store.command('rename', { name: '応募数未確認の手入力企画' });
 store.command('addParticipants', { people: [{ name: '手入力参加者 一郎' }] });
 store.receiveApplicationMetadata({ kind: 'formApplicationSync', version: 2, formId: 'unknown-with-manual', formUrl: 'https://docs.google.com/forms/d/unknown-count/viewform', applicants: {} });
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room: store.getSnapshot() });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect(page.getByRole('heading', { name: /応募者数未確認/ })).toBeVisible();
 await expect(page.getByText('応募者 0人', { exact: true })).toHaveCount(0);
 await expect(page.locator('.section-heading h2')).toContainText('参加者 1人');
 await expect(page.getByText('手入力参加者 一郎', { exact: true })).toBeVisible();
});

test('a confirmed zero response count stays distinct from an unknown count with a manual participant', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const roomId = 'LOTTERY-KNOWN-ZERO-WITH-MANUAL';
 const store = createRoomStore({ initial: {} });
 store.command('rename', { name: '応募0件の手入力企画' });
 store.command('addParticipants', { people: [{ name: '手入力参加者 三郎' }] });
 store.receiveApplicationMetadata({ kind: 'formApplicationSync', version: 2, formId: 'zero-with-manual', formUrl: 'https://docs.google.com/forms/d/zero/viewform', responseCount: 0, applicants: {} });
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room: store.getSnapshot() });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect(page.locator('.section-heading h2')).toContainText('応募者 0人');
 await expect(page.getByText('応募者数未確認', { exact: true })).toHaveCount(0);
 await expect(page.getByText('応募者を読み込んでいます', { exact: true })).toHaveCount(0);
});

test('a known response count remains visible while applicant rows are pending beside a manual participant', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const roomId = 'LOTTERY-KNOWN-COUNT-PENDING-WITH-MANUAL';
 const store = createRoomStore({ initial: {} });
 store.command('rename', { name: '応募行読込待ちの手入力企画' });
 store.command('addParticipants', { people: [{ name: '手入力参加者 二郎' }] });
 store.receiveApplicationMetadata({ kind: 'formApplicationSync', version: 2, formId: 'pending-with-manual', formUrl: 'https://docs.google.com/forms/d/pending/viewform', responseCount: 24, applicants: {} });
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room: store.getSnapshot() });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect(page.getByRole('heading', { name: /応募者 24人/ })).toBeVisible();
 await expect(page.getByText('応募者を読み込んでいます', { exact: true })).toBeVisible();
 await expect(page.getByText('応募者 0人', { exact: true })).toHaveCount(0);
});
test('an explicit unconfirmed same-name response stays separate from a manual participant without read-side writes', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const roomId = 'LOTTERY-UNCONFIRMED-MANUAL-RESPONSE-SAME-NAME';
 const store = createRoomStore({ initial: { meta: { participantSelectionConfirmed: false } } });
 store.command('rename', { name: '未確定の同姓企画' });
 store.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
 expect(store.getSnapshot().meta.participantSelectionConfirmed).toBe(false);
 store.receiveApplicationMetadata({ kind: 'formApplicationSync', version: 2, formId: 'unconfirmed-same-name', responseCount: 1, applicants: { response1: { name: '手動 花子', grade: 4, canDrive: true, capacity: 3 } } });
 const room = structuredClone(store.getSnapshot());
 expect(room.meta.participantSelectionConfirmed).toBe(false);
 const before = structuredClone(room);
 const key = `sanpo-react:v1:${roomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key, room });
 await page.goto(`/?room=${roomId}&view=participants`);
 await expect(page.locator('[role=status]').filter({ hasText: '同じ氏名' })).toBeVisible();
 await expect(page.locator('.participant-row').filter({ hasText: '手動 花子' })).toHaveCount(2);
 await expect(page.locator('.participant-row').getByText('同名', { exact: true })).toHaveCount(2);
 await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)).toEqual(before);
 await page.getByRole('button', { name: '参加者を抽選', exact: true }).click();
 await expect(page.getByRole('button', { name: '抽選する', exact: true })).toBeDisabled();
 await expect(page.locator('.lottery-fixed input[type="checkbox"]')).toHaveCount(2);
 await page.reload();
 await expect(page.locator('.participant-row').filter({ hasText: '手動 花子' })).toHaveCount(2);
 await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)).toEqual(before);
});

test('a markerless name match stays unresolved, while explicit legacy participant IDs remain confirmed', async ({ page }, testInfo) => {
 if (testInfo.project.name.includes('mobile')) await page.setViewportSize({ width: 390, height: 667 });
 const unresolvedRoomId = 'LOTTERY-LEGACY-MARKERLESS-AMBIGUOUS';
 const unresolvedStore = createRoomStore({ initial: {} });
 unresolvedStore.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
 unresolvedStore.receiveApplicationMetadata({ kind: 'formApplicationSync', version: 2, formId: 'legacy-markerless-ambiguous', responseCount: 1, applicants: { response1: { name: '手動 花子', grade: 4, canDrive: true, capacity: 3 } } });
 const unresolved = structuredClone(unresolvedStore.getSnapshot());
 expect(unresolved.meta.participantSelectionConfirmed).toBeUndefined();
 const unresolvedKey = `sanpo-react:v1:${unresolvedRoomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key: unresolvedKey, room: unresolved });
 await page.goto(`/?room=${unresolvedRoomId}&view=participants`);
 await expect(page.locator('[role=status]').filter({ hasText: '同じ氏名' })).toBeVisible();
 await expect(page.locator('.participant-row').filter({ hasText: '手動 花子' })).toHaveCount(2);
 await expect(page.locator('.participant-row').getByText('同名', { exact: true })).toHaveCount(2);
 await expect(page.getByText('確定済み', { exact: true })).toHaveCount(0);
 await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)), unresolvedKey)).toEqual(unresolved);

 const confirmedRoomId = 'LOTTERY-LEGACY-MAPPED-CONFIRMED';
 const confirmedSource = createRoomStore({ initial: {} });
 confirmedSource.command('addParticipants', { people: [{ name: '応募者 太郎', grade: 3 }] });
 const confirmed = structuredClone(confirmedSource.getSnapshot());
 confirmed.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'legacy-mapped-confirmed', responseCount: 1, applicants: { response1: { name: '応募者 太郎', grade: 3, canDrive: false, capacity: 0 } } };
 confirmed.meta.applicantParticipantIds = { response1: Object.keys(confirmed.participants)[0] };
 delete confirmed.meta.participantSelectionConfirmed;
 const confirmedKey = `sanpo-react:v1:${confirmedRoomId}:room`;
 await page.addInitScript(({ key, room }) => localStorage.setItem(key, JSON.stringify(room)), { key: confirmedKey, room: confirmed });
 await page.goto(`/?room=${confirmedRoomId}&view=participants`);
 await expect(page.getByText('確定済み', { exact: true })).toBeVisible();
 await expect(page.locator('.participant-row').filter({ hasText: '応募者 太郎' })).toHaveCount(1);
 await expect(page.getByRole('button', { name: '参加者を抽選', exact: true })).toBeEnabled();
 await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)), confirmedKey)).toEqual(confirmed);
});

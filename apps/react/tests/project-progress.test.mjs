import test from 'node:test';
import assert from 'node:assert/strict';
import { createDomain } from '../src/domain/index.js';
import { fixture } from './reference.mjs';
import { seedDebugScenario } from '../src/services/debug-sample-project.js';
import { getProjectProgress } from '../src/services/project-progress.js';
import { createRoomStore } from '../src/store/room-store.js';
import { prepareSettlementFunding, settlementFunding } from '../src/services/settlement-funding.js';
import { prepareTransfer, settlementTransfers, transferView } from '../src/services/settlement-transfers.js';

const domain = createDomain();
const room = domain.canonical.emptyRoom();
const read = (options = {}) => getProjectProgress({ domain, room, ...options });

test('new project type adds only the relevant preparation tasks', () => {
  assert.deepEqual(read({ eventType: 'hike' }).groups[2].tasks.map(task => task.tool), ['car', 'team', 'mountain-plan', 'submission-documents']);
  for (const eventType of ['ski', 'outing', undefined]) {
    const progress = read({ eventType });
    assert.deepEqual(progress.groups[2].tasks.map(task => task.tool), ['car']);
    assert.equal(progress.next.tool, 'application-form');
    assert.equal(progress.summary, '応募フォーム未作成');
  }
});

test('a linked form and participant selection waiting for shared save', () => {
  const linked = {
    ...room,
    meta: {
      participantSelectionConfirmed: true,
      applicationSync: { kind: 'formApplicationSync', version: 2, formUrl: 'https://docs.google.com/forms/d/e/test/viewform', responseCount: 7 },
    },
  };
  const progress = read({ room: linked, roomStatus: { pendingParticipantConfirmation: true } });
  assert.equal(progress.groups[0].status, '応募リンクをコピーできます');
  assert.equal(progress.next.tool, 'participants');
  assert.equal(progress.summary, '参加者を共有保存中');
  assert.equal(progress.canAnnounce, false);
  assert.equal(read({ roomStatus: { hasLoadedRoom: false, kind: 'error' } }), null);
});

test('a manual roster shows actual unassigned participants and does not infer external handoffs', () => {
  const manual = { ...room, participants: { local: { id: 'local', name: '参加者1' } } };
  const progress = read({ room: manual, eventType: 'hike' });
  assert.equal(progress.next.tool, 'car');
  assert.equal(progress.summary, '乗る車が未定 1人');
  assert.equal(progress.groups[2].tasks.at(-1).status, '改修中');
});

test('legacy transfer marks and planned club funding require separate confirmation', () => {
  const loaded = domain.migrate(fixture);
  const progress = read({ room: loaded, eventType: 'hike' });
  assert.equal(progress.next.tool, 'settlement');
  assert.ok(progress.details.includes('受け渡し記録に未確認あり'));
  assert.ok(progress.details.some(detail => /^未受領の部費 [\d,]+円$/.test(detail)));
});

test('project home stays open for later funds after recorded transfers and finishes after receipt', () => {
  const store = createRoomStore({ initial: structuredClone(fixture) });
  const progress = () => read({ room: store.getSnapshot(), eventType: 'hike' });
  const saveFunding = (action, amount) => prepareSettlementFunding(store, settlementFunding(store.getSnapshot(), store.domain), { action, amount });
  const planned = settlementFunding(store.getSnapshot(), store.domain).planned;
  assert.ok(planned > 0);
  saveFunding('approve');
  const transfers = settlementTransfers(store.getSnapshot(), store.domain);
  for (const { kind, name, planned, known, remaining } of [...transfers.collections, ...transfers.drivers]) {
    if (known && remaining === 0) continue;
    prepareTransfer(store, transferView(store.getSnapshot(), store.domain, kind, name), { confirmActual: planned });
  }
  assert.equal(settlementTransfers(store.getSnapshot(), store.domain).complete, true);
  saveFunding('request');
  assert.equal(progress().summary, '部費の受け取り待ち');
  assert.equal(progress().next.tool, 'settlement');
  saveFunding('receive', planned);
  assert.equal(progress().summary, '精算完了');
});

test('a linked form with no responses prioritizes distributing its public link', () => {
  const linked = {
    ...room,
    meta: {
      applicationSync: { kind: 'formApplicationSync', version: 2, formUrl: 'https://docs.google.com/forms/d/e/test/viewform', responseCount: 0 },
    },
  };
  const progress = read({ room: linked });
  assert.equal(progress.next.tool, 'application-form');
  assert.equal(progress.phase, 0);
  assert.equal(progress.applicationUrl, linked.meta.applicationSync.formUrl);
  assert.match(progress.summary, /応募 0件 · 参加者は未確定/);

  linked.meta.applicationSync.responseCount = 1;
  assert.equal(read({ room: linked }).next.tool, 'participants');
  linked.meta.participantSelectionConfirmed = true;
  linked.participants = { invited: { id: 'invited', name: '参加者1' } };
  assert.equal(read({ room: linked }).canAnnounce, true);
});


test('application receipts do not advance recruitment on or before the deadline in Japan', () => {
  const linked = {
    ...room,
    meta: {
      applicationDeadline: '2026-12-20',
      applicationSync: { kind: 'formApplicationSync', version: 2, formUrl: 'https://docs.google.com/forms/d/e/test/viewform', responseCount: 5 },
    },
  };
  const before = read({ room: linked, now: Date.parse('2026-12-20T14:59:59Z') });
  assert.equal(before.phase, 0);
  assert.equal(before.next.label, '応募者を見る');
  assert.equal(before.summary, '応募 5件 · 参加者は未確定');
  const after = read({ room: linked, now: Date.parse('2026-12-20T15:00:00Z') });
  assert.equal(after.phase, 1);
  assert.match(after.headline, /締切を過ぎました/);
  assert.match(after.explanation, /受付が終了しているか、最後の回答まで届いているか確認/);
  delete linked.meta.applicationDeadline;
  assert.equal(read({ room: linked, now: Date.parse('2026-12-21T00:00:00Z') }).phase, 0);
});

test('preparation remains available with or without copying an announcement', () => {
  const linked = {
    ...room,
    meta: {
      participantSelectionConfirmed: true,
      applicationSync: { kind: 'formApplicationSync', version: 2, formUrl: 'https://docs.google.com/forms/d/e/test/viewform', responseCount: 1 },
    },
    participants: { guest: { id: 'guest', name: '参加者1' } },
  };
  const progress = announcementState => read({ room: linked, eventType: 'hike', announcementState });
  assert.equal(progress().next.tool, 'car');
  assert.equal(progress('copied').next.tool, 'car');
  assert.match(progress('copied').groups[1].tasks[1].status, /投稿は未確認/);
  assert.equal(progress('stale').next.tool, 'car');
  assert.match(progress('stale').groups[1].tasks[1].label, /最新の名簿/);
});

test('unreceived club funds and outstanding driver payments are independently actionable', () => {
  const store = createRoomStore();
  seedDebugScenario(store, { eventType: 'ski', stage: 'funding' });
  const progress = read({ room: store.getSnapshot(), eventType: 'ski' });
  assert.deepEqual(progress.attentionTasks.map(task => task.sectionId), ['settlement-funding', 'settlement-payout']);
  assert.match(progress.attentionTasks[0].amountStatus, /1,200円/);
});

test('imported applicants await selection without a linked Google form', () => {
  const imported = { ...room, meta: { importedApplicants: { first: { name: '応募者1' } } } };
  const progress = read({ room: imported, eventType: 'ski' });
  assert.equal(progress.linked, false);
  assert.equal(progress.hasReadyRoster, false);
  assert.equal(progress.next.tool, 'participants');
  assert.equal(progress.headline, '応募者を取り込みました');
  assert.equal(progress.summary, '応募 1件 · 参加者は未確定');
});

test('unapproved costs expose transfer estimates instead of recording actions', () => {
  const storage = { read: () => null, write: () => {} };
  const store = createRoomStore({ domain, storage, roomId: 'review-expenses', clientId: 'review' });
  seedDebugScenario(store, { eventType: 'hike', stage: 'expenses' });
  const progress = read({ room: store.getSnapshot(), eventType: 'hike' });
  assert.equal(progress.attentionTasks.find(task => task.sectionId === 'settlement-collection')?.label, '集金予定額を見る');
  assert.equal(progress.attentionTasks.find(task => task.sectionId === 'settlement-payout')?.label, '支払い予定額を見る');
});

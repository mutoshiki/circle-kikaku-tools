import test from 'node:test';
import assert from 'node:assert/strict';
import { createDomain } from '../src/domain/index.js';
import { fixture } from './reference.mjs';
import { getProjectProgress } from '../src/services/project-progress.js';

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

test('an issued applicant URL still leaves posting unverified and selection waits for shared save', () => {
  const linked = {
    ...room,
    meta: {
      participantSelectionConfirmed: true,
      applicationSync: { kind: 'formApplicationSync', version: 2, formUrl: 'https://docs.google.com/forms/d/e/test/viewform', responseCount: 7 },
    },
  };
  const progress = read({ room: linked, roomStatus: { pendingParticipantConfirmation: true } });
  assert.match(progress.groups[0].tasks[0].status, /応募URL発行済み · 応募 7件 · 募集の投稿状況は未確認/);
  assert.equal(progress.next.tool, 'participants');
  assert.equal(progress.summary, '参加者を共有保存中');
  assert.equal(progress.canAnnounce, false);
  assert.equal(read({ roomStatus: { hasLoadedRoom: false, kind: 'error' } }), null);
});

test('a manual roster shows actual unassigned participants and does not infer external handoffs', () => {
  const manual = { ...room, participants: { local: { id: 'local', name: '参加者1' } } };
  const progress = read({ room: manual, eventType: 'hike' });
  assert.equal(progress.next.tool, 'car');
  assert.equal(progress.summary, '車割 · 未割り当て 1人');
  assert.equal(progress.groups[2].tasks.at(-1).status, '引き渡し状況は未確認');
});

test('legacy transfer marks and planned club funding require separate confirmation', () => {
  const loaded = domain.migrate(fixture);
  const progress = read({ room: loaded, eventType: 'hike' });
  assert.equal(progress.next.tool, 'settlement');
  assert.match(progress.summary, /受け渡し記録に未確認あり/);
  assert.match(progress.summary, /部費の受領状況は未確認/);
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
  assert.equal(progress.earlyRecruitment, true);
  assert.equal(progress.applicationUrl, linked.meta.applicationSync.formUrl);
  assert.match(progress.summary, /投稿状況は未確認/);

  linked.meta.applicationSync.responseCount = 1;
  assert.equal(read({ room: linked }).next.tool, 'participants');
  linked.meta.participantSelectionConfirmed = true;
  linked.participants = { invited: { id: 'invited', name: '参加者1' } };
  assert.equal(read({ room: linked }).canAnnounce, true);
});

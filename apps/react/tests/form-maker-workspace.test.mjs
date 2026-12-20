import test from 'node:test';
import assert from 'node:assert/strict';
import { applicationResponsesUrl, createFormMakerWorkspaceProps } from '../src/services/form-maker-workspace.js';

test('form workspace keeps reservation explicit and scopes its callbacks to the current room', async () => {
  const calls = [];
  const runtime = {
    roomId: 'ROOM-A',
    storage: { read: () => null },
    external: {
      prepareApplicationForm: async ({ room }) => { calls.push(['prepare', room]); return { roomId: 'ROOM-A', jobId: 'a'.repeat(32), token: 'secret' }; },
      acceptApplicationFormHandoff: async value => { calls.push(['handoff', value]); return true; },
    },
    store: { command: (...args) => calls.push(['rename', ...args]) },
  };
  const room = { roomName: '秋名山企画', eventDate: '2026-11-02' };
  const props = createFormMakerWorkspaceProps({ runtime, room, active: false });
  assert.deepEqual(props.project, { roomId: 'ROOM-A', projectName: '秋名山企画', eventDate: '2026-11-02' });
  assert.equal(props.active, false);
  assert.equal(calls.length, 0, 'mounting the workspace must not reserve a form job');
  assert.equal((await props.createProjectLink()).roomId, 'ROOM-A');
  const ready = { roomId: 'ROOM-A', jobId: 'a'.repeat(32), token: 'capability' };
  assert.equal(await props.onHandoffReady(ready), true);
  props.onProjectNameChange('変更した企画名');
  assert.deepEqual(calls, [['prepare', room], ['handoff', ready], ['rename', 'rename', { name: '変更した企画名' }]]);
});

test('form workspace exposes only the current project public form URL for cross-browser sharing', async () => {
  const runtime = { roomId: 'ROOM-PUBLIC', storage: { read: () => null }, external: {} };
  const room = { roomName: '秋名山企画', meta: { applicationSync: {
    kind: 'formApplicationSync', version: 2, projectId: 'ROOM-PUBLIC', formUrl: 'https://docs.google.com/forms/d/e/test/viewform',
    editUrl: 'https://docs.google.com/forms/d/secret/edit', responseSheetUrl: 'https://docs.google.com/spreadsheets/d/secret', handoffTokenHash: 'private',
  } } };
  const props = createFormMakerWorkspaceProps({ runtime, room });

  assert.deepEqual(props.applicationSnapshot, {
    linked: true,
    formUrl: 'https://docs.google.com/forms/d/e/test/viewform',
    responseCount: null,
  });
});

test('form workspace distinguishes an explicitly empty response count from an unknown count', () => {
  const runtime = { roomId: 'ROOM-COUNT', storage: { read: () => null }, external: {} };
  const props = createFormMakerWorkspaceProps({ runtime, room: { meta: { applicationSync: { kind: 'formApplicationSync', version: 2, responseCount: 0 } } }, onViewApplicants: () => 'participants' });
  assert.equal(props.applicationSnapshot.responseCount, 0);
  assert.equal(props.onViewApplicants(), 'participants');
});

test('form workspace preserves a linked state without exposing an invalid or missing URL', async () => {
  const runtime = { roomId: 'ROOM-LEGACY', storage: { read: () => null }, external: {} };
  const room = { meta: { applicationSync: { kind: 'formApplicationSync', version: 2, projectId: 'ROOM-LEGACY', responseCount: 2, formUrl: 'javascript:alert(1)' } } };
  const props = createFormMakerWorkspaceProps({ runtime, room });
  assert.deepEqual(props.applicationSnapshot, { linked: true, formUrl: '', responseCount: 2 });
});

test('form workspace rejects a Google Forms edit URL as a public application link', async () => {
  const runtime = { roomId: 'ROOM-EDIT-URL', storage: { read: () => null }, external: {} };
  const room = { meta: { applicationSync: { kind: 'formApplicationSync', version: 2, projectId: 'ROOM-EDIT-URL', formUrl: 'https://docs.google.com/forms/d/example/edit' } } };
  assert.deepEqual(createFormMakerWorkspaceProps({ runtime, room }).applicationSnapshot, {
    linked: true, formUrl: '', responseCount: null,
  });
});

test('form workspace does not treat an unused room reservation as an already submitted job', async () => {
  const reservationJobId = 'b'.repeat(32);
  const runtime = {
    roomId: 'P9A93LMQ',
    storage: { read: key => key === 'applicationFormReservation' ? { roomId: 'P9A93LMQ', jobId: reservationJobId } : null },
    external: {
      prepareApplicationForm: async () => ({ roomId: 'P9A93LMQ', jobId: reservationJobId, token: 'capability' }),
    },
  };

  const props = createFormMakerWorkspaceProps({ runtime, room: { roomName: 'P9 test' } });

  assert.equal(props.project.jobId, undefined, 'a reservation is passed to the enqueue callback, not as an existing job');
  assert.equal(createFormMakerWorkspaceProps({ runtime, room: {} }).project.projectName, '', 'an unset project name remains blank');
  assert.deepEqual(await props.createProjectLink(), { roomId: 'P9A93LMQ', jobId: reservationJobId, token: 'capability' });
});

test('form workspace receives only the explicitly configured session or the offline-safe session', async () => {
  const runtime = { roomId: 'ROOM-OFFLINE', storage: { read: () => null }, external: {} };
  const offline = createFormMakerWorkspaceProps({ runtime, room: {} });
  assert.equal((await offline.session.prepare()).accepting, false);
  assert.equal((await offline.session.prepare()).previewOnly, true);
  assert.deepEqual(await offline.session.listJobs(), []);
  assert.equal(await offline.session.getJob('job'), null);
  await assert.rejects(offline.session.enqueue({}), /オフライン/);

  const configured = { prepare: async () => ({ accepting: true }) };
  runtime.external.formMakerSession = configured;
  assert.equal(createFormMakerWorkspaceProps({ runtime, room: {} }).session, configured);
});

test('all-tools sample provides editable form input values and never enables external form creation', async () => {
  const runtime = { roomId: 'DEBUG-ROOM-001', debugSample: true, storage: { read: () => null }, external: {} };
  const room = { roomName: 'デバッグ用サンプル企画', meta: { applicationSync: { eventDate: '2026-11-07' } } };
  const props = createFormMakerWorkspaceProps({ runtime, room });

  assert.equal(props.sampleMode, true);
  assert.deepEqual(props.project.sampleInput, {
    planName: 'デバッグ用サンプル企画',
    editorEmail: 'sample-editor@example.invalid',
    eventDate: '2026-11-07',
    deadline: '2026-11-05',
    description: '集合場所：新宿駅西口。集合時刻：6:30。持ち物：雨具・飲料・昼食。雨天時は前日18時までに連絡します。',
  });
  assert.equal((await props.session.prepare()).accepting, false);
});


test('typed projects hand off their type and stored application deadline', () => {
  const runtime = { roomId: 'ROOM-TYPED', external: {} };
  for (const eventType of ['hike', 'ski', 'outing']) {
    const room = { roomName: 'Test', meta: { eventDate: '2027-01-12', applicationDeadline: '2027-01-10' } };
    const props = createFormMakerWorkspaceProps({ runtime, room, eventType });
    assert.deepEqual(props.project, { roomId: 'ROOM-TYPED', projectName: 'Test', eventDate: '2027-01-12', eventType, deadline: '2027-01-10' });
  }
  assert.equal(createFormMakerWorkspaceProps({ runtime, room: {}, eventType: 'ski' }).project.deadline, '');
});

test('Google responses use the same-project source form ID, not applicant-supplied URLs', () => {
  assert.equal(
    applicationResponsesUrl({ formId: 'test_id-1', projectId: 'ROOM-TYPED', formUrl: 'https://docs.google.com/forms/d/e/public/viewform' }, 'ROOM-TYPED'),
    'https://docs.google.com/forms/d/test_id-1/edit#responses',
  );
  assert.equal(applicationResponsesUrl({ formId: 'wrong-room', projectId: 'OTHER' }, 'ROOM-TYPED'), '');
  assert.equal(applicationResponsesUrl({ formId: '../wrong' }, 'ROOM-TYPED'), '');
  assert.equal(applicationResponsesUrl({ editUrl: 'https://docs.google.com/forms/d/test/edit' }, 'ROOM-TYPED'), '');
});

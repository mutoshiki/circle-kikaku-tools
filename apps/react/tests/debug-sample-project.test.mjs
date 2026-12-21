import test from 'node:test';
import assert from 'node:assert/strict';
import { createDomain } from '../src/domain/index.js';
import { createProjectDomain } from '../src/services/project-domain.js';
import { createDebugSampleProject, DEBUG_STAGES, seedDebugScenario, resolveDebugScenario, debugScenarioNamespace, resetDebugScenario } from '../src/services/debug-sample-project.js';
import { createRuntime } from '../src/runtime.js';
import { createRoomStore } from '../src/store/room-store.js';
import { settlementFunding } from '../src/services/settlement-funding.js';
import { settlementTransfers } from '../src/services/settlement-transfers.js';

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key), keys: () => [...values.keys()] };
}

test('all-tools debug fixture is synthetic and contains linked, editable tool data', () => {
  const domain = createDomain({ clientId: 'debug-fixture' });
  const project = createProjectDomain({ settlement: domain.settlement });
  const sample = createDebugSampleProject({ projectDomain: project, now: 1_800_000_000_000 });
  const migrated = domain.migrate(sample);

  assert.equal(sample.roomName, '秋の登山企画（サンプル）');
  assert.equal(sample.lastUpdatedBy, 'debug-sample');
  assert.equal(sample.meta.applicationSync.sample, true);
  assert.equal(Object.keys(sample.meta.applicationSync.applicants).length, 15);
  assert.equal(sample.meta.applicationSync.responseCount, 15);
  assert.equal(Object.keys(migrated.participants).length, 13);
  assert.ok(Object.keys(migrated.allocations.car.groups).length >= 2);
  assert.ok(Object.keys(migrated.allocations.team.groups).length >= 2);
  assert.ok(Object.values(migrated.settlement.carsByParticipantId).some(car => (car.extras || []).length));
  const participantNames = new Set(Object.values(migrated.participants).map(person => person.name));
  const applicantNames = new Set(Object.values(sample.meta.applicationSync.applicants).map(person => person.name));
  assert.deepEqual([...participantNames].filter(name => applicantNames.has(name)).length, 13);
  assert.equal([...participantNames].filter(name => !applicantNames.has(name)).length, 0);
  assert.deepEqual(Object.values(migrated.allocations.car.placements).filter(item => item.kind === 'waiting').length, 0);
  assert.deepEqual(Object.values(migrated.allocations.team.placements).filter(item => item.kind === 'waiting').length, 0);
  assert.ok(sample.eventDate < new Date(1_800_000_000_000).toISOString().slice(0, 10));
  assert.deepEqual(sample.overview.timetableItems.map(item => item.time), ['06:30', '07:00', '09:30', '10:00', '12:10', '12:30', '16:34', '17:00', '19:30']);
  assert.match(sample.overview.timetableItems[0].title, /新宿駅西口/);
  assert.match(sample.overview.timetableItems[2].title, /高峰高原ビジターセンター/);
  assert.match(sample.overview.timetableItems[4].title, /黒斑山山頂/);
  assert.match(sample.overview.timetableItems.at(-1).title, /解散/);
  assert.equal(Object.values(sample.settlement.paid).filter(Boolean).length, 12);
  assert.equal(Object.values(sample.settlement.driverPaid).filter(Boolean).length, 3);
  assert.equal(sample.settlement.organizerName, sample.cars[0].name);
  assert.ok([...participantNames].every(name => !/参加者\d+|応募者\d+/.test(name)));
  assert.ok(Object.values(sample.meta.applicationSync.applicants).every(person => person.grade >= 1 && person.grade <= 4));
  assert.ok(Object.values(sample.meta.applicationSync.applicants).filter(person => person.canDrive).every(person => person.capacity >= 1 && person.capacity <= 20));
});

test('sample team allocation assigns everyone within the editor capacity for every sample car count', () => {
  const domain = createDomain({ clientId: 'debug-fixture-capacity' });
  const project = createProjectDomain({ settlement: domain.settlement });
  for (const carCount of [2, 3, 4, 5]) {
    const migrated = domain.migrate(project.createSampleAppData({ carCount }));
    const team = migrated.allocations.team;
    assert.equal(Object.values(team.placements).filter(item => item.kind === 'waiting').length, 0, `${carCount} cars leaves a team member unassigned`);
    for (const group of Object.values(team.groups)) {
      const assigned = Object.values(team.placements).filter(item => item.kind === 'member' && item.groupId === group.id).length;
      assert.ok(assigned <= group.capacity, `${carCount} cars overfills team ${group.id}`);
    }
  }
});

test('historical debug fixtures stay isolated in the offline QA runtime', async () => {
  const priorWindow = globalThis.window;
  const session = storage();
  globalThis.window = { sessionStorage: session };
  const local = storage();
  const history = { state: null, replaceState(_state, _title, value) { this.href = String(value); } };
  const runtime = await createRuntime({
    location: { href: 'https://example.test/?debugSample=all-tools&view=participants' },
    history,
    storage: local,
    crypto: globalThis.crypto,
  }, { VITE_REACT_SYNC_MODE: 'local' });
  try {
    runtime.start();
    assert.equal(runtime.debugSample, true);
    assert.match(runtime.roomId, /^DEBUG-[A-F0-9]{16}$/);
    assert.equal(runtime.sync.getSnapshot().kind, 'local');
    assert.equal(runtime.store.getSnapshot().roomName, '秋の登山企画（サンプル）');
    assert.equal(runtime.workspace.getSnapshot().status, 'ready');
    assert.deepEqual(runtime.workspace.getSnapshot().workspace.tabOrder, ['application-form', 'submission-documents', 'mountain-plan', 'participants', 'car', 'team', 'settlement']);
    assert.equal(local.keys().some(key => key.startsWith('sanpo-react:v1:')), false);
    assert.equal(session.keys().some(key => key.includes(runtime.roomId)), true);
  } finally {
    await runtime.dispose();
    if (priorWindow === undefined) delete globalThis.window;
    else globalThis.window = priorWindow;
  }
});

test('the production runtime cannot start a historical local-only sample', async () => {
  const local = storage();
  await assert.rejects(createRuntime({
    location: { href: 'https://example.test/?debugSample=all-tools&room=EXISTING' },
    history: { replaceState() { throw new Error('Unexpected room replacement'); } },
    storage: local,
    crypto: globalThis.crypto,
  }, { VITE_REACT_SYNC_MODE: 'production', VITE_REACT_FIREBASE_CONFIG: '{"projectId":"production"}' }), /approved production project/);
  assert.equal(local.keys().length, 0);
});


test('each project kind has independently seeded recruitment and settlement stages', () => {
  const namesByKind = [];
  for (const eventType of ['hike', 'ski', 'outing']) {
    for (const stage of DEBUG_STAGES) {
      const store = createRoomStore();
      seedDebugScenario(store, { eventType, stage });
      const room = store.getSnapshot();
      const funding = settlementFunding(room, store.domain);
      const transfers = settlementTransfers(room, store.domain);
      if (stage === 'new') {
        assert.match(room.roomName, /（デバッグ）$/);
        assert.deepEqual(room.participants, {});
        assert.equal(room.eventDate, undefined);
        assert.equal(room.meta.eventDate, undefined);
        assert.equal(room.meta.applicationDeadline, undefined);
        assert.equal(room.meta.applicationSync, undefined);
        assert.equal(room.meta.participantSelectionConfirmed, undefined);
        assert.equal(room.settlement.funding, undefined);
      }
      if (stage === 'recruiting') namesByKind.push(new Set(Object.values(room.meta.applicationSync.applicants).map(({ name }) => name)));
      if (stage === 'closed') assert.ok(room.meta.applicationSync.deadline < new Date().toISOString().slice(0, 10));
      if (stage === 'confirmed') assert.equal(room.meta.participantSelectionConfirmed, true);
      if (stage === 'collection') assert.ok(transfers.collections.some(row => row.remaining > 0));
      if (stage === 'funding') assert.ok(funding.requestCurrent && funding.remaining > 0 && transfers.collections.every(row => row.remaining === 0));
      if (stage === 'payout') assert.ok(funding.complete && transfers.drivers.some(row => row.remaining > 0));
      if (stage === 'complete') assert.ok(funding.complete && transfers.complete);
    }
  }
  for (const [index, names] of namesByKind.entries()) {
    for (const other of namesByKind.slice(index + 1)) assert.ok([...names].every(name => !other.has(name)));
  }
});

test('debug stage URLs are restricted to local runtimes', () => {
  const url = 'https://example.test/?debugStage=ski:funding';
  assert.deepEqual(resolveDebugScenario(url, { VITE_REACT_SYNC_MODE: 'local' }), { eventType: 'ski', stage: 'funding' });
  for (const mode of ['production', 'staging', 'emulator']) {
    assert.equal(resolveDebugScenario(url, { VITE_REACT_SYNC_MODE: mode }), null);
  }
});


test('reset removes only the selected project kind’s initial-stage data', () => {
  const target = { eventType: 'ski', stage: 'new' };
  const keys = [
    debugScenarioNamespace(target) + 'room',
    debugScenarioNamespace(target) + 'draft',
    debugScenarioNamespace({ eventType: 'ski', stage: 'closed' }) + 'room',
    debugScenarioNamespace({ eventType: 'hike', stage: 'new' }) + 'room',
    debugScenarioNamespace({ eventType: 'outing', stage: 'new' }) + 'room',
    'ordinary-room',
  ];
  const values = new Map(keys.map(key => [key, true]));
  resetDebugScenario({
    get length() { return values.size; },
    key: index => [...values.keys()][index],
    removeItem: key => values.delete(key),
  }, target);
  assert.deepEqual([...values.keys()], keys.slice(2));
});


test('reset reopens the baseline project name and blank recruitment state', async () => {
  const priorWindow = globalThis.window;
  const session = storage();
  const sessionStorage = Object.assign(session, { key: index => session.keys()[index] });
  Object.defineProperty(sessionStorage, 'length', { get: () => session.keys().length });
  let href = 'https://example.test/?debugStage=ski:new';
  const location = { get href() { return href; }, assign(value) { href = value; } };
  globalThis.window = { sessionStorage, location };
  const options = { location, history: {}, storage: storage(), crypto: globalThis.crypto };
  try {
    const original = await createRuntime(options, { VITE_REACT_SYNC_MODE: 'local' });
    const baseline = original.store.getSnapshot();
    original.storage.write('room', { ...baseline, roomName: '変更した名前', meta: { applicationSync: { eventDate: '2031-01-01' } } });
    original.storage.write('announcementDraft', { text: '保存した下書き' });
    await original.dispose();
    href = 'https://example.test/?debugStage=ski:payout&view=seisan';
    const payout = await createRuntime(options, { VITE_REACT_SYNC_MODE: 'local' });
    payout.debugScenario.reset();
    await payout.dispose();
    assert.equal(new URL(href).searchParams.get('debugStage'), 'ski:new');
    assert.equal(new URL(href).searchParams.get('view'), null);
    const reopened = await createRuntime(options, { VITE_REACT_SYNC_MODE: 'local' });
    assert.equal(reopened.store.getSnapshot().roomName, baseline.roomName);
    assert.equal(reopened.store.getSnapshot().meta.applicationSync, undefined);
    assert.equal(reopened.storage.read('announcementDraft'), null);
    await reopened.dispose();
  } finally {
    if (priorWindow === undefined) delete globalThis.window;
    else globalThis.window = priorWindow;
  }
});

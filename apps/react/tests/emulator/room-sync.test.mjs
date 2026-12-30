import { createNormalLotteryRoom, normalHostName } from '../helpers/normal-lottery-room.mjs';
import { drawParticipants, validateLottery } from '../../src/services/participant-lottery.js';
import { lotteryConditionsKey, lotteryCandidates } from '../../src/services/participant-lottery.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomStore } from '../../src/store/room-store.js';
import { createRoomSync } from '../../src/sync/room-sync.js';
import { createApplicantSync } from '../../src/sync/applicant-sync.js';
import { createFirebaseTransport } from '../../src/sync/firebase-transport.js';
import { memoryStorage } from '../helpers/fixture-transport.mjs';
import { fixture, createReference, plain, semanticRoom } from '../reference.mjs';
import { createTemplateWorkspace } from '../../src/services/project-workspace.js';
import { createProjectDomain } from '../../src/services/project-domain.js';
import { prepareApplicationFormContext } from '../../src/services/application-form-link.js';

const projectId = 'demo-circle-react';
const config = { apiKey: 'demo-api-key', projectId, databaseURL: `https://${projectId}-default-rtdb.firebaseio.com` };
const emulator = {
  host: '127.0.0.1',
  authPort: Number(new URL(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9098'}`).port),
  databasePort: Number(new URL(process.env.SANPO_TEST_FIREBASE_DATABASE_URL || 'http://127.0.0.1:9008').port),
};
const databaseOrigin = `http://${emulator.host}:${emulator.databasePort}`;
async function seed(roomId, value) {
  const response = await fetch(`${databaseOrigin}/rooms/${roomId}.json?ns=${projectId}-default-rtdb`, { method: 'PUT', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  assert.equal(response.status, 200, await response.text());
}
async function seedPath(path, value) {
  const response = await fetch(`${databaseOrigin}/${path}.json?ns=${projectId}-default-rtdb`, { method: 'PUT', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  assert.equal(response.status, 200, await response.text());
}
async function read(roomId) {
  const response = await fetch(`${databaseOrigin}/rooms/${roomId}.json?ns=${projectId}-default-rtdb`, { headers: { Authorization: 'Bearer owner' } });
  assert.equal(response.status, 200);
  return response.json();
}
async function readPath(path) {
  const response = await fetch(`${databaseOrigin}/${path}.json?ns=${projectId}-default-rtdb`, { headers: { Authorization: 'Bearer owner' } });
  assert.equal(response.status, 200);
  return response.json();
}
async function readWorkspace(roomId) {
  const response = await fetch(`${databaseOrigin}/projectWorkspacesV1/${roomId}.json?ns=${projectId}-default-rtdb`, { headers: { Authorization: 'Bearer owner' } });
  assert.equal(response.status, 200);
  return response.json();
}
function observe(service, predicate, timeout = 12000) {
  if (predicate(service.getSnapshot())) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { stop(); reject(new Error('Timed out waiting for service state: ' + JSON.stringify(service.getSnapshot()))); }, timeout);
    const stop = service.subscribe(() => { if (predicate(service.getSnapshot())) { clearTimeout(timer); stop(); resolve(); } });
  });
}
async function client(roomId, clientId, options = {}) {
  const transport = await createFirebaseTransport({ config, roomId, emulator });
  const store = createRoomStore({ clientId, clock: transport.clock });
  const storage = memoryStorage();
  const sync = createRoomSync({ store, storage, transport, clock: transport.clock, clientId, legacyLoadWrites: false, ...options });
  sync.start();
  await observe(sync, status => status.kind === 'connected' || status.kind === 'error');
  return { transport, store, storage, sync, async dispose() { sync.dispose(); await transport.dispose(); } };
}

test('real SDK + Auth/RTDB Emulator: current Rules accept React schema6 writes and legacy readers', { timeout: 30000 }, async () => {
  const roomId = 'RCEMULATOR01';
  const reference = createReference();
  const initial = reference.migrateAppData(fixture);
  initial.meta.participantSelectionConfirmed = true;
  const mappedApplicantId = Object.entries(initial.participants).find(([, participant]) => participant.name === '仮参加者A')?.[0];
  initial.meta.applicantParticipantIds = { 'fixture-response-a': mappedApplicantId };
  await seed(roomId, initial);
  const clients = [];
  try {
    clients.push(await client(roomId, 'react-a'));
    clients.push(await client(roomId, 'react-b'));
    const ids = Object.keys(clients[0].store.getSnapshot().participants);
    clients[0].store.command('editParticipant', { id: ids[0], changes: { memo: 'Emulator端末A' } });
    clients[1].store.command('editParticipant', { id: ids[1], changes: { memo: 'Emulator端末B' } });
    await Promise.all(clients.map(c => c.sync.flush()));
    clients[0].store.command('randomize', { type: 'car' });
    clients[1].store.command('randomize', { type: 'car' });
    await Promise.all(clients.map(c => c.sync.flush()));
    const selectedRoom = clients[0].store.getSnapshot();
    const acceptedKeys = Object.entries(selectedRoom.meta.applicationSync.applicants)
      .filter(([, applicant]) => applicant.name === '仮参加者A')
      .map(([key]) => key);
    const acceptedId = clients[0].store.domain.canonical.findParticipantIdByName(selectedRoom.participants, '仮参加者A');
    const selectedManual = Object.keys(selectedRoom.participants).filter(id => id !== acceptedId);
    clients[0].store.command('applySelection', { selectedApplicants: acceptedKeys, selectedManual });
    assert.equal(clients[0].store.getSnapshot().meta.participantSelectionConfirmed, true);
    await clients[0].sync.flush();
    await observe(clients[1].sync, status => clients[1].store.getSnapshot().meta.participantSelectionConfirmed === true);
    for (const c of clients) assert.equal(c.sync.getSnapshot().kind, 'connected', c.sync.getSnapshot().error);
    const saved = await read(roomId);
    assert.equal(saved.schemaVersion, 6);
    assert.equal(saved.participants[ids[0]].memo, 'Emulator端末A');
    assert.equal(saved.participants[ids[1]].memo, 'Emulator端末B');
    assert.deepEqual(saved.meta.applicationSync, fixture.meta.applicationSync);
    assert.deepEqual(saved.meta.applicantParticipantIds, initial.meta.applicantParticipantIds);
    assert.equal(saved.meta.participantSelectionConfirmed, true, 'an unchanged roster confirmation reaches RTDB and the second React client');
    assert.equal(Object.keys(saved.allocations.car.randomization.runs).length, 2, 'two authenticated RTDB clients preserve both concurrent randomization runs');
    const oldRoom = reference.migrateAppData(saved);
    const newRoom = clients[0].store.domain.migrate(saved);
    assert.deepEqual(plain(oldRoom), plain(newRoom));
    const comparison = createRoomStore({ initial: saved, clock: { now: () => 1000 } });
    for (const type of ['car', 'team']) assert.deepEqual(plain(reference.SanpoCanonicalState.projectAllocation(oldRoom, type)), plain(comparison.domain.canonical.projectAllocation(newRoom, type)));
    assert.ok(saved.revision >= 2);
  } finally { await Promise.all(clients.map(c => c.dispose())); }
});

test('real SDK + Auth/RTDB Emulator: form-link reservation is scoped to an existing room and leaves room data unchanged', { timeout: 30000 }, async () => {
  const roomId = 'FORM_LINK_ROOM_01';
  const original = createReference().migrateAppData(fixture);
  delete original.meta.applicationSync;
  await seed(roomId, original);
  const roomBefore = await read(roomId);
  const transport = await createFirebaseTransport({ config, roomId, emulator });
  const requestedAt = Date.now();
  const reservation = { schemaVersion: 1, jobId: 'a'.repeat(32), tokenHash: 'b'.repeat(64), state: 'pending', requestedAt, expiresAt: requestedAt + 60 * 60 * 1000 };
  try {
    const created = await transport.reserveApplicationFormLink(roomId, reservation);
    assert.equal(created.jobId, reservation.jobId);
    const roomAfter = await read(roomId);
    assert.deepEqual(roomAfter, roomBefore, 'the reservation sidecar must not rewrite or initialize the project room');
    await assert.rejects(transport.reserveApplicationFormLink(roomId, { ...reservation, jobId: 'c'.repeat(32), tokenHash: 'd'.repeat(64) }), /応募フォームの作成がすでに始まっています/);
    assert.deepEqual(await read(roomId), roomBefore);
  } finally {
    await transport.dispose();
  }
});

test('explicit form creation persists the unconfirmed marker before reservation, retries safely, and rejects an existing link', { timeout: 30000 }, async () => {
  const roomId = 'RCFORMMARKER01';
  const source = createRoomStore({ initial: {}, clock: { now: () => 1796800000000, isServerAligned: () => true } });
  source.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
  const initial = structuredClone(source.getSnapshot());
  await seed(roomId, structuredClone(createRoomStore({ initial, clock: { now: () => 1796800000000, isServerAligned: () => true } }).getSnapshot()));
  const before = await read(roomId);
  const transport = await createFirebaseTransport({ config, roomId, emulator });
  const storage = memoryStorage();
  const room = { ...before, roomName: 'フォーム作成検証' };
  let failReservationOnce = true;
  const failingTransport = {
    markParticipantSelectionUnconfirmed: id => transport.markParticipantSelectionUnconfirmed(id),
    reserveApplicationFormLink: async (...args) => {
      if (failReservationOnce) { failReservationOnce = false; throw new Error('injected reservation outage'); }
      return transport.reserveApplicationFormLink(...args);
    },
  };
  try {
    await assert.rejects(prepareApplicationFormContext({ roomId, room, transport: failingTransport, cryptoApi: crypto, now: () => 1796800000100, storage }), /injected reservation outage/);
    const afterFailure = await read(roomId);
    assert.equal(afterFailure.meta.participantSelectionConfirmed, false, 'the explicit create action saved its unconfirmed marker before the failed reservation');
    assert.deepEqual(afterFailure.participants, before.participants, 'marker creation leaves the existing manual roster unchanged');
    assert.equal(await readPath(`projectFormLinksV1/${roomId}`), null, 'the injected failure did not create a form job or reservation');
    const markerReader = await client(roomId, 'form-marker-reader');
    try {
      await observe(markerReader.sync, () => markerReader.store.getSnapshot().meta?.participantSelectionConfirmed === false);
      assert.equal(markerReader.store.getSnapshot().meta.participantSelectionConfirmed, false, 'a second client reads the marker before the external form link appears');
    } finally { await markerReader.dispose(); }
    const savedReservation = storage.read('applicationFormReservation');
    const context = await prepareApplicationFormContext({ roomId, room, transport, cryptoApi: crypto, now: () => 1796800000200, storage });
    assert.equal(context.jobId, savedReservation.jobId, 'retry reuses the original create attempt');
    assert.equal((await read(roomId)).meta.participantSelectionConfirmed, false, 'retry leaves the explicit marker in place');
    assert.equal((await readPath(`projectFormLinksV1/${roomId}`)).jobId, savedReservation.jobId, 'retry reserves the same idempotent job');
    const metadata = { kind: 'formApplicationSync', version: 2, formId: 'worker-linked-after-create', responseCount: 1, applicants: {} };
    await seedPath(`rooms/${roomId}/meta/applicationSync`, metadata);
    const linkedRoom = await read(roomId);
    await assert.rejects(prepareApplicationFormContext({ roomId, room, transport, cryptoApi: crypto, now: () => 1796800000300, storage }), /応募フォームが連携済みです/);
    assert.deepEqual(await read(roomId), linkedRoom, 'an existing remote link rejects the create action without changing the room');
    assert.equal((await readPath(`projectFormLinksV1/${roomId}`)).jobId, savedReservation.jobId, 'existing-link rejection does not replace the original reservation');
  } finally {
    await seedPath(`projectFormLinksV1/${roomId}`, null);
    await transport.dispose();
  }
});

test('an explicit true marker survives form creation failure', { timeout: 30000 }, async () => {
  const roomId = 'RCFORMMARKERTRUE01';
  const source = createRoomStore({ initial: {}, clock: { now: () => 1796800000000, isServerAligned: true } });
  source.command('addParticipants', { people: [{ name: '既存確定 太郎', grade: 3 }] });
  const initial = structuredClone(source.getSnapshot());
  initial.meta.participantSelectionConfirmed = true;
  await seed(roomId, structuredClone(createRoomStore({ initial, clock: { now: () => 1796800000000, isServerAligned: true } }).getSnapshot()));
  const before = await read(roomId);
  const transport = await createFirebaseTransport({ config, roomId, emulator });
  const storage = memoryStorage();
  const failingTransport = {
    markParticipantSelectionUnconfirmed: id => transport.markParticipantSelectionUnconfirmed(id),
    reserveApplicationFormLink: async () => { throw new Error('injected reservation outage'); },
  };
  try {
    await assert.rejects(prepareApplicationFormContext({ roomId, room: before, transport: failingTransport, cryptoApi: crypto, now: () => 1796800000100, storage }), /injected reservation outage/);
    const after = await read(roomId);
    assert.equal(after.meta.participantSelectionConfirmed, true, 'form creation must not replace a previously shared confirmation');
    assert.deepEqual(after.participants, before.participants);
    assert.deepEqual(after.allocations, before.allocations);
    assert.equal(await readPath(`projectFormLinksV1/${roomId}`), null);
  } finally { await transport.dispose(); }
});

test('real SDK + Auth/RTDB Emulator: protocol v2 job must match its one-time project reservation', { timeout: 30000 }, async () => {
  const roomId = 'FORM_LINK_JOB_01';
  const original = createReference().migrateAppData(fixture);
  delete original.meta.applicationSync;
  await seed(roomId, original);
  const requestedAt = Date.now();
  await seedPath('formMakerV1/status', { accepting: true, state: 'ready', dailyCount: 0, dailyLimit: 16, updatedAt: requestedAt, errorCode: '', acceptanceMode: 'open' });
  const authResponse = await fetch(`http://${emulator.host}:${emulator.authPort}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
  });
  assert.equal(authResponse.status, 200, await authResponse.clone().text());
  const { localId, idToken } = await authResponse.json();
  const jobId = 'a'.repeat(32);
  const targetRoomCapabilityHash = 'b'.repeat(64);
  const handoffTokenHash = 'c'.repeat(64);
  const reservation = { schemaVersion: 1, jobId, tokenHash: targetRoomCapabilityHash, state: 'pending', requestedAt, expiresAt: requestedAt + 60 * 60 * 1000 };
  const root = databaseOrigin;
  const ns = `ns=${projectId}-default-rtdb`;
  const auth = `auth=${encodeURIComponent(idToken)}`;
  const put = async (path, value) => fetch(`${root}/${path}.json?${ns}&${auth}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  assert.equal((await put(`projectFormLinksV1/${roomId}`, reservation)).status, 200);
  const input = { planName: '検証企画', editorEmail: 'editor@example.test', eventDate: '', deadline: '', description: '', handoffTokenHash, targetRoomId: roomId, targetRoomCapabilityHash };
  const inputHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(input))).then(bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join(''));
  const slot = { uid: localId, jobId, kind: 'create', requestHash: inputHash, requestedAt };
  assert.equal((await put('formMakerV1/admission/slots/01', slot)).status, 200);
  const job = { jobId, protocolVersion: 2, admissionSlotId: '01', input, inputHash, requestedAt, state: 'queued' };
  assert.equal((await put(`formMakerV1/users/${localId}/jobs/${jobId}`, job)).status, 200, 'matching protocol v2 reservations are accepted');

  const invalidJobId = 'd'.repeat(32);
  const invalidInput = { ...input, targetRoomCapabilityHash: 'e'.repeat(64) };
  const invalidHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(invalidInput))).then(bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join(''));
  assert.equal((await put('formMakerV1/admission/slots/02', { uid: localId, jobId: invalidJobId, kind: 'create', requestHash: invalidHash, requestedAt })).status, 200);
  const invalid = { ...job, jobId: invalidJobId, admissionSlotId: '02', input: invalidInput, inputHash: invalidHash };
  const denied = await put(`formMakerV1/users/${localId}/jobs/${invalidJobId}`, invalid);
  assert.equal(denied.status, 401, await denied.text());
});

test('React cleanup can remove activeAllocationType while Rules keep accepting legacy readers', { timeout: 25000 }, async () => {
  const roomId = 'RCEMULATOR02';
  const reference = createReference();
  await seed(roomId, reference.migrateAppData(fixture));
  const c = await client(roomId, 'react-cleanup', { legacyLoadWrites: true });
  try {
    await c.sync.flush();
    assert.equal(c.sync.getSnapshot().kind, 'connected');
    assert.equal(c.storage.read('outbox'), null, 'accepted cleanup must clear the outbox');
    const saved = await read(roomId);
    assert.equal(saved.activeAllocationType, undefined);
    assert.equal(Object.keys(saved.participants).length, 6);
    assert.equal(saved.schemaVersion, 6);
  } finally { await c.dispose(); }
});

test('emulator rejects a future schema and preserves pending local intent without writing', { timeout: 25000 }, async () => {
  const roomId = 'RCEMULATOR03';
  const room = createReference().migrateAppData(fixture);
  room.schemaVersion = 7;
  await seed(roomId, room);
  const c = await client(roomId, 'react-future');
  try {
    assert.equal(c.sync.getSnapshot().kind, 'error');
    assert.match(c.sync.getSnapshot().message, /新版/);
    assert.equal((await read(roomId)).schemaVersion, 7);
  } finally { await c.dispose(); }
});

test('workspace sidecar syncs between clients, revisions are preserved, and a missing room cannot acquire settings', { timeout: 30000 }, async () => {
  const roomId = 'RCWORKSPACE01';
  await seed(roomId, createReference().migrateAppData(fixture));
  const transportA = await createFirebaseTransport({ config, roomId, emulator });
  const transportB = await createFirebaseTransport({ config, roomId, emulator });
  const workspace = createTemplateWorkspace({ templateId: 'personal', now: 100 });
  try {
    const roomBefore = await read(roomId);
    const created = await transportA.transactionWorkspace(current => current == null ? workspace : undefined);
    assert.equal(created.committed, true);
    let stopB;
    const observed = new Promise((resolve, reject) => {
      stopB = transportB.subscribeWorkspace(value => { if (value) resolve(value); }, reject);
    });
    assert.equal((await observed).revision, 0, 'the second client has the initial workspace before editing');
    const changed = { ...created.value, tools: { ...created.value.tools, team: { enabled: true, pinned: true } }, tabOrder: [...created.value.tabOrder, 'team'], revision: 1, updatedAt: 200 };
    const saved = await transportB.transactionWorkspace(current => current?.revision === 0 ? changed : undefined);
    stopB?.();
    assert.equal(saved.committed, true);
    assert.deepEqual((await readWorkspace(roomId)).tabOrder, ['participants', 'car', 'settlement', 'team']);
    assert.deepEqual(await read(roomId), roomBefore, 'the workspace path is separate from canonical room data');
  } finally { await Promise.all([transportA.dispose(), transportB.dispose()]); }

  const missing = await createFirebaseTransport({ config, roomId: 'RCWORKSPACE02', emulator });
  try {
    await assert.rejects(missing.transactionWorkspace(() => workspace));
    assert.equal(await readWorkspace('RCWORKSPACE02'), null);
  } finally { await missing.dispose(); }
});

test('lottery confirmation shares vehicle policy with another device and legacy migration', { timeout: 30000 }, async () => {
 const roomId = 'RCLOTTERY01';
 const initial = createReference().migrateAppData(fixture);
 // The legacy fixture has an already allocated roster, so preserve its
 // historical confirmation explicitly and retain the known response identity.
 const legacyApplicantId = Object.entries(initial.participants).find(([, participant]) => participant.name === '仮参加者A')?.[0];
 initial.meta.participantSelectionConfirmed = true;
 initial.meta.applicantParticipantIds = { 'fixture-response-a': legacyApplicantId };
 await seed(roomId, initial);
 const clients = [await client(roomId, 'lottery-a'), await client(roomId, 'lottery-b')];
 try {
  const store = clients[0].store;
  const room = store.getSnapshot();
  const candidates = lotteryCandidates(room, store.domain.applicants);
  const vehicles = Object.fromEntries(candidates.filter(c => c.vehicle).map(c => [c.key, { enabled: false, capacity: c.capacity }]));
  store.command('confirmLottery', { conditionsKey: lotteryConditionsKey(room), selectedKeys: candidates.map(c => c.key), vehicles });
  await clients[0].sync.flush();
  assert.equal(clients[0].sync.getSnapshot().kind, 'connected', clients[0].sync.getSnapshot().error);
  await observe(clients[1].sync, () => Boolean(clients[1].store.getSnapshot().meta.participantVehicleSelection));
  const saved = await read(roomId);
  assert.equal(Object.keys(saved.allocations.car.groups || {}).length, 0);
  assert.ok(saved.meta.participantVehicleSelection);
  assert.equal(saved.meta.participantSelectionConfirmed, true);
  const legacy = createReference().migrateAppData(saved);
  assert.deepEqual(plain(legacy.meta.participantVehicleSelection), plain(saved.meta.participantVehicleSelection));
  clients[1].store.command('syncApplicantDetails');
  assert.equal(Object.keys(clients[1].store.getSnapshot().allocations.car.groups).length, 0);
 } finally { await Promise.all(clients.map(c => c.dispose())); }
});

for (const cars of [4, 5]) test(`ordinary ${cars}-car room shares and fills its full ${cars*5}-person roster`, { timeout: 30000 }, async () => {
 const roomId = `RCNORMAL${cars}CAR`;
 const initial=createNormalLotteryRoom({cars});
 if(cars===4) {
  initial.meta.applicationSync.applicants.organizer={name:normalHostName,grade:3,canDrive:false,capacity:0,isOrganizer:true};
  const hostId=Object.entries(initial.participants).find(([,participant])=>participant.name===normalHostName)?.[0];
  initial.meta.applicantParticipantIds={...(initial.meta.applicantParticipantIds||{}),organizer:hostId};
 }
 else initial.meta.applicationSync.applicants['driver-1'].isOrganizer=true;
 await seed(roomId, initial);
 const clients = [await client(roomId, `normal-${cars}-a`), await client(roomId, `normal-${cars}-b`)];
 try {
  const store=clients[0].store; const room=store.getSnapshot();const candidates=lotteryCandidates(room,store.domain.applicants);
  const vehicles=Object.fromEntries(candidates.filter(c=>c.vehicle).map(c=>[c.key,{enabled:true,capacity:c.capacity}]));
  const fixed=candidates.filter(c=>!c.responseKey).map(c=>c.key);
  const validation=validateLottery(candidates,{vehicles,fixed,count:cars*5});
  const selectedKeys=drawParticipants({keys:candidates.map(c=>c.key),fixed:validation.required,count:cars*5});
  store.command('confirmLottery',{conditionsKey:lotteryConditionsKey(room),selectedKeys,vehicles});await clients[0].sync.flush();
  await observe(clients[1].sync,()=>Object.keys(clients[1].store.getSnapshot().participants).length===cars*5);
  store.command('randomize',{type:'car'});await clients[0].sync.flush();
  const saved=await read(roomId);const groups=Object.values(saved.allocations.car.groups);
  assert.equal(Object.keys(saved.participants).length,cars*5);assert.equal(groups.length,cars);
  for(const group of groups) assert.equal(Object.values(saved.allocations.car.placements).filter(p=>p.kind==='member'&&p.groupId===group.id).length,5);
  const legacy=createReference().migrateAppData(saved);assert.equal(Object.keys(legacy.participants).length,cars*5);
  for(const snapshot of [legacy,clients[1].store.getSnapshot(),createRoomStore({initial:saved}).getSnapshot()]) {
   const candidate=lotteryCandidates(snapshot,store.domain.applicants).find(c=>c.organizer);
   assert.ok(candidate);assert.ok(snapshot.participants[candidate.id]);
   assert.ok(validateLottery(lotteryCandidates(snapshot,store.domain.applicants),{vehicles:{},fixed:[],count:1}).required.includes(candidate.key));
  }
  assert.equal(clients[0].sync.getSnapshot().kind,'connected',clients[0].sync.getSnapshot().error);
 } finally { await Promise.all(clients.map(c=>c.dispose())); }
});

test('first form link marks a same-name manual roster unconfirmed before read reconciliation and explicit mapping syncs across clients', { timeout: 30000 }, async () => {
  const normalizeRoom = value => structuredClone(createRoomStore({ initial: value, clock: { now: () => 1796800000000, isServerAligned: () => true } }).getSnapshot());
  const roomId = 'RCFIRSTFORMIDENTITY01';
  const initial = createNormalLotteryRoom();
  initial.participants = { manual: { id: 'manual', name: '手動 花子', grade: 2, canDrive: false, capacity: 0, memo: '', flag: 'none', locked: false, updatedAt: 1796800000000 } };
  initial.allocations.car.groups = {}; initial.allocations.car.placements = {};
  initial.allocations.team.groups = {}; initial.allocations.team.placements = {};
  delete initial.meta.applicationSync;
  initial.meta.participantSelectionConfirmed = false;
  initial.meta.applicantParticipantIds = {};
  const canonicalInitial = normalizeRoom(initial);
  await seed(roomId, canonicalInitial);
  const beforeLink = await read(roomId);
  const first = await client(roomId, 'first-link-owner');
  const metadata = { kind: 'formApplicationSync', version: 2, formId: 'first-link-unconfirmed', responseCount: 1, applicants: { response1: { name: '手動 花子', grade: 4, canDrive: true, capacity: 3 } } };
  const applicantSync = createApplicantSync({ store: first.store, transport: first.transport });
  const intents = [];
  let outboxAtEnqueue = null;
  first.store.subscribeIntents(intent => { intents.push(intent); outboxAtEnqueue = first.storage.read('outbox'); });
  applicantSync.start();
  try {
    await seedPath(`rooms/${roomId}/meta/applicationSync`, metadata);
    await observe(first.store, state => state.meta?.participantSelectionConfirmed === false);
    assert.equal(intents.length, 0, 'metadata receipt does not infer or emit confirmation intent');
    assert.equal(outboxAtEnqueue, null, 'metadata receipt does not enqueue a room write');
    first.store.command('syncApplicantDetails');
    const local = first.store.getSnapshot();
    assert.equal(local.participants.manual.grade, 2);
    assert.equal(Object.keys(local.meta.applicantParticipantIds || {}).length, 0);
    assert.equal(Object.keys(local.allocations.car.groups).length, 0);
    assert.equal(first.sync.getSnapshot().kind, 'connected', first.sync.getSnapshot().error);
    const afterLink = await read(roomId);
    assert.equal(afterLink.meta.participantSelectionConfirmed, false, 'the explicit pre-link marker remains in RTDB');
    assert.deepEqual(afterLink.participants, beforeLink.participants, 'the manual person and grade remain unchanged');
    assert.deepEqual(afterLink.meta.applicantParticipantIds || {}, {});
    assert.equal(Object.keys(afterLink.allocations.car.groups || {}).length, 0);

    const second = await client(roomId, 'first-link-reader');
    const secondSync = createApplicantSync({ store: second.store, transport: second.transport });
    secondSync.start();
    try {
      await observe(second.store, state => state.meta?.applicationSync?.applicants?.response1?.name === '手動 花子');
      const candidates = lotteryCandidates(second.store.getSnapshot(), second.store.domain.applicants);
      assert.equal(candidates.length, 2, 'the new response and same-name manual person remain separate');
      assert.ok(candidates.every(candidate => candidate.ambiguous), 'the unresolved identity blocks lottery');
      second.store.command('syncApplicantDetails');
      await second.sync.flush();
      assert.deepEqual(await read(roomId), afterLink, 'the second client also reads without modifying person or allocation data');
    } finally { secondSync.dispose(); await second.dispose(); }
  } finally { applicantSync.dispose(); await first.dispose(); }
});

test('cold startup of an already linked room without a confirmation marker does not merge a same-name manual participant', { timeout: 30000 }, async () => {
  const roomId = 'RCCOLDLINKIDENTITY01';
  const metadata = { kind: 'formApplicationSync', version: 2, formId: 'cold-linked-form', responseCount: 1, applicants: { response1: { name: '手動 花子', grade: 4, canDrive: true, capacity: 3 } } };
  const source = createRoomStore({ initial: {}, clock: { now: () => 1796800000000, isServerAligned: () => true } });
  source.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
  const initial = structuredClone(source.getSnapshot());
  initial.meta.applicationSync = metadata;
  delete initial.meta.participantSelectionConfirmed;
  initial.meta.applicantParticipantIds = {};
  const normalizeRoom = value => structuredClone(createRoomStore({ initial: value, clock: { now: () => 1796800000000, isServerAligned: () => true } }).getSnapshot());
  await seed(roomId, normalizeRoom(initial));
  const before = await read(roomId);
  const cold = await client(roomId, 'cold-linked-reader');
  const applicantSync = createApplicantSync({ store: cold.store, transport: cold.transport });
  try {
    await observe(cold.sync, state => cold.store.getSnapshot().meta?.applicationSync?.formId === metadata.formId
      && cold.store.getSnapshot().participants[Object.keys(before.participants)[0]]?.grade === 2);
    assert.equal(Object.keys(cold.store.getSnapshot().participants).length, 1, 'the cold room starts with one manual participant');
    assert.equal(cold.store.domain.applicants.validApplicationSync(cold.store.getSnapshot().meta.applicationSync), true);
    applicantSync.start();
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.deepEqual(cold.store.getSnapshot().meta.applicantParticipantIds || {}, {}, 'the cold client must not infer an identity mapping');
    assert.equal(cold.store.getSnapshot().participants[Object.keys(before.participants)[0]].grade, 2, 'the cold local roster remains unchanged');
    const after = await read(roomId);
    assert.deepEqual(after.participants, before.participants, 'cold metadata must not overwrite the manual person or grade');
    assert.deepEqual(after.allocations, before.allocations, 'cold metadata must not create a driver group or change placements');
    assert.deepEqual(after.meta.applicantParticipantIds || {}, before.meta.applicantParticipantIds || {}, 'cold metadata must not infer an identity mapping');
    assert.equal(after.meta.participantSelectionConfirmed, undefined, 'an already linked historical room without an authoritative intent keeps its missing marker');
    assert.equal(cold.store.getSnapshot().participants[Object.keys(before.participants)[0]].grade, 2);
  } finally { applicantSync.dispose(); await cold.dispose(); }
});

test('opening a confirmed mapped room does not apply changed applicant grade or vehicle data', { timeout: 30000 }, async () => {
  const roomId = 'RCCONFIRMEDREADONLY01';
  const source = createRoomStore({ initial: {}, clock: { now: () => 1796800000000, isServerAligned: () => true } });
  source.command('addParticipants', { people: [{ name: '確定済み 花子', grade: 2 }] });
  const initial = structuredClone(source.getSnapshot());
  const participantId = Object.keys(initial.participants)[0];
  initial.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'confirmed-readonly', responseCount: 1, applicants: { response1: { name: '確定済み 花子', grade: 4, canDrive: true, capacity: 3 } } };
  initial.meta.participantSelectionConfirmed = true;
  initial.meta.applicantParticipantIds = { response1: participantId };
  const canonical = structuredClone(createRoomStore({ initial, clock: { now: () => 1796800000000, isServerAligned: () => true } }).getSnapshot());
  await seed(roomId, canonical);
  const before = await read(roomId);
  const beforeMetadata = await readPath(`rooms/${roomId}/meta/applicationSync`);
  const opened = await client(roomId, 'confirmed-readonly');
  const applicantSync = createApplicantSync({ store: opened.store, transport: opened.transport, roomSync: opened.sync });
  try {
    applicantSync.start();
    await new Promise(resolve => setTimeout(resolve, 100));
    await opened.sync.flush();
    assert.deepEqual(await read(roomId), before, 'opening a confirmed roster must not overwrite the saved participant grade or add a car group');
    assert.deepEqual(await readPath(`rooms/${roomId}/meta/applicationSync`), beforeMetadata);
    assert.equal(opened.store.getSnapshot().participants[participantId].grade, 2);
    assert.equal(Object.keys(opened.store.getSnapshot().allocations.car.groups).length, 0);
  } finally { applicantSync.dispose(); await opened.dispose(); }
});

test('an old form child delivered around a new canonical root cannot restore stale applicants or mutate the roster', { timeout: 30000 }, async () => {
  const roomId = 'RCSTALEFORMCHILD01';
  const source = createRoomStore({ initial: {}, clock: { now: () => 1796800000000, isServerAligned: () => true } });
  source.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
  const initial = structuredClone(source.getSnapshot());
  const participantId = Object.keys(initial.participants)[0];
  initial.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'old-form', responseCount: 1, applicants: { oldResponse: { name: '手動 花子', grade: 4, canDrive: true, capacity: 3 } } };
  initial.meta.participantSelectionConfirmed = true;
  initial.meta.applicantParticipantIds = { oldResponse: participantId };
  await seed(roomId, initial);

  const opened = await client(roomId, 'stale-form-child');
  let childListener;
  const stagedTransport = { subscribeApplicationMetadata(listener) { childListener = listener; return () => {}; } };
  const applicantSync = createApplicantSync({ store: opened.store, transport: stagedTransport, roomSync: opened.sync });
  const staleChild = initial.meta.applicationSync;
  const newRootStore = createRoomStore({ initial: initial, clock: { now: () => 1796800000000, isServerAligned: () => true } });
  const newRoot = structuredClone(newRootStore.getSnapshot());
  newRoot.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'new-form', responseCount: 0, applicants: {} };
  newRoot.meta.participantSelectionConfirmed = false;
  newRoot.meta.applicantParticipantIds = {};
  const newChild = newRoot.meta.applicationSync;
  try {
    await observe(opened.sync, state => state.hasLoadedRoom && opened.store.getSnapshot().meta?.applicationSync?.formId === 'old-form');
    applicantSync.start();
    childListener(staleChild); // Old child was already in flight before the form changed.
    await seed(roomId, newRoot);
    await observe(opened.sync, state => opened.store.getSnapshot().meta?.applicationSync?.formId === 'new-form');
    const afterNewRoot = await read(roomId);
    childListener(staleChild); // An old child callback races after the new canonical root.
    childListener(newChild);
    await new Promise(resolve => setTimeout(resolve, 100));
    await opened.sync.flush();
    assert.deepEqual(await read(roomId), afterNewRoot, 'stale child callbacks must not commit old response identity, grade, or vehicle changes');
    assert.equal(opened.store.getSnapshot().meta.applicationSync.formId, 'new-form');
    assert.deepEqual(opened.store.getSnapshot().meta.applicationSync.applicants || {}, {});
    assert.equal(opened.store.getSnapshot().participants[participantId].grade, 2);
    assert.equal(Object.values(opened.store.getSnapshot().allocations.car.groups).some(group => group.ownerId === participantId), false);
  } finally { applicantSync.dispose(); await opened.dispose(); }
});

test('an organizer explicitly confirms a legacy saved roster and a second client reads only the confirmation metadata', { timeout: 30000 }, async () => {
  const roomId = 'RCLEGACYSAVEDROSTER01';
  const source = createRoomStore({ initial: {}, clock: { now: () => 1796800000000, isServerAligned: () => true } });
  source.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
  const initial = structuredClone(source.getSnapshot());
  const participantId = Object.keys(initial.participants)[0];
  initial.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'legacy-158', responseCount: 1, applicants: { response1: { name: '手動 花子', grade: 4, canDrive: true, capacity: 3 } } };
  initial.meta.applicantParticipantIds = { response1: participantId };
  delete initial.meta.participantSelectionConfirmed;
  delete initial.meta.participantVehicleSelection;
  for (const type of ['car', 'team']) {
    const conditionsKey = source.domain.randomization.getRandomizationConditionsKey(initial, type);
    initial.allocations[type].randomization = source.domain.randomization.createRandomizationHistory(conditionsKey, `legacy-${type}`);
    initial.allocations[type].randomization.runs = { [`saved-${type}-run`]: true };
  }
  const canonical = structuredClone(createRoomStore({ initial, clock: { now: () => 1796800000000, isServerAligned: () => true } }).getSnapshot());
  await seed(roomId, canonical);
  const persistedBeforeOpen = await read(roomId);
  const clients = [await client(roomId, 'legacy-confirm-a'), await client(roomId, 'legacy-confirm-b')];
  const applicantSyncs = clients.map(item => createApplicantSync({ store: item.store, transport: item.transport, roomSync: item.sync }));
  try {
    applicantSyncs.forEach(service => service.start());
    await Promise.all(clients.map(item => observe(item.sync, state => state.hasLoadedRoom)));
    const before = persistedBeforeOpen;
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.deepEqual(await read(roomId), before, 'opening either client does not infer confirmation or update participant details');
    const beforeLocalAllocations = structuredClone(clients[0].store.getSnapshot().allocations);
    clients[0].store.command('confirmSavedRoster');
    assert.deepEqual(clients[0].store.getSnapshot().allocations, beforeLocalAllocations, 'the explicit confirmation command leaves allocations unchanged locally');
    await clients[0].sync.flush();
    const afterFirstClientWrite = await read(roomId);
    assert.deepEqual(afterFirstClientWrite.allocations, before.allocations, 'the first explicit confirmation write does not change allocations');
    await observe(clients[1].sync, () => clients[1].store.getSnapshot().meta?.participantSelectionMode === 'saved-roster');
    const after = await read(roomId);
    assert.equal(after.meta.participantSelectionConfirmed, true);
    assert.equal(after.meta.participantSelectionMode, 'saved-roster');
    assert.deepEqual(after.participants, before.participants);
    assert.deepEqual(after.allocations, before.allocations);
    assert.deepEqual(after.settlement, before.settlement);
    assert.deepEqual(after.meta.applicationSync, before.meta.applicationSync);
    assert.deepEqual(after.meta.applicantParticipantIds, before.meta.applicantParticipantIds);
    assert.deepEqual(await readPath(`rooms/${roomId}/meta/applicationSync`), before.meta.applicationSync);
    assert.equal(clients[1].store.getSnapshot().participants[participantId].grade, before.participants[participantId].grade);
  } finally { applicantSyncs.forEach(service => service.dispose()); await Promise.all(clients.map(item => item.dispose())); }
});

test('metadata arrival order is read-only for confirmed, markerless legacy and unconfirmed rooms', { timeout: 60000 }, async () => {
  const metadataFor = (formId, grade, canDrive) => ({ kind: 'formApplicationSync', version: 2, formId, responseCount: 1, applicants: { response1: { name: '手動 花子', grade, canDrive, capacity: canDrive ? 3 : 0 } } });
  const cases = [
    { name: 'explicitly confirmed', marker: true, grade: 2, canDrive: false },
    { name: 'legacy confirmed without marker, explicit mapping and saved lottery evidence', marker: undefined, mapped: true, legacyEvidence: true, grade: 2, canDrive: false },
    { name: 'first-link unconfirmed', marker: false, grade: 4, canDrive: true },
  ];
  for (const scenario of cases) for (const order of ['room-first', 'metadata-first']) {
    const roomId = `RCORDER${scenario.marker === true ? 'TRUE' : scenario.marker === false ? 'FALSE' : 'LEGACY'}${order === 'room-first' ? 'ROOT' : 'META'}01`;
    const metadata = metadataFor(roomId, scenario.grade, scenario.canDrive);
    const source = createRoomStore({ initial: {}, clock: { now: () => 1796800000000, isServerAligned: () => true } });
    source.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
    const initial = structuredClone(source.getSnapshot());
    initial.meta.applicationSync = metadata;
    if (scenario.marker === undefined) delete initial.meta.participantSelectionConfirmed;
    else initial.meta.participantSelectionConfirmed = scenario.marker;
    const manualId = Object.keys(initial.participants)[0];
    initial.meta.applicantParticipantIds = scenario.mapped ? { response1: manualId } : {};
    if (scenario.legacyEvidence) initial.meta.participantVehicleSelection = { [manualId]: { enabled: false, capacity: 0 } };
    const canonical = structuredClone(createRoomStore({ initial, clock: { now: () => 1796800000000, isServerAligned: () => true } }).getSnapshot());
    await seed(roomId, canonical);
    const before = await read(roomId);
    const beforeMetadata = await readPath(`rooms/${roomId}/meta/applicationSync`);
    const transport = await createFirebaseTransport({ config, roomId, emulator });
    const store = createRoomStore({ clock: transport.clock });
    const sync = createRoomSync({ store, storage: memoryStorage(), transport, clientId: `order-${order}`, clock: transport.clock, legacyLoadWrites: false });
    let observedMetadata;
    let resolveMetadata;
    const metadataSeen = new Promise(resolve => { resolveMetadata = resolve; });
    const applicantTransport = {
      subscribeApplicationMetadata(listener, onError) {
        return transport.subscribeApplicationMetadata(value => { observedMetadata = value; listener(value); resolveMetadata(value); }, onError);
      },
    };
    const applicantSync = createApplicantSync({ store, transport: applicantTransport, roomSync: sync });
    try {
      if (order === 'metadata-first') {
        applicantSync.start();
        await metadataSeen;
        assert.equal(sync.getSnapshot().hasLoadedRoom, false, 'metadata arrived before canonical room hydration');
        sync.start();
      } else {
        sync.start();
        await observe(sync, state => state.hasLoadedRoom && store.getSnapshot().meta?.applicationSync?.formId === roomId);
        applicantSync.start();
        await metadataSeen;
      }
      await observe(sync, state => state.hasLoadedRoom && store.getSnapshot().meta?.applicationSync?.formId === roomId);
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.deepEqual(observedMetadata, beforeMetadata, `${scenario.name}/${order} receives the independent metadata snapshot`);
      assert.equal(store.getSnapshot().meta.participantSelectionConfirmed, scenario.marker, `${scenario.name}/${order} keeps its marker`);
      const resolvedId = store.participantIdForApplicant('response1', metadata.applicants.response1);
      assert.equal(resolvedId, scenario.marker === true || scenario.legacyEvidence ? manualId : '', `${scenario.name}/${order} trusts only explicit selection evidence`);
      const projectedOutputs = room => {
        const project = createProjectDomain({ getRoom: () => room, settlement: store.domain.settlement });
        const announced = project.committedParticipants();
        return { announced, exportSelection: project.committedExportSelection(), csv: project.buildParticipantCsv(announced) };
      };
      const after = await read(roomId);
      assert.deepEqual(after, before, `${scenario.name}/${order} leaves the complete room body byte-stable`);
      assert.deepEqual(await readPath(`rooms/${roomId}/meta/applicationSync`), beforeMetadata, `${scenario.name}/${order} leaves the application metadata path byte-stable`);
      assert.deepEqual(projectedOutputs(store.domain.migrate(after)), projectedOutputs(store.domain.migrate(before)), `${scenario.name}/${order} preserves announcement and CSV projections`);
    } finally { applicantSync.dispose(); sync.dispose(); await transport.dispose(); }
  }
});

test('distinct explicit response mappings survive confirmation, transaction and a second-client read', { timeout: 30000 }, async () => {
  const normalizeRoom = value => structuredClone(createRoomStore({ initial: value, clock: { now: () => 1796800000000, isServerAligned: () => true } }).getSnapshot());
  const mappedRoomId = 'RCEXPLICITIDENTITY02';
  const mapped = createNormalLotteryRoom();
  mapped.participants = {
    'mapped-a': { id: 'mapped-a', name: '応募者 A', grade: 2, canDrive: false, capacity: 0, memo: '', flag: 'none', locked: false, updatedAt: 1796800000000 },
    'mapped-b': { id: 'mapped-b', name: '応募者 B', grade: 2, canDrive: false, capacity: 0, memo: '', flag: 'none', locked: false, updatedAt: 1796800000000 },
  };
  mapped.allocations.car.groups = {}; mapped.allocations.car.placements = {};
  mapped.allocations.team.groups = {}; mapped.allocations.team.placements = {};
  mapped.meta.applicationSync.applicants = {
    response1: { name: '佐藤 太郎', grade: 2, canDrive: false, capacity: 0 },
    response2: { name: '佐藤　太郎', grade: 2, canDrive: false, capacity: 0 },
  };
  mapped.meta.applicationSync.responseCount = 2;
  mapped.meta.participantSelectionConfirmed = false;
  mapped.meta.applicantParticipantIds = { response1: 'mapped-a', response2: 'mapped-b' };
  const canonicalMapped = normalizeRoom(mapped);
  await seed(mappedRoomId, canonicalMapped);
  const mappedClient = await client(mappedRoomId, 'mapped-identity');
  try {
    const store = mappedClient.store;
    const room = store.getSnapshot();
    const rawRemote = store.domain.migrate(await read(mappedRoomId));
    for (const path of ['meta/applicationSync', 'participants', 'participantTombstones', 'allocations/car', 'allocations/team', 'settlement', 'meta/applicantParticipantIds', 'meta/participantVehicleSelection']) {
      assert.deepEqual(store.domain.sync.getSyncPathValue(rawRemote, path), store.domain.sync.getSyncPathValue(room, path), `fresh emulator base matches ${path}`);
    }
    const candidates = lotteryCandidates(room, store.domain.applicants);
    assert.equal(candidates.length, 2);
    assert.ok(candidates.every(candidate => !candidate.ambiguous), 'distinct explicit response IDs resolve identical display names');
    const intents = []; let outboxAtEnqueue = null;
    store.subscribeIntents(intent => { intents.push(intent); outboxAtEnqueue = mappedClient.storage.read('outbox'); });
    store.command('confirmLottery', { conditionsKey: lotteryConditionsKey(room), selectedKeys: candidates.map(candidate => candidate.key), vehicles: {} });
    assert.equal(store.getSnapshot().meta.participantSelectionConfirmed, true, 'explicit confirmation updates the local room');
    assert.equal(intents.at(-1).patch['meta/participantSelectionConfirmed'], true, 'the shared entity patch includes the explicit confirmation');
    assert.equal(outboxAtEnqueue?.patch?.['meta/participantSelectionConfirmed'], true, 'the pending outbox contains the confirmation');
    assert.ok(outboxAtEnqueue?.precondition?.length, 'the outbox carries the guarded identity snapshot');
    await mappedClient.sync.flush();
    assert.equal(mappedClient.sync.getSnapshot().kind, 'connected', mappedClient.sync.getSnapshot().error);
    assert.equal(mappedClient.sync.getDiagnostics().at(-1)?.kind, 'saved', 'the guarded transaction is recorded as committed');
    const saved = await read(mappedRoomId);
    assert.equal(Object.keys(saved.participants).length, 2, 'confirmation retains both explicitly mapped people');
    assert.deepEqual(saved.meta.applicantParticipantIds, { response1: 'mapped-a', response2: 'mapped-b' });
    assert.equal(saved.meta.participantSelectionConfirmed, true, JSON.stringify(mappedClient.sync.getDiagnostics()));
    const reader = await client(mappedRoomId, 'mapped-identity-reader');
    try {
      assert.equal(reader.store.getSnapshot().meta.participantSelectionConfirmed, true, 'a second client reads the saved confirmation');
      assert.deepEqual(reader.store.getSnapshot().meta.applicantParticipantIds, { response1: 'mapped-a', response2: 'mapped-b' });
      assert.equal(Object.keys(reader.store.getSnapshot().participants).length, 2);
    } finally { await reader.dispose(); }
  } finally { await mappedClient.dispose(); }
});
import {prepareTransfer,transferView} from '../../src/services/settlement-transfers.js';
test('amount receipts on RTDB retain exact amounts, merge independent targets and reject stale same-target cancellation',{timeout:30000},async()=>{
 const roomId='TRANSFEREMULATOR01';const initial=createRoomStore({initial:fixture}).getSnapshot();await seed(roomId,initial);const a=await client(roomId,'transfer-a'),b=await client(roomId,'transfer-b');
 const view=(c,kind='driver',name='仮参加者D')=>transferView(c.store.getSnapshot(),c.store.domain,kind,name);
 try{
 const first=view(a);const intent=prepareTransfer(a.store,first),done=a.sync.waitForIntent(intent.sequence);await a.sync.flush();assert.equal(await done,true,a.sync.getSnapshot().message);
 await observe(b.sync,()=>view(b).actual===first.planned);assert.equal(transferView(await read(roomId),a.store.domain,'driver','仮参加者D').actual,first.planned);
 const one=view(a,'collection','仮参加者C'),two=view(b,'collection','仮参加者E');prepareTransfer(a.store,one);prepareTransfer(b.store,two);await Promise.all([a.sync.flush(),b.sync.flush()]);const saved=await read(roomId);assert.equal(transferView(saved,a.store.domain,'collection','仮参加者C').actual,one.planned);assert.equal(transferView(saved,a.store.domain,'collection','仮参加者E').actual,two.planned);
 await observe(b.sync,()=>!!b.store.getSnapshot().settlement.transferAccounts?.[one.key]);await observe(a.sync,()=>!!a.store.getSnapshot().settlement.transferAccounts?.[two.key]);
 const av=view(a),bv=view(b);const ai=prepareTransfer(a.store,av,{cancelId:av.cancellable[0].id});const bi=prepareTransfer(b.store,bv,{cancelId:bv.cancellable[0].id});const p=a.sync.waitForIntent(ai.sequence),q=b.sync.waitForIntent(bi.sequence);await Promise.all([a.sync.flush(),b.sync.flush()]);assert.deepEqual([await p,await q],[true,false]);assert.equal(transferView(await read(roomId),a.store.domain,'driver','仮参加者D').actual,0);
 const legacy=createReference();assert.deepEqual(plain(legacy.migrateAppData(await read(roomId)).settlement.transferAccounts),plain((await read(roomId)).settlement.transferAccounts));
 }finally{await Promise.all([a.dispose(),b.dispose()]);await seed(roomId,null);}
});
test('current Rules reject a receipt transaction atomically and preserve the old amount',{timeout:30000},async()=>{
 const roomId='TRANSFERDENIED01';const initial=createRoomStore({initial:fixture}).getSnapshot();await seed(roomId,initial);
 const transport=await createFirebaseTransport({config,roomId,emulator});const store=createRoomStore({initial,clock:transport.clock});const storage=memoryStorage();const rejected={...transport,transaction:updater=>transport.transaction(current=>{const next=updater(current);if(next)next.schemaVersion=999;return next;})};const sync=createRoomSync({store,storage,transport:rejected,clock:transport.clock,clientId:'transfer-denied',legacyLoadWrites:false});
 try{sync.start();await observe(sync,status=>status.kind==='connected');const view=transferView(store.getSnapshot(),store.domain,'driver','仮参加者D');const intent=prepareTransfer(store,view),done=sync.waitForIntent(intent.sequence);await sync.flush();assert.equal(await done,false);assert.equal(transferView(store.getSnapshot(),store.domain,'driver','仮参加者D').actual,0);assert.equal(storage.read('outbox'),null);assert.deepEqual((await read(roomId)).settlement.transferAccounts,undefined);}finally{sync.dispose();await transport.dispose();await seed(roomId,null);}
});
test('receipt held in flight is rejected when another SDK client changes the calculated amount',{timeout:30000},async()=>{
 const roomId='TRANSFERSTALE01';const initial=createRoomStore({initial:fixture}).getSnapshot();await seed(roomId,initial);let release;const gate=new Promise(resolve=>{release=resolve;});const transport=await createFirebaseTransport({config,roomId,emulator});const store=createRoomStore({initial,clock:transport.clock});const storage=memoryStorage();const delayed={...transport,async transaction(updater){await gate;return transport.transaction(updater);}};const sync=createRoomSync({store,storage,transport:delayed,clock:transport.clock,clientId:'transfer-held',legacyLoadWrites:false});const b=await client(roomId,'transfer-cost');
 try{sync.start();await observe(sync,s=>s.kind==='connected');const view=transferView(store.getSnapshot(),store.domain,'driver','仮参加者D');const i=prepareTransfer(store,view),done=sync.waitForIntent(i.sequence);const {state}=b.store.domain.settlementInput(b.store.getSnapshot());state.rounding='10';b.store.command('settlement',{state});await b.sync.flush();release();await sync.flush();assert.equal(await done,false);assert.equal(transferView(await read(roomId),store.domain,'driver','仮参加者D').actual,0);assert.equal(sync.getSnapshot().pendingSettlementTransfer,false);}finally{release();sync.dispose();await transport.dispose();await b.dispose();await seed(roomId,null);}
});

import { saveSettlementFunding, settlementFunding } from '../../src/services/settlement-funding.js';
test('shared funding approval, request and corrected receipt use independent current state on RTDB', { timeout: 30000 }, async () => {
  const roomId = 'FUNDINGEMULATOR01';
  await seed(roomId, createRoomStore({ initial: fixture }).getSnapshot());
  const first = await client(roomId, 'funding-first');
  const second = await client(roomId, 'funding-second');
  const view = ({ store }) => settlementFunding(store.getSnapshot(), store.domain);
  try {
    await saveSettlementFunding(first, view(first), { action: 'approve' });
    await observe(second.sync, () => view(second).approvalCurrent);
    await saveSettlementFunding(second, view(second), { action: 'request' });
    await observe(first.sync, () => view(first).requestCurrent);
    assert.equal(view(first).received, 0);
    const amount = view(first).planned;
    await saveSettlementFunding(first, view(first), { action: 'receive', amount });
    await observe(second.sync, () => view(second).complete);
    const { state } = second.store.domain.settlementInput(second.store.getSnapshot());
    state.cars['仮参加者D'].dist = '150';
    second.store.command('settlement', { state });
    await second.sync.flush();
    await observe(first.sync, () => !view(first).approvalCurrent);
    assert.equal(view(first).requestCurrent, false);
    assert.equal(view(first).received, amount);
    await saveSettlementFunding(first, view(first), { action: 'receive', amount: 0 });
    await observe(second.sync, () => view(second).received === 0);
    assert.deepEqual(view(second).receiptHistory.map(receipt => receipt.amount), [0, amount]);
  } finally {
    await Promise.all([first.dispose(), second.dispose()]);
    await seed(roomId, null);
  }
});

test('external applicants, guarded selection and car assignments are shared over RTDB', { timeout: 30000 }, async () => {
  const roomId = 'IMPORTEDAPPLICANTSEMULATOR';
  await seed(roomId, createRoomStore().getSnapshot());
  const clients = [];
  try {
    const first = await client(roomId, 'imported-applicants-a');
    clients.push(first);
    const second = await client(roomId, 'imported-applicants-b');
    clients.push(second);
    const importedCount = room => Object.keys(room.meta?.importedApplicants || {}).length;
    const waitForRoom = (device, predicate) => observe(device.sync, () => predicate(device.store.getSnapshot()));
    first.store.command('importApplicants', { people: [
      { name: '架空 運転手', driver: true },
      { name: '架空 同乗者' },
    ] });
    await first.sync.flush();
    await waitForRoom(second, room => importedCount(room) === 2);
    const beforeAddition = first.store.getSnapshot();
    assert.equal(Object.keys(beforeAddition.participants).length, 0);
    assert.equal(beforeAddition.meta.applicationSync, undefined);
    const candidates = room => lotteryCandidates(room, first.store.domain.applicants);
    const vehicles = room => Object.fromEntries(candidates(room).filter(person => person.vehicle)
      .map(person => [person.key, { enabled: true, capacity: 3 }]));
    const stale = { conditionsKey: lotteryConditionsKey(beforeAddition),
      selectedKeys: candidates(beforeAddition).map(person => person.key), vehicles: vehicles(beforeAddition) };

    second.store.command('importApplicants', { people: [{ name: '架空 追加応募者' }] });
    await second.sync.flush();
    await waitForRoom(first, room => importedCount(room) === 3);
    assert.throws(() => first.store.command('confirmLottery', stale), /条件が変わりました/);
    assert.equal(Object.keys((await read(roomId)).participants || {}).length, 0);

    const fresh = first.store.getSnapshot();
    first.store.command('confirmLottery', { conditionsKey: lotteryConditionsKey(fresh),
      selectedKeys: candidates(fresh).map(person => person.key), vehicles: vehicles(fresh) });
    await first.sync.flush();
    await waitForRoom(second, room => room.meta?.participantSelectionConfirmed === true);
    assert.equal(Object.keys(second.store.getSnapshot().participants).length, 3);
    first.store.command('randomize', { type: 'car' });
    await first.sync.flush();
    await waitForRoom(second, room => second.store.domain.canonical.projectAllocation(room, 'car').waiting.length === 0);
    const saved = await read(roomId);
    assert.equal(importedCount(saved), 3);
    assert.equal(saved.meta.applicationSync, undefined);
    assert.equal(second.store.domain.canonical.projectAllocation(second.store.getSnapshot(), 'car').cars.length, 1);
    assert.equal(second.store.domain.canonical.projectAllocation(second.store.getSnapshot(), 'car').cars[0].members.length, 2);
  } finally {
    await Promise.all(clients.map(device => device.dispose()));
    await seed(roomId, null);
  }
});

test('RTDB rejects an in-flight lottery confirmation if another client imports an applicant', { timeout: 30000 }, async () => {
  const roomId = 'IMPORTEDLOTTERYRACE';
  const initial = createRoomStore();
  initial.command('importApplicants', { people: [{ name: '架空 花子' }, { name: '架空 太郎' }] });
  await seed(roomId, initial.getSnapshot());
  const transport = await createFirebaseTransport({ config, roomId, emulator });
  const store = createRoomStore({ clock: transport.clock, clientId: 'imported-lottery-held' });
  let release;
  let notifyTransactionStarted;
  const gate = new Promise(resolve => { release = resolve; });
  const transactionStarted = new Promise(resolve => { notifyTransactionStarted = resolve; });
  const sync = createRoomSync({
    store, storage: memoryStorage(), clock: transport.clock, clientId: 'imported-lottery-held', legacyLoadWrites: false,
    transport: { ...transport, async transaction(updater) {
      notifyTransactionStarted();
      await gate;
      return transport.transaction(updater);
    } },
  });
  let second;
  try {
    sync.start();
    await observe(sync, status => status.kind === 'connected');
    second = await client(roomId, 'imported-lottery-peer');
    const room = store.getSnapshot();
    const intent = store.command('confirmLottery', {
      conditionsKey: lotteryConditionsKey(room),
      selectedKeys: lotteryCandidates(room, store.domain.applicants).map(person => person.key),
      vehicles: {},
    });
    const result = sync.waitForIntent(intent.sequence);
    const flush = sync.flush();
    await transactionStarted;
    second.store.command('importApplicants', { people: [{ name: '架空 追加応募者' }] });
    await second.sync.flush();
    release();
    await flush;
    assert.equal(await result, false);
    const saved = await read(roomId);
    assert.equal(Object.keys(saved.meta.importedApplicants).length, 3);
    assert.equal(saved.meta.participantSelectionConfirmed, false);
    assert.equal(Object.keys(saved.participants || {}).length, 0);
  } finally {
    release();
    sync.dispose();
    await transport.dispose();
    await second?.dispose();
    await seed(roomId, null);
  }
});

for (const route of ['lottery', 'direct roster']) {
  test(`RTDB preserves a ${route} saved before a delayed external import`, { timeout: 30000 }, async () => {
    const roomId = route === 'lottery' ? 'LATEIMPORTLOTTERY' : 'LATEIMPORTDIRECT';
    const people = [{ name: '架空 花子' }, { name: '架空 太郎' }];
    const initial = createRoomStore();
    if (route === 'lottery') initial.command('importApplicants', { people });
    await seed(roomId, initial.getSnapshot());
    let release;
    let notifyTransactionStarted;
    const gate = new Promise(resolve => { release = resolve; });
    const transactionStarted = new Promise(resolve => { notifyTransactionStarted = resolve; });
    const transport = await createFirebaseTransport({ config, roomId, emulator });
    const store = createRoomStore({ clock: transport.clock, clientId: 'late-import' });
    const storage = memoryStorage();
    const sync = createRoomSync({
      store, storage, clock: transport.clock, clientId: 'late-import', legacyLoadWrites: false,
      transport: { ...transport, async transaction(updater) {
        notifyTransactionStarted();
        await gate;
        return transport.transaction(updater);
      } },
    });
    let peer;
    try {
      sync.start();
      await observe(sync, state => state.hasLoadedRoom);
      peer = await client(roomId, 'save-roster-first');
      store.command('importApplicants', { people: [{ name: '架空 遅れて届いた応募者' }] });
      const flush = sync.flush();
      await transactionStarted;

      if (route === 'lottery') {
        const room = peer.store.getSnapshot();
        peer.store.command('confirmLottery', {
          conditionsKey: lotteryConditionsKey(room),
          selectedKeys: lotteryCandidates(room, peer.store.domain.applicants).map(person => person.key),
          vehicles: {},
        });
      } else {
        peer.store.command('addParticipants', { people });
      }
      await peer.sync.flush();
      const savedRoster = await read(roomId);
      assert.equal(Object.keys(savedRoster.participants).length, 2);
      assert.equal(savedRoster.meta?.participantSelectionConfirmed === true, route === 'lottery');
      await observe(store, room => Object.keys(room.participants || {}).length === 2);
      assert.deepEqual(store.getSnapshot().meta.importedApplicants, savedRoster.meta?.importedApplicants);

      release();
      await flush;
      assert.deepEqual(await read(roomId), savedRoster);
      assert.deepEqual(store.getSnapshot().participants, peer.store.getSnapshot().participants);
      assert.deepEqual(store.getSnapshot().meta, peer.store.getSnapshot().meta);
      assert.equal(storage.read('outbox', null), null);
      assert.match(sync.getSnapshot().rejectedUpdate, /応募者の取り込みを共有できませんでした/);
    } finally {
      release();
      sync.dispose();
      await transport.dispose();
      await peer?.dispose();
      await seed(roomId, null);
    }
  });
}

test('a room saved by the legacy app survives React and legacy edits over RTDB', { timeout: 30000 }, async () => {
  const roomId = 'LEGACYSAVEROUNDTRIP';
  const legacy = createReference();
  await seed(roomId, null);
  const legacyRoom = plain(legacy.migrateAppData(fixture));
  const legacyTransport = await createFirebaseTransport({ config, roomId, emulator });
  let react;
  try {
    const created = await legacyTransport.transaction(current => current === null ? legacyRoom : undefined);
    assert.equal(created.committed, true);
    const legacyExpected = plain(legacy.migrateAppData(await read(roomId)));
    react = await client(roomId, 'react-legacy-reader', { legacyLoadWrites: true });
    const opened = react.store.getSnapshot();
    assert.deepEqual(semanticRoom(opened.participants), semanticRoom(legacyExpected.participants));
    assert.deepEqual(semanticRoom(opened.allocations), semanticRoom(legacyExpected.allocations));
    assert.deepEqual(opened.settlement, legacyExpected.settlement);
    const id = Object.keys(opened.participants)[0];
    react.store.command('editParticipant', { id, changes: { memo: 'Reactから保存したメモ' } });
    await react.sync.flush();
    await observe(react.sync, status => status.kind === 'connected' && !react.storage.read('outbox', null));

    const saved = await read(roomId);
    assert.equal(saved.schemaVersion, 6);
    const legacyView = plain(legacy.migrateAppData(saved));
    assert.equal(legacyView.participants[id].memo, 'Reactから保存したメモ');
    assert.deepEqual(semanticRoom(legacyView.allocations), semanticRoom(legacyExpected.allocations));
    assert.deepEqual(legacyView.settlement, legacyExpected.settlement);
    assert.deepEqual(legacyView.meta.applicationSync, legacyExpected.meta.applicationSync);
    assert.equal(legacyView.meta.importedApplicants, undefined);
    assert.equal(legacyView.meta.participantSelectionConfirmed, legacyExpected.meta.participantSelectionConfirmed);

    const edited = { ...legacyView, roomName: '旧版から企画名を更新' };
    const patch = legacy.buildEntityPatch(legacyView, edited);
    const result = await legacyTransport.transaction(current => legacy.applyVersionedEntityPatch(
      current, legacyView, edited, patch, 1, 'op_legacy_v4_roundtrip', legacyTransport.clock.now(),
    ));
    assert.equal(result.committed, true);
    await observe(react.sync, () => react.store.getSnapshot().roomName === edited.roomName);
    await react.sync.flush();
    const reopened = react.store.getSnapshot();
    assert.deepEqual(reopened.participants, legacyView.participants);
    assert.deepEqual(semanticRoom(reopened.allocations), semanticRoom(legacyExpected.allocations));
    assert.deepEqual(reopened.settlement, legacyExpected.settlement);
    assert.deepEqual(reopened.meta.applicationSync, legacyExpected.meta.applicationSync);
    assert.equal((await read(roomId)).roomName, edited.roomName);
  } finally {
    await react?.dispose();
    await legacyTransport.dispose();
    await seed(roomId, null);
  }
});

test('schema 4 without resetGeneration can be opened, migrated, and edited over RTDB', { timeout: 30000 }, async () => {
  const roomId = 'SCHEMA4WITHOUTRESET';
  await seed(roomId, fixture);
  const raw = await read(roomId);
  assert.equal(raw.schemaVersion, 4);
  assert.equal(Object.hasOwn(raw, 'resetGeneration'), false);
  const expected = plain(createReference().migrateAppData(raw));
  let react;
  let reopened;
  try {
    react = await client(roomId, 'schema4-migration', { legacyLoadWrites: true });
    assert.equal(react.sync.getSnapshot().kind, 'connected', react.sync.getSnapshot().error);
    const upgraded = await read(roomId);
    assert.equal(upgraded.schemaVersion, 6);
    assert.equal(upgraded.resetGeneration, 0);
    const opened = react.store.getSnapshot();
    assert.deepEqual(semanticRoom(opened.participants), semanticRoom(expected.participants));
    assert.deepEqual(semanticRoom(opened.allocations), semanticRoom(expected.allocations));
    assert.deepEqual(opened.settlement, expected.settlement);
    assert.deepEqual(upgraded.meta.applicationSync, raw.meta.applicationSync);

    const participantId = Object.keys(opened.participants)[0];
    react.store.command('editParticipant', { id: participantId, changes: { memo: '移行後に保存したメモ' } });
    await react.sync.flush();
    reopened = await client(roomId, 'schema4-reopened');
    const saved = reopened.store.getSnapshot();
    assert.equal(saved.participants[participantId].memo, '移行後に保存したメモ');
    assert.deepEqual(semanticRoom(saved.allocations), semanticRoom(expected.allocations));
    assert.deepEqual(saved.settlement, expected.settlement);
    assert.deepEqual(saved.meta.applicationSync, raw.meta.applicationSync);
  } finally {
    await reopened?.dispose();
    await react?.dispose();
    await seed(roomId, null);
  }
});

test('schema 4 migration requires authentication and preserves room and tombstone protections', { timeout: 30000 }, async () => {
  const roomId = 'SCHEMA4RULESPROTECTION';
  const deletedId = 'deleted-participant';
  const tombstones = { [deletedId]: { deletedAt: 1000 } };
  await seed(roomId, { ...fixture, participantTombstones: tombstones });
  const transport = await createFirebaseTransport({ config, roomId, emulator });
  try {
    const canonical = plain(createReference().migrateAppData(fixture));
    const anonymous = await fetch(`${databaseOrigin}/rooms/${roomId}.json?ns=${projectId}-default-rtdb`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...canonical, participantTombstones: tombstones }),
    });
    assert.equal(anonymous.status, 401);
    await assert.rejects(transport.transaction(() => ({ ...canonical, resetGeneration: 1 })), /permission_denied/i);
    assert.equal((await read(roomId)).schemaVersion, 4);
    assert.deepEqual((await read(roomId)).participantTombstones, tombstones);

    const migrated = await transport.transaction(() => ({ ...canonical, participantTombstones: tombstones }));
    assert.equal(migrated.committed, true);
    await assert.rejects(transport.update({ schemaVersion: 4 }), /permission_denied/i);
    await assert.rejects(transport.update({ resetGeneration: null }), /permission_denied/i);
    await assert.rejects(transport.update({ resetGeneration: '1', participantTombstones: null }), /permission_denied/i);
    await assert.rejects(transport.update({ participantTombstones: null }), /permission_denied/i);
    await assert.rejects(transport.update({
      [`participants/${deletedId}`]: { id: deletedId, name: '架空 削除済み', updatedAt: 2000 },
    }), /permission_denied/i);
    assert.deepEqual((await read(roomId)).participantTombstones, tombstones);

    await transport.update({ resetGeneration: 1, participantTombstones: null });
    const reset = await read(roomId);
    assert.equal(reset.resetGeneration, 1);
    assert.equal(reset.participantTombstones, undefined);
  } finally {
    await transport.dispose();
    await seed(roomId, null);
  }
});

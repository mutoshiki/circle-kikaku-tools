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
import { fixture, createReference, plain } from '../reference.mjs';
import { createTemplateWorkspace } from '../../src/services/project-workspace.js';

const projectId = 'demo-circle-react';
const config = { apiKey: 'demo-api-key', projectId, databaseURL: `https://${projectId}-default-rtdb.firebaseio.com` };
const emulator = { host: '127.0.0.1', authPort: 9098, databasePort: 9008 };
async function seed(roomId, value) {
  const response = await fetch(`http://127.0.0.1:9008/rooms/${roomId}.json?ns=${projectId}-default-rtdb`, { method: 'PUT', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  assert.equal(response.status, 200, await response.text());
}
async function seedPath(path, value) {
  const response = await fetch(`http://127.0.0.1:9008/${path}.json?ns=${projectId}-default-rtdb`, { method: 'PUT', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  assert.equal(response.status, 200, await response.text());
}
async function read(roomId) {
  const response = await fetch(`http://127.0.0.1:9008/rooms/${roomId}.json?ns=${projectId}-default-rtdb`, { headers: { Authorization: 'Bearer owner' } });
  assert.equal(response.status, 200);
  return response.json();
}
async function readWorkspace(roomId) {
  const response = await fetch(`http://127.0.0.1:9008/projectWorkspacesV1/${roomId}.json?ns=${projectId}-default-rtdb`, { headers: { Authorization: 'Bearer owner' } });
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

test('real SDK + Auth/RTDB Emulator: protocol v2 job must match its one-time project reservation', { timeout: 30000 }, async () => {
  const roomId = 'FORM_LINK_JOB_01';
  const original = createReference().migrateAppData(fixture);
  delete original.meta.applicationSync;
  await seed(roomId, original);
  const requestedAt = Date.now();
  await seedPath('formMakerV1/status', { accepting: true, state: 'ready', dailyCount: 0, dailyLimit: 16, updatedAt: requestedAt, errorCode: '', acceptanceMode: 'open' });
  const authResponse = await fetch('http://127.0.0.1:9098/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
  });
  assert.equal(authResponse.status, 200, await authResponse.clone().text());
  const { localId, idToken } = await authResponse.json();
  const jobId = 'a'.repeat(32);
  const targetRoomCapabilityHash = 'b'.repeat(64);
  const handoffTokenHash = 'c'.repeat(64);
  const reservation = { schemaVersion: 1, jobId, tokenHash: targetRoomCapabilityHash, state: 'pending', requestedAt, expiresAt: requestedAt + 60 * 60 * 1000 };
  const root = `http://127.0.0.1:9008`;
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
  delete initial.meta.participantSelectionConfirmed;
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
    const linkIntent = intents.find(intent => intent.kind === 'application-link');
    assert.ok(linkIntent, 'the first form-link transition emits a durable marker intent');
    assert.equal(linkIntent.patch['meta/participantSelectionConfirmed'], false);
    assert.equal(outboxAtEnqueue?.patch?.['meta/participantSelectionConfirmed'], false, 'the shared outbox contains the marker before the transaction');
    assert.ok(outboxAtEnqueue?.precondition == null, 'the marker is committed through the normal first-link transaction');
    first.store.command('syncApplicantDetails');
    const local = first.store.getSnapshot();
    assert.equal(local.participants.manual.grade, 2);
    assert.equal(Object.keys(local.meta.applicantParticipantIds || {}).length, 0);
    assert.equal(Object.keys(local.allocations.car.groups).length, 0);
    await first.sync.flush();
    assert.equal(first.sync.getSnapshot().kind, 'connected', first.sync.getSnapshot().error);
    assert.equal(first.sync.getDiagnostics().at(-1)?.kind, 'saved');
    const afterLink = await read(roomId);
    assert.equal(afterLink.meta.participantSelectionConfirmed, false, 'RTDB records the new form room as unconfirmed');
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

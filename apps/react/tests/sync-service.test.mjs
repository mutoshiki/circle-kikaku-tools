import { lotteryConditionsKey, lotteryCandidates } from '../src/services/participant-lottery.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomStore } from '../src/store/room-store.js';
import { createRoomSync } from '../src/sync/room-sync.js';
import { createFirebaseTransport } from '../src/sync/firebase-transport.js';
import { beginSettlementEdit, beginStandaloneDriverNameEdit, applyStandaloneDriverName, assertStandaloneDriverNameTargetCurrent, writeSettlementDraft, commitSettlementEdit } from '../src/components/settlement/edit.js';
import { createFixtureServer, memoryStorage } from './helpers/fixture-transport.mjs';
import { fixture, plain } from './reference.mjs';
import { createNormalLotteryRoom } from './helpers/normal-lottery-room.mjs';

const clock = { now: () => 1000, isServerAligned: () => true };
function setup(server, clientId, options = {}) {
  const { deferInitial = false, initial = fixture, ...syncOptions } = options;
  const store = createRoomStore({ initial, clientId, clock });
  const storage = options.storage || memoryStorage();
  const transport = server.connect({ deferInitial });
  const sync = createRoomSync({ store, storage, transport, clientId, clock, legacyLoadWrites: false, ...syncOptions });
  return { store, storage, transport, sync };
}
const canonical = () => {
 const room = structuredClone(createRoomStore({ initial: fixture, clock }).getSnapshot());
 // This fixture represents an already allocated historical roster. Keep its
 // confirmation and the known response identity explicit for guarded edits.
 room.meta.participantSelectionConfirmed = true;
 const participantId = Object.entries(room.participants).find(([, participant]) => participant.name === '仮参加者A')?.[0];
 room.meta.applicantParticipantIds = { 'fixture-response-a': participantId };
 return createRoomStore({ initial: room, clock }).getSnapshot();
};
async function drain(...clients) {
  await Promise.resolve();
  await Promise.all(clients.map(client => client.sync.flush()));
  await Promise.resolve();
  await Promise.all(clients.map(client => client.sync.flush()));
}

test('start/dispose/restart owns one listener and has no duplicated command writes', async () => {
  const server = createFixtureServer(canonical());
  const a = setup(server, 'device-a');
  a.sync.start(); a.sync.start();
  assert.equal(a.transport.stats().subscriptions, 1);
  await drain(a);
  a.store.command('rename', { name: '変更1' });
  await drain(a);
  assert.equal(server.writes(), 1);
  a.sync.dispose(); a.sync.dispose();
  assert.equal(a.transport.stats().subscriptions, 0);
  a.store.command('rename', { name: '停止中' });
  assert.equal(server.writes(), 1);
  a.sync.start();
  await drain(a);
  a.store.command('rename', { name: '変更2' });
  await drain(a);
  assert.equal(server.writes(), 2);
  assert.equal(server.get().roomName, '変更2');
  a.sync.dispose();
});

test('saved-roster confirmation exposes no accepted acknowledgment before a guarded transaction succeeds', async () => {
  async function scenario({ conflict }) {
    const source = createRoomStore({ initial: {}, clock });
    source.command('addParticipants', { people: [{ name: '保存確認 花子', grade: 2 }] });
    const initial = structuredClone(source.getSnapshot());
    initial.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'saved-roster-ack', responseCount: 0, applicants: {} };
    initial.meta.participantSelectionConfirmed = false;
    const server = createFixtureServer(initial);
    let holdNext = false;
    let release;
    let entered;
    const gate = new Promise(resolve => { release = resolve; });
    const transactionEntered = new Promise(resolve => { entered = resolve; });
    const heldServer = { connect(options) {
      const transport = server.connect(options);
      return { ...transport, async transaction(updater) {
        if (holdNext) { holdNext = false; entered(); await gate; }
        return transport.transaction(updater);
      } };
    } };
    const client = setup(heldServer, `saved-roster-${conflict ? 'conflict' : 'success'}`, { initial });
    try {
      client.sync.start();
      await drain(client);
      holdNext = true;
      const intent = client.store.command('confirmSavedRoster');
      const accepted = client.sync.waitForIntent(intent.sequence);
      await transactionEntered;
      assert.equal(client.sync.getSnapshot().pendingParticipantConfirmation, true, 'the outbox marks confirmation pending');
      assert.equal(server.get().meta.participantSelectionConfirmed, false, 'the server remains unconfirmed while its guarded transaction is held');
      let settled = false;
      accepted.then(() => { settled = true; });
      await new Promise(resolve => setTimeout(resolve, 0));
      assert.equal(settled, false, 'the UI acknowledgment remains pending until transaction completion');
      if (conflict) {
        const changedRemote = structuredClone(server.get());
        changedRemote.meta.participantVehicleSelection = { concurrent: { enabled: false, capacity: 0 } };
        server.replace(changedRemote);
      }
      release();
      assert.equal(await accepted, !conflict);
      assert.equal(server.get().meta.participantSelectionConfirmed, !conflict);
      if (conflict) {
        assert.equal(client.store.getSnapshot().meta.participantSelectionConfirmed, false, 'a guarded conflict rolls the optimistic marker back');
        assert.equal(client.sync.getSnapshot().kind, 'error');
      } else assert.equal(client.sync.getSnapshot().pendingParticipantConfirmation, false);
    } finally {
      release();
      client.sync.dispose();
    }
  }
  await scenario({ conflict: false });
  await scenario({ conflict: true });
});

test('lottery confirmation waits for its guarded transaction and rejects conflicts', async () => {
  async function scenario({ conflict }) {
    const initial = structuredClone(createNormalLotteryRoom({ cars: 4 }));
    initial.meta.participantSelectionConfirmed = false;
    const store = createRoomStore({ initial, clock });
    const candidates = lotteryCandidates(store.getSnapshot(), store.domain.applicants);
    const command = {
      conditionsKey: lotteryConditionsKey(store.getSnapshot()),
      selectedKeys: candidates.map(candidate => candidate.key),
      vehicles: Object.fromEntries(candidates.filter(candidate => candidate.vehicle).map(candidate => [candidate.key, { enabled: candidate.enabled, capacity: candidate.capacity }])),
    };
    const server = createFixtureServer(initial);
    let holdNext = false;
    let release;
    let entered;
    const gate = new Promise(resolve => { release = resolve; });
    const transactionEntered = new Promise(resolve => { entered = resolve; });
    const heldServer = { connect(options) {
      const transport = server.connect(options);
      return { ...transport, async transaction(updater) {
        if (holdNext) { holdNext = false; entered(); await gate; }
        return transport.transaction(updater);
      } };
    } };
    const client = setup(heldServer, `lottery-ack-${conflict ? 'conflict' : 'success'}`, { initial });
    try {
      client.sync.start();
      await drain(client);
      holdNext = true;
      const intent = client.store.command('confirmLottery', command);
      const accepted = client.sync.waitForIntent(intent.sequence);
      await transactionEntered;
      const beforeAck = await Promise.race([accepted, new Promise(resolve => setTimeout(() => resolve('still-pending'), 20))]);
      assert.equal(beforeAck, 'still-pending', 'lottery UI acknowledgment cannot settle before the guarded transaction');
      assert.equal(server.get().meta.participantSelectionConfirmed, false);
      if (conflict) {
        const changedRemote = structuredClone(server.get());
        changedRemote.meta.participantVehicleSelection = { conflicting: { enabled: false, capacity: 0 } };
        server.replace(changedRemote);
      }
      release();
      assert.equal(await accepted, !conflict);
      assert.equal(server.get().meta.participantSelectionConfirmed, !conflict);
      if (conflict) assert.equal(client.store.getSnapshot().meta.participantSelectionConfirmed, false);
    } finally {
      release();
      client.sync.dispose();
    }
  }
  await scenario({ conflict: false });
  await scenario({ conflict: true });
});

test('a reset that discards queued saved-roster confirmation settles that intent as rejected', async () => {
  const initial = structuredClone(createRoomStore({ initial: {}, clock }).getSnapshot());
  initial.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'saved-roster-reset-queue', responseCount: 0, applicants: {} };
  initial.meta.participantSelectionConfirmed = false;
  const server = createFixtureServer(initial);
  let holdNext = false;
  let release;
  let entered;
  const gate = new Promise(resolve => { release = resolve; });
  const transactionEntered = new Promise(resolve => { entered = resolve; });
  const heldServer = { connect(options) {
    const transport = server.connect(options);
    return { ...transport, async transaction(updater) {
      if (holdNext) { holdNext = false; entered(); await gate; }
      return transport.transaction(updater);
    } };
  } };
  const client = setup(heldServer, 'saved-roster-reset-queue', { initial });
  try {
    client.sync.start();
    await drain(client);
    holdNext = true;
    client.store.command('rename', { name: '先行中の更新' });
    await transactionEntered;
    const intent = client.store.command('confirmSavedRoster');
    const accepted = client.sync.waitForIntent(intent.sequence);
    assert.ok(client.storage.read('outbox').queue?.some(entry => entry.kind === 'confirmSavedRoster'));

    const reset = structuredClone(server.get());
    reset.resetGeneration += 1;
    server.replace(reset);
    const outcome = await Promise.race([accepted, new Promise(resolve => setTimeout(() => resolve('still-pending'), 30))]);
    assert.equal(outcome, false, 'discarding the queued confirmation resolves its completion as rejected');
    assert.equal(client.storage.read('outbox'), null);
    assert.equal(client.sync.getSnapshot().pendingParticipantConfirmation, false);
    assert.equal(client.store.getSnapshot().meta.participantSelectionConfirmed, false, 'discarding the queue restores the remote unconfirmed marker');
  } finally {
    release();
    client.sync.dispose();
  }
});

test('an expired saved-roster confirmation settles false and restores the shared room', async () => {
  let expired = false;
  const expiringClock = { now: () => expired ? 1000 + 24 * 60 * 60 * 1000 + 1 : 1000, isServerAligned: () => true };
  const backingStorage = memoryStorage();
  const storage = {
    read: backingStorage.read,
    write(key, value) { backingStorage.write(key, value); if (key === 'outbox') expired = true; },
    remove: backingStorage.remove,
  };
  const source = createRoomStore({ initial: {}, clock: expiringClock });
  source.command('addParticipants', { people: [{ name: '期限確認 花子', grade: 2 }] });
  const initial = structuredClone(source.getSnapshot());
  initial.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'saved-roster-expired', responseCount: 0, applicants: {} };
  initial.meta.participantSelectionConfirmed = false;
  const server = createFixtureServer(initial);
  const store = createRoomStore({ initial, clientId: 'saved-roster-expired', clock: expiringClock });
  const transport = server.connect();
  const sync = createRoomSync({ store, storage, transport, clientId: 'saved-roster-expired', clock: expiringClock, legacyLoadWrites: false });
  try {
    sync.start();
    await Promise.resolve();
    await sync.flush();
    const intent = store.command('confirmSavedRoster');
    const outcome = await Promise.race([sync.waitForIntent(intent.sequence), new Promise(resolve => setTimeout(() => resolve('still-pending'), 30))]);
    assert.equal(outcome, false, 'expiry terminates the UI acknowledgment');
    assert.equal(storage.read('outbox'), null);
    assert.equal(sync.getSnapshot().pendingParticipantConfirmation, false);
    assert.equal(store.getSnapshot().meta.participantSelectionConfirmed, false);
    assert.equal(server.get().meta.participantSelectionConfirmed, false);
  } finally { sync.dispose(); }
});

test('retry exhaustion rejects the current UI acknowledgment but keeps the outbox for later recovery', async () => {
  const source = createRoomStore({ initial: {}, clock });
  source.command('addParticipants', { people: [{ name: '再送確認 花子', grade: 2 }] });
  const initial = structuredClone(source.getSnapshot());
  initial.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'saved-roster-retry', responseCount: 0, applicants: {} };
  initial.meta.participantSelectionConfirmed = false;
  const server = createFixtureServer(initial);
  let attempts = 0;
  const fastRetryTimers = {
    setTimeout(callback) { queueMicrotask(callback); return callback; },
    clearTimeout() {},
  };
  const countedServer = { connect(options) {
    const transport = server.connect(options);
    return { ...transport, async transaction(updater) { attempts++; return transport.transaction(updater); } };
  } };
  const client = setup(countedServer, 'saved-roster-retry', { initial, timers: fastRetryTimers });
  try {
    client.sync.start();
    await drain(client);
    client.transport.setOnline(false);
    const intent = client.store.command('confirmSavedRoster');
    const accepted = client.sync.waitForIntent(intent.sequence);
    const outcome = await Promise.race([accepted, new Promise(resolve => setTimeout(() => resolve('still-pending'), 30))]);
    assert.equal(outcome, false, 'exhausting the current attempt resolves the UI acknowledgment as rejected');
    assert.equal(attempts, 3);
    assert.ok(client.storage.read('outbox'), 'transient failure retains the durable outbox');
    assert.equal(client.sync.getSnapshot().kind, 'error');
    assert.equal(client.sync.getSnapshot().pendingParticipantConfirmation, true, 'outputs remain gated while a retryable confirmation is pending');
    assert.equal(server.get().meta.participantSelectionConfirmed, false);

    client.transport.setOnline(true);
    for (let attempt = 0; attempt < 20 && client.storage.read('outbox'); attempt++) await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(client.storage.read('outbox'), null, 'the existing outbox retries after connectivity returns');
    assert.equal(server.get().meta.participantSelectionConfirmed, true, 'a later accepted transaction saves the confirmation');
    assert.equal(client.sync.getSnapshot().pendingParticipantConfirmation, false);
    assert.equal(await accepted, false, 'the original UI attempt stays rejected after background recovery');
  } finally { client.sync.dispose(); }
});

test('permanent denial of saved-roster or lottery confirmation restores the latest shared room', async () => {
  async function scenario(kind) {
    const initial = kind === 'confirmLottery'
      ? structuredClone(createNormalLotteryRoom({ cars: 4 }))
      : structuredClone(createRoomStore({ initial: {}, clock }).getSnapshot());
    if (kind === 'confirmSavedRoster') {
      initial.participants = { manual: { id: 'manual', name: '手動 確認', grade: 2, canDrive: false, capacity: 0 } };
      initial.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'saved-roster-denied', responseCount: 0, applicants: {} };
    }
    initial.meta.participantSelectionConfirmed = false;
    const server = createFixtureServer(initial);
    const client = setup(server, `confirmation-denied-${kind}`, { initial });
    try {
      client.sync.start();
      await drain(client);
      client.transport.failOnce(new Error('PERMISSION_DENIED'));
      let intent;
      if (kind === 'confirmSavedRoster') intent = client.store.command(kind);
      else {
        const candidates = lotteryCandidates(client.store.getSnapshot(), client.store.domain.applicants);
        intent = client.store.command(kind, {
          conditionsKey: lotteryConditionsKey(client.store.getSnapshot()),
          selectedKeys: candidates.map(candidate => candidate.key),
          vehicles: Object.fromEntries(candidates.filter(candidate => candidate.vehicle).map(candidate => [candidate.key, { enabled: candidate.enabled, capacity: candidate.capacity }])),
        });
      }
      assert.equal(await client.sync.waitForIntent(intent.sequence), false);
      assert.equal(client.storage.read('outbox'), null);
      assert.equal(client.sync.getSnapshot().kind, 'error');
      assert.equal(client.sync.getSnapshot().pendingParticipantConfirmation, false);
      assert.equal(client.store.getSnapshot().meta.participantSelectionConfirmed, false, 'permanent denial rolls the optimistic confirmation back to the latest shared state');
      assert.equal(client.store.getSnapshot().meta.participantSelectionMode, undefined);
      assert.equal(server.get().meta.participantSelectionConfirmed, false);
    } finally { client.sync.dispose(); }
  }
  await scenario('confirmSavedRoster');
  await scenario('confirmLottery');
});

test('room hydration is false until a room callback and stays true after a later listener error', async () => {
  const server = createFixtureServer(null);
  const a = setup(server, 'hydrate-empty');
  assert.equal(a.sync.getSnapshot().hasLoadedRoom, false);
  a.sync.start();
  assert.equal(a.sync.getSnapshot().hasLoadedRoom, false);
  await drain(a);
  assert.equal(a.sync.getSnapshot().hasLoadedRoom, true, 'an empty room callback completes initial hydration');
  a.transport.failSubscription(new Error('network unavailable'));
  await Promise.resolve();
  assert.equal(a.sync.getSnapshot().hasLoadedRoom, true, 'a later error does not undo hydration');
  assert.equal(a.sync.getSnapshot().kind, 'error');
  a.sync.dispose();
});

test('initial listener errors leave room hydration incomplete until a valid callback arrives', async () => {
  const server = createFixtureServer(canonical());
  const a = setup(server, 'hydrate-error', { deferInitial: true });
  a.sync.start();
  a.transport.failSubscription(new Error('network unavailable'));
  await Promise.resolve();
  assert.equal(a.sync.getSnapshot().kind, 'error');
  assert.equal(a.sync.getSnapshot().hasLoadedRoom, false);
  a.transport.deliverInitial();
  await Promise.resolve();
  assert.equal(a.sync.getSnapshot().hasLoadedRoom, true);
  a.sync.dispose();
});

test('five devices converge on independent participant edits with one durable outbox each', async () => {
  const server = createFixtureServer(canonical());
  const clients = Array.from({ length: 5 }, (_, index) => setup(server, `device-${index}`));
  clients.forEach(client => client.sync.start());
  await drain(...clients);
  const ids = Object.keys(server.get().participants);
  clients.forEach((client, index) => client.store.command('editParticipant', { id: ids[index], changes: { memo: `端末${index}` } }));
  await drain(...clients);
  clients.forEach((client, index) => {
    assert.equal(server.get().participants[ids[index]].memo, `端末${index}`);
    assert.equal(client.storage.read('outbox'), null);
    assert.deepEqual(plain(client.store.getSnapshot()), plain(client.store.domain.migrate(server.get())));
    client.sync.dispose();
  });
});

test('simultaneous random assignments from two devices merge two unique runs', async () => {
  const server = createFixtureServer(canonical());
  const a = setup(server, 'random-a');
  const b = setup(server, 'random-b');
  a.sync.start(); b.sync.start(); await drain(a, b);
  a.store.command('randomize', { type: 'car' });
  b.store.command('randomize', { type: 'car' });
  await drain(a, b);
  assert.equal(Object.keys(server.get().allocations.car.randomization.runs).length, 2);
  assert.deepEqual(plain(a.store.getSnapshot()), plain(a.store.domain.migrate(server.get())));
  assert.deepEqual(plain(b.store.getSnapshot()), plain(b.store.domain.migrate(server.get())));
  a.sync.dispose(); b.sync.dispose();
});

test('replaying an acknowledged random assignment outbox does not increase the count', async () => {
  const server = createFixtureServer(canonical());
  const a = setup(server, 'replay-random');
  a.sync.start(); await drain(a);
  a.store.command('randomize', { type: 'car' });
  const acknowledged = a.storage.read('outbox');
  await drain(a);
  assert.equal(Object.keys(server.get().allocations.car.randomization.runs).length, 1);
  a.storage.write('outbox', acknowledged);
  await drain(a);
  assert.equal(Object.keys(server.get().allocations.car.randomization.runs).length, 1);
  a.sync.dispose();
});

test('three offline random assignments survive outbox coalescing and sync once online', async () => {
  const server = createFixtureServer(canonical());
  const pendingTimers = new Map();
  const timers = { setTimeout(fn) { pendingTimers.set(pendingTimers.size + 1, fn); return pendingTimers.size; }, clearTimeout(id) { pendingTimers.delete(id); } };
  const a = setup(server, 'offline-random', { timers });
  a.sync.start(); await drain(a);
  a.transport.setOnline(false);
  for (let i = 0; i < 3; i++) a.store.command('randomize', { type: 'car' });
  for (let i = 0; i < 10 && !pendingTimers.size; i++) await Promise.resolve();
  assert.equal(a.storage.read('outbox')?.randomizationIntents?.[0]?.runIds.length, 3);
  a.transport.setOnline(true);
  const retries = [...pendingTimers.values()]; pendingTimers.clear(); retries.forEach(retry => retry());
  await drain(a);
  assert.equal(Object.keys(server.get().allocations.car.randomization.runs).length, 3);
  assert.equal(a.storage.read('outbox'), null);
  a.sync.dispose();
});

test('a condition edit followed by randomization offline commits the final condition and its run together', async () => {
  const server = createFixtureServer(canonical());
  const pendingTimers = new Map();
  const timers = { setTimeout(fn) { pendingTimers.set(pendingTimers.size + 1, fn); return pendingTimers.size; }, clearTimeout(id) { pendingTimers.delete(id); } };
  const a = setup(server, 'offline-condition-run', { timers });
  a.sync.start(); await drain(a);
  const groupId = Object.keys(a.store.getSnapshot().allocations.car.groups)[0];
  const nextCapacity = a.store.getSnapshot().allocations.car.groups[groupId].capacity + 1;
  a.transport.setOnline(false);
  a.store.command('capacity', { type: 'car', groupId, capacity: nextCapacity });
  a.store.command('randomize', { type: 'car' });
  const entry = a.storage.read('outbox');
  assert.ok(Object.keys(entry.patch).some(path => path.startsWith(`allocations/car/groups/${groupId}`)), 'coalesced outbox retains the condition edit');
  assert.equal(entry.randomizationIntents[0].conditionsKey, a.store.domain.randomization.getRandomizationConditionsKey(entry.snapshot, 'car'));
  a.transport.setOnline(true);
  const retries = [...pendingTimers.values()]; pendingTimers.clear(); retries.forEach(retry => retry());
  await drain(a);
  assert.equal(server.get().allocations.car.groups[groupId].capacity, nextCapacity);
  assert.equal(Object.keys(server.get().allocations.car.randomization.runs).length, 1);
  assert.equal(server.get().allocations.car.randomization.conditionsKey, a.store.domain.randomization.getRandomizationConditionsKey(server.get(), 'car'));
  a.sync.dispose();
});

test('an offline random assignment is rejected after another device changes capacity', async () => {
  const server = createFixtureServer(canonical());
  const a = setup(server, 'stale-random-a');
  const b = setup(server, 'stale-random-b');
  a.sync.start(); b.sync.start(); await drain(a, b);
  a.transport.setOnline(false);
  a.store.command('randomize', { type: 'car' });
  const staleIntent = a.storage.read('outbox').randomizationIntents[0];
  const staleEpoch = staleIntent.epochId;
  const groupId = Object.keys(b.store.getSnapshot().allocations.car.groups)[0];
  const originalCapacity = b.store.getSnapshot().allocations.car.groups[groupId].capacity;
  b.store.command('capacity', { type: 'car', groupId, capacity: 8 });
  await drain(b);
  b.store.command('capacity', { type: 'car', groupId, capacity: originalCapacity });
  await drain(b);
  a.transport.setOnline(true);
  await drain(a);
  assert.equal(a.storage.read('outbox'), null);
  assert.equal(a.sync.getSnapshot().kind, 'error');
  assert.notEqual(server.get().allocations.car.randomization?.epochId, staleEpoch);
  assert.equal(b.store.domain.randomization.getRandomizationConditionsKey(server.get(), 'car'), staleIntent.conditionsKey, 'conditions can return to the prior values while the prior epoch remains expired');
  assert.equal(Object.keys(server.get().allocations.car.randomization?.runs || {}).length, 0);
  assert.deepEqual(plain(a.store.getSnapshot()), plain(a.store.domain.migrate(server.get())));
  a.sync.dispose(); b.sync.dispose();
});

test('an older acknowledgement cannot clear a newer outbox or lose its normal in-flight edit', async () => {
  const server = createFixtureServer(canonical());
  const a = setup(server, 'device-a');
  a.sync.start();
  await drain(a);
  const ids = Object.keys(a.store.getSnapshot().participants);
  a.store.command('editParticipant', { id: ids[0], changes: { memo: 'first' } });
  const first = a.storage.read('outbox');
  a.store.command('editParticipant', { id: ids[1], changes: { memo: 'second' } });
  const second = a.storage.read('outbox');
  assert.notEqual(first.id, second.id);
  await drain(a);
  assert.equal(server.get().participants[ids[0]].memo, 'first');
  assert.equal(server.get().participants[ids[1]].memo, 'second');
  assert.equal(a.storage.read('outbox'), null);
  a.sync.dispose();
});

test('durable replay is idempotent, expired entries and reset generations are rejected', async () => {
  const server = createFixtureServer(canonical());
  const a = setup(server, 'device-a');
  const base = a.store.getSnapshot();
  const local = structuredClone(base); local.roomName = '再送';
  const entry = a.sync.enqueue({ base, local });
  a.sync.start(); await drain(a);
  const revision = server.get().revision;
  a.storage.write('outbox', entry);
  await drain(a);
  assert.equal(server.get().revision, revision);
  const reset = server.get(); reset.resetGeneration = 1;
  server.replace(reset);
  a.storage.write('outbox', entry);
  await drain(a);
  assert.equal(a.storage.read('outbox'), null);
  assert.equal(server.get().resetGeneration, 1);
  a.sync.dispose();
  const expired = setup(server, 'expired', { clock: { now: () => 86401001 } });
  expired.storage.write('outbox', entry);
  expired.sync.start(); await drain(expired);
  assert.equal(expired.storage.read('outbox'), null);
  expired.sync.dispose();
});

test('legacy initial load restores local data remotely and strips presentation fields', async () => {
  const server = createFixtureServer(null);
  const a = setup(server, 'device-a', { legacyLoadWrites: true });
  a.storage.write('room', canonical());
  a.sync.start(); await drain(a);
  assert.equal(Object.keys(server.get().participants).length, 6);
  assert.equal(server.get().schemaVersion, 6);
  assert.equal(server.get().activeAllocationType, undefined);
  assert.equal(server.get().trayMinimized, undefined);
  assert.deepEqual(server.get().meta.applicationSync, fixture.meta.applicationSync);
  a.sync.dispose();
});

test('legacy maxretry fallback remains a precise update and permanent Rules rejection stops replay', async () => {
  const server = createFixtureServer(canonical());
  const a = setup(server, 'device-a');
  a.sync.start(); await drain(a);
  a.transport.failOnce(new Error('maxretry'));
  a.store.command('rename', { name: 'fallback' });
  await drain(a);
  assert.equal(a.transport.stats().updates, 1);
  assert.equal(server.get().roomName, 'fallback');
  assert.equal(server.get().revision, 0, 'legacy update fallback does not increase revision');
  a.transport.failOnce(new Error('PERMISSION_DENIED'));
  a.store.command('rename', { name: '拒否される編集' });
  await drain(a);
  assert.equal(a.storage.read('outbox'), null);
  assert.equal(a.sync.getSnapshot().kind, 'error');
  assert.equal(server.get().roomName, 'fallback');
  a.sync.dispose();
});

test('disposing during a retry clears the timer and never starts a second transaction', async () => {
  const server = createFixtureServer(canonical());
  const pendingTimers = new Map();
  const timers = { setTimeout(fn) { pendingTimers.set(1, fn); return 1; }, clearTimeout(id) { pendingTimers.delete(id); } };
  const a = setup(server, 'device-a', { timers });
  a.sync.start(); await drain(a);
  a.transport.failOnce(new Error('network unavailable'));
  a.store.command('rename', { name: '保存待ち' });
  for (let i = 0; i < 10 && !pendingTimers.size; i++) await Promise.resolve();
  assert.equal(pendingTimers.size, 1);
  const flight = a.sync.flush();
  a.sync.dispose();
  await flight;
  assert.equal(pendingTimers.size, 0);
  assert.equal(server.writes(), 0);
  assert.ok(a.storage.read('outbox'));
});

test('offline edits stay in the durable outbox and sync after the client comes online', async () => {
  const server = createFixtureServer(canonical());
  const pendingTimers = new Map();
  const timers = { setTimeout(fn) { pendingTimers.set(1, fn); return 1; }, clearTimeout(id) { pendingTimers.delete(id); } };
  const a = setup(server, 'device-a', { timers });
  a.sync.start();
  await drain(a);
  a.transport.setOnline(false);
  a.store.command('rename', { name: 'オフライン編集' });
  for (let i = 0; i < 10 && !pendingTimers.size; i++) await Promise.resolve();
  assert.equal(server.get().roomName, fixture.roomName);
  assert.equal(a.storage.read('outbox')?.snapshot.roomName, 'オフライン編集');
  assert.equal(pendingTimers.size, 1);

  const flight = a.sync.flush();
  a.transport.setOnline(true);
  const [retry] = pendingTimers.values();
  pendingTimers.clear();
  retry();
  await flight;
  assert.equal(server.get().roomName, 'オフライン編集');
  assert.equal(a.storage.read('outbox'), null);
  assert.equal(a.sync.getSnapshot().kind, 'connected');
  a.sync.dispose();
});

test('standalone driver rename aborts atomically when the remote vehicle record changes after the local check', async () => {
  const seed = createRoomStore({ initial: canonical(), clientId: 'seed', clock });
  const settings = beginSettlementEdit(seed, { standalone: true });
  settings.state.standalone = { enabled: true, driverCount: '1', memberCount: '0', driverNames: ['運転手A'] };
  writeSettlementDraft(seed, settings);
  seed.commitEdit(settings.session);

  const server = createFixtureServer(seed.getSnapshot());
  const a = setup(server, 'driver-name-guard', { initial: seed.getSnapshot() });
  a.sync.start();
  await drain(a);
  const edit = beginStandaloneDriverNameEdit(a.store, 0);
  assertStandaloneDriverNameTargetCurrent(a.store, edit);
  assert.equal(applyStandaloneDriverName(edit, edit.state, '新しい名前').ok, true);

  const remote = server.get();
  remote.settlement.carsByName['運転手A'] = { rentalType: 'private', dist: '10', eco: '10', price: '100', extras: [{ id: 'remote-expense', name: '駐車場', amount: '500', type: 'split' }] };
  const transact = a.transport.transaction.bind(a.transport);
  let injected = false;
  a.transport.transaction = async updater => {
    if (!injected) { injected = true; server.replace(remote); }
    return transact(updater);
  };

  await assert.rejects(commitSettlementEdit(a, edit), /別の端末で精算情報が変更/);
  const current = a.store.domain.settlementInput(a.store.getSnapshot()).state;
  assert.equal(current.cars['運転手A'].extras[0].id, 'remote-expense');
  assert.equal(Object.hasOwn(current.cars, '新しい名前'), false);
  assert.equal(a.storage.read('outbox'), null);
  assert.equal(a.sync.getSnapshot().kind, 'error');
  a.sync.dispose();
});

test('SDK boundary rejects an unspecified production connection before initialization', async () => {
  await assert.rejects(createFirebaseTransport({ config: { projectId: 'production' }, roomId: 'ROOM001' }), /staging/);
  await assert.rejects(createFirebaseTransport({ config: { projectId: 'demo-test' }, roomId: 'ROOM001', emulator: { host: 'example.com' } }), /loopback/);
  await assert.rejects(createFirebaseTransport({ config: { projectId: 'demo-test' }, roomId: 'bad', emulator: { host: '127.0.0.1' } }), /企画リンクを確認してください/);
});

function lotteryArgs(store) {
 const room = store.getSnapshot();
 const candidates = lotteryCandidates(room, store.domain.applicants);
 return { conditionsKey: lotteryConditionsKey(room), selectedKeys: candidates.map(c => c.key), vehicles: Object.fromEntries(candidates.filter(c => c.vehicle).map(c => [c.key, { enabled: false, capacity: c.capacity }])) };
}
for (const shared of [false, true]) test(`lottery guard distinguishes ${shared ? 'shared ordinary' : 'unshared local-only'} form metadata`, async () => {
 const initial = createNormalLotteryRoom({ cars: 4 });
 const remote = structuredClone(initial);
 if (!shared) delete remote.meta.applicationSync;
 const server = createFixtureServer(remote);
 const a = setup(server, `form-metadata-${shared}`, { initial: remote });
 a.sync.start(); await drain(a);
 a.store.receiveApplicationMetadata(initial.meta.applicationSync);
 a.store.command('confirmLottery', lotteryArgs(a.store));
 await drain(a);
 assert.equal(Boolean(a.sync.getSnapshot().rejectedUpdate), !shared);
 assert.equal(server.get().meta?.participantSelectionConfirmed === true, shared);
 assert.equal(Boolean(server.get().meta?.applicationSync), shared, 'lottery confirmation must not manufacture form metadata');
 a.sync.dispose();
});
test('guarded lottery queues after an unsent edit and later edits retain its guard', async () => {
 const server = createFixtureServer(canonical()); const a = setup(server, 'lottery-queue');
 a.sync.start(); await drain(a); a.transport.setOnline(false);
 a.store.command('editParticipant', { id: Object.keys(a.store.getSnapshot().participants)[0], changes: { memo: '未送信の変更' } });
 a.store.command('confirmLottery', lotteryArgs(a.store));
 a.store.command('rename', { name: '抽選後の名前' });
 assert.equal(a.storage.read('outbox').queue.length, 2);
 a.transport.setOnline(true); await drain(a); await drain(a);
 assert.equal(server.get().meta.participantSelectionConfirmed, true);
 assert.equal(server.get().roomName, '抽選後の名前');
 assert.equal(Object.values(server.get().participants).some(p => p.memo === '未送信の変更'), true);
 assert.equal(a.storage.read('outbox'), null);
 a.sync.dispose();
});
test('a form update rejects an offline lottery while a later unrelated name edit survives', async () => {
 const server = createFixtureServer(canonical()); const a = setup(server, 'lottery-stale');
 a.sync.start(); await drain(a); a.transport.setOnline(false);
 a.store.command('confirmLottery', lotteryArgs(a.store));
 const newId = a.store.getSnapshot().meta.applicantParticipantIds['fixture-response-g'];
 a.store.command('editParticipant', { id: newId, changes: { memo: '確定が失敗した人への変更' } });
 a.store.command('rename', { name: '名前だけ保持' });
 const remote = server.get(); remote.meta.applicationSync.applicants['fixture-response-g'].name = '更新された回答'; server.replace(remote);
 a.transport.setOnline(true); await drain(a); await drain(a);
 assert.equal(server.get().roomName, '名前だけ保持');
 assert.ok(a.sync.getSnapshot().rejectedUpdate, 'later successful edits must not hide the lottery rejection');
 a.sync.clearRejection();
 assert.equal(a.sync.getSnapshot().rejectedUpdate, null);
 assert.equal(server.get().meta.participantVehicleSelection, undefined);
 assert.equal(Object.values(server.get().participants).some(p => p.name === '仮参加者G'), false);
 assert.equal(a.storage.read('outbox'), null);
 a.sync.dispose();
});

test('a dependent guarded-tail edit cannot coalesce away identity checks or use update fallback', async () => {
 const seed = createRoomStore({initial: canonical(), clock});
 seed.command('confirmLottery', lotteryArgs(seed));
 const id = seed.getSnapshot().meta.applicantParticipantIds['fixture-response-g'];
 const server = createFixtureServer(canonical());const a=setup(server,'guarded-tail',{initial:seed.getSnapshot()});
 const base=seed.getSnapshot();seed.command('editParticipant',{id,changes:{memo:'dependent'}});
 const tail=a.sync.enqueue({base,local:seed.getSnapshot(),patch:seed.domain.sync.buildEntityPatch(base,seed.getSnapshot())},{allowPatchFallback:true});
 a.storage.write('outbox',{...tail,queuedAfterGuard:true});
 const renamed=structuredClone(seed.getSnapshot());renamed.roomName='independent';
 a.sync.enqueue({base:seed.getSnapshot(),local:renamed,patch:{roomName:'independent'}});
 assert.equal(a.storage.read('outbox').queuedAfterGuard,true);
 assert.equal(a.storage.read('outbox').queue.length,1);
 a.transport.failOnce(new Error('maxretry'));
 a.sync.start();await drain(a);await drain(a);
 assert.equal(server.get().participants[id],undefined);
 assert.equal(server.get().roomName,'independent');
 assert.equal(a.transport.stats().updates,0);
 a.sync.dispose();
});

test('expiration of a guarded head immediately flushes a recent queued edit', async () => {
 const server=createFixtureServer(canonical());const a=setup(server,'expired-guard');
 const base=a.store.getSnapshot();const old=structuredClone(base);old.roomName='expired';
 const head=a.sync.enqueue({base,local:old,patch:{roomName:'expired'},precondition:[{path:'roomName',value:base.roomName}]});
 const fresh=structuredClone(old);fresh.roomName='fresh';
 a.sync.enqueue({base:old,local:fresh,patch:{roomName:'fresh'}});
 const pending=a.storage.read('outbox');pending.createdAt=-86400000;a.storage.write('outbox',pending);
 a.sync.start();await drain(a);
 assert.equal(server.get().roomName,'fresh');assert.equal(a.storage.read('outbox'),null);
 a.sync.dispose();
});
test('per-driver vehicle policies preserve concurrent capacity edits on different cars', async () => {
 const seed=createRoomStore({initial:canonical(),clock});const args=lotteryArgs(seed);
 for(const vehicle of Object.values(args.vehicles))vehicle.enabled=true;
 seed.command('confirmLottery',args);
 const server=createFixtureServer(seed.getSnapshot());const a=setup(server,'policy-a',{initial:seed.getSnapshot()}), b=setup(server,'policy-b',{initial:seed.getSnapshot()});
 a.sync.start();b.sync.start();await drain(a,b);
 const groups=Object.values(a.store.getSnapshot().allocations.car.groups);
 const [first,second]=groups;
 a.store.command('capacity',{type:'car',groupId:first.id,capacity:first.capacity+1});
 b.store.command('capacity',{type:'car',groupId:second.id,capacity:second.capacity+2});
 await drain(a,b);
 const room=server.get();
 assert.equal(room.meta.participantVehicleSelection[first.ownerId].capacity,first.capacity+1);
 assert.equal(room.meta.participantVehicleSelection[second.ownerId].capacity,second.capacity+2);
 a.store.command('syncApplicantDetails');await drain(a);
 assert.equal(server.get().allocations.car.groups[first.id].capacity,first.capacity+1);
 a.sync.dispose();b.sync.dispose();
});

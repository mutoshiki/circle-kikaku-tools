import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomStore } from '../src/store/room-store.js';
import { createRoomSync } from '../src/sync/room-sync.js';
import { settlementFunding, prepareSettlementFunding } from '../src/services/settlement-funding.js';
import { createFixtureServer, memoryStorage } from './helpers/fixture-transport.mjs';
import { createReference, fixture, plain } from './reference.mjs';

const setup = () => createRoomStore({ initial: structuredClone(fixture) });
const view = store => settlementFunding(store.getSnapshot(), store.domain);
const save = (store, action, options) => prepareSettlementFunding(store, view(store), { action, ...options });

test('expense approval and request are explicit while receipts survive basis changes and corrections', () => {
  const store = setup();
  const initial = view(store);
  assert.ok(initial.planned > 0);
  assert.equal(initial.approvalReady, true);
  assert.equal(initial.approvalCurrent, false);
  assert.equal(initial.requestCurrent, false);
  assert.throws(() => save(store, 'request'), /費用を確認/);
  save(store, 'approve');
  assert.equal(view(store).sentAmount, null);
  save(store, 'request');
  assert.equal(view(store).sentAmount, initial.planned);
  assert.equal(view(store).received, 0);
  save(store, 'receive', { amount: initial.planned });
  assert.equal(view(store).complete, true);
  const before = view(store);
  const { state } = store.domain.settlementInput(store.getSnapshot());
  state.cars['仮参加者D'].dist = '150';
  store.command('settlement', { state });
  assert.throws(() => prepareSettlementFunding(store, before, { action: 'approve' }), /変更/);
  const changed = view(store);
  assert.equal(changed.approvalRecorded, true);
  assert.equal(changed.approvalCurrent, false);
  assert.equal(changed.requestCurrent, false);
  assert.equal(changed.received, initial.planned);
  save(store, 'receive', { amount: 0 });
  assert.deepEqual(view(store).receiptHistory.map(entry => entry.amount), [0, initial.planned]);
  assert.equal(view(store).received, 0);
});

test('zero-target rooms remain complete unless a receipt needs correction', () => {
  const store = setup();
  save(store, 'receive', { amount: 123 });
  const room = structuredClone(store.getSnapshot());
  room.participants = {};
  room.allocations.car.groups = {};
  room.allocations.car.placements = {};
  store.receiveRemote(room);
  assert.equal(view(store).planned, 0);
  assert.equal(view(store).received, 123);
  assert.equal(view(store).remaining, -123);
  assert.equal(view(store).complete, false);
  assert.throws(() => save(store, 'request'), /費用を確認/);
  save(store, 'receive', { amount: 0 });
  assert.equal(view(store).complete, true);
});

test('correcting a receipt can leave more to request than the last LINE message covered', () => {
  const store = setup();
  const planned = view(store).planned;
  assert.ok(planned > 200);
  save(store, 'approve');
  save(store, 'receive', { amount: 200 });
  save(store, 'request');
  assert.equal(view(store).sentAmount, planned - 200);
  assert.equal(view(store).requestCurrent, true);
  save(store, 'receive', { amount: 100 });
  assert.equal(view(store).requestCurrent, false);
  save(store, 'request');
  assert.equal(view(store).sentAmount, planned - 100);
  assert.equal(view(store).requestCurrent, true);
});

test('shared funding rejects stale corrections and survives legacy settlement saves', async () => {
  const server = createFixtureServer(setup().getSnapshot());
  const clients = ['funding-a', 'funding-b'].map(clientId => {
    const store = setup();
    const sync = createRoomSync({ store, transport: server.connect(), storage: memoryStorage(), clientId, clock: { now: () => 10000 }, legacyLoadWrites: false });
    sync.start();
    return { store, sync };
  });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    const completions = clients.map(({ store, sync }, i) => {
      const intent = save(store, 'receive', { amount: 100 + i });
      return sync.waitForIntent(intent.sequence);
    });
    await Promise.all(clients.map(({ sync }) => sync.flush()));
    assert.deepEqual(await Promise.all(completions), [true, false]);
    for (const { store } of clients) assert.equal(view(store).received, 100);
    const writes = server.writes();
    const reopened = createRoomStore({ initial: server.get() });
    assert.equal(save(reopened, 'receive', { amount: 100 }), null);
    assert.deepEqual(view(reopened).receiptHistory.map(receipt => receipt.amount), [100]);
    assert.equal(server.writes(), writes);
    const shared = server.get();
    const legacy = createReference();
    const projected = legacy.SanpoCanonicalState.settlementToUi(shared.settlement, shared.participants);
    projected.rounding = '10';
    const updated = legacy.SanpoCanonicalState.settlementToStorage(legacy.normalizeSettlementState(projected), shared.participants);
    assert.deepEqual(plain(updated.funding), shared.settlement.funding);
    assert.deepEqual(plain(legacy.migrateAppData(shared).settlement.funding), shared.settlement.funding);
    const legacyEdit = structuredClone(shared);
    legacyEdit.settlement.rounding = '10';
    const patch = plain(legacy.buildEntityPatch(shared, legacyEdit));
    assert.equal(patch['settlement/rounding'], '10');
    assert.equal(Object.hasOwn(patch, 'settlement/funding'), false);
  } finally {
    clients.forEach(({ sync }) => sync.dispose());
  }
});

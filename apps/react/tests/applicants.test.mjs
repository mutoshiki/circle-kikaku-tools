import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomStore } from '../src/store/room-store.js';
import { createApplicantSync } from '../src/sync/applicant-sync.js';
import { createProjectDomain } from '../src/services/project-domain.js';
import { lotteryCandidates } from '../src/services/participant-lottery.js';
import { fixture, createReference, plain } from './reference.mjs';

const clock = { now: () => 2000, isServerAligned: () => true };
test('applicant selection creates only accepted participants and preserves manual choices and both allocations', () => {
  const store = createRoomStore({ initial: fixture, clock });
  const intents = [];
  store.subscribeIntents(intent => intents.push(intent));
  const application = store.getSnapshot().meta.applicationSync;
  const entries = store.domain.applicants.applicantEntries(application);
  const accepted = new Set(entries.map(([, applicant]) => store.domain.applicants.participantIdForApplicant(store.getSnapshot(), applicant)));
  const manual = Object.keys(store.getSnapshot().participants).filter(id => !accepted.has(id));
  store.command('applySelection', { selectedApplicants: entries.map(([key]) => key), selectedManual: manual });
  assert.equal(store.getSnapshot().meta.participantSelectionConfirmed, true);
  assert.equal(intents.at(-1).patch['meta/participantSelectionConfirmed'], true, 'unchanged confirmation must be part of the shared patch');
  const remote = createRoomStore({ initial: fixture, clock });
  remote.receiveRemote({ ...remote.getSnapshot(), meta: { ...remote.getSnapshot().meta, participantSelectionConfirmed: true } });
  assert.equal(remote.getSnapshot().meta.participantSelectionConfirmed, true, 'remote room snapshots retain the confirmation marker');
  const room = store.getSnapshot();
  assert.equal(Object.keys(room.participants).length, 7);
  for (const id of Object.keys(room.participants)) for (const type of ['car', 'team']) assert.ok(room.allocations[type].placements[id]);
  const removeId = manual[0];
  store.command('applySelection', { selectedApplicants: entries.map(([key]) => key), selectedManual: manual.filter(id => id !== removeId) });
  assert.ok(store.getSnapshot().participantTombstones[removeId]);
  assert.equal(store.getSnapshot().participants[removeId], undefined);
  for (const type of ['car', 'team']) assert.equal(store.getSnapshot().allocations[type].placements[removeId], undefined);
});

test('application child reads never reconcile participants; explicit selection applies current form details', async () => {
  const { createApplicantSync } = await import('../src/sync/applicant-sync.js');
  const confirmed = structuredClone(fixture);
  confirmed.meta.participantSelectionConfirmed = true;
  const acceptedKey = Object.keys(confirmed.meta.applicationSync.applicants)[0];
  const normalizedConfirmed = createRoomStore({ initial: confirmed, clock });
  const acceptedId = normalizedConfirmed.domain.applicants.participantIdForApplicant(normalizedConfirmed.getSnapshot(), confirmed.meta.applicationSync.applicants[acceptedKey]);
  confirmed.meta.applicantParticipantIds = { [acceptedKey]: acceptedId };
  const store = createRoomStore({ initial: confirmed, clock });
  const before = structuredClone(store.getSnapshot());
  let callback;
  let subscriptions = 0;
  const transport = { subscribeApplicationMetadata(fn) { callback = fn; subscriptions++; return () => { subscriptions--; }; } };
  const service = createApplicantSync({ store, transport });
  service.start(); service.start();
  assert.equal(subscriptions, 1);
  const metadata = structuredClone(before.meta.applicationSync);
  const key = Object.keys(metadata.applicants)[0];
  metadata.applicants[key].grade = 4;
  metadata.applicants[key].capacity = 5;
  callback(metadata);
  const id = store.domain.applicants.participantIdForApplicant(store.getSnapshot(), metadata.applicants[key]);
  assert.deepEqual(store.getSnapshot(), before, 'a child event does not replace canonical room metadata or mutate participants');
  const updatedRoot = structuredClone(before);
  updatedRoot.meta.applicationSync = metadata;
  store.receiveRemote(updatedRoot);
  assert.equal(store.getSnapshot().meta.applicationSync.applicants[key].capacity, 5, 'the canonical room root owns the updated form response');
  assert.equal(store.getSnapshot().participants[id].grade, before.participants[id].grade, 'the root response update is still read-only');
  store.command('applySelection', { selectedApplicants: [key], selectedManual: Object.keys(store.getSnapshot().participants).filter(participantId => participantId !== id) });
  assert.equal(store.getSnapshot().participants[id].grade, 4);
  assert.equal(Object.values(store.getSnapshot().allocations.car.groups).find(group => group.ownerId === id).capacity, 5);
  service.dispose(); service.dispose();
  assert.equal(subscriptions, 0);
});

test('receiving application metadata never infers or writes a participant confirmation marker', () => {
  const metadata = { kind: 'formApplicationSync', version: 2, formId: 'metadata-read-only', applicants: {} };
  for (const marker of [true, false, undefined]) {
    const initial = structuredClone(fixture);
    if (marker === undefined) delete initial.meta.participantSelectionConfirmed;
    else initial.meta.participantSelectionConfirmed = marker;
    delete initial.meta.applicationSync;
    const store = createRoomStore({ initial, clock });
    const intents = [];
    store.subscribeIntents(intent => intents.push(intent));
    store.receiveApplicationMetadata(metadata);
    assert.equal(store.getSnapshot().meta.participantSelectionConfirmed, marker, `metadata receipt preserves marker ${marker}`);
    assert.deepEqual(intents, [], 'receiving the application snapshot emits no room write');
    assert.deepEqual(store.getSnapshot().meta.applicationSync, metadata, 'application data remains visible in the local room');
  }
});

test('a stale old-form child snapshot cannot overwrite the new canonical form or reconcile its identities', () => {
  const source = createRoomStore({ initial: {}, clock });
  source.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
  const participantId = Object.keys(source.getSnapshot().participants)[0];
  const newRoot = structuredClone(source.getSnapshot());
  newRoot.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'new-form', responseCount: 0, applicants: {} };
  newRoot.meta.participantSelectionConfirmed = true;
  newRoot.meta.applicantParticipantIds = { oldResponse: participantId };
  const store = createRoomStore({ initial: newRoot, clock });
  const before = structuredClone(store.getSnapshot());
  const intents = [];
  store.subscribeIntents(intent => intents.push(intent));
  let metadataListener;
  let readinessListener;
  let roomLoaded = false;
  const transport = { subscribeApplicationMetadata(listener) { metadataListener = listener; return () => {}; } };
  const roomSync = { getSnapshot: () => ({ hasLoadedRoom: roomLoaded }), subscribe(listener) { readinessListener = listener; return () => {}; } };
  const applicantSync = createApplicantSync({ store, transport, roomSync });
  const oldChild = { kind: 'formApplicationSync', version: 2, formId: 'old-form', responseCount: 1, applicants: { oldResponse: { name: '手動 花子', grade: 4, canDrive: true, capacity: 3 } } };
  const newChild = newRoot.meta.applicationSync;
  try {
    applicantSync.start();
    metadataListener(oldChild); // The old child callback is buffered before hydration.
    store.receiveRemote(newRoot); // A newer canonical root arrives while it is buffered.
    roomLoaded = true;
    readinessListener();
    metadataListener(newChild);
    assert.deepEqual(store.getSnapshot(), before);
    assert.deepEqual(intents, [], 'stale child metadata must not enqueue room identity or vehicle writes');
  } finally { applicantSync.dispose(); }
});

test('an old markerless saved roster can be explicitly confirmed without changing its people or allocations', () => {
  const source = createRoomStore({ initial: {}, clock });
  source.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
  const initial = structuredClone(source.getSnapshot());
  const participantId = Object.keys(initial.participants)[0];
  initial.meta.applicationSync = { kind: 'formApplicationSync', version: 2, formId: 'legacy-158', responseCount: 1, applicants: { response1: { name: '手動 花子', grade: 4, canDrive: true, capacity: 3 } } };
  initial.meta.applicantParticipantIds = { response1: participantId };
  delete initial.meta.participantSelectionConfirmed;
  delete initial.meta.participantVehicleSelection;
  const store = createRoomStore({ initial, clock });
  const before = store.getSnapshot();
  store.command('confirmSavedRoster');
  const after = store.getSnapshot();
  assert.equal(after.meta.participantSelectionConfirmed, true);
  assert.equal(after.meta.participantSelectionMode, 'saved-roster');
  assert.deepEqual(after.participants, before.participants);
  assert.deepEqual(after.allocations, before.allocations);
  assert.deepEqual(after.settlement, before.settlement);
  assert.deepEqual(after.meta.applicationSync, before.meta.applicationSync);
  assert.deepEqual(after.meta.applicantParticipantIds, before.meta.applicantParticipantIds);
  const project = createProjectDomain({ getRoom: () => after, settlement: store.domain.settlement });
  assert.deepEqual(project.committedParticipants(), [{ name: '手動 花子', grade: 2, canDrive: false }]);
  assert.deepEqual(project.committedExportSelection(), { responseKeys: [], manualNames: ['手動 花子'], manualParticipantIds: [participantId], ambiguousNames: [] });
});

test('form response identity survives answer updates and a deleted applicant cannot be recreated', () => {
  const store = createRoomStore({ initial: fixture, clock });
  const responseKey = 'fixture-response-g';
  const selectedApplicants = Object.keys(store.getSnapshot().meta.applicationSync.applicants);
  const selectedManual = Object.keys(store.getSnapshot().participants);

  store.command('applySelection', { selectedApplicants, selectedManual });
  const selected = store.getSnapshot();
  const participantId = selected.meta.applicantParticipantIds[responseKey];
  assert.ok(participantId);
  assert.equal(selected.participants[participantId].name, '仮参加者G');

  const metadata = structuredClone(selected.meta.applicationSync);
  metadata.applicants[responseKey] = { ...metadata.applicants[responseKey], name: '回答更新後G', grade: 4, canDrive: true, capacity: 2 };
  store.receiveApplicationMetadata(metadata);
  store.command('syncApplicantDetails');
  const beforeExplicitConfirmation = store.getSnapshot();
  assert.equal(beforeExplicitConfirmation.participants[participantId].name, '仮参加者G', 'reading new answers does not rename a saved participant');
  assert.equal(beforeExplicitConfirmation.participants[participantId].grade, 1, 'reading new answers does not overwrite saved grade');
  assert.equal(Object.values(beforeExplicitConfirmation.allocations.car.groups).some(group => group.ownerId === participantId), false, 'reading new answers does not create a driver group');
  store.command('applySelection', { selectedApplicants, selectedManual: Object.keys(beforeExplicitConfirmation.participants) });
  const updated = store.getSnapshot();
  assert.equal(updated.meta.applicantParticipantIds[responseKey], participantId);
  assert.equal(updated.participants[participantId].name, '回答更新後G');
  assert.equal(updated.participants[participantId].grade, 4);
  const carGroup = Object.values(updated.allocations.car.groups).find(group => group.ownerId === participantId);
  assert.equal(carGroup.capacity, 2);
  assert.equal(updated.allocations.car.placements[participantId].driver, true);

  metadata.applicants[responseKey] = { ...metadata.applicants[responseKey], canDrive: false, capacity: 0 };
  store.receiveApplicationMetadata(metadata);
  store.command('syncApplicantDetails');
  assert.equal(Object.values(store.getSnapshot().allocations.car.groups).some(group => group.ownerId === participantId), true, 'a later read leaves the confirmed car in place');
  store.command('applySelection', { selectedApplicants, selectedManual: Object.keys(store.getSnapshot().participants) });
  const corrected = store.getSnapshot();
  assert.equal(Object.values(corrected.allocations.car.groups).some(group => group.ownerId === participantId), false);
  assert.equal(corrected.allocations.car.placements[participantId].kind, 'waiting');
  assert.equal(corrected.allocations.car.placements[participantId].driver, false);

  store.command('deleteParticipant', { id: participantId });
  store.command('applySelection', { selectedApplicants, selectedManual: Object.keys(store.getSnapshot().participants) });
  const deleted = store.getSnapshot();
  assert.equal(deleted.meta.applicantParticipantIds[responseKey], participantId);
  assert.ok(deleted.participantTombstones[participantId]);
  assert.equal(deleted.participants[participantId], undefined);
  assert.equal(Object.values(deleted.participants).some(person => person.name === '回答更新後G'), false);
});

test('schema 6 and legacy entity saves preserve React applicant identity metadata without owning applicationSync', () => {
  const reference = createReference();
  const base = reference.migrateAppData(fixture);
  base.meta.applicantParticipantIds = { 'fixture-response-a': 'p_legacy_identity' };
  const legacyLoaded = reference.migrateAppData(base);
  assert.deepEqual(plain(legacyLoaded.meta.applicantParticipantIds), { 'fixture-response-a': 'p_legacy_identity' });

  const legacyEdited = structuredClone(legacyLoaded);
  legacyEdited.roomName = 'legacy edit';
  const patch = reference.SanpoEntitySyncTest.buildEntityPatch(legacyLoaded, legacyEdited);
  assert.equal(Object.keys(patch).some(path => path.startsWith('meta/')), false);
  const saved = reference.SanpoEntitySyncTest.applyEntityPatchToObject(legacyLoaded, patch);
  assert.deepEqual(plain(saved.meta.applicantParticipantIds), { 'fixture-response-a': 'p_legacy_identity' });
  assert.deepEqual(plain(saved.meta.applicationSync), plain(fixture.meta.applicationSync));

  const react = createRoomStore({ initial: saved, clock });
  assert.deepEqual(plain(react.getSnapshot().meta.applicantParticipantIds), { 'fixture-response-a': 'p_legacy_identity' });
});

test('an explicitly unconfirmed form-linked room keeps a same-name manual participant separate on read', () => {
  const store = createRoomStore({ initial: { meta: { participantSelectionConfirmed: false } }, clock });
  store.command('addParticipants', { people: [{ name: '手動 花子', grade: 2 }] });
  const before = structuredClone(store.getSnapshot());
  const intents = [];
  store.subscribeIntents(intent => intents.push(intent));
  store.receiveApplicationMetadata({ kind: 'formApplicationSync', version: 2, formId: 'first-link-collision', responseCount: 1, applicants: { response1: { name: '手動 花子', grade: 4, canDrive: true, capacity: 3 } } });
  assert.equal(store.getSnapshot().meta.participantSelectionConfirmed, false);
  assert.equal(intents.length, 0, 'metadata receipt does not create a shared room intent');
  store.command('syncApplicantDetails');
  assert.equal(store.getSnapshot().participants[Object.keys(before.participants)[0]].grade, 2);
  assert.equal(Object.keys(store.getSnapshot().meta.applicantParticipantIds || {}).length, 0);
  assert.equal(Object.keys(store.getSnapshot().allocations.car.groups).length, 0);
  assert.equal(lotteryCandidates(store.getSnapshot(), store.domain.applicants).length, 2);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationFormHref, prepareApplicationFormContext } from '../src/services/application-form-link.js';

const cryptoApi = {
  randomUUID: (() => {
    let index = 0;
    return () => `00000000-0000-4000-8000-${String(++index).padStart(12, '0')}`;
  })(),
  subtle: globalThis.crypto.subtle,
};

test('application form handoff reserves the current room and sends only a one-time capability in the URL fragment', async () => {
  const reservations = [];
  const sequence = [];
  const href = await createApplicationFormHref({
    baseHref: 'https://mutoshiki.github.io/sanpokai-kikaku-portal/form-maker/',
    roomId: 'ROOM1234',
    room: { roomName: '秋名山企画', meta: { applicationSync: null }, eventDate: '2026-11-02' },
    transport: {
      markParticipantSelectionUnconfirmed: async roomId => sequence.push(`marker:${roomId}`),
      reserveApplicationFormLink: async (roomId, record) => { sequence.push(`reservation:${roomId}`); reservations.push({ roomId, record }); },
    },
    cryptoApi,
    now: () => 1000,
  });

  const url = new URL(href);
  assert.equal(url.search, '');
  const payload = JSON.parse(decodeURIComponent(url.hash.slice('#sanpo-form-link='.length)));
  assert.deepEqual(Object.keys(payload).sort(), ['eventDate', 'jobId', 'projectName', 'roomId', 'token', 'version'].sort());
  assert.equal(payload.version, 1);
  assert.equal(payload.roomId, 'ROOM1234');
  assert.equal(payload.projectName, '秋名山企画');
  assert.equal(payload.eventDate, '2026-11-02');
  assert.match(payload.token, /^h_[a-f0-9]{64}$/);
  assert.equal(reservations.length, 1);
  assert.equal(reservations[0].roomId, 'ROOM1234');
  assert.equal(reservations[0].record.jobId, payload.jobId);
  assert.equal(reservations[0].record.tokenHash, await hashToken(payload.token));
  assert.deepEqual(sequence, ['marker:ROOM1234', 'reservation:ROOM1234'], 'the marker is saved before the form reservation reaches the worker');
  assert.equal(JSON.stringify(reservations).includes(payload.token), false);
});

test('application form handoff rejects an already linked or invalid room before making a reservation', async () => {
  let called = false;
  let marked = false;
  const transport = { markParticipantSelectionUnconfirmed: async () => { marked = true; }, reserveApplicationFormLink: async () => { called = true; } };
  await assert.rejects(createApplicationFormHref({
    baseHref: 'https://example.com/form-maker/',
    roomId: 'bad/id',
    room: { roomName: '企画' },
    transport,
    cryptoApi,
  }), /企画を確認できません/);
  await assert.rejects(createApplicationFormHref({
    baseHref: 'https://example.com/form-maker/',
    roomId: 'ROOM1234',
    room: { meta: { applicationSync: { formId: 'existing' } } },
    transport,
    cryptoApi,
  }), /応募フォームが連携済みです/);
  assert.equal(called, false);
  assert.equal(marked, false);
});

test('application form context reuses the same reserved job after an uncertain response', async () => {
  let saved = null;
  const storage = { read: () => saved, write: (_key, value) => { saved = value; } };
  const records = [];
  const options = {
    roomId: 'ROOM1234',
    room: { roomName: '秋名山企画', eventDate: '2026-11-02' },
    storage,
    cryptoApi,
    now: () => 1000,
    transport: {
      markParticipantSelectionUnconfirmed: async () => {},
      reserveApplicationFormLink: async (roomId, reservation) => { records.push({ roomId, reservation }); if (records.length === 1) throw new Error('network lost'); },
    },
  };
  await assert.rejects(prepareApplicationFormContext(options), /network lost/);
  const recovered = await prepareApplicationFormContext(options);
  assert.equal(records.length, 2);
  assert.equal(records[0].reservation.jobId, records[1].reservation.jobId);
  assert.equal(records[0].reservation.tokenHash, records[1].reservation.tokenHash);
  assert.equal(recovered.jobId, saved.jobId);
  assert.equal(recovered.token, saved.token);
});

async function hashToken(token) {
  const digest = await cryptoApi.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

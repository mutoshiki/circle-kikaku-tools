import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomStore } from '../src/store/room-store.js';
import { cancelParticipantEdit } from '../src/services/participant-editor-session.js';

test('navigation cancels the open participant edit session exactly once', () => {
  const store = createRoomStore({ initial: {} });
  const session = store.beginEdit({ kind: 'participant-edit' });
  assert.equal(store.getOpenEditCount(), 1);

  assert.equal(cancelParticipantEdit(store, session), true);
  assert.equal(session.closed, true);
  assert.equal(store.getOpenEditCount(), 0);
  assert.equal(cancelParticipantEdit(store, session), false);
  assert.equal(store.getOpenEditCount(), 0);
});

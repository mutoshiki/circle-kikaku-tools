export function cancelParticipantEdit(store, session) {
  if (!session || session.closed) return false;
  store.cancelEdit(session);
  return true;
}

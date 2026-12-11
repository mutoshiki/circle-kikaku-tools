export function normalizeApplicantName(value) {
  return String(value || '').normalize('NFKC').replace(/\s/gu, '').toLocaleLowerCase('ja');
}

export function classifyApplicantIdentityConflicts(applicants = [], participants = []) {
  const rows = [
    ...applicants.map(row => ({ ...row, key: row.key || `a:${row.responseKey}`, kind: 'applicant' })),
    ...participants.map(row => ({ ...row, key: row.key || `p:${row.id}`, kind: 'participant' })),
  ];
  const conflicts = [];
  const conflictingRowKeys = new Set();
  const addConflict = (type, candidates, extra = {}) => {
    if (candidates.length < 2) return;
    const conflict = { type, rows: candidates, ...extra };
    conflicts.push(conflict);
    for (const row of candidates) conflictingRowKeys.add(row.key);
  };
  const names = new Map();
  for (const row of rows) {
    const nameKey = normalizeApplicantName(row.person?.name ?? row.name);
    if (!nameKey) continue;
    const group = names.get(nameKey) || [];
    group.push(row);
    names.set(nameKey, group);
  }
  for (const [nameKey, group] of names) {
    const applicantRows = group.filter(row => row.kind === 'applicant');
    const participantRows = group.filter(row => row.kind === 'participant');
    const explicitlyDistinctApplicants = applicantRows.length > 0
      && participantRows.length === 0
      && applicantRows.every(row => row.id)
      && new Set(applicantRows.map(row => row.id)).size === applicantRows.length;
    if (applicantRows.length && !explicitlyDistinctApplicants) addConflict('name', group, { nameKey });
  }
  const ids = new Map();
  for (const row of rows) {
    if (row.kind !== 'applicant' || !row.id) continue;
    const group = ids.get(row.id) || [];
    group.push(row);
    ids.set(row.id, group);
  }
  for (const [participantId, group] of ids) addConflict('participant-id', group, { participantId });
  return { conflicts, conflictingRowKeys };
}

export function hasLegacyParticipantSelectionEvidence(room) {
  return room.meta?.participantSelectionConfirmed === undefined
    && Object.prototype.hasOwnProperty.call(room.meta || {}, 'participantVehicleSelection');
}

export function applicantIdentity(room, responseKey, applicant, applicants) {
  if (room.meta?.participantSelectionMode === 'saved-roster') return { id: '', mappedId: '', deleted: false };
  const marker = room.meta?.participantSelectionConfirmed;
  const legacySelectionEvidence = hasLegacyParticipantSelectionEvidence(room);
  // In markerless rooms an ID mapping may have been written by an older
  // read-side name fallback. Only the explicit lottery record is reliable
  // evidence that the organizer previously confirmed those identities.
  if (marker === undefined && !legacySelectionEvidence) return { id: '', mappedId: '', deleted: false };
  const mappedId = String(room.meta?.applicantParticipantIds?.[responseKey] || '');
  if (mappedId) return {
    id: room.participants?.[mappedId] && !room.participantTombstones?.[mappedId] ? mappedId : '',
    mappedId,
    deleted: Boolean(room.participantTombstones?.[mappedId]),
  };
  // A name match is evidence only after an explicit confirmation. An absent
  // marker can describe an unconfirmed manual roster, so keep those identities
  // separate until the organizer maps or confirms them.
  if (marker !== true && !legacySelectionEvidence) return { id: '', mappedId: '', deleted: false };
  const id = applicants.participantIdForApplicant(room, applicant);
  // This is a display-time legacy match only. Persistence must not turn a name
  // guess into a shared response-to-participant mapping.
  return { id, mappedId: '', deleted: false };
}

export function rememberApplicantIdentity(room, responseKey, participantId) {
  if (!responseKey || !participantId) return;
  room.meta ||= {};
  room.meta.applicantParticipantIds ||= {};
  room.meta.applicantParticipantIds[responseKey] = participantId;
}

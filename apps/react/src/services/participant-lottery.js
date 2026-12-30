import { applicantIdentity, classifyApplicantIdentityConflicts } from './applicant-identity.js';

export function getApplicantSource(room, applicants) {
  const linked = room.meta?.applicationSync;
  if (applicants.validApplicationSync(linked)) return linked;
  const imported = room.meta?.importedApplicants || {};
  const count = Object.keys(imported).length;
  return count ? { applicants: imported, responseCount: count } : null;
}

export function applicantImportBlockReason(room, applicants) {
  if (applicants.validApplicationSync(room.meta?.applicationSync)) return 'この企画にはフォームが連携されています。応募フォーム側で回答を確認してください。';
  if (room.meta?.participantSelectionConfirmed === true || Object.keys(room.participants || {}).length) return '参加者を登録済みの企画には、未確定の応募者を取り込めません。';
  return '';
}

export function participantIsOrganizer(room, id, fallbackPerson = null, { includeOverride = true } = {}) {
  const overrides = room.meta?.participantOrganizerOverrides || {};
  if (includeOverride && id && Object.hasOwn(overrides, id)) return overrides[id] === true;
  if (id) {
    const linkedResponseKeys = Object.entries(room.meta?.applicantParticipantIds || {})
      .filter(([, participantId]) => participantId === id)
      .map(([responseKey]) => responseKey);
    if (linkedResponseKeys.length) {
      return linkedResponseKeys.some(key => room.meta?.applicationSync?.applicants?.[key]?.isOrganizer === true);
    }
  }
  return room.participants?.[id]?.isOrganizer === true || fallbackPerson?.isOrganizer === true;
}

// Draft identity deliberately excludes clocks/revisions changed by unrelated saves.
export function lotteryConditionsKey(room) {
  return JSON.stringify([room.resetGeneration, room.meta?.applicationSync || null, room.meta?.importedApplicants || {}, room.participants,
    room.participantTombstones, room.meta?.applicantParticipantIds || {}, room.meta?.participantVehicleSelection || {},
    room.meta?.participantOrganizerOverrides || {}, room.allocations?.car, room.allocations?.team, room.settlement]);
}
export function lotteryCandidates(room, applicants) {
  const entries = applicants.applicantEntries(getApplicantSource(room, applicants));
  const accepted = new Set();
  const candidates = entries.map(([responseKey, person]) => {
    const identity = applicantIdentity(room, responseKey, person, applicants);
    const id = identity.id;
    const ambiguous = Boolean(id && accepted.has(id));
    if (id) accepted.add(id);
    return { key: `a:${responseKey}`, responseKey, id, person, restored: identity.deleted, ambiguous };
  });
  for (const [id, person] of Object.entries(room.participants || {})) {
    if (!accepted.has(id)) candidates.push({ key: `p:${id}`, id, person });
  }
  const identityConflicts = classifyApplicantIdentityConflicts(
    candidates.filter(candidate => candidate.responseKey),
    candidates.filter(candidate => !candidate.responseKey),
  );
  return candidates.map(item => {
    const group = Object.values(room.allocations?.car?.groups || {}).find(g => g.ownerId === item.id);
    const policy = room.meta?.participantVehicleSelection?.[item.id];
    return { ...item, organizer: participantIsOrganizer(room, item.id, item.person), ambiguous: item.ambiguous || identityConflicts.conflictingRowKeys.has(item.key),
      vehicle: Boolean(group || item.person.canDrive || policy),
      enabled: policy?.enabled ?? true,
      capacity: group?.capacity ?? policy?.capacity ?? (Number.isInteger(Number(item.person.capacity)) && Number(item.person.capacity) > 0 && item.person.capacity !== '' && item.person.capacity != null ? Number(item.person.capacity) : '') };
  });
}
export function secureRandomIndex(max) {
  if (!Number.isInteger(max) || max < 1 || max > 0x100000000) throw new Error('抽選人数が不正です。');
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
  return buffer[0] % max;
}
export function drawParticipants({ keys, fixed, count }, randomIndex = secureRandomIndex) {
  const unique = [...new Set(keys)]; const required = [...new Set(fixed)];
  if (!Number.isInteger(count) || count < required.length || count > unique.length || required.some(k => !unique.includes(k))) throw new Error('参加人数を確認してください。');
  const pool = unique.filter(key => !required.includes(key));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i) throw new Error('抽選用乱数が不正です。');
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return [...required, ...pool.slice(0, count - required.length)];
}
export function validateLottery(candidates, { vehicles = {}, fixed = [], count }) {
  const drivers = candidates.filter(c => c.vehicle && vehicles[c.key]?.enabled);
  const required = [...new Set([...fixed, ...candidates.filter(c => c.organizer).map(c => c.key), ...drivers.map(c => c.key)])];
  let error = '';
  if (candidates.some(c => c.ambiguous)) error = '同名の回答と参加者の対応を確認してください。フォームの表示名を区別してからやり直してください。';
  for (const driver of drivers) {
    const capacity = vehicles[driver.key].capacity;
    if (capacity === '' || capacity == null || !Number.isInteger(Number(capacity)) || Number(capacity) < 0 || Number(capacity) > (driver.responseKey && !driver.id ? 20 : 99)) error = '使う車の同乗可能人数を有効な範囲の整数で入力してください。';
  }
  const seats = drivers.reduce((total, c) => total + 1 + Number(vehicles[c.key].capacity || 0), 0);
  if (!Number.isInteger(Number(count)) || count === '' || Number(count) < required.length || Number(count) > candidates.length || required.some(k => !candidates.some(c => c.key === k))) error ||= `参加人数は固定した${required.length}人以上、候補の${candidates.length}人以下の整数にしてください。`;
  return { error, seats, required, drivers, overCapacity: Number(count) > seats };
}

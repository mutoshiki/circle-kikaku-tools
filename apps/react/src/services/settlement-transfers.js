import { getVehicleExpenseStatus } from '../components/settlement/presentation.js';
const copy = value => value === undefined ? null : JSON.parse(JSON.stringify(value));
const stable = value => value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value ?? null;
const equal = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
const integer = value => Number.isSafeInteger(value);
const configuration = ['rounding', 'organizerFree', 'organizerParticipantId', 'organizerNameFallback', 'driverCollectionOffset', 'driverCollectionFree', 'driverReward', 'driverRewardType', 'standalone', 'carsByParticipantId', 'carsByName'];

export function transferView(room, domain, kind, name, archivedKey = null) {
  const { data, state } = domain.settlementInput(room);
  const result = domain.settlement.calculateSettlement(data, state);
  const matching = Object.entries(room.participants || {}).filter(([, person]) => person.name === name);
  const car = data.cars.find(car => car.name === name);
  let identity;
  if (result.isStandaloneSettlement) {
    identity = kind === 'driver' ? `standalone-driver-${car?.standaloneIndex}` : (/^参加者([1-9]\d*)$/.test(name) ? `standalone-member-${Number(name.slice(3)) - 1}` : `standalone-collector-${car?.standaloneIndex}`);
  } else if (matching.length === 1) identity = matching[0][0];
  const archivedAccount = archivedKey ? room.settlement?.transferAccounts?.[archivedKey] : null;
  if (archivedAccount) identity = archivedAccount.targetId;
  const validTarget = Boolean(identity && !identity.includes('undefined') && !identity.endsWith('--1') && (archivedKey || !result.isStandaloneSettlement || !/[.#$\[\]\/]/.test(name)));
  const key = archivedKey || `${kind}_${identity || 'ambiguous'}`;
  const markerField = kind === 'driver' ? 'driverPaid' : 'paid';
  const marker = Boolean(state[markerField]?.[name]);
  const markerPath = `settlement/${markerField}${result.isStandaloneSettlement ? 'ByName' : 'ByParticipantId'}/${result.isStandaloneSettlement ? name : identity}`;
  const account = room.settlement?.transferAccounts?.[key];
  const events = Object.entries(account?.events || {}).map(([id, event]) => ({ id, ...event }));
  const validAccount = account?.version === 1 && events.every(event => integer(event.amount));
  const total = events.reduce((sum, event) => sum + (integer(event.amount) ? event.amount : 0), 0);
  const known = validTarget && integer(total) && (account ? validAccount && (archivedKey || (account.expectedMarker === marker && equal(account.markerVersion, room.pathVersions?.[domain.sync.syncPathVersionKey(markerPath)]))) && (archivedKey || !result.isStandaloneSettlement || equal(account.standaloneCounts, data.standaloneCounts)) : !marker);
  const planned = archivedKey ? 0 : kind === 'driver' ? result.cars.find(car => car.name === name)?.adjustedTotalPay : result.excludedNames.has(name) ? 0 : result.perPerson;
  const expense = kind === 'driver' ? getVehicleExpenseStatus(state.cars?.[name] || {}, domain.settlement) : null;
  const ready = Boolean(archivedKey || kind !== 'driver' || (expense.hasSavedExpenses && !expense.hasPartialExpenses && expense.movement.kind !== 'invalid' && !(expense.movement.missingFields.length > 0 && expense.movement.missingFields.length < expense.movement.fields.length) && ![...domain.settlement.getSettlementIssues(data, state, result).fields].some(field => field.startsWith(`${name}:extra:`))));
  const paths = ['participants', 'participantTombstones', 'allocations/car', ...configuration.map(field => `settlement/${field}`), `settlement/transferAccounts/${key}`, markerPath, `pathVersions/${domain.sync.syncPathVersionKey(markerPath)}`];
  const precondition = paths.map(path => ({ path, value: copy(domain.sync.getSyncPathValue(room, path)), normalized: true }));
  const cancelled = new Set(events.map(event => event.voids).filter(Boolean));
  return { key, kind, name, identity, ready, invalidReason: !archivedKey && result.isStandaloneSettlement && /[.#$\[\]\/]/.test(name) ? "運転手の名前に / . # $ [ ] は使えません。名前を変更してください。" : "", marker, markerPath, planned, actual: known ? total : null, recordedTotal: total, known, validTarget, events, archived: Boolean(archivedKey), standaloneCounts: result.isStandaloneSettlement ? data.standaloneCounts : null,
    remaining: known ? planned - total : null,
    cancellable: events.filter(event => event.kind === 'transfer' && !event.voids && !cancelled.has(event.id)), precondition };
}

export function prepareTransfer(store, view, { confirmActual, cancelId, collector = '' } = {}) {
  if (!view.validTarget) throw new Error(view.invalidReason || '対象者を区別できません。名簿と車割を確認してください。');
  if (!integer(view.planned)) throw new Error('予定額を1円単位で確認してください。');
  const current = store.getSnapshot();
  if (!view.precondition.every(condition => equal(copy(store.domain.sync.getSyncPathValue(current, condition.path)), condition.value))) throw new Error('費用・人数・記録が変更されました。最新の金額を確認してください。');
  const account = copy(current.settlement?.transferAccounts?.[view.key]) || { version: 1, targetId: view.identity, kind: view.kind, events: {} };
  if (account.version !== 1 || Object.values(account.events || {}).some(event => !integer(event.amount))) throw new Error('この記録の形式には対応していません。記録を変更せず、管理者に確認してください。');
  let amount;
  let kind = 'transfer';
  if (confirmActual !== undefined) {
    if (!integer(confirmActual)) throw new Error('受け渡し済み額を1円単位で入力してください。');
    amount = confirmActual - view.recordedTotal;
    kind = 'legacy-confirmation';
  } else if (cancelId) {
    const original = view.cancellable.find(event => event.id === cancelId);
    if (!view.known || !original) throw new Error('取り消す記録が変更されました。最新の記録を確認してください。');
    amount = -original.amount;
    kind = 'cancellation';
  } else {
    if (!view.known) throw new Error('以前の記録金額を確認してください。');
    if (!view.ready) throw new Error('車の費用を入力・確認してから、差額の受け渡しを記録してください。');
    amount = view.remaining;
    if (amount === 0) throw new Error('追加の受け渡しはありません。');
  }
  if (!integer(amount) || !integer(view.recordedTotal + amount)) throw new Error('記録できる金額の範囲を超えています。');
  const id = `receipt_${globalThis.crypto.randomUUID().replaceAll('-', '')}`;
  if (view.standaloneCounts) account.standaloneCounts = copy(view.standaloneCounts);
  account.targetName = view.name;
  account.markerPath = view.markerPath;
  account.markerVersion = copy(current.pathVersions?.[store.domain.sync.syncPathVersionKey(view.markerPath)]);
  account.events ||= {};
  account.events[id] = { amount, kind, expectedAmount: view.planned, priorActual: view.recordedTotal, createdAt: Date.now(), ...(cancelId ? { voids: cancelId } : {}), ...(collector ? { collector } : {}) };
  account.expectedMarker = view.recordedTotal + amount === view.planned;
  const session = store.beginEdit({ kind: 'settlement-transfer', scope: 'settlement-transfer' });
  session.draft.settlement.transferAccounts = { ...session.draft.settlement.transferAccounts, [view.key]: account };
  const parts = view.markerPath.split('/');
  const field = parts[1];
  if (!view.archived) session.draft.settlement[field] = { ...session.draft.settlement[field], [parts[2]]: account.expectedMarker };
  if (collector && view.kind === 'collection') {
    const field = view.markerPath.includes('ByName/') ? 'paidCollectorByName' : 'paidCollectorByParticipantId';
    session.draft.settlement[field] = { ...session.draft.settlement[field], [parts[2]]: collector };
  }
  session.precondition = view.precondition;
  try { return store.commitEdit(session); }
  catch (error) { store.cancelEdit(session); throw error; }
}

export async function saveTransfer(runtime, view, options) {
  // A stale or disconnected UI never reports an optimistic mark as shared success.
  const intent = prepareTransfer(runtime.store, view, options);
  if (runtime.sync.getSnapshot().kind === 'local') return;
  const completion = runtime.sync.waitForIntent(intent.sequence);
  await runtime.sync.flush();
  if (!await completion) throw new Error(runtime.sync.getSnapshot().message || '記録を共有できませんでした。最新の状態を確認してください。');
}

export function settlementTransfers(room, domain) {
  const { data, state } = domain.settlementInput(room);
  const result = domain.settlement.calculateSettlement(data, state);
  const drivers = data.cars.map(car => transferView(room, domain, 'driver', car.name));
  const collections = result.participants.map(person => transferView(room, domain, 'collection', person.name));
  const activeKeys = new Set([...drivers, ...collections].map(view => view.key));
  const archived = Object.entries(room.settlement?.transferAccounts || {}).filter(([key]) => !activeKeys.has(key))
    .map(([key, account]) => transferView(room, domain, account.kind, account.targetName || account.targetId, key));
  const all = [...drivers, ...collections, ...archived];
  const known = all.every(view => view.known);
  return { drivers, collections, archived, known,
    complete: known && all.every(view => view.remaining === 0),
    collected: known ? [...collections, ...archived.filter(view => view.kind === 'collection')].reduce((sum, view) => sum + view.actual, 0) : null,
    transferred: known ? [...drivers, ...archived.filter(view => view.kind === 'driver')].reduce((sum, view) => sum + view.actual, 0) : null,
    pending: drivers.filter(view => !view.known || view.remaining !== 0).length,
    paidCount: collections.filter(view => view.known && view.remaining === 0 && !result.excludedNames.has(view.name)).length,
  };
}

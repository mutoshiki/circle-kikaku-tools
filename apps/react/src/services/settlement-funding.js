import { getVehicleExpenseStatus } from '../components/settlement/presentation.js';

const fundingPath = 'settlement/funding';
const expensePaths = [
  'participants', 'participantTombstones', 'allocations/car/groups', 'allocations/car/placements',
  ...['rounding', 'organizerFree', 'organizerParticipantId', 'organizerNameFallback',
    'driverCollectionOffset', 'driverCollectionFree', 'driverReward', 'driverRewardType',
    'standalone', 'carsByParticipantId', 'carsByName'].map(field => 'settlement/' + field),
];

function stable(value) {
  if (value == null) return null;
  if (typeof value !== 'object') return value;
  const entries = Object.keys(value).sort().map(key => [key, stable(value[key])]).filter(([, item]) => item !== null);
  return entries.length ? Object.fromEntries(entries) : null;
}

const same = (left, right) => JSON.stringify(stable(left)) === JSON.stringify(stable(right));
const isAmount = value => Number.isSafeInteger(value) && value >= 0;

// Compact change detector for the expense basis. The transaction checks the full
// values below, so this token is never used for authorization or conflict checks.
function expenseToken(expense) {
  const json = JSON.stringify(stable(expense.map(({ value }) => value)));
  let hash = 14695981039346656037n;
  for (let index = 0; index < json.length; index++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(json.charCodeAt(index))) * 1099511628211n);
  }
  return hash.toString(16);
}

export function settlementFunding(room, domain) {
  const { data, state } = domain.settlementInput(room);
  const result = domain.settlement.calculateSettlement(data, state);
  const planned = Math.max(0, result.clubPaymentTotal);
  const record = room.settlement?.funding;
  const valid = record == null || (record.version === 1 && (record.receipt == null || isAmount(record.receipt.amount)));
  const received = valid ? record?.receipt?.amount ?? 0 : null;
  const remaining = received === null || !isAmount(planned) ? null : planned - received;
  const read = path => structuredClone(domain.sync.getSyncPathValue(room, path) ?? null);
  const makeCondition = path => ({ path, value: read(path), normalized: true });
  const expense = expensePaths.map(makeCondition);
  const basis = expenseToken(expense);
  const issues = domain.settlement.getSettlementIssues(data, state, result);
  const approvalReady = isAmount(planned) && result.payerCount > 0 && data.cars.length > 0
    && !(state.organizerFree && !result.isStandaloneSettlement && !state.organizerName)
    && data.cars.every(({ name }) => {
      const status = getVehicleExpenseStatus(state.cars?.[name] || {}, domain.settlement);
      return status.hasSavedExpenses && !status.hasPartialExpenses && status.movement.kind !== 'invalid'
        && (status.movement.missingFields.length === 0 || status.movement.missingFields.length === status.movement.fields.length)
        && !Array.from(issues.fields).some(field => field.startsWith(name + ':extra:'));
    });
  return {
    planned, received, remaining, valid, basis,
    receiptHistory: valid ? Object.entries(record?.receiptHistory || {}).map(([id, entry]) => ({ id, ...entry })).sort((a, b) => b.order - a.order) : [],
    sentAmount: valid ? record?.request?.amount ?? null : null,
    requestCurrent: valid && record?.request?.basis === basis && isAmount(record.request.amount)
      && remaining !== null && remaining <= record.request.amount,
    complete: valid && remaining === 0,
    approvalCurrent: valid && approvalReady && record?.approval?.basis === basis,
    approvalReady,
    approvalRecorded: Boolean(record?.approval),
    hasRecords: record != null,
    precondition: [...expense, makeCondition(fundingPath)],
  };
}

export function prepareSettlementFunding(store, view, { action, amount } = {}) {
  const room = store.getSnapshot();
  const current = settlementFunding(room, store.domain);
  if (!same(current.precondition, view.precondition)) throw new Error('費用・人数・記録が変更されました。最新の内容を確認してください。');
  if (!current.valid) throw new Error('部費の記録形式を確認してください。');
  const record = structuredClone(room.settlement?.funding ?? { version: 1 });
  const updatedAt = Date.now();
  if (action === 'approve') {
    if (!current.approvalReady) throw new Error('車ごとの費用を確認してください。');
    record.approval = { basis: current.basis, updatedAt };
  } else if (action === 'request') {
    if (!current.approvalCurrent || !(current.remaining > 0)) throw new Error('費用を確認して、必要な部費の金額を確かめてください。');
    record.request = { basis: current.basis, amount: current.remaining, updatedAt };
  } else if (action === 'receive') {
    if (!isAmount(amount)) throw new Error('受領済み額を0円以上の整数で入力してください。');
    if (amount === current.received) return null;
    const id = 'receipt_' + globalThis.crypto.randomUUID().replaceAll('-', '');
    const receipt = { amount, previousAmount: current.received, updatedAt, order: (record.receipt?.order || 0) + 1 };
    record.receipt = receipt;
    record.receiptHistory = { ...record.receiptHistory, [id]: receipt };
  } else if (action === 'undo-request') {
    if (!record.request) throw new Error('取り消す記録がありません。');
    delete record.request;
  } else {
    throw new Error('部費の操作を確認してください。');
  }
  const session = store.beginEdit({ kind: 'settlement-transfer' });
  session.draft.settlement.funding = record;
  session.precondition = current.precondition;
  try { return store.commitEdit(session); }
  catch (error) { store.cancelEdit(session); throw error; }
}

export async function saveSettlementFunding(runtime, view, options) {
  if (runtime.sync.getSnapshot().pendingSettlementTransfer) throw new Error('受け渡しの共有保存が完了してから、やり直してください。');
  const intent = prepareSettlementFunding(runtime.store, view, options);
  if (!intent || runtime.sync.getSnapshot().kind === 'local') return;
  const completion = runtime.sync.waitForIntent(intent.sequence);
  await runtime.sync.flush();
  if (!await completion) throw new Error(runtime.sync.getSnapshot().message || '記録を共有できませんでした。最新の状態を確認してください。');
}

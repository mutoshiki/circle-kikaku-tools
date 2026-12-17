import { parseApplicationFormUrl } from './form-maker-workspace.js';
import { settlementTransfers } from './settlement-transfers.js';
import { settlementFunding } from './settlement-funding.js';

const numberOf = (items, predicate) => items.filter(predicate).length;

function assignmentStatus(room, domain, type, participants) {
  if (participants === 0) return '参加者の登録待ち';
  const { waiting } = domain.canonical.projectAllocation(room, type);
  return waiting.length ? `未割り当て ${waiting.length}人` : '割り当て済み';
}

function assignmentLabel(tool, status, participants) {
  const action = participants === 0 ? '開く' : status === '割り当て済み' ? '確認' : '設定';
  return `${tool}を${action}`;
}

function settlementStatus(room, domain, roomStatus, { data, state }, eventType) {
  if (roomStatus?.pendingSettlementTransfer) return '受け渡しを共有保存中';
  if (!data.cars.length && !room.settlement?.funding && !Object.keys(room.settlement?.transferAccounts || {}).length) return '車の費用入力前';
  const result = domain.settlement.calculateSettlement(data, state);
  const transfers = settlementTransfers(room, domain);
  const expenses = numberOf(transfers.drivers, row => !row.ready);
  const collections = numberOf(transfers.collections, row => row.known && row.remaining !== 0);
  const payments = numberOf(transfers.drivers, row => row.known && row.remaining !== 0);
  const statuses = [];
  if (expenses) statuses.push(`費用の確認が必要 ${expenses}台`);
  if (!transfers.known) statuses.push('受け渡し記録に未確認あり');
  if (transfers.archived.some(row => row.known && row.remaining !== 0)) statuses.push('対象外の受け渡しを確認');
  const funding = eventType && !result.isStandaloneSettlement && !room.settlement?.standalone?.enabled
    ? settlementFunding(room, domain) : null;
  if (funding) {
    if (!funding.valid) statuses.push('部費の記録を確認');
    if (!expenses && !funding.approvalCurrent) statuses.push(funding.approvalRecorded ? '費用を再確認する' : '費用と精算額を確認する');
    if (funding.approvalCurrent && collections) statuses.push(`集金・返金の確認が残り ${collections}人`);
    if (funding.valid && funding.remaining < 0) statuses.push('部費の受取額と必要額の差を確認');
    else if (funding.valid && funding.remaining > 0) statuses.push(funding.requestCurrent ? '部費の受け取り待ち' : '部費が未受領');
    if (funding.approvalCurrent && payments) statuses.push(`運転手との受け渡しが残り ${payments}台`);
    if (funding.approvalCurrent && funding.complete && transfers.complete && !statuses.length) return '精算完了';
  } else {
    if (!expenses && collections) statuses.push(`集金差額あり ${collections}人`);
    if (!expenses && payments) statuses.push(`支払い差額あり ${payments}台`);
    if (result.clubPaymentTotal !== 0) statuses.push('部費の受領状況は未確認');
  }
  return statuses.join(' · ') || '集金と支払いの記録が予定額と一致';
}

export function getProjectProgress({ room, domain, eventType, roomStatus }) {
  if (!room || roomStatus?.hasLoadedRoom === false) return null;

  const application = domain.applicants.validApplicationSync(room.meta?.applicationSync) ? room.meta.applicationSync : null;
  const participants = Object.keys(room.participants || {}).length;
  const confirmed = !roomStatus?.pendingParticipantConfirmation && room.meta?.participantSelectionConfirmed === true;
  const numResponses = application?.responseCount;
  const hasResponseCount = numResponses != null && Number.isSafeInteger(Number(numResponses)) && Number(numResponses) >= 0;
  const applicationUrl = parseApplicationFormUrl(application?.formUrl);
  const recruitment = applicationUrl
    ? ['応募URL発行済み', hasResponseCount ? `応募 ${numResponses}件` : '', '募集の投稿状況は未確認'].filter(Boolean).join(' · ')
    : application ? '応募URLを確認できません' : participants ? '応募フォーム未連携' : '応募フォーム未作成';
  const roster = roomStatus?.pendingParticipantConfirmation ? '参加者を共有保存中'
    : confirmed ? `確定 ${participants}人 · 発表の投稿状況は未確認`
      : participants ? `登録 ${participants}人${application ? ' · 確定状況を確認' : ''}`
        : '参加者は未登録';
  const car = assignmentStatus(room, domain, 'car', participants);
  const team = eventType === 'hike' ? assignmentStatus(room, domain, 'team', participants) : null;
  const rosterLabel = application ? confirmed ? '参加者と発表文を確認' : '参加者を決める'
    : participants ? '参加者を確認' : '参加者を登録';
  const settlementInput = domain.settlementInput(room);
  const settlement = settlementStatus(room, domain, roomStatus, settlementInput, eventType);
  const groups = [
    { title: '募集', tasks: [{ tool: 'application-form', label: application ? '応募フォームを開く' : '応募フォームを作る', status: recruitment }] },
    { title: '参加者を決める', tasks: [{ tool: 'participants', label: rosterLabel, status: roster }] },
    { title: '当日の準備', tasks: [
      { tool: 'car', label: assignmentLabel('車割', car, participants), status: car },
      ...(eventType === 'hike' ? [
        { tool: 'team', label: assignmentLabel('班割', team, participants), status: team },
        { tool: 'mountain-plan', label: '登山計画書を開く', status: '作成状況は未確認' },
        { tool: 'submission-documents', label: '学務担当への引き継ぎを開く', status: '引き渡し状況は未確認' },
      ] : []),
    ] },
    { title: '精算', tasks: [{ tool: 'settlement', label: '精算を開く', status: settlement }] },
  ];
  const [form, rosterTask, carTask, settlementTask] = groups.map(group => group.tasks[0]);
  const { data, state } = settlementInput;
  const hasSharedExpenses = data.cars.some(row => Object.keys(state.cars?.[row.name] || {}).length > 0);
  const hasTransferRecords = Boolean(room.settlement?.funding) || Object.keys(room.settlement?.transferAccounts || {}).length > 0;
  const next = (hasSharedExpenses || hasTransferRecords || domain.settlement.hasStandaloneSettlementCounts(state)) ? settlementTask
    : !participants && !confirmed && !roomStatus?.pendingParticipantConfirmation && (!applicationUrl || !hasResponseCount || Number(numResponses) === 0) ? form
      : !participants || (application && !confirmed) ? rosterTask
        : car !== '割り当て済み' ? carTask
          : eventType === 'hike' && groups[2].tasks[1].status !== '割り当て済み' ? groups[2].tasks[1]
            : settlementTask;

  const summary = next.tool === 'car' ? `車割 · ${next.status}`
    : next.tool === 'team' ? `班割 · ${next.status}` : next.status;
  return {
    groups, next, summary, applicationUrl, linked: Boolean(application), earlyRecruitment: next === form,
    canAnnounce: Boolean(confirmed && application && participants > 0),
  };
}

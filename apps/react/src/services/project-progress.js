import { parseApplicationFormUrl } from './form-maker-workspace.js';
import { settlementTransfers } from './settlement-transfers.js';
import { isToolUnderMaintenance } from './project-workspace.js';
import { settlementFunding } from './settlement-funding.js';

const numberOf = (items, predicate) => items.filter(predicate).length;
const entries = (object) => Object.keys(object || {});
const action = (tool, label, status, kind = 'tool') => ({ tool, label, status, kind });

function assignment(room, domain, tool, name, participants, ready) {
  const { waiting } = domain.canonical.projectAllocation(room, tool);
  const done = Boolean(participants && !waiting.length);
  return {
    ...action(tool, `${name}を${done ? '確認する' : '作る'}`, !ready ? '参加者の確定後' : done ? '割り当て済み' : `${tool === 'car' ? '乗る車が未定' : '所属する班が未定'} ${waiting.length}人`),
    done: ready && done,
  };
}

function settlementWork(room, domain, roomStatus, eventType) {
  const { data, state } = domain.settlementInput(room);
  const result = domain.settlement.calculateSettlement(data, state);
  const transfers = settlementTransfers(room, domain);
  const active = data.cars.some(car => entries(state.cars?.[car.name]).length)
    || Boolean(room.settlement?.funding) || Boolean(entries(room.settlement?.transferAccounts).length)
    || domain.settlement.hasStandaloneSettlementCounts(state);
  const funding = eventType && !result.isStandaloneSettlement && !room.settlement?.standalone?.enabled
    ? settlementFunding(room, domain) : null;
  const amountsProvisional = Boolean(funding && !funding.approvalCurrent);
  const expenses = numberOf(transfers.drivers, row => !row.ready);
  const collections = numberOf(transfers.collections, row => row.known && row.remaining !== 0);
  const payments = numberOf(transfers.drivers, row => row.known && row.remaining !== 0);
  const checkRecords = !transfers.known || transfers.archived.some(row => row.known && row.remaining !== 0);
  const settlement = (label, status, sectionId) => ({ ...action('settlement', label, status), sectionId });
  let next;
  if (roomStatus?.pendingSettlementTransfer) next = settlement('精算を確認する', '受け渡しを共有保存中');
  else if (!active && !data.cars.length) next = settlement('精算を開く', '車の費用入力前');
  else if (expenses || !active) next = settlement('車の費用を入力する', expenses ? `費用の確認が必要 ${expenses}台` : '車の費用入力前', 'settlement-vehicles');
  else if (funding && !funding.approvalCurrent) next = settlement('費用と精算額を確認する', funding.approvalRecorded ? '費用が変更されました。集金前に再確認してください。' : '集金前に車ごとの費用を確認します。', 'settlement-approval');
  else if (checkRecords) next = settlement('受け渡し記録を確認する', '受け渡し記録に未確認あり');
  else if (collections) next = settlement('集金・返金を記録する', `集金・返金の確認が残り ${collections}人`, 'settlement-collection');
  else if (funding && (!funding.valid || funding.remaining < 0)) next = settlement('部費の記録を確認する', '部費の受取額と必要額を確認してください。', 'settlement-funding');
  else if (funding?.remaining > 0) next = settlement(funding.requestCurrent ? '部費の受け取りを記録する' : '部費を確認する', funding.requestCurrent ? '部費の受け取り待ち' : '部費が未受領', 'settlement-funding');
  else if (payments) next = settlement('ドライバーへの支払いを記録する', `運転手との受け渡しが残り ${payments}台`, 'settlement-payout');
  else if (funding?.complete && transfers.complete) next = { ...settlement('精算を確認する', '精算完了'), done: true };
  else next = settlement('精算を確認する', result.clubPaymentTotal ? '部費の受領状況は未確認' : '集金と支払いの記録が予定額と一致');
  const overviewStatus = funding?.valid && funding.remaining > 0 && funding.requestCurrent ? '会計係へ連絡済み' : next.status;
  const remainingFunds = funding?.valid && funding.remaining > 0
    ? '未受領の部費 ' + funding.remaining.toLocaleString('ja-JP') + '円'
    : '';
  const details = [checkRecords && '受け渡し記録に未確認あり', collections && `未集金・返金 ${collections}人`, remainingFunds, payments && `運転手との精算が残り ${payments}台`].filter(Boolean);
  const tasks = [
    next,
    collections > 0 && settlement(amountsProvisional ? '集金予定額を見る' : '集金・返金を記録する', amountsProvisional ? '費用の確認後に集金を記録できます' : `集金・返金が残り ${collections}人`, 'settlement-collection'),
    remainingFunds && settlement(funding.requestCurrent ? '部費の受け取りを記録する' : '部費を確認する',
      remainingFunds, 'settlement-funding'),
    payments > 0 && settlement(amountsProvisional ? '支払い予定額を見る' : 'ドライバーへの支払いを記録する', amountsProvisional ? '費用の確認後に支払いを記録できます' : `運転手への精算が残り ${payments}台`, 'settlement-payout'),
  ].filter(Boolean).map(task => task.sectionId === 'settlement-funding' && remainingFunds
    ? { ...task, amountStatus: remainingFunds } : task);
  const uniqueTasks = tasks.filter((task, index) => tasks.findIndex(item => item.sectionId === task.sectionId) === index);
  return { active, next, details, overviewStatus, tasks: uniqueTasks };
}

export function getProjectProgress({ room, domain, eventType, roomStatus, announcementState, now = Date.now() }) {
  if (!room || roomStatus?.hasLoadedRoom === false) return null;

  const application = domain.applicants.validApplicationSync(room.meta?.applicationSync) ? room.meta.applicationSync : null;
  const importedApplicantCount = application ? 0 : entries(room.meta?.importedApplicants).length;
  const participants = entries(room.participants).length;
  const savingRoster = Boolean(roomStatus?.pendingParticipantConfirmation);
  const confirmed = !savingRoster && room.meta?.participantSelectionConfirmed === true;
  const manualRoster = !application && !importedApplicantCount && participants > 0;
  const ready = confirmed || manualRoster;
  const applicationUrl = parseApplicationFormUrl(application?.formUrl);
  const count = application?.responseCount ?? (importedApplicantCount || null);
  const hasResponseCount = count != null && count !== '' && Number.isSafeInteger(Number(count)) && Number(count) >= 0;
  const applicants = hasResponseCount ? `応募 ${count}件` : '応募件数は未確認';
  const deadline = [application?.deadline, room.meta?.applicationDeadline].find(value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value));
  const todayJapan = new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const deadlinePassed = Boolean(deadline && deadline < todayJapan);

  const form = action('application-form', application ? '応募フォームを確認する' : '応募フォームを作る',
    applicationUrl ? '応募リンクをコピーできます' : application ? '応募リンクを確認できません' : manualRoster ? '回答表などから参加者を登録済み' : '応募フォーム未作成');
  const selection = action('participants', ready ? '参加者を確認する' : '応募者を確認して参加者を決める',
    savingRoster ? '参加者を共有保存中' : confirmed ? `確定 ${participants}人` : manualRoster ? `登録 ${participants}人` : application || importedApplicantCount ? `${applicants} · 参加者は未確定` : '参加者は未登録');
  const canAnnounce = !savingRoster && ready && participants > 0;
  const announcement = canAnnounce ? action('participants',
    announcementState === 'stale' ? '最新の名簿で発表文を作り直す' : announcementState ? '発表文を編集・コピー' : '発表文を作る',
    announcementState === 'stale' ? '下書きの作成後に名簿や企画情報が変わりました。' : announcementState === 'copied' ? 'この端末でコピー済み · 投稿は未確認' : '確定した名簿を使って、らくらく連絡網に載せる文面を作れます。',
    'announcement') : null;
  const car = assignment(room, domain, 'car', '車割', participants, ready);
  const team = eventType === 'hike' ? assignment(room, domain, 'team', '班割', participants, ready) : null;
  const prepared = car.done && (!team || team.done);
  const { active, next: settlement, details, overviewStatus, tasks: settlementTasks } = settlementWork(room, domain, roomStatus, eventType);
  const groups = [
    { title: '参加者を募る', status: application && deadlinePassed ? '応募締切を過ぎました' : form.status, tasks: [form] },
    { title: '参加者を決めて発表', upcoming: !ready && !savingRoster && !deadlinePassed, status: [!ready && !savingRoster ? '参加者は未確定' : selection.status, canAnnounce && announcementState === 'stale' && '発表文の更新が必要', canAnnounce && announcementState === 'copied' && '発表文コピー済み'].filter(Boolean).join(' · '), tasks: [selection, ...(announcement ? [announcement] : [])] },
    { title: '開催前の準備', upcoming: !ready, status: !ready ? (eventType === 'hike' ? '車割・班割・書類' : '車割') : prepared ? team ? '車割・班割済み · 書類は要確認' : '車割済み' : '割り当てが残っています', tasks: [car, ...(team ? [
      team,
      action('mountain-plan', '登山計画書', isToolUnderMaintenance('mountain-plan') ? '改修中' : '作成状況は未確認'),
      action('submission-documents', '書類用の引き継ぎ', isToolUnderMaintenance('submission-documents') ? '改修中' : '引き渡し状況は未確認'),
    ] : [])] },
    { title: '集金と支払い', upcoming: !ready && !active, status: ready || active ? overviewStatus : '車の費用入力から', tasks: [settlement] },
  ];

  let phase = 0;
  let next = form;
  let headline = '募集を始める';
  let summary = form.status;
  let focusSummary = application ? form.status : '';
  let explanation;
  if (!ready && savingRoster) {
    phase = 1;
    next = selection;
    headline = '参加者を保存しています';
    focusSummary = '';
    summary = selection.status;
  } else if (!ready && importedApplicantCount) {
    phase = 1;
    next = selection;
    headline = '応募者を取り込みました';
    focusSummary = applicants;
    summary = selection.status;
    explanation = '参加者はまだ確定していません。';
  } else if (!ready && application && deadlinePassed) {
    phase = 1;
    next = selection;
    headline = '応募締切を過ぎました';
    summary = selection.status;
    focusSummary = applicants;
    explanation = '参加者を決める前に、Googleフォームで受付が終了しているか、最後の回答まで届いているか確認してください。';
  } else if (!ready && applicationUrl) {
    headline = hasResponseCount && Number(count) > 0 ? applicants : '応募リンクを共有する';
    next = hasResponseCount && Number(count) > 0
      ? action('participants', '応募者を見る', selection.status)
      : action('application-form', '応募リンクをコピー', form.status, 'copy');
    summary = `${applicants} · 参加者は未確定`;
    focusSummary = '';
    explanation = next.kind === 'copy' ? 'リンクをコピーして、らくらく連絡網で参加者を募集してください。' : deadline ? '参加者はまだ確定していません。' : 'フォームの受付状況と募集締切を確認してください。';
  } else if (active || (ready && prepared)) {
    phase = 3;
    next = settlement;
    headline = settlement.done ? '精算が完了しました'
      : settlement.sectionId === 'settlement-approval' ? '集金前に費用の確認が必要です'
        : settlement.status;
    summary = settlement.status;
    focusSummary = settlement.sectionId === 'settlement-approval' && settlement.status.startsWith('費用が変更') ? settlement.status : '';
  } else if (ready) {
    phase = 2;
    next = car.done && team ? team : car;
    headline = '当日までの準備を進める';
    summary = next.status;
    focusSummary = summary;
  }

  const attentionTasks = phase === 3 ? settlementTasks : [next, ...(phase === 2 && team && !team.done && !car.done ? [team] : [])];
  return { attentionTasks, groups, phase, next, headline, summary, focusSummary, explanation, deadline, applicationUrl, linked: Boolean(application), canAnnounce, hasReadyRoster: ready, details: phase === 3 ? details : [] };
}

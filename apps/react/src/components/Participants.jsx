import ParticipantLottery from './ParticipantLottery.jsx';
import { getApplicantSource, participantIsOrganizer } from '../services/participant-lottery.js';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, ContainedList, ContainedListItem, IconButton, Search, Select, SelectItem, Tag, OverflowMenu, OverflowMenuItem, Modal, InlineNotification } from '@carbon/react';
import { Add, SettingsAdjust } from '@carbon/icons-react';
import ParticipantEditor from './ParticipantEditor.jsx';
import RegistrationModal from './RegistrationModal.jsx';
import { ExportModal, GuidanceModal } from './ProjectTools.jsx';
import { isToolUnderMaintenance } from '../services/project-workspace.js';
import InitialEmptyState from './InitialEmptyState.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import useMediaQuery from '../hooks/useMediaQuery.js';
import { applicantIdentity, classifyApplicantIdentityConflicts, hasLegacyParticipantSelectionEvidence } from '../services/applicant-identity.js';
import { applicationResponsesUrl, parseApplicationFormUrl } from '../services/form-maker-workspace.js';
import { cancelParticipantEdit } from '../services/participant-editor-session.js';

function keepConfirmationTabWithinDialog(event) {
  if (event.key !== 'Tab') return;
  const dialog = event.target.closest?.('[role="dialog"]');
  if (!dialog) return;
  const tabbable = [...dialog.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
    .filter(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
  if (!tabbable.length) return;
  const first = tabbable[0];
  const last = tabbable[tabbable.length - 1];
  if (!event.shiftKey && event.target === last) {
    event.preventDefault();
    first.focus();
  } else if (event.shiftKey && event.target === first) {
    event.preventDefault();
    last.focus();
  }
}

export default function Participants({ runtime, room, onNotice, onOpenCountOnlySettlement, onOpenApplicationForm, onCopyApplicationLink, formToolEnabled = false, openRegistrationRequestId = null, registrationMethod, onRegistrationRequestHandled, participantNavigationRequestId = 0, participantStartRef, roomStatus, eventType }) {
  const handoffToken = useSyncExternalStore(runtime.handoffCapability?.subscribe || (() => () => {}), () => runtime.handoffCapability?.getSnapshot().token ?? runtime.handoffToken ?? '');
  const isMobile = useMediaQuery('(max-width: 671px)');
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filter, setFilter] = useState({ grade: 'all', driver: 'all' });
  const [lotteryOpen, setLotteryOpen] = useState(false);
  const [identityReviewOpen, setIdentityReviewOpen] = useState(false);
  const identityReviewHeadingRef = useRef(null);
  const [registrationMode, setRegistrationMode] = useState(null);
  const [editor, setEditor] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [confirmSavedRosterOpen, setConfirmSavedRosterOpen] = useState(false);
  const [confirmSavedRosterPending, setConfirmSavedRosterPending] = useState(false);
  const [toolModal, setToolModal] = useState('');
  const [composingSearch, setComposingSearch] = useState(false);
  const [resultAnnouncement, setResultAnnouncement] = useState('');
  const [resultRevision, setResultRevision] = useState(0);
  const searchRef = useRef(null);
  const filterTriggerRef = useRef(null);
  const participantsHeadingRef = useRef(null);
  const modalLauncherRef = useRef(null);
  const registrationLauncherRef = useRef(null);
  const lastHandledRegistrationRequest = useRef(0);
  const lastHandledParticipantNavigation = useRef(0);
  const participantMenuTriggers = useRef(new Map());
  useEffect(() => {
    if (!participantNavigationRequestId || lastHandledParticipantNavigation.current === participantNavigationRequestId) return;
    lastHandledParticipantNavigation.current = participantNavigationRequestId;
    setLotteryOpen(false);
    setIdentityReviewOpen(false);
    setRegistrationMode(null);
    cancelParticipantEdit(runtime.store, editor);
    setEditor(null);
    setPendingDelete(null);
    setToolModal('');
  }, [participantNavigationRequestId, runtime, editor]);
  const resultSnapshot = useRef({ conditions: '', visibleCount: 0, total: 0 });
  const applicants = runtime.store.domain.applicants;
  const application = getApplicantSource(room, applicants);
  const publicFormUrl = parseApplicationFormUrl(application?.formUrl);
  const responsesUrl = eventType && !runtime.debugSample ? applicationResponsesUrl(application, runtime.roomId) : '';
  const responsesAction = responsesUrl ? { label: 'Googleフォームの回答を開く', href: responsesUrl } : undefined;
  const entries = applicants.applicantEntries(application);
  function formatApplicantMeta(applicant) {
    const details = applicants.applicantMeta(applicant);
    const lineDisplayName = eventType && typeof applicant.lineDisplayName === 'string' ? applicant.lineDisplayName.trim() : '';
    return lineDisplayName ? `${details} ・ LINE表示名 ${lineDisplayName}` : details;
  }
  const acceptedIds = new Set(entries.map(([key, applicant]) => applicantIdentity(room, key, applicant, applicants).id).filter(Boolean));
  const participantCount = Object.keys(room.participants).length;
  const initialEmpty = participantCount === 0 && !application;
  const noResponses = Boolean(application && participantCount === 0 && entries.length === 0);
  const importResponses = { label: '回答表から登録', onClick: event => openRegistration(event.currentTarget, 'spreadsheet') };
  const responseCount = Number.isFinite(Number(application?.responseCount)) && application?.responseCount !== null && application?.responseCount !== undefined
    ? Math.max(0, Number(application.responseCount))
    : null;
  const applicantCountIsUnknown = responseCount === null && entries.length === 0;
  const applicantCountToShow = responseCount === null ? entries.length : Math.max(entries.length, responseCount);
  const identityRows = entries.map(([responseKey, person]) => ({
    key: `a:${responseKey}`, responseKey, id: applicantIdentity(room, responseKey, person, applicants).id, person,
  }));
  const manualIdentityRows = Object.entries(room.participants || {}).filter(([id]) => !acceptedIds.has(id)).map(([id, person]) => ({ key: `p:${id}`, id, person }));
  const identityConflicts = classifyApplicantIdentityConflicts(identityRows, manualIdentityRows);
  const conflictTagsByRowKey = new Map();
  for (const conflict of identityConflicts.conflicts) {
    const label = conflict.type === 'participant-id' ? '対応重複' : '同名';
    for (const row of conflict.rows) {
      const labels = conflictTagsByRowKey.get(row.key) || new Set();
      labels.add(label);
      conflictTagsByRowKey.set(row.key, labels);
    }
  }
  const needsIdentityReview = identityConflicts.conflicts.length > 0;
  function startLottery() {
    if (needsIdentityReview) {
      setIdentityReviewOpen(true);
      window.requestAnimationFrame(() => identityReviewHeadingRef.current?.focus());
      return;
    }
    setLotteryOpen(true);
  }
  const rows = [
    ...entries.map(([key, applicant]) => {
      const id = applicantIdentity(room, key, applicant, applicants).id;
      return { key: `a:${key}`, responseKey: key, id, person: applicant, driver: applicant.canDrive, assignedDriver: !!(room.participants[id] && room.allocations.car.placements[id]?.driver), identityConflictTags: [...(conflictTagsByRowKey.get(`a:${key}`) || [])], detail: formatApplicantMeta(applicant) };
    }),
    ...manualIdentityRows.sort((a, b) => a.person.name.localeCompare(b.person.name, 'ja')).map(({ key, id, person }) => ({ key, id, person, driver: room.allocations.car.placements[id]?.driver, assignedDriver: !!room.allocations.car.placements[id]?.driver, identityConflictTags: [...(conflictTagsByRowKey.get(key) || [])], detail: applicants.participantMeta(person) })),
  ];
  const hasLegacyConfirmedApplicant = application
    && hasLegacyParticipantSelectionEvidence(room)
    && rows.some(row => row.responseKey && row.id);
  const participantConfirmationPending = confirmSavedRosterPending || roomStatus?.pendingParticipantConfirmation === true;
  const confirmed = application && !participantConfirmationPending && (room.meta?.participantSelectionConfirmed === true || hasLegacyConfirmedApplicant);
  const rosterRows = confirmed ? rows.filter(row => row.id) : rows;
  const visible = rosterRows.filter(row => row.person.name.includes(search.trim())
    && (filter.grade === 'all' || String(row.person.grade) === filter.grade)
    && (filter.driver === 'all' || !!row.driver === (filter.driver === 'driver')));
  const hasApplicantRows = rows.some(row => row.responseKey);
  const activeFilters = [
    ...(search.trim() ? [`検索: ${search.trim()}`] : []),
    ...(filter.grade !== 'all' ? [`学年: ${filter.grade}年`] : []),
    ...(filter.driver !== 'all' ? [`${hasApplicantRows ? '車出し' : '運転手'}: ${filter.driver === 'driver' ? (hasApplicantRows ? 'あり' : '運転手') : (hasApplicantRows ? 'なし' : '運転手以外')}`] : []),
  ];
  const announceConditions = activeFilters.length ? activeFilters.join('、') : 'すべての参加者';
  resultSnapshot.current = { conditions: announceConditions, visibleCount: visible.length, total: rosterRows.length };
  useEffect(() => {
    if (!resultRevision || composingSearch) return undefined;
    const timer = window.setTimeout(() => {
      const latest = resultSnapshot.current;
      setResultAnnouncement(`${latest.conditions}。${latest.total}人中${latest.visibleCount}人を表示しています。`);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [resultRevision, composingSearch]);
  useEffect(() => {
    if (!openRegistrationRequestId || openRegistrationRequestId <= lastHandledRegistrationRequest.current) return;
    lastHandledRegistrationRequest.current = openRegistrationRequestId;
    if (!application) {
      registrationLauncherRef.current = participantStartRef?.current || participantsHeadingRef.current;
      setRegistrationMode(registrationMethod === 'spreadsheet' ? 'spreadsheet' : 'manual');
    }
    onRegistrationRequestHandled?.(openRegistrationRequestId);
  }, [openRegistrationRequestId, onRegistrationRequestHandled, application, participantStartRef, registrationMethod]);
  function openRegistration(launcher = participantStartRef?.current, method = 'manual') {
    registrationLauncherRef.current = launcher || participantsHeadingRef.current;
    setRegistrationMode(method);
  }
  function closeRegistration(saved = false) {
    setRegistrationMode(null);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const candidates = saved
          ? [participantsHeadingRef.current]
          : [participantStartRef?.current, registrationLauncherRef.current, participantsHeadingRef.current];
        const target = candidates.find(element => element?.isConnected && element.getClientRects().length > 0);
        target?.focus();
      });
    });
  }
  function focusAfterClose(target) {
    window.requestAnimationFrame(() => {
      if (target?.isConnected) target.focus();
      else participantsHeadingRef.current?.focus();
    });
  }
  function closeDeleteConfirmation() {
    setPendingDelete(null);
    focusAfterClose(modalLauncherRef.current);
  }
  function clearFilters() {
    const returnToSearch = !!search.trim();
    setSearch('');
    setFilter({ grade: 'all', driver: 'all' });
    setResultRevision(value => value + 1);
    window.requestAnimationFrame(() => (returnToSearch ? searchRef : filterTriggerRef).current?.focus());
  }
  function edit(id, launcher) {
    modalLauncherRef.current = launcher || participantMenuTriggers.current.get(id);
    const session = runtime.store.beginEdit({ kind: 'participant-edit', participantId: id });
    const row = rows.find(item => item.id === id);
    session.draft.participants[id].isOrganizer = participantIsOrganizer(room, id, row?.person);
    setEditor(session);
  }
  function remove() {
    try { modalLauncherRef.current = participantsHeadingRef.current; runtime.store.command('deleteParticipant', { id: pendingDelete.id }); onNotice('参加者を削除しました。'); closeDeleteConfirmation(); }
    catch (error) { onNotice(error.message); }
  }
  if (lotteryOpen && application) return <ParticipantLottery runtime={runtime} room={room} onNotice={onNotice} onClose={() => { setLotteryOpen(false); window.requestAnimationFrame(() => participantsHeadingRef.current?.focus()); }} />;
  return <section className="participants-page" aria-label="参加者">
    {eventType && initialEmpty ? <InitialEmptyState
      headingId="participants-initial-heading"
      title="参加者を集める"
      description={formToolEnabled ? '応募フォームを作り、らくらく連絡網でリンクを共有します。別のフォームで募集した場合は、回答表から取り込めます。' : 'お手元の回答表を貼り付けるか、参加者の名前を入力してください。'}
      primaryAction={formToolEnabled ? { label: '応募フォームを作成', onClick: onOpenApplicationForm } : { ...importResponses, buttonRef: participantStartRef }}
      alternateAction={formToolEnabled ? { ...importResponses, buttonRef: participantStartRef } : { label: '名前を入力', onClick: event => openRegistration(event.currentTarget) }}
      roomStatus={roomStatus}
    /> : eventType && noResponses ? <InitialEmptyState
      headingId="participants-initial-heading"
      title={responseCount > 0 ? '応募者を読み込んでいます' : responseCount === null ? '応募者数を確認できません' : publicFormUrl ? '応募リンクを共有する' : '応募リンクを確認する'}
      description={responseCount > 0 ? 'Googleフォームの回答が届いています。名簿を読み込んでいます。' : publicFormUrl ? '応募リンクをコピーして、らくらく連絡網の募集文に貼り付けてください。' : 'フォームは連携済みです。フォームメーカーの作成結果で応募リンクを確認してください。'}
      primaryAction={publicFormUrl && !(responseCount > 0) ? { label: '応募リンクをコピー', onClick: onCopyApplicationLink } : { label: '応募フォームを開く', onClick: onOpenApplicationForm }}
      alternateAction={responsesAction}
      roomStatus={roomStatus}
    /> : initialEmpty ? <InitialEmptyState headingId="participants-initial-heading" title="参加者が登録されていません" description={formToolEnabled ? '応募フォームを作成するか、参加者を手動で追加できます。' : '名前を登録すると、車割・班割・精算に使えます。'} primaryAction={formToolEnabled ? { label: '応募フォームを作成', onClick: onOpenApplicationForm } : { label: '参加者を追加', buttonRef: participantStartRef, onClick: event => openRegistration(event.currentTarget) }} alternateAction={formToolEnabled ? { label: '参加者を手動で追加', buttonRef: participantStartRef, onClick: event => openRegistration(event.currentTarget) } : { label: '人数だけで精算', onClick: onOpenCountOnlySettlement }} tertiaryAction={formToolEnabled ? { label: '人数だけで精算', onClick: onOpenCountOnlySettlement } : undefined} roomStatus={roomStatus} />
      : noResponses ? <InitialEmptyState headingId="participants-initial-heading" title={responseCount === null ? '応募者数を確認できません' : responseCount > 0 ? '応募者を読み込んでいます' : '応募フォームへの回答はまだありません'} description={responseCount === null ? '回答状況は未確認です。フォーム連携の状態を確認してください。' : responseCount > 0 ? 'フォームの回答を参加者タブに反映しています。' : publicFormUrl ? '応募リンクをコピーして、らくらく連絡網の募集文に貼り付けてください。' : '応募フォームは連携済みですが、応募リンクを確認できません。'} primaryAction={publicFormUrl ? { label: '応募リンクをコピー', onClick: onCopyApplicationLink } : { label: '参加者を追加', buttonRef: participantStartRef, onClick: event => openRegistration(event.currentTarget) }} alternateAction={publicFormUrl ? { label: '参加者を追加', buttonRef: participantStartRef, onClick: event => openRegistration(event.currentTarget) } : undefined} roomStatus={roomStatus} /> : <>
    <SectionHeading className="section-heading" id="participants-heading" ref={participantsHeadingRef} titleTabIndex={-1}
      title={application ? <>{applicantCountIsUnknown ? '応募者数は未確認' : `応募者 ${applicantCountToShow}人`}　参加者 <span>{participantCount}人</span></> : <>参加者 {participantCount}人</>}
      actions={<div className="inline-actions participant-heading-actions">
        {responsesAction && <Button kind="ghost" size="sm" href={responsesAction.href} target="_blank" rel="noopener noreferrer">{responsesAction.label}</Button>}
        {confirmed && <Tag type="green" size="sm">確定済み</Tag>}
        {application && room.meta?.participantSelectionConfirmed === undefined && participantCount > 0 && <Button kind="ghost" size="sm" disabled={participantConfirmationPending} onClick={() => setConfirmSavedRosterOpen(true)}>{participantConfirmationPending ? '名簿を保存中…' : '現在の名簿を確認'}</Button>}
        {application && !confirmed && <Button kind="ghost" size="sm" onClick={startLottery}>{needsIdentityReview ? '抽選前に応募者を確認' : '参加者を抽選'}</Button>}
        <Button kind="tertiary" size="sm" onClick={event => openRegistration(event.currentTarget)}>参加者を追加</Button>
      </div>} />
      <div className="participant-toolbar"><Search ref={searchRef} id="participant-search" labelText="名前を検索" placeholder="名前を検索" value={search} onCompositionStart={() => setComposingSearch(true)} onCompositionEnd={() => setComposingSearch(false)} onChange={event => { setSearch(event.target.value); setResultRevision(value => value + 1); }} closeButtonLabelText="検索語を消去" />
        <IconButton ref={filterTriggerRef} kind="ghost" label="絞り込み" aria-expanded={filtersOpen} aria-controls="participant-filter-panel" onClick={() => setFiltersOpen(value => !value)}><SettingsAdjust /></IconButton>
      </div>
      {activeFilters.length > 0 && <div className="participant-filter-summary"><span>絞り込み中: {activeFilters.join('、')}</span><Button kind="ghost" size="sm" onClick={clearFilters}>絞り込みを解除</Button></div>}
      <p className="participant-results-status" role="status" aria-live="polite" aria-atomic="true">{resultAnnouncement}</p>
      {application && responseCount !== null && responseCount > entries.length && <InlineNotification kind="info" lowContrast hideCloseButton title="応募者を読み込んでいます" subtitle={`${responseCount}件の回答があります。名簿への反映を確認してください。`} />}
      {application && room.meta?.participantSelectionConfirmed === undefined && participantCount > 0 && <InlineNotification kind="warning" lowContrast hideCloseButton title="旧形式の企画では確定状態を判別できません" subtitle="保存済みの参加者を見直し、現在の名簿として確定できます。読み込みだけで参加者・車割・班割・精算は変更されません。" />}
      {participantConfirmationPending && <InlineNotification kind="info" lowContrast hideCloseButton title="参加者の確定を保存しています" subtitle="共有保存が完了するまで、確定済みの表示や発表文・書類作成用の引き継ぎデータは利用できません。" />}
      {needsIdentityReview && <InlineNotification kind="warning" lowContrast hideCloseButton title={identityConflicts.conflicts.some(conflict => conflict.type === 'participant-id') ? '応募者が同じ参加者に結び付いています' : identityConflicts.conflicts.some(conflict => conflict.rows.some(row => row.kind === 'participant')) ? '同じ氏名の応募者と参加者がいます' : '同じ氏名の応募者がいます'} subtitle={`抽選前に、確認が必要な${identityConflicts.conflicts.length}件を見比べてください。`} />}
      {identityReviewOpen && needsIdentityReview && <section className="form-stack" aria-labelledby="identity-review-heading">
        <SectionHeading ref={identityReviewHeadingRef} titleTabIndex={-1} id="identity-review-heading" title="抽選前の確認" actions={<Button kind="ghost" size="sm" onClick={() => {
          setIdentityReviewOpen(false);
          window.requestAnimationFrame(() => participantsHeadingRef.current?.focus());
        }}>確認を閉じる</Button>} />
        {identityConflicts.conflicts.some(conflict => conflict.type === 'name') && <p>同じ氏名の別人は、登録済みの氏名か応募フォームの回答を修正し、区別できる名前にしてください。</p>}
        {identityConflicts.conflicts.some(conflict => conflict.type === 'participant-id') && <p>同じ参加者に結び付いた回答は、氏名を変えても対応は変わりません。この画面では結び付けを変更できません。</p>}
        {room.meta?.participantSelectionConfirmed === undefined && participantCount > 0 && <p>保存済みの参加者で進める場合は「現在の名簿を確認」を選んでください。</p>}
        {identityConflicts.conflicts.map(conflict => <ContainedList key={`${conflict.type}:${conflict.participantId || conflict.nameKey}`} label={conflict.type === 'participant-id' ? '同じ参加者に結び付いた回答' : conflict.rows[0].person.name} kind="on-page">
          {conflict.rows.map(row => <ContainedListItem key={row.key} action={row.kind === 'participant' && <Button kind="ghost" size="sm" aria-label={`${row.person.name}の登録内容を編集`} onClick={event => edit(row.id, event.currentTarget)}>編集</Button>}>
            <strong>{row.kind === 'applicant' ? '応募フォームの回答' : '登録済みの参加者'}</strong>
            <div>{row.person.name} · {row.kind === 'applicant' ? formatApplicantMeta(row.person) : [applicants.participantMeta(row.person), room.allocations.car.placements[row.id]?.driver && '運転手'].filter(Boolean).join(' · ') || '詳細なし'}</div>
          </ContainedListItem>)}
        </ContainedList>)}
      </section>}
      <div id="participant-filter-panel" className="form-grid filter-panel" hidden={!filtersOpen}>{[ ['grade', '学年', [['all', 'すべて'], ...[1, 2, 3, 4].map(n => [String(n), `${n}年`])]], ['driver', hasApplicantRows ? '車出し' : '運転手', [['all', 'すべて'], ['driver', hasApplicantRows ? 'あり' : '運転手'], ['no-driver', hasApplicantRows ? 'なし' : '運転手以外']]]].map(([key, label, options]) => <Select key={key} id={`participant-filter-${key}`} labelText={label} value={filter[key]} onChange={event => { setFilter(current => ({ ...current, [key]: event.target.value })); setResultRevision(value => value + 1); }}>{options.map(([value, text]) => <SelectItem key={value} value={value} text={text} />)}</Select>)}
        {hasApplicantRows && filter.driver !== 'all' && <p className="participant-filter-help">応募者は車出しの回答、手入力の参加者は運転手設定で絞り込みます。</p>}
      </div>
      {!!rows.length && <ContainedList className="participant-list" label="参加者一覧" size="lg">{visible.map(row => <ContainedListItem className="participant-row" key={row.key} action={row.id ? <div className="participant-row-actions"><OverflowMenu ref={node => { if (node) participantMenuTriggers.current.set(row.id, node); }} ariaLabel={`${row.person.name}の操作`} iconDescription={`${row.person.name}の操作`} size={isMobile ? 'lg' : 'sm'} flipped><OverflowMenuItem itemText="編集" onClick={event => edit(row.id, participantMenuTriggers.current.get(row.id), event)} /><OverflowMenuItem hasDivider itemText="削除" isDelete onClick={() => { modalLauncherRef.current = participantMenuTriggers.current.get(row.id); setPendingDelete({ id: row.id, name: row.person.name, confirmationText: `${row.person.name}を参加者から削除します。車割・班割の配置と、この人に紐づく精算情報が変わります.${['car', 'team'].flatMap(type => { const projection = runtime.store.domain.canonical.projectAllocation(room, type); return Object.values(room.allocations[type].groups).filter(group => group.ownerId === row.id).map(group => { const groupName = projection.cars.find(car => car.groupId === group.id)?.groupDisplayName || (type === 'car' ? '車' : '班'); const count = Object.values(room.allocations[type].placements).filter(placement => placement.kind === 'member' && placement.groupId === group.id).length; return ` ${groupName}も削除され、同じ${type === 'car' ? '車' : '班'}の${count}人は未割り当てに戻ります。`; }); }).join('')}` }); }} /></OverflowMenu></div> : null}>
        <div className="participant-row-copy"><div className="participant-row-title"><span>{row.person.name}</span>{row.identityConflictTags?.map(label => <Tag key={label} type="red" size="sm">{label}</Tag>)}{participantIsOrganizer(room, row.id, row.person) && <Tag type="gray" size="sm">企画者</Tag>}{row.assignedDriver && <Tag type="gray" size="sm">運転手</Tag>}</div><span className="row-detail">{row.detail}</span></div>
      </ContainedListItem>)}</ContainedList>}
      {!rows.length && <div className="participants-empty-state">
        <p className="empty-state">参加者はまだ登録されていません。</p>
        {participantCount === 0 && !application && <Button kind="ghost" onClick={onOpenCountOnlySettlement}>人数だけで精算</Button>}
      </div>}
      {!!rows.length && !visible.length && <p className="empty-state">{search.trim() ? `「${search.trim()}」に一致する人はいません。` : activeFilters.length ? '絞り込み条件に一致する人はいません。' : confirmed ? '参加者は0人で確定しています。' : '参加者候補はいません。'}</p>}
    {application && confirmed && <section className="participants-post-confirm" aria-labelledby="participants-post-confirm-title">
      <h2 id="participants-post-confirm-title">名簿を出力</h2>
      <div className="participants-post-confirm__actions">
        <div className="participants-post-confirm__item"><div><h3>参加者を変更</h3><p>応募者からもう一度参加者を選びます。</p></div><Button kind="ghost" onClick={startLottery}>{needsIdentityReview ? '抽選前に応募者を確認' : 'もう一度抽選'}</Button></div>
        <div className="participants-post-confirm__item"><div><h3>参加者発表</h3><p>発表文を確認してコピーし、らくらく連絡網に投稿します。</p></div><Button kind="ghost" onClick={event => { modalLauncherRef.current = event.currentTarget; setToolModal('guidance'); }}>発表文を作成</Button></div>
        {!runtime.store.domain.applicants.validApplicationSync(room.meta?.applicationSync) ? null : room.meta?.participantSelectionMode === 'saved-roster'
          ? <div className="participants-post-confirm__item"><div><h3>手元の名簿をCSVで保存</h3><p>保存済みの参加者を、この端末に学籍番号なしで保存します。</p></div><Button kind="ghost" onClick={() => setToolModal('export')}>手元の名簿をCSVで保存</Button></div>
          : isToolUnderMaintenance('submission-documents')
            ? <div className="participants-post-confirm__item"><div><h3>書類用の引き継ぎ</h3><p>改修中です。</p></div></div>
            : <div className="participants-post-confirm__item"><div><h3>書類用の引き継ぎ</h3><p>学務提出書類作成ツールで読み込むデータを、書類を担当する幹部に渡します。</p>{!handoffToken && <p className="participants-post-confirm__reason">フォームメーカーの作成結果から「企画ツールを開く」を選んでください。</p>}</div><Button kind="ghost" disabled={!handoffToken} onClick={() => setToolModal('export')}>引き継ぎデータを作成</Button></div>}
      </div>
    </section>}
    </>}
    {registrationMode && <RegistrationModal eventType={eventType} initialMethod={registrationMode} runtime={runtime} room={room} launcherButtonRef={registrationLauncherRef} onClose={closeRegistration} onNotice={onNotice} />}
    {editor && <ParticipantEditor runtime={runtime} session={editor} launcherButtonRef={modalLauncherRef} onClose={() => { const launcher = modalLauncherRef.current; setEditor(null); focusAfterClose(launcher); }} onNotice={onNotice} />}
    {pendingDelete && <Modal className="app-modal" open danger size="xs" closeButtonLabel="閉じる" launcherButtonRef={modalLauncherRef} modalHeading="参加者を削除しますか？" primaryButtonText="参加者を削除" secondaryButtonText="キャンセル" onKeyDownCapture={keepConfirmationTabWithinDialog} onRequestSubmit={remove} onRequestClose={closeDeleteConfirmation}><p>{pendingDelete.confirmationText}</p></Modal>}
    {confirmSavedRosterOpen && <Modal className="app-modal" open size="sm" closeButtonLabel="閉じる" modalHeading="保存済みの参加者を確認" primaryButtonText={confirmSavedRosterPending ? '保存中…' : 'この名簿を確定'} primaryButtonDisabled={confirmSavedRosterPending} secondaryButtonText="戻る" onRequestSubmit={async () => {
      if (confirmSavedRosterPending) return;
      setConfirmSavedRosterPending(true);
      try {
        const intent = runtime.store.command('confirmSavedRoster');
        const accepted = intent ? await runtime.sync.waitForIntent?.(intent.sequence) : false;
        if (!accepted) throw new Error(runtime.sync.getSnapshot().message || '名簿を共有保存できませんでした。画面を開き直してください。');
        setConfirmSavedRosterOpen(false);
        setConfirmSavedRosterPending(false);
        onNotice('保存済みの参加者を確定しました。');
        window.requestAnimationFrame(() => participantsHeadingRef.current?.focus());
      } catch (error) {
        setConfirmSavedRosterOpen(false);
        setConfirmSavedRosterPending(false);
        onNotice(error.message);
      }
    }} onRequestClose={() => setConfirmSavedRosterOpen(false)}><div className="form-stack"><InlineNotification kind="warning" title="旧形式の企画です" subtitle="応募者と参加者の対応が、確定操作で保存されたのか名簿を開いた際に推定されたのかを区別できません。" hideCloseButton lowContrast /><p>保存済みの参加者を現在の名簿として確定します。共有保存の完了後に発表文とCSVを利用できます。参加者、車割、班割、精算は変更しません。応募回答の学籍番号は照合しません。</p>{confirmSavedRosterPending && <p role="status">共有保存を確認しています…</p>}</div></Modal>}
    {toolModal === 'guidance' && <GuidanceModal eventType={eventType} runtime={runtime} room={room} onNotice={onNotice} onClose={() => { setToolModal(''); focusAfterClose(modalLauncherRef.current); }} />}
    {toolModal === 'export' && <ExportModal runtime={runtime} room={room} onNotice={onNotice} onClose={() => setToolModal('')} />}
  </section>;
}

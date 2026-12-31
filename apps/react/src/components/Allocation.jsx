import { useEffect, useRef, useState } from 'react';
import { Button, IconButton, Modal, Select, SelectItem, NumberInput, InlineNotification, Tag, OverflowMenu, OverflowMenuItem, ContainedList, ContainedListItem } from '@carbon/react';
import { Add, Shuffle, ChevronDown, ChevronUp, Flag, WarningAltFilled } from '@carbon/icons-react';
import ParticipantEditor from './ParticipantEditor.jsx';
import useMediaQuery from '../hooks/useMediaQuery.js';
import InitialEmptyState from './InitialEmptyState.jsx';
import { getCapacitySummary, toStoredCapacity } from './allocation-capacity.js';

function GroupEditor({ runtime, room, type, group, onClose, onNotice, launcherButtonRef }) {
  const allocation = room.allocations[type];
  const candidates = Object.entries(allocation.placements).filter(([, p]) => p.kind === 'waiting').map(([id]) => room.participants[id]);
  const [ownerId, setOwnerId] = useState(group?.ownerId || candidates[0]?.id || '');
  const initialCapacity = group ? group.capacity + (type === 'car' ? 1 : 0) : (type === 'team' ? 6 : 4);
  const [capacity, setCapacity] = useState(initialCapacity);
  const [error, setError] = useState('');
  const label = type === 'team' ? '班' : '車';
  const minimum = type === 'team' ? 1 : 2;
  const maximum = 100;
  const currentOccupancy = group ? Object.values(allocation.placements).filter(placement => placement.kind === 'member' && placement.groupId === group.id).length : 0;
  const numericCapacity = capacity === '' ? NaN : Number(capacity);
  const capacityUnchanged = !!group && numericCapacity === initialCapacity;
  const willUnassignMembers = !!group && Number.isInteger(numericCapacity) && numericCapacity < currentOccupancy;
  function save() {
    if (!Number.isFinite(numericCapacity) || !Number.isInteger(numericCapacity) || (!capacityUnchanged && (numericCapacity < minimum || numericCapacity > maximum))) {
      setError(`${minimum}〜${maximum}人の整数で入力してください。`); return;
    }
    if (!ownerId) { setError(`参加者を選択してから${label}を追加してください。`); return; }
    if (capacityUnchanged) { onClose(); return; }
    try {
      const storedCapacity = toStoredCapacity(type, numericCapacity);
      runtime.store.command(group ? 'capacity' : 'createGroup', group ? { type, groupId: group.id, capacity: storedCapacity } : { type, ownerId, capacity: storedCapacity });
      onNotice(group ? '定員を更新しました。' : `${label}を追加しました。`); onClose();
    } catch (caught) { setError(caught.message); }
  }
  return <Modal className="app-modal" open size="xs" modalHeading={group ? '定員を変更' : `${label}を追加`} closeButtonLabel="閉じる" primaryButtonText={group ? '定員を保存' : (type === 'team' ? '班を追加' : '車を追加')} secondaryButtonText="キャンセル" onRequestSubmit={save} onRequestClose={onClose} preventCloseOnClickOutside launcherButtonRef={launcherButtonRef} selectorPrimaryFocus={group ? '#group-capacity' : '#group-owner'}>
    <div className="form-stack">
      {error && <InlineNotification kind="error" title={error} hideCloseButton lowContrast />}
      {!group && <Select id="group-owner" labelText={type === 'team' ? '班長' : '運転手'} value={ownerId} onChange={event => setOwnerId(event.target.value)}>{candidates.map(person => <SelectItem key={person.id} value={person.id} text={person.name} />)}</Select>}
      <NumberInput id="group-capacity" label={type === 'team' ? '定員（班長を含む）' : '定員（運転手を含む）'} translateWithId={messageId => messageId === 'increment.number' ? '定員を増やす' : '定員を減らす'} min={minimum} max={maximum} allowEmpty value={capacity} invalid={!!error} invalidText={error || `${minimum}〜${maximum}人の整数で入力してください。`} helperText={willUnassignMembers ? '定員を減らすと、入りきらない人は未割り当てに戻ります。' : undefined} onChange={(_, { value }) => { setCapacity(value); setError(''); }} />
    </div>
  </Modal>;
}

export default function Allocation({ runtime, room, type, onNotice, onParticipants, roomStatus, eventType, onChooseParticipants }) {
  const isMobile = useMediaQuery('(max-width: 671px)');
  const [editor, setEditor] = useState(null);
  const [groupEditor, setGroupEditor] = useState(null);
  const firstGroupRef = useRef(null);
  const [capacityGroupChoices, setCapacityGroupChoices] = useState(null);
  const [capacityGroupId, setCapacityGroupId] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [moveEditor, setMoveEditor] = useState(null);
  const [moveTarget, setMoveTarget] = useState('');
  const [openCandidates, setOpenCandidates] = useState({});
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [localWarning, setLocalWarning] = useState('');
  const personMenus = useRef(new Map());
  const waitingSectionRef = useRef(null);
  const nextPersonButtonRef = useRef(null);
  const pendingDestinationFocus = useRef(null);
  const seatButtons = useRef(new Map());
  const candidateButtons = useRef(new Map());
  const menuKeyHandlers = useRef(new Map());
  const escapeClosedMenus = useRef(new Set());
  const randomizationButtonRef = useRef(null);
  const projection = runtime.store.domain.canonical.projectAllocation(room, type);
  const groupLabel = type === 'team' ? '班' : '車';
  const roleLabel = type === 'team' ? '班長' : '運転手';
  const hasExistingPassengerAssignments = projection.cars.some(car => car.members.length > 0);
  const overcapacityGroups = projection.cars.filter(car => {
    const group = room.allocations[type].groups[car.groupId];
    return getCapacitySummary(type, group.capacity, car.members.length).overCapacity;
  });
  const count = Object.keys(room.participants).length;
  const hasFormApplication = runtime.store.domain.applicants.validApplicationSync(room.meta?.applicationSync);
  function execute(command, args) {
    try { const result = runtime.store.command(command, args); return result !== null; }
    catch (error) { onNotice(error.message); return false; }
  }
  function closeConfirmation() {
    const restoreRandomizationFocus = confirmation?.kind === 'randomization';
    setConfirmation(null);
    if (restoreRandomizationFocus) setTimeout(() => randomizationButtonRef.current?.focus(), 250);
  }
  function openMoveEditor(id, fromWaiting = false, launcherRef = null) {
    const currentGroupId = room.allocations[type].placements[id]?.groupId || '';
    const targets = projection.cars.filter(car => car.participantId !== id && car.groupId !== currentGroupId).map(car => {
      const group = room.allocations[type].groups[car.groupId];
      const summary = getCapacitySummary(type, group.capacity, car.members.length);
      return { ...car, ...summary, hasCapacity: summary.remaining > 0 };
    });
    if (!targets.length) { onNotice(`移動できる${groupLabel}がありません。定員と空きを確認してください。` ); return; }
    setMoveTarget((targets.find(car => car.hasCapacity) || targets[0]).groupId);
    const sourceGroup = Object.values(room.allocations[type].groups).find(group => group.ownerId === id);
    const sourceGroupDisplayName = projection.cars.find(car => car.groupId === sourceGroup?.id)?.groupDisplayName || `${groupLabel}`;
    const sourceHasOtherMembers = sourceGroup && Object.entries(room.allocations[type].placements).some(([participantId, placement]) => participantId !== id && placement.kind === 'member' && placement.groupId === sourceGroup.id);
    setMoveEditor({ id, targets, fromWaiting, launcherRef, sourceGroupWillBeRemoved: !!sourceGroup && !sourceHasOtherMembers, sourceGroupDisplayName });
  }
  function openCapacityEditor() {
    const groups = projection.cars.map(car => ({ group: room.allocations[type].groups[car.groupId], name: car.groupDisplayName }));
    if (groups.length === 1) {
      setGroupEditor({ group: groups[0].group });
      return;
    }
    setCapacityGroupId(groups[0]?.group.id || '');
    setCapacityGroupChoices(groups);
  }
  function focusAfterCandidateAdd(groupId, participantId, remaining) {
    setTimeout(() => {
      const next = remaining[0]?.participantId;
      if (next && candidateButtons.current.has(`${groupId}:${next}`)) candidateButtons.current.get(`${groupId}:${next}`).focus();
      else if (seatButtons.current.has(groupId)) seatButtons.current.get(groupId).focus();
      else document.getElementById(`${groupId}-heading`)?.focus();
    }, 0);
  }
  useEffect(() => {
    if (moveEditor || !pendingDestinationFocus.current) return undefined;
    const groupId = pendingDestinationFocus.current;
    const frame = requestAnimationFrame(() => {
      document.getElementById(`${groupId}-heading`)?.focus();
      pendingDestinationFocus.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [moveEditor, room]);
  function edit(id) { setEditor(runtime.store.beginEdit({ kind: 'participant-edit', participantId: id })); }
  useEffect(() => () => {
    for (const handler of menuKeyHandlers.current.values()) document.removeEventListener('keydown', handler, true);
  }, []);
  function trackMenuKeys(id) {
    const handler = event => { if (event.key === 'Escape') escapeClosedMenus.current.add(id); };
    menuKeyHandlers.current.set(id, handler);
    document.addEventListener('keydown', handler, true);
  }
  function closeMenu(id) {
    const handler = menuKeyHandlers.current.get(id);
    if (handler) document.removeEventListener('keydown', handler, true);
    menuKeyHandlers.current.delete(id);
    if (!escapeClosedMenus.current.delete(id)) return;
    setTimeout(() => {
      if (document.activeElement === document.body || !document.activeElement) personMenus.current.get(id)?.focus();
    }, 0);
  }
  function personRow(person, inWaiting = false) {
    const id = person.participantId || person.id;
    const record = room.participants[id];
    if (!record) return null;
    const anchoredGroup = Object.values(room.allocations[type].groups).find(group => group.ownerId === id);
    const anchorHasOtherMembers = anchoredGroup && Object.entries(room.allocations[type].placements).some(([participantId, placement]) => participantId !== id && placement.kind === 'member' && placement.groupId === anchoredGroup.id);
    function returnToWaiting() {
      const action = () => { if (execute('move', { id, type })) onNotice(`${record.name}を未割り当てに戻しました。`); };
      if (anchoredGroup && !anchorHasOtherMembers) {
        setConfirmation({ title: `${groupLabel}を削除して未割り当てに戻しますか？`, body: `${record.name}を未割り当てに戻すと、この${groupLabel}も削除されます。`, action, button: '戻す' });
      } else action();
    }
    return <ContainedListItem key={id} className="allocation-person-row" action={<div className="person-actions">
      <OverflowMenu ref={node => node ? personMenus.current.set(id, node) : personMenus.current.delete(id)} onOpen={() => trackMenuKeys(id)} onClose={() => closeMenu(id)} ariaLabel={`${record.name}の操作`} iconDescription={`${record.name}の操作`} size="lg" flipped>
        <OverflowMenuItem itemText="参加者情報を編集" onClick={() => edit(id)} />
        <OverflowMenuItem itemText={record.locked ? '固定を解除' : '配置を固定'} onClick={() => execute('editParticipant', { id, changes: { locked: !record.locked } })} />
        <OverflowMenuItem itemText={person.driver ? `${roleLabel}を解除` : `${roleLabel}にする`} onClick={() => execute('role', { id, type, driver: !person.driver })} />
        {!inWaiting && <OverflowMenuItem itemText={`別の${groupLabel}へ移動`} onClick={() => openMoveEditor(id)} />}
        <OverflowMenuItem itemText={inWaiting ? '参加者を削除' : '未割り当てに戻す'} hasDivider isDelete={inWaiting} onClick={() => inWaiting ? setConfirmation({ title: '参加者を削除しますか？', body: `${record.name}を参加者から削除します。車割・班割の配置と、この人に紐づく精算情報が変わります。`, action: () => execute('deleteParticipant', { id }), button: '参加者を削除', danger: true }) : returnToWaiting()} />
      </OverflowMenu>
    </div>}>
      <div className="person-summary"><span className="person-identity"><span className="person-name">{record.name}</span><span className="person-tags">{record.flag && record.flag !== 'none' && <Flag className={`person-flag flag-${record.flag}`} aria-label={`${({ blue: '青', purple: '紫', yellow: '黄', red: '赤' }[record.flag] || '色')}の目印`} />}{person.driver && <Tag type="gray" size="sm">{roleLabel}</Tag>}{record.locked && <Tag className="person-fixed-tag" type="gray" size="sm">固定</Tag>}</span></span>{record.grade > 0 && <span className="person-grade">{record.grade}年</span>}</div>
      {record.memo && <p className="person-memo">{record.memo}</p>}
    </ContainedListItem>;
  }
  if (!count && eventType) return <section className="allocation-page"><InitialEmptyState
    headingId={`${type}-initial-heading`}
    title="参加者を決める"
    description={type === 'team' ? '参加者を決めてから、班長と定員を設定します。' : '参加者を決めてから、運転手と乗車定員を設定します。'}
    primaryAction={{ label: '参加者を開く', onClick: onChooseParticipants }}
    roomStatus={roomStatus}
  /></section>;
  if (!count) return <section className="allocation-page"><InitialEmptyState headingId={`${type}-initial-heading`} title={type === 'car' ? '車割' : '班割'} description={hasFormApplication ? '参加者を選んでください。' : '参加者を追加すると、割り当てを設定できます。'} primaryAction={{ label: hasFormApplication ? '参加者タブへ' : '参加者を追加', onClick: onParticipants }} roomStatus={roomStatus} /></section>;
  if (eventType && projection.cars.length === 0) return <section className="allocation-page">
    <InitialEmptyState headingId={`${type}-initial-heading`}
      title={type === 'team' ? '最初の班を作る' : '最初の車を登録する'}
      description={type === 'team' ? '班長と、班長を含む定員を決めます。' : '運転手と、運転手を含む乗車定員を決めます。'}
      primaryAction={{ label: type === 'team' ? '班を作る' : '車を登録', buttonRef: firstGroupRef, onClick: () => setGroupEditor({}) }}
      roomStatus={roomStatus}
    />
    {groupEditor && <GroupEditor runtime={runtime} room={room} type={type} launcherButtonRef={firstGroupRef} onClose={() => setGroupEditor(null)} onNotice={onNotice} />}
  </section>;
  const hasOpenPlaces = projection.cars.some(car => getCapacitySummary(type, room.allocations[type].groups[car.groupId].capacity, car.members.length).remaining > 0);
  const randomizationAction = <div className="allocation-randomization-action"><Button ref={randomizationButtonRef} kind={hasExistingPassengerAssignments || projection.waiting.length === 1 ? 'ghost' : 'primary'} size="sm" renderIcon={Shuffle} onClick={() => setConfirmation({ kind: 'randomization', title: 'ランダム割り当て', body: hasExistingPassengerAssignments ? `現在の配置が変わることがあります。${roleLabel}と固定した人の配置は保たれます。` : `${roleLabel}と固定した人の配置は保たれます。空いている${groupLabel}にランダムに割り当てます。`, button: hasExistingPassengerAssignments ? '組み直す' : '割り当てる', action: () => { try { const result = runtime.store.command('randomize', { type }); if (!result) { onNotice('ランダム割り当てできる参加者や空き枠がありません。'); return; } const currentCount = runtime.store.domain.randomization.getRandomizationStatus(runtime.store.getSnapshot(), type).count; onNotice(`${groupLabel === '車' ? '車割' : '班割'}のランダム割り当てを実行しました。${currentCount}回目。`); } catch (error) { onNotice(error.message); } } })}>{hasExistingPassengerAssignments ? 'ランダムに組み直す' : 'ランダムに割り当てる'}</Button></div>;
  return <section className="allocation-page" aria-label={type === 'team' ? '班割' : '車割'}>
    <div className="allocation-toolbar"><div className="allocation-toolbar-summary"><p role="status" className={overcapacityGroups.length ? 'allocation-status allocation-status--warning' : 'allocation-status'}><span>{overcapacityGroups.length ? '定員超過があります' : projection.waiting.length ? `未割り当て ${projection.waiting.length}人` : '全員割り当て済み'}</span><span className="row-detail">{count}人・{projection.cars.length}{type === 'team' ? '班' : '台'}</span></p>
      {projection.waiting.length === 1 && projection.cars.some(car => getCapacitySummary(type, room.allocations[type].groups[car.groupId].capacity, car.members.length).remaining > 0) && <div className="allocation-next-person"><span>{projection.waiting[0].name}</span><Button ref={nextPersonButtonRef} kind="primary" size="sm" onClick={() => openMoveEditor(projection.waiting[0].participantId, true, nextPersonButtonRef)}>{type === 'team' ? '班を選ぶ' : '車を選ぶ'}</Button></div>}
      {projection.waiting.length > 0 && projection.cars.length > 0 && !projection.cars.some(car => getCapacitySummary(type, room.allocations[type].groups[car.groupId].capacity, car.members.length).remaining > 0) && <div className="allocation-full-state" role="status"><span>{type === 'team' ? '空きのある班がありません' : '空きのある車がありません'}</span><Button kind="ghost" size="sm" onClick={openCapacityEditor}>定員を変更</Button></div>}</div>
      <div className="allocation-toolbar-actions">{projection.waiting.length > 1 && <Button kind="ghost" size="sm" onClick={() => { setWaitingOpen(true); setTimeout(() => { waitingSectionRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); document.getElementById(`${type}-waiting-heading`)?.focus(); }, 0); }}>未割り当ての{projection.waiting.length}人を見る</Button>}{projection.waiting.length > 0 && (!eventType || hasOpenPlaces) && randomizationAction}</div>
    </div>
    {overcapacityGroups.length > 0 && <InlineNotification className="allocation-overcapacity-notice" kind="warning" lowContrast hideCloseButton title={type === 'team' ? '定員を超えている班があります' : '定員を超えている車があります'} subtitle={overcapacityGroups.map(car => car.groupDisplayName).join('、')} />}
    <div className="allocation-groups">{projection.cars.map(car => {
      const group = room.allocations[type].groups[car.groupId];
      const { occupied, totalCapacity, remaining: empty, overCapacity } = getCapacitySummary(type, group.capacity, car.members.length);
      const expanded = !!openCandidates[group.id];
      const name = car.groupDisplayName;
      return <section className="allocation-group" key={group.id} aria-label={name}>
        <div className="group-heading"><div className="group-heading-main"><h2 id={`${group.id}-heading`} tabIndex={-1}>{name}</h2>{overCapacity && <span className="group-overcapacity"><WarningAltFilled size={16} aria-hidden="true" />定員超過</span>}</div><div className="inline-actions"><span className="group-capacity-display cds--type-body-compact-01">{occupied}/{totalCapacity}人</span><OverflowMenu ariaLabel={`${name}の操作`} iconDescription={`${name}の操作`} size={isMobile ? 'lg' : 'sm'} flipped><OverflowMenuItem itemText="定員を変更" onClick={() => setGroupEditor({ group })} /><OverflowMenuItem itemText={`${groupLabel}を削除`} hasDivider isDelete onClick={() => setConfirmation({ title: `${name}を削除しますか？`, body: `${name}に入っている${car.members.length}人は未割り当てに戻ります。参加者一覧には残ります。`, button: `${groupLabel}を削除`, danger: true, action: () => execute('deleteGroup', { type, groupId: group.id }) })} /></OverflowMenu></div></div>
        <ContainedList label={name} className="allocation-person-list" size="lg">{personRow({ ...car, id: car.participantId })}{car.members.map(person => personRow(person))}</ContainedList>
        {empty > 0 && projection.waiting.length > 0 && <Button ref={node => node ? seatButtons.current.set(group.id, node) : seatButtons.current.delete(group.id)} className="empty-seats-action" kind="ghost" renderIcon={expanded ? ChevronUp : ChevronDown} aria-expanded={expanded} aria-controls={`${group.id}-candidates`} onClick={() => setOpenCandidates(current => ({ ...current, [group.id]: !expanded }))}><span className="empty-seat-count">空き{empty}人</span><span className="empty-seat-action-label">{type === 'team' ? '参加者を選ぶ' : '乗せる人を選ぶ'}</span></Button>}
        {empty > 0 && projection.waiting.length === 0 && <p className="empty-seats-action empty-seats-action--static">空き{empty}人</p>}
        {expanded && empty > 0 && projection.waiting.length > 0 && <ContainedList id={`${group.id}-candidates`} label={`${name}に追加する参加者`} kind="disclosed" size="lg">{projection.waiting.map((person, index) => <ContainedListItem key={person.participantId} action={<Button ref={node => node ? candidateButtons.current.set(`${group.id}:${person.participantId}`, node) : candidateButtons.current.delete(`${group.id}:${person.participantId}`)} className="allocation-add-person-action" kind="ghost" size={isMobile ? 'lg' : 'sm'} aria-label={`${person.name}を${name}に追加`} onClick={() => { if (execute('move', { id: person.participantId, type, groupId: group.id, order: car.members.length })) { onNotice(`${person.name}を${name}に追加しました。`); focusAfterCandidateAdd(group.id, person.participantId, projection.waiting.filter((_, i) => i !== index)); } }}>追加</Button>}>{person.name}{room.participants[person.participantId]?.grade > 0 ? `　${room.participants[person.participantId].grade}年` : ''}</ContainedListItem>)}</ContainedList>}
      </section>;
    })}</div>
    {projection.waiting.length === 0 && hasExistingPassengerAssignments && randomizationAction}
    <div className="allocation-add-area"><Button kind="tertiary" renderIcon={Add} onClick={() => { if (projection.waiting.length) { setLocalWarning(''); setGroupEditor({}); } else setLocalWarning(`${roleLabel}にする人を未割り当てに戻すと、${groupLabel}を追加できます。`); }}>{groupLabel}を追加</Button>{localWarning && <InlineNotification kind="warning" title={localWarning} hideCloseButton lowContrast />}</div>
    {projection.waiting.length > 0 && <div className="waiting-section" ref={waitingSectionRef}><h2 id={`${type}-waiting-heading`} tabIndex={-1} className="cds--visually-hidden">未割り当ての参加者</h2><Button kind="ghost" renderIcon={waitingOpen ? ChevronUp : ChevronDown} aria-expanded={waitingOpen} onClick={() => setWaitingOpen(value => !value)}>未割り当て {projection.waiting.length}人</Button>{waitingOpen && <ContainedList label="未割り当て" size="lg">{projection.waiting.map(person => <ContainedListItem key={person.participantId} action={<Button kind="ghost" size="sm" aria-label={`${person.name}の${type === 'team' ? '班' : '車'}を選ぶ`} onClick={event => openMoveEditor(person.participantId, true, { current: event.currentTarget })}>{type === 'team' ? '班を選ぶ' : '車を選ぶ'}</Button>}>{person.name}{person.grade > 0 ? `　${person.grade}年` : ''}{person.driver && <Tag type="gray" size="sm">{roleLabel}</Tag>}</ContainedListItem>)}</ContainedList>}</div>}
    {editor && <ParticipantEditor runtime={runtime} session={editor} onClose={() => setEditor(null)} onNotice={onNotice} />}
    {capacityGroupChoices && <Modal className="app-modal" open size="xs" modalHeading={`${groupLabel}を選んで定員を変更`} closeButtonLabel="閉じる" primaryButtonText="次へ" secondaryButtonText="キャンセル" primaryButtonDisabled={!capacityGroupId} onRequestSubmit={() => { const selected = capacityGroupChoices.find(({ group }) => group.id === capacityGroupId); if (selected) { setCapacityGroupChoices(null); setGroupEditor({ group: selected.group }); } }} onRequestClose={() => setCapacityGroupChoices(null)}><Select id="allocation-capacity-group" labelText={groupLabel} value={capacityGroupId} onChange={event => setCapacityGroupId(event.target.value)}>{capacityGroupChoices.map(({ group, name }) => <SelectItem key={group.id} value={group.id} text={name} />)}</Select></Modal>}
    {groupEditor && <GroupEditor runtime={runtime} room={room} type={type} group={groupEditor.group} onClose={() => setGroupEditor(null)} onNotice={onNotice} />}
    {moveEditor && <Modal className="app-modal" open size="sm" launcherButtonRef={moveEditor.launcherRef} modalHeading={moveEditor.fromWaiting ? `${room.participants[moveEditor.id]?.name || '参加者'}の${groupLabel}を選ぶ` : `${room.participants[moveEditor.id]?.name || '参加者'}を別の${groupLabel}へ移動`} closeButtonLabel="閉じる" primaryButtonText={moveEditor.fromWaiting ? `${moveEditor.targets.find(car => car.groupId === moveTarget)?.groupDisplayName || groupLabel}に${type === 'team' ? '入れる' : '乗せる'}` : '移動する'} secondaryButtonText="キャンセル" primaryButtonDisabled={!moveEditor.targets.find(car => car.groupId === moveTarget)?.hasCapacity} onRequestSubmit={() => { const target = moveEditor.targets.find(car => car.groupId === moveTarget); const latestRoom = runtime.store.getSnapshot(); const latestGroup = latestRoom.allocations[type].groups[target?.groupId]; const latestCar = runtime.store.domain.canonical.projectAllocation(latestRoom, type).cars.find(car => car.groupId === target?.groupId); const latestCapacity = latestGroup && latestCar ? getCapacitySummary(type, latestGroup.capacity, latestCar.members.length) : null; if (target && latestCapacity?.remaining > 0 && execute('move', { id: moveEditor.id, type, groupId: target.groupId, order: latestCar.members.length })) { pendingDestinationFocus.current = target.groupId; onNotice(`${room.participants[moveEditor.id]?.name || '参加者'}を${target.groupDisplayName}へ移しました。`); setMoveEditor(null); } else if (target) { onNotice(`${target.groupDisplayName}は満員になりました。別の${groupLabel}を選んでください。`); const latestProjection = runtime.store.domain.canonical.projectAllocation(latestRoom, type); const refreshed = latestProjection.cars.filter(car => car.participantId !== moveEditor.id && car.groupId !== latestRoom.allocations[type].placements[moveEditor.id]?.groupId).map(car => ({ ...car, ...getCapacitySummary(type, latestRoom.allocations[type].groups[car.groupId].capacity, car.members.length), hasCapacity: getCapacitySummary(type, latestRoom.allocations[type].groups[car.groupId].capacity, car.members.length).remaining > 0 })); setMoveEditor(current => ({ ...current, targets: refreshed })); setMoveTarget(refreshed.find(car => car.hasCapacity)?.groupId || refreshed[0]?.groupId || ''); } }} onRequestClose={() => { const launcher = moveEditor.launcherRef; setMoveEditor(null); setTimeout(() => launcher?.current?.focus(), 250); }}><div className="form-stack">{moveEditor.sourceGroupWillBeRemoved && <p>{`${room.participants[moveEditor.id]?.name || '参加者'}を移すと、${moveEditor.sourceGroupDisplayName}が空になるため削除されます。`}</p>}<Select id="allocation-move-target" labelText={groupLabel} value={moveTarget} onChange={event => setMoveTarget(event.target.value)}>{moveEditor.targets.map(car => <SelectItem key={car.groupId} disabled={!car.hasCapacity} value={car.groupId} text={`${car.groupDisplayName}（${car.occupied}/${car.totalCapacity}人${car.hasCapacity ? '' : '・満員'}）`} />)}</Select></div></Modal>}
    {confirmation && <Modal className="app-modal" open size="xs" modalHeading={confirmation.title} closeButtonLabel="閉じる" danger={confirmation.danger} launcherButtonRef={confirmation.kind === 'randomization' ? randomizationButtonRef : undefined} primaryButtonText={confirmation.button} secondaryButtonText="キャンセル" onRequestSubmit={() => { confirmation.action(); closeConfirmation(); }} onRequestClose={closeConfirmation}><p>{confirmation.body}</p></Modal>}
  </section>;
}

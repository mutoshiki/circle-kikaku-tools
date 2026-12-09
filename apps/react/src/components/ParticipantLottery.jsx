import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, ContainedList, ContainedListItem, InlineNotification, Modal, TextInput } from '@carbon/react';
import { lotteryCandidates, lotteryConditionsKey, validateLottery, drawParticipants } from '../services/participant-lottery.js';
import SectionHeading from './ui/SectionHeading.jsx';

export default function ParticipantLottery({ runtime, room, onClose, onNotice }) {
  const [basis] = useState(() => lotteryConditionsKey(room));
  const [candidates] = useState(() => lotteryCandidates(room, runtime.store.domain.applicants));
  const [vehicles, setVehicles] = useState(() => Object.fromEntries(candidates.filter(c => c.vehicle).map(c => [c.key, { enabled: c.enabled, capacity: c.capacity }])));
  const [fixed, setFixed] = useState(() => candidates.filter(c => !c.responseKey).map(c => c.key));
  const [countOverride, setCountOverride] = useState(null);
  const [selected, setSelected] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef(null);
  const launcher = useRef(null);
  const resultHeading = useRef(null);
  const focusResult = () => window.requestAnimationFrame(() => resultHeading.current?.focus());
  useEffect(() => { heading.current?.focus(); }, []);
  function closeConfirmation() { setConfirming(false); window.requestAnimationFrame(() => launcher.current?.focus()); }
  const summary = validateLottery(candidates, { vehicles, fixed, count: 0 });
  const initialCount = summary.drivers.length ? Math.min(candidates.length, summary.seats) : '';
  const count = countOverride ?? initialCount;
  const validation = validateLottery(candidates, { vehicles, fixed, count });
  const stale = basis !== lotteryConditionsKey(room);
  const required = new Set(validation.required);
  const resetResult = () => { setSelected(null); setError(''); };
  const selectedCandidates = useMemo(() => candidates.filter(c => selected?.includes(c.key)), [candidates, selected]);
  const removed = candidates.filter(c => c.id && selected && !selected.includes(c.key));
  const unusedCars = candidates.filter(c => c.id && Object.values(room.allocations.car.groups).some(g => g.ownerId === c.id) && !vehicles[c.key]?.enabled);
  const restored = selectedCandidates.filter(c => c.restored);
  const ready = selected && selected.length === Number(count) && [...required].every(key => selected.includes(key));
  const impactLines = ['car', 'team'].flatMap(type => {
    const projection = runtime.store.domain.canonical.projectAllocation(room, type);
    return Object.values(room.allocations[type].groups).flatMap(group => {
      const candidate = candidates.find(c => c.id === group.ownerId);
      if (!candidate || (selected?.includes(candidate.key) && (type !== 'car' || vehicles[candidate.key]?.enabled))) return [];
      const label = projection.cars.find(car => car.groupId === group.id)?.groupDisplayName || (type === 'car' ? '車' : '班');
      const others = Object.entries(room.allocations[type].placements).filter(([id, p]) => id !== group.ownerId && p.kind === 'member' && p.groupId === group.id).length;
      return [`${label}（${candidate.person.name}）を外します。同じ${type === 'car' ? '車' : '班'}の${others}人は未割り当てに戻ります。${type === 'car' && selected?.includes(candidate.key) ? 'この車は精算表示の対象外になります。保存済みの費用・支払い記録は残ります。' : ''}`];
    });
  });
  function draw() {
    try { setSelected(drawParticipants({ keys: candidates.map(c => c.key), fixed: validation.required, count: Number(count) })); setError(''); focusResult(); }
    catch (e) { setError(e.message); }
  }
  function confirm() {
    try {
      runtime.store.command('confirmLottery', { conditionsKey: basis, selectedKeys: selected, vehicles });
      onNotice('参加者の確定を保存しています。通信完了後に共有されます。'); onClose();
    } catch (e) { setError(e.message); setConfirming(false); }
  }
  return <section className="participant-lottery" aria-labelledby="participant-lottery-heading">
    <SectionHeading ref={heading} id="participant-lottery-heading" title="参加者を抽選" titleTabIndex={-1} actions={<Button kind="ghost" onClick={onClose}>名簿へ戻る</Button>} />
    <p className="section-description">使う車の運転手を固定し、残りの枠を抽選します。結果は「参加者を確定」を押すまで保存されません。</p>
    {stale && <InlineNotification kind="error" title="応募者・参加者・車の条件が変わりました" subtitle="名簿へ戻り、最新の条件でやり直してください。" hideCloseButton />}
    <fieldset className="lottery-settings" disabled={stale}>
      <legend>使う車と参加人数</legend>
      {!candidates.some(c => c.vehicle) && <p>車出しの回答はありません。参加人数を入力してください。</p>}
      {candidates.filter(c => c.vehicle).map((candidate, index) => <div className="lottery-vehicle" key={candidate.key}>
        <Checkbox id={`lottery-car-${index}`} labelText={`${candidate.person.name}の車を使う`} checked={vehicles[candidate.key]?.enabled === true} onChange={(_, { checked }) => { setVehicles(current => ({ ...current, [candidate.key]: { ...current[candidate.key], enabled: checked } })); resetResult(); }} />
        {vehicles[candidate.key]?.enabled && <TextInput id={`lottery-capacity-${index}`} type="number" min="0" max={candidate.responseKey && !candidate.id ? 20 : 99} step="1" labelText={`${candidate.person.name}の同乗可能人数`} helperText="運転手を除く人数" value={vehicles[candidate.key].capacity} onChange={event => { const value = event.target.value; setVehicles(current => ({ ...current, [candidate.key]: { ...current[candidate.key], capacity: value } })); resetResult(); }} />}
      </div>)}
      <p>乗車可能 {validation.seats}人（運転手を含む）・候補 {candidates.length}人</p>
      <TextInput id="lottery-count" type="number" min={validation.required.length} max={candidates.length} step="1" labelText="参加人数" helperText="運転手・固定した人を含む合計人数" value={count} onChange={event => { setCountOverride(event.target.value); resetResult(); }} />
      {validation.overCapacity && !validation.error && <InlineNotification kind="warning" title="参加人数が車の乗車可能人数を超えています" subtitle="ほかの移動手段を確保してください。" hideCloseButton />}
    </fieldset>
    <fieldset className="lottery-fixed" disabled={stale}>
      <legend>必ず参加する人</legend>
      <p>使う車の運転手は固定されます。幹事なども追加で固定できます。</p>
      {candidates.map((candidate, index) => <Checkbox key={candidate.key} id={`lottery-fixed-${index}`} labelText={`${candidate.person.name}を固定${validation.drivers.some(c => c.key === candidate.key) ? '（運転手）' : ''}`} checked={required.has(candidate.key)} disabled={stale || validation.drivers.some(c => c.key === candidate.key)} onChange={(_, { checked }) => { setFixed(current => checked ? [...current, candidate.key] : current.filter(k => k !== candidate.key)); resetResult(); }} />)}
    </fieldset>
    {validation.error && <InlineNotification kind="error" title={validation.error} hideCloseButton />}
    {error && <InlineNotification kind="error" title={error} hideCloseButton />}
    <div className="inline-actions">
      <Button disabled={stale || Boolean(validation.error)} onClick={draw}>{selected ? '再抽選' : '抽選する'}</Button>
      {!selected && <Button kind="tertiary" disabled={stale || Boolean(validation.error)} onClick={() => { setSelected([...required]); focusResult(); }}>手動で選ぶ</Button>}
    </div>
    {selected && <section className="lottery-results" aria-label="抽選結果">
      <h3 ref={resultHeading} tabIndex={-1}>抽選結果</h3>
      <p role="status">選択中 {selected.length}人 / 参加人数 {count}人。チェックで調整できます。</p>
      <ContainedList label="参加者候補" kind="on-page">{candidates.map((candidate, index) => <ContainedListItem key={candidate.key}>
        <div className="lottery-result-row"><Checkbox id={`lottery-result-${index}`} labelText={`${candidate.person.name}を参加者に含める`} checked={selected.includes(candidate.key)} disabled={stale || required.has(candidate.key)} onChange={(_, { checked }) => setSelected(current => checked ? [...current, candidate.key] : current.filter(k => k !== candidate.key))} />
          <span>{required.has(candidate.key) ? '固定' : selected.includes(candidate.key) ? '選出' : '未選出'}{candidate.person.grade ? `・${candidate.person.grade}年` : ''}{candidate.restored ? '・再追加' : ''}</span></div>
      </ContainedListItem>)}</ContainedList>
      {!ready && <p>参加人数と選択中の人数を合わせてください。</p>}
      <Button ref={launcher} disabled={stale || Boolean(validation.error) || !ready} onClick={() => setConfirming(true)}>参加者を確定</Button>
    </section>}
    {confirming && <Modal className="app-modal" open size="sm" danger={removed.length > 0 || unusedCars.length > 0} modalHeading="参加者を確定しますか？" primaryButtonText="確定する" secondaryButtonText="キャンセル" closeButtonLabel="閉じる" launcherButtonRef={launcher} onRequestSubmit={confirm} onRequestClose={closeConfirmation}>
      <div className="form-stack"><p>参加者 {selected.length}人で確定します。</p>
      {validation.overCapacity && <p>車の乗車可能人数を超えています。ほかの移動手段を確保してください。</p>}
      {!!removed.length && <p>参加者から外す人：{removed.map(c => c.person.name).join('、')}。車割・班割の配置と紐づく精算情報が更新されます。</p>}
      {!!unusedCars.length && <p>使わない車：{unusedCars.map(c => c.person.name).join('、')}。この車の配置は解除され、同乗者は未割り当てに戻ります。</p>}
      {!!impactLines.length && <ul>{impactLines.map(line => <li key={line}>{line}</li>)}</ul>}
      {!!restored.length && <p>再追加する人：{restored.map(c => c.person.name).join('、')}。以前の配置・精算情報は復元されません。</p>}
      </div>
    </Modal>}
  </section>;
}

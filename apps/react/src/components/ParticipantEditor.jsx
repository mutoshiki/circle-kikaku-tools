import { useState } from 'react';
import { Modal, TextInput, TextArea, Select, SelectItem, Checkbox, InlineNotification } from '@carbon/react';
import { participantIsOrganizer } from '../services/participant-lottery.js';

export default function ParticipantEditor({ runtime, session, launcherButtonRef, onClose, onNotice }) {
  const id = session.participantId;
  const [draft, setDraft] = useState(() => ({ ...session.draft.participants[id], isOrganizer: participantIsOrganizer(session.base, id) }));
  const [driver, setDriver] = useState(() => session.draft.allocations.car.placements[id]?.driver === true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const field = (name, value) => setDraft(current => ({ ...current, [name]: value }));
  async function save() {
    if (!draft.name.trim()) { setError('名前を入力してください。'); return; }
    setSaving(true);
    try {
      const { isOrganizer, ...participantFields } = draft;
      Object.assign(session.draft.participants[id], participantFields);
      const organizerOverrides = session.draft.meta.participantOrganizerOverrides || (session.draft.meta.participantOrganizerOverrides = {});
      if (isOrganizer === participantIsOrganizer(session.base, id, null, { includeOverride: false })) delete organizerOverrides[id];
      else organizerOverrides[id] = isOrganizer === true;
      if (!Object.keys(organizerOverrides).length) delete session.draft.meta.participantOrganizerOverrides;
      const placement = session.draft.allocations.car.placements[id];
      if (placement) placement.driver = driver;
      runtime.store.commitEdit(session, { close: false });
      await runtime.sync.flush();
      if (runtime.sync.getSnapshot().kind === 'error') throw new Error(runtime.sync.getSnapshot().message);
      runtime.store.cancelEdit(session);
      onNotice('参加者を更新しました。');
      onClose();
    } catch (caught) { setError(caught.message); }
    finally { setSaving(false); }
  }
  return <Modal className="app-modal" open hasScrollingContent modalHeading="参加者を編集" closeButtonLabel="閉じる" launcherButtonRef={launcherButtonRef} size="sm" primaryButtonText="保存" secondaryButtonText="キャンセル" onRequestSubmit={save} onRequestClose={() => { runtime.store.cancelEdit(session); onClose(); }} primaryButtonDisabled={saving} preventCloseOnClickOutside selectorPrimaryFocus="#participant-edit-name">
    <div className="form-stack">
      {error && <InlineNotification kind="error" title={error} hideCloseButton lowContrast />}
      <TextInput id="participant-edit-name" labelText="名前" value={draft.name} onChange={event => field('name', event.target.value)} invalid={!draft.name.trim() && !!error} invalidText="名前を入力してください。" />
      <Select id="participant-edit-grade" labelText="学年" value={String(draft.grade || 0)} onChange={event => field('grade', Number(event.target.value))}>
        <SelectItem value="0" text="未設定" />{[1, 2, 3, 4].map(grade => <SelectItem key={grade} value={String(grade)} text={`${grade}年`} />)}
      </Select>
      <Checkbox id="participant-edit-organizer" labelText="企画者（抽選で必ず参加）" checked={draft.isOrganizer === true} onChange={(_, { checked }) => field('isOrganizer', checked)} />
      {session.draft.allocations.car.placements[id] && <Checkbox id="participant-edit-driver" labelText="運転手" checked={driver} onChange={(_, { checked }) => setDriver(checked)} />}
      <TextArea id="participant-edit-memo" labelText="メモ" value={draft.memo || ''} onChange={event => field('memo', event.target.value)} />
      <Select id="participant-edit-flag" labelText="目印" value={draft.flag || 'none'} onChange={event => field('flag', event.target.value)}>{[['none', '目印なし'], ['blue', '青'], ['purple', '紫'], ['yellow', '黄'], ['red', '赤']].map(([value, text]) => <SelectItem key={value} value={value} text={text} />)}</Select>
      <Checkbox id="participant-edit-locked" labelText="割り当てを固定" checked={draft.locked === true} onChange={(_, { checked }) => field('locked', checked)} />
      <p className="participant-edit-help">車割・班割の両方で、ランダム割り当てによる移動を防ぎます。</p>
    </div>
  </Modal>;
}

import { useEffect, useRef, useState } from 'react';
import { Button, ComposedModal, InlineNotification, ModalBody, ModalFooter, ModalHeader, NumberInput, ProgressIndicator, ProgressStep, RadioButton, RadioButtonGroup, Select, SelectItem, TextInput } from '@carbon/react';
import useMediaQuery from '../hooks/useMediaQuery.js';
import { commitSettlementEdit, initializeStandaloneCounts, previewSettlementSettings } from './settlement/edit.js';

const translateProgressMessage = messageId => ({
  'carbon.progress-step.current': '現在の手順',
  'carbon.progress-step.incomplete': '未完了',
  'carbon.progress-step.complete': '完了',
  'carbon.progress-step.invalid': '入力内容を確認',
}[messageId] || messageId);
const hasNegativeValue = value => /^[-−]/.test(String(value ?? '').trim());
const money = value => `¥${Math.round(Number(value) || 0).toLocaleString('ja-JP')}`;

function amountSnapshot(store) {
  const snapshot = store.getSnapshot();
  const { data, state } = store.domain.settlementInput(snapshot);
  const result = store.domain.settlement.calculateSettlement(data, state);
  return { amount: result.perPerson, hasRecordedCollections: result.participants.some(person => !result.excludedNames.has(person.name) && state.paid[person.name]) };
}

function saveNotice(before, after) {
  const label = '精算設定を保存しました。';
  if (before.amount === after.amount) return label;
  return `${label} 1人あたりの集金額が ${money(before.amount)} から ${money(after.amount)} に変更されました。${after.hasRecordedCollections ? ' 記録済みの集金状況を確認してください。' : ''}`;
}

export default function SettlementSettingsModal({ runtime, edit, launcherButtonRef, onNotice, onClose }) {
  const [, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [composing, setComposing] = useState(false);
  const [step, setStep] = useState(0);
  const [showMode, setShowMode] = useState(() => !edit.startWithCounts);
  const initialStep = useRef(true);
  const isNarrowMobile = useMediaQuery('(max-width: 399px)');
  const state = edit.state;
  const steps = [showMode ? '精算方法' : '人数を入力', '車出し協力代', '集金ルール'];
  const firstField = showMode ? '#settlement-mode-normal' : '#settlement-driver-count';
  const update = changes => { Object.assign(state, changes); setRevision(value => value + 1); };
  const updateStandalone = changes => update({ standalone: { ...state.standalone, ...changes } });
  const invalidDriverCount = state.standalone.enabled && hasNegativeValue(state.standalone.driverCount);
  const invalidMemberCount = state.standalone.enabled && hasNegativeValue(state.standalone.memberCount);
  const invalidReward = hasNegativeValue(state.driverReward);
  const invalidCurrentStep = step === 0 ? invalidDriverCount || invalidMemberCount : step === 1 && invalidReward;
  const driverRule = state.driverCollectionFree ? 'free' : state.driverCollectionOffset ? 'offset' : 'normal';
  const preview = previewSettlementSettings(runtime.store, edit);
  const showCollectionPreview = !invalidDriverCount && !invalidMemberCount && !invalidReward
    && preview.recordedCount > 0 && preview.beforeAmount !== preview.afterAmount;

  useEffect(() => {
    if (initialStep.current) { initialStep.current = false; return; }
    requestAnimationFrame(() => document.querySelector(step === 0 ? firstField : step === 1 ? '#settlement-reward-title' : '#settlement-collection-title')?.focus());
  }, [step, firstField]);

  async function save() {
    if (composing || saving || invalidDriverCount || invalidMemberCount || invalidReward) return;
    setSaving(true); setError('');
    const before = amountSnapshot(runtime.store);
    try {
      await commitSettlementEdit(runtime, edit);
      onNotice(saveNotice(before, amountSnapshot(runtime.store)));
      onClose(true);
    } catch (caught) { setError(caught.message); setSaving(false); }
  }

  function go(next) {
    if (next > step && step === 0 && (invalidDriverCount || invalidMemberCount)) return;
    if (next > step && step === 1 && invalidReward) return;
    if (next > step && step === 0 && state.standalone.enabled && ((Number(state.standalone.driverCount) || 0) + (Number(state.standalone.memberCount) || 0) <= 0)) {
      setError('運転手または同乗者の人数を入力してください。');
      return;
    }
    setError(''); setStep(Math.max(0, Math.min(2, next)));
  }

  return <ComposedModal className="app-modal settlement-settings-modal" open size="md" aria-label="精算設定を編集" launcherButtonRef={launcherButtonRef} onClose={() => onClose(false)} preventCloseOnClickOutside selectorPrimaryFocus={firstField}>
    <ModalHeader title="精算設定を編集" iconDescription="閉じる" />
    <ModalBody hasScrollingContent>
    <div className="form-stack settlement-settings-form" onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}>
      {isNarrowMobile
        ? <div className="settlement-settings-progress-compact" role="status" aria-label={`ステップ ${step + 1}/3：${steps[step]}`}><span className="settlement-settings-progress-compact__count">ステップ {step + 1}/3</span><strong>{steps[step]}</strong></div>
        : <ProgressIndicator id="settlement-settings-progress" className="settlement-settings-progress" currentIndex={step} vertical={false} spaceEqually aria-label="精算設定の進行状況" translateWithId={translateProgressMessage}>{steps.map((label, index) => <ProgressStep key={label} label={label} current={step === index} complete={step > index} translateWithId={translateProgressMessage} />)}</ProgressIndicator>}
      {error && <InlineNotification kind="error" title="保存できませんでした" subtitle={error} hideCloseButton lowContrast />}
      {step === 0 && <section className="settlement-settings-step" aria-label={steps[0]}>{showMode && <RadioButtonGroup legendText="精算方法" name="settlement-mode" valueSelected={state.standalone.enabled ? 'standalone' : 'normal'} onChange={value => updateStandalone(value === 'standalone' ? { ...initializeStandaloneCounts(state.standalone), enabled: true } : { enabled: false })} orientation="vertical">
        <RadioButton id="settlement-mode-normal" value="normal" labelText="参加者を登録して精算" />
        <RadioButton id="settlement-mode-standalone" value="standalone" labelText="人数だけで精算" />
      </RadioButtonGroup>}
      {state.standalone.enabled && <div className="form-grid">
        <NumberInput id="settlement-driver-count" label="運転手の人数" min={0} max={99} allowEmpty translateWithId={messageId => messageId === 'increment.number' ? '運転手の人数を増やす' : '運転手の人数を減らす'} invalid={invalidDriverCount} invalidText="人数は0以上で入力してください。" value={state.standalone.driverCount} onChange={(_, { value }) => updateStandalone({ driverCount: String(value) })} />
        <NumberInput id="settlement-member-count" label="同乗者の人数（運転手を除く）" min={0} max={99} allowEmpty translateWithId={messageId => messageId === 'increment.number' ? '同乗者の人数を増やす' : '同乗者の人数を減らす'} invalid={invalidMemberCount} invalidText="人数は0以上で入力してください。" value={state.standalone.memberCount} onChange={(_, { value }) => updateStandalone({ memberCount: String(value) })} />
      </div>}
      {!showMode && <Button kind="ghost" size="sm" onClick={() => setShowMode(true)}>精算方法を変更</Button>}
      <RadioButtonGroup legendText="1人あたりの集金額の切り上げ単位" name="settlement-rounding" valueSelected={state.rounding} onChange={value => update({ rounding: String(value) })} orientation="vertical">{['1', '10', '100'].map(value => <RadioButton key={value} id={`settlement-rounding-${value}`} value={value} labelText={`${value}円単位`} />)}</RadioButtonGroup></section>}
      {step === 1 && <section className="settlement-settings-step" aria-labelledby="settlement-reward-title"><h3 id="settlement-reward-title" tabIndex="-1">車出し協力代</h3><div className="form-grid">
        <TextInput id="settlement-driver-reward" labelText="1台あたりの協力代（円）" inputMode="numeric" invalid={invalidReward} invalidText="金額は0円以上で入力してください。" value={state.driverReward} onChange={event => update({ driverReward: event.target.value })} />
        <RadioButtonGroup legendText="協力代の負担" name="settlement-reward-type" valueSelected={state.driverRewardType} onChange={value => update({ driverRewardType: value })} orientation="vertical"><RadioButton id="settlement-reward-split" value="split" labelText="参加者で割勘" /><RadioButton id="settlement-reward-club" value="club" labelText="部費から支払う" /></RadioButtonGroup>
      </div></section>}
      {step === 2 && <section className="settlement-settings-step" aria-labelledby="settlement-collection-title"><h3 id="settlement-collection-title" tabIndex="-1">集金ルール</h3><RadioButtonGroup legendText="運転手の集金方法" name="settlement-driver-rule" valueSelected={driverRule} onChange={value => update({ driverCollectionOffset: value === 'offset', driverCollectionFree: value === 'free' })} orientation="vertical"><RadioButton id="settlement-driver-normal" value="normal" labelText="集金する" /><RadioButton id="settlement-driver-offset" value="offset" labelText="車への支払額から差し引く" /><RadioButton id="settlement-driver-free" value="free" labelText="集金しない（運転手分を免除）" /></RadioButtonGroup>
        {!state.standalone.enabled && <Select id="settlement-organizer" labelText="企画者" value={state.organizerName} onChange={event => update({ organizerName: event.target.value })}><SelectItem value="" text="選択してください" />{Object.values(edit.session.base.participants || {}).sort((a, b) => a.name.localeCompare(b.name, 'ja')).map(person => <SelectItem key={person.id} value={person.name} text={person.name} />)}</Select>}
        {!state.standalone.enabled && <RadioButtonGroup legendText="企画者から集金するか" name="settlement-organizer-rule" valueSelected={state.organizerFree ? 'free' : 'collect'} onChange={value => update({ organizerFree: value === 'free' })} orientation="vertical"><RadioButton id="settlement-organizer-collect" value="collect" labelText="集金する" /><RadioButton id="settlement-organizer-free" value="free" labelText="集金しない（企画者分を免除）" /></RadioButtonGroup>}</section>}
    </div>
    </ModalBody>
    <ModalFooter className={`settlement-settings-footer${showCollectionPreview && step === 2 ? ' settlement-settings-footer--preview' : ''}`}>
      <Button kind="ghost" disabled={saving} onClick={() => onClose(false)}>キャンセル</Button>
      <div className="settlement-settings-footer__right">
        {showCollectionPreview && step === 2 && <div className="settlement-settings-preview" role="status"><span>1人あたり {money(preview.beforeAmount)} → {money(preview.afterAmount)}</span><span>すでに{preview.recordedCount}人から集金済み</span></div>}
        <div className="settlement-settings-footer__actions">
          <Button kind="secondary" disabled={saving || step === 0} onClick={() => go(step - 1)}>戻る</Button>
          <Button kind="primary" disabled={saving || composing || invalidCurrentStep} onClick={() => step === 2 ? save() : go(step + 1)}>{step === 2 ? '保存' : '次へ'}</Button>
        </div>
      </div>
    </ModalFooter>
  </ComposedModal>;
}

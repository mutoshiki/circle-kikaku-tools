import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  Accordion, AccordionItem, Grid, Column, ProgressBar, Button, Callout, Checkbox, ComposedModal, ContainedList, ContainedListItem, ContentSwitcher, IconButton, InlineNotification, Modal, ModalBody, ModalFooter, ModalHeader,
  NumberInput, RadioButton, RadioButtonGroup, Link,
  Select, SelectItem, Switch, Tag, TextArea, TextInput, Tile, OverflowMenu, OverflowMenuItem,
} from '@carbon/react';
import { Add, Copy, Edit, TrashCan } from '@carbon/icons-react';
import { assertSettlementExtraTargetCurrent, beginSettlementEdit, beginStandaloneDriverNameEdit, commitSettlementEdit, collectionChange } from './settlement/edit.js';
import DistanceGuide from './settlement/DistanceGuide.jsx';
import { readDistanceGuideHidden, writeDistanceGuideHidden } from '../services/distance-guide-preference.js';
import { clearSettlementCarCheckpoint, readSettlementCarCheckpoint, writeSettlementCarCheckpoint } from '../services/settlement-car-checkpoint.js';
import useMediaQuery from '../hooks/useMediaQuery.js';
import InitialEmptyState from './InitialEmptyState.jsx';
import StandaloneDriverNameModal from './StandaloneDriverNameModal.jsx';
import TransferDialog, { transferAction } from './settlement/TransferDialog.jsx';
import { settlementTransfers, saveTransfer, transferView } from '../services/settlement-transfers.js';
import SettlementFunding from './settlement/SettlementFunding.jsx';
import { settlementFunding, saveSettlementFunding } from '../services/settlement-funding.js';
import SettlementPaymentRow from './settlement/SettlementPaymentRow.jsx';
import { getSettlementOverview } from './settlement/overview.js';
import { getMovementInputStatus, getVehicleExpenseStatus } from './settlement/presentation.js';

const money = value => {
  const rounded = Math.round(Number(value) || 0);
  return `${rounded < 0 ? '−' : ''}¥${Math.abs(rounded).toLocaleString('ja-JP')}`;
};
const hasNegativeValue = value => /^[-−]/.test(String(value ?? '').trim());
const negativeMoneyText = '金額は0円以上で入力してください。';
const negativeNumberText = '0以上の値を入力してください。';
const sessionStorageOrNull = () => { try { return window.sessionStorage; } catch { return null; } };
const extraTypeLabel = type => ({ split: '割勘', club: '部費', 'split-minus': '割勘から差し引き', 'club-minus': '部費から差し引き' })[type] || '割勘';
function getExpenseFieldErrors(row) {
  const name = String(row?.name ?? '').trim();
  const amount = String(row?.amount ?? '').trim();
  const parsedAmount = amount ? Number(amount.replace(/,/g, '')) : null;
  return {
    name: !name ? '費用名を入力してください。' : '',
    amount: !amount ? '金額を入力してください。' : hasNegativeValue(amount) ? negativeMoneyText : !Number.isFinite(parsedAmount) ? '金額は0円以上の数値で入力してください。' : '',
  };
}
function isMovementCalculationIssue(message) {
  return /(?:ガソリン代|タイムズ移動料金)を計算するため、/.test(message);
}
function isExpenseInputIssue(message) {
  return message.includes('追加費用が未入力です。')
    || message.includes('追加費用に費用名がない行があります。')
    || /車の「.+」の金額が空です。/.test(message);
}

function getSettlementAmountSnapshot(store) {
  const snapshot = store.getSnapshot();
  const { data, state } = store.domain.settlementInput(snapshot);
  const result = store.domain.settlement.calculateSettlement(data, state);
  const hasRecordedCollections = result.participants.some(person => !result.excludedNames.has(person.name) && state.paid[person.name]);
  return { amount: result.perPerson, hasRecordedCollections };
}

function settlementSaveNotice(label, before, after) {
  if (before.amount === after.amount) return label;
  const change = `1人あたりの集金額が ${money(before.amount)} から ${money(after.amount)} に変更されました。`;
  return `${label} ${change}${after.hasRecordedCollections ? ' 記録済みの集金状況を確認してください。' : ''}`;
}

function CostTypeControl({ domain, id, label = '支払元', type, disabled = false, allowNegative = true, onChange }) {
  const normalized = domain.normalizeSettlementExtraType(type);
  const baseType = domain.getSettlementExtraBaseType(normalized);
  const negative = allowNegative && domain.isNegativeSettlementExtraType(normalized);
  const setBaseType = value => onChange(`${value}${negative ? '-minus' : ''}`);
  return <div className="settlement-cost-type-control"><RadioButtonGroup id={`${id}-group`} legendText={label} name={`${id}-type`} valueSelected={baseType} disabled={disabled} onChange={setBaseType} orientation="horizontal">
    <RadioButton id={`${id}-split`} value="split" labelText="割勘" />
    <RadioButton id={`${id}-club`} value="club" labelText="部費" />
  </RadioButtonGroup>
  {allowNegative ? <Checkbox id={`${id}-minus`} labelText={`${baseType === 'club' ? '部費' : '割勘'}から差し引く`} checked={negative} disabled={disabled} onChange={(_, { checked }) => onChange(`${baseType}${checked ? '-minus' : ''}`)} /> : null}</div>;
}

function MovementSettingsView({ car, domain, isMobile, movementAmount, movementLabel, movementType, movementStatus, movementErrors, movementTouched, movementAttempted, movementComplete, showDistanceGuide, onBlurField, onOpenGuide, onOpenMaps, onRentalType, onMovementType, onUpdate }) {
  const times = domain.isTimesRentalCar(car);
  const input = (id, label, value, key) => {
    const error = movementTouched[key] || movementAttempted || String(value ?? '').trim() ? movementErrors[key] : '';
    return <TextInput id={id} labelText={label} inputMode="decimal" invalid={!!error} invalidText={error || negativeNumberText} value={value} onBlur={() => onBlurField(key)} onChange={event => onUpdate({ [key]: event.target.value })} />;
  };
  const previewAmount = movementComplete ? money(movementAmount) : '未計算';
  const movementFormula = movementComplete
    ? (times
      ? `移動距離 ${Number(car.dist).toLocaleString('ja-JP')} km の料金`
      : `${Number(car.dist).toLocaleString('ja-JP')} km ÷ ${Number(car.eco).toLocaleString('ja-JP')} km/L × ${Number(car.price).toLocaleString('ja-JP')} 円/L`)
    : movementStatus.kind === 'invalid'
      ? '入力値を確認してください'
      : `${movementStatus.missingFields.map(field => field.label).join('・')}が未入力です`;
  return <div className="form-stack settlement-movement-form">
      <RadioButtonGroup legendText="車の種類" name="settlement-rental-type" valueSelected={car.rentalType} onChange={onRentalType} orientation="horizontal">
        <RadioButton id="settlement-rental-type" value="private" labelText="自家用車" />
        <RadioButton id="settlement-rental-times" value="times" labelText="タイムズ" />
      </RadioButtonGroup>
      <section className="settlement-form-section" aria-labelledby="settlement-movement-conditions-title"><h3 className="settlement-movement-section-title" id="settlement-movement-conditions-title">{times ? '距離料金の計算条件' : 'ガソリン代の計算条件'}</h3>
        {!movementComplete && <p className="cds--form__helper-text">計算する場合は、{times ? '移動距離を' : '移動距離・燃費・ガソリン単価をすべて'}入力してください。</p>}
        <div className="form-grid">
        <div className="distance-field">{input('settlement-distance', '移動距離（km）', car.dist, 'dist')}{showDistanceGuide ? <Button className="settlement-route-distance-action" kind="ghost" size={isMobile ? 'lg' : 'sm'} onClick={onOpenGuide}>Googleマップで距離を確認</Button> : <Link className="settlement-route-distance-action" href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer" onClick={onOpenMaps}>Googleマップで距離を確認</Link>}{!showDistanceGuide && <Button kind="ghost" size="sm" onClick={onOpenGuide}>操作方法</Button>}</div>
        {!times && <>{input('settlement-eco', '燃費（km/L）', car.eco, 'eco')}{input('settlement-price', 'ガソリン単価（円/L）', car.price, 'price')}</>}
        </div></section>
      <CostTypeControl domain={domain} id="settlement-movement-type" type={movementType || 'split'} allowNegative={false} onChange={onMovementType} />
      <Tile className="settlement-movement-preview" aria-label={`${movementLabel} ${previewAmount}。${movementFormula}`}><span>{movementComplete ? `${movementFormula} ＝` : movementFormula}</span><strong>{previewAmount}</strong></Tile>
    </div>;
}

function getExtraCandidates(state, domain, currentCar) {
  const candidates = new Map();
  Object.values(state.cars || {}).flatMap(car => car.extras || []).forEach(row => {
    const name = String(row?.name || '').trim();
    const amount = String(row?.amount ?? '').trim();
    const type = domain.normalizeSettlementExtraType(row?.type);
    const numericAmount = Number(amount.replace(/,/g, ''));
    if (!name || !amount || !Number.isFinite(numericAmount) || domain.isDriverRewardExtra(row) || domain.isGasMovementFeeExtra(row) || domain.isTimesDistanceFeeExtra(row) || domain.isTimesTimeFeeExtra(row)) return;
    const key = `${name}\u0000${numericAmount}\u0000${type}`;
    if (currentCar.extras.some(existing => {
      const existingAmount = Number(String(existing?.amount ?? '').trim().replace(/,/g, ''));
      return String(existing?.name ?? '').trim() === name
        && Number.isFinite(existingAmount)
        && existingAmount === numericAmount
        && domain.normalizeSettlementExtraType(existing.type) === type;
    })) return;
    if (!candidates.has(key)) candidates.set(key, { key, name, amount: String(numericAmount), type });
  });
  return [...candidates.values()];
}

function CarEditor({ runtime, edit: initialEdit, onEditChange, onClose, onNotice, launcherButtonRef }) {
  const domain = runtime.store.domain.settlement;
  const isMobile = useMediaQuery('(max-width: 671px)');
  const [, render] = useState(0);
  const [edit, setEdit] = useState(initialEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [composing, setComposing] = useState(false);
  const [view, setView] = useState(edit.restoredView || 'expense');
  const [contentAtBottom, setContentAtBottom] = useState(false);
  const [movementTouched, setMovementTouched] = useState({});
  const [movementAttempted, setMovementAttempted] = useState(false);
  const [expenseTouched, setExpenseTouched] = useState({});
  const [expenseAttempted, setExpenseAttempted] = useState(false);
  const [activeCostId, setActiveCostId] = useState('movement');
  const [extraMode, setExtraMode] = useState('edit');
  const [removedExpense, setRemovedExpense] = useState(null);
  const [contentHasOverflow, setContentHasOverflow] = useState(false);
  const [returnFocusId, setReturnFocusId] = useState('#settlement-movement-edit');
  const [distanceGuideHidden, setDistanceGuideHidden] = useState(() => readDistanceGuideHidden(runtime.preferenceStorage));
  const name = initialEdit.car.name;
  const participantId = initialEdit.car.participantId || '';
  const liveSnapshot = runtime.store.getSnapshot();
  const { data: liveData, state: liveState } = runtime.store.domain.settlementInput(liveSnapshot);
  const liveCar = liveData.cars.find(item => participantId ? item.participantId === participantId : item.name === name);
  const car = view === 'expense'
    ? domain.ensureTimesRentalExtras(liveState.cars[name] || liveCar || {})
    : edit.state.cars[name];
  const data = runtime.store.domain.settlementInput(edit.session.base).data;
  const calculated = domain.calculateSettlement(view === 'expense' ? liveData : data, domain.normalizeSettlementState(view === 'expense' ? liveState : edit.state));
  const calculatedCar = calculated.cars.find(row => row.name === name);
  const update = changes => { edit.state.cars[name] = { ...car, ...changes }; render(value => value + 1); };
  const updateExtra = (index, changes) => update({ extras: car.extras.map((row, rowIndex) => rowIndex === index ? { ...row, ...changes } : row) });
  const updateExtraField = (index, changes) => {
    const next = { ...car.extras[index], ...changes };
    const empty = !String(next.name ?? '').trim() && !String(next.amount ?? '').trim();
    updateExtra(index, { ...changes, pending: empty && !domain.isTimesTimeFeeExtra(next) });
  };
  const movement = car.extras.find(row => domain.isTimesRentalCar(car) ? domain.isTimesDistanceFeeExtra(row) : domain.isGasMovementFeeExtra(row));
  const movementLabel = domain.isTimesRentalCar(car) ? 'タイムズ移動料金' : 'ガソリン代';
  const movementAmount = calculatedCar?.movementAmount ?? 0;
  const movementStatus = getMovementInputStatus(car, domain);
  const movementErrors = movementStatus.errors;
  const movementFields = movementStatus.fields;
  const firstMovementError = movementFields.find(field => movementErrors[field.key]);
  const movementComplete = movementStatus.kind === 'ready';
  const movementValid = movementStatus.kind !== 'invalid';
  const editable = car.extras.map((row, index) => ({ row, index })).filter(({ row }) => !domain.isDriverRewardExtra(row) && !domain.isTimesDistanceFeeExtra(row) && !domain.isGasMovementFeeExtra(row));
  const hasNegativeMovement = movementFields.some(({ key }) => hasNegativeValue(car[key]));
  const hasNegativeExpense = editable.some(({ row }) => hasNegativeValue(row.amount));
  const validationMessage = hasNegativeExpense ? negativeMoneyText : hasNegativeMovement ? '移動距離・燃費・ガソリン単価は0以上の数値で入力してください。' : '';
  const getCostId = (row, index) => row.id || `extra-${index}`;
  const activeExtra = editable.find(({ row, index }) => getCostId(row, index) === activeCostId);
  const expenseFieldErrors = getExpenseFieldErrors(activeExtra?.row);
  const expenseComplete = Object.values(expenseFieldErrors).every(message => !message);
  const candidates = getExtraCandidates(view === 'expense' ? liveState : edit.state, domain, car);
  function changeView(nextView) { setContentAtBottom(false); setView(nextView); }
  function beginOperationEdit() {
    if (edit?.session && !edit.session.closed) runtime.store.cancelEdit(edit.session);
    const currentData = runtime.store.domain.settlementInput(runtime.store.getSnapshot()).data;
    const currentCar = currentData.cars.find(item => participantId ? item.participantId === participantId : item.name === name);
    if (!currentCar) throw new Error('対象の車が見つかりません。画面を開き直してください。');
    const next = beginSettlementEdit(runtime.store, { car: currentCar });
    next.state.cars[name] = domain.ensureTimesRentalExtras(next.state.cars[name]);
    setEdit(next);
    onEditChange(next);
    return next;
  }
  function refreshList(focusId = returnFocusId) {
    if (edit?.session && !edit.session.closed) runtime.store.cancelEdit(edit.session);
    const currentData = runtime.store.domain.settlementInput(runtime.store.getSnapshot()).data;
    const currentCar = currentData.cars.find(item => participantId ? item.participantId === participantId : item.name === name);
    if (!currentCar) { onClose(false); return; }
    const next = beginSettlementEdit(runtime.store, { car: currentCar });
    setEdit(next);
    onEditChange(next);
    setReturnFocusId(focusId);
    setError('');
    changeView('expense');
  }
  function handleModalScroll(event) {
    if (!['expense', 'extra', 'movement', 'distance-guide'].includes(view) || !event.target?.classList?.contains('cds--modal-content')) return;
    const content = event.target;
    const hasOverflow = content.scrollHeight > content.clientHeight + 1;
    const atBottom = !hasOverflow || content.scrollTop + content.clientHeight >= content.scrollHeight - 2;
    setContentAtBottom(current => current === atBottom ? current : atBottom);
  }
  function setRentalType(rentalType) { update(domain.ensureTimesRentalExtras({ ...car, rentalType })); }
  function setMovementType(type) {
    const index = car.extras.findIndex(row => domain.isTimesRentalCar(car) ? domain.isTimesDistanceFeeExtra(row) : domain.isGasMovementFeeExtra(row));
    if (index >= 0) updateExtra(index, { type });
    else update({ extras: [...car.extras, { id: domain.createSettlementExtraId(), name: 'ガソリン代', amount: '', type }] });
  }
  function openMovementEditor() {
    try {
      beginOperationEdit();
      setMovementTouched({});
      setMovementAttempted(false);
      setReturnFocusId('#settlement-movement-edit');
      changeView('movement');
    } catch (caught) { setError(caught.message); }
  }
  function addExtra() {
    try {
      const next = beginOperationEdit();
      const row = { id: domain.createSettlementExtraId(), name: '', amount: '', type: 'split', pending: true };
      next.state.cars[name] = { ...next.state.cars[name], extras: [...next.state.cars[name].extras, row] };
      setEdit(next);
      setActiveCostId(row.id);
      setExtraMode('add');
      setExpenseTouched({});
      setExpenseAttempted(false);
      setRemovedExpense(null);
      setReturnFocusId('#settlement-cost-add');
      setError('');
      changeView('extra');
    } catch (caught) { setError(caught.message); }
  }
  function openExtraEditor(id, focusId) {
    try {
      beginOperationEdit();
      setActiveCostId(id);
      setExtraMode('edit');
      setExpenseTouched({});
      setExpenseAttempted(false);
      setReturnFocusId(focusId);
      setError('');
      changeView('extra');
    } catch (caught) { setError(caught.message); }
  }
  async function addCandidate(candidate) {
    if (saving) return;
    let next;
    try {
      next = beginOperationEdit();
      const row = { id: domain.createSettlementExtraId(), ...candidate, pending: false };
      next.state.cars[name] = { ...next.state.cars[name], extras: [...next.state.cars[name].extras, row] };
      assertSettlementExtraTargetCurrent(runtime.store, next, { id: row.id, expected: null, intended: row });
      setSaving(true);
      await commitSettlementEdit(runtime, next);
      onNotice(`${candidate.name}を追加しました。`);
      refreshList('#settlement-cost-add');
    } catch (caught) { setError(caught.message); }
    finally { setSaving(false); }
  }
  async function removeActiveExtra() {
    if (!activeExtra || extraMode !== 'edit' || domain.isTimesTimeFeeExtra(activeExtra.row)) return;
    if (saving) return;
    const { row, index } = activeExtra;
    const original = runtime.store.domain.settlementInput(edit.session.base).state.cars[name]?.extras?.find(item => item.id === row.id) || null;
    try {
      assertSettlementExtraTargetCurrent(runtime.store, edit, { id: row.id, expected: original, intended: null });
      edit.state.cars[name] = { ...edit.state.cars[name], extras: edit.state.cars[name].extras.filter(item => item.id !== row.id) };
      setSaving(true);
      setError('');
      await commitSettlementEdit(runtime, edit);
      setRemovedExpense({ row, index });
      setActiveCostId('movement');
      setExpenseAttempted(false);
      setExpenseTouched({});
      refreshList('#settlement-cost-add');
    } catch (caught) { setError(caught.message); }
    finally { setSaving(false); }
  }
  async function undoRemoveExpense() {
    if (!removedExpense || saving) return;
    const { row, index } = removedExpense;
    let next;
    try {
      next = beginOperationEdit();
      assertSettlementExtraTargetCurrent(runtime.store, next, { id: row.id, expected: null, intended: row });
      const extras = [...next.state.cars[name].extras];
      extras.splice(Math.max(0, Math.min(index, extras.length)), 0, row);
      next.state.cars[name] = { ...next.state.cars[name], extras };
      setSaving(true);
      await commitSettlementEdit(runtime, next);
      setRemovedExpense(null);
      refreshList(`#settlement-extra-edit-${index}`);
    } catch (caught) { setError(caught.message); }
    finally { setSaving(false); }
  }
  useEffect(() => {
    const firstExpenseError = ['name', 'amount'].find(key => expenseFieldErrors[key]);
    const movementFocusId = firstMovementError?.key === 'dist' ? 'distance' : firstMovementError?.key;
    const selector = view === 'expense' ? returnFocusId : view === 'extra' ? (expenseAttempted && firstExpenseError ? `#settlement-extra-${firstExpenseError}-${activeExtra?.index ?? 0}` : `#settlement-extra-name-${activeExtra?.index ?? 0}`) : view === 'movement' ? (movementAttempted && movementFocusId ? `#settlement-${movementFocusId}` : '#settlement-rental-type') : '#distance-guide-open-maps';
    const timer = setTimeout(() => {
      document.querySelector(selector)?.focus();
      if (view === 'movement' || view === 'distance-guide') {
        const content = document.querySelector('.settlement-car-modal .cds--modal-content');
        if (content) setContentAtBottom(content.scrollHeight <= content.clientHeight + 1);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [view, activeExtra?.index, returnFocusId, movementAttempted, expenseAttempted]);
  useEffect(() => {
    if (!['expense', 'extra'].includes(view)) {
      setContentHasOverflow(false);
      return undefined;
    }
    const body = document.querySelector('.settlement-car-modal .cds--modal-content');
    const content = body?.querySelector('.settlement-car-form');
    if (!body || !content) return undefined;
    const measure = () => {
      const hasOverflow = body.scrollHeight > body.clientHeight + 1;
      const atBottom = !hasOverflow || body.scrollTop + body.clientHeight >= body.scrollHeight - 2;
      setContentHasOverflow(current => current === hasOverflow ? current : hasOverflow);
      setContentAtBottom(current => current === atBottom ? current : atBottom);
    };
    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(body);
    resizeObserver.observe(content);
    const mutationObserver = new MutationObserver(measure);
    mutationObserver.observe(content, { childList: true, subtree: true, characterData: true });
    return () => { resizeObserver.disconnect(); mutationObserver.disconnect(); };
  }, [view, activeCostId, car.extras.length, candidates.length]);
  async function save() {
    if (composing || saving) return;
    if (view === 'movement' && !movementValid) { setMovementAttempted(true); setError(''); return; }
    if (view === 'extra' && !expenseComplete) { setExpenseAttempted(true); return; }
    if (!['extra', 'movement'].includes(view) || !edit?.session || edit.session.closed) return;
    let successLabel;
    if (view === 'extra') {
      const { row, index } = activeExtra;
      const intended = { ...row, pending: false };
      const expected = runtime.store.domain.settlementInput(edit.session.base).state.cars[name]?.extras?.find(item => item.id === row.id) || null;
      try {
        assertSettlementExtraTargetCurrent(runtime.store, edit, { id: row.id, expected, intended });
      } catch (caught) { setError(caught.message); return; }
      edit.state.cars[name] = { ...edit.state.cars[name], extras: edit.state.cars[name].extras.map((item, rowIndex) => rowIndex === index ? intended : item) };
      successLabel = `${intended.name}を保存しました。`;
    } else {
      successLabel = `${movementLabel}を保存しました。`;
    }
    setSaving(true);
    setError('');
    const before = getSettlementAmountSnapshot(runtime.store);
    try {
      await commitSettlementEdit(runtime, edit);
      onNotice(settlementSaveNotice(successLabel, before, getSettlementAmountSnapshot(runtime.store)));
      setSaving(false);
      refreshList(view === 'extra' ? `#settlement-extra-edit-${activeExtra?.index ?? 0}` : '#settlement-movement-edit');
    }
    catch (caught) { setError(caught.message); setSaving(false); }
  }
  const primaryLabel = view === 'expense' ? '閉じる' : ['extra', 'movement'].includes(view) ? '保存' : undefined;
  const primaryDisabled = saving || composing;
  const back = () => changeView(view === 'distance-guide' ? 'movement' : 'expense');
  const submit = () => { if (view === 'expense') onClose(false); else if (view === 'extra') { setExpenseAttempted(true); void save(); } else if (view === 'movement') { setMovementAttempted(true); void save(); } };
  function openGoogleMaps() {
    writeDistanceGuideHidden(runtime.preferenceStorage, distanceGuideHidden);
    try {
      const baseState = domain.normalizeSettlementState(runtime.store.domain.settlementInput(edit.session.base).state);
      const draftState = domain.normalizeSettlementState(edit.state);
      writeSettlementCarCheckpoint(sessionStorageOrNull(), {
        roomId: runtime.roomId,
        carName: name,
        baseCar: baseState.cars[name],
        draftCar: draftState.cars[name],
        resetGeneration: runtime.store.getSnapshot().resetGeneration,
      });
    } catch { /* Manual distance entry remains available when tab storage is blocked. */ }
    if (view === 'distance-guide') changeView('movement');
  }
  const returnToList = () => refreshList(view === 'extra' ? `#settlement-extra-edit-${activeExtra?.index ?? 0}` : '#settlement-movement-edit');
  const modalHeading = view === 'distance-guide' ? 'Googleマップで移動距離を確認' : view === 'movement' ? `${movementLabel}を設定` : view === 'extra' ? (extraMode === 'add' ? '費用を追加' : '費用を編集') : '費用一覧';
  return <ComposedModal className={`app-modal settlement-car-modal settlement-task-modal${view === 'movement' ? ' settlement-movement-modal' : view === 'distance-guide' ? ' settlement-distance-guide-modal' : ''}${contentAtBottom ? ' settlement-modal-at-bottom' : ''}`} onScrollCapture={handleModalScroll} open size={view === 'distance-guide' ? 'lg' : view === 'movement' ? 'md' : 'sm'} aria-label={`${name}車：${modalHeading}`} launcherButtonRef={launcherButtonRef} onClose={() => onClose(false)} preventCloseOnClickOutside selectorPrimaryFocus={view === 'distance-guide' ? '#distance-guide-open-maps' : view === 'movement' ? '#settlement-rental-type' : view === 'extra' ? `#settlement-extra-name-${activeExtra?.index ?? 0}` : returnFocusId}>
    <ModalHeader label={`${name}車`} title={modalHeading} iconDescription="閉じる" />
    <ModalBody hasScrollingContent={view === 'movement' || view === 'distance-guide' || (['expense', 'extra'].includes(view) && contentHasOverflow)} aria-labelledby="settlement-car-modal-region-title">
      <span id="settlement-car-modal-region-title" className="cds--visually-hidden">{name}車：{modalHeading}の内容</span>
    {view === 'expense' && <div className="form-stack settlement-car-form" onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}>
      {(error || validationMessage) && <InlineNotification kind="error" title="入力内容を確認してください" subtitle={error || validationMessage} hideCloseButton lowContrast />}
      {removedExpense && <Callout className="settlement-cost-deleted" kind="success" titleId="settlement-cost-deleted-title" title={`${removedExpense.row.name || '費用'}を削除しました`} actionButtonLabel="元に戻す" onActionButtonClick={undoRemoveExpense} lowContrast />}
      <section className="settlement-form-section" aria-label="車両費用の編集">
      <ContainedList className="settlement-cost-editor" kind="disclosed" size="sm" label={<span className="cds--visually-hidden">車両費用</span>}>
          <ContainedListItem className="settlement-cost-list-item" action={<Button id="settlement-movement-edit" kind="ghost" size={isMobile ? 'md' : 'sm'} aria-label={`${movementLabel}の計算条件を編集`} onClick={openMovementEditor}>編集</Button>}>
            <div className="settlement-cost-summary"><span className="settlement-cost-summary__details"><span className="settlement-cost-summary__name">{movementLabel}</span><span className="settlement-cost-summary__meta">{extraTypeLabel(movement?.type || 'split')}{!movementComplete && <span className="settlement-cost-summary__status">{movementStatus.kind === 'invalid' ? '入力内容を確認' : `${movementStatus.missingFields.map(field => field.label).join('・')}が未入力`}</span>}</span></span><strong className="settlement-cost-summary__amount">{movementComplete ? money(movementAmount) : '未計算'}</strong></div>
          </ContainedListItem>
          {editable.map(({ row, index }) => {
            const id = getCostId(row, index);
            const rawAmount = String(row.amount ?? '').trim();
            const signedAmount = domain.getSignedSettlementExtraAmount(row);
            const fieldErrors = getExpenseFieldErrors(row);
            const amount = rawAmount && !fieldErrors.amount ? money(signedAmount) : (rawAmount ? '入力内容を確認' : '金額未入力');
            return <Fragment key={id}>
              <ContainedListItem className="settlement-cost-list-item" action={<Button id={`settlement-extra-edit-${index}`} kind="ghost" size={isMobile ? 'md' : 'sm'} aria-label={`${row.name || '費用'}を編集`} onClick={() => openExtraEditor(id, `#settlement-extra-edit-${index}`)}>編集</Button>}>
                <div className="settlement-cost-summary"><span className="settlement-cost-summary__details"><span className="settlement-cost-summary__name">{row.name || '新しい費用'}</span><span className="settlement-cost-summary__meta">{extraTypeLabel(row.type)}{(!String(row.name ?? '').trim() || !rawAmount || fieldErrors.amount) && <span className="settlement-cost-summary__status">{fieldErrors.amount || fieldErrors.name}</span>}</span></span><strong className="settlement-cost-summary__amount">{amount}</strong></div>
              </ContainedListItem>
            </Fragment>;
          })}
        </ContainedList>
        <Button id="settlement-cost-add" className="settlement-cost-add-action" kind="ghost" size="sm" renderIcon={Add} onClick={addExtra}>新しい費用を追加</Button>
      {candidates.length > 0 && <section className="settlement-extra-candidates" aria-labelledby="settlement-extra-candidates-title"><h3 id="settlement-extra-candidates-title">企画内の費用</h3><ContainedList kind="disclosed" size="sm" label={<span className="cds--visually-hidden">企画内で登録済みの費用</span>}>{candidates.map(candidate => <ContainedListItem key={candidate.key} className="settlement-extra-candidate" action={<Button kind="ghost" size={isMobile ? 'md' : 'sm'} disabled={saving} onClick={() => addCandidate(candidate)}>追加</Button>}><div className="settlement-extra-candidate__details"><strong>{candidate.name}</strong><span>{money(candidate.amount)} ・ {extraTypeLabel(candidate.type)}</span></div></ContainedListItem>)}</ContainedList></section>}</section>
    </div>}
    {view === 'extra' && activeExtra && <div className="form-stack settlement-car-form settlement-cost-editor-form" onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}>
      {error && <InlineNotification kind="error" title="入力内容を確認してください" subtitle={error} hideCloseButton lowContrast />}
      <section className="settlement-form-section" aria-label="費用の入力">
        <div className="settlement-cost-editor-fields">
          <TextInput id={`settlement-extra-name-${activeExtra.index}`} labelText="費用名" invalid={!!expenseFieldErrors.name && (expenseTouched.name || expenseAttempted || !!String(activeExtra.row.amount ?? '').trim())} invalidText={expenseFieldErrors.name} value={activeExtra.row.name} readOnly={domain.isTimesTimeFeeExtra(activeExtra.row)} placeholder="例：駐車場代" onBlur={() => setExpenseTouched(current => ({ ...current, name: true }))} onChange={event => { updateExtraField(activeExtra.index, { name: event.target.value }); setError(''); }} />
          <TextInput id={`settlement-extra-amount-${activeExtra.index}`} labelText="金額（円）" inputMode="numeric" invalid={!!expenseFieldErrors.amount && (expenseTouched.amount || expenseAttempted || !!String(activeExtra.row.amount ?? '').trim())} invalidText={expenseFieldErrors.amount || negativeMoneyText} value={activeExtra.row.amount} onBlur={() => setExpenseTouched(current => ({ ...current, amount: true }))} onChange={event => { updateExtraField(activeExtra.index, { amount: event.target.value }); setError(''); }} />
        </div>
        <CostTypeControl domain={domain} id={`settlement-extra-type-${activeExtra.index}`} type={activeExtra.row.type} onChange={type => updateExtra(activeExtra.index, { type })} />
        {expenseComplete && domain.isNegativeSettlementExtraType(domain.normalizeSettlementExtraType(activeExtra.row.type))
          && <div className="settlement-extra-preview" role="status">{`${domain.getSettlementExtraBaseType(activeExtra.row.type) === 'club' ? '部費' : '集金'}から ${money(domain.getSignedSettlementExtraAmount(activeExtra.row))}`}</div>}
        {extraMode === 'edit' && !domain.isTimesTimeFeeExtra(activeExtra.row) && <div className="settlement-cost-delete-action"><Button kind="danger--ghost" size={isMobile ? 'md' : 'sm'} renderIcon={TrashCan} disabled={saving} onClick={removeActiveExtra}>この費用を削除</Button></div>}
      </section>
    </div>}
    {view === 'movement' && <MovementSettingsView car={car} domain={domain} isMobile={isMobile} movementAmount={movementAmount} movementLabel={movementLabel} movementType={movement?.type} movementStatus={movementStatus} movementErrors={movementErrors} movementTouched={movementTouched} movementAttempted={movementAttempted} movementComplete={movementComplete} showDistanceGuide={!distanceGuideHidden} onBlurField={key => setMovementTouched(current => ({ ...current, [key]: true }))} onOpenGuide={() => changeView('distance-guide')} onRentalType={setRentalType} onMovementType={setMovementType} onUpdate={update} />}
    {view === 'distance-guide' && <DistanceGuide checked={distanceGuideHidden} onCheckedChange={setDistanceGuideHidden} onOpenMaps={openGoogleMaps} />}
    </ModalBody>
    <ModalFooter primaryButtonText={primaryLabel} secondaryButtons={view === 'expense' ? [] : [{ buttonText: ['extra', 'movement'].includes(view) ? 'キャンセル' : '戻る', onClick: ['extra', 'movement'].includes(view) ? returnToList : back }]} primaryButtonDisabled={primaryDisabled} onRequestSubmit={submit} onRequestClose={() => onClose(false)} />
  </ComposedModal>;
}

function CollectionPrompt({ value, onChange, onSave, onClose }) {
  return <Modal className="app-modal" open size="xs" modalHeading="集金済みにする" closeButtonLabel="閉じる" primaryButtonText="集金済みにする" secondaryButtonText="キャンセル" onRequestSubmit={onSave} onRequestClose={onClose} preventCloseOnClickOutside selectorPrimaryFocus="#settlement-collector">
    <TextInput id="settlement-collector" labelText="支払った人の名前（任意）" value={value} onChange={event => onChange(event.target.value)} />
  </Modal>;
}

const workSections = [
  { id: 'expenses', label: '車の費用' },
  { id: 'collection', label: '集金・返金' },
  { id: 'funding', label: '部費' },
  { id: 'payout', label: '支払い' },
];
const workSectionForTarget = id => ({
  'settlement-vehicles': 'expenses',
  'settlement-approval': 'expenses',
  'settlement-collection': 'collection',
  'settlement-funding': 'funding',
  'settlement-payout': 'payout',
})[id];
export default function Settlement({ runtime, room, eventType, active = true, onNotice, onOpenParticipantRegistration, onChooseParticipants, onOpenSettings, onOpenCarSetup, carTabEnabled = false, participantStartRef, openSettingsRequestId = null, onSettingsRequestHandled, openCollectionRequestId, onCollectionRequestHandled, settlementSectionRequest, roomStatus }) {
  const { data, state } = runtime.store.domain.settlementInput(room);
  const isMobile = useMediaQuery('(max-width: 671px)');
  const settlement = runtime.store.domain.settlement;
  const result = settlement.calculateSettlement(data, state);
  const funding = eventType && !result.isStandaloneSettlement && !room.settlement?.standalone?.enabled
    ? settlementFunding(room, runtime.store.domain) : null;
  const [approvalSaving, setApprovalSaving] = useState(false);
  const [workSection, setWorkSection] = useState('expenses');
  const hasWorkSections = Boolean(funding);
  const showWork = section => !hasWorkSections || workSection === section;
  useEffect(() => {
    if (!active || !hasWorkSections || !settlementSectionRequest) return;
    const section = workSectionForTarget(settlementSectionRequest.id);
    setWorkSection(section || 'expenses');
    if (!section || section === 'collection') return;
    const id = settlementSectionRequest.id === 'settlement-vehicles' ? 'settlement-expenses' : settlementSectionRequest.id;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.focus());
    return () => cancelAnimationFrame(frame);
  }, [active, hasWorkSections, settlementSectionRequest]);
  const [approvalError, setApprovalError] = useState('');
  const amountsProvisional = Boolean(funding && !funding.approvalCurrent);
  const requiresCurrentApproval = view => Boolean(funding && view.known && view.remaining !== 0 && !view.archived);
  const approvalBlocksTransfer = view => requiresCurrentApproval(view) && !funding.approvalCurrent;
  const hasFormApplication = runtime.store.domain.applicants.validApplicationSync(room.meta?.applicationSync);
  const issues = settlement.getSettlementIssues(data, state, result);
  const transfers = settlementTransfers(room, runtime.store.domain);
  const overview = getSettlementOverview(data, state, result, settlement, issues.messages.filter(message => !isMovementCalculationIssue(message)));
  const visibleIssues = issues.messages.filter(message => !isMovementCalculationIssue(message) && !isExpenseInputIssue(message));
  const settlementStartRef = useRef(null);
  const settlementSettingsTriggerRef = useRef(null);
  const emptyVehicleActionRef = useRef(null);
  const paymentHeadingRef = useRef(null);
  const carLauncherElement = useRef(null);
  const carLauncherFallbackElement = useRef(null);
  const carLauncherButtonRef = useMemo(() => ({ get current() {
    const isVisible = element => {
      if (!element?.isConnected || element.closest('[hidden]')) return false;
      const bounds = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      return bounds.width > 0 && bounds.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
    };
    return isVisible(carLauncherElement.current) ? carLauncherElement.current
      : isVisible(carLauncherFallbackElement.current) ? carLauncherFallbackElement.current
        : paymentHeadingRef.current;
  } }), []);
  const lastHandledSettingsRequest = useRef(0);
  const [transferDialog, setTransferDialog] = useState(null);
  const [transferSaving, setTransferSaving] = useState(false);
  const [transferError, setTransferError] = useState('');
  const transferBlocked = transferSaving || roomStatus?.pendingSettlementTransfer;
  const [carEdit, setCarEdit] = useState(null);
  const checkpointRestoreAttempted = useRef('');
  const [driverNameEdit, setDriverNameEdit] = useState(null);
  const standaloneDriverMenus = useRef(new Map());
  const [collector, setCollector] = useState(null);
  const [memo, setMemo] = useState(null);
  const [memoEditing, setMemoEditing] = useState(false);
  const memoActionRef = useRef(null);
  const memoFocusReturn = useRef(false);
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [collectionView, setCollectionView] = useState('all');
  const [pendingCollectionFocus, setPendingCollectionFocus] = useState(false);
  useEffect(() => {
    if (roomStatus?.hasLoadedRoom === false || carEdit) return;
    const attemptedKey = `${runtime.roomId}:${room.resetGeneration ?? 0}`;
    if (checkpointRestoreAttempted.current === attemptedKey) return;
    const checkpoint = readSettlementCarCheckpoint(sessionStorageOrNull(), runtime.roomId);
    if (!checkpoint) { checkpointRestoreAttempted.current = attemptedKey; return; }
    checkpointRestoreAttempted.current = attemptedKey;
    if (checkpoint.resetGeneration !== runtime.store.getSnapshot().resetGeneration) {
      clearSettlementCarCheckpoint(sessionStorageOrNull(), runtime.roomId);
      return;
    }
    const currentCar = data.cars.find(car => car.name === checkpoint.carName);
    if (!currentCar) {
      clearSettlementCarCheckpoint(sessionStorageOrNull(), runtime.roomId);
      onNotice('編集中の車が見つかりません。現在の企画を確認してください。');
      return;
    }
    const sameValue = (left, right) => {
      if (Object.is(left, right)) return true;
      if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
      if (Array.isArray(left) || Array.isArray(right)) return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((value, index) => sameValue(value, right[index]));
      const leftKeys = Object.keys(left).sort();
      const rightKeys = Object.keys(right).sort();
      return sameValue(leftKeys, rightKeys) && leftKeys.every(key => sameValue(left[key], right[key]));
    };
    const currentState = settlement.normalizeSettlementState(state);
    if (!sameValue(currentState.cars[checkpoint.carName], checkpoint.baseCar)) {
      clearSettlementCarCheckpoint(sessionStorageOrNull(), runtime.roomId);
      onNotice('別の端末で車の費用が更新されたため、未保存の入力は復元していません。');
      return;
    }
    const edit = beginSettlementEdit(runtime.store, { car: currentCar });
    edit.state.cars[checkpoint.carName] = structuredClone(checkpoint.draftCar);
    edit.restoredView = 'movement';
    setCarEdit(edit);
  }, [runtime, room, roomStatus?.hasLoadedRoom, carEdit, data.cars, state, settlement, onNotice]);
  const collectionTriggerRef = useRef(null);
  const collectionSectionTriggerRef = useRef(null);
  const handledCollectionRequest = useRef(null);
  const hasUnsettledCollections = transfers.collections.some(row => !row.known || row.remaining !== 0);
  useEffect(() => {
    if (!openCollectionRequestId) {
      handledCollectionRequest.current = null;
      return;
    }
    if (handledCollectionRequest.current === openCollectionRequestId || roomStatus?.hasLoadedRoom === false) return;
    if (result.participants.length && data.cars.length && !carEdit && !collectionSectionTriggerRef.current && workSection !== "collection") {
      setWorkSection("collection");
      return;
    }
    handledCollectionRequest.current = openCollectionRequestId;
    const launcher = collectionSectionTriggerRef.current;
    if (launcher && result.participants.length && !carEdit) {
      collectionTriggerRef.current = launcher;
      setCollectionView(hasUnsettledCollections ? 'unpaid' : 'all');
      setCollectionOpen(true);
    }
    onCollectionRequestHandled?.(openCollectionRequestId);
  }, [openCollectionRequestId, onCollectionRequestHandled, settlementSectionRequest, roomStatus?.hasLoadedRoom, result.participants.length, data.cars.length, carEdit, workSection, hasUnsettledCollections]);
  useEffect(() => {
    if (!pendingCollectionFocus || !collectionOpen) return undefined;
    const timer = setTimeout(() => {
      const modal = document.getElementById('settlement-collection-modal');
      const target = modal?.querySelector('.settlement-collection-row button:not(:disabled)')
        || modal?.querySelector('.cds--content-switcher-btn[aria-selected="true"]');
      target?.focus();
      setPendingCollectionFocus(false);
    }, 150);
    return () => clearTimeout(timer);
  }, [collectionOpen, collectionView, pendingCollectionFocus]);
  useEffect(() => {
    if (memoEditing) {
      requestAnimationFrame(() => document.getElementById('settlement-memo-editor')?.focus());
      return undefined;
    }
    if (!memoFocusReturn.current) return undefined;
    memoFocusReturn.current = false;
    requestAnimationFrame(() => memoActionRef.current?.focus());
    return undefined;
  }, [memoEditing]);
  useEffect(() => {
    if (!openSettingsRequestId || openSettingsRequestId <= lastHandledSettingsRequest.current) return;
    lastHandledSettingsRequest.current = openSettingsRequestId;
    onOpenSettings?.({ standalone: true, launcherButtonRef: settlementStartRef });
    onSettingsRequestHandled?.(openSettingsRequestId);
  }, [openSettingsRequestId, onOpenSettings, onSettingsRequestHandled]);
  function closeEdit(setter, edit, saved) { if (!saved && edit && !edit.session.closed) runtime.store.cancelEdit(edit.session); setter(null); }
  function openCar(car, event, fallbackRef) {
    carLauncherElement.current = event?.currentTarget || null;
    carLauncherFallbackElement.current = fallbackRef?.current || null;
    const edit = beginSettlementEdit(runtime.store, { car });
    edit.state.cars[car.name] = settlement.ensureTimesRentalExtras(edit.state.cars[car.name]);
    setCarEdit(edit);
  }
  function closeCarEditor(saved) {
    clearSettlementCarCheckpoint(sessionStorageOrNull(), runtime.roomId);
    closeEdit(setCarEdit, carEdit, saved);
    requestAnimationFrame(() => carLauncherButtonRef.current?.focus());
  }
  function openDriverNameEditor(car) {
    try {
      const edit = beginStandaloneDriverNameEdit(runtime.store, car.standaloneIndex);
      const launcher = standaloneDriverMenus.current.get(car.standaloneIndex);
      setDriverNameEdit({ edit, launcherButtonRef: { current: launcher } });
    } catch (error) { onNotice(error.message || '運転手の名前を編集できませんでした。'); }
  }
  function openTransfer(view, event, fallbackRef) {
    setTransferError('');
    setTransferDialog({ view, returnCollection: collectionOpen, launcher: { current: event?.currentTarget || fallbackRef?.current } });
    if (collectionOpen) setCollectionOpen(false);
  }
  async function recordTransfer(view, options = {}, launcher, returnToCollection = false) {
    setTransferSaving(true); setTransferError('');
    try {
      const recordingNewAmount = options.confirmActual === undefined && !options.cancelId;
      if (recordingNewAmount && requiresCurrentApproval(view)) {
        if (!funding.approvalCurrent) throw new Error('費用と精算額を確認してください。');
        const approval = funding.precondition.find(condition => condition.path === 'settlement/funding');
        await saveTransfer(runtime, { ...view, precondition: [...view.precondition, approval] }, options);
      } else {
        await saveTransfer(runtime, view, options);
      }
      if (transferDialog?.returnCollection) setCollectionOpen(true);
      const returnTarget = transferDialog?.launcher?.current || launcher;
      setTransferDialog(null);
      requestAnimationFrame(() => { if (returnTarget?.isConnected) returnTarget.focus(); });
      if (collectionView === 'unpaid') setPendingCollectionFocus(true);
      onNotice('受け渡しの金額を記録しました。');
      return true;
    } catch (error) {
      setTransferError(error.message || '記録を保存できませんでした。');
      setTransferDialog(current => current || { view, returnCollection: returnToCollection, launcher: { current: launcher } });
      return false;
    } finally { setTransferSaving(false); }
  }
  async function markCollected() {
    const view = transfers.collections.find(view => view.name === collector.name);
    const label = collector.value || collector.name;
    setCollector(null);
    const saved = await recordTransfer(view, { collector: label }, undefined, true);
    if (saved) setCollectionOpen(true);
  }
  function setCollectionStatus(person, checked, event) {
    const view = transfers.collections.find(view => view.name === person.name);
    if (!view.known || view.remaining === 0 || approvalBlocksTransfer(view)) return openTransfer(view, event);
    if (result.isStandaloneSettlement && view.remaining > 0) {
      setCollector({ name: person.name, value: state.paidBy[person.name] || '' }); setCollectionOpen(false); return;
    }
    void recordTransfer(view, {}, event?.currentTarget);
  }
  async function copyUnpaid() {
    if (amountsProvisional || overview.provisional) return;
    const names = transfers.collections.filter(view => !view.known || view.remaining !== 0).map(view => view.name);
    if (!names.length) { onNotice('未精算の人はいません。'); return; }
    try { await navigator.clipboard.writeText(names.join('、')); onNotice(`未精算の${names.length}人の名前をコピーしました。`); }
    catch { onNotice('名前をコピーできませんでした。'); }
  }
  function saveMemo() {
    if (memo === null) return;
    if (memo !== state.memo) runtime.store.command('settlement', { state: { ...state, memo } });
    memoFocusReturn.current = true;
    setMemo(null); setMemoEditing(false); onNotice('精算メモを保存しました。');
  }
  function openMemoEditor() { memoFocusReturn.current = false; setMemo(state.memo || ''); setMemoEditing(true); }
  function closeMemoEditor() { memoFocusReturn.current = true; setMemo(null); setMemoEditing(false); }
  const countOnlyNeedsCounts = room.settlement?.standalone?.enabled === true && !result.isStandaloneSettlement;
  const hasTransferRecords = funding?.hasRecords || Object.keys(room.settlement?.transferAccounts || {}).length > 0
    || Object.values(state.paid || {}).some(Boolean) || Object.values(state.driverPaid || {}).some(Boolean);
  const guidedStart = eventType && !result.isStandaloneSettlement && !countOnlyNeedsCounts && !hasTransferRecords;
  if (guidedStart && (!result.participants.length || !data.cars.length)) {
    const hasPeople = result.participants.length > 0;
    return <section className="settlement-page"><InitialEmptyState
      headingId="settlement-initial-heading"
      title={hasPeople ? '先に車を登録する' : '先に参加者を決める'}
      description={hasPeople ? '車割で運転手と車を登録すると、ここで車ごとの費用を入力できます。' : '参加者と車が決まると、車ごとの費用を入力できます。'}
      primaryAction={hasPeople ? { label: '車割を開く', onClick: onOpenCarSetup } : { label: '参加者を開く', onClick: onChooseParticipants }}
      roomStatus={roomStatus}
    /></section>;
  }
  if ((countOnlyNeedsCounts || (!result.participants.length && !result.isStandaloneSettlement)) && !Object.keys(room.settlement?.transferAccounts || {}).length && !funding?.hasRecords) return <section className="settlement-page">
    {room.settlement?.standalone?.enabled === true
      ? <div className="initial-empty-state" aria-labelledby="settlement-counts-missing-heading"><h2 id="settlement-counts-missing-heading">人数を設定してください</h2><p>人数だけで精算するには、運転手または同乗者の人数を設定します。</p><Button ref={settlementStartRef} onClick={() => onOpenSettings?.({ standalone: true, launcherButtonRef: settlementStartRef })}>人数を設定</Button><Button kind="ghost" onClick={() => onOpenSettings?.({ launcherButtonRef: settlementStartRef })}>通常の精算に切り替える</Button></div>
      : <InitialEmptyState headingId="settlement-initial-heading" title="精算" description="参加者を登録するか、人数を入力して精算できます。" primaryAction={{ label: '人数だけで精算', buttonRef: settlementStartRef, onClick: () => onOpenSettings?.({ standalone: true, launcherButtonRef: settlementStartRef }) }} alternateAction={{ label: hasFormApplication ? '参加者タブへ' : '参加者を追加', onClick: onOpenParticipantRegistration }} roomStatus={roomStatus} />}
  </section>;
  const memoText = state.memo?.trim();
  const unpaidPeople = result.participants.filter(person => { const view = transfers.collections.find(view => view.name === person.name); return !view.known || view.remaining !== 0; });
  const complete = !overview.provisional && transfers.complete && !transferBlocked
    && (!funding || funding.valid && funding.approvalCurrent && funding.complete);
  function openCollection(event, focusUnpaid = false) {
    collectionTriggerRef.current = event.currentTarget;
    if (focusUnpaid) setCollectionView(unpaidPeople.length ? 'unpaid' : 'all');
    setCollectionOpen(true);
  }
  function openAmountReview() {
    setCollectionOpen(false);
    setWorkSection('expenses');
    requestAnimationFrame(() => document.getElementById('settlement-approval')?.focus());
  }
  async function approveExpenses() {
    setApprovalSaving(true);
    setApprovalError('');
    try {
      await saveSettlementFunding(runtime, funding, { action: 'approve' });
      onNotice('費用と精算額の確認を記録しました。');
      requestAnimationFrame(() => document.getElementById('settlement-approval')?.focus());
    } catch (error) {
      setApprovalError(error.message || '確認を保存できませんでした。');
    } finally {
      setApprovalSaving(false);
    }
  }
  const incompleteVehicle = overview.incomplete > 0 && data.cars.find(car => {
    const expense = getVehicleExpenseStatus(state.cars?.[car.name] || {}, settlement);
    return !expense.hasSavedExpenses || expense.hasPartialExpenses || expense.movement.kind === 'invalid'
      || (expense.movement.missingFields.length > 0 && expense.movement.missingFields.length < expense.movement.fields.length);
  });
  return <section className={hasWorkSections ? "settlement-page settlement-page--focused" : "settlement-page"} aria-label="精算">
    {hasWorkSections && <nav className="settlement-work-navigation" aria-label="精算の作業">
      <ContentSwitcher aria-label="表示する作業" size="md" selectedIndex={workSections.findIndex(item => item.id === workSection)}
        onChange={({ name }) => setWorkSection(name)}>
        {workSections.map(item => <Switch key={item.id} name={item.id} text={item.label} />)}
      </ContentSwitcher>
    </nav>}
    {visibleIssues.map(message => <InlineNotification key={message} kind={message.includes('集金対象外にする企画者を') ? 'info' : 'error'} title="設定を確認してください" subtitle={message} hideCloseButton lowContrast />)}
    {complete && <InlineNotification kind="success" title="精算が完了しました" subtitle={funding ? "集金、部費、運転手への支払いを確認しました。" : "現在の予定額と受け渡し済み額が一致しています。"} hideCloseButton lowContrast />}
    {roomStatus?.pendingSettlementTransfer && <InlineNotification kind="warning" title="受け渡しの記録を保存しています" subtitle="保存が終わってから、次の受け渡しを記録してください。" hideCloseButton lowContrast />}
    {roomStatus?.pendingSettlementTransfer && roomStatus?.kind === 'error' && <Button kind="tertiary" onClick={() => runtime.sync.flush().catch(error => onNotice(error.message))}>未送信の記録を再送</Button>}
    {hasWorkSections && workSection === 'expenses' && <section id="settlement-expenses" className="settlement-expense-list" tabIndex={-1} aria-labelledby="settlement-expenses-heading">
      <div className="settlement-section-heading">
        <h2 id="settlement-expenses-heading">車ごとの費用</h2>
        <Button ref={settlementSettingsTriggerRef} kind="ghost" size="sm" onClick={() => onOpenSettings?.({ launcherButtonRef: settlementSettingsTriggerRef })}>精算設定</Button>
      </div>
      <ul>{data.cars.map(car => {
        const expense = getVehicleExpenseStatus(state.cars?.[car.name] || {}, settlement);
        const editing = expense.hasSavedExpenses;
        return <li key={car.name}>
          <span><strong>{car.name}車</strong><small>{!editing ? '未入力' : expense.hasPartialExpenses ? '内容を確認' : '入力済み'}</small></span>
          <Button kind={editing ? 'ghost' : 'tertiary'} size="md" aria-label={car.name + '車の費用を' + (editing ? '編集' : '入力')}
            onClick={event => openCar(car, event, settlementSettingsTriggerRef)}>{editing ? '編集' : '入力'}</Button>
        </li>;
      })}</ul>
      {!data.cars.length && <Button kind="tertiary" onClick={onOpenCarSetup}>車割を開く</Button>}
    </section>}
    {showWork("expenses") && <Grid condensed className="settlement-overview-grid"><Column sm={4} md={8} lg={16}>
    {funding && <Tile id="settlement-approval" tabIndex={-1} className="settlement-card settlement-workflow-card" aria-labelledby="settlement-approval-heading">
      <h2 id="settlement-approval-heading">精算額の確認</h2>
      {funding.approvalCurrent
        ? <p role="status">費用と精算額は確認済みです。</p>
        : <><p>{funding.approvalRecorded
          ? '確認後に費用や精算の内訳が変わりました。現在の金額を確認してください。'
          : funding.approvalReady
            ? '各車が入力した費用と、集金・部費・支払いに使う金額を確認してください。'
            : '費用の入力が終わっていない車や精算設定を確認してください。'}</p>
          <dl className="settlement-totals">
            <div><dt>1人あたりの集金額</dt><dd>{money(result.perPerson)}</dd></div>
            <div><dt>部費の必要額</dt><dd>{money(funding.planned)}</dd></div>
            <div><dt>運転手との受け渡し（差引）</dt><dd>{money(result.driverTotal)}</dd></div>
          </dl>
          {approvalError && <InlineNotification kind="error" title="確認を保存できませんでした" subtitle={approvalError} hideCloseButton lowContrast />}
          <div className="settlement-workflow-actions">
            {incompleteVehicle
              ? <Button size="sm" onClick={event => openCar(incompleteVehicle, event, settlementSettingsTriggerRef)}>未入力の費用を開く</Button>
              : <Button size="sm" disabled={approvalSaving || transferBlocked || !funding.approvalReady || !funding.valid} onClick={() => void approveExpenses()}>費用と精算額を確認した</Button>}
          </div></>}
      {!funding.valid && <InlineNotification kind="error" title="部費の記録を読み取れません" subtitle="現在の記録を確認してください。" hideCloseButton lowContrast />}
    </Tile>}
    </Column></Grid>}
    {showWork("collection") && <Grid condensed className="settlement-overview-grid"><Column sm={4} md={8} lg={16}>
    <Tile id="settlement-collection" tabIndex={funding ? -1 : undefined} role="region" aria-label="参加者から集金" className="settlement-card settlement-collection-card">
      <div className="settlement-collection-summary">
        <div className="settlement-collection-summary__header">
          <h2 className="settlement-summary-label">参加者からの集金</h2>
          <Button ref={settlementSettingsTriggerRef} className="settlement-settings-action" kind="ghost" size="sm" onClick={() => onOpenSettings?.({ launcherButtonRef: settlementSettingsTriggerRef })}>精算設定</Button>
        </div>
        <div className="settlement-amount-line"><strong className="settlement-collection-summary__amount">{money(result.perPerson)}</strong><span> / 人{overview.provisional || amountsProvisional ? "（暫定）" : ""}</span></div>
        {result.payerCount > 0 && <><ProgressBar label="集金済み" hideLabel value={transfers.paidCount} max={result.payerCount} status={transfers.paidCount === result.payerCount ? 'finished' : 'active'} /><p className="settlement-collection-summary__progress" role="status">{result.payerCount}人中{transfers.paidCount}人から集金済み</p></>}
        {!funding && incompleteVehicle && <Button kind="primary" size="md" onClick={event => openCar(incompleteVehicle, event, settlementSettingsTriggerRef)}>未入力の費用を確認</Button>}
        {overview.provisional && <InlineNotification kind="warning" title={overview.incomplete ? `${overview.incomplete}台の費用を確認してください` : '精算設定を確認してください'} subtitle="入力・設定を直すと集金額が変わる可能性があります。" hideCloseButton lowContrast />}
        {result.payerCount === 0 && result.participants.length > 0 && <div className="settlement-collection-summary__excluded" role="status"><p>全員が集金対象外です</p><Button kind="ghost" size="sm" onClick={() => onOpenSettings?.({ launcherButtonRef: settlementSettingsTriggerRef })}>精算設定</Button></div>}
        <Button ref={collectionSectionTriggerRef} className="settlement-collection-trigger" kind={overview.provisional ? "tertiary" : "primary"} size="md" aria-expanded={collectionOpen} aria-controls="settlement-collection-modal" onClick={event => openCollection(event, hasWorkSections)}>{amountsProvisional ? "集金予定額を見る" : "集金を記録する"}</Button>
      </div>
    </Tile>
    </Column></Grid>}
    <Grid condensed className="settlement-overview-grid"><Column sm={4} md={8} lg={16}>
    {funding && showWork("funding") && <SettlementFunding runtime={runtime} roomName={room.roomName} funding={funding} blocked={transferBlocked || approvalSaving || !funding.valid} onNotice={onNotice} />}
    {showWork("payout") && <Tile id="settlement-vehicles" ref={paymentHeadingRef} tabIndex="-1" className="settlement-card settlement-vehicles-card">
      {data.cars.length === 0 ? <div className="settlement-cars-empty"><p>車が登録されていません</p>{result.isStandaloneSettlement
        ? result.standaloneCounts?.memberCount > 0 && result.standaloneCounts?.driverCount === 0 && <Button ref={emptyVehicleActionRef} kind="primary" onClick={() => onOpenSettings?.({ launcherButtonRef: emptyVehicleActionRef })}>運転手の人数を設定</Button>
        : <Button kind="primary" onClick={onOpenCarSetup}>{carTabEnabled ? '車割を開く' : '車割の表示設定を開く'}</Button>}</div> : <>
      <div className="settlement-section-heading"><h2 id="settlement-payout" tabIndex={-1}>運転手への支払い</h2><span role="status">未記録 {transfers.pending} / {data.cars.length}台</span></div>
      {amountsProvisional && <div><p>金額は暫定です。車の費用を確認すると支払いを記録できます。</p><Button kind="ghost" size="sm" onClick={openAmountReview}>費用と精算額の確認へ</Button></div>}
      <Accordion className="settlement-car-list" align="end" isFlush size="sm">{data.cars.map((car, index) => {
        const calc = result.cars.find(row => row.name === car.name);
        if (!calc) return null;
        const carLabel = `${car.name}車${calc.usesTimesRental ? '（レンタカー）' : ''}`;
        const carId = Number.isInteger(car.standaloneIndex) ? car.standaloneIndex : index;
        const movementLabel = calc.usesTimesRental ? 'タイムズ移動料金' : 'ガソリン代';
        const carState = state.cars?.[car.name] || {};
        const expenseStatus = getVehicleExpenseStatus(carState, settlement);
        const movementComplete = expenseStatus.movement.kind === 'ready';
        const movementHasAnyValue = expenseStatus.movement.fields.some(({ key }) => String(carState[key] ?? '').trim());
        const movementNeedsAttention = expenseStatus.movement.kind === 'invalid'
          || (expenseStatus.movement.kind === 'missing' && (movementHasAnyValue || (calc.usesTimesRental && expenseStatus.hasSavedExpenses)));
        const expenseMessage = expenseStatus.movement.kind === 'invalid'
          ? '入力内容を確認'
          : movementNeedsAttention
            ? `${expenseStatus.movement.missingFields.map(field => field.label).join('・')}が未入力`
            : expenseStatus.hasPartialExpenses ? '費用の入力内容を確認してください' : '';
        const movementItem = { id: `movement-${carId}`, isMovement: true, name: movementLabel, amountValue: calc.movementAmount, type: calc.movementType };
        const splitItems = [...(calc.movementBaseType === 'split' ? [movementItem] : []), ...calc.extras.filter(row => row.baseType === 'split')];
        const clubItems = [...(calc.movementBaseType === 'club' ? [movementItem] : []), ...calc.extras.filter(row => row.baseType === 'club')];
        const adjustmentAmount = amount => {
          const rounded = Math.round(Number(amount) || 0);
          return rounded === 0 ? money(0) : `${rounded < 0 ? '−' : '+'}${money(Math.abs(rounded))}`;
        };
        const renderItems = (items, baseType) => items.filter(row => row.amountValue !== 0).map((row, rowIndex) => <div className="settlement-cost-item" key={row.id || `${row.name}-${rowIndex}`}><span>{row.name || '費用'}{row.isMovement || row.type === baseType ? '' : `（${extraTypeLabel(row.type)}）`}</span><span className="settlement-cost-item-amount">{money(row.amountValue)}</span></div>);
        const hasSplitDetails = splitItems.some(row => row.amountValue !== 0) || calc.splitRound !== 0 || calc.collectionOffset !== 0;
        const hasClubDetails = clubItems.some(row => row.amountValue !== 0) || calc.clubRound !== 0;
        const compactPayment = calc.adjustedClubPay === 0;
        const hasSavedCarExpenses = expenseStatus.hasSavedExpenses;
        const showUnentered = !hasSavedCarExpenses && calc.adjustedTotalPay === 0 && calc.adjustedSplitPay === 0 && calc.adjustedClubPay === 0;
        const driverMenu = result.isStandaloneSettlement && Number.isInteger(car.standaloneIndex) && <OverflowMenu ref={node => node ? standaloneDriverMenus.current.set(car.standaloneIndex, node) : standaloneDriverMenus.current.delete(car.standaloneIndex)} ariaLabel={`${carLabel}の操作`} iconDescription={`${carLabel}の操作`} size={isMobile ? 'lg' : 'sm'} flipped><OverflowMenuItem itemText="運転手の名前を編集" onClick={() => openDriverNameEditor(car)} /></OverflowMenu>;
        const compactItems = [...splitItems, ...clubItems].filter(row => row.amountValue !== 0).map((row, rowIndex) => <div className="settlement-cost-item" key={row.id || `${row.name}-${rowIndex}`}><span>{row.name || '費用'}</span><span className="settlement-cost-item-amount">{money(row.amountValue)}</span></div>);
        const compactAdjustments = <div className="settlement-cost-adjustments">
          {calc.splitRound !== 0 && <div className="settlement-cost-adjustment"><span>端数の切り上げ</span><strong>{adjustmentAmount(calc.splitRound)}</strong></div>}
          {calc.collectionOffset !== 0 && <div className="settlement-cost-adjustment"><span>運転手の参加費を差し引く</span><strong>{money(-Math.abs(calc.collectionOffset))}</strong></div>}
          {calc.clubRound !== 0 && <div className="settlement-cost-adjustment"><span>端数の切り上げ</span><strong>{adjustmentAmount(calc.clubRound)}</strong></div>}
        </div>;
        const details = compactPayment ? <div className="settlement-cost-list">
          {compactItems.length > 0 && <div className="settlement-cost-items">{compactItems}<div className="settlement-cost-subtotal"><span>費用小計</span><strong>{money([...splitItems, ...clubItems].reduce((sum, row) => sum + row.amountValue, 0))}</strong></div></div>}
          {(calc.splitRound !== 0 || calc.collectionOffset !== 0 || calc.clubRound !== 0) && compactAdjustments}
          {compactItems.length === 0 && calc.splitRound === 0 && calc.collectionOffset === 0 && calc.clubRound === 0 && <p className="settlement-cost-empty">内訳に表示する費用はありません。</p>}
        </div> : <div className="settlement-cost-list">
                {hasSplitDetails && <section className="settlement-cost-group" aria-labelledby={`settlement-split-${carId}`}>
                  <h4 id={`settlement-split-${carId}`}>集金から支払う額（{money(calc.adjustedSplitPay)}）</h4>
                  {splitItems.some(row => row.amountValue !== 0) && <div className="settlement-cost-items">{renderItems(splitItems, 'split')}<div className="settlement-cost-subtotal"><span>費用小計</span><strong>{money(splitItems.reduce((sum, row) => sum + row.amountValue, 0))}</strong></div></div>}
                  {(calc.splitRound !== 0 || calc.collectionOffset !== 0) && <div className="settlement-cost-adjustments">
                    {calc.splitRound !== 0 && <div className="settlement-cost-adjustment"><span>端数の切り上げ</span><strong>{adjustmentAmount(calc.splitRound)}</strong></div>}
                    {calc.collectionOffset !== 0 && <div className="settlement-cost-adjustment"><span>運転手の参加費を差し引く</span><strong>{money(-Math.abs(calc.collectionOffset))}</strong></div>}
                  </div>}
                </section>}
                {hasClubDetails && <section className="settlement-cost-group" aria-labelledby={`settlement-club-${carId}`}>
                  <h4 id={`settlement-club-${carId}`}>部費から支払う費用（{money(calc.adjustedClubPay)}）</h4>
                  {clubItems.some(row => row.amountValue !== 0) && <div className="settlement-cost-items">{renderItems(clubItems, 'club')}</div>}
                  {calc.clubRound !== 0 && <div className="settlement-cost-adjustments"><div className="settlement-cost-adjustment"><span>端数の切り上げ</span><strong>{adjustmentAmount(calc.clubRound)}</strong></div></div>}
                </section>}
                {!hasSplitDetails && !hasClubDetails && <p className="settlement-cost-empty">内訳に表示する費用はありません。</p>}
              </div>;
        const transfer = transfers.drivers.find(view => view.name === car.name);
        const transferUI = <div className="settlement-transfer-summary">
          <span>{!transfer.known ? '以前の記録金額を確認してください' : transfer.actual !== 0 ? `受け渡し済み ${money(transfer.actual)}` : showUnentered ? '費用を入力してください' : transfer.planned === 0 ? '支払い不要' : transfer.planned < 0 ? '未受取' : '未払い'}</span>
          {transfer.known && transfer.actual !== 0 && transfer.remaining !== 0 && <strong>差額 {money(transfer.remaining)}</strong>}
          {(!transfer.known || transfer.remaining !== 0 || transfer.events.length > 0) && <Button kind="ghost" size="sm" disabled={transferBlocked || (transfer.known && transfer.remaining !== 0 && !transfer.ready)} onClick={event => {
            if (!transfer.known || transfer.remaining === 0 || approvalBlocksTransfer(transfer)) openTransfer(transfer, event);
            else { const launcher = event.currentTarget; void recordTransfer(transfer, {}, launcher); }
          }}>{approvalBlocksTransfer(transfer) ? '受け渡し記録を確認' : transferAction(transfer)}</Button>}
        </div>;
        return <SettlementPaymentRow key={Number.isInteger(car.standaloneIndex) ? `standalone-${car.standaloneIndex}` : car.name}
          transferUI={transferUI} transferDetails={<Button kind="ghost" size="sm" disabled={transferBlocked} onClick={event => openTransfer(transfer, event)}>受け渡し履歴を確認</Button>} rowId={String(carId)} carLabel={carLabel} carName={`${car.name}車`} rentalLabel={calc.usesTimesRental ? '（レンタカー）' : ''} driverNames={calc.driverNames}
          paid={Boolean(state.driverPaid[car.name])} onPaidChange={checked => { collectionChange(runtime.store, { name: car.name, checked, payment: true }); onNotice(checked ? `${carLabel}の受け渡しを記録しました。` : `${carLabel}の支払い記録を取り消しました。`); }}
          adjustedTotalPay={calc.adjustedTotalPay} adjustedSplitPay={calc.adjustedSplitPay} adjustedClubPay={calc.adjustedClubPay} showUnentered={showUnentered} expenseMessage={expenseMessage} hasSavedCarExpenses={hasSavedCarExpenses} details={details} driverMenu={driverMenu}
          onEdit={(event, fallbackRef) => openCar(car, event, fallbackRef)} />;
      })}</Accordion></>}
    </Tile>}
    </Column></Grid>
    {showWork("expenses") && <Grid condensed className="settlement-overview-grid"><Column sm={4} md={8} lg={16}>
    <Accordion align="end"><AccordionItem title="精算全体の内訳">
      <dl className="settlement-totals">
        <div><dt>集金予定額</dt><dd>{money(result.expectedCollected)}</dd></div>
        <div><dt>部費の支出予定額</dt><dd>{money(result.clubPaymentTotal)}</dd></div>
        <div><dt>運転手との受け渡し（差引）</dt><dd>{money(result.driverTotal)}</dd></div>
        <div><dt>残額（予定）</dt><dd>{money(result.expectedCollected + result.clubPaymentTotal - result.driverTotal)}</dd></div>
        <div><dt>集金・返金の実績（差引）</dt><dd>{transfers.collected === null ? '金額未確認' : money(transfers.collected)}</dd></div>
        <div><dt>運転手との受け渡し実績（差引）</dt><dd>{transfers.transferred === null ? '金額未確認' : money(transfers.transferred)}</dd></div>
        <div><dt>集金から受け渡しを差し引いた実残高</dt><dd>{transfers.known ? money(transfers.collected - transfers.transferred) : '金額未確認'}</dd></div>
      </dl>{funding ? <p>上の受取済み額に部費の実績を表示します。</p> : <p>部費の支出は予定額です。受け渡し済み額は記録した実績を表示します。</p>}
    </AccordionItem></Accordion>
    {transfers.archived.some(view => !view.known || view.actual !== 0) && <section aria-label="対象外の受け渡し記録"><h2>対象外の受け渡し記録</h2><p>名簿や車割から外れた人の記録です。返金・精算を確認してください。</p>{transfers.archived.filter(view => !view.known || view.actual !== 0).map(view => <div key={view.key}>{view.name}　{view.known ? money(view.actual) : '金額未確認'}<Button kind="ghost" size="sm" disabled={transferBlocked} onClick={event => openTransfer(view, event)}>記録と返金を確認</Button></div>)}</section>}
    <Tile className="settlement-card settlement-memo-card">
      {memoEditing
        ? <div className="settlement-memo-editor"><TextArea id="settlement-memo-editor" labelText="精算メモ" placeholder="例：レンタカー代は高橋さんが立替" rows={3} value={memo ?? ''} onChange={event => setMemo(event.target.value)} /><div className="settlement-memo-actions"><Button kind="tertiary" size="sm" onClick={saveMemo}>保存</Button><Button kind="ghost" size="sm" onClick={closeMemoEditor}>キャンセル</Button></div></div>
        : memoText
          ? <div className="settlement-section-heading"><div><h2>精算メモ</h2><p>{state.memo}</p></div><Button ref={memoActionRef} kind="ghost" size="sm" onClick={openMemoEditor}>編集</Button></div>
          : <Button ref={memoActionRef} className="settlement-memo-add-action" kind="ghost" size="sm" renderIcon={Add} onClick={openMemoEditor}>精算メモを追加</Button>}
    </Tile>
    </Column></Grid>}
    <Modal id="settlement-collection-modal" className="app-modal settlement-collection-modal" open={collectionOpen} size="sm" hasScrollingContent modalHeading="集金状況" closeButtonLabel="閉じる" primaryButtonText="閉じる" secondaryButtonText={!amountsProvisional && !overview.provisional && unpaidPeople.length > 0 ? '未精算の人の名前をコピー' : undefined} onSecondarySubmit={copyUnpaid} onRequestSubmit={() => setCollectionOpen(false)} onRequestClose={() => setCollectionOpen(false)} launcherButtonRef={collectionTriggerRef} selectorPrimaryFocus=".settlement-collection-modal .cds--content-switcher-btn">
      <div className="settlement-collection-modal-content">
        {amountsProvisional && <div><p>金額は暫定です。車の費用を確認すると集金を記録できます。</p><Button kind="ghost" size="sm" onClick={openAmountReview}>費用と精算額の確認へ</Button></div>}
        <ContentSwitcher aria-label="集金対象者の表示" size="sm" lowContrast selectedIndex={collectionView === 'unpaid' ? 1 : 0} onChange={({ name }) => setCollectionView(name)}><Switch name="all" text="すべて" /><Switch name="unpaid" text={`未精算（${unpaidPeople.length}）`} /></ContentSwitcher>
        <ContainedList className="settlement-collection-list" kind="on-page" size="lg" label="集金対象者">{result.participants.filter(person => {
          const view = transfers.collections.find(view => view.name === person.name);
          return collectionView !== 'unpaid' || !view.known || view.remaining !== 0;
        }).map(person => {
          const view = transfers.collections.find(view => view.name === person.name);
          const excluded = result.excludedNames.has(person.name);
          const needsRecord = !view.known || view.remaining !== 0;
          return <ContainedListItem className={`settlement-collection-row${excluded && view.known && view.actual === 0 ? " excluded" : ""}`} key={view.key} action={excluded && view.known && view.actual === 0 ? undefined : <Button kind="ghost" size="sm" disabled={transferBlocked} onClick={event => setCollectionStatus(person, true, event)}>{approvalBlocksTransfer(view) ? '受け渡し記録を確認' : transferAction(view)}</Button>}>
            <span><strong>{result.isStandaloneSettlement ? state.paidBy[person.name] || person.name : person.name}</strong>{excluded && result.driverNames.has(person.name) && result.driverCollectionOffset && <small>支払額から差し引き</small>}<small>{!view.known ? '金額未確認' : excluded && view.actual === 0 ? '集金不要' : needsRecord ? (amountsProvisional && !view.actual ? '未確認' : `残り ${money(view.remaining)}`) : '集金済み'}</small>{view.known && view.actual !== 0 && <small>受け渡し済み {money(view.actual)}</small>}</span><strong>{money(view.planned)}</strong>
          </ContainedListItem>;
        })}{collectionView === 'unpaid' && unpaidPeople.length === 0 && <ContainedListItem>未精算の人はいません</ContainedListItem>}</ContainedList>
      </div>
    </Modal>
    {transferDialog && <TransferDialog view={transferDialog.view} approvalRequired={approvalBlocksTransfer(transferDialog.view)} saving={transferSaving} pending={Boolean(roomStatus?.pendingSettlementTransfer)} onRetry={async () => { setTransferSaving(true); try { await runtime.sync.flush(); if (!runtime.sync.getSnapshot().pendingSettlementTransfer && runtime.sync.getSnapshot().kind !== 'error') { const target = transferDialog.launcher?.current; if (transferDialog.returnCollection) setCollectionOpen(true); setTransferDialog(null); requestAnimationFrame(() => { if (target?.isConnected) target.focus(); }); onNotice('受け渡し記録を共有しました。'); } } catch (error) { setTransferError(error.message); } finally { setTransferSaving(false); } }} error={transferError} launcherButtonRef={transferDialog.launcher} onClose={() => { const target = transferDialog.launcher?.current; if (transferDialog.returnCollection) setCollectionOpen(true); setTransferDialog(null); requestAnimationFrame(() => { if (target?.isConnected) target.focus(); }); }} onSave={options => recordTransfer(transferDialog.view, options)} />}
    {carEdit && <CarEditor runtime={runtime} edit={carEdit} onEditChange={setCarEdit} launcherButtonRef={carLauncherButtonRef} onNotice={onNotice} onClose={closeCarEditor} />}
    {driverNameEdit && <StandaloneDriverNameModal runtime={runtime} edit={driverNameEdit.edit} launcherButtonRef={driverNameEdit.launcherButtonRef} onNotice={onNotice} onClose={saved => closeEdit(setDriverNameEdit, driverNameEdit.edit, saved)} />}
    {collector && <CollectionPrompt value={collector.value} onChange={value => setCollector(current => ({ ...current, value }))} onSave={markCollected} onClose={() => { setCollector(null); setCollectionOpen(true); }} />}
  </section>;
}

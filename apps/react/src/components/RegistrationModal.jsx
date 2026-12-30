import { useMemo, useRef, useState } from 'react';
import {
  Accordion, AccordionItem, Checkbox, InlineNotification, Modal,
  RadioButton, RadioButtonGroup, Select, SelectItem, TextArea, TextInput,
} from '@carbon/react';
import { buildManualPeople, parseManualNames, parseRegistrationSheet } from './registration-input.js';
import RegistrationPeoplePreview from './RegistrationPeoplePreview.jsx';

function isHttpUrl(value) {
  try { return ['http:', 'https:'].includes(new URL(value.trim()).protocol); }
  catch { return false; }
}

export default function RegistrationModal({ runtime, room, launcherButtonRef, onClose, onNotice, initialMethod = 'manual', eventType }) {
  const startsOnSpreadsheet = initialMethod === 'spreadsheet';
  const [method, setMethod] = useState(startsOnSpreadsheet ? 'spreadsheet' : 'manual');
  const [importPurpose, setImportPurpose] = useState('');
  const [namesText, setNamesText] = useState('');
  const [sheet, setSheet] = useState('');
  const [displayNames, setDisplayNames] = useState({});
  const [attributes, setAttributes] = useState({});
  const [fieldErrors, setFieldErrors] = useState({ manual: '', spreadsheet: '' });
  const [submitError, setSubmitError] = useState('');
  const [showSpreadsheetDetails, setShowSpreadsheetDetails] = useState(false);
  const [composing, setComposing] = useState(false);
  const manualRef = useRef(null);
  const sheetRef = useRef(null);
  const errorRef = useRef(null);
  const manualNames = useMemo(() => parseManualNames(namesText), [namesText]);
  const manualPeople = useMemo(() => buildManualPeople(manualNames, attributes), [manualNames, attributes]);
  const isSpreadsheet = method === 'spreadsheet';
  const showImportPurpose = isSpreadsheet && Boolean(eventType) && !room.meta?.applicationSync && !room.meta?.participantSelectionConfirmed && !Object.keys(room.participants || {}).length;
  const importApplicants = showImportPurpose && importPurpose === "applicants";
  const parsed = useMemo(() => sheet.trim() ? parseRegistrationSheet(sheet, displayNames) : null, [sheet, displayNames]);
  const urlError = isHttpUrl(sheet) ? 'URLからは読み込めません。スプレッドシート内の表をコピーして貼り付けてください。' : '';
  const spreadsheetError = urlError || (parsed && !parsed.ok && !parsed.duplicates.length ? parsed.errors.join(' ') : '');
  const people = method === 'manual' ? manualPeople : (parsed?.ok ? parsed.people : []);
  const currentError = isSpreadsheet ? (fieldErrors.spreadsheet || (sheet.trim() ? spreadsheetError : '')) : fieldErrors.manual;
  const existingManualCount = manualPeople.filter(person => runtime.store.domain.canonical.findParticipantIdByName(room.participants, person.name)).length;
  function focusField(target) {
    requestAnimationFrame(() => {
      target.current?.focus();
      target.current?.scrollIntoView({ block: 'nearest' });
    });
  }

  function updateField(methodName, setter, value) {
    setter(value);
    setFieldErrors(current => current[methodName] ? { ...current, [methodName]: '' } : current);
    setSubmitError('');
  }

  function updateAttribute(key, changes) {
    setAttributes(current => ({ ...current, [key]: { ...current[key], ...changes } }));
  }

  function submit() {
    if (composing) return;
    if (method === 'manual' && !manualPeople.length) {
      setFieldErrors(current => ({ ...current, manual: '参加者の名前を入力してください。' }));
      focusField(manualRef);
      return;
    }
    if (method === 'spreadsheet' && (!parsed?.ok || !parsed.people.length)) {
      if (parsed?.duplicates.length) { requestAnimationFrame(() => document.getElementById("registration-display-name-" + parsed.duplicates[0].rowNumber)?.focus()); return; }
      const message = spreadsheetError || '回答表を貼り付けてください。';
      setFieldErrors(current => ({ ...current, spreadsheet: message }));
      focusField(sheetRef);
      return;
    }
    try {
      if (showImportPurpose && !importPurpose) { document.getElementById('registration-purpose-applicants')?.focus(); return; }
      runtime.store.command(importApplicants ? 'importApplicants' : 'addParticipants', { people });
      onNotice(importApplicants ? '応募者を取り込みました。参加者を抽選で決められます。' : '参加者を登録しました。');
      onClose(true);
    } catch (caught) {
      setSubmitError(caught.message);
      focusField(errorRef);
    }
  }

  const showManualAttributes = manualNames.length > 0;

  return <Modal className="app-modal registration-modal" open hasScrollingContent modalHeading="参加者を登録" size="md" launcherButtonRef={launcherButtonRef}
    closeButtonLabel="閉じる" primaryButtonText={importApplicants ? "応募者を取り込む" : "参加者を登録"} secondaryButtonText="キャンセル" onRequestSubmit={submit}
    onRequestClose={() => onClose(false)} preventCloseOnClickOutside selectorPrimaryFocus={startsOnSpreadsheet ? '#registration-sheet' : '#registration-mode-manual'}>
    <div className="form-stack registration-modal__content" onKeyDownCapture={event => {
      if (event.key === 'Escape' && (event.isComposing || composing)) { event.preventDefault(); event.stopPropagation(); }
    }}>
      {submitError && <div ref={errorRef} tabIndex={-1}><InlineNotification kind="error" title="登録できませんでした" subtitle={submitError} lowContrast hideCloseButton /></div>}
      <RadioButtonGroup legendText="登録方法" name="registration-method" valueSelected={method} onChange={value => {
        setMethod(String(value));
        setSubmitError('');
      }} orientation="vertical">
        <RadioButton id="registration-mode-manual" value="manual" labelText="名前を入力" />
        <RadioButton id="registration-mode-spreadsheet" value="spreadsheet" labelText="回答表を貼り付け" />
      </RadioButtonGroup>

      {!isSpreadsheet ? <>
        <TextArea ref={manualRef} id="registration-names" labelText="参加者の名前"
          helperText="1行に1人ずつ入力してください。" invalid={!!currentError} invalidText={currentError}
          value={namesText} onChange={event => updateField('manual', setNamesText, event.target.value)}
          onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} rows={4} />
        {showManualAttributes && <RegistrationPeoplePreview people={manualPeople} participants={room.participants}
          canonical={runtime.store.domain.canonical} warnings={[]} />}
        {showManualAttributes && <p className="registration-modal__driver-help">車出しに指定すると、車割にも反映されます。{existingManualCount > 0 && '既存参加者の学年・車出しを未設定に戻す場合は、参加者の編集から行ってください。'}</p>}
        {showManualAttributes && <Accordion className="registration-modal__attributes">
          <AccordionItem title="学年・車出しを設定（任意）">
            <div className="registration-modal__attribute-list">
              {manualNames.map(({ key, name }) => <div className="registration-modal__attribute-row" key={key}>
                <strong className="registration-modal__attribute-name">{name}</strong>
                <Select id={`registration-grade-${encodeURIComponent(key)}`} labelText={`${name}の学年`} value={attributes[key]?.grade || '0'}
                  onChange={event => updateAttribute(key, { grade: event.target.value })}>
                  <SelectItem value="0" text="未設定" />
                  {[1, 2, 3, 4].map(grade => <SelectItem key={grade} value={String(grade)} text={`${grade}年`} />)}
                </Select>
                <Checkbox id={`registration-driver-${encodeURIComponent(key)}`} labelText={`${name}を車出しに指定`}
                  checked={attributes[key]?.driver === true} onChange={(_, { checked }) => updateAttribute(key, { driver: checked })} />
              </div>)}
            </div>
          </AccordionItem>
        </Accordion>}
      </> : <>
        {showImportPurpose && <RadioButtonGroup legendText="貼り付ける名簿" name="registration-import-purpose" valueSelected={importPurpose}
          onChange={value => setImportPurpose(String(value))} orientation="vertical">
          <RadioButton id="registration-purpose-applicants" value="applicants" labelText="まだ参加者を決めていない（応募者）" />
          <RadioButton id="registration-purpose-participants" value="participants" labelText="参加が決まった人" />
        </RadioButtonGroup>}
        <TextArea ref={sheetRef} id="registration-sheet" labelText="回答表"
          helperText="見出しが「氏名」または「名前」の列を、見出しと必要な回答行ごとコピーして貼り付けてください。名前の列だけで登録できます。"
          invalid={!!currentError} invalidText={currentError} value={sheet}
          onChange={event => { updateField('spreadsheet', setSheet, event.target.value); setDisplayNames({}); }}
          onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} rows={5} />
        {parsed?.duplicates.length > 0 && <section className="form-stack" aria-label="同じ名前の回答を確認">
          <p>同じ名前の回答があります。別の人なら表示名を変え、同じ人なら回答を1行だけ残してください。</p>
          {parsed.duplicates.map(row => <TextInput key={row.rowNumber} id={`registration-display-name-${row.rowNumber}`}
            labelText={`${row.rowNumber}行目の表示名`} helperText={[`${row.rowNumber}行目・${row.name}`, row.studentId && `学籍番号 ${row.studentId}`].filter(Boolean).join(' ／ ')}
            value={displayNames[row.rowNumber] ?? row.name} onChange={event => { setDisplayNames(current => ({ ...current, [row.rowNumber]: event.target.value })); setFieldErrors(current => ({ ...current, spreadsheet: '' })); }}
            onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} />)}
        </section>}
        {parsed?.ok && <RegistrationPeoplePreview people={parsed.people} participants={room.participants}
          canonical={runtime.store.domain.canonical} warnings={parsed.warnings || []} spreadsheet
          expanded={showSpreadsheetDetails} onToggleDetails={() => setShowSpreadsheetDetails(value => !value)} />}
        <Accordion>
          <AccordionItem title="貼り付け方を見る">
            <p>Googleフォームの編集画面で「回答」を開き、右上のスプレッドシートのアイコンを選びます。</p>
            <p>学年・学籍番号・車出しも登録する場合は、必要な列を見出しごと含めてください。</p>
          </AccordionItem>
        </Accordion>
      </>}
    </div>
  </Modal>;
}

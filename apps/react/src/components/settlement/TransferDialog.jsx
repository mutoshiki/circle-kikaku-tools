import { useState } from 'react';
import { Button, InlineNotification, Modal, NumberInput } from '@carbon/react';

const money = value => `${value < 0 ? '−' : ''}¥${Math.abs(value).toLocaleString('ja-JP')}`;
export const transferAction = view => !view.known ? '記録金額を確認' : view.remaining === 0 ? '記録を確認'
  : view.kind === 'collection' ? view.remaining < 0 ? '返金を記録' : view.actual ? '追加集金を記録' : '集金を記録'
    : view.remaining < 0 ? '受け取りを記録' : view.actual ? '追加支払いを記録' : '支払いを記録';

export default function TransferDialog({ view, saving, pending, onRetry, error, onSave, onClose, launcherButtonRef, approvalRequired = false }) {
  const [correcting, setCorrecting] = useState(!view.known);
  const [amount, setAmount] = useState('');
  const parsed = Number(amount);
  const valid = amount.trim() !== '' && Number.isSafeInteger(parsed);
  const hasBalance = view.known && Number.isFinite(view.remaining);
  const remainingAction = view.kind === 'collection'
    ? view.remaining < 0 ? '残りの返金額' : '残りの集金額'
    : view.remaining < 0 ? '運転手から受け取る残額' : '運転手に支払う残額';
  return <Modal open={true} size="sm" hasScrollingContent modalHeading={`${view.name}の受け渡し記録`}
    selectorPrimaryFocus={correcting ? "#transfer-actual" : ".settlement-transfer-correct"} closeButtonLabel="閉じる" primaryButtonText={saving ? '保存中…' : correcting ? '金額を確認して保存' : transferAction(view)}
    primaryButtonDisabled={saving || pending || !view.validTarget || (correcting ? !valid : view.remaining === 0 || !view.ready || approvalRequired)}
    secondaryButtonText="閉じる" onRequestClose={() => !saving && onClose()} onSecondarySubmit={() => !saving && onClose()}
    onRequestSubmit={() => onSave(correcting ? { confirmActual: parsed } : {})} launcherButtonRef={launcherButtonRef}>
    <dl className="settlement-totals">
      <div><dt>現在の予定額</dt><dd>{money(view.planned)}</dd></div>
      <div><dt>受け渡し済み額</dt><dd>{view.known ? money(view.actual) : '金額未確認'}</dd></div>
      {hasBalance && <div><dt>{view.remaining === 0 ? '残額' : remainingAction}</dt><dd>{money(Math.abs(view.remaining))}</dd></div>}
    </dl>
    {!correcting && hasBalance && view.remaining !== 0 && !approvalRequired && <p>実際にお金を受け渡したあとで、記録してください。</p>}
    {!view.validTarget && <InlineNotification kind="error" title="対象者を区別できません" subtitle={view.invalidReason || "名簿と車割を確認してください。"} hideCloseButton />}
    {!correcting && approvalRequired && <p>新しい受け渡しを記録する前に、費用と精算額を確認してください。</p>}
    {correcting ? <>
      <p>実際に受け渡した合計額を確認して入力してください。以前のチェックから金額は推測できません。</p>
      <NumberInput id="transfer-actual" label="受け渡し済み額（円）" allowEmpty hideSteppers min={-Number.MAX_SAFE_INTEGER} max={Number.MAX_SAFE_INTEGER} step={1} value={amount}
        helperText={view.kind === 'collection' ? '集金した合計から返金した合計を引いてください。返金の方が多ければ「-」を付けます。' : '運転手に支払った合計から、受け取った合計を引いてください。受け取った方が多ければ「-」を付けます。'}
        onChange={(_, { value }) => setAmount(String(value))} disabled={saving || pending} />
    </> : <Button className="settlement-transfer-correct" kind="ghost" size="sm" disabled={saving || pending} onClick={() => setCorrecting(true)}>受け渡し済み額を訂正</Button>}
    {view.events.length > 0 && <section aria-label="受け渡し履歴"><h3>記録の履歴</h3>
      {view.events.map(event => <div className="settlement-transfer-event" key={event.id}>
        <span>{event.kind === 'legacy-confirmation' ? '実績額の訂正（差額）' : event.voids ? '記録の取消' : '受け渡し'}　{money(event.amount)}</span>
        {view.cancellable.some(item => item.id === event.id) && <Button kind="ghost" size="sm" disabled={saving || pending} aria-label={`${money(event.amount)}の記録を取り消す`} onClick={() => onSave({ cancelId: event.id })}>記録を取り消す</Button>}
      </div>)}
    </section>}
    {pending && <Button kind="tertiary" size="sm" disabled={saving} onClick={onRetry}>未送信の記録を再送</Button>}
    {error && <InlineNotification kind="error" title="記録を保存できませんでした" subtitle={error} hideCloseButton lowContrast />}
  </Modal>;
}

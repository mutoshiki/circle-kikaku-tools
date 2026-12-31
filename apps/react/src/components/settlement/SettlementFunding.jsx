import { useEffect, useState } from 'react';
import { Button, InlineNotification, TextArea, TextInput, Tile } from '@carbon/react';
import { saveSettlementFunding } from '../../services/settlement-funding.js';

function yen(amount) {
  return amount === null ? '未確認' : `${amount.toLocaleString('ja-JP')}円`;
}

export default function SettlementFunding({ runtime, roomName, funding, blocked, onNotice }) {
  const [editor, setEditor] = useState(null);
  const mode = editor?.mode;
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canRequest = funding.remaining > 0 && funding.approvalCurrent;
  const outdated = editor && (editor.view.basis !== funding.basis || editor.view.received !== funding.received
    || editor.view.sentAmount !== funding.sentAmount || editor.view.approvalCurrent !== funding.approvalCurrent
    || editor.view.requestCurrent !== funding.requestCurrent || editor.view.valid !== funding.valid);
  const message = mode === 'later'
    ? `${roomName || '企画'}の精算で、部費があと${yen(editor.view.remaining)}必要です。\n企画リンク：${runtime.createShareUrl()}`
    : '';
  const validAmount = /^\d+$/.test(amount.trim()) && Number.isSafeInteger(Number(amount));
  const status = funding.remaining === null ? '受取済み額を確認できません' : funding.remaining < 0 ? `必要額より多く受け取りました（${yen(-funding.remaining)}）`
    : funding.complete ? funding.planned === 0 ? '部費の受け取りは不要です' : '受け取り済み'
      : canRequest && funding.requestCurrent ? 'LINE連絡済み・受け取り待ち' : `あと ${yen(funding.remaining)} 必要`;

  useEffect(() => {
    const id = mode === 'receipt' ? 'settlement-funding-receipt' : mode === 'later' ? 'settlement-funding-line' : null;
    if (id) document.getElementById(id)?.focus();
  }, [mode]);

  function closeEditor() {
    setEditor(null);
    setError('');
    document.getElementById('settlement-funding')?.focus();
  }

  function editReceipt() {
    setError('');
    setAmount(funding.receiptHistory?.length ? String(funding.received) : '');
    setEditor({ mode: 'receipt', view: funding });
  }
  async function save(action) {
    if (!editor || outdated) return;
    setSaving(true);
    setError('');
    try {
      await saveSettlementFunding(runtime, editor.view, { action, amount: action === 'receive' ? Number(amount) : undefined });
      setEditor(null);
      requestAnimationFrame(() => document.getElementById('settlement-funding')?.focus());
      const notices = {
        request: 'LINEでの連絡を記録しました。',
        'undo-request': 'LINE連絡済みの記録を取り消しました。',
        receive: '部費の受取額を記録しました。',
      };
      onNotice(notices[action]);
    } catch (failure) {
      setError(failure.message || '部費の記録を保存できませんでした。');
    } finally {
      setSaving(false);
    }
  }

  return <Tile id="settlement-funding" role="region" tabIndex={-1} className="settlement-card settlement-workflow-card" aria-labelledby="settlement-funding-heading">
    <h2 id="settlement-funding-heading">部費を受け取る</h2>
    <dl className="settlement-totals">
      <div><dt>必要額</dt><dd>{yen(funding.planned)}</dd></div>
      <div><dt>受取済み額</dt><dd>{yen(funding.received)}</dd></div>
    </dl>
    <p role="status">{status}</p>
    {funding.sentAmount > 0 && <p>前回LINEで連絡した額 {yen(funding.sentAmount)}{!funding.requestCurrent && funding.remaining > 0 ? '（現在の必要額を確認してください）' : ''}</p>}
    {!funding.approvalCurrent && funding.remaining > 0 && <p>LINEで連絡する前に、費用と精算額を確認してください。</p>}
    {error && <InlineNotification kind="error" title="部費の記録を確認してください" subtitle={error} hideCloseButton lowContrast />}
    {outdated && <InlineNotification kind="warning" title="入力中に精算の記録が更新されました" subtitle="いったん閉じて、最新の金額を確認してから開き直してください。" hideCloseButton lowContrast />}
    {mode !== 'receipt' && funding.valid && (funding.remaining !== 0 || funding.receiptHistory?.length > 0) && <div className="settlement-workflow-actions">
      <Button kind="tertiary" size="sm" disabled={blocked || saving} onClick={editReceipt}>{funding.remaining <= 0 ? '受取額を訂正する' : funding.requestCurrent ? '部費を受け取った' : '手元にある部費を記録する'}</Button>
      {mode !== 'later' && canRequest && <Button kind="ghost" size="sm" disabled={blocked || saving} onClick={() => { setError(''); setEditor({ mode: 'later', view: funding }); }}>{funding.requestCurrent ? 'LINE用の文面を見る' : '部費が手元にない場合'}</Button>}
    </div>}
    {mode === 'receipt' && <form onSubmit={event => { event.preventDefault(); if (validAmount && !blocked && !saving && !outdated) void save('receive'); }}>
      <TextInput id="settlement-funding-receipt" labelText="これまでに受け取った部費の合計（円）" inputMode="numeric" value={amount} onChange={event => setAmount(event.target.value)} helperText="一部だけ受け取ったときも、受け取った合計額を入力してください。" invalid={amount !== '' && !validAmount} invalidText="0円以上の整数を入力してください。" />
      <div className="settlement-workflow-actions">
        <Button size="sm" type="submit" disabled={blocked || saving || !validAmount || Boolean(outdated)}>受取額を保存</Button>
        <Button size="sm" kind="ghost" disabled={saving} onClick={closeEditor}>閉じる</Button>
      </div>
    </form>}
    {mode === 'later' && <div className="settlement-funding-message">
      <TextArea id="settlement-funding-line" labelText="LINE用の文面" rows={4} readOnly value={message} helperText="文面をコピーして会計係にLINEで送ってください。送った後に「LINEで連絡した」を押します。" />
      <div className="settlement-workflow-actions">
        <Button size="sm" kind="tertiary" disabled={blocked || saving || Boolean(outdated)} onClick={async () => {
          try { await navigator.clipboard.writeText(message); onNotice('LINE用の文面をコピーしました。'); }
          catch { document.getElementById('settlement-funding-line')?.select(); onNotice('選択した文面をコピーしてください。'); }
        }}>LINE用の文面をコピー</Button>
        {editor.view.requestCurrent
          ? <Button size="sm" kind="ghost" disabled={blocked || saving || Boolean(outdated)} onClick={() => void save('undo-request')}>LINE連絡済みの記録を取り消す</Button>
          : <Button size="sm" disabled={blocked || saving || Boolean(outdated)} onClick={() => void save('request')}>LINEで連絡した</Button>}
        <Button size="sm" kind="ghost" disabled={saving} onClick={closeEditor}>閉じる</Button>
      </div>
    </div>}
    {funding.receiptHistory?.length > 0 && <details>
      <summary>部費の受取履歴</summary>
      <ul>{funding.receiptHistory.map(receipt => <li key={receipt.id}>{new Date(receipt.updatedAt).toLocaleString('ja-JP')}　累計 {yen(receipt.previousAmount)} → {yen(receipt.amount)}</li>)}</ul>
    </details>}
  </Tile>;
}

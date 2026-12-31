import { useMemo, useState, useSyncExternalStore } from 'react';
import { Button, InlineNotification, Modal, OverflowMenu, OverflowMenuItem, TextArea, TextInput } from '@carbon/react';
import { Add, TrashCan } from '@carbon/icons-react';
import { isToolUnderMaintenance } from '../services/project-workspace.js';
import { createProjectDomain, hasLocalParticipantRoster } from '../services/project-domain.js';

export function OverviewModal({ runtime, room, onClose, onNotice }) {
  const initial = runtime.overviewDraft.read(room.overview || {});
  const [draft, setDraft] = useState({ memo: String(initial.memo || ''), timetableItems: Array.isArray(initial.timetableItems) && initial.timetableItems.length ? initial.timetableItems : [{ time: '', title: '' }] });
  function patch(next) { setDraft(next); runtime.overviewDraft.write(next); }
  function saveShared() { runtime.store.command('overview', { overview: runtime.store.domain ? { memo: draft.memo, timetableItems: draft.timetableItems.filter(item => item.time || item.title) } : draft }); onNotice('企画情報を更新しました。'); onClose(); }
  return <Modal className="app-modal" closeButtonLabel="閉じる" open size="md" hasScrollingContent modalHeading="企画情報" primaryButtonText="企画情報を保存" secondaryButtonText="閉じる" onRequestSubmit={saveShared} onRequestClose={onClose} preventCloseOnClickOutside selectorPrimaryFocus="#overview-memo">
    <div className="form-stack"><InlineNotification kind="info" title="この端末の下書き" subtitle="編集内容は、保存するまでこの端末の下書きです。保存すると企画情報が更新されます。" hideCloseButton lowContrast />
      <TextArea id="overview-memo" labelText="メモ" rows={4} value={draft.memo} onChange={event => patch({ ...draft, memo: event.target.value })} />
      <section><div className="section-heading"><h3>当日の予定</h3><Button kind="ghost" size="sm" renderIcon={Add} onClick={() => patch({ ...draft, timetableItems: [...draft.timetableItems, { time: '', title: '' }] })}>行を追加</Button></div>
        <div className="timetable-list">{draft.timetableItems.map((item, index) => <div className="timetable-row" key={index}><TextInput id={`overview-time-${index}`} type="time" labelText="時刻" value={item.time} onChange={event => { const rows = draft.timetableItems.map((row, i) => i === index ? { ...row, time: event.target.value } : row); patch({ ...draft, timetableItems: rows }); }} /><TextInput id={`overview-title-${index}`} labelText="内容" value={item.title} onChange={event => { const rows = draft.timetableItems.map((row, i) => i === index ? { ...row, title: event.target.value } : row); patch({ ...draft, timetableItems: rows }); }} /><Button kind="danger-ghost" size="sm" renderIcon={TrashCan} onClick={() => patch({ ...draft, timetableItems: draft.timetableItems.filter((_, i) => i !== index) })}>削除</Button></div>)}</div>
      </section>
    </div>
  </Modal>;
}

export function HistoryModal({ runtime, onClose, onNotice }) {
  const [items, setItems] = useState(runtime.history.read());
  const [undo, setUndo] = useState(runtime.history.canUndo());
  function snapshot() { runtime.history.save(runtime.store.getSnapshot()); setItems(runtime.history.read()); onNotice('現在の企画をこの端末の履歴に保存しました。'); }
  function restore(item) { runtime.history.restore(runtime.store, item); setUndo(true); onNotice('保存した時点の企画に戻しました。'); }
  function restoreUndo() { if (runtime.history.undo(runtime.store)) { setUndo(false); onNotice('企画を復元する前の状態に戻しました。'); } }
  return <Modal className="app-modal" closeButtonLabel="閉じる" open size="md" hasScrollingContent modalHeading="企画の保存履歴" primaryButtonText="閉じる" onRequestSubmit={onClose} onRequestClose={onClose}><div className="form-stack"><div className="inline-actions"><Button onClick={snapshot}>現在の企画を履歴に保存</Button>{undo && <Button kind="ghost" onClick={restoreUndo}>復元を取り消す</Button>}</div>{items.length ? <div className="history-list"><p>復元すると、現在の企画が選んだ時点の内容に戻ります。</p>{items.map((item, index) => <div className="history-row" key={`${item.time}-${index}`}><span><strong>{item.data?.roomName || '企画名未設定'}</strong><small>{new Date(item.time).toLocaleString('ja-JP')}</small></span><Button kind="ghost" onClick={() => restore(item)}>復元</Button></div>)}</div> : <p>この端末に保存した履歴はありません。</p>}</div></Modal>;
}

export function GuidanceModal({ runtime, room, onClose, onNotice, eventType }) {
  const [fields, setFields] = useState({ eventDate: room.meta?.applicationSync?.eventDate || '', meetingTime: '', opening: '', supplement: '', contact: '', closing: '', itinerary: [] });
  const project = useMemo(() => createProjectDomain({ getRoom: () => room, getAnnouncement: () => fields, settlement: runtime.store.domain.settlement }), [room, fields, runtime]);
  const typedProject = Boolean(eventType);
  const [draft, setDraft] = useState(() => typedProject ? runtime.storage.read('announcementDraft') : null);
  const generated = project.bodyText({ allowPlaceholder: true, typedProject });
  const stale = Boolean(draft && draft.source !== generated);
  const text = draft?.text ?? generated;

  function updateDraft(next) {
    setDraft(next);
    try {
      runtime.storage.write('announcementDraft', next);
      window.dispatchEvent(new Event('sanpokai-announcement-draft-change'));
    } catch { onNotice('この端末に発表文の下書きを保存できませんでした。'); }
  }

  async function copy() {
    if (!generated || stale || !text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      if (typedProject) updateDraft({ source: generated, text, copied: true, previousText: draft?.previousText });
      onNotice('発表文をコピーしました。');
    } catch {
      onNotice('発表文をコピーできませんでした。');
    }
  }

  return <Modal className="app-modal" closeButtonLabel="閉じる" open size="lg" hasScrollingContent
    modalHeading="参加者発表文を作成" primaryButtonText="発表文をコピー" secondaryButtonText="閉じる"
    primaryButtonDisabled={!generated || stale || !text.trim()} onRequestSubmit={copy} onRequestClose={onClose}
    preventCloseOnClickOutside selectorPrimaryFocus={typedProject ? '#guidance-preview' : '#guidance-date'}>
    <div className="form-stack">
      {!typedProject && <>
        <div className="form-grid">
          <TextInput id="guidance-date" type="date" labelText="実施日" value={fields.eventDate} onChange={event => setFields({ ...fields, eventDate: event.target.value })} />
          <TextInput id="guidance-time" type="time" labelText="集合時間" value={fields.meetingTime} onChange={event => setFields({ ...fields, meetingTime: event.target.value })} />
        </div>
        <TextArea id="guidance-supplement" labelText="補足事項" rows={3} value={fields.supplement} onChange={event => setFields({ ...fields, supplement: event.target.value })} />
      </>}
      {stale && generated && <>
        <InlineNotification kind="warning" title="下書きの作成後に名簿や企画情報が変わりました"
          subtitle="最新の名簿で作り直すとコピーできます。編集した文章は前の下書きに残ります。" hideCloseButton lowContrast />
        <div><Button kind="tertiary" size="sm"
          onClick={() => updateDraft({ source: generated, text: generated, previousText: text })}>最新の名簿で作り直す</Button></div>
      </>}
      <TextArea id="guidance-preview" labelText="発表文" helperText={typedProject ? '集合時間と場所を記入し、必要な補足を加えてください。コピーした発表文は、らくらく連絡網に貼り付けて投稿します。' : 'コピーした発表文は、らくらく連絡網に貼り付けて投稿します。'} rows={14} value={text}
        readOnly={!typedProject || !generated || stale}
        onChange={event => updateDraft({ source: generated, text: event.target.value, previousText: draft?.previousText })} />
      {draft?.previousText && <details>
        <summary>前の下書きを見る</summary>
        <TextArea id="guidance-previous" labelText="前の下書き" rows={6} value={draft.previousText} readOnly />
      </details>}
      {!generated && <InlineNotification kind="warning" title="発表文を作成できません"
        subtitle={typedProject ? '参加者の確定や名簿の登録が済んでいるか確認してください。' : '応募フォーム連携済みの企画で参加者を確定してください。'} hideCloseButton lowContrast />}
    </div>
  </Modal>;
}

export function ExportModal({ runtime, room, onClose, onNotice }) {
  const handoffToken = useSyncExternalStore(runtime.handoffCapability?.subscribe || (() => () => {}), () => runtime.handoffCapability?.getSnapshot().token ?? runtime.handoffToken ?? '');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [processing, setProcessing] = useState(false);
  const project = useMemo(() => createProjectDomain({ getRoom: () => room, settlement: runtime.store.domain.settlement }), [room, runtime]);
  const selection = project.committedExportSelection();
  const application = project.applicationSync();
  const savedRosterMode = hasLocalParticipantRoster(room, Boolean(application)) || room.meta?.participantSelectionMode === 'saved-roster';
  if (isToolUnderMaintenance('submission-documents') && (runtime.debugSample || !savedRosterMode)) {
    return <Modal className="app-modal" closeButtonLabel="閉じる" open size="sm" passiveModal modalHeading="書類用の引き継ぎは改修中です" onRequestClose={onClose} />;
  }
  if (runtime.debugSample) {
    const preview = project.buildParticipantCsv(Object.values(room.participants || {}).map(person => ({ studentId: '', name: person.name })));
    return <Modal className="app-modal" closeButtonLabel="閉じる" open size="md" hasScrollingContent passiveModal selectorPrimaryFocus="#sample-csv-preview" modalHeading="サンプルCSVプレビュー" onRequestClose={onClose}><InlineNotification kind="info" title="確認用の内容です" subtitle="ファイルの作成・外部送信は行いません。" hideCloseButton lowContrast /><pre id="sample-csv-preview" tabIndex={-1} className="csv-preview">{preview}</pre></Modal>;
  }

  const handoffV1 = application?.handoffVersion === 1;
  const needsHandoff = !savedRosterMode && (selection.responseKeys.length > 0 || (handoffV1 && selection.manualNames.length > 0));
  const blocked = (needsHandoff && !handoffToken) || selection.ambiguousNames.length > 0 || (!selection.responseKeys.length && !selection.manualNames.length);
  const reason = needsHandoff && !handoffToken ? 'フォームメーカーの作成結果から「企画ツールを開く」を選んでください。' : selection.ambiguousNames.length ? '同名の応募者を区別できません。フォームの回答を確認してください。' : '参加者を確定してください。';
  async function download() {
    if (processing) return;
    setProcessing(true);
    try {
      let participants = [];
      let filename = `${String(project.applicationSync()?.title || '企画').replace(/[\\/:*?"<>|]/g, '_')}_参加者.csv`;
      if (!savedRosterMode && (selection.responseKeys.length || (handoffV1 && selection.manualNames.length))) {
        const payload = await runtime.external.handoff({ action: 'handoff-export', projectId: runtime.roomId, token: handoffToken, responses: selection.responseKeys.join(','), manualParticipantIds: selection.manualParticipantIds || [] });
        if (handoffV1) {
          if (!payload?.ok || !/^https:\/\/drive\.google\.com\//.test(payload.downloadUrl || '')) throw new Error('ダウンロード先を確認できませんでした。');
          setDownloadUrl(payload.downloadUrl);
          onNotice(`${payload.count}人分の引き継ぎデータを作成しました。`);
          return;
        }
        if (!payload?.ok || !Array.isArray(payload.participants)) throw new Error(payload?.error || '参加者データを読み取れませんでした。');
        participants = payload.participants; filename = payload.filename || filename;
      }
      participants.push(...selection.manualNames.map(name => ({ studentId: '', name })));
      const blob = new Blob([project.buildParticipantCsv(participants)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      onNotice(savedRosterMode
        ? `${participants.length}人分のCSVをこの端末に保存しました。学籍番号は含まれません。`
        : `${participants.length}人分の引き継ぎデータを作成しました。`);
      onClose();
    } catch (error) { const message = String(error?.message || ''); onNotice(/[ぁ-んァ-ヶ一-龠]/.test(message) ? message : 'CSVを作成できませんでした。通信状態を確認して、もう一度お試しください。'); }
    finally { setProcessing(false); }
  }
  return <Modal className="app-modal" closeButtonLabel="閉じる" open size="sm" modalHeading={savedRosterMode ? '手元の名簿をCSVで保存' : '書類作成用の引き継ぎデータ'} primaryButtonText={processing ? '作成中…' : savedRosterMode ? 'CSVを保存' : 'CSVを作成'} secondaryButtonText="閉じる" primaryButtonDisabled={blocked || processing || Boolean(downloadUrl)} onRequestSubmit={download} onRequestClose={onClose}>{savedRosterMode && <InlineNotification kind="info" title="手元の保存名簿" subtitle="CSVには学籍番号が含まれません。ファイルはこの端末に保存されます。" hideCloseButton lowContrast />}{blocked && <InlineNotification kind="warning" title="作成できません" subtitle={reason} hideCloseButton lowContrast />}{processing && <InlineNotification kind="info" title="CSVを作成しています" hideCloseButton lowContrast />}{downloadUrl && <div className="form-stack"><InlineNotification kind="success" title="CSVを作成しました" subtitle="ファイルは作成から24時間後に削除されます。" hideCloseButton lowContrast /><a href={downloadUrl} target="_blank" rel="noopener noreferrer">CSVをダウンロード</a></div>}</Modal>;
}

export function BugModal({ runtime, room, onClose, onNotice }) {
  const [message, setMessage] = useState(''); const [sending, setSending] = useState(false);
  async function send() { setSending(true); try { await runtime.external.bugReport({ message: message.trim().slice(0, 2000), roomId: runtime.roomId.slice(0, 80), pageUrl: location.href.slice(0, 2048), projectTitle: room.roomName }); onNotice('不具合報告を送信しました。'); onClose(); } catch { onNotice('不具合報告を送信できませんでした。入力内容を残したまま、もう一度お試しください。'); setSending(false); } }
  return <Modal className="app-modal" closeButtonLabel="閉じる" open size="sm" modalHeading="不具合を報告" primaryButtonText="報告を送信" secondaryButtonText="キャンセル" primaryButtonDisabled={!message.trim() || sending} onRequestSubmit={send} onRequestClose={onClose} preventCloseOnClickOutside selectorPrimaryFocus="#bug-message"><TextArea id="bug-message" labelText="起きたこと" helperText="どの画面で、何をすると、何が起きたかを書いてください。2,000文字まで入力できます。報告には入力した内容、企画名、企画ID、ページURLが含まれます。" rows={6} value={message} onChange={event => setMessage(event.target.value)} /></Modal>;
}

export default function ProjectTools({ runtime, room, onNotice }) {
  const [open, setOpen] = useState('');
  const application = runtime.store.domain.applicants.validApplicationSync(room.meta?.applicationSync);
  const hasParticipants = Object.keys(room.participants || {}).length > 0;
  return <><OverflowMenu ariaLabel="参加者画面のその他の操作" iconDescription="参加者画面のその他の操作" flipped><OverflowMenuItem itemText="企画情報" onClick={() => setOpen('overview')} /><OverflowMenuItem itemText="履歴" onClick={() => setOpen('history')} />{application && hasParticipants && <OverflowMenuItem itemText="発表文を作る" onClick={() => setOpen('guidance')} />}{application && <OverflowMenuItem itemText="書類用の引き継ぎ" onClick={() => setOpen('export')} />}<OverflowMenuItem itemText="不具合を報告" onClick={() => setOpen('bug')} /></OverflowMenu>{open === 'overview' && <OverviewModal runtime={runtime} room={room} onNotice={onNotice} onClose={() => setOpen('')} />}{open === 'history' && <HistoryModal runtime={runtime} onNotice={onNotice} onClose={() => setOpen('')} />}{open === 'guidance' && <GuidanceModal runtime={runtime} room={room} onNotice={onNotice} onClose={() => setOpen('')} />}{open === 'export' && <ExportModal runtime={runtime} room={room} onNotice={onNotice} onClose={() => setOpen('')} />}{open === 'bug' && <BugModal runtime={runtime} room={room} onNotice={onNotice} onClose={() => setOpen('')} />}</>;
}

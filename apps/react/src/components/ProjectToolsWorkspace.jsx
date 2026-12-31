import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Checkbox, InlineLoading, InlineNotification } from '@carbon/react';
import { ExportModal } from './ProjectTools.jsx';
import InitialEmptyState from './InitialEmptyState.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import { movePinnedTool, setToolTabVisibility } from '../services/project-workspace-actions.js';
import { TOOL_REGISTRY } from '../services/project-workspace.js';
import { hasLocalParticipantRoster } from '../services/project-domain.js';
import { createFormMakerWorkspaceProps, loadFormMakerWorkspace } from '../services/form-maker-workspace.js';
import { createMountainPlanWorkspaceProps, loadMountainPlanWorkspace } from '../services/mountain-plan-workspace.js';
import '@sanpokai/form-maker-workspace/style.css';
import '@sanpokai/mountain-plan-workspace/style.css';

const tools = TOOL_REGISTRY.filter(tool => !tool.system);
const release = 'https://github.com/mutoshiki/sampokai-submission-builder/releases';
const FormMakerWorkspace = lazy(loadFormMakerWorkspace);
const MountainPlanWorkspace = lazy(loadMountainPlanWorkspace);

export function ToolManager({ workspaceSnapshot, workspaceSync, hasProjectHome = false, highlightedToolId = null, onReturnToProject = () => {} }) {
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const savingRef = useRef(false);
  const headingRef = useRef(null);
  useEffect(() => { requestAnimationFrame(() => headingRef.current?.focus()); }, []);
  const ready = workspaceSnapshot.status === 'ready';
  const workspace = workspaceSnapshot.workspace;
  const hasVisibleTool = workspace.tabOrder.some(id => tools.some(tool => tool.id === id && workspace.tools[id]?.enabled === true && workspace.tools[id]?.pinned === true));

  async function updateWorkspace(update) {
    if (savingRef.current || workspaceSync.getSnapshot().status !== 'ready') return;
    const current = workspaceSync.getSnapshot().workspace;
    const next = update(current);
    if (JSON.stringify({ ...next, revision: 0, updatedAt: 0 }) === JSON.stringify({ ...current, revision: 0, updatedAt: 0 })) return;

    savingRef.current = true;
    setSaving(true);
    setMessage('');
    try {
      const result = await workspaceSync.save(next, current.revision);
      if (!result.ok) {
        setMessage(result.conflict
          ? '別の端末で変更されました。もう一度選んでください。'
          : 'タブの変更を保存できませんでした。');
      }
    } catch {
      setMessage('タブの変更を保存できませんでした。');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const orderedTools = workspace.tabOrder.map(id => tools.find(tool => tool.id === id)).filter(Boolean);

  return <section className="project-tools-workspace" aria-labelledby="tab-editor-heading" aria-busy={saving}>
    <SectionHeading ref={headingRef} titleTabIndex={-1} className="project-tools-workspace__heading" id="tab-editor-heading" title={hasProjectHome ? '作業の表示設定' : 'タブを編集'} actions={!hasProjectHome && hasVisibleTool ? <Button kind="ghost" size="sm" disabled={saving} onClick={onReturnToProject}>企画へ戻る</Button> : null} />
    {message && <InlineNotification kind="error" title={message} hideCloseButton />}
    {workspaceSnapshot.status === 'loading' && <div className="project-tool-loading" role="status"><InlineLoading description="タブを読み込んでいます" /></div>}
    {workspaceSnapshot.status === 'error' && <InlineNotification kind="error" title="タブを読み込めませんでした" subtitle="通信状態を確認してください。" hideCloseButton />}
    {ready && <div className="project-tools-manager">
      <h3 id="tab-editor-list-heading">{hasProjectHome ? '作業一覧に表示する項目' : '表示するタブ'}</h3>
      {!hasVisibleTool && !hasProjectHome && <p role="status">企画画面に戻るには、表示するタブを1つ以上選んでください。</p>}
      {(orderedTools.length > 1 || reordering) && <Button kind="ghost" size="sm" aria-expanded={reordering} aria-controls="tab-editor-list" onClick={() => setReordering(value => !value)}>{reordering ? '順番の変更を終える' : '順番を変更'}</Button>}
      <fieldset className="project-tools-manager__group" aria-labelledby="tab-editor-list-heading" disabled={saving}>
        <ul id="tab-editor-list" className="project-tools-manager__list">
          {(reordering ? orderedTools : tools).map(tool => {
            const record = workspace.tools[tool.id] || { enabled: false, pinned: false };
            const visible = record.enabled === true && record.pinned === true;
            const order = workspace.tabOrder.indexOf(tool.id);
            return <li className="project-tool-setting" key={tool.id} data-highlighted={highlightedToolId === tool.id ? 'true' : undefined}>
              {reordering ? <span>{tool.label}</span> : <Checkbox
                id={`workspace-tab-visible-${tool.id}`}
                labelText={tool.label}
                checked={visible}
                onChange={(_, { checked }) => updateWorkspace(current => setToolTabVisibility(current, tool.id, checked))}
              />}
              {reordering && visible && <div className="project-tool-setting__actions" aria-label={`${tool.label}の順番`}>
                <Button kind="ghost" size="sm" disabled={order <= 0} aria-label={`${tool.label}を上へ`} onClick={() => updateWorkspace(current => movePinnedTool(current, tool.id, current.tabOrder.indexOf(tool.id) - 1))}>上へ</Button>
                <Button kind="ghost" size="sm" disabled={order === workspace.tabOrder.length - 1} aria-label={`${tool.label}を下へ`} onClick={() => updateWorkspace(current => movePinnedTool(current, tool.id, current.tabOrder.indexOf(tool.id) + 1))}>下へ</Button>
              </div>}
            </li>;
          })}
        </ul>
      </fieldset>
      {highlightedToolId && <p className="project-tool-setting__focus-help">この機能をタブに表示するには、チェックを入れてください。</p>}
    </div>}
  </section>;
}

export function ExternalToolWorkspace({ toolId, runtime, room, roomStatus, eventType, onNotice, onViewApplicants = () => {}, onRegisterParticipants, onImportParticipants, active = true }) {
  const handoffToken = useSyncExternalStore(runtime.handoffCapability?.subscribe || (() => () => {}), () => runtime.handoffCapability?.getSnapshot().token ?? runtime.handoffToken ?? '');
  const [showExport, setShowExport] = useState(false);
  const labels = new Map(tools.map(tool => [tool.id, tool.label]));
  if (tools.some(tool => tool.id === toolId && tool.maintenance)) return <section className="external-tool-workspace" aria-labelledby={'tool-maintenance-' + toolId}>
    <h2 id={'tool-maintenance-' + toolId}>{toolId === 'mountain-plan' ? '登山計画書メーカー' : labels.get(toolId)}は改修中です</h2>
    <p>この機能は現在お休みしています。</p>
  </section>;
  if (toolId === 'application-form') {
    const linkedApplication = runtime.store.domain.applicants.validApplicationSync(room.meta?.applicationSync);
    return <>
      <Suspense fallback={<div className="project-tool-loading" role="status"><InlineLoading description="フォームメーカーを読み込んでいます" /></div>}><FormMakerWorkspace {...createFormMakerWorkspaceProps({ runtime, room, eventType, active, onNotice, onViewApplicants })} /></Suspense>
      {!linkedApplication && (eventType
        ? <aside className="form-maker-manual-registration"><h2>すでに別のフォームで募集した場合</h2><Button kind="tertiary" onClick={onImportParticipants}>回答表から名前を貼り付ける</Button></aside>
        : onRegisterParticipants && <div className="form-maker-manual-registration"><p>応募フォームを使わない場合は、参加者を直接登録できます。</p><Button kind="ghost" onClick={onRegisterParticipants}>フォームを使わず参加者を登録</Button></div>)}
    </>;
  }
  if (toolId === 'submission-documents') {
    const linked = runtime.store.domain.applicants.validApplicationSync(room.meta?.applicationSync);
    const localRoster = hasLocalParticipantRoster(room, linked);
    if (eventType && (roomStatus?.pendingParticipantConfirmation || (!localRoster && room.meta?.participantSelectionConfirmed !== true))) {
      if (linked || Object.keys(room.meta?.importedApplicants || {}).length) return <InitialEmptyState headingId="submission-initial-heading"
        title="先に参加者を確定する"
        description="参加者を確定すると、学務提出書類作成ツールに渡すデータを作れます。"
        primaryAction={{ label: '参加者を開く', onClick: onViewApplicants }} />;
      return <section className="initial-empty-state" aria-labelledby="submission-initial-heading">
        <h2 id="submission-initial-heading">書類用の引き継ぎ</h2>
        <p>参加者を登録または確定すると、学務提出書類作成ツールに渡すデータを作れます。</p>
      </section>;
    }
    return <section className="external-tool-workspace">
      <h2>{eventType ? '書類作成用の引き継ぎデータ' : labels.get(toolId)}</h2>
      <p>{runtime.debugSample ? 'サンプル参加者のCSV内容を確認できます。ファイル作成や外部送信は行いません。' : '確定した参加者の引き継ぎデータを作り、書類を担当する幹部に渡します。幹部は学務提出書類作成ツールでCSVを読み込みます。'}</p>
      <Button kind="primary" disabled={!runtime.debugSample && !localRoster && !handoffToken} onClick={() => setShowExport(true)}>{runtime.debugSample ? 'CSVをプレビュー' : 'CSVを作成'}</Button>
      {!runtime.debugSample && !localRoster && !handoffToken && <p>フォームメーカーの作成結果にある「企画ツールを開く」から、この企画を開いてください。</p>}
      {!runtime.debugSample && <p><a href={release} target="_blank" rel="noreferrer">学務提出書類作成ツールをダウンロード</a></p>}
      {showExport && <ExportModal runtime={runtime} room={room} onNotice={onNotice} onClose={() => setShowExport(false)} />}
    </section>;
  }
  if (toolId === 'mountain-plan') return <Suspense fallback={<div className="project-tool-loading" role="status"><InlineLoading description="登山計画書を読み込んでいます" /></div>}><MountainPlanWorkspace {...createMountainPlanWorkspaceProps({ runtime, room, active, onNotice })} /></Suspense>;
  return <section className="external-tool-workspace"><h2>このツールを開けません</h2><Button kind="ghost" onClick={() => window.location.reload()}>画面を再読み込み</Button></section>;
}

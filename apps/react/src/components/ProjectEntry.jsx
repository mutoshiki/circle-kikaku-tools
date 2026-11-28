import { useMemo, useState } from 'react';
import {
  Button, Checkbox, Column, ContainedList, ContainedListItem, Grid, Header,
  HeaderName, InlineNotification, RadioButton, RadioButtonGroup, SkipToContent,
  TextInput, Theme, Modal,
} from '@carbon/react';
import { createTemplateWorkspace, resolveInitialTool, TEMPLATE_REGISTRY, TOOL_REGISTRY } from '../services/project-workspace.js';
import { creationIntentKey, resolveEntryScreen } from '../services/project-entry.js';
import { readPortalProjects, updatePortalProjectAlias } from '../services/portal-history.js';
import SectionHeading from './ui/SectionHeading.jsx';
import useSystemTheme from '../hooks/useSystemTheme.js';

const templateTools = new Map(Object.values(TEMPLATE_REGISTRY).map(template => [template.id, template.tools]));
const toolLabels = new Map(TOOL_REGISTRY.map(tool => [tool.id, tool.label]));
const viewForTool = new Map(TOOL_REGISTRY.map(tool => [tool.id, tool.view]));
function projectUrl(roomId) {
  const url = new URL(import.meta.env.BASE_URL, window.location.href);
  url.searchParams.set('room', roomId);
  return url;
}

function createUrl() {
  const url = new URL(import.meta.env.BASE_URL, window.location.href);
  url.searchParams.set('screen', 'create');
  return url.href;
}

function formatProjectActivity(project) {
  const hasOpenedAt = Number.isFinite(project.lastOpenedAt);
  const timestamp = hasOpenedAt ? project.lastOpenedAt : project.updatedAt;
  if (!Number.isFinite(timestamp)) return '閲覧日時不明';
  try {
    const date = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp);
    return `${hasOpenedAt ? '最終閲覧' : '最終更新'}：${date}`;
  } catch { return '日時不明'; }
}

export default function ProjectEntry({ storage = window.localStorage, crypto = window.crypto }) {
  const mode = resolveEntryScreen(window.location.href) || 'list';
  const theme = useSystemTheme();
  const [templateId, setTemplateId] = useState('personal');
  const [roomName, setRoomName] = useState('');
  const [customTools, setCustomTools] = useState([]);
  const [error, setError] = useState('');
  const [aliasEdit, setAliasEdit] = useState(null);
  const [aliasError, setAliasError] = useState('');
  const [aliasComposing, setAliasComposing] = useState(false);
  const [aliasRevision, setAliasRevision] = useState(0);
  const index = useMemo(() => readPortalProjects(storage), [storage, aliasRevision]);

  function closeAlias() {
    const launcher = aliasEdit.launcher;
    setAliasEdit(null);
    window.requestAnimationFrame(() => launcher?.isConnected && launcher.focus());
  }

  function saveAlias() {
    if (aliasComposing) return;
    const result = updatePortalProjectAlias(storage, aliasEdit.project.roomId, aliasEdit.value);
    if (!result.ok) { setAliasError('別名を保存できませんでした。ブラウザーの保存設定を確認してください。'); return; }
    setAliasRevision(value => value + 1);
    closeAlias();
  }

  function openProject(roomId) {
    return projectUrl(roomId).href;
  }

  function createProject(event) {
    event.preventDefault();
    setError('');
    try {
      if (typeof crypto?.randomUUID !== 'function') {
        setError('このブラウザーでは企画を作成できません。ブラウザーを更新してください。');
        return;
      }
      const roomId = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
      const workspace = createTemplateWorkspace({ templateId, customTools });
      const intentKey = creationIntentKey(roomId);
      storage.setItem(intentKey, JSON.stringify({ roomId, roomName: roomName.trim(), workspace }));
      const url = projectUrl(roomId);
      url.searchParams.set('view', viewForTool.get(resolveInitialTool(workspace)) || 'tools');
      window.location.assign(url);
    } catch {
      setError('企画を作成できませんでした。ブラウザーの保存設定を確認してください。');
    }
  }

  return <Theme theme={theme} className="application">
    <Header aria-label="サークル企画ツール" className="app-header">
      <SkipToContent href="#main-content">メインコンテンツへ移動</SkipToContent>
      <HeaderName prefix="">サークル企画ツール</HeaderName>
    </Header>
    <main id="main-content" className="project-entry-main" tabIndex={-1}>
      <Grid fullWidth>
        <Column sm={4} md={8} lg={{ span: 12, start: 3 }} xlg={{ span: 12, start: 3 }} max={{ span: 12, start: 3 }}>
          {mode === 'create' ? <section className="project-entry-panel" aria-labelledby="project-entry-heading">
            <SectionHeading as="h1" className="project-entry-heading" id="project-entry-heading" title="新しい企画" actions={<Button kind="ghost" size="sm" onClick={() => window.location.assign(new URL(import.meta.env.BASE_URL, window.location.href))}>企画一覧へ戻る</Button>} />
            <form className="project-create-form" onSubmit={createProject}>
              <TextInput id="new-project-name" labelText="企画名（任意）" placeholder="例：秋名山登山企画" value={roomName} onChange={event => setRoomName(event.target.value)} />
              <RadioButtonGroup legendText="テンプレート" name="project-template" valueSelected={templateId} onChange={value => setTemplateId(String(value))} orientation="vertical">
                {Object.values(TEMPLATE_REGISTRY).map(template => <RadioButton key={template.id} id={`template-${template.id}`} labelText={template.label} value={template.id} />)}
              </RadioButtonGroup>
              <div className="project-template-notes">
                <p>ツールの表示は、作成後も変更できます。</p>
                <p>{templateId === 'custom' ? '最初に表示するタブを選んでください。' : `最初に表示：${(templateTools.get(templateId) || []).map(id => toolLabels.get(id)).join('、')}`}</p>
              </div>
              {templateId === 'custom' && <fieldset className="project-custom-tools"><legend>最初に表示するタブ</legend>{TOOL_REGISTRY.filter(tool => !tool.system).map(tool => <Checkbox key={tool.id} id={`custom-tool-${tool.id}`} labelText={tool.label} checked={customTools.includes(tool.id)} onChange={(_, { checked }) => setCustomTools(current => checked ? [...new Set([...current, tool.id])] : current.filter(id => id !== tool.id))} />)}</fieldset>}
              {error && <InlineNotification kind="error" title={error} hideCloseButton />}
              <Button type="submit" kind="primary">企画を作成</Button>
            </form>
          </section> : <section className="project-entry-panel" aria-labelledby="project-entry-heading">
            <SectionHeading as="h1" className="project-entry-heading" id="project-entry-heading" title="企画一覧" actions={<Button kind="primary" href={createUrl()} target="_blank" rel="noopener">新しい企画を作成</Button>} />
            <p className="project-entry-local-label">この一覧は、このブラウザーで開いた企画の履歴です。他の端末とは共有されません。</p>
            {index.status === 'empty' && <div className="project-list-empty"><h2>最近開いた企画はありません</h2><p>共有リンクから企画を開くと、ここに追加されます。</p></div>}
            {index.status === 'unavailable' && <InlineNotification kind="error" title="企画履歴を読み取れません" subtitle="共有リンクから企画を開いてください。" hideCloseButton />}
            {index.status === 'partial' && <InlineNotification kind="warning" title="企画履歴の一部を読み取れません" subtitle="表示されない企画は、共有リンクから直接開いてください。" hideCloseButton />}
            {index.projects.length > 0 && <ContainedList label="最近開いた企画" kind="on-page">{index.projects.map(project => <ContainedListItem key={project.roomId}
              action={<Button kind="ghost" size="sm" aria-label={`${project.name || '企画名未設定'}（${project.roomId}）の別名を編集`} onClick={event => { setAliasError(''); setAliasComposing(false); setAliasEdit({ project, value: project.alias, launcher: event.currentTarget }); }}>別名を編集</Button>}>
              <a className="project-list-item" href={openProject(project.roomId)} target="_blank" rel="noopener" aria-label={`${project.alias || project.name || '企画名未設定'}を別タブで開く`}>
                <span className="project-list-item__copy"><strong>{project.alias || project.name || '企画名未設定'}</strong>
                  {project.alias && <small>企画名 {project.name || '未設定'}</small>}
                  {project.eventDate && <small>実施日 {project.eventDate}</small>}
                  <small>企画ID {project.roomId}</small><small>{formatProjectActivity(project)}</small>
                </span><span className="project-list-item__id" aria-hidden="true">↗</span>
              </a>
            </ContainedListItem>)}</ContainedList>}
          </section>}
        </Column>
      </Grid>
    </main>
    {aliasEdit && <Modal className="app-modal" open size="xs" modalHeading="この端末での別名" closeButtonLabel="閉じる"
      primaryButtonText="保存" secondaryButtonText="キャンセル" onRequestSubmit={saveAlias} onRequestClose={closeAlias}
      launcherButtonRef={{ current: aliasEdit.launcher }} selectorPrimaryFocus="#project-local-alias" preventCloseOnClickOutside
      onKeyDownCapture={event => {
        if ((event.key === 'Enter' || event.key === 'Escape') && (event.isComposing || aliasComposing)) { event.preventDefault(); event.stopPropagation(); }
      }}>
      <div className="form-stack"><TextInput id="project-local-alias" labelText="別名" helperText="このブラウザーの企画一覧に表示します。空欄で保存すると企画名を表示します。"
        value={aliasEdit.value} onChange={event => { setAliasEdit(current => ({ ...current, value: event.target.value })); setAliasError(''); }}
        onCompositionStart={() => setAliasComposing(true)} onCompositionEnd={() => setAliasComposing(false)} />
        {aliasError && <InlineNotification kind="error" title={aliasError} hideCloseButton lowContrast />}
      </div>
    </Modal>}
  </Theme>;
}

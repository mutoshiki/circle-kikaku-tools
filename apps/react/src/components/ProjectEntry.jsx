import { useMemo, useState } from 'react';
import {
  Button, Checkbox, Column, ContainedList, ContainedListItem, Grid, Header,
  HeaderName, InlineNotification, RadioButton, RadioButtonGroup, SkipToContent,
  TextInput, Theme,
} from '@carbon/react';
import { createTemplateWorkspace, resolveInitialTool, TEMPLATE_REGISTRY, TOOL_REGISTRY } from '../services/project-workspace.js';
import { creationIntentKey, resolveEntryScreen } from '../services/project-entry.js';
import { readPortalProjects } from '../services/portal-history.js';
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

const quickStarts = Object.freeze([
  { id: 'application', label: '応募フォームで募集を始める', description: '企画を作成して、フォームの作成・共有へ進みます。', templateId: 'circle-event', view: 'application-form' },
  { id: 'participants', label: '参加者を登録する', description: '企画を作成して、名前の登録画面を開きます。', templateId: 'personal', view: 'participants', initialAction: 'register' },
  { id: 'settlement', label: '人数だけで精算する', description: '企画を作成して、人数を入力する画面を開きます。', templateId: 'personal', view: 'seisan', initialAction: 'count-only' },
]);

function quickStartUrl(start) {
  const url = new URL(import.meta.env.BASE_URL, window.location.href);
  url.searchParams.set('screen', 'create');
  url.searchParams.set('start', start);
  return url.href;
}

function selectedQuickStart() {
  const start = new URL(window.location.href).searchParams.get('start');
  return quickStarts.find(item => item.id === start) || null;
}

function validateSharedProjectLink(value) {
  const raw = String(value || '').trim();
  if (!raw) return { href: '', error: '' };
  try {
    const url = new URL(raw);
    const basePath = new URL(import.meta.env.BASE_URL, window.location.href).pathname.replace(/\/$/, '');
    const roomId = url.searchParams.get('room') || '';
    if (url.origin !== window.location.origin || url.pathname.replace(/\/$/, '') !== basePath || !/^[A-Za-z0-9_-]{6,80}$/.test(roomId)) {
      return { href: '', error: 'このサイトの企画リンクを入力してください。' };
    }
    return { href: url.href, error: '' };
  } catch {
    return { href: '', error: '企画リンクの形式を確認してください。' };
  }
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
  const quickStart = selectedQuickStart();
  const theme = useSystemTheme();
  const [templateId, setTemplateId] = useState(() => quickStart?.templateId || 'personal');
  const [roomName, setRoomName] = useState('');
  const [customTools, setCustomTools] = useState([]);
  const [error, setError] = useState('');
  const [sharedLink, setSharedLink] = useState('');
  const [sharedProjectHref, setSharedProjectHref] = useState('');
  const [sharedProjectError, setSharedProjectError] = useState('');
  const index = useMemo(() => readPortalProjects(storage), [storage]);
  const displayNames = useMemo(() => {
    const groups = new Map();
    for (const project of index.projects) {
      const name = project.name || '企画名未設定';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(project.roomId);
    }
    const names = new Map();
    for (const [name, ids] of groups) {
      // Keep duplicate numbers stable when opening a project changes list order.
      ids.sort().forEach((id, position) => names.set(id, ids.length > 1 ? `${name}（${position + 1}）` : name));
    }
    return names;
  }, [index]);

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
      const requestedToolId = TOOL_REGISTRY.find(tool => tool.view === quickStart?.view)?.id;
      const requestedToolAvailable = requestedToolId && workspace.tools[requestedToolId]?.enabled && workspace.tools[requestedToolId]?.pinned;
      const startingToolId = requestedToolAvailable ? requestedToolId : resolveInitialTool(workspace);
      const initialActionToolId = quickStart?.initialAction === 'register' ? 'participants' : quickStart?.initialAction === 'count-only' ? 'settlement' : null;
      const initialAction = initialActionToolId && workspace.tools[initialActionToolId]?.enabled && workspace.tools[initialActionToolId]?.pinned
        ? quickStart.initialAction
        : undefined;
      storage.setItem(intentKey, JSON.stringify({ roomId, roomName: roomName.trim(), workspace, ...(initialAction ? { initialAction } : {}) }));
      const url = projectUrl(roomId);
      url.searchParams.set('view', viewForTool.get(startingToolId) || 'tools');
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
            {quickStart && <div className="project-entry-quick-start-note"><strong>{templateId === quickStart.templateId ? quickStart.label : TEMPLATE_REGISTRY[templateId]?.label || quickStart.label}</strong><p>{templateId === quickStart.templateId ? quickStart.description : '選択したテンプレートのタブから開始します。'}企画名は後から変更できます。</p></div>}
            <form className="project-create-form" onSubmit={createProject}>
              <TextInput id="new-project-name" labelText="企画名（任意）" helperText={templateId === 'circle-event'
                ? '設定した企画名は応募フォームに引き継がれます。未設定でもフォーム作成時に入力できます。'
                : '企画名はあとから変更できます。この操作は名前を設定せずに進められます。'} placeholder="例：秋名山登山企画" value={roomName} onChange={event => setRoomName(event.target.value)} />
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
            <section className="project-entry-shared-link" aria-labelledby="project-entry-shared-link-heading">
              <h2 id="project-entry-shared-link-heading">共有された企画を開く</h2>
              <p>このサイトの企画リンクを貼り付けて、共有されている企画を確認できます。</p>
              <TextInput id="shared-project-link" labelText="共有された企画リンク" placeholder="https://…/?room=…" value={sharedLink} invalid={Boolean(sharedProjectError)} invalidText={sharedProjectError} onChange={event => {
                const value = event.target.value;
                const result = validateSharedProjectLink(value);
                setSharedLink(value);
                setSharedProjectHref(result.href);
                setSharedProjectError(result.error);
              }} />
              {sharedProjectHref
                ? <Button kind="tertiary" href={sharedProjectHref} target="_blank" rel="noopener">共有された企画リンクを開く</Button>
                : <Button kind="tertiary" disabled>共有された企画リンクを開く</Button>}
            </section>
            <section className="project-entry-quick-start" aria-labelledby="project-entry-quick-start-heading">
              <h2 id="project-entry-quick-start-heading">何から始めますか？</h2>
              <p>目的を選ぶと、必要な画面から始められます。</p>
              <div className="project-entry-quick-start-actions">{quickStarts.map((item, index) => <div className="project-entry-quick-start-card" key={item.id}>
                <div><strong>{item.label}</strong><p>{item.description}</p></div>
                <Button kind={index === 0 ? 'primary' : 'tertiary'} href={quickStartUrl(item.id)} target="_blank" rel="noopener" aria-label={item.label}>始める</Button>
              </div>)}</div>
            </section>
            {index.status === 'empty' && <div className="project-list-empty"><h2>最近開いた企画はありません</h2><p>共有リンクから企画を開くと、ここに追加されます。</p></div>}
            {index.status === 'unavailable' && <InlineNotification kind="error" title="企画履歴を読み取れません" subtitle="共有リンクから企画を開いてください。" hideCloseButton />}
            {index.status === 'partial' && <InlineNotification kind="warning" title="企画履歴の一部を読み取れません" subtitle="表示されない企画は、共有リンクから直接開いてください。" hideCloseButton />}
            {index.projects.length > 0 && <ContainedList label="最近開いた企画" kind="on-page">{index.projects.map(project => <ContainedListItem key={project.roomId}>
              <div className="project-list-item">
                <div className="project-list-item__copy"><strong>{displayNames.get(project.roomId)}</strong>
                  {project.eventDate && <small>実施日 {project.eventDate}</small>}
                  <small>企画ID {project.roomId}</small><small>{formatProjectActivity(project)}</small>
                </div>
                <Button kind="tertiary" size="md" href={openProject(project.roomId)} target="_blank" rel="noopener"
                  aria-label={`${displayNames.get(project.roomId)}を開く（別タブ）`}>開く</Button>
              </div>
            </ContainedListItem>)}</ContainedList>}
          </section>}
        </Column>
      </Grid>
    </main>
  </Theme>;
}

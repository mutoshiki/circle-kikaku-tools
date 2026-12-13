import { useMemo, useState } from 'react';
import {
  Accordion, AccordionItem, Button, Checkbox, Column, ContainedList, ContainedListItem, Grid, Header,
  HeaderName, InlineNotification, RadioButton, RadioButtonGroup, SkipToContent,
  TextInput, Theme,
} from '@carbon/react';
import { createTemplateWorkspace, resolveInitialTool, TEMPLATE_REGISTRY, TOOL_REGISTRY } from '../services/project-workspace.js';
import { creationIntentKey, resolveEntryScreen } from '../services/project-entry.js';
import { readPortalProjects } from '../services/portal-history.js';
import SectionHeading from './ui/SectionHeading.jsx';
import useSystemTheme from '../hooks/useSystemTheme.js';

const templateLabels = {
  personal: '基本（参加者・車割・精算）',
  'circle-event': '応募フォームと班割も使う',
  'circle-mountain': '登山計画書と学務書類も使う',
  custom: 'タブを自分で選ぶ',
};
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
  { id: 'application', label: '応募フォームで募集を始める', submitLabel: '作成してフォーム作成へ', templateId: 'circle-event', view: 'application-form' },
  { id: 'participants', label: '参加者を登録する', submitLabel: '作成して参加者を登録', templateId: 'personal', view: 'participants', initialAction: 'register' },
  { id: 'settlement', label: '人数だけで精算する', submitLabel: '作成して人数を入力', templateId: 'personal', view: 'seisan', initialAction: 'count-only' },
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
  const [invalidTools, setInvalidTools] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [sharedLink, setSharedLink] = useState('');
  const { href: sharedProjectHref, error: sharedProjectError } = validateSharedProjectLink(sharedLink);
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
    if (templateId === 'custom' && customTools.length === 0) {
      setTemplateOpen(true);
      setInvalidTools(true);
      window.requestAnimationFrame(() => document.getElementById('custom-tool-application-form')?.focus());
      return;
    }
    try {
      if (typeof crypto?.randomUUID !== 'function') {
        setError('このブラウザーでは企画を作成できません。ブラウザーを更新してください。');
        return;
      }
      const roomId = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
      const workspace = createTemplateWorkspace({ templateId, customTools });
      const intentKey = creationIntentKey(roomId);
      const requestedToolId = TOOL_REGISTRY.find(tool => tool.view === quickStart?.view)?.id;
      const startingToolId = requestedToolId || resolveInitialTool(workspace);
      const initialAction = quickStart?.initialAction;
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
            <SectionHeading as="h1" className="project-entry-heading" id="project-entry-heading" title={quickStart?.label || '新しい企画'} actions={<Button kind="ghost" size="sm" href={new URL(import.meta.env.BASE_URL, window.location.href).href}>企画一覧へ戻る</Button>} />
            <form className="project-create-form" onSubmit={createProject}>
              <TextInput id="new-project-name" labelText="企画名（任意）" helperText="あとから変更できます。" placeholder="例：春の交流会" value={roomName} onChange={event => setRoomName(event.target.value)} />
              {!quickStart && <Accordion><AccordionItem title="使うタブを変更" open={templateOpen} onHeadingClick={({ isOpen }) => setTemplateOpen(isOpen)}>
                <RadioButtonGroup legendText="タブの構成" name="project-template" valueSelected={templateId} onChange={value => { setTemplateId(String(value)); setInvalidTools(false); }} orientation="vertical">
                  {Object.values(TEMPLATE_REGISTRY).map(template => <RadioButton key={template.id} id={`template-${template.id}`} labelText={templateLabels[template.id]} value={template.id} />)}
                </RadioButtonGroup>
                {templateId === 'custom' && <fieldset className="project-custom-tools"><legend>最初に表示するタブ</legend>{TOOL_REGISTRY.filter(tool => !tool.system).map(tool => <Checkbox key={tool.id} id={`custom-tool-${tool.id}`} labelText={tool.label} checked={customTools.includes(tool.id)} onChange={(_, { checked }) => { setInvalidTools(false); setCustomTools(current => checked ? [...new Set([...current, tool.id])] : current.filter(id => id !== tool.id)); }} />)}{invalidTools && <p role="alert">最初に使うタブを1つ以上選んでください。</p>}</fieldset>}
              </AccordionItem></Accordion>}
              {error && <InlineNotification kind="error" title={error} hideCloseButton />}
              <Button type="submit" kind="primary">{quickStart?.submitLabel || '企画を作成'}</Button>
            </form>
          </section> : <section className="project-entry-panel" aria-labelledby="project-entry-heading">
            <SectionHeading as="h1" className="project-entry-heading" id="project-entry-heading" title="企画一覧" actions={<Button kind="primary" href={createUrl()} target="_blank" rel="noopener">新しい企画を作成</Button>} />
            {index.status === 'unavailable' && <InlineNotification kind="error" title="企画履歴を読み取れません" subtitle="共有リンクから企画を開いてください。" hideCloseButton />}
            {index.status === 'partial' && <InlineNotification kind="warning" title="企画履歴の一部を読み取れません" subtitle="表示されない企画は、共有リンクから直接開いてください。" hideCloseButton />}
            {index.projects.length > 0 && <><ContainedList label="最近開いた企画" kind="on-page">{index.projects.map(project => <ContainedListItem key={project.roomId}>
              <div className="project-list-item">
                <div className="project-list-item__copy"><strong>{displayNames.get(project.roomId)}</strong>
                  {project.eventDate && <small>実施日 {project.eventDate}</small>}
                  <small>企画ID {project.roomId}</small><small>{formatProjectActivity(project)}</small>
                </div>
                <Button kind="tertiary" size="md" href={openProject(project.roomId)} target="_blank" rel="noopener"
                  aria-label={`${displayNames.get(project.roomId)}を開く（別タブ）`}>開く</Button>
              </div>
            </ContainedListItem>)}</ContainedList><p className="project-entry-local-label">このブラウザーで開いた企画の履歴です。</p></>}
            <section className="project-entry-quick-start" aria-labelledby="project-entry-quick-start-heading">
              <h2 id="project-entry-quick-start-heading">目的から始める</h2>
              <div className="project-entry-quick-start-actions">{quickStarts.map(item => <Button key={item.id} kind="ghost" href={quickStartUrl(item.id)} target="_blank" rel="noopener">{item.label}</Button>)}</div>
            </section>
            <Accordion><AccordionItem title="共有リンクから開く">
              <div className="project-entry-shared-link">
                <TextInput id="shared-project-link" labelText="共有された企画リンク" placeholder="https://…/?room=…" value={sharedLink} invalid={Boolean(sharedProjectError)} invalidText={sharedProjectError} onChange={event => setSharedLink(event.target.value)} />
                {sharedProjectHref
                  ? <Button kind="tertiary" href={sharedProjectHref} target="_blank" rel="noopener">共有された企画リンクを開く</Button>
                  : <Button kind="tertiary" disabled>共有された企画リンクを開く</Button>}
              </div>
            </AccordionItem></Accordion>
          </section>}
        </Column>
      </Grid>
    </main>
  </Theme>;
}

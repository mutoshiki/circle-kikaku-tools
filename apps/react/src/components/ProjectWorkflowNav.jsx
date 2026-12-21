import { Button, Link } from '@carbon/react';
import './project-workflow-nav.scss';

const commonTools = [
  { id: 'home', label: '企画ホームへ' },
  { id: 'application-form', label: '応募フォーム', view: 'application-form' },
  { id: 'participants', label: '参加者', view: 'participants' },
  { id: 'car', label: '車割', view: 'car' },
];
const hikingTools = [
  { id: 'team', label: '班割', view: 'team' },
  { id: 'mountain-plan', label: '登山計画書', view: 'mountain-plan' },
  { id: 'submission-documents', label: '学務の引き継ぎ', view: 'submission-documents' },
];
const settlement = { id: 'settlement', label: '精算', view: 'seisan' };

function toolHref(currentUrl, view) {
  const url = new URL(currentUrl);
  for (const key of ['view', 'allocation', 'handoff', 'token']) url.searchParams.delete(key);
  url.hash = '';
  if (view) url.searchParams.set('view', view);
  return url.href;
}

export default function ProjectWorkflowNav({ eventType, activeTool, additionalTools, currentUrl, onNavigate, onOpenAnnouncement }) {
  const tools = [...commonTools, ...(eventType === 'hike' ? hikingTools : additionalTools), settlement];
  return <nav className="project-workflow-nav" aria-label="企画内の移動">
    <ul>
      {tools.map(({ id, label, view }) => <li key={id}>
        <Link href={toolHref(currentUrl, view)} aria-current={activeTool === id ? 'page' : undefined} onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onNavigate(id);
        }}>{label}</Link>
      </li>)}
      {onOpenAnnouncement && <li><Button kind="ghost" size="lg" onClick={onOpenAnnouncement}>発表文を作る</Button></li>}
    </ul>
  </nav>;
}

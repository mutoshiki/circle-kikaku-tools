import { Link } from '@carbon/react';
import { ArrowLeft } from '@carbon/icons-react';
import './project-workflow-nav.scss';

export default function ProjectWorkflowNav({ currentUrl, onNavigate }) {
  const url = new URL(currentUrl);
  for (const key of ['view', 'allocation', 'handoff', 'token']) url.searchParams.delete(key);
  url.hash = '';
  return <nav className="project-workflow-nav" aria-label="企画内の移動">
    <Link href={url.href} onClick={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onNavigate('home');
    }}><ArrowLeft aria-hidden="true" />企画ホームへ</Link>
  </nav>;
}

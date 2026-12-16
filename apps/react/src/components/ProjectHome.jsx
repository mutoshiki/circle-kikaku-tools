import { useMemo } from 'react';
import { Button } from '@carbon/react';
import { ArrowRight } from '@carbon/icons-react';
import InitialEmptyState from './InitialEmptyState.jsx';
import { PROJECT_EVENT_TYPES } from '../services/project-entry.js';
import { getProjectProgress } from '../services/project-progress.js';
import { TOOL_REGISTRY } from '../services/project-workspace.js';
import './project-home.scss';

export default function ProjectHome({ runtime, room, roomStatus, eventType, onOpenTool, onImportParticipants }) {
  const domain = runtime.store.domain;
  const progress = useMemo(() => getProjectProgress({ room, roomStatus, domain, eventType }), [room, roomStatus, domain, eventType]);
  if (!progress) return <InitialEmptyState headingId="project-home-load-heading" roomStatus={roomStatus} />;

  const eventDate = room.meta?.eventDate || room.meta?.applicationSync?.eventDate || room.eventDate;
  const typeLabel = PROJECT_EVENT_TYPES[eventType] || '種別未設定';
  const canImportParticipants = Object.hasOwn(PROJECT_EVENT_TYPES, eventType)
    && !domain.applicants.validApplicationSync(room.meta?.applicationSync)
    && typeof onImportParticipants === 'function';
  const nextTitle = TOOL_REGISTRY.find(tool => tool.id === progress.next.tool)?.label;

  return <section className="project-home" aria-labelledby="project-home-heading">
    <header className="project-home__header">
      <h1 id="project-home-heading" tabIndex={-1}>{room.roomName || '企画ホーム'}</h1>
      <p className="project-home__metadata">{typeLabel} · {eventDate ? `実施日 ${eventDate}` : '実施日未設定'}</p>
      <Button renderIcon={ArrowRight} onClick={() => onOpenTool(progress.next.tool)}>{progress.next.label}</Button>
      {canImportParticipants && <Button kind="ghost" size="sm" onClick={onImportParticipants}>回答表から参加者を登録</Button>}
    </header>
    <div className="project-home__groups">
      {progress.groups.map(({ title, tasks }, index) => <section key={title} aria-labelledby={`project-home-stage-${index}`} className="project-home__group">
        <h2 id={`project-home-stage-${index}`}>{title}</h2>
        <ul>{tasks.map(task => <li key={task.tool}>
          {task === progress.next && nextTitle !== title && <h3>{nextTitle}</h3>}
          <p>{task.status}</p>
          {task !== progress.next && <Button kind="ghost" size="sm" renderIcon={ArrowRight} onClick={() => onOpenTool(task.tool)}>{task.label}</Button>}
        </li>)}</ul>
      </section>)}
    </div>
  </section>;
}

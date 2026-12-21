import { useEffect, useMemo, useState } from 'react';
import { Button, Column, Grid } from '@carbon/react';
import { ArrowRight, CheckmarkFilled, Copy } from '@carbon/icons-react';
import InitialEmptyState from './InitialEmptyState.jsx';
import { PROJECT_EVENT_TYPES } from '../services/project-entry.js';
import { createProjectDomain } from '../services/project-domain.js';
import { getProjectProgress } from '../services/project-progress.js';
import './project-home.scss';

const dateText = value => String(value).replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, year, month, day) => `${year}年${Number(month)}月${Number(day)}日`);

export default function ProjectHome({ runtime, room, roomStatus, eventType, onOpenTool, onImportParticipants, onCopyApplicationLink, onOpenAnnouncement, additionalTools = [] }) {
  const domain = runtime.store.domain;
  const [draft, setDraft] = useState(() => runtime.storage.read('announcementDraft'));
  useEffect(() => {
    const refresh = () => setDraft(runtime.storage.read('announcementDraft'));
    window.addEventListener('sanpokai-announcement-draft-change', refresh);
    refresh();
    return () => window.removeEventListener('sanpokai-announcement-draft-change', refresh);
  }, [runtime]);
  const progress = useMemo(() => {
    let announcementState;
    if (draft && eventType) {
      const project = createProjectDomain({
        getRoom: () => room,
        getAnnouncement: () => ({ eventDate: room.meta?.applicationSync?.eventDate || '' }),
        settlement: domain.settlement,
      });
      const generated = project.bodyText({ allowPlaceholder: true, typedProject: true });
      announcementState = draft.source !== generated ? 'stale' : draft.copied ? 'copied' : 'draft';
    }
    return getProjectProgress({ room, roomStatus, domain, eventType, announcementState });
  }, [room, roomStatus, domain, eventType, draft]);
  if (!progress) return <InitialEmptyState headingId="project-home-load-heading" roomStatus={roomStatus} />;

  const { groups, phase, next, headline, summary, explanation, deadline, details } = progress;
  const eventDate = room.meta?.eventDate || room.meta?.applicationSync?.eventDate || room.eventDate;
  const typeLabel = PROJECT_EVENT_TYPES[eventType] || '種別未設定';
  const canImport = Boolean(PROJECT_EVENT_TYPES[eventType]) && !progress.linked && phase === 0 && Boolean(onImportParticipants);
  const showParallelPrep = (phase === 1 && progress.canAnnounce) || phase === 2;
  const hikingDocuments = phase === 3 && eventType === 'hike' && progress.hasReadyRoster;
  const parallel = showParallelPrep
    ? groups[2].tasks.filter(task => task !== next && !task.done)
    : hikingDocuments ? groups[2].tasks.filter(task => task.tool === 'mountain-plan' || task.tool === 'submission-documents') : [];
  const otherBalances = details.filter(detail => detail !== summary && detail !== headline);

  const openTask = (task, event) => {
    if (task.kind === 'announcement' && onOpenAnnouncement) onOpenAnnouncement(event);
    else if (task.kind === 'copy' && onCopyApplicationLink) onCopyApplicationLink();
    else onOpenTool(task.tool, { sectionId: task.sectionId });
  };
  const renderTask = (task, kind = 'ghost') => <Button
    className="project-home__action" kind={kind} size="lg" renderIcon={task.kind === 'copy' ? Copy : ArrowRight}
    onClick={event => openTask(task, event)}>{task.label}</Button>;

  return <Grid as="section" className="project-home" aria-labelledby="project-home-heading">
    <Column sm={4} md={8} lg={16}>
      <div className="project-home__body">
        <header className="project-home__header">
          <h1 id="project-home-heading" tabIndex={-1}>{room.roomName || '企画名未設定'}</h1>
          <dl className="project-home__metadata">
            <div><dt className="cds--visually-hidden">企画の種類</dt><dd>{typeLabel}</dd></div>
            {eventDate && <div><dt>開催日</dt><dd>{dateText(eventDate)}</dd></div>}
            {deadline && <div><dt>応募締切</dt><dd>{dateText(deadline)}</dd></div>}
          </dl>
        </header>

        <section className="project-home__focus" aria-label="今やること">
          <p className="project-home__phase">{next.done ? <><CheckmarkFilled aria-hidden="true" /> 作業状況</> : '今やること'}</p>
          <h2>{headline}</h2>
          {progress.focusSummary && <p className="project-home__summary">{progress.focusSummary}</p>}
          {explanation && <p>{explanation}</p>}
          {otherBalances.length > 0 && <ul className="project-home__balances">{otherBalances.map(detail => <li key={detail}>{detail}</li>)}</ul>}
          {!next.done && renderTask(next, 'primary')}
          {canImport && <div className="project-home__alternate">
            <p>別のフォームで募集済みの場合</p>
            <Button className="project-home__action" kind="ghost" size="lg" renderIcon={ArrowRight} onClick={onImportParticipants}>回答表から名前を貼り付ける</Button>
          </div>}
        </section>

        {parallel.length > 0 && <section className="project-home__parallel" aria-labelledby="project-home-parallel-heading">
          <h2 id="project-home-parallel-heading">{hikingDocuments ? '登山の書類' : 'あわせて進められる準備'}</h2>
          <ul>{parallel.map(task => <li key={task.tool}>{renderTask(task)}</li>)}</ul>
        </section>}

        <section className="project-home__progress" aria-labelledby="project-home-progress-heading">
          <h2 id="project-home-progress-heading">企画の進み具合</h2>
          <ol>
            {groups.map(({ title, status, upcoming }, index) => <li key={title} data-upcoming={upcoming || undefined} aria-current={index === phase && !next.done ? 'step' : undefined}>
              <div className="project-home__step-title">
                <strong>{title}</strong>
                {index === phase && !next.done && <span aria-hidden="true">現在</span>}
              </div>
              <span className="project-home__step-status">{status}</span>
            </li>)}
          </ol>
          <details className="project-home__tasks">
            <summary>作業一覧</summary>
            {[...groups, ...(additionalTools.length ? [{ title: '追加の作業', tasks: additionalTools.map(({ id, label }) => ({ tool: id, label })) }] : [])]
              .map(({ title, tasks }) => ({ title, tasks: tasks.filter(task => (task !== next || next.done) && !parallel.includes(task)) }))
              .filter(({ tasks }) => tasks.length > 0)
              .map(({ title, tasks }) => <section key={title}>
                <h3>{title}</h3>
                <ul>{tasks.map(task => <li key={`${task.tool}-${task.kind}`}>{renderTask(task)}</li>)}</ul>
              </section>)}
          </details>
        </section>
      </div>
    </Column>
  </Grid>;
}

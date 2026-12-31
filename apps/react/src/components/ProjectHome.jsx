import { useEffect, useMemo, useState } from 'react';
import { Button, Column, Grid } from '@carbon/react';
import { ArrowRight, CheckmarkFilled, Copy } from '@carbon/icons-react';
import InitialEmptyState from './InitialEmptyState.jsx';
import { PROJECT_EVENT_TYPES } from '../services/project-entry.js';
import { TOOL_REGISTRY } from '../services/project-workspace.js';
import { createProjectDomain } from '../services/project-domain.js';
import { getProjectProgress } from '../services/project-progress.js';
import './project-home.scss';

const commonToolIds = ['application-form', 'participants', 'car'];
const hikeToolIds = ['team', 'mountain-plan', 'submission-documents'];

const dateText = value => String(value).replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, year, month, day) => `${year}年${Number(month)}月${Number(day)}日`);

export default function ProjectHome({ runtime, room, roomStatus, eventType, onOpenTool, onImportParticipants, onCopyApplicationLink, onOpenAnnouncement }) {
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

  const { attentionTasks, groups, phase, next, headline, explanation, deadline } = progress;
  const eventDate = room.meta?.eventDate || room.meta?.applicationSync?.eventDate || room.eventDate;
  const toolIds = [...commonToolIds, ...(eventType === 'hike' ? hikeToolIds : []), 'settlement'];
  const tools = toolIds.map(id => TOOL_REGISTRY.find(tool => tool.id === id));
  const canImport = Boolean(PROJECT_EVENT_TYPES[eventType]) && !progress.linked && phase === 0 && Boolean(onImportParticipants);

  const openTask = task => {
    if (task.kind === 'copy' && onCopyApplicationLink) onCopyApplicationLink();
    else onOpenTool(task.tool, { sectionId: task.sectionId, target: task.tool === 'participants' && !progress.hasReadyRoster ? 'applicants' : undefined });
  };
  const renderTask = (task, kind = 'ghost') => <Button
    className="project-home__action" kind={kind} size="lg" renderIcon={task.kind === 'copy' ? Copy : ArrowRight}
    onClick={() => openTask(task)}>{task.label}</Button>;

  return <Grid as="section" className="project-home" aria-labelledby="project-home-heading">
    <Column sm={4} md={8} lg={16}>
      <div className="project-home__body">
        <header className="project-home__header">
          <h1 id="project-home-heading" tabIndex={-1}>企画ホーム</h1>
          {(eventDate || deadline) && <dl className="project-home__metadata">
            {eventDate && <div><dt>開催日</dt><dd>{dateText(eventDate)}</dd></div>}
            {deadline && <div><dt>応募締切</dt><dd>{dateText(deadline)}</dd></div>}
          </dl>}
        </header>

        <section className="project-home__progress" aria-label="企画の進み具合">
          <ol>
            {groups.map(({ title }, index) => <li key={title} aria-current={index === phase && !next.done ? 'step' : undefined}>{title}</li>)}
          </ol>
        </section>

        <section className="project-home__focus" aria-labelledby="project-home-attention-heading">
          <h2 id="project-home-attention-heading">今できる作業</h2>
          {next.done ? <p className="project-home__complete"><CheckmarkFilled aria-hidden="true" /> 精算が完了しました</p>
            : phase === 3 ? <ul className="project-home__attention-list">
              {attentionTasks.map(task => <li key={task.sectionId || task.label}>
                <p>{task.amountStatus ? (task.status.includes('受け取り待ち') ? `部費の受け取り待ち（${task.amountStatus.replace("未受領の部費 ", "")}）` : task.amountStatus) : task.status}</p>
                {renderTask(task)}
              </li>)}
            </ul>
            : <>
              {(phase !== 0 || progress.linked) && <p className="project-home__summary">{headline}</p>}
              {progress.focusSummary && <p>{progress.focusSummary}</p>}
              {explanation && <p>{explanation}</p>}
              {attentionTasks.map((task, index) => <div key={task.tool}>
                {index > 0 && <p>{task.status}</p>}
                {renderTask(task, index === 0 ? 'primary' : 'ghost')}
              </div>)}
            </>}
          {phase === 2 && progress.canAnnounce && onOpenAnnouncement && <Button className="project-home__action" kind="ghost" size="lg" renderIcon={ArrowRight} onClick={onOpenAnnouncement}>発表文を作る</Button>}
          {canImport && <div className="project-home__alternate">
            <Button className="project-home__action" kind="ghost" size="lg" renderIcon={ArrowRight} onClick={onImportParticipants}>既に別のGoogleフォームで募集した場合はこちら</Button>
          </div>}
        </section>

        <section className="project-home__tools" aria-labelledby="project-home-tools-heading">
          <h2 id="project-home-tools-heading">機能</h2>
          <ul>
            {tools.map(tool => <li key={tool.id}><Button kind="ghost" size="lg" renderIcon={ArrowRight}
              aria-describedby={tool.maintenance ? 'maintenance-status-' + tool.id : undefined}
              onClick={() => onOpenTool(tool.id, {})}>{tool.label}</Button>
              {tool.maintenance && <div id={'maintenance-status-' + tool.id} className="row-detail">改修中</div>}
            </li>)}
            {phase !== 2 && onOpenAnnouncement && progress.canAnnounce && <li><Button kind="ghost" size="lg" renderIcon={ArrowRight}
              onClick={onOpenAnnouncement}>発表文を作る</Button></li>}
          </ul>
        </section>
      </div>
    </Column>
  </Grid>;
}

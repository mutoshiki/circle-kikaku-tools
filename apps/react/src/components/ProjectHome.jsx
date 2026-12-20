import { useMemo } from 'react';
import { Accordion, AccordionItem, Button } from '@carbon/react';
import { ArrowRight, Copy } from '@carbon/icons-react';
import InitialEmptyState from './InitialEmptyState.jsx';
import { PROJECT_EVENT_TYPES } from '../services/project-entry.js';
import { getProjectProgress } from '../services/project-progress.js';
import './project-home.scss';

function WorkSections({ groups, next, onOpenTool, condensed = false }) {
  return <div className="project-home__groups">
    {groups.map(({ title, tasks }) => <section key={title} className="project-home__group">
      <h2>{title}</h2>
      <ul>{tasks.filter(task => condensed || task !== next).map(task => <li key={task.tool}>
        <Button kind="ghost" size="sm" renderIcon={ArrowRight} onClick={() => onOpenTool(task.tool)}>{task.label}</Button>
        {!condensed && <p>{task.status}</p>}
      </li>)}</ul>
    </section>)}
  </div>;
}

export default function ProjectHome({ runtime, room, roomStatus, eventType, onOpenTool, onImportParticipants, onCopyApplicationLink, onOpenAnnouncement, additionalTools = [] }) {
  const domain = runtime.store.domain;
  const progress = useMemo(() => getProjectProgress({ room, roomStatus, domain, eventType }), [room, roomStatus, domain, eventType]);
  if (!progress) return <InitialEmptyState headingId="project-home-load-heading" roomStatus={roomStatus} />;

  const eventDate = room.meta?.eventDate || room.meta?.applicationSync?.eventDate || room.eventDate;
  const typeLabel = PROJECT_EVENT_TYPES[eventType] || '種別未設定';
  const canImport = Boolean(PROJECT_EVENT_TYPES[eventType]) && !progress.linked && Boolean(onImportParticipants);
  const canCopy = Boolean(progress.applicationUrl && onCopyApplicationLink);
  const nextGroup = progress.groups.find(({ tasks }) => tasks.includes(progress.next));
  const remaining = progress.groups.filter(({ tasks }) => tasks.some(task => task !== progress.next));
  const laterSteps = progress.groups.slice(1);
  const extraGroup = additionalTools.length ? [{ title: '追加の作業', tasks: additionalTools.map(({ id, label }) => ({ tool: id, label })) }] : [];
  const openNext = () => onOpenTool(progress.next.tool);

  return <section className="project-home" aria-labelledby="project-home-heading">
    <header className="project-home__header">
      <h1 id="project-home-heading" tabIndex={-1}>{room.roomName || '企画ホーム'}</h1>
      <p className="project-home__metadata">{typeLabel}{eventDate && ` · 実施日 ${eventDate}`}</p>
    </header>

    {progress.earlyRecruitment ? <>
      <div className="project-home__choices">
        <section className="project-home__choice">
          <h2>参加者を集める</h2>
          {canCopy ? <>
            <p>応募リンクをコピーして、らくらく連絡網の募集投稿に貼り付けます。</p>
            <Button renderIcon={Copy} onClick={onCopyApplicationLink}>応募リンクをコピー</Button>
            <Button kind="ghost" size="sm" onClick={openNext}>応募フォームを開く</Button>
          </> : <Button renderIcon={ArrowRight} onClick={openNext}>{progress.next.label}</Button>}
        </section>
        {canImport && <section className="project-home__choice project-home__choice--alternate">
          <h2>すでに募集した</h2>
          <Button kind="tertiary" renderIcon={ArrowRight} onClick={onImportParticipants}>回答表から名前を貼り付ける</Button>
        </section>}
      </div>
      <ol className="project-home__steps" aria-label="この後の流れ">
        {laterSteps.map(({ title }) => <li key={title}>{title}</li>)}
      </ol>
      <Accordion><AccordionItem title="作業一覧">
        <WorkSections groups={[...laterSteps, ...extraGroup]} onOpenTool={onOpenTool} condensed />
      </AccordionItem></Accordion>
    </> : <>
      {progress.canAnnounce && <section className="project-home__choice project-home__choice--alternate">
        <h2>参加者を発表する</h2>
        <Button kind="tertiary" renderIcon={ArrowRight} onClick={onOpenAnnouncement}>発表文を作る</Button>
      </section>}
      <section className="project-home__choice">
        <h2>{nextGroup.title}</h2>
        <p>{progress.summary}</p>
        <Button renderIcon={ArrowRight} onClick={openNext}>{progress.next.label}</Button>
      </section>
      <WorkSections groups={remaining} next={progress.next} onOpenTool={onOpenTool} />
      {extraGroup.length > 0 && <Accordion><AccordionItem title="作業一覧"><WorkSections groups={extraGroup} onOpenTool={onOpenTool} condensed /></AccordionItem></Accordion>}
      {canImport && <Button kind="ghost" renderIcon={ArrowRight} onClick={onImportParticipants}>回答表から名前を貼り付ける</Button>}
    </>}
  </section>;
}

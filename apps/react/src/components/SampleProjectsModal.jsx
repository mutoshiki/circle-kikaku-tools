import { Button, Modal } from '@carbon/react';
import { SAMPLE_PROJECTS } from '../services/sample-projects.js';

export default function SampleProjectsModal({ onClose }) {
  return <Modal className="app-modal sample-modal" open hasScrollingContent size="sm"
    closeButtonLabel="閉じる" modalHeading="サンプル企画" primaryButtonText="閉じる"
    onRequestSubmit={onClose} onRequestClose={onClose} selectorPrimaryFocus="#sample-project-form">
    <div id="sample-project-content" className="sample-projects">
      <p>参加者名と費用は架空です。見本は別タブで開き、変更はほかの端末にも反映されます。</p>
      {SAMPLE_PROJECTS.map(project => <section className="sample-project" key={project.kind} aria-labelledby={`sample-heading-${project.kind}`}>
        <h3 id={`sample-heading-${project.kind}`}>{project.label}</h3>
        <p>{project.description}</p>
        <p className="sample-project__capacity">{project.applicants ? `応募${project.applicants}人から${project.people}人を確定` : `${project.people}人を登録`}・車{project.cars}台（各車5人）</p>
        <Button id={`sample-project-${project.kind}`} kind="tertiary" size="md" href={project.href}
          target="_blank" rel="noopener noreferrer" aria-label={`${project.label}の見本を開く（別タブ）`}>開く</Button>
      </section>)}
    </div>
  </Modal>;
}

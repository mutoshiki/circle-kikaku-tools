import { normalizeProjectEventType } from './project-entry.js';

export const offlineFormMakerSession = Object.freeze({
  async prepare() { return { accepting: false, acceptanceMode: 'paused', previewOnly: true }; },
  async listJobs() { return []; },
  async getJob() { return null; },
  async enqueue() { throw new Error('オフラインの確認画面ではフォームを作成できません。'); },
  getHandoffToken() { return ''; },
});

function subtractDays(value, days) {
  const date = new Date(`${String(value || '')}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function parseApplicationFormUrl(formUrl) {
  try {
    const url = new URL(String(formUrl || ''));
    return url.protocol === 'https:' && url.hostname === 'docs.google.com' && /^\/forms\/d\/(?:e\/)?[A-Za-z0-9_-]+\/viewform\/?$/.test(url.pathname) ? url.href : '';
  } catch { return ''; }
}

export function applicationResponsesUrl(application, roomId) {
  const formId = application?.formId;
  if (application?.projectId && application.projectId !== roomId) return '';
  if (typeof formId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(formId)) return '';
  return `https://docs.google.com/forms/d/${formId}/edit#responses`;
}

export function createFormMakerWorkspaceProps({ runtime, room, eventType, active = true, onNotice = () => {}, onViewApplicants = () => {} }) {
  const debugSample = runtime.debugSample === true;
  const eventDate = String(room?.meta?.eventDate || room?.meta?.applicationSync?.eventDate || room?.eventDate || '');
  const linked = room?.meta?.applicationSync;
  const parsedFormUrl = parseApplicationFormUrl(linked?.formUrl);
  const projectType = normalizeProjectEventType(eventType);
  const deadline = room?.meta?.applicationDeadline || linked?.deadline || '';
  const project = Object.freeze({
    roomId: runtime.roomId,
    projectName: String(room?.roomName || '').trim(),
    eventDate,
    ...(projectType ? { eventType: projectType, deadline } : {}),
    ...(debugSample ? {
      debugSample: true,
      sampleInput: {
        planName: String(room?.roomName || '').trim() || 'デバッグ用サンプル企画',
        editorEmail: 'sample-editor@example.invalid',
        eventDate,
        deadline: subtractDays(eventDate, 2),
        description: '集合場所：新宿駅西口。集合時刻：6:30。持ち物：雨具・飲料・昼食。雨天時は前日18時までに連絡します。',
      },
    } : {}),
  });
  return {
    project,
    applicationSnapshot: !debugSample && linked?.kind === 'formApplicationSync' && Number(linked.version) === 2 && (!linked.projectId || linked.projectId === runtime.roomId)
      ? { linked: true, formUrl: parsedFormUrl, responseCount: linked.responseCount !== undefined && linked.responseCount !== null && Number.isFinite(Number(linked.responseCount)) ? Math.max(0, Number(linked.responseCount)) : null }
      : null,
    sampleMode: debugSample,
    session: runtime.external.formMakerSession || offlineFormMakerSession,
    active,
    onNotice,
    onViewApplicants,
    createProjectLink: () => runtime.external.prepareApplicationForm({ room }),
    onHandoffReady: result => runtime.external.acceptApplicationFormHandoff(result),
    onProjectNameChange: name => runtime.store.command('rename', { name }),
  };
}

export async function loadFormMakerWorkspace() {
  const module = await import('@sanpokai/form-maker-workspace');
  return { default: module.FormMakerWorkspace };
}

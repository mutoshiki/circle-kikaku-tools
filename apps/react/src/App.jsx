import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Button, Column, Grid, Modal, Theme, Tabs, TabList, Tab,
  TabPanels, TabPanel, ToastNotification, InlineLoading,
} from '@carbon/react';
import ProjectWorkflowNav from './components/ProjectWorkflowNav.jsx';
import ProjectDebugControls from './components/ProjectDebugControls.jsx';
import AppHeader from './components/AppHeader.jsx';
import useSystemTheme from './hooks/useSystemTheme.js';
import Participants from './components/Participants.jsx';
import ProjectHome from './components/ProjectHome.jsx';
import Allocation from './components/Allocation.jsx';
import Settlement from './components/Settlement.jsx';
import SettlementSettingsModal from './components/SettlementSettingsModal.jsx';
import { BugModal, GuidanceModal, HistoryModal, OverviewModal } from './components/ProjectTools.jsx';
import { beginSettlementEdit } from './components/settlement/edit.js';
import { ToolManager, ExternalToolWorkspace } from './components/ProjectToolsWorkspace.jsx';
import { resolveWorkspaceSelection, requestedToolFromView, workspaceTabs } from './services/project-workspace-routing.js';
import { TOOL_REGISTRY } from './services/project-workspace.js';
import { readLastProjectTool, resolveProjectStart, writeLastProjectTool } from './services/project-start.js';
import { getProjectProgress } from './services/project-progress.js';
import { updatePortalProject } from './services/portal-history.js';
import { parseApplicationFormUrl } from './services/form-maker-workspace.js';

const legacyToolIds = ['participants', 'car', 'team', 'settlement'];
const optionalTools = TOOL_REGISTRY.filter(tool => !tool.system);
const noticeKind = message => /できません|失敗|エラー/.test(message) ? 'error' : /未割り当て|確認してください|選ぶと/.test(message) ? 'warning' : /ました|コピー/.test(message) ? 'success' : 'info';
export default function App({ runtime }) {
  const room = useSyncExternalStore(runtime.store.subscribe, runtime.store.getSnapshot);
  const syncStatus = useSyncExternalStore(runtime.sync.subscribe, runtime.sync.getSnapshot);
  const workspaceSnapshot = useSyncExternalStore(runtime.workspace.subscribe, runtime.workspace.getSnapshot);
  const projectSetup = useSyncExternalStore(runtime.projectSetup.subscribe, runtime.projectSetup.getSnapshot);
  const theme = useSystemTheme();
  const contentTheme = theme === 'g100' ? 'g90' : 'g10';
  const explicitToolId = runtime.initialToolId ?? null;
  const [activeToolId, setActiveToolId] = useState(() => explicitToolId || 'participants');
  const lastProjectToolId = useRef(explicitToolId && explicitToolId !== 'tools' ? explicitToolId : 'participants');
  const [visitedToolIds, setVisitedToolIds] = useState(() => new Set([explicitToolId || 'participants', 'tools']));
  const [startResolved, setStartResolved] = useState(false);
  const startResolvedRef = useRef(false);
  const legacyEntry = new URL(location.href).searchParams.get('legacy') === '1';
  const standaloneMode = room.settlement?.standalone?.enabled === true;
  const eventType = !legacyEntry && !standaloneMode ? workspaceSnapshot.eventType : null;
  const availableTabs = workspaceTabs(workspaceSnapshot.workspace, eventType);
  const tabs = legacyEntry
    ? [...legacyToolIds, 'tools'].map(id => ({ id, label: ({ participants: '参加者', car: '車割', team: '班割', settlement: '精算', tools: 'タブを編集' })[id], view: id === 'settlement' ? 'seisan' : id }))
    : standaloneMode
      ? [TOOL_REGISTRY.find(tool => tool.id === 'settlement'), TOOL_REGISTRY.find(tool => tool.id === 'tools')].filter(Boolean)
      : availableTabs;
  const selection = standaloneMode
    ? { tabId: activeToolId === 'tools' ? 'tools' : 'settlement', toolId: null, hiddenToolId: null }
    : resolveWorkspaceSelection(workspaceSnapshot.workspace, activeToolId, eventType);
  const selectedIndex = Math.max(0, tabs.findIndex(tool => tool.id === selection.tabId));
  const selectedTabId = tabs[selectedIndex]?.id || 'tools';
  const homeSelected = startResolved && selectedTabId === 'home';
  const activeWorkLabel = selectedTabId === 'tools' ? '作業の表示設定' : tabs[selectedIndex]?.label;
  const additionalTools = eventType && eventType !== 'hike'
    ? tabs.filter(tool => ['team', 'mountain-plan', 'submission-documents'].includes(tool.id))
    : [];
  const focusNextTypedView = useRef(false);
  const [openCollectionRequestId, setOpenCollectionRequestId] = useState(0);
  const announcementLauncher = useRef(null);
  const scrollTabsToBoundary = (event, direction) => {
    // Carbon also scrolls on the button's native click. Handle it once,
    // in capture, so the tab boundary wins consistently in WebKit.
    event.stopPropagation();
    const list = event.currentTarget.parentElement.querySelector('[role="tablist"]');
    if (!list) return;
    const current = list.scrollLeft;
    const maximum = list.scrollWidth - list.clientWidth;
    const boundaries = [...list.querySelectorAll('[role="tab"]')].map(tab => tab.offsetLeft - list.offsetLeft);
    const target = direction === 'right'
      ? boundaries.find(boundary => boundary > current + 1) ?? maximum
      : [...boundaries].reverse().find(boundary => boundary < current - 1) ?? 0;
    list.scrollLeft = Math.min(maximum, Math.max(0, target));
  };
  useEffect(() => {
    const container = document.querySelector('.project-tool-tabs');
    const list = container?.querySelector('[role="tablist"]');
    if (!container || !list) return undefined;
    const revealSelected = () => {
      const tabNodes = [...list.querySelectorAll('[role="tab"]')];
      const selectedIndex = tabNodes.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
      if (selectedIndex < 0) return;

      const activeBounds = tabNodes[selectedIndex].getBoundingClientRect();
      const containerBounds = container.getBoundingClientRect();
      const leftArrow = container.querySelector('button[aria-label="Scroll left"]');
      const rightArrow = container.querySelector('button[aria-label="Scroll right"]');
      const arrowVisible = arrow => arrow && !arrow.classList.contains('cds--tab--overflow-nav-button--hidden');
      const visibleLeft = arrowVisible(leftArrow) ? leftArrow.getBoundingClientRect().right : containerBounds.left;
      const visibleRight = arrowVisible(rightArrow) ? rightArrow.getBoundingClientRect().left : containerBounds.right;
      const maximum = Math.max(0, list.scrollWidth - list.clientWidth);
      if (activeBounds.left < visibleLeft - 1) list.scrollLeft = Math.max(0, list.scrollLeft + activeBounds.left - visibleLeft);
      else if (activeBounds.right > visibleRight + 1) list.scrollLeft = Math.min(maximum, list.scrollLeft + activeBounds.right - visibleRight);
    };
    const frame = requestAnimationFrame(revealSelected);
    window.addEventListener('resize', revealSelected);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(revealSelected) : null;
    observer?.observe(container);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', revealSelected); observer?.disconnect(); };
  }, [selectedTabId, startResolved]);
  useEffect(() => {
    if (startResolvedRef.current || workspaceSnapshot.status !== 'ready' || workspaceSnapshot.eventTypeStatus === 'loading' || syncStatus.hasLoadedRoom === false || projectSetup.status === 'creating') return;
    const legacyRequested = legacyEntry && !explicitToolId ? legacyToolIds[runtime.initialView ?? 3] : null;
    const start = resolveProjectStart({
      requestedToolId: explicitToolId || legacyRequested,
      legacyEntry,
      standalone: standaloneMode,
      workspace: workspaceSnapshot.workspace,
      room,
      lastToolId: readLastProjectTool(runtime.preferenceStorage, runtime.roomId),
      isNewProject: runtime.isNewProject,
      eventType,
    });
    startResolvedRef.current = true;
    setActiveToolId(start.toolId);
    const resolvedSelection = standaloneMode ? { tabId: start.toolId === 'tools' ? 'tools' : 'settlement' } : resolveWorkspaceSelection(workspaceSnapshot.workspace, start.toolId, eventType);
    if (resolvedSelection.tabId !== 'tools') lastProjectToolId.current = resolvedSelection.tabId;
    setVisitedToolIds(current => current.has(resolvedSelection.tabId) ? current : new Set([...current, resolvedSelection.tabId]));
    writeLastProjectTool(runtime.preferenceStorage, runtime.roomId, resolvedSelection.tabId);
    setStartResolved(true);
  }, [explicitToolId, legacyEntry, standaloneMode, workspaceSnapshot, syncStatus.hasLoadedRoom, projectSetup.status, room, runtime, eventType]);
  useEffect(() => {
    if (!eventType || !startResolved || syncStatus.hasLoadedRoom === false || syncStatus.kind === 'error') return;
    const progress = getProjectProgress({ eventType, room, domain: runtime.store.domain, roomStatus: syncStatus });
    updatePortalProject(runtime.preferenceStorage, {
      roomId: runtime.roomId, name: room.roomName, updatedAt: room.lastUpdatedAt, eventType,
      progressSummary: progress?.summary,
    });
  }, [eventType, room, runtime, startResolved, syncStatus]);
  useEffect(() => {
    setVisitedToolIds(current => current.has(selectedTabId) ? current : new Set([...current, selectedTabId]));
  }, [selectedTabId]);
  useEffect(() => {
    if (!eventType || !focusNextTypedView.current) return;
    const sectionId = typeof focusNextTypedView.current === 'string' ? focusNextTypedView.current : null;
    focusNextTypedView.current = false;
    const headingId = homeSelected ? 'project-home-heading' : 'project-work-location';
    const frame = requestAnimationFrame(() => {
      const section = sectionId && document.getElementById(sectionId);
      (section?.getClientRects().length ? section : document.getElementById(headingId))?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [activeToolId, eventType, homeSelected, selectedTabId]);
  const [notice, setNotice] = useState('');
  const [noticeTimeout, setNoticeTimeout] = useState(2600);
  const pendingResetNotice = useRef(null);
  function showNotice(message) {
    if (pendingResetNotice.current) return;
    setNoticeTimeout(2600);
    setNotice(message);
  }
  const initialCountOnlyRequest = runtime.initialAction === 'count-only' ? 1 : null;
  const initialRegistrationRequest = runtime.initialAction === 'register' ? 1 : null;
  const [countOnlySettlementRequest, setCountOnlySettlementRequest] = useState(initialCountOnlyRequest);
  const countOnlySettlementRequestId = useRef(initialCountOnlyRequest || 0);
  const [participantRegistrationRequest, setParticipantRegistrationRequest] = useState(initialRegistrationRequest);
  const [registrationMethod, setRegistrationMethod] = useState('manual');
  const participantRegistrationRequestId = useRef(initialRegistrationRequest || 0);
  const participantRosterFocusPending = useRef(false);
  const [participantNavigationRequestId, setParticipantNavigationRequestId] = useState(0);
  const participantStartRef = useRef(null);
  const [settlementSettingsEdit, setSettlementSettingsEdit] = useState(null);
  const [settlementSettingsLauncher, setSettlementSettingsLauncher] = useState(null);
  const [globalModal, setGlobalModal] = useState('');
  useEffect(() => runtime.store.subscribeIntents(intent => {
    const resets = intent.randomizationResets?.filter(change => change.type === 'car' || change.type === 'team') || [];
    if (!resets.length) return;
    const reasons = new Set(resets.map(change => change.reason));
    const types = new Set(resets.map(change => change.type));
    const reasonLabel = reasons.has('participants') ? '参加者' : reasons.has('fixed') ? '固定設定' : reasons.has('capacity') ? '定員' : '割り当て条件';
    const typesLabel = [...types].map(type => type === 'car' ? '車割' : '班割').join('・');
    const message = `${typesLabel}：${reasonLabel}が変わったため、ランダム割り当ての実行回数を0に戻しました。`;
    pendingResetNotice.current = message;
    setNoticeTimeout(8000);
    setNotice(message);
    queueMicrotask(() => { setNotice(message); pendingResetNotice.current = null; });
  }), [runtime]);
  async function share() {
    try { await navigator.clipboard.writeText(runtime.createShareUrl()); showNotice('企画のリンクをコピーしました。'); }
    catch { showNotice('リンクをコピーできませんでした'); }
  }
  function openGlobalModal(name) { setGlobalModal(name); }
  function changeView(nextToolId, { focus = true, sectionId } = {}) {
    if (typeof nextToolId === 'number') nextToolId = tabs[nextToolId]?.id || 'tools';
    const openCollection = eventType && nextToolId === 'settlement' && sectionId === 'settlement-collection';
    if (openCollection) setOpenCollectionRequestId(value => value + 1);
    if (!openCollection && eventType && focus && nextToolId === activeToolId && sectionId) {
      document.getElementById(sectionId)?.focus();
      return;
    }
    if (eventType && nextToolId !== activeToolId) focusNextTypedView.current = !openCollection && focus && (sectionId || true);
    if (nextToolId === 'tools' && selection.tabId !== 'tools') lastProjectToolId.current = selection.tabId;
    else if (nextToolId !== 'tools') lastProjectToolId.current = nextToolId;
    setActiveToolId(nextToolId);
    writeLastProjectTool(runtime.preferenceStorage, runtime.roomId, nextToolId);
    setVisitedToolIds(current => current.has(nextToolId) ? current : new Set([...current, nextToolId]));
    const url = new URL(location.href);
    url.searchParams.delete('allocation');
    const requested = TOOL_REGISTRY.find(tool => tool.id === nextToolId);
    if (nextToolId === 'home') url.searchParams.delete('view');
    else url.searchParams.set('view', requested?.view || 'seisan');
    const leavesOrEntersSection = ['home', 'tools'].some(id => id === nextToolId || id === activeToolId);
    if (url.href !== location.href) history[eventType || leavesOrEntersSection ? 'pushState' : 'replaceState'](history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }
  function openApplicants() {
    participantRosterFocusPending.current = true;
    setParticipantNavigationRequestId(current => current + 1);
    changeView('participants', { focus: false });
  }
  useEffect(() => {
    if (!participantRosterFocusPending.current || activeToolId !== 'participants') return;
    let frame = 0;
    let attempts = 0;
    const focusVisibleHeading = () => {
      const heading = ['participants-heading', 'participants-initial-heading']
        .map(id => document.getElementById(id))
        .find(node => node && node.getClientRects().length);
      if (heading) {
        participantRosterFocusPending.current = false;
        heading.focus();
        return;
      }
      if (++attempts < 12) frame = window.requestAnimationFrame(focusVisibleHeading);
    };
    frame = window.requestAnimationFrame(focusVisibleHeading);
    return () => window.cancelAnimationFrame(frame);
  }, [activeToolId, selection.tabId, selection.hiddenToolId, participantNavigationRequestId]);
  function openSettlementSettings({ standalone = false, launcherButtonRef = null } = {}) {
    setSettlementSettingsLauncher(launcherButtonRef);
    setSettlementSettingsEdit(beginSettlementEdit(runtime.store, { standalone }));
  }
  function closeSettlementSettings(saved) {
    const launcher = settlementSettingsLauncher?.current;
    if (!saved && settlementSettingsEdit && !settlementSettingsEdit.session.closed) runtime.store.cancelEdit(settlementSettingsEdit.session);
    setSettlementSettingsEdit(null);
    setSettlementSettingsLauncher(null);
    window.requestAnimationFrame(() => {
      const visible = element => element?.isConnected && element.getClientRects().length > 0;
      const fallback = [...document.querySelectorAll('button')].find(button => visible(button) && /精算設定を編集|人数だけで精算/.test(button.textContent || ''));
      (visible(launcher) ? launcher : fallback)?.focus();
    });
  }
  useEffect(() => {
    const onPopState = () => {
      const url = new URL(location.href);
      const requested = url.searchParams.get('view') === 'tools' ? 'tools' : requestedToolFromView(url.searchParams.get('view'));
      const resolved = resolveProjectStart({
        requestedToolId: requested, legacyEntry, standalone: standaloneMode, workspace: workspaceSnapshot.workspace,
        room, eventType, lastToolId: readLastProjectTool(runtime.preferenceStorage, runtime.roomId),
      });
      const next = standaloneMode
        ? { tabId: resolved.toolId === 'tools' ? 'tools' : 'settlement', toolId: null }
        : resolveWorkspaceSelection(workspaceSnapshot.workspace, resolved.toolId, eventType);
      const destination = resolved.toolId || next.tabId;
      if (eventType && destination !== activeToolId) focusNextTypedView.current = true;
      setActiveToolId(destination);
      writeLastProjectTool(runtime.preferenceStorage, runtime.roomId, next.tabId);
      const selected = next.tabId;
      if (selected !== 'tools') lastProjectToolId.current = selected;
      setVisitedToolIds(current => current.has(selected) ? current : new Set([...current, selected]));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [workspaceSnapshot.workspace, standaloneMode, room, runtime.roomId, eventType, legacyEntry, activeToolId]);
  function openCountOnlySettlement() {
    changeView('settlement', { focus: false });
    const requestId = ++countOnlySettlementRequestId.current;
    setCountOnlySettlementRequest(requestId);
  }
  function openParticipantRegistration(method = 'manual') {
    setRegistrationMethod(method === 'spreadsheet' ? 'spreadsheet' : 'manual');
    const currentRoom = runtime.store.getSnapshot();
    const hasApplication = runtime.store.domain.applicants.validApplicationSync(currentRoom.meta?.applicationSync);
    changeView('participants', { focus: hasApplication });
    if (hasApplication) return;
    const requestId = ++participantRegistrationRequestId.current;
    setParticipantRegistrationRequest(requestId);
  }
  async function copyApplicationLink() {
    const application = runtime.store.domain.applicants.validApplicationSync(room.meta?.applicationSync) ? room.meta.applicationSync : null;
    const formUrl = parseApplicationFormUrl(application?.formUrl);
    if (!formUrl) { showNotice('この企画の応募リンクを確認できません。'); return; }
    try {
      await navigator.clipboard.writeText(formUrl);
      showNotice('応募リンクをコピーしました。');
    } catch { showNotice('コピーできませんでした。応募フォームを開いてURLをコピーしてください。'); }
  }
  function consumeParticipantRegistrationRequest(requestId) {
    setParticipantRegistrationRequest(current => current === requestId ? null : current);
  }
  function consumeCountOnlySettlementRequest(requestId) {
    setCountOnlySettlementRequest(current => current === requestId ? null : current);
  }
  function returnFromTabEditor() {
    const preferred = lastProjectToolId.current;
    const latestTabs = workspaceTabs(runtime.workspace.getSnapshot().workspace, eventType);
    const target = latestTabs.some(tool => tool.id === preferred) ? preferred : latestTabs[0]?.id;
    if (!target) return;
    changeView(target);
  }
  function renderParticipants() {
    return <Participants runtime={runtime} room={room} eventType={eventType} onNotice={showNotice} onOpenCountOnlySettlement={openCountOnlySettlement} onOpenApplicationForm={() => changeView('application-form')} onCopyApplicationLink={copyApplicationLink} formToolEnabled={workspaceSnapshot.workspace.tools['application-form']?.enabled === true} openRegistrationRequestId={participantRegistrationRequest} registrationMethod={registrationMethod} onRegistrationRequestHandled={consumeParticipantRegistrationRequest} participantNavigationRequestId={participantNavigationRequestId} participantStartRef={participantStartRef} roomStatus={syncStatus} />;
  }
  function renderWork(toolId, active) {
    if (toolId === 'participants') return renderParticipants();
    if (toolId === 'car' || toolId === 'team') {
      return <Allocation runtime={runtime} room={room} type={toolId} eventType={eventType} onNotice={showNotice} onParticipants={openParticipantRegistration} onChooseParticipants={() => changeView('participants')} roomStatus={syncStatus} />;
    }
    if (toolId === 'settlement') {
      return <Settlement openCollectionRequestId={openCollectionRequestId} onCollectionRequestHandled={id => setOpenCollectionRequestId(current => current === id ? 0 : current)} runtime={runtime} room={room} eventType={eventType} onNotice={showNotice} onOpenParticipantRegistration={openParticipantRegistration} onChooseParticipants={() => changeView('participants')} onOpenSettings={openSettlementSettings} onOpenCarSetup={() => changeView('car')} carTabEnabled={tabs.some(item => item.id === 'car')} participantStartRef={participantStartRef} openSettingsRequestId={countOnlySettlementRequest} onSettingsRequestHandled={consumeCountOnlySettlementRequest} roomStatus={syncStatus} />;
    }
    return <ExternalToolWorkspace toolId={toolId} runtime={runtime} room={room} eventType={eventType} onNotice={showNotice} onViewApplicants={openApplicants} onRegisterParticipants={openParticipantRegistration} onImportParticipants={() => openParticipantRegistration('spreadsheet')} active={active} />;
  }
  function renderToolManager() {
    return <ToolManager workspaceSnapshot={workspaceSnapshot} workspaceSync={runtime.workspace} hasProjectHome={Boolean(eventType)} highlightedToolId={selection.hiddenToolId} onReturnToProject={returnFromTabEditor} />;
  }
  function renderTypedProject() {
    return <div className="project-workflow">
      <ProjectWorkflowNav eventType={eventType} activeTool={selectedTabId} additionalTools={additionalTools}
        currentUrl={location.href} onNavigate={changeView}
        onOpenAnnouncement={!syncStatus.pendingParticipantConfirmation && room.meta?.participantSelectionConfirmed === true
          && Object.keys(room.participants || {}).length > 0
          && runtime.store.domain.applicants.validApplicationSync(room.meta?.applicationSync)
          ? event => {
            announcementLauncher.current = event.currentTarget;
            setGlobalModal('guidance');
          } : null} />
      {!homeSelected && <p id="project-work-location" className="cds--visually-hidden" tabIndex={-1}>{activeWorkLabel}</p>}
      {visitedToolIds.has('home') && <div hidden={!homeSelected}>
        <ProjectHome runtime={runtime} room={room} roomStatus={syncStatus} eventType={eventType} onOpenTool={(tool, options) => options.target === 'applicants' ? openApplicants() : changeView(tool, options)} onImportParticipants={() => openParticipantRegistration('spreadsheet')} onCopyApplicationLink={copyApplicationLink} />
      </div>}
      {visitedToolIds.has('tools') && <div className="project-work-panel" hidden={selectedTabId !== 'tools'}>{renderToolManager()}</div>}
      {optionalTools.filter(tool => visitedToolIds.has(tool.id)).map(tool => {
        const isSelected = selectedTabId === tool.id;
        const showHiddenWork = selection.hiddenToolId === tool.id && !['car', 'team', 'settlement'].includes(tool.id);
        return <div className="project-work-panel" key={tool.id} hidden={!isSelected && !showHiddenWork}>{renderWork(tool.id, isSelected)}</div>;
      })}
    </div>;
  }
  return <Theme theme={theme} className="application">
    <Theme theme={theme} className="app-header-theme">
      <AppHeader projectName={room.roomName} theme={theme} homeActive={homeSelected} onShare={share} onRename={name => runtime.store.command('rename', { name })} onOpenUtility={openGlobalModal} onNavigateToProjects={() => window.location.assign(new URL(import.meta.env.BASE_URL, window.location.href))} onOpenProjectSettings={eventType ? () => changeView('tools') : undefined} debugSample={runtime.debugSample} />
    </Theme>
    <Theme theme={contentTheme} className="main-surface" data-floating-menu-container>
    <main id="main-content" tabIndex={-1} aria-labelledby={homeSelected ? 'project-home-heading' : eventType && startResolved ? 'project-work-location' : 'project-heading'}>
      {runtime.debugScenario && <ProjectDebugControls scenario={runtime.debugScenario} />}
    {!homeSelected && (!eventType || !startResolved) && <h1 id="project-heading" className="cds--visually-hidden">{room.roomName || '企画名未設定'}</h1>}
    {syncStatus.rejectedUpdate && <div className="project-sync-status" role="alert"><span>{syncStatus.rejectedUpdate}</span><Button kind="ghost" size="sm" onClick={() => runtime.sync.clearRejection?.()}>確認しました</Button></div>}
    {syncStatus.kind === 'error' && !syncStatus.rejectedUpdate && <div className="project-sync-status"><span className="sync-status sync-status--prominent" role="status">{syncStatus.message}</span></div>}
    <Grid fullWidth className="content-grid"><Column sm={4} md={8} lg={{ span: 12, start: 3 }} xlg={{ span: 12, start: 3 }} max={{ span: 12, start: 3 }}><div className="main-content">
      {projectSetup.status === 'creating' && <ToastNotification kind="info" title="企画を作成しています" timeout={0} lowContrast />}
      {projectSetup.status === 'error' && <ToastNotification kind="error" title="企画を作成できませんでした" subtitle={projectSetup.error?.includes('企画IDが既に使われています') ? '企画一覧に戻り、新しい企画を作成してください。' : '通信状態を確認して、再読み込みしてください。'} timeout={0} lowContrast />}
      {workspaceSnapshot.eventTypeStatus === 'error' && <div className="project-sync-status" role="status">企画の種類を読み込めません。通信状態を確認してください。</div>}
      {projectSetup.status !== 'error' && (workspaceSnapshot.status !== 'ready' || !startResolved ? <div className="workspace-loading" role="status"><InlineLoading description="企画を読み込んでいます" /></div> : eventType ? renderTypedProject() : <>
        <div className="project-tools-tabs-surface">
          <Tabs selectedIndex={selectedIndex} onChange={({ selectedIndex: index }) => changeView(tabs[index]?.id || 'tools')}>
            <TabList aria-label="企画のタブ" contained className="project-tool-tabs"
              leftOverflowButtonProps={{ onClickCapture: event => scrollTabsToBoundary(event, 'left') }}
              rightOverflowButtonProps={{ onClickCapture: event => scrollTabsToBoundary(event, 'right') }}>
              {tabs.map(tool => <Tab key={tool.id}>{tool.label}</Tab>)}
            </TabList>
            <TabPanels>
              {tabs.map(tool => <TabPanel className="app-tab-panel" key={tool.id}>
                {!visitedToolIds.has(tool.id) ? null : <>
                {tool.id === 'tools' ? (<div className="project-tools-panel">
          {renderToolManager()}
          {selection.hiddenToolId === 'participants' && <div className="project-tool-panel">{renderParticipants()}</div>}
          {optionalTools.filter(item => visitedToolIds.has(item.id) && workspaceSnapshot.workspace.tools[item.id]?.pinned !== true).map(item => <div className="project-tool-panel" key={item.id} hidden={selection.hiddenToolId !== item.id}>
            <ExternalToolWorkspace toolId={item.id} runtime={runtime} room={room} onNotice={showNotice} onViewApplicants={openApplicants} onRegisterParticipants={openParticipantRegistration} active={false} />
          </div>)}
        </div>) : renderWork(tool.id, tool.id === activeToolId)}
                </>}
              </TabPanel>)}
            </TabPanels>
          </Tabs>
        </div>

      </>)}
    </div></Column></Grid>
    </main>
    </Theme>
    {settlementSettingsEdit && <SettlementSettingsModal runtime={runtime} edit={settlementSettingsEdit} launcherButtonRef={settlementSettingsLauncher} onNotice={showNotice} onClose={closeSettlementSettings} />}
    {globalModal === 'guide' && <Modal className="app-modal" open passiveModal size="md" closeButtonLabel="閉じる" modalHeading="使い方" onRequestClose={() => setGlobalModal('')}>
      <div className="user-guide"><p>{eventType ? '企画ホームから今の作業を開けます。' : '表示するタブは企画ごとに変更できます。'}</p><ul><li><strong>応募フォーム</strong><span>企画名と実施日を引き継いでフォームを作成します。回答から参加者を選べます。</span></li><li><strong>参加者</strong><span>参加者を登録し、応募者を参加者に確定します。</span></li><li><strong>車割・班割</strong><span>参加者を車や班に割り当てます。</span></li><li><strong>精算</strong><span>集金額と車ごとの支払額を計算します。人数だけでも精算できます。</span></li><li><strong>共有</strong><span>リンクから同じ企画を開けます。</span></li></ul></div>
    </Modal>}
    {globalModal === 'overview' && <OverviewModal runtime={runtime} room={room} onNotice={showNotice} onClose={() => setGlobalModal('')} />}
    {globalModal === 'guidance' && <GuidanceModal eventType={eventType} runtime={runtime} room={room} onNotice={showNotice} onClose={() => {
      setGlobalModal('');
      requestAnimationFrame(() => {
        const launcher = announcementLauncher.current;
        (launcher?.isConnected ? launcher : document.getElementById('project-home-heading'))?.focus();
      });
    }} />}
    {globalModal === 'history' && <HistoryModal runtime={runtime} onNotice={showNotice} onClose={() => setGlobalModal('')} />}
    {globalModal === 'bug' && <BugModal runtime={runtime} room={room} onNotice={showNotice} onClose={() => setGlobalModal('')} />}
    {notice && <div className="notification-region"><ToastNotification key={notice} kind={noticeKind(notice)} title={notice} subtitle="" caption="" timeout={noticeTimeout} onClose={() => { setNotice(current => current === notice ? '' : current); return true; }} lowContrast /></div>}
  </Theme>;
}

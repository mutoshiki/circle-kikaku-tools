import { normalizeWorkspace, TOOL_REGISTRY } from './project-workspace.js';

export const PROJECT_HOME_TAB = Object.freeze({ id: 'home', label: '企画ホーム', view: 'home' });

const byView = new Map(TOOL_REGISTRY.filter(tool => !tool.system).flatMap(tool => [[tool.view, tool.id], [tool.id, tool.id]]));
byView.set('sheet', 'car');

export function requestedToolFromView(view) { return byView.get(String(view || '')) || null; }

export function workspaceTabs(value, eventType = null) {
  const workspace = normalizeWorkspace(value);
  const byId = new Map(TOOL_REGISTRY.map(tool => [tool.id, tool]));
  const tabs = workspace.tabOrder.filter(id => workspace.tools[id]?.enabled && workspace.tools[id]?.pinned).map(id => byId.get(id)).filter(Boolean);
  return [...(eventType ? [PROJECT_HOME_TAB] : []), ...tabs, byId.get('tools')];
}

export function resolveWorkspaceSelection(value, requestedTool = null, eventType = null) {
  if (eventType && requestedTool === 'home') return { tabId: 'home', toolId: null, hiddenToolId: null };
  const workspace = normalizeWorkspace(value);
  const knownTool = TOOL_REGISTRY.some(tool => !tool.system && tool.id === requestedTool);
  const enabled = id => Boolean(workspace.tools[id]?.enabled);
  const pinned = id => enabled(id) && Boolean(workspace.tools[id]?.pinned);
  const fallback = pinned('settlement') ? 'settlement' : workspace.tabOrder.find(pinned) || 'tools';
  if (knownTool && !pinned(requestedTool)) return { tabId: 'tools', toolId: null, hiddenToolId: requestedTool };
  const target = requestedTool && (enabled(requestedTool) || requestedTool === 'tools') ? requestedTool : fallback;
  return {
    tabId: pinned(target) ? target : 'tools',
    toolId: target !== 'tools' && !pinned(target) ? target : null,
  };
}

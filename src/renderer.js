const api = window.workspace;
const byId = id => document.getElementById(id);
const appTitle = byId('app-title');
const appName = appTitle.textContent;
const list = byId('project-list');
const addButton = byId('add-project');
const projectSearch = byId('project-search');
const projectSort = byId('project-sort');
const placeholder = byId('terminal-placeholder');
const placeholderAction = byId('placeholder-action');
const terminalBody = byId('terminal-body');
const tabList = byId('terminal-tabs');
const newTabButton = byId('new-terminal');
const reopenButton = byId('reopen-terminal');
const ideControls = byId('ide-controls');
const projectIde = byId('project-ide');
const openFolder = byId('open-project-folder');
const openInfo = byId('open-project-info');
const infoTool = byId('project-info-tool');
const projectInfo = byId('project-info');
const projectOrigin = byId('project-origin');
const copyOrigin = byId('copy-origin');
const projectBranch = byId('project-branch');
const copyBranch = byId('copy-branch');
const changeCount = byId('project-change-count');
const copyStatus = byId('project-copy-status');
const toast = byId('toast');
const tabGroups = new Map();
const terminals = new Map();
const projectCollator = new Intl.Collator('zh-CN', { sensitivity: 'base', numeric: true });
const terminalSearch = setupTerminalSearch(byId);

let versionedTitle = appName;
let activeId = null;
let infoRequest = 0;
let hideInfoTimeout;
let copyStatusTimeout;
let projectItems = [];
let visibleSession;
let nextToken = 0;
let busy = false;
let openingIde = false;
let toastTimeout;

function report(message) {
  clearTimeout(toastTimeout);
  toast.textContent = message;
  toast.hidden = false;
  toastTimeout = setTimeout(() => { toast.hidden = true; }, 6000);
}

function setupSidebarResize() {
  const sidebar = byId('sidebar');
  const handle = byId('sidebar-resizer');
  const minWidth = 180;
  const maxWidth = () => Math.max(minWidth, window.innerWidth - 480);
  let preferredWidth;
  let dragOffset;

  function applyWidth() {
    if (preferredWidth !== undefined) {
      const width = Math.min(preferredWidth, maxWidth());
      document.documentElement.style.setProperty('--sidebar-width', `${width}px`);
    }
    handle.setAttribute('aria-valuemax', maxWidth());
    handle.setAttribute('aria-valuenow', sidebar.offsetWidth);
  }

  function resize(width) {
    preferredWidth = Math.max(minWidth, Math.min(Math.round(width), maxWidth()));
    applyWidth();
  }

  function saveWidth() {
    try {
      localStorage.setItem('sidebarWidth', String(preferredWidth));
    } catch {
      report('无法保存项目列表宽度。');
    }
  }

  try {
    const saved = Number(localStorage.getItem('sidebarWidth'));
    if (Number.isSafeInteger(saved) && saved >= minWidth) preferredWidth = saved;
  } catch (error) {
    console.error('Could not read sidebar width', error);
  }
  handle.setAttribute('aria-valuemin', minWidth);
  applyWidth();
  window.addEventListener('resize', applyWidth);

  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    dragOffset = event.clientX - sidebar.offsetWidth;
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (handle.hasPointerCapture(event.pointerId)) resize(event.clientX - dragOffset);
  });
  handle.addEventListener('lostpointercapture', () => {
    if (preferredWidth !== undefined) saveWidth();
  });
  handle.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    resize(sidebar.offsetWidth + (event.key === 'ArrowLeft' ? -10 : 10));
    saveWidth();
  });
}

function updateTitle(project) {
  const title = project ? `${versionedTitle} — ${project.name}` : versionedTitle;
  appTitle.textContent = title;
  document.title = title;
}

function updateProjectTerminalIndicator(projectId, row = list.querySelector(`[data-project-id="${CSS.escape(projectId)}"]`)) {
  if (!row) return;
  const running = tabGroups.get(projectId)?.tabs.some(session => session.phase === 'running');
  row.classList.toggle('has-running-terminal', Boolean(running));
  const select = row.querySelector('.project-select');
  if (running) select.setAttribute('aria-description', '有 Git Bash 终端在运行');
  else select.removeAttribute('aria-description');
}

function createProjectRow(project, selected) {
  const row = document.createElement('li');
  row.className = selected ? 'project-row active' : 'project-row';
  row.dataset.projectId = project.id;
  row.addEventListener('contextmenu', event => {
    event.preventDefault();
    navigator.clipboard.writeText(project.name).catch(() => report('无法复制项目名称，请检查剪贴板权限。'));
  });

  const select = document.createElement('button');
  select.className = 'project-select';
  select.type = 'button';
  select.title = project.name;
  if (selected) select.setAttribute('aria-current', 'true');
  select.addEventListener('click', () => updateProjects(() => api.selectProject(project.id)));

  select.textContent = project.name;

  const remove = document.createElement('button');
  remove.className = 'remove-button';
  remove.type = 'button';
  remove.title = '移除项目';
  remove.setAttribute('aria-label', `移除 ${project.name}`);
  const trash = document.createElement('i');
  trash.className = 'trash-icon';
  trash.setAttribute('aria-hidden', 'true');
  remove.append(trash);
  remove.addEventListener('click', () => updateProjects(() => api.removeProject(project.id)));
  row.append(select, remove);
  updateProjectTerminalIndicator(project.id, row);
  return row;
}

function activeGroup() {
  return tabGroups.get(activeId);
}

function renderTabs(group) {
  tabList.hidden = !group?.tabs.length;
  byId('terminal-title').hidden = !tabList.hidden;
  newTabButton.disabled = !group;
  newTabButton.title = group ? '新建 Git Bash 标签' : '请先选择项目';
  tabList.replaceChildren(...(group?.tabs.map(session => createTab(group, session)) ?? []));
  tabList.querySelector('[aria-selected="true"]')?.parentElement.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function createTab(group, session) {
  const selected = group.active === session;
  const title = `Git Bash ${session.number}`;
  const wrapper = document.createElement('div');
  wrapper.className = selected ? 'terminal-tab active' : 'terminal-tab';
  wrapper.setAttribute('role', 'presentation');

  const select = document.createElement('button');
  select.className = 'tab-select';
  select.id = `terminal-tab-${session.token}`;
  select.type = 'button';
  select.setAttribute('role', 'tab');
  select.setAttribute('aria-selected', String(selected));
  select.setAttribute('aria-controls', session.pane.id);
  select.tabIndex = selected ? 0 : -1;
  const icon = document.createElement('i');
  icon.className = 'terminal-icon';
  icon.setAttribute('aria-hidden', 'true');
  select.append(icon, title);
  select.addEventListener('click', () => selectTab(group, session));
  select.addEventListener('keydown', event => {
    const index = group.tabs.indexOf(session);
    const length = group.tabs.length;
    const targets = { ArrowLeft: (index + length - 1) % length, ArrowRight: (index + 1) % length, Home: 0, End: length - 1 };
    if (Object.hasOwn(targets, event.key)) {
      event.preventDefault();
      const target = group.tabs[targets[event.key]];
      selectTab(group, target, false);
      byId(`terminal-tab-${target.token}`).focus({ preventScroll: true });
    } else if (event.key === 'Delete') {
      event.preventDefault();
      closeTab(group, session);
    }
  });

  const close = document.createElement('button');
  close.className = 'tab-close';
  close.type = 'button';
  close.title = `关闭 ${title}`;
  close.setAttribute('aria-label', close.title);
  close.textContent = '×';
  close.addEventListener('click', () => closeTab(group, session));
  wrapper.append(select, close);
  return wrapper;
}

function selectTab(group, session, focus = true) {
  group.active = session;
  renderTabs(group);
  showTerminal(session, focus);
}

function showTerminal(session, focus = false) {
  if (visibleSession && visibleSession !== session) visibleSession.pane.hidden = true;
  visibleSession = session;
  const phase = session?.phase ?? 'idle';
  shortcutControls.setTerminalAvailable(phase === 'running');
  reopenButton.hidden = phase !== 'exited';
  reopenButton.title = phase === 'exited' ? `退出代码 ${session.exitCode}` : '';
  placeholder.hidden = phase !== 'idle' && phase !== 'error';

  if (phase === 'error') {
    byId('placeholder-title').textContent = '无法打开 Git Bash';
    byId('placeholder-text').textContent = session.message;
    placeholderAction.textContent = '重试';
  } else if (phase === 'idle') {
    byId('placeholder-title').textContent = activeId ? '没有打开的终端' : '打开项目终端';
    byId('placeholder-text').textContent = activeId ? '' : '点击项目列表旁的「+」选择文件夹。';
    placeholderAction.textContent = '打开 Git Bash';
  }
  placeholderAction.hidden = !activeId;
  if (session) {
    session.pane.hidden = phase === 'error';
    if (!session.pane.hidden) session.fit.fit();
    if (focus && !session.pane.hidden) session.terminal.focus();
  }
  terminalSearch.setTerminal(session && !session.pane.hidden ? session.terminal : undefined);
  if (focus && (phase === 'error' || (phase === 'idle' && activeId))) placeholderAction.focus();
}

function createTerminal(projectId, number) {
  const token = ++nextToken;
  const pane = document.createElement('div');
  pane.className = 'terminal-pane';
  pane.id = `terminal-panel-${token}`;
  pane.setAttribute('role', 'tabpanel');
  pane.setAttribute('aria-labelledby', `terminal-tab-${token}`);
  terminalBody.append(pane);

  const openLink = (event, url) => {
    if (event.button !== 0 || !event.ctrlKey) return;
    api.openTerminalLink(url).catch(() => report('无法在浏览器中打开链接。'));
  };
  const linkHover = {
    hover: (_event, url) => { pane.title = `Ctrl + 单击打开\n${url}`; },
    leave: () => { pane.removeAttribute('title'); },
  };
  const terminal = new Terminal({
    fontFamily: 'Cascadia Mono, Consolas, Microsoft YaHei UI, monospace',
    fontSize: 14,
    lineHeight: 1.16,
    cursorStyle: 'bar',
    cursorBlink: true,
    scrollback: 5000,
    // xterm uses the overview ruler width for the vertical scrollbar and terminal fit.
    overviewRuler: { width: 6 },
    linkHandler: { activate: openLink, ...linkHover },
    theme: {
      background: '#151725',
      foreground: '#e7e8f4',
      cursor: '#c5b1ff',
      selectionBackground: '#564775',
      overviewRulerBorder: '#00000000',
      black: '#23263a',
      red: '#f28ba8',
      green: '#8bdba5',
      yellow: '#f3cf86',
      blue: '#a0b6ff',
      magenta: '#c6a3ff',
      cyan: '#86d9e4',
      white: '#e7e8f4',
      brightBlack: '#898ca8',
      brightRed: '#ffadbf',
      brightGreen: '#a5e8b6',
      brightYellow: '#ffe4a6',
      brightBlue: '#b8c7ff',
      brightMagenta: '#d9b7ff',
      brightCyan: '#a0e7ee',
      brightWhite: '#ffffff',
    },
  });
  const fit = new FitAddon.FitAddon();
  terminal.loadAddon(fit);
  terminal.loadAddon(new WebLinksAddon.WebLinksAddon(openLink, linkHover));
  terminal.open(pane);

  function copySelection(clearAfterCopy = false) {
    const text = terminal.getSelection();
    if (!text) return false;
    navigator.clipboard.writeText(text).then(() => {
      if (clearAfterCopy && pane.isConnected && terminal.getSelection() === text) terminal.clearSelection();
    }).catch(() => report('无法访问剪贴板。'));
    return true;
  }

  function pasteClipboard() {
    navigator.clipboard.readText().then(text => {
      if (!text || !pane.isConnected) return;
      terminal.clearSelection();
      terminal.paste(text);
    }).catch(() => report('无法读取剪贴板。'));
  }

  pane.addEventListener('contextmenu', event => {
    if (event.button !== 2) return;
    event.preventDefault();
    event.stopPropagation();
    if (!copySelection(true)) {
      terminal.focus();
      pasteClipboard();
    }
  }, { capture: true });

  const session = { projectId, number, pane, terminal, fit, phase: 'starting', token };
  terminals.set(token, session);
  terminal.onData(value => api.sendInput(token, value));
  terminal.onResize(({ cols, rows }) => api.resizeTerminal(token, cols, rows));
  terminal.attachCustomKeyEventHandler(event => {
    if (!event.ctrlKey || !event.shiftKey || event.altKey) return true;
    const key = event.key.toLowerCase();
    if (key !== 'c' && key !== 'v') return true;
    if (event.type === 'keydown') {
      event.preventDefault();
      if (key === 'c') {
        copySelection();
      } else {
        pasteClipboard();
      }
    }
    return false;
  });
  return session;
}

function disposeTerminal(session) {
  terminals.delete(session.token);
  session.terminal.dispose();
  session.pane.remove();
}

function closeTab(group, session) {
  const index = group.tabs.indexOf(session);
  group.tabs.splice(index, 1);
  api.closeTerminal(session.token);
  disposeTerminal(session);
  updateProjectTerminalIndicator(group.projectId);
  const next = group.active === session ? group.tabs[Math.min(index, group.tabs.length - 1)] : group.active;
  selectTab(group, next);
}

async function openTerminal(group, replace) {
  const session = createTerminal(group.projectId, replace?.number ?? group.nextNumber++);
  if (replace) {
    api.closeTerminal(replace.token);
    disposeTerminal(replace);
    group.tabs[group.tabs.indexOf(replace)] = session;
  } else {
    group.tabs.push(session);
  }
  selectTab(group, session);

  let result;
  try {
    const { cols, rows } = session.terminal;
    result = await api.startTerminal(group.projectId, session.token, cols, rows);
  } catch (error) {
    console.error(error);
    result = { message: '无法连接到 Git Bash。请重试。' };
  }
  if (!terminals.has(session.token) || session.phase !== 'starting') return;
  session.phase = result.ok ? 'running' : 'error';
  session.message = result.message;
  updateProjectTerminalIndicator(group.projectId);
  if (activeGroup()?.active === session) showTerminal(session);
}

function matchesProjectQuery(text, query) {
  const candidate = text.toLowerCase();
  let offset = 0;
  for (const character of query) {
    const index = candidate.indexOf(character, offset);
    if (index === -1) return false;
    offset = index + character.length;
  }
  return true;
}

function renderProjectList() {
  const query = projectSearch.value.trim().replaceAll('/', '\\').toLowerCase();
  list.classList.toggle('is-searching', Boolean(query));
  const matches = projectItems.filter(item =>
    matchesProjectQuery(item.name, query) || matchesProjectQuery(item.directory, query));
  if (projectSort.value === 'name') {
    matches.sort((a, b) => projectCollator.compare(a.name, b.name) || projectCollator.compare(a.directory, b.directory));
  } else {
    matches.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  }
  list.replaceChildren(...matches.map(item => createProjectRow(item, item.id === activeId)));
  const empty = byId('sidebar-empty');
  empty.hidden = matches.length > 0;
  empty.textContent = projectItems.length ? '没有匹配的项目' : '暂无项目';
}

function renderProjects(snapshot) {
  activeId = snapshot.activeId;
  projectItems = snapshot.items;
  const project = snapshot.items.find(item => item.id === activeId);
  updateTitle(project);
  ideControls.hidden = !project;
  openFolder.hidden = !project;
  infoTool.hidden = !project;
  openFolder.title = project ? `在文件资源管理器中打开 ${project.directory}` : '';
  const ids = new Set(snapshot.items.map(item => item.id));
  for (const [id, group] of tabGroups) {
    if (ids.has(id)) continue;
    for (const session of group.tabs) disposeTerminal(session);
    tabGroups.delete(id);
  }

  renderProjectList();

  let group = activeGroup();
  if (project && !group) {
    group = { projectId: activeId, tabs: [], nextNumber: 1, active: undefined };
    tabGroups.set(activeId, group);
    void openTerminal(group);
  } else {
    renderTabs(group);
    showTerminal(group?.active, true);
  }
}

async function updateProjects(action) {
  if (busy) return;
  busy = true;
  addButton.disabled = true;
  placeholderAction.disabled = true;
  ideControls.disabled = true;
  openFolder.disabled = true;
  hideProjectInfo();
  openInfo.disabled = true;
  try {
    renderProjects(await action());
  } catch (error) {
    console.error(error);
    report('无法更新项目列表。请检查文件夹和用户数据目录是否可访问。');
  } finally {
    addButton.disabled = false;
    placeholderAction.disabled = false;
    ideControls.disabled = openingIde;
    openFolder.disabled = false;
    openInfo.disabled = false;
    busy = false;
  }
}

addButton.addEventListener('click', () => updateProjects(async () => {
  const snapshot = await api.addProject();
  if (snapshot.items.length > projectItems.length) projectSearch.value = '';
  return snapshot;
}));
projectSearch.addEventListener('input', renderProjectList);
projectSort.addEventListener('change', renderProjectList);
async function openProjectInIde(ide) {
  if (!ide || !activeId || busy || openingIde) return;
  openingIde = true;
  ideControls.disabled = true;
  try {
    const result = await api.openProjectInIde(activeId, ide);
    if (!result.ok) report(result.message);
  } catch (error) {
    console.error(error);
    report('无法在 IDE 中打开项目。');
  } finally {
    openingIde = false;
    ideControls.disabled = busy;
  }
}
byId('open-project-ide').addEventListener('click', () => openProjectInIde('auto'));
projectIde.addEventListener('change', () => {
  const ide = projectIde.value;
  projectIde.value = '';
  void openProjectInIde(ide);
});
openFolder.addEventListener('click', async () => {
  if (!activeId || busy) return;
  try {
    if (await api.openProjectFolder(activeId)) return;
  } catch (error) {
    console.error('Could not open project folder', error);
  }
  report('无法打开项目文件夹，请检查路径是否存在或可访问。');
});
function showProjectInfo() {
  clearTimeout(hideInfoTimeout);
  if (busy || !projectInfo.hidden) return;
  const project = projectItems.find(item => item.id === activeId);
  if (!project) return;
  const request = ++infoRequest;
  byId('project-info-name').textContent = project.name;
  byId('project-info-directory').textContent = project.directory;
  projectOrigin.textContent = '读取中…';
  projectBranch.textContent = '读取中…';
  changeCount.textContent = '统计中…';
  copyOrigin.disabled = true;
  copyBranch.disabled = true;
  copyStatus.textContent = '';
  projectInfo.hidden = false;
  openInfo.setAttribute('aria-expanded', 'true');
  api.getProjectOrigin(project.id).catch(() => null).then(origin => {
    if (request !== infoRequest) return;
    projectOrigin.textContent = origin === null ? '无法读取仓库信息' : origin || '未配置 origin';
    copyOrigin.disabled = !origin;
  });
  api.getCurrentBranch(project.id).catch(() => null).then(branch => {
    if (request !== infoRequest) return;
    projectBranch.textContent = branch === null ? '无法读取分支' : branch || 'HEAD 已分离';
    copyBranch.disabled = !branch;
  });
  api.getChangedFileCount(project.id).catch(() => null).then(count => {
    if (request !== infoRequest) return;
    changeCount.textContent = count === null ? '无法读取 Git 状态' : `${count} 个`;
  });
}

function hideProjectInfo() {
  clearTimeout(hideInfoTimeout);
  infoRequest++;
  projectInfo.hidden = true;
  openInfo.setAttribute('aria-expanded', 'false');
}

infoTool.addEventListener('mouseenter', showProjectInfo);
infoTool.addEventListener('mouseleave', () => {
  hideInfoTimeout = setTimeout(hideProjectInfo, 180);
});
openInfo.addEventListener('focus', showProjectInfo);
infoTool.addEventListener('focusout', event => {
  if (!infoTool.contains(event.relatedTarget) && !infoTool.matches(':hover')) hideProjectInfo();
});
infoTool.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    openInfo.focus();
    hideProjectInfo();
  }
});
for (const button of projectInfo.querySelectorAll('.copy-info')) {
  button.addEventListener('click', async () => {
    const request = infoRequest;
    let message;
    try {
      await navigator.clipboard.writeText(byId(button.dataset.copy).textContent);
      message = '已复制';
    } catch {
      message = '复制失败，请检查剪贴板权限';
    }
    if (request !== infoRequest) return;
    clearTimeout(copyStatusTimeout);
    copyStatus.textContent = message;
    copyStatusTimeout = setTimeout(() => { copyStatus.textContent = ''; }, 1800);
  });
}
newTabButton.addEventListener('click', () => { void openTerminal(activeGroup()); });
placeholderAction.addEventListener('click', () => {
  const group = activeGroup();
  if (group) void openTerminal(group, group.active);
});
reopenButton.addEventListener('click', () => {
  const group = activeGroup();
  void openTerminal(group, group.active);
});

api.onTerminalData(({ token, value }) => {
  terminals.get(token)?.terminal.write(value);
});
api.onTerminalExit(({ token, exitCode }) => {
  const session = terminals.get(token);
  if (!session) return;
  session.phase = 'exited';
  session.exitCode = exitCode;
  updateProjectTerminalIndicator(session.projectId);
  if (activeGroup()?.active === session) showTerminal(session);
});

new ResizeObserver(() => {
  if (visibleSession && !visibleSession.pane.hidden) visibleSession.fit.fit();
}).observe(terminalBody);

const shortcutControls = setupShortcuts(api, shortcut => {
  const session = activeGroup()?.active;
  if (session?.phase !== 'running') return;
  session.terminal.focus();
  session.terminal.paste(shortcut.command);
  if (shortcut.runImmediately) api.sendInput(session.token, '\r');
}, report);

setupSidebarResize();
api.getAppVersion().then(version => {
  versionedTitle = `${appName} v${version}`;
  updateTitle(projectItems.find(item => item.id === activeId));
}).catch(error => console.error('Could not read app version', error));

void updateProjects(api.listProjects);

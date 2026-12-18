const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Projects } = require('./projects.cjs');
const { Shortcuts } = require('./shortcuts.cjs');
const { createReadlineConfig, findGitBash, getChangedFileCount, getCurrentBranch, getOriginUrl, openGitBash } = require('./git-bash.cjs');
const { openProjectInIde } = require('./ide.cjs');

let window;
let projects;
let shortcuts;
let inputrc;
let quitting = false;
const sessions = new Map();

function closeTerminal(token) {
  const session = sessions.get(token);
  if (!session || session.closing) return;
  session.closing = true;
  try {
    session.terminal.kill();
  } catch (error) {
    console.error('Could not stop Git Bash', error);
  }
}

function size(cols, rows) {
  return Number.isInteger(cols) && cols >= 2 && cols <= 1000 &&
    Number.isInteger(rows) && rows >= 1 && rows <= 500;
}

function handle(channel, action) {
  ipcMain.handle(channel, (event, ...args) => {
    if (event.senderFrame !== window?.webContents.mainFrame) throw new Error('Invalid sender');
    return action(...args);
  });
}

function receive(channel, action) {
  ipcMain.on(channel, (event, ...args) => {
    if (event.senderFrame !== window?.webContents.mainFrame) return;
    action(...args);
  });
}

function send(channel, payload) {
  if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
}

function startTerminal(projectId, token, cols, rows) {
  const project = projects.get(projectId);
  if (quitting || !project || !Number.isSafeInteger(token) || sessions.has(token) || !size(cols, rows)) {
    return { message: '无法打开此项目的终端。' };
  }

  try {
    if (!fs.statSync(project.directory).isDirectory()) return { message: '项目文件夹已不可用。' };
  } catch {
    return { message: '无法访问项目文件夹。请检查目录是否存在。' };
  }

  const bash = findGitBash();
  if (!bash) {
    return { message: '找不到 Git Bash。请安装 Git for Windows 后重试。' };
  }

  try {
    const terminal = openGitBash(bash, project.directory, cols, rows, inputrc);
    const session = { projectId, terminal, closing: false };
    const data = terminal.onData(value => {
      if (!session.closing) send('terminal:data', { token, value });
    });
    session.closed = new Promise(resolve => {
      const exit = terminal.onExit(({ exitCode }) => {
        data.dispose();
        exit.dispose();
        sessions.delete(token);
        if (!session.closing) send('terminal:exit', { token, exitCode });
        resolve();
      });
    });
    sessions.set(token, session);
    return { ok: true };
  } catch (error) {
    console.error('Could not open Git Bash', error);
    return { message: '启动 Git Bash 失败。请检查 Git for Windows 是否能正常打开。' };
  }
}

function registerIpc() {
  handle('app:version', () => app.getVersion());

  handle('shortcuts:list', () => shortcuts.items);
  handle('shortcuts:save', (id, value) => shortcuts.save(id, value));
  handle('shortcuts:remove', id => shortcuts.remove(id));
  handle('shortcuts:move', (id, targetId, after) => shortcuts.move(id, targetId, after));

  handle('projects:list', () => projects.snapshot());
  handle('projects:add', async () => {
    const current = projects.get(projects.activeId);
    const choice = await dialog.showOpenDialog(window, {
      title: '选择一个或多个项目文件夹',
      buttonLabel: '添加项目',
      defaultPath: current ? path.dirname(current.directory) : undefined,
      properties: ['openDirectory', 'multiSelections'],
    });
    if (!choice.canceled) return projects.add(choice.filePaths);
    return projects.snapshot();
  });
  handle('projects:select', id => projects.select(id));
  handle('projects:origin', id => {
    const project = projects.get(id);
    return project ? getOriginUrl(project.directory) : null;
  });
  handle('projects:current-branch', id => {
    const project = projects.get(id);
    return project ? getCurrentBranch(project.directory) : null;
  });
  handle('projects:changed-file-count', id => {
    const project = projects.get(id);
    return project ? getChangedFileCount(project.directory) : null;
  });
  handle('projects:open-folder', async id => {
    const project = projects.get(id);
    if (!project) return false;
    const stats = await fs.promises.stat(project.directory);
    if (!stats.isDirectory()) return false;
    return (await shell.openPath(project.directory)) === '';
  });
  handle('projects:open-in-ide', (id, ide) => {
    const project = projects.get(id);
    return project ? openProjectInIde(project.directory, ide) : { message: '找不到该项目。' };
  });
  handle('projects:remove', id => {
    const updated = projects.remove(id);
    for (const [token, session] of sessions) {
      if (session.projectId === id) closeTerminal(token);
    }
    return updated;
  });

  handle('terminal:start', startTerminal);
  handle('terminal:open-link', value => {
    const url = typeof value === 'string' ? URL.parse(value) : null;
    if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
      throw new Error('Expected an HTTP or HTTPS URL');
    }
    return shell.openExternal(url.href);
  });
  receive('terminal:close', closeTerminal);
  receive('terminal:input', (token, input) => {
    const session = sessions.get(token);
    if (session && !session.closing && typeof input === 'string') session.terminal.write(input);
  });
  receive('terminal:resize', (token, cols, rows) => {
    const session = sessions.get(token);
    if (!session || session.closing || !size(cols, rows)) return;
    try {
      session.terminal.resize(cols, rows);
    } catch (error) {
      console.error('Could not resize Git Bash', error);
    }
  });
}

function createWindow() {
  Menu.setApplicationMenu(null);
  window = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 720,
    minHeight: 460,
    backgroundColor: '#f7f8fc',
    title: 'Git Manager',
    icon: path.join(__dirname, 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#ffffff', symbolColor: '#4b4f63', height: 53 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.on('closed', () => {
    window = undefined;
  });
  window.loadFile(path.join(__dirname, 'index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('local.gitmanager.desktop');
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', event => {
    if (sessions.size === 0) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;

    // Let ConPTY deliver its native exit callbacks before Electron tears down Node.
    const timeout = setTimeout(() => app.exit(0), 5000);
    const pending = [...sessions].map(([token, session]) => {
      closeTerminal(token);
      return session.closed;
    });
    Promise.all(pending).then(() => {
      clearTimeout(timeout);
      app.quit();
    });
  });
  app.whenReady().then(() => {
    const userData = app.getPath('userData');
    projects = new Projects(path.join(userData, 'projects.json'));
    shortcuts = new Shortcuts(path.join(userData, 'shortcuts.json'));
    inputrc = createReadlineConfig(userData);
    registerIpc();
    createWindow();
  }).catch(error => {
    console.error(error);
    dialog.showErrorBox('Git Manager', '无法读取项目列表或打开应用。请检查用户数据目录是否可访问。');
    app.quit();
  });
}

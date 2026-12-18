const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workspace', {
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  listShortcuts: () => ipcRenderer.invoke('shortcuts:list'),
  saveShortcut: (id, value) => ipcRenderer.invoke('shortcuts:save', id, value),
  removeShortcut: id => ipcRenderer.invoke('shortcuts:remove', id),
  moveShortcut: (id, targetId, after) => ipcRenderer.invoke('shortcuts:move', id, targetId, after),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  addProject: () => ipcRenderer.invoke('projects:add'),
  selectProject: id => ipcRenderer.invoke('projects:select', id),
  getProjectOrigin: id => ipcRenderer.invoke('projects:origin', id),
  getChangedFileCount: id => ipcRenderer.invoke('projects:changed-file-count', id),
  openProjectFolder: id => ipcRenderer.invoke('projects:open-folder', id),
  openProjectInIde: (id, ide) => ipcRenderer.invoke('projects:open-in-ide', id, ide),
  removeProject: id => ipcRenderer.invoke('projects:remove', id),
  startTerminal: (projectId, token, cols, rows) => ipcRenderer.invoke('terminal:start', projectId, token, cols, rows),
  openTerminalLink: url => ipcRenderer.invoke('terminal:open-link', url),
  closeTerminal: token => ipcRenderer.send('terminal:close', token),
  sendInput: (token, value) => ipcRenderer.send('terminal:input', token, value),
  resizeTerminal: (token, cols, rows) => ipcRenderer.send('terminal:resize', token, cols, rows),
  onTerminalData: listener => { ipcRenderer.on('terminal:data', (_event, payload) => listener(payload)); },
  onTerminalExit: listener => { ipcRenderer.on('terminal:exit', (_event, payload) => listener(payload)); },
});

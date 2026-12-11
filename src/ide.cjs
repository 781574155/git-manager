const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { shell } = require('electron');

const intellij = { name: 'IntelliJ IDEA', executable: 'idea64.exe', installName: /^IntelliJ IDEA\b/i };
const pycharm = { name: 'PyCharm', executable: 'pycharm64.exe', installName: /^PyCharm\b/i };
const vscode = { name: 'VS Code', executable: 'Code.exe', installName: /^(?:Microsoft )?(?:Visual Studio Code|VS Code)\b/i };
const editors = { intellij, pycharm, vscode };
const newestFirst = (a, b) => b.name.localeCompare(a.name, 'en', { numeric: true });

function readDirectory(directory, recursive = false) {
  try {
    return fs.readdirSync(directory, { withFileTypes: true, recursive });
  } catch {
    return [];
  }
}

function findIde(editor) {
  const searchPath = process.env.Path ?? process.env.PATH ?? '';
  for (const entry of searchPath.split(path.delimiter)) {
    const directory = entry.trim().replace(/^"|"$/g, '');
    if (!path.isAbsolute(directory)) continue;
    const executable = path.join(directory, editor.executable);
    if (fs.existsSync(executable)) return executable;
    if (editor === vscode && path.basename(directory).toLowerCase() === 'bin') {
      const parentExecutable = path.resolve(directory, '..', editor.executable);
      if (fs.existsSync(parentExecutable)) return parentExecutable;
    }
  }

  for (const location of [process.env.APPDATA, process.env.ProgramData]) {
    if (!location) continue;
    const menu = path.join(location, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    const shortcuts = readDirectory(menu, true).filter(entry =>
      entry.name.toLowerCase().endsWith('.lnk') && editor.installName.test(entry.name));
    for (const shortcut of shortcuts.sort(newestFirst)) {
      try {
        const { target } = shell.readShortcutLink(path.join(shortcut.parentPath, shortcut.name));
        if (path.isAbsolute(target) && path.basename(target).toLowerCase() === editor.executable.toLowerCase() &&
            fs.existsSync(target)) return target;
      } catch {
        // A stale shortcut can point to a version that has been removed.
      }
    }
  }

  const roots = new Set();
  if (process.env.LOCALAPPDATA) roots.add(path.join(process.env.LOCALAPPDATA, 'Programs'));
  for (const location of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]) {
    if (location) roots.add(editor === vscode ? location : path.join(location, 'JetBrains'));
  }
  for (const root of roots) {
    const installs = readDirectory(root).filter(entry => editor.installName.test(entry.name));
    for (const install of installs.sort(newestFirst)) {
      const directory = path.join(root, install.name);
      const executable = editor === vscode
        ? path.join(directory, editor.executable)
        : path.join(directory, 'bin', editor.executable);
      if (fs.existsSync(executable)) return executable;
    }
  }
}

function isIdeChoice(ide) {
  return ide === null || (typeof ide === 'string' && Object.hasOwn(editors, ide));
}

async function openProjectInIde(directory, choice) {
  try {
    if (!fs.statSync(directory).isDirectory()) return { message: '项目文件夹已不可用。' };
  } catch {
    return { message: '无法访问项目文件夹。' };
  }

  let editor;
  if (choice && isIdeChoice(choice)) editor = editors[choice];
  else if (/intellij/i.test(directory)) editor = intellij;
  else if (/pycharm/i.test(directory)) editor = pycharm;
  else editor = vscode;
  const executable = findIde(editor);
  if (!executable) return { message: `未找到 ${editor.name}。请确认已安装，或将其启动程序目录加入 PATH。` };

  try {
    await new Promise((resolve, reject) => {
      const child = spawn(executable, [directory], { detached: true, stdio: 'ignore' });
      child.once('error', reject);
      child.once('spawn', () => {
        child.unref();
        resolve();
      });
    });
    return { ok: true };
  } catch (error) {
    console.error(`Could not open ${editor.name}`, error);
    return { message: `无法启动 ${editor.name}。` };
  }
}

module.exports = { isIdeChoice, openProjectInIde };

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const pty = require('node-pty');

function findGitBash() {
  const roots = new Set();
  for (const location of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]) {
    if (location) roots.add(path.join(location, 'Git'));
  }
  if (process.env.LOCALAPPDATA) roots.add(path.join(process.env.LOCALAPPDATA, 'Programs', 'Git'));

  for (const entry of (process.env.Path ?? process.env.PATH ?? '').split(path.delimiter)) {
    const directory = entry.trim().replace(/^"|"$/g, '');
    if (!path.isAbsolute(directory)) continue;
    if (fs.existsSync(path.join(directory, 'git.exe'))) {
      roots.add(directory);
      roots.add(path.dirname(directory));
    }
  }

  function getBash(root) {
    const bash = path.join(root, 'bin', 'bash.exe');
    return fs.existsSync(bash) && fs.existsSync(path.join(root, 'git-bash.exe')) ? bash : undefined;
  }

  for (const root of roots) {
    const bash = getBash(root);
    if (bash) return bash;
  }

  const reg = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
  for (const hive of ['HKCU', 'HKLM']) {
    for (const view of ['/reg:64', '/reg:32']) {
      try {
        const result = execFileSync(reg, ['query', `${hive}\\SOFTWARE\\GitForWindows`, '/v', 'InstallPath', view], {
          encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: 1500,
        });
        const root = result.match(/\bREG_SZ[ \t]+([^\r\n]+)/)?.[1].trim();
        if (root && path.isAbsolute(root)) {
          const bash = getBash(root);
          if (bash) return bash;
        }
      } catch {
        // The key may be missing for this user or registry view.
      }
    }
  }
  return undefined;
}

function createReadlineConfig(userData) {
  const inputrc = path.join(userData, 'git-bash.inputrc');
  const homeInputrc = path.join(process.env.HOME || os.homedir(), '.inputrc');
  const original = process.env.INPUTRC || (fs.existsSync(homeInputrc) ? '~/.inputrc' : '/etc/inputrc');
  // Readline's active region controls the paste highlight independently of bracketed paste.
  const lines = [
    `$include ${original.replaceAll('\\', '/')}`,
    '$if Bash',
    '$if version >= 8.2',
    'set enable-active-region off',
    '$endif',
    '$endif',
    '',
  ];
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(inputrc, lines.join('\n'), 'utf8');
  return inputrc.replaceAll('\\', '/');
}

function openGitBash(bash, directory, cols, rows, inputrc) {
  return pty.spawn(bash, ['--login', '-i'], {
    cwd: directory,
    cols,
    rows,
    useConptyDll: true,
    name: 'xterm-256color',
    env: { ...process.env, CHERE_INVOKING: '1', TERM: 'xterm-256color', COLORTERM: 'truecolor', INPUTRC: inputrc },
  });
}

module.exports = { createReadlineConfig, findGitBash, openGitBash };

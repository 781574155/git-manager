const { execFile, execFileSync } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const pty = require('node-pty');
const runGit = promisify(execFile);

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

function findGitExecutable() {
  const bash = findGitBash();
  return bash && path.join(path.dirname(bash), 'git.exe');
}

async function getOriginUrl(directory) {
  const git = findGitExecutable();
  if (!git) return null;
  try {
    const { stdout } = await runGit(git, ['-C', directory, 'remote', 'get-url', 'origin'], {
      windowsHide: true, timeout: 4000, encoding: 'utf8',
    });
    const origin = stdout.trim().split(/[\r\n]/, 1)[0];
    // Do not expose credentials or signed URL parameters in the project dialog.
    if (!/^[a-z][\w+.-]*:\/\//i.test(origin)) return origin;
    const url = origin.replace(/[?#].*$/, '');
    if (/^ssh:\/\/git@/i.test(url)) return url;
    return url.replace(/^([a-z][\w+.-]*:\/\/)[^/]*@/i, '$1');
  } catch (error) {
    return error.code === 2 ? '' : null;
  }
}

async function getCurrentBranch(directory) {
  const git = findGitExecutable();
  if (!git) return null;
  try {
    const { stdout } = await runGit(git, ['-C', directory, 'branch', '--show-current'], {
      windowsHide: true, timeout: 4000, encoding: 'utf8',
    });
    return stdout.trim();
  } catch {
    return null;
  }
}

async function getChangedFileCount(directory) {
  const git = findGitExecutable();
  if (!git) return null;
  try {
    const { stdout } = await runGit(git, [
      '--no-optional-locks', '-C', directory, 'status', '--porcelain=v1', '-z', '--untracked-files=all',
    ], { windowsHide: true, timeout: 15000, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    const records = stdout.split('\0');
    const paths = new Set();
    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      if (!record) continue;
      paths.add(record.slice(3));
      // With -z, a rename or copy has an extra source path after its destination.
      if (/[RC]/.test(record.slice(0, 2))) i++;
    }
    return paths.size;
  } catch {
    return null;
  }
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

module.exports = { createReadlineConfig, findGitBash, getChangedFileCount, getCurrentBranch, getOriginUrl, openGitBash };

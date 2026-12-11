function setupShortcuts(api, sendShortcut, report) {
  const bar = document.getElementById('shortcut-bar');
  const buttons = document.getElementById('shortcut-buttons');
  const settingsButton = document.getElementById('open-settings');
  const dialog = document.getElementById('settings-dialog');
  const menu = document.getElementById('settings-shortcuts-menu');
  const add = document.getElementById('add-shortcut');
  const listView = document.getElementById('shortcut-list-view');
  const list = document.getElementById('shortcut-list');
  const empty = document.getElementById('shortcut-empty');
  const form = document.getElementById('shortcut-form');
  const title = document.getElementById('shortcut-form-title');
  const name = document.getElementById('shortcut-name');
  const command = document.getElementById('shortcut-command');
  const runImmediately = document.getElementById('shortcut-auto-run');
  const errorMessage = document.getElementById('shortcut-error');
  const cancel = document.getElementById('cancel-shortcut-edit');
  const save = document.getElementById('save-shortcut');
  let shortcuts = [];
  let editingId = null;
  let terminalAvailable = false;
  let saving = false;
  let draggedRow;
  let dropRow;

  function setTerminalAvailable(available) {
    terminalAvailable = available;
    for (const button of buttons.children) {
      button.disabled = !available;
      button.title = available ? button.dataset.hint : '请先打开 Git Bash';
    }
  }

  function showForm(shortcut) {
    finishDrag();
    editingId = shortcut?.id ?? null;
    title.textContent = shortcut ? '编辑指令' : '添加指令';
    name.value = shortcut?.name ?? '';
    command.value = shortcut?.command ?? '';
    runImmediately.checked = shortcut?.runImmediately ?? false;
    save.textContent = shortcut ? '保存' : '添加';
    errorMessage.hidden = true;
    listView.hidden = true;
    add.hidden = true;
    form.hidden = false;
    name.focus();
  }

  function showList() {
    editingId = null;
    errorMessage.hidden = true;
    form.hidden = true;
    listView.hidden = false;
    add.hidden = false;
  }

  function clearDropMarker() {
    if (dropRow) delete dropRow.dataset.drop;
    dropRow = undefined;
  }

  function finishDrag() {
    clearDropMarker();
    draggedRow?.classList.remove('shortcut-dragging');
    draggedRow = undefined;
  }

  function dropPlacement(clientY) {
    for (const row of list.children) {
      const rect = row.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return { row, after: false };
    }
    return { row: list.lastElementChild, after: true };
  }

  function createDragHandle(row, shortcut) {
    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'shortcut-drag-handle';
    grip.draggable = true;
    grip.title = '拖动排序，或使用上下方向键';
    grip.setAttribute('aria-label', `调整 ${shortcut.name} 的顺序`);
    grip.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
    grip.addEventListener('dragstart', event => {
      if (saving) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('application/x-git-manager-shortcut', shortcut.id);
      const rect = row.getBoundingClientRect();
      event.dataTransfer.setDragImage(row, event.clientX - rect.left, event.clientY - rect.top);
      draggedRow = row;
      row.classList.add('shortcut-dragging');
    });
    grip.addEventListener('dragend', finishDrag);
    grip.addEventListener('keydown', event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const after = event.key === 'ArrowDown';
      const target = after ? row.nextElementSibling : row.previousElementSibling;
      if (target) {
        void update(() => api.moveShortcut(shortcut.id, target.dataset.shortcutId, after), {
          focusShortcutId: shortcut.id,
        });
      }
    });
    return grip;
  }

  function render() {
    finishDrag();
    bar.hidden = shortcuts.length === 0;
    buttons.replaceChildren(...shortcuts.map(shortcut => {
      const button = document.createElement('button');
      button.className = 'shortcut-button';
      button.type = 'button';
      button.textContent = shortcut.name;
      button.dataset.hint = `${shortcut.runImmediately ? '立即执行' : '填入终端'} · ${shortcut.command}`;
      button.addEventListener('click', () => sendShortcut(shortcut));
      return button;
    }));
    setTerminalAvailable(terminalAvailable);
    list.hidden = shortcuts.length === 0;
    empty.hidden = shortcuts.length > 0;
    list.replaceChildren(...shortcuts.map(shortcut => {
      const row = document.createElement('li');
      row.dataset.shortcutId = shortcut.id;
      const info = document.createElement('div');
      const label = document.createElement('strong');
      label.textContent = shortcut.name;
      const value = document.createElement('code');
      value.textContent = shortcut.command;
      value.title = shortcut.command;
      info.append(label, value);

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'secondary-button';
      edit.textContent = '编辑';
      edit.setAttribute('aria-label', `编辑 ${shortcut.name}`);
      edit.addEventListener('click', () => {
        if (saving) return;
        showForm(shortcut);
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'secondary-button delete-shortcut';
      remove.textContent = '删除';
      remove.setAttribute('aria-label', `删除 ${shortcut.name}`);
      remove.addEventListener('click', () => {
        void update(() => api.removeShortcut(shortcut.id));
      });
      row.append(createDragHandle(row, shortcut), info, edit, remove);
      return row;
    }));
  }

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = false;
  }

  async function update(action, { returnToList = false, focusShortcutId } = {}) {
    if (saving) return;
    saving = true;
    save.disabled = true;
    cancel.disabled = true;
    add.disabled = true;
    errorMessage.hidden = true;
    try {
      shortcuts = await action();
      render();
      if (returnToList) showList();
    } catch (error) {
      console.error(error);
      showError('无法保存快捷指令。请检查用户数据目录是否可访问。');
      return;
    } finally {
      saving = false;
      save.disabled = false;
      cancel.disabled = false;
      add.disabled = false;
    }
    if (!dialog.open) return;
    const grip = focusShortcutId === undefined ? null : list.querySelector(
      `[data-shortcut-id="${CSS.escape(focusShortcutId)}"] .shortcut-drag-handle`,
    );
    if (grip) grip.focus();
    else if (returnToList || !dialog.contains(document.activeElement)) add.focus();
  }

  list.addEventListener('dragover', event => {
    if (!draggedRow || saving) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const { row, after } = dropPlacement(event.clientY);
    if (dropRow !== row) clearDropMarker();
    if (row !== draggedRow) {
      dropRow = row;
      dropRow.dataset.drop = after ? 'after' : 'before';
    }
  });
  list.addEventListener('dragleave', event => {
    if (!list.contains(event.relatedTarget)) clearDropMarker();
  });
  list.addEventListener('drop', event => {
    if (!draggedRow || saving) return;
    event.preventDefault();
    const { row, after } = dropPlacement(event.clientY);
    const id = draggedRow.dataset.shortcutId;
    finishDrag();
    if (id !== row.dataset.shortcutId) {
      void update(() => api.moveShortcut(id, row.dataset.shortcutId, after));
    }
  });

  settingsButton.addEventListener('click', () => {
    showList();
    dialog.showModal();
  });
  document.getElementById('close-settings').addEventListener('click', () => dialog.close());
  menu.addEventListener('click', () => { if (!saving && !form.hidden) showList(); });
  add.addEventListener('click', () => showForm());
  cancel.addEventListener('click', () => { showList(); add.focus(); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!name.value.trim() || !command.value.trim() || /[\x00-\x1f\x7f]/.test(command.value)) {
      showError('请输入名称和一行 Bash 命令。');
      return;
    }
    const fields = { name: name.value, command: command.value, runImmediately: runImmediately.checked };
    void update(() => api.saveShortcut(editingId, fields), { returnToList: true });
  });

  settingsButton.disabled = true;
  api.listShortcuts().then(items => {
    shortcuts = items;
    render();
  }).catch(error => {
    console.error(error);
    report('无法读取快捷指令。');
  }).finally(() => { settingsButton.disabled = false; });

  return { setTerminalAvailable };
}

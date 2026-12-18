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
  const color = document.getElementById('shortcut-color');
  const runImmediately = document.getElementById('shortcut-auto-run');
  const errorMessage = document.getElementById('shortcut-error');
  const cancel = document.getElementById('cancel-shortcut-edit');
  const save = document.getElementById('save-shortcut');
  let shortcuts = [];
  let editingId = null;
  let terminalAvailable = false;
  let saving = false;
  let draggedItem;
  let dropItem;

  function setTerminalAvailable(available) {
    terminalAvailable = available;
    for (const button of buttons.querySelectorAll('.shortcut-button')) {
      button.setAttribute('aria-disabled', String(!available));
      const hint = available ? button.dataset.hint : '请先打开 Git Bash';
      button.title = button.draggable ? `${hint}\n按住拖动排序` : hint;
    }
  }

  function showForm(shortcut) {
    finishDrag();
    editingId = shortcut?.id ?? null;
    title.textContent = shortcut ? '编辑指令' : '添加指令';
    name.value = shortcut?.name ?? '';
    command.value = shortcut?.command ?? '';
    color.value = shortcut?.color ?? 'default';
    color.dataset.shortcutColor = color.value;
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
    if (dropItem) delete dropItem.dataset.drop;
    dropItem = undefined;
  }

  function finishDrag() {
    clearDropMarker();
    draggedItem?.classList.remove('shortcut-dragging');
    draggedItem = undefined;
  }

  function dropPlacement(container, horizontal, event) {
    const position = horizontal ? event.clientX : event.clientY;
    for (const item of container.children) {
      const rect = item.getBoundingClientRect();
      const midpoint = horizontal ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
      if (position < midpoint) return { item, after: false };
    }
    return { item: container.lastElementChild, after: true };
  }

  function bindShortcutDrag(handle, item) {
    handle.draggable = shortcuts.length > 1;
    handle.addEventListener('dragstart', event => {
      if (saving) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('application/x-git-manager-shortcut', item.dataset.shortcutId);
      const rect = item.getBoundingClientRect();
      event.dataTransfer.setDragImage(item, event.clientX - rect.left, event.clientY - rect.top);
      draggedItem = item;
      item.classList.add('shortcut-dragging');
    });
    handle.addEventListener('dragend', finishDrag);
  }

  function createDragHandle(row, shortcut) {
    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'shortcut-drag-handle';
    grip.title = '拖动排序，或使用上下方向键';
    grip.setAttribute('aria-label', `调整 ${shortcut.name} 的顺序`);
    grip.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
    bindShortcutDrag(grip, row);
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
      const item = document.createElement('span');
      item.className = 'shortcut-button-item';
      item.dataset.shortcutId = shortcut.id;
      const button = document.createElement('button');
      button.className = 'shortcut-button';
      button.type = 'button';
      button.textContent = shortcut.name;
      button.dataset.shortcutColor = shortcut.color;
      button.dataset.hint = `${shortcut.runImmediately ? '立即执行' : '填入终端'} · ${shortcut.command}`;
      item.append(button);
      bindShortcutDrag(button, item);
      let didDrag = false;
      button.addEventListener('pointerdown', () => { didDrag = false; });
      button.addEventListener('dragstart', () => { didDrag = true; });
      button.addEventListener('click', event => {
        if (terminalAvailable && (!didDrag || event.detail === 0)) sendShortcut(shortcut);
      });
      return item;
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
      label.dataset.shortcutColor = shortcut.color;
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
      const message = '无法保存快捷指令。请检查用户数据目录是否可访问。';
      if (dialog.open) showError(message);
      else report(message);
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

  function bindDropZone(container, horizontal) {
    container.addEventListener('dragover', event => {
      if (draggedItem?.parentElement !== container || saving) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const { item, after } = dropPlacement(container, horizontal, event);
      if (dropItem !== item) clearDropMarker();
      if (item !== draggedItem) {
        dropItem = item;
        dropItem.dataset.drop = after ? 'after' : 'before';
      }
    });
    container.addEventListener('dragleave', event => {
      if (!container.contains(event.relatedTarget)) clearDropMarker();
    });
    container.addEventListener('drop', event => {
      if (draggedItem?.parentElement !== container || saving) return;
      event.preventDefault();
      const { item, after } = dropPlacement(container, horizontal, event);
      const id = draggedItem.dataset.shortcutId;
      finishDrag();
      if (id !== item.dataset.shortcutId) {
        void update(() => api.moveShortcut(id, item.dataset.shortcutId, after));
      }
    });
  }

  bindDropZone(list, false);
  bindDropZone(buttons, true);

  settingsButton.addEventListener('click', () => {
    showList();
    dialog.showModal();
  });
  document.getElementById('close-settings').addEventListener('click', () => dialog.close());
  menu.addEventListener('click', () => { if (!saving && !form.hidden) showList(); });
  add.addEventListener('click', () => showForm());
  cancel.addEventListener('click', () => { showList(); add.focus(); });
  color.addEventListener('change', () => { color.dataset.shortcutColor = color.value; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!name.value.trim() || !command.value.trim() || /[\x00-\x1f\x7f]/.test(command.value)) {
      showError('请输入名称和一行 Bash 命令。');
      return;
    }
    const fields = { name: name.value, command: command.value, color: color.value, runImmediately: runImmediately.checked };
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

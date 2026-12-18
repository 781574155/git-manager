const { randomUUID } = require('node:crypto');
const { readJson, writeJson } = require('./storage.cjs');

const colors = new Set(['default', 'red', 'orange', 'green', 'blue', 'purple']);

function commandFields(value) {
  const name = typeof value?.name === 'string' ? value.name.trim() : '';
  const command = typeof value?.command === 'string' ? value.command : '';
  if (!name || name.length > 48 || !command.trim() || command.length > 4096 ||
      /[\x00-\x1f\x7f]/.test(command)) return undefined;
  const color = colors.has(value.color) ? value.color : 'default';
  return { name, command, color, runImmediately: value.runImmediately === true };
}

class Shortcuts {
  constructor(file) {
    this.file = file;
    this.items = [];
    const saved = readJson(file);
    if (!Array.isArray(saved)) return;
    for (const entry of saved) {
      const fields = commandFields(entry);
      if (fields && typeof entry.id === 'string' && !this.items.some(item => item.id === entry.id)) {
        this.items.push({ id: entry.id, ...fields });
      }
    }
  }

  save(id, value) {
    const fields = commandFields(value);
    if (!fields) throw new Error('指令需包含名称和一行 Bash 命令。');
    if (id === null) return this.write([...this.items, { id: randomUUID(), ...fields }]);
    if (!this.items.some(item => item.id === id)) throw new Error('找不到快捷指令。');
    return this.write(this.items.map(item => item.id === id ? { id, ...fields } : item));
  }

  remove(id) {
    return this.write(this.items.filter(item => item.id !== id));
  }

  move(id, targetId, after) {
    if (id === targetId || typeof after !== 'boolean') return this.items;
    const item = this.items.find(entry => entry.id === id);
    const items = this.items.filter(entry => entry.id !== id);
    const targetIndex = items.findIndex(entry => entry.id === targetId);
    if (!item || targetIndex < 0) return this.items;

    const insertAt = targetIndex + Number(after);
    if (this.items[insertAt] === item) return this.items;
    items.splice(insertAt, 0, item);
    return this.write(items);
  }

  write(items) {
    writeJson(this.file, items);
    this.items = items;
    return this.items;
  }
}

module.exports = { Shortcuts };

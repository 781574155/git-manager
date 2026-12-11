const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./storage.cjs');

function pathKey(directory) {
  return path.resolve(directory).toLowerCase();
}

class Projects {
  constructor(file) {
    this.file = file;
    this.items = [];
    this.activeId = null;

    const saved = readJson(file);
    if (!Array.isArray(saved?.items)) return;
    const paths = new Set();
    const ids = new Set();
    for (const item of saved.items) {
      if (typeof item?.id !== 'string' || ids.has(item.id) ||
          typeof item.directory !== 'string' || !path.isAbsolute(item.directory)) continue;
      const key = pathKey(item.directory);
      if (paths.has(key)) continue;
      paths.add(key);
      ids.add(item.id);
      const lastOpenedAt = Number.isSafeInteger(item.lastOpenedAt) && item.lastOpenedAt > 0
        ? item.lastOpenedAt
        : Number(item.id === saved.activeId);
      const ide = typeof item.ide === 'string' ? item.ide : null;
      this.items.push({ id: item.id, directory: item.directory, lastOpenedAt, ide });
    }
    this.activeId = ids.has(saved.activeId) ? saved.activeId : this.items[0]?.id ?? null;
  }

  snapshot() {
    const items = this.items.map(item => ({
      ...item,
      name: path.basename(item.directory) || item.directory,
    }));
    return { items, activeId: this.activeId };
  }

  get(id) {
    return this.items.find(item => item.id === id);
  }

  add(directories) {
    const known = new Map(this.items.map(item => [pathKey(item.directory), item]));
    const added = [];
    let firstSelected;

    for (const directory of directories) {
      const resolved = fs.realpathSync.native(directory);
      if (!fs.statSync(resolved).isDirectory()) throw new Error('请选择可访问的文件夹。');
      const key = pathKey(resolved);
      let item = known.get(key);
      if (!item) {
        item = { id: randomUUID(), directory: resolved, lastOpenedAt: 0, ide: null };
        added.push(item);
        known.set(key, item);
      }
      firstSelected ??= item;
    }

    if (added.length === 0) return this.select(firstSelected?.id);
    return this.open([...this.items, ...added], added[0].id);
  }

  select(id) {
    if (!this.get(id)) return this.snapshot();
    return this.open(this.items, id);
  }

  setIde(id, ide) {
    const project = this.get(id);
    if (!project || project.ide === ide) return this.snapshot();
    return this.save(this.items.map(item => item.id === id ? { ...item, ide } : item), this.activeId);
  }

  remove(id) {
    if (!this.get(id)) return this.snapshot();
    const items = this.items.filter(item => item.id !== id);
    if (this.activeId !== id) return this.save(items, this.activeId);
    const recent = items.reduce((latest, item) =>
      !latest || item.lastOpenedAt > latest.lastOpenedAt ? item : latest, null);
    return recent ? this.open(items, recent.id) : this.save(items, null);
  }

  open(items, id) {
    const latest = items.reduce((time, item) => Math.max(time, item.lastOpenedAt), 0);
    const lastOpenedAt = Math.max(Date.now(), latest + 1);
    return this.save(items.map(item => item.id === id ? { ...item, lastOpenedAt } : item), id);
  }

  save(items, activeId) {
    writeJson(this.file, { items, activeId });
    this.items = items;
    this.activeId = activeId;
    return this.snapshot();
  }
}

module.exports = { Projects };

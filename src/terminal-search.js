function findTerminalMatches(terminal, query) {
  if (!query) return [];

  const { cols } = terminal;
  const buffer = terminal.buffer.active;
  const cell = buffer.getNullCell();
  const pattern = new RegExp(RegExp.escape(query), 'giu');
  const matches = [];
  let text = '';
  const rows = [];

  for (let row = 0; row < buffer.length; row++) {
    const line = buffer.getLine(row);
    const next = buffer.getLine(row + 1);
    const wraps = next?.isWrapped;
    let endColumn = cols;
    // A double-width character can leave an empty cell at the wrap boundary.
    if (wraps && next.getCell(0, cell).getWidth() === 2) {
      const lastCell = line.getCell(cols - 1, cell);
      if (lastCell.getWidth() === 1 && lastCell.getCode() === 0) endColumn--;
    }
    const part = line.translateToString(!wraps, 0, endColumn);
    text += part;
    rows.push({ line, row, textLength: part.length });
    if (wraps) continue;

    let match = pattern.exec(text);
    if (match) {
      // Search uses UTF-16 offsets, while xterm selects terminal cells.
      const starts = [];
      const ends = [];
      for (const part of rows) {
        let offset = 0;
        for (let col = 0; offset < part.textLength;) {
          part.line.getCell(col, cell);
          const width = cell.getWidth() || 1;
          const length = cell.getChars().length || 1;
          const start = part.row * cols + col;
          for (let i = 0; i < length; i++) {
            starts.push(start);
            ends.push(start + width);
          }
          offset += length;
          col += width;
        }
      }

      do {
        matches.push({ start: starts[match.index], end: ends[pattern.lastIndex - 1] });
        match = pattern.exec(text);
      } while (match);
    }
    text = '';
    rows.length = 0;
  }
  return matches;
}

function setupTerminalSearch(byId) {
  const panel = byId('terminal-search');
  const input = byId('terminal-search-query');
  const count = byId('terminal-search-count');
  const previous = byId('previous-terminal-match');
  const next = byId('next-terminal-match');
  const close = byId('close-terminal-search');

  let terminal;
  let subscriptions = [];
  let timer;
  let matches = [];
  let current = -1;
  let searchSelection;

  function clearSearchSelection() {
    if (searchSelection && terminal.element?.isConnected) {
      const selection = terminal.getSelectionPosition();
      if (selection && selection.start.x === searchSelection.start.x && selection.start.y === searchSelection.start.y
        && selection.end.x === searchSelection.end.x && selection.end.y === searchSelection.end.y) {
        terminal.clearSelection();
      }
    }
    searchSelection = undefined;
  }

  function renderCount() {
    const label = input.value ? `${current + 1} / ${matches.length}` : '';
    if (count.textContent !== label) count.textContent = label;
    previous.disabled = next.disabled = matches.length === 0;
  }

  function selectMatch(scroll) {
    const match = matches[current];
    if (!match) {
      clearSearchSelection();
      return;
    }
    const { cols, rows } = terminal;
    const row = Math.floor(match.start / cols);
    const { viewportY } = terminal.buffer.active;
    terminal.select(match.start % cols, row, match.end - match.start);
    searchSelection = terminal.getSelectionPosition();
    if (scroll && (row < viewportY || Math.floor((match.end - 1) / cols) >= viewportY + rows)) {
      terminal.scrollLines(row - viewportY - Math.floor(rows / 2));
    }
  }

  function cancelRefresh() {
    clearTimeout(timer);
    timer = undefined;
  }

  function refresh(reset = false) {
    cancelRefresh();
    const lastMatch = matches[current];
    matches = findTerminalMatches(terminal, input.value);
    const retained = !reset && lastMatch
      ? matches.findIndex(match => match.start === lastMatch.start && match.end === lastMatch.end)
      : -1;
    const index = reset ? 0 : Math.max(0, current);
    current = retained >= 0 ? retained : Math.min(index, matches.length - 1);
    renderCount();
    if (reset || !matches.length || panel.contains(document.activeElement)) selectMatch(reset || !lastMatch);
  }

  function scheduleRefresh() {
    if (!panel.hidden && input.value && timer === undefined) timer = setTimeout(refresh, 150);
  }

  function navigate(direction) {
    if (timer !== undefined) refresh();
    if (!matches.length) return;
    current = (current + direction + matches.length) % matches.length;
    renderCount();
    selectMatch(true);
  }

  function openSearch() {
    if (panel.hidden) {
      panel.hidden = false;
      refresh(true);
    }
    input.focus();
    input.select();
  }

  function closeSearch() {
    cancelRefresh();
    clearSearchSelection();
    matches = [];
    current = -1;
    panel.hidden = true;
  }

  function closeAndFocusTerminal() {
    closeSearch();
    terminal.focus();
  }

  close.addEventListener('click', closeAndFocusTerminal);
  previous.addEventListener('click', () => navigate(-1));
  next.addEventListener('click', () => navigate(1));
  input.addEventListener('input', () => refresh(true));

  panel.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAndFocusTerminal();
    } else if (event.target === input && event.key === 'Enter') {
      event.preventDefault();
      navigate(event.shiftKey ? -1 : 1);
    }
  });

  document.addEventListener('keydown', event => {
    if (!terminal || document.querySelector('dialog[open]') || event.isComposing || !event.ctrlKey || event.shiftKey || event.altKey || event.metaKey
      || event.key.toLowerCase() !== 'f') return;
    event.preventDefault();
    event.stopPropagation();
    openSearch();
  }, { capture: true });

  return {
    setTerminal(value) {
      if (terminal === value) return;
      cancelRefresh();
      clearSearchSelection();
      for (const subscription of subscriptions) subscription.dispose();
      subscriptions = [];
      terminal = value;
      if (!terminal) {
        closeSearch();
        return;
      }
      subscriptions = [terminal.onWriteParsed(scheduleRefresh), terminal.onResize(scheduleRefresh)];
      if (!panel.hidden) refresh(true);
    },
  };
}

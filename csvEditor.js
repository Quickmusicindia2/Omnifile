export function parseCSV(text, delimiter = ',') {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  row.push(cell);
  if (row.length > 1 || row[0] !== '' || rows.length === 0) {
    rows.push(row);
  }
  return rows;
}

export function serializeCSV(rows, delimiter = ',') {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? '');
          if (str.includes(delimiter) || str.includes('"') || str.includes('\n')) {
            return `"${str.replace(/"/g, '""')}"`;
          }
          return str;
        })
        .join(delimiter)
    )
    .join('\n');
}

export class CsvEditorController {
  constructor(gridWrap, onSyncText) {
    this.gridWrap = gridWrap;
    this.onSyncText = onSyncText;
    this.rows = [['Column 1', 'Column 2']];
    this.delimiter = ',';
    this.filterQuery = '';
  }

  load(text, isTsv = false) {
    this.delimiter = isTsv ? '\t' : ',';
    this.rows = parseCSV(text || '', this.delimiter);
    if (this.rows.length === 0) this.rows = [['']];
    this.render();
  }

  setFilter(q) {
    this.filterQuery = (q || '').toLowerCase();
    this.render();
  }

  addRow() {
    const colCount = Math.max(1, this.rows[0]?.length || 1);
    this.rows.push(new Array(colCount).fill(''));
    this.emitChange();
    this.render();
  }

  addColumn() {
    if (this.rows.length === 0) this.rows = [['Column 1']];
    this.rows.forEach((r, idx) => r.push(idx === 0 ? `Col ${r.length + 1}` : ''));
    this.emitChange();
    this.render();
  }

  deleteLastRow() {
    if (this.rows.length > 1) {
      this.rows.pop();
      this.emitChange();
      this.render();
    }
  }

  emitChange() {
    if (this.onSyncText) {
      this.onSyncText(serializeCSV(this.rows, this.delimiter));
    }
  }

  render() {
    const table = document.createElement('table');
    table.className = 'csv-table';

    const maxCols = Math.max(...this.rows.map((r) => r.length), 1);

    // Header row
    const thead = document.createElement('thead');
    const headTr = document.createElement('tr');
    const cornerTh = document.createElement('th');
    cornerTh.textContent = '#';
    cornerTh.style.minWidth = '40px';
    headTr.appendChild(cornerTh);

    for (let c = 0; c < maxCols; c++) {
      const th = document.createElement('th');
      th.textContent = this.rows[0]?.[c] || `Col ${c + 1}`;
      headTr.appendChild(th);
    }
    thead.appendChild(headTr);
    table.appendChild(thead);

    // Body rows (including row 0 editable so headers can also be edited)
    const tbody = document.createElement('tbody');
    this.rows.forEach((row, rIdx) => {
      if (this.filterQuery) {
        const match = row.some((cell) => String(cell).toLowerCase().includes(this.filterQuery));
        if (!match && rIdx !== 0) return;
      }

      const tr = document.createElement('tr');
      const numTd = document.createElement('td');
      numTd.textContent = rIdx === 0 ? 'Hdr' : String(rIdx);
      numTd.style.padding = '6px 8px';
      numTd.style.color = 'var(--muted)';
      numTd.style.minWidth = '40px';
      tr.appendChild(numTd);

      for (let c = 0; c < maxCols; c++) {
        const td = document.createElement('td');
        const input = document.createElement('input');
        input.type = 'text';
        input.value = row[c] ?? '';
        input.addEventListener('input', (e) => {
          while (row.length <= c) row.push('');
          row[c] = e.target.value;
          if (rIdx === 0) {
            headTr.children[c + 1].textContent = e.target.value || `Col ${c + 1}`;
          }
          this.emitChange();
        });
        td.appendChild(input);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    this.gridWrap.innerHTML = '';
    this.gridWrap.appendChild(table);
  }
}

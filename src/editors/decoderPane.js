import {
  decodeUniversalFile,
  decodeTextWithEncoding,
  extractZipEntryBytes
} from '../utils/universalDecoder.js';

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function hexToBytes(hexStr) {
  const clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '');
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export class UniversalDecoderController {
  constructor(container, { onOpenExtractedEntry, onSendToCodeSpace, onSaveDecodedText, onToast }) {
    this.container = container;
    this.onOpenExtractedEntry = onOpenExtractedEntry;
    this.onSendToCodeSpace = onSendToCodeSpace;
    this.onSaveDecodedText = onSaveDecodedText;
    this.onToast = onToast || (() => {});

    this.currentFilename = 'untitled.txt';
    this.currentBytes = new Uint8Array(0);
    this.lastReport = null;
    this.activeSubTab = 'auto'; // 'auto' | 'slides' | 'archive' | 'strings' | 'hex' | 'codec'
    this.selectedEncoding = 'auto';
  }

  async loadFile(filename, content, isBinary = false) {
    this.currentFilename = filename || 'file.bin';
    if (content instanceof Uint8Array) {
      this.currentBytes = content;
    } else if (content instanceof ArrayBuffer) {
      this.currentBytes = new Uint8Array(content);
    } else {
      this.currentBytes = new TextEncoder().encode(String(content || ''));
    }

    this.lastReport = await decodeUniversalFile(this.currentBytes, this.currentFilename);

    // Automatically choose the most helpful view based on what was decoded
    if (this.lastReport.extractedSlidesOrSections.length > 0) {
      this.activeSubTab = 'slides';
    } else if (this.lastReport.archiveEntries.length > 0) {
      this.activeSubTab = 'archive';
    } else if (this.lastReport.extractedStrings.length > 0 && isBinary) {
      this.activeSubTab = 'strings';
    } else {
      this.activeSubTab = 'auto';
    }

    this.render();
  }

  getBestDecodedOutput() {
    if (!this.lastReport) return '';
    if (this.lastReport.extractedSlidesOrSections.length > 0) {
      return this.lastReport.extractedSlidesOrSections
        .map((s) => `=== ${s.title} ===\n${s.text}`)
        .join('\n\n');
    }
    if (this.selectedEncoding !== 'auto') {
      return decodeTextWithEncoding(this.currentBytes, this.selectedEncoding).text;
    }
    if (this.lastReport.extractedStrings.length > 0 && this.lastReport.category !== 'text') {
      return this.lastReport.extractedStrings.join('\n');
    }
    return this.lastReport.decodedText || '';
  }

  render() {
    if (!this.container) return;
    if (!this.lastReport) {
      this.container.innerHTML = `<div class="wf-empty">Open any file (PPT, PPTX, ODP, DOCX, XLSX, APK, DEX, ZIP, SQLite, PDF, Binary, or Text) to decode it here.</div>`;
      return;
    }

    const r = this.lastReport;
    const slidesCount = r.extractedSlidesOrSections.length;
    const entriesCount = r.archiveEntries.length;
    const stringsCount = r.extractedStrings.length;

    let bodyHtml = '';

    if (this.activeSubTab === 'slides') {
      if (slidesCount > 0) {
        bodyHtml = r.extractedSlidesOrSections
          .map(
            (sec, i) => `
            <div class="dec-card">
              <div class="dec-card-head">
                <span>${escHtml(sec.title)}</span>
                <button class="pill-btn sm dec-btn-edit-sec" data-sec-idx="${i}">Open in Editor</button>
              </div>
              <pre class="dec-pre">${escHtml(sec.text)}</pre>
            </div>`
          )
          .join('');
      } else {
        bodyHtml = `<div class="wf-empty">No XML slide/document sections found in this file. Check <strong>Strings</strong> or <strong>Hex Inspector</strong> tabs above.</div>`;
      }
    } else if (this.activeSubTab === 'archive') {
      if (entriesCount > 0) {
        bodyHtml = `
          <div class="wf-file-list">
            ${r.archiveEntries
              .filter((e) => !e.isDirectory)
              .slice(0, 150)
              .map(
                (entry, idx) => `
              <div class="wf-file-row">
                <div class="wf-file-info">
                  <span class="wf-file-path">${escHtml(entry.path)}</span>
                  <span class="wf-file-status">${entry.uncompSize} bytes (compressed: ${entry.compSize} B)</span>
                </div>
                <div class="wf-file-actions">
                  <button class="pill-btn sm primary dec-btn-extract" data-entry-path="${escHtml(entry.path)}">Decode & Open</button>
                </div>
              </div>`
              )
              .join('')}
          </div>`;
      } else {
        bodyHtml = `<div class="wf-empty">This file is not a multi-file ZIP/APK/Office container.</div>`;
      }
    } else if (this.activeSubTab === 'strings') {
      if (stringsCount > 0) {
        bodyHtml = `
          <div class="dec-card">
            <div class="dec-card-head">
              <span>Extracted Readable Strings (ASCII + UTF-16LE Classic Deck/Binary Text • ${stringsCount})</span>
            </div>
            <pre class="dec-pre">${escHtml(r.extractedStrings.join('\n'))}</pre>
          </div>`;
      } else {
        bodyHtml = `<div class="wf-empty">No printable strings extracted from this binary.</div>`;
      }
    } else if (this.activeSubTab === 'hex') {
      bodyHtml = `
        <div class="dec-card">
          <div class="dec-card-head">
            <span>Hex + ASCII Byte Inspector (${r.sizeBytes} bytes total)</span>
          </div>
          <pre class="dec-pre dec-hex">${escHtml(r.hexDump)}</pre>
        </div>`;
    } else if (this.activeSubTab === 'codec') {
      const sampleText = this.getBestDecodedOutput().slice(0, 4000);
      bodyHtml = `
        <div class="dec-card">
          <div class="dec-card-head"><span>Base64 / Hex / URL / JWT / Binary Codec Tool</span></div>
          <textarea id="dec-codec-input" rows="4" placeholder="Paste Base64, Hex, URL-encoded, JWT token, or raw text to decode/encode...">${escHtml(sampleText)}</textarea>
          <div class="dec-codec-btns">
            <button id="dec-act-b64-dec" class="pill-btn sm primary">Decode Base64</button>
            <button id="dec-act-b64-enc" class="pill-btn sm">Encode Base64</button>
            <button id="dec-act-hex-dec" class="pill-btn sm primary">Decode Hex</button>
            <button id="dec-act-hex-enc" class="pill-btn sm">Encode Hex</button>
            <button id="dec-act-url-dec" class="pill-btn sm">URL Decode</button>
            <button id="dec-act-jwt-dec" class="pill-btn sm">Decode JWT</button>
          </div>
          <pre id="dec-codec-out" class="dec-pre" style="margin-top:8px;">Tap any decode/encode action above...</pre>
        </div>`;
    } else {
      // 'auto' — Text & Charset Decoder
      const decoded = decodeTextWithEncoding(this.currentBytes, this.selectedEncoding);
      bodyHtml = `
        <div class="dec-card">
          <div class="dec-card-head">
            <span>Decoded Text (${escHtml(decoded.encodingUsed.toUpperCase())})</span>
            <select id="dec-encoding-select" class="dec-select">
              <option value="auto" ${this.selectedEncoding === 'auto' ? 'selected' : ''}>Auto Detect</option>
              <option value="utf-8" ${this.selectedEncoding === 'utf-8' ? 'selected' : ''}>UTF-8</option>
              <option value="utf-16le" ${this.selectedEncoding === 'utf-16le' ? 'selected' : ''}>UTF-16LE (Windows/PPT)</option>
              <option value="utf-16be" ${this.selectedEncoding === 'utf-16be' ? 'selected' : ''}>UTF-16BE</option>
              <option value="windows-1252" ${this.selectedEncoding === 'windows-1252' ? 'selected' : ''}>Windows-1252 / Latin-1</option>
            </select>
          </div>
          <pre class="dec-pre">${escHtml(decoded.text.slice(0, 35000))}</pre>
        </div>`;
    }

    this.container.innerHTML = `
      <div class="wf-wrap">
        <div class="wf-top-card">
          <div class="wf-title-row">
            <div>
              <h4 class="wf-title"><svg class="ic sm"><use href="#i-unlock"/></svg>Universal File Decoder</h4>
              <div class="wf-sub">File: <strong>${escHtml(r.filename)}</strong> (${r.sizeBytes.toLocaleString()} bytes)</div>
              <div class="wf-sub">Detected Format: <strong style="color:#38bdf8;">${escHtml(r.detectedType)}</strong></div>
            </div>
            <div class="wf-top-btns">
              <button id="dec-btn-to-code" class="pill-btn sm">Open Decoded in Code Space</button>
              <button id="dec-btn-save-txt" class="pill-btn sm primary">Save Decoded (.txt)</button>
            </div>
          </div>

          <div class="dec-subtabs">
            <button class="pill-btn sm ${this.activeSubTab === 'slides' ? 'primary' : ''}" data-dtab="slides"><svg class="ic sm"><use href="#i-presentation"/></svg><span>Slides / Content (${slidesCount})</span></button>
            <button class="pill-btn sm ${this.activeSubTab === 'archive' ? 'primary' : ''}" data-dtab="archive"><svg class="ic sm"><use href="#i-package"/></svg><span>Package Files (${entriesCount})</span></button>
            <button class="pill-btn sm ${this.activeSubTab === 'strings' ? 'primary' : ''}" data-dtab="strings"><svg class="ic sm"><use href="#i-type"/></svg><span>Strings (${stringsCount})</span></button>
            <button class="pill-btn sm ${this.activeSubTab === 'auto' ? 'primary' : ''}" data-dtab="auto"><svg class="ic sm"><use href="#i-file-text"/></svg><span>Text / Charset</span></button>
            <button class="pill-btn sm ${this.activeSubTab === 'hex' ? 'primary' : ''}" data-dtab="hex"><svg class="ic sm"><use href="#i-key"/></svg><span>Hex Bytes</span></button>
            <button class="pill-btn sm ${this.activeSubTab === 'codec' ? 'primary' : ''}" data-dtab="codec"><svg class="ic sm"><use href="#i-ext"/></svg><span>Base64 / Hex / JWT</span></button>
          </div>
        </div>

        ${bodyHtml}
      </div>
    `;

    // Bind subtabs
    this.container.querySelectorAll('[data-dtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeSubTab = btn.dataset.dtab;
        this.render();
      });
    });

    // Charset selector
    this.container.querySelector('#dec-encoding-select')?.addEventListener('change', (e) => {
      this.selectedEncoding = e.target.value;
      this.render();
    });

    // Send full decoded output to Code Space
    this.container.querySelector('#dec-btn-to-code')?.addEventListener('click', () => {
      const outText = this.getBestDecodedOutput();
      if (this.onSendToCodeSpace) {
        this.onSendToCodeSpace(`${this.currentFilename}.decoded.txt`, outText);
      }
    });

    // Save decoded text to local storage
    this.container.querySelector('#dec-btn-save-txt')?.addEventListener('click', () => {
      const outText = this.getBestDecodedOutput();
      if (this.onSaveDecodedText) {
        this.onSaveDecodedText(`${this.currentFilename}.decoded.txt`, outText);
      }
    });

    // Open individual slide/section in Code Space
    this.container.querySelectorAll('.dec-btn-edit-sec').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.secIdx);
        const sec = r.extractedSlidesOrSections[idx];
        if (sec && this.onSendToCodeSpace) {
          const safeName = sec.title.replace(/[^a-zA-Z0-9._-]+/g, '_') + '.txt';
          this.onSendToCodeSpace(safeName, sec.text);
        }
      });
    });

    // Extract & open any internal entry from ZIP/PPTX/APK/DOCX/ODP
    this.container.querySelectorAll('.dec-btn-extract').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const entryPath = btn.dataset.entryPath;
        const entry = r.archiveEntries.find((e) => e.path === entryPath);
        if (!entry) return;
        try {
          const rawBytes = await extractZipEntryBytes(this.currentBytes, entry);
          const shortName = entry.path.split('/').pop() || entry.path;
          if (this.onOpenExtractedEntry) {
            await this.onOpenExtractedEntry(shortName, rawBytes);
          }
        } catch (err) {
          this.onToast('Extract error: ' + (err && err.message ? err.message : 'Failed'));
        }
      });
    });

    // Codec actions (Base64, Hex, URL, JWT)
    const codecIn = this.container.querySelector('#dec-codec-input');
    const codecOut = this.container.querySelector('#dec-codec-out');
    if (codecIn && codecOut) {
      this.container.querySelector('#dec-act-b64-dec')?.addEventListener('click', () => {
        try {
          const bytes = base64ToBytes(codecIn.value);
          codecOut.textContent = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        } catch (e) {
          codecOut.textContent = 'Base64 Decode Error: ' + e.message;
        }
      });
      this.container.querySelector('#dec-act-b64-enc')?.addEventListener('click', () => {
        const bytes = new TextEncoder().encode(codecIn.value);
        codecOut.textContent = bytesToBase64(bytes);
      });
      this.container.querySelector('#dec-act-hex-dec')?.addEventListener('click', () => {
        try {
          const bytes = hexToBytes(codecIn.value);
          codecOut.textContent = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        } catch (e) {
          codecOut.textContent = 'Hex Decode Error: ' + e.message;
        }
      });
      this.container.querySelector('#dec-act-hex-enc')?.addEventListener('click', () => {
        const bytes = new TextEncoder().encode(codecIn.value);
        codecOut.textContent = Array.from(bytes)
          .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
          .join(' ');
      });
      this.container.querySelector('#dec-act-url-dec')?.addEventListener('click', () => {
        try {
          codecOut.textContent = decodeURIComponent(codecIn.value);
        } catch (e) {
          codecOut.textContent = 'URL Decode Error: ' + e.message;
        }
      });
      this.container.querySelector('#dec-act-jwt-dec')?.addEventListener('click', () => {
        try {
          const parts = codecIn.value.trim().split('.');
          if (parts.length < 2) throw new Error('Invalid JWT format (expected header.payload.signature)');
          const decodePart = (p) => {
            const b64 = p.replace(/-/g, '+').replace(/_/g, '/');
            return new TextDecoder('utf-8').decode(base64ToBytes(b64));
          };
          const header = JSON.stringify(JSON.parse(decodePart(parts[0])), null, 2);
          const payload = JSON.stringify(JSON.parse(decodePart(parts[1])), null, 2);
          codecOut.textContent = `=== JWT HEADER ===\n${header}\n\n=== JWT PAYLOAD ===\n${payload}`;
        } catch (e) {
          codecOut.textContent = 'JWT Decode Error: ' + e.message;
        }
      });
    }
  }
}

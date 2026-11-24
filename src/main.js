import './styles.css';
import {
  detectFileCategory,
  getAvailableModes,
  getExtension,
  getTemplateContent
} from './utils/fileTypes.js';
import {
  saveWorkspaceFile,
  listWorkspaceFiles,
  deleteWorkspaceFile,
  downloadToDevice
} from './utils/storage.js';
import { CodeEditorController } from './editors/codeEditor.js';
import { CsvEditorController } from './editors/csvEditor.js';
import { PdfEditorController, createBlankPdfBytes } from './editors/pdfEditor.js';
import { renderPreview } from './editors/previewPane.js';
import { renderJavaViewer } from './editors/javaViewer.js';
import {
  askCodingAgent,
  buildCompleteAndroidAppProject,
  getSavedAiConfig,
  saveAiConfig
} from './editors/aiAgent.js';
import { buildProjectZipBytes } from './utils/zipExport.js';

// State
let activeFile = {
  name: 'welcome.html',
  content: getTemplateContent('html'),
  isBinary: false
};
let currentMode = 'code';
let isDarkTheme = true;

// DOM Elements
const elFilename = document.getElementById('current-filename');
const elBadge = document.getElementById('current-badge');
const modeTabs = document.querySelectorAll('.mode-tab');
const panes = {
  code: document.getElementById('view-code'),
  preview: document.getElementById('view-preview'),
  java: document.getElementById('view-java'),
  table: document.getElementById('view-table'),
  pdf: document.getElementById('view-pdf')
};
const previewFrame = document.getElementById('preview-frame');
const nativeFileInput = document.getElementById('native-file-input');
const toastEl = document.getElementById('toast');

// Toast helper
let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2800);
}

// Controllers
const codeEditor = new CodeEditorController(panes.code, async (newText) => {
  if (!activeFile.isBinary) {
    activeFile.content = newText;
    await saveWorkspaceFile(activeFile);
  }
});

const csvEditor = new CsvEditorController(
  document.getElementById('csv-grid-wrap'),
  async (newCsvText) => {
    activeFile.content = newCsvText;
    codeEditor.setDocument(newCsvText, activeFile.name);
    await saveWorkspaceFile(activeFile);
  }
);

const pdfTapCoordsEl = document.getElementById('pdf-tap-coords');
const pdfSelectedBar = document.getElementById('pdf-selected-bar');
const pdfSelectedTextEl = document.getElementById('pdf-selected-text');
let pendingExistingPdfText = '';

const pdfEditor = new PdfEditorController(
  document.getElementById('pdf-canvas'),
  document.getElementById('pdf-page-info'),
  async (updatedBytes) => {
    activeFile.content = updatedBytes;
    await saveWorkspaceFile(activeFile);
    showToast('PDF updated');
  },
  ({ text, x, y, width, height, fontSize, isExistingText, openModal }) => {
    if (pdfTapCoordsEl) {
      pdfTapCoordsEl.textContent = `X=${x}, Y=${y}`;
    }
    const tx = document.getElementById('pdf-text-x');
    const ty = document.getElementById('pdf-text-y');
    const tw = document.getElementById('pdf-cover-w');
    const th = document.getElementById('pdf-cover-h');
    const ts = document.getElementById('pdf-text-size');
    const ix = document.getElementById('pdf-img-x');
    const iy = document.getElementById('pdf-img-y');
    if (tx) tx.value = x;
    if (ty) ty.value = y;
    if (tw && width) tw.value = width;
    if (th && height) th.value = height;
    if (ts && fontSize) ts.value = fontSize;
    if (ix) ix.value = x;
    if (iy) iy.value = y;

    if (isExistingText && text) {
      pendingExistingPdfText = text;
      if (pdfSelectedBar && pdfSelectedTextEl) {
        pdfSelectedTextEl.textContent = `Text: "${text}"`;
        pdfSelectedBar.classList.remove('hidden');
      }
      if (openModal) {
        document.getElementById('pdf-text-input').value = text;
        document.getElementById('modal-pdf-text').classList.remove('hidden');
      }
    } else {
      pendingExistingPdfText = '';
      if (pdfSelectedBar) pdfSelectedBar.classList.add('hidden');
    }
  }
);

document.getElementById('pdf-boxes-toggle')?.addEventListener('click', () => {
  const shown = pdfEditor.toggleTextBoxesOverlay();
  showToast(shown ? 'Detected PDF text boxes shown' : 'Detected PDF text boxes hidden');
});

document.getElementById('btn-pdf-edit-selected')?.addEventListener('click', () => {
  document.getElementById('pdf-text-input').value = pendingExistingPdfText || '';
  document.getElementById('pdf-text-x').value = pdfEditor.selectedX;
  document.getElementById('pdf-text-y').value = pdfEditor.selectedY;
  document.getElementById('pdf-cover-w').value = pdfEditor.selectedWidth;
  document.getElementById('pdf-cover-h').value = pdfEditor.selectedHeight;
  document.getElementById('modal-pdf-text').classList.remove('hidden');
});

function switchMode(mode) {
  currentMode = mode;
  modeTabs.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  Object.entries(panes).forEach(([key, el]) => {
    el.classList.toggle('active', key === mode);
  });

  const category = detectFileCategory(activeFile.name);
  if (mode === 'preview') {
    renderPreview(previewFrame, codeEditor.getValue(), category, activeFile.name);
  } else if (mode === 'java') {
    renderJavaViewer(document.getElementById('java-viewer-wrap'), codeEditor.getValue());
  } else if (mode === 'table') {
    csvEditor.load(codeEditor.getValue(), getExtension(activeFile.name) === 'tsv');
  } else if (mode === 'code' && category === 'csv') {
    // Already synced on edits
  }
}

async function openFileRecord(record) {
  activeFile = record;
  elFilename.textContent = record.name;
  elBadge.textContent = getExtension(record.name).toUpperCase();

  const modes = getAvailableModes(record.name);
  modeTabs.forEach((btn) => {
    btn.classList.toggle('hidden', !modes.includes(btn.dataset.mode));
  });

  if (record.isBinary || detectFileCategory(record.name) === 'pdf') {
    switchMode('pdf');
    await pdfEditor.loadBytes(record.content);
  } else {
    codeEditor.setDocument(record.content, record.name);
    if (modes.includes('table')) {
      switchMode('table');
    } else {
      switchMode('code');
    }
  }

  await saveWorkspaceFile(activeFile);
  await refreshFileDrawer();
}

async function refreshFileDrawer() {
  const listEl = document.getElementById('file-list');
  const files = await listWorkspaceFiles();
  listEl.innerHTML = '';

  files.forEach((f) => {
    const li = document.createElement('li');
    li.className = `file-item ${f.name === activeFile.name ? 'active' : ''}`;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'file-item-name';
    nameSpan.textContent = f.name;
    li.appendChild(nameSpan);

    const delBtn = document.createElement('button');
    delBtn.className = 'icon-btn sm';
    delBtn.textContent = '🗑';
    delBtn.title = 'Remove from workspace';
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await deleteWorkspaceFile(f.name);
      await refreshFileDrawer();
      showToast(`Removed ${f.name}`);
    });
    li.appendChild(delBtn);

    li.addEventListener('click', async () => {
      await openFileRecord(f);
      document.getElementById('file-drawer').classList.add('hidden');
    });

    listEl.appendChild(li);
  });
}

// Mode tab clicks
modeTabs.forEach((btn) => {
  btn.addEventListener('click', () => switchMode(btn.dataset.mode));
});

// Drawer controls
document.getElementById('btn-drawer').addEventListener('click', async () => {
  await refreshFileDrawer();
  document.getElementById('file-drawer').classList.remove('hidden');
});
document.getElementById('btn-drawer-close').addEventListener('click', () => {
  document.getElementById('file-drawer').classList.add('hidden');
});
document.getElementById('drawer-backdrop').addEventListener('click', () => {
  document.getElementById('file-drawer').classList.add('hidden');
});

// Open file from device storage
document.getElementById('btn-open-file').addEventListener('click', () => {
  nativeFileInput.value = '';
  nativeFileInput.click();
});

nativeFileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  const isPdf = getExtension(file.name) === 'pdf';
  if (isPdf) {
    const buf = await file.arrayBuffer();
    await openFileRecord({
      name: file.name,
      content: new Uint8Array(buf),
      isBinary: true
    });
  } else {
    const text = await file.text();
    await openFileRecord({
      name: file.name,
      content: text,
      isBinary: false
    });
  }
  showToast(`Opened ${file.name}`);
});

// Save / Download to device storage
document.getElementById('btn-download').addEventListener('click', async () => {
  const content = activeFile.isBinary ? activeFile.content : codeEditor.getValue();
  const res = await downloadToDevice(activeFile.name, content, activeFile.isBinary);
  showToast(res.message);
});

// New File Modal
const newModal = document.getElementById('modal-new-file');
const newNameInput = document.getElementById('new-file-name');
const newTemplateSelect = document.getElementById('new-file-template');

document.getElementById('btn-new-file').addEventListener('click', () => {
  newNameInput.value = '';
  newModal.classList.remove('hidden');
});

document.getElementById('btn-new-cancel').addEventListener('click', () => {
  newModal.classList.add('hidden');
});

document.getElementById('btn-new-confirm').addEventListener('click', async () => {
  const tpl = newTemplateSelect.value;
  let name = newNameInput.value.trim();
  if (!name) {
    name = `untitled.${tpl}`;
  } else if (!name.includes('.')) {
    name = `${name}.${tpl}`;
  }

  newModal.classList.add('hidden');

  if (getExtension(name) === 'pdf') {
    const pdfBytes = await createBlankPdfBytes();
    await openFileRecord({ name, content: pdfBytes, isBinary: true });
  } else {
    const content = getTemplateContent(tpl);
    await openFileRecord({ name, content, isBinary: false });
    switchMode('code'); // Immediately open Code View for new files
  }
  showToast(`Created ${name}`);
});

// Find & Replace
const findBar = document.getElementById('find-bar');
const findInput = document.getElementById('find-input');
const replaceInput = document.getElementById('replace-input');

document.getElementById('btn-find').addEventListener('click', () => {
  findBar.classList.toggle('hidden');
  if (!findBar.classList.contains('hidden')) findInput.focus();
});
document.getElementById('btn-find-close').addEventListener('click', () => {
  findBar.classList.add('hidden');
});
document.getElementById('btn-find-next').addEventListener('click', () => {
  if (!codeEditor.findNext(findInput.value)) showToast('No match found');
});
document.getElementById('btn-replace-one').addEventListener('click', () => {
  codeEditor.replaceOne(findInput.value, replaceInput.value);
});
document.getElementById('btn-replace-all').addEventListener('click', () => {
  const count = codeEditor.replaceAll(findInput.value, replaceInput.value);
  showToast(`Replaced ${count} occurrence(s)`);
});

// Copy Full Code / Text to Clipboard
async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      // Fall back to execCommand below
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch (_) {
    copied = false;
  }
  ta.remove();
  return copied;
}

const btnCopyCode = document.getElementById('btn-copy-code');
btnCopyCode.addEventListener('click', async () => {
  if (activeFile.isBinary) {
    showToast('Binary PDF cannot be copied as text');
    return;
  }
  const fullText = codeEditor.getValue();
  if (!fullText) {
    showToast('Nothing to copy — file is empty');
    return;
  }
  const ok = await copyTextToClipboard(fullText);
  if (ok) {
    const orig = btnCopyCode.textContent;
    btnCopyCode.textContent = '✓ Copied';
    showToast(`Copied all ${fullText.length} characters to clipboard`);
    setTimeout(() => {
      btnCopyCode.textContent = orig;
    }, 1600);
  } else {
    showToast('Failed to copy to clipboard');
  }
});

// Word Wrap & Theme
document.getElementById('btn-wrap').addEventListener('click', () => {
  const wrapped = codeEditor.toggleWrap();
  showToast(wrapped ? 'Word wrap ON' : 'Word wrap OFF');
});
document.getElementById('btn-theme').addEventListener('click', () => {
  isDarkTheme = !isDarkTheme;
  document.body.classList.toggle('light-theme', !isDarkTheme);
  codeEditor.toggleTheme(isDarkTheme);
});

// CSV Toolbar
document.getElementById('csv-add-row').addEventListener('click', () => csvEditor.addRow());
document.getElementById('csv-add-col').addEventListener('click', () => csvEditor.addColumn());
document.getElementById('csv-del-row').addEventListener('click', () => csvEditor.deleteLastRow());
document.getElementById('csv-filter').addEventListener('input', (e) => csvEditor.setFilter(e.target.value));

// PDF Inline Line Editor, Pinch Zoom & Local Storage Save
const pdfTapCoordsEl = document.getElementById('pdf-tap-coords');
const pdfInlineBar = document.getElementById('pdf-inline-line-bar');
const pdfInlineInput = document.getElementById('pdf-inline-line-input');

let currentEditingLineMeta = null;

const pdfEditor = new PdfEditorController(
  document.getElementById('pdf-canvas'),
  document.getElementById('pdf-page-info'),
  async (updatedBytes) => {
    activeFile.content = updatedBytes;
    await saveWorkspaceFile(activeFile);
    showToast('PDF updated in workspace');
  },
  ({ line, box }) => {
    currentEditingLineMeta = line ? { ...line } : null;
    if (pdfTapCoordsEl && line) {
      pdfTapCoordsEl.textContent = `X=${Math.round(line.xPt)}, Y=${Math.round(line.yPt)}`;
    }
    if (pdfInlineBar && pdfInlineInput) {
      pdfInlineInput.value = line ? line.text || '' : '';
      pdfInlineBar.classList.remove('hidden');
      setTimeout(() => pdfInlineInput.focus(), 40);
    }
    const tx = document.getElementById('pdf-text-x');
    const ty = document.getElementById('pdf-text-y');
    const tw = document.getElementById('pdf-cover-w');
    const th = document.getElementById('pdf-cover-h');
    const ts = document.getElementById('pdf-text-size');
    const ix = document.getElementById('pdf-img-x');
    const iy = document.getElementById('pdf-img-y');
    if (line) {
      if (tx) tx.value = Math.round(line.xPt);
      if (ty) ty.value = Math.round(line.yPt);
      if (tw) tw.value = Math.max(40, Math.round(line.widthPt + 8));
      if (th) th.value = Math.max(16, Math.round(line.heightPt + 4));
      if (ts) ts.value = Math.max(9, Math.min(44, Math.round(line.fontSizePt || 14)));
      if (ix) ix.value = Math.round(line.xPt);
      if (iy) iy.value = Math.round(line.yPt);
    }
    void box;
  }
);

document.getElementById('pdf-prev').addEventListener('click', () => {
  pdfInlineBar?.classList.add('hidden');
  pdfEditor.prevPage();
});
document.getElementById('pdf-next').addEventListener('click', () => {
  pdfInlineBar?.classList.add('hidden');
  pdfEditor.nextPage();
});
document.getElementById('pdf-zoom-in').addEventListener('click', () => pdfEditor.zoomIn());
document.getElementById('pdf-zoom-out').addEventListener('click', () => pdfEditor.zoomOut());
document.getElementById('pdf-rotate').addEventListener('click', () => pdfEditor.rotateCurrentPage());
document.getElementById('pdf-new-blank').addEventListener('click', () => pdfEditor.addBlankPage());
document.getElementById('pdf-del-page').addEventListener('click', async () => {
  const ok = await pdfEditor.deleteCurrentPage();
  if (!ok) showToast('Cannot delete the only page');
});

document.getElementById('pdf-boxes-toggle')?.addEventListener('click', () => {
  const shown = pdfEditor.toggleLineGuides();
  showToast(shown ? 'PDF line guides shown' : 'PDF line guides hidden');
});

document.getElementById('pdf-add-text').addEventListener('click', () => {
  pdfEditor.openLineEditorAt(pdfEditor.activeLine || null);
});

async function applyInlineLineEdit() {
  const updatedText = pdfInlineInput ? pdfInlineInput.value : '';
  const meta = currentEditingLineMeta || {
    xPt: pdfEditor.selectedX,
    yPt: pdfEditor.selectedY,
    widthPt: pdfEditor.selectedWidth,
    heightPt: pdfEditor.selectedHeight,
    fontSizePt: pdfEditor.selectedFontSize
  };
  pdfInlineBar?.classList.add('hidden');
  try {
    await pdfEditor.commitLineEdit({
      text: updatedText,
      x: meta.xPt,
      y: meta.yPt,
      width: meta.widthPt,
      height: meta.heightPt,
      fontSize: meta.fontSizePt,
      color: '#0f172a'
    });
    currentEditingLineMeta = null;
    showToast('Line updated — tap Save to export to storage');
  } catch (err) {
    showToast('Line edit error: ' + (err && err.message ? err.message : 'Failed'));
  }
}

document.getElementById('btn-pdf-inline-ok')?.addEventListener('click', applyInlineLineEdit);
pdfInlineInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    applyInlineLineEdit();
  }
});
document.getElementById('btn-pdf-inline-cancel')?.addEventListener('click', () => {
  currentEditingLineMeta = null;
  pdfInlineBar?.classList.add('hidden');
});

document.getElementById('btn-pdf-quick-save')?.addEventListener('click', async () => {
  const content = activeFile.isBinary ? activeFile.content : codeEditor.getValue();
  const res = await downloadToDevice(activeFile.name, content, activeFile.isBinary);
  showToast(res.message || 'Saved PDF to local storage');
});

const pdfTextModal = document.getElementById('modal-pdf-text');
const pdfTextCoverCheck = document.getElementById('pdf-text-cover');
const pdfCoverDims = document.getElementById('pdf-cover-dims');

pdfTextCoverCheck?.addEventListener('change', () => {
  pdfCoverDims?.classList.toggle('hidden', !pdfTextCoverCheck.checked);
});

document.getElementById('btn-pdf-text-cancel')?.addEventListener('click', () => {
  pdfTextModal?.classList.add('hidden');
});
document.getElementById('btn-pdf-text-apply')?.addEventListener('click', async () => {
  const text = document.getElementById('pdf-text-input').value.trim();
  const x = document.getElementById('pdf-text-x').value;
  const y = document.getElementById('pdf-text-y').value;
  const size = document.getElementById('pdf-text-size').value;
  const color = document.getElementById('pdf-text-color').value;
  const coverWidth = document.getElementById('pdf-cover-w').value;
  const coverHeight = document.getElementById('pdf-cover-h').value;
  pdfTextModal?.classList.add('hidden');
  if (text) {
    try {
      await pdfEditor.commitLineEdit({ text, x, y, width: coverWidth, height: coverHeight, fontSize: size, color });
    } catch (err) {
      showToast('PDF edit error: ' + (err && err.message ? err.message : 'Failed'));
    }
  }
});

// PDF Insert Image Modal
const pdfImgModal = document.getElementById('modal-pdf-image');
const pdfImgFileInput = document.getElementById('pdf-image-file');

document.getElementById('pdf-add-image')?.addEventListener('click', () => {
  if (pdfImgFileInput) pdfImgFileInput.value = '';
  const ix = document.getElementById('pdf-img-x');
  const iy = document.getElementById('pdf-img-y');
  if (ix) ix.value = pdfEditor.selectedX;
  if (iy) iy.value = pdfEditor.selectedY;
  pdfImgModal?.classList.remove('hidden');
});
document.getElementById('btn-pdf-img-cancel')?.addEventListener('click', () => {
  pdfImgModal?.classList.add('hidden');
});
document.getElementById('btn-pdf-img-apply')?.addEventListener('click', async () => {
  const file = pdfImgFileInput?.files && pdfImgFileInput.files[0];
  if (!file) {
    showToast('Please select an image first');
    return;
  }
  const x = document.getElementById('pdf-img-x').value;
  const y = document.getElementById('pdf-img-y').value;
  const width = document.getElementById('pdf-img-w').value;
  pdfImgModal?.classList.add('hidden');
  try {
    const buf = await file.arrayBuffer();
    await pdfEditor.addImageToCurrentPage({
      imageBytes: new Uint8Array(buf),
      mimeType: file.type,
      x,
      y,
      width
    });
  } catch (err) {
    showToast('Image insert error: ' + (err && err.message ? err.message : 'Failed'));
  }
});

// PDF Freehand Draw / Signature Mode
const btnPdfDrawToggle = document.getElementById('pdf-draw-toggle');
const btnPdfDrawCommit = document.getElementById('pdf-draw-commit');

btnPdfDrawToggle?.addEventListener('click', async () => {
  const nextState = !pdfEditor.drawMode;
  pdfEditor.setDrawMode(nextState, '#ef4444');
  btnPdfDrawToggle.classList.toggle('primary', nextState);
  btnPdfDrawCommit?.classList.toggle('hidden', !nextState);
  if (nextState) {
    showToast('Draw mode ON - draw on PDF, then tap Apply Ink');
  } else {
    await pdfEditor.renderPage();
    showToast('Draw mode OFF');
  }
});

btnPdfDrawCommit?.addEventListener('click', async () => {
  const saved = await pdfEditor.commitDrawingsToPdf();
  pdfEditor.setDrawMode(false);
  btnPdfDrawToggle?.classList.remove('primary');
  btnPdfDrawCommit.classList.add('hidden');
  if (saved) {
    showToast('Ink saved permanently to PDF');
  }
});

// AI Coding Agent Controller
const aiModal = document.getElementById('modal-ai-agent');
const aiSettingsBox = document.getElementById('ai-settings-box');
const aiApiKeyInput = document.getElementById('ai-api-key');
const aiModelSelect = document.getElementById('ai-model-select');
const aiLangSelect = document.getElementById('ai-lang-select');
const aiActionSelect = document.getElementById('ai-action-select');
const aiPromptInput = document.getElementById('ai-prompt-input');
const btnAiRun = document.getElementById('btn-ai-run');
const aiResultBox = document.getElementById('ai-result-box');
const aiExplanation = document.getElementById('ai-explanation');
const aiCodeContainer = document.getElementById('ai-code-container');
const aiCodeOutput = document.getElementById('ai-code-output');

let lastAiGeneratedCode = '';
let lastAiSuggestedExt = 'txt';

document.getElementById('btn-ai-agent').addEventListener('click', () => {
  const cfg = getSavedAiConfig();
  aiApiKeyInput.value = cfg.apiKey;
  aiModelSelect.value = cfg.model;
  aiModal.classList.remove('hidden');
  aiPromptInput.focus();
});

document.getElementById('btn-ai-close').addEventListener('click', () => {
  aiModal.classList.add('hidden');
});

document.getElementById('btn-ai-settings-toggle').addEventListener('click', () => {
  aiSettingsBox.classList.toggle('hidden');
});

document.getElementById('btn-ai-save-key').addEventListener('click', () => {
  saveAiConfig({
    apiKey: aiApiKeyInput.value,
    model: aiModelSelect.value
  });
  aiSettingsBox.classList.add('hidden');
  showToast(aiApiKeyInput.value.trim() ? 'Gemini API key saved!' : 'Switched to Offline AI mode');
});

btnAiRun.addEventListener('click', async () => {
  const prompt = aiPromptInput.value.trim();
  const action = aiActionSelect.value;
  if (!prompt && action === 'generate') {
    showToast('Please enter what code you want to generate');
    return;
  }

  btnAiRun.disabled = true;
  btnAiRun.textContent = '⏳ Thinking & Writing Code...';
  try {
    const res = await askCodingAgent({
      prompt,
      action,
      language: aiLangSelect.value,
      currentCode: activeFile.isBinary ? '' : codeEditor.getValue(),
      filename: activeFile.name
    });

    lastAiGeneratedCode = res.code || '';
    lastAiSuggestedExt = res.suggestedExt || 'txt';

    aiResultBox.classList.remove('hidden');
    aiExplanation.textContent = res.explanation || '';

    if (lastAiGeneratedCode) {
      aiCodeContainer.classList.remove('hidden');
      aiCodeOutput.textContent = lastAiGeneratedCode;
      updateAiMiniEmulator(lastAiGeneratedCode, lastAiSuggestedExt);
    } else {
      aiCodeContainer.classList.add('hidden');
    }
  } catch (err) {
    showToast(err.message || 'AI Agent error');
  } finally {
    btnAiRun.disabled = false;
    btnAiRun.textContent = 'Generate Code with AI';
  }
});

document.getElementById('btn-ai-insert').addEventListener('click', () => {
  if (!lastAiGeneratedCode) return;
  if (activeFile.isBinary) {
    showToast('Cannot insert code into a binary PDF');
    return;
  }
  switchMode('code');
  codeEditor.insertAtCursor('\n' + lastAiGeneratedCode + '\n');
  aiModal.classList.add('hidden');
  showToast('Inserted AI code at cursor');
});

document.getElementById('btn-ai-replace').addEventListener('click', async () => {
  if (!lastAiGeneratedCode) return;
  if (activeFile.isBinary) {
    showToast('Cannot replace binary PDF with text');
    return;
  }
  switchMode('code');
  codeEditor.setDocument(lastAiGeneratedCode, activeFile.name);
  activeFile.content = lastAiGeneratedCode;
  await saveWorkspaceFile(activeFile);
  aiModal.classList.add('hidden');
  showToast(`Replaced ${activeFile.name} with AI code`);
});

document.getElementById('btn-ai-newfile').addEventListener('click', async () => {
  if (!lastAiGeneratedCode) return;
  const newName = `ai_generated_${Date.now().toString().slice(-4)}.${lastAiSuggestedExt}`;
  await openFileRecord({
    name: newName,
    content: lastAiGeneratedCode,
    isBinary: false
  });
  switchMode('code');
  aiModal.classList.add('hidden');
  showToast(`Created & opened ${newName}`);
});

document.getElementById('btn-ai-copy').addEventListener('click', async () => {
  if (!lastAiGeneratedCode) return;
  const ok = await copyTextToClipboard(lastAiGeneratedCode);
  showToast(ok ? 'AI code copied to clipboard' : 'Copy failed');
});


const aiMiniEmulator = document.getElementById('ai-mini-emulator');
const aiEmuTitle = document.getElementById('ai-emu-title');
const aiEmuFrame = document.getElementById('ai-emu-frame');

function escapeForHtmlPre(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function updateAiMiniEmulator(code, ext) {
  if (!aiEmuFrame || !code) return;
  const cleanExt = (ext || 'txt').toLowerCase();
  if (cleanExt === 'html' || cleanExt === 'htm' || cleanExt === 'svg') {
    aiEmuTitle.textContent = 'Mini Live Screen • HTML/UI Preview';
    aiEmuFrame.srcdoc = code;
  } else if (cleanExt === 'css') {
    aiEmuTitle.textContent = 'Mini Live Screen • CSS Style Preview';
    aiEmuFrame.srcdoc =
      '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
      code +
      '</style></head><body><div class="container"><h3>CSS Live Preview</h3><p>Sample UI element styled with your CSS.</p><button class="btn-primary">Action Button</button></div></body></html>';
  } else {
    aiEmuTitle.textContent = 'Mini Live Screen • ' + cleanExt.toUpperCase() + ' Runner';
    const runnerScript =
      cleanExt === 'js' || cleanExt === 'mjs' || cleanExt === 'jsx'
        ? '<script>try { ' +
          code.replace(/<\/script>/gi, '<\/script>') +
          ' } catch (e) { console.error(e); }</script>'
        : '';
    aiEmuFrame.srcdoc =
      '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
      'body{margin:0;padding:10px;background:#090d16;color:#cbd5e1;font-family:ui-monospace,monospace;font-size:11px;}' +
      '.hdr{color:#60a5fa;font-weight:700;margin-bottom:6px;font-size:10px;text-transform:uppercase;}' +
      'pre{margin:0;white-space:pre-wrap;word-break:break-word;}' +
      '.log{color:#34d399;margin-top:6px;border-top:1px solid #1e293b;padding-top:6px;}' +
      '</style></head><body>' +
      '<div class="hdr">Simulated Output (' +
      cleanExt +
      ')</div>' +
      '<pre>' +
      escapeForHtmlPre(code) +
      '</pre>' +
      '<div id="emu-console" class="log"></div>' +
      '<script>(function(){var box=document.getElementById("emu-console");var orig=console.log;console.log=function(){var msg=Array.prototype.slice.call(arguments).join(" ");var d=document.createElement("div");d.textContent="> "+msg;box.appendChild(d);if(orig)orig.apply(console,arguments);};window.onerror=function(m){var d=document.createElement("div");d.style.color="#f87171";d.textContent="Error: "+m;box.appendChild(d);};})();</script>' +
      runnerScript +
      '</body></html>';
  }
}

document.getElementById('btn-ai-toggle-emu').addEventListener('click', () => {
  aiMiniEmulator.classList.toggle('hidden');
  if (!aiMiniEmulator.classList.contains('hidden') && lastAiGeneratedCode) {
    updateAiMiniEmulator(lastAiGeneratedCode, lastAiSuggestedExt);
  }
});

document.getElementById('btn-ai-emu-refresh').addEventListener('click', () => {
  if (lastAiGeneratedCode) {
    updateAiMiniEmulator(lastAiGeneratedCode, lastAiSuggestedExt);
    showToast('Mini screen reloaded');
  }
});


// AI Studio Tabs (Android App Builder vs Code Assistant)
const aiStudioTabs = document.querySelectorAll('.ai-studio-tab');
const panelAppBuilder = document.getElementById('ai-panel-appbuilder');
const panelCodeAssist = document.getElementById('ai-panel-code');

aiStudioTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.aiTab;
    aiStudioTabs.forEach((t) => t.classList.toggle('active', t === tab));
    panelAppBuilder.classList.toggle('hidden', target !== 'appbuilder');
    panelCodeAssist.classList.toggle('hidden', target !== 'code');
  });
});

// Android Studio Complete App Builder Controller
const abAppName = document.getElementById('ab-app-name');
const abPkgName = document.getElementById('ab-pkg-name');
const abLangSelect = document.getElementById('ab-lang-select');
const abDescInput = document.getElementById('ab-desc-input');
const btnAbGenerate = document.getElementById('btn-ab-generate');
const abResultBox = document.getElementById('ab-result-box');
const abSummary = document.getElementById('ab-summary');
const abEmuTitle = document.getElementById('ab-emu-title');
const abEmuFrame = document.getElementById('ab-emu-frame');
const abFileList = document.getElementById('ab-file-list');

let lastBuiltAndroidProject = null;

btnAbGenerate.addEventListener('click', async () => {
  const appName = abAppName.value.trim() || 'My Android App';
  const pkgName = abPkgName.value.trim() || 'com.omnifile.myapp';
  const appLanguage = abLangSelect.value;
  const description = abDescInput.value.trim() || 'Complete Android Studio mobile app';

  btnAbGenerate.disabled = true;
  btnAbGenerate.textContent = '⏳ Building Android Studio Project...';

  try {
    const project = await buildCompleteAndroidAppProject({
      appName,
      packageName: pkgName,
      appLanguage,
      description
    });
    lastBuiltAndroidProject = project;

    abResultBox.classList.remove('hidden');
    abSummary.textContent = project.summary;
    abEmuTitle.textContent = `Android Emulator • ${project.appName} (${project.language})`;
    if (project.previewHtml) {
      abEmuFrame.srcdoc = project.previewHtml;
    }

    abFileList.innerHTML = '';
    project.files.forEach((fileObj) => {
      const btn = document.createElement('button');
      btn.className = 'ab-file-chip';
      btn.textContent = fileObj.path;
      btn.title = 'Open in Editor';
      btn.addEventListener('click', async () => {
        const shortName = fileObj.path.split('/').pop() || fileObj.path;
        await openFileRecord({
          name: shortName,
          content: fileObj.content,
          isBinary: false
        });
        aiModal.classList.add('hidden');
        showToast(`Opened ${fileObj.path}`);
      });
      abFileList.appendChild(btn);
    });

    showToast(`Built ${project.files.length}-file Android Studio project!`);
  } catch (err) {
    showToast(err.message || 'Failed to generate Android project');
  } finally {
    btnAbGenerate.disabled = false;
    btnAbGenerate.textContent = '🚀 Build Complete Android Studio App';
  }
});

document.getElementById('btn-ab-download-zip').addEventListener('click', async () => {
  if (!lastBuiltAndroidProject || !lastBuiltAndroidProject.files?.length) return;
  const zipBytes = buildProjectZipBytes(lastBuiltAndroidProject.files);
  const slug = lastBuiltAndroidProject.appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'android-app';
  const zipName = `${slug}-android-studio.zip`;
  const res = await downloadToDevice(zipName, zipBytes, true);
  showToast(res.message || `Exported ${zipName}`);
});

document.getElementById('btn-ab-load-workspace').addEventListener('click', async () => {
  if (!lastBuiltAndroidProject || !lastBuiltAndroidProject.files?.length) return;
  let mainRecord = null;
  for (const f of lastBuiltAndroidProject.files) {
    const shortName = f.path.split('/').pop() || f.path;
    const rec = { name: shortName, content: f.content, isBinary: false };
    await saveWorkspaceFile(rec);
    if (shortName.startsWith('MainActivity.')) {
      mainRecord = rec;
    }
  }
  const target = mainRecord || {
    name: lastBuiltAndroidProject.files[0].path.split('/').pop(),
    content: lastBuiltAndroidProject.files[0].content,
    isBinary: false
  };
  await openFileRecord(target);
  aiModal.classList.add('hidden');
  showToast(`Loaded ${lastBuiltAndroidProject.files.length} Android project files into workspace`);
});


// Top-right Three-Dot Menu (New, Open, Save)
const btnMoreMenu = document.getElementById('btn-more-menu');
const moreMenuDropdown = document.getElementById('more-menu-dropdown');

if (btnMoreMenu && moreMenuDropdown) {
  btnMoreMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = moreMenuDropdown.classList.toggle('hidden');
    btnMoreMenu.setAttribute('aria-expanded', String(!isHidden));
  });

  moreMenuDropdown.addEventListener('click', (e) => {
    const actionBtn = e.target.closest('button');
    if (actionBtn) {
      moreMenuDropdown.classList.add('hidden');
      btnMoreMenu.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('click', (e) => {
    if (!moreMenuDropdown.classList.contains('hidden')) {
      if (!moreMenuDropdown.contains(e.target) && !btnMoreMenu.contains(e.target)) {
        moreMenuDropdown.classList.add('hidden');
        btnMoreMenu.setAttribute('aria-expanded', 'false');
      }
    }
  });
}

// Boot app
(async function init() {
  const saved = await listWorkspaceFiles();
  if (saved.length > 0) {
    await openFileRecord(saved[0]);
  } else {
    await openFileRecord(activeFile);
  }
})();

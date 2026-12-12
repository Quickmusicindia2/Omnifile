import './styles.css';
import {
  detectFileCategory,
  getAvailableModes,
  getExtension,
  getTemplateContent,
  isBinaryExtension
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
import {
  WorkflowPaneController,
  getGitHubWorkflowConfig
} from './editors/workflowPane.js';
import { UniversalDecoderController } from './editors/decoderPane.js';
import { isAndroidBinaryXml, decodeAndroidBinaryXmlToText } from './utils/universalDecoder.js';
import { buildDebugProjectArchiveBytes } from './utils/apkBuilder.js';
import { installSharedFileWatcher } from './utils/incomingShare.js';
import { buildKotlinMultiplatformProject } from './utils/kmpProject.js';

// State
let activeFile = {
  name: 'welcome.html',
  content: getTemplateContent('html'),
  isBinary: false
};
let currentMode = 'code';
let isDarkTheme = true;
let currentProjectName = 'OmniFile Studio Project';

// DOM Elements
const elFilename = document.getElementById('current-filename');
const elBadge = document.getElementById('current-badge');
const modeTabs = document.querySelectorAll('.mode-tab');
const panes = {
  code: document.getElementById('view-code'),
  preview: document.getElementById('view-preview'),
  decoder: document.getElementById('view-decoder'),
  workflow: document.getElementById('view-workflow'),
  java: document.getElementById('view-java'),
  table: document.getElementById('view-table'),
  pdf: document.getElementById('view-pdf')
};
const previewFrame = document.getElementById('preview-frame');
const nativeFileInput = document.getElementById('native-file-input');
const toastEl = document.getElementById('toast');

// Inline SVG icon helper (uses the sprite defined in index.html)
function svgIcon(name, cls = 'ic sm') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

// Toast helper — optional icon name + kind ('err' | 'info')
let toastTimer = null;
function showToast(msg, icon = 'check', kind = '') {
  if (!toastEl) return;
  const iconSpan = document.createElement('span');
  iconSpan.className = 'toast-ic' + (kind ? ' ' + kind : '');
  iconSpan.innerHTML = svgIcon(icon);
  const textSpan = document.createElement('span');
  textSpan.textContent = msg;
  toastEl.replaceChildren(iconSpan, textSpan);
  toastEl.classList.remove('hidden');
  toastEl.style.animation = 'none';
  void toastEl.offsetWidth;
  toastEl.style.animation = '';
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

const workflowPane = new WorkflowPaneController(
  document.getElementById('workflow-pane-wrap'),
  {
    onOpenFile: async (wfFile) => {
      const allSaved = await listWorkspaceFiles();
      const matched = allSaved.find((x) => x.name === wfFile.name);
      await openFileRecord(
        matched || {
          name: wfFile.name,
          content: wfFile.content || '',
          isBinary: false
        }
      );
      switchMode('code');
      showToast(`Opened ${wfFile.name} in Code Space`);
    },
    onSaveFile: async (wfFile) => {
      const allSaved = await listWorkspaceFiles();
      const matched = allSaved.find((x) => x.name === wfFile.name);
      const dataToSave = matched ? matched.content : wfFile.content || '';
      const isBin = Boolean(matched && matched.isBinary);
      const res = await downloadToDevice(wfFile.name, dataToSave, isBin);
      showToast(res.message || `Saved ${wfFile.name}`);
    },
    onRunDebugApk: async (wfFiles) => {
      await runDebugApkWorkflow(wfFiles);
    }
  }
);

async function syncWorkspaceIntoWorkflow(titleOverride = '') {
  if (titleOverride) currentProjectName = titleOverride;
  const saved = await listWorkspaceFiles();
  const mapped = saved.map((f) => ({
    path: f.name,
    name: f.name,
    content: f.isBinary ? '[Binary PDF Data]' : (f.content || ''),
    status: 'In Workspace'
  }));
  workflowPane.setProjectFiles(currentProjectName, mapped);
}

async function runDebugApkWorkflow(wfFiles = []) {
  workflowPane.setBuildingState(true, 'Starting Debug APK build workflow...');
  try {
    const saved = await listWorkspaceFiles();
    const projectFiles = saved
      .filter((f) => !f.isBinary)
      .map((f) => ({
        path: f.name,
        content: f.content || ''
      }));

    if (projectFiles.length === 0 && Array.isArray(wfFiles) && wfFiles.length > 0) {
      for (const item of wfFiles) {
        projectFiles.push({ path: item.path || item.name, content: item.content || '' });
      }
    }

    const ghCfg = getGitHubWorkflowConfig();
    if (ghCfg.repo && ghCfg.token) {
      workflowPane.addLog(`Triggering GitHub Actions (${ghCfg.repo} / ${ghCfg.workflowFile})...`);
      const dispatchUrl = `https://api.github.com/repos/${ghCfg.repo}/actions/workflows/${encodeURIComponent(ghCfg.workflowFile)}/dispatches`;
      const resp = await fetch(dispatchUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ghCfg.token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ref: 'main',
          inputs: { build_type: 'debug' }
        })
      });
      if (resp.ok || resp.status === 204) {
        workflowPane.addLog('GitHub Actions debug APK workflow dispatched successfully.');
      } else {
        workflowPane.addLog(`GitHub dispatch returned ${resp.status}; building local debug APK package...`);
      }
    }

    const slug =
      (currentProjectName || 'omnifile-app')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'omnifile-app';
    const apkFileName = `${slug}-debug-project.zip`;
    const pkgGuess = `com.omnifile.${slug.replace(/-/g, '')}`;

    workflowPane.addLog(`Packaging debug APK (${apkFileName}) with ${projectFiles.length} source file(s)...`);
    const built = buildDebugProjectArchiveBytes({
      appName: currentProjectName,
      packageName: pkgGuess,
      files: projectFiles
    });

    const saveRes = await downloadToDevice(apkFileName, built.bytes, true);
    const checksumHex = built.checksum.toString(16).toUpperCase().padStart(8, '0');

    workflowPane.setLastBundleResult({
      fileName: apkFileName,
      checksumHex,
      location: saveRes.message || 'Saved to local storage'
    });
    showToast(`Saved project ZIP: ${apkFileName}`);
  } catch (err) {
    workflowPane.setBuildingState(false, 'Debug APK build error: ' + (err && err.message ? err.message : 'Failed'));
    showToast('Debug APK build failed');
  }
}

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


const universalDecoder = new UniversalDecoderController(
  document.getElementById('decoder-pane-wrap'),
  {
    onOpenExtractedEntry: async (entryName, rawBytes) => {
      const cat = detectFileCategory(entryName);
      if (cat === 'pdf' || isBinaryExtension(entryName)) {
        await openFileRecord({ name: entryName, content: rawBytes, isBinary: true });
      } else {
        const text = new TextDecoder('utf-8', { fatal: false }).decode(rawBytes);
        await openFileRecord({ name: entryName, content: text, isBinary: false });
      }
      showToast(`Extracted & opened ${entryName}`);
    },
    onSendToCodeSpace: async (newName, decodedText) => {
      await openFileRecord({ name: newName, content: decodedText, isBinary: false });
      switchMode('code');
      showToast(`Opened decoded output in Code Space`);
    },
    onSaveDecodedText: async (saveName, decodedText) => {
      const res = await downloadToDevice(saveName, decodedText, false);
      showToast(res.message || `Saved ${saveName}`);
    },
    onToast: (msg) => showToast(msg)
  }
);

function switchMode(mode) {
  currentMode = mode;
  modeTabs.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  Object.entries(panes).forEach(([key, el]) => {
    if (el) el.classList.toggle('active', key === mode);
  });

  const category = detectFileCategory(activeFile.name);
  if (mode === 'preview') {
    renderPreview(previewFrame, codeEditor.getValue(), category, activeFile.name);
  } else if (mode === 'java') {
    renderJavaViewer(document.getElementById('java-viewer-wrap'), codeEditor.getValue());
  } else if (mode === 'table') {
    csvEditor.load(codeEditor.getValue(), getExtension(activeFile.name) === 'tsv');
  } else if (mode === 'decoder') {
    universalDecoder.loadFile(
      activeFile.name,
      activeFile.isBinary ? activeFile.content : codeEditor.getValue(),
      Boolean(activeFile.isBinary)
    );
  } else if (mode === 'workflow') {
    workflowPane.render();
  }
}

async function openFileRecord(record) {
  if (!record || !record.name) return;
  activeFile = record;
  if (elFilename) elFilename.textContent = record.name;
  if (elBadge) elBadge.textContent = getExtension(record.name).toUpperCase();

  const modes = getAvailableModes(record.name);
  modeTabs.forEach((btn) => {
    btn.classList.toggle('hidden', !modes.includes(btn.dataset.mode));
  });

  const cat = detectFileCategory(record.name);
  if (cat === 'pdf') {
    switchMode('pdf');
    await pdfEditor.loadBytes(record.content);
  } else if (record.isBinary || cat === 'binary') {
    const binBytes = record.content instanceof Uint8Array
      ? record.content
      : new TextEncoder().encode(String(record.content || ''));
    activeFile.isBinary = true;
    activeFile.content = binBytes;
    await universalDecoder.loadFile(record.name, binBytes, true);
    codeEditor.setDocument(universalDecoder.getBestDecodedOutput(), `${record.name}.decoded.txt`);
    switchMode('decoder');
  } else {
    const fileContent =
      typeof record.content === 'string' && record.content.length > 0
        ? record.content
        : getTemplateContent(getExtension(record.name));
    activeFile.content = fileContent;
    codeEditor.setDocument(fileContent, record.name);
    if (modes.includes('table')) {
      switchMode('table');
    } else {
      switchMode('code');
    }
  }

  await saveWorkspaceFile(activeFile);
  await refreshFileDrawer();
  await syncWorkspaceIntoWorkflow();
}

async function refreshFileDrawer() {
  const listEl = document.getElementById('file-list');
  if (!listEl) return;
  const files = await listWorkspaceFiles();
  listEl.innerHTML = '';

  if (files.length === 0) {
    const emptyLi = document.createElement('li');
    emptyLi.className = 'drawer-empty';
    emptyLi.innerHTML =
      svgIcon('folder', 'ic lg') +
      '<div><strong>No saved files yet</strong>Use the menu to create a new file or open one from your device.</div>';
    listEl.appendChild(emptyLi);
  }

  files.forEach((f) => {
    const li = document.createElement('li');
    li.className = `file-item ${f.name === activeFile.name ? 'active' : ''}`;

    const iconSpan = document.createElement('span');
    iconSpan.className = 'file-item-ic';
    iconSpan.innerHTML = svgIcon('file-text');
    li.appendChild(iconSpan);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'file-item-name';
    nameSpan.textContent = f.name;
    li.appendChild(nameSpan);

    const delBtn = document.createElement('button');
    delBtn.className = 'icon-btn sm';
    delBtn.innerHTML = svgIcon('trash');
    delBtn.setAttribute('aria-label', 'Remove file');
    delBtn.title = 'Remove from workspace';
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await deleteWorkspaceFile(f.name);
      await refreshFileDrawer();
      await syncWorkspaceIntoWorkflow();
      showToast(`Removed ${f.name}`);
    });
    li.appendChild(delBtn);

    li.addEventListener('click', async () => {
      await openFileRecord(f);
      document.getElementById('file-drawer')?.classList.add('hidden');
    });

    listEl.appendChild(li);
  });
}

// Mode tab clicks
modeTabs.forEach((btn) => {
  btn.addEventListener('click', () => switchMode(btn.dataset.mode));
});

// Drawer controls
document.getElementById('btn-drawer')?.addEventListener('click', async () => {
  await refreshFileDrawer();
  document.getElementById('file-drawer')?.classList.remove('hidden');
});
document.getElementById('btn-drawer-close')?.addEventListener('click', () => {
  document.getElementById('file-drawer')?.classList.add('hidden');
});
document.getElementById('drawer-backdrop')?.addEventListener('click', () => {
  document.getElementById('file-drawer')?.classList.add('hidden');
});

// Open file from device storage
document.getElementById('btn-open-file')?.addEventListener('click', () => {
  if (!nativeFileInput) return;
  nativeFileInput.value = '';
  nativeFileInput.click();
});

nativeFileInput?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  const buf = await file.arrayBuffer();
  const rawU8 = new Uint8Array(buf);
  const treatAsBinary = isBinaryExtension(file.name) || detectFileCategory(file.name) === 'pdf';
  if (isAndroidBinaryXml(rawU8)) {
    const decodedXml = decodeAndroidBinaryXmlToText(rawU8);
    await openFileRecord({
      name: file.name,
      content: decodedXml,
      isBinary: false
    });
    switchMode('code');
  } else if (treatAsBinary) {
    await openFileRecord({
      name: file.name,
      content: rawU8,
      isBinary: true
    });
  } else {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(rawU8);
    await openFileRecord({
      name: file.name,
      content: text,
      isBinary: false
    });
  }
  showToast(`Opened ${file.name}`);
});

// Save / Download to device storage
document.getElementById('btn-download')?.addEventListener('click', async () => {
  const content = activeFile.isBinary ? activeFile.content : codeEditor.getValue();
  const res = await downloadToDevice(activeFile.name, content, activeFile.isBinary);
  showToast(res.message);
});

// New File Modal
const newModal = document.getElementById('modal-new-file');
const newNameInput = document.getElementById('new-file-name');
const newTemplateSelect = document.getElementById('new-file-template');

document.getElementById('btn-new-file')?.addEventListener('click', () => {
  if (newNameInput) newNameInput.value = '';
  newModal?.classList.remove('hidden');
});

document.getElementById('btn-new-cancel')?.addEventListener('click', () => {
  newModal?.classList.add('hidden');
});

document.getElementById('btn-new-confirm')?.addEventListener('click', async () => {
  const tpl = newTemplateSelect ? newTemplateSelect.value : 'txt';
  let name = newNameInput ? newNameInput.value.trim() : '';
  if (!name) {
    name = `untitled.${tpl}`;
  } else if (!name.includes('.')) {
    name = `${name}.${tpl}`;
  }

  newModal?.classList.add('hidden');

  if (getExtension(name) === 'pdf') {
    const pdfBytes = await createBlankPdfBytes();
    await openFileRecord({ name, content: pdfBytes, isBinary: true });
  } else {
    const content = getTemplateContent(tpl);
    await openFileRecord({ name, content, isBinary: false });
    switchMode('code');
  }
  showToast(`Created ${name}`);
});

// Find & Replace
const findBar = document.getElementById('find-bar');
const findInput = document.getElementById('find-input');
const replaceInput = document.getElementById('replace-input');

document.getElementById('btn-find')?.addEventListener('click', () => {
  findBar?.classList.toggle('hidden');
  if (findBar && !findBar.classList.contains('hidden')) findInput?.focus();
});
document.getElementById('btn-find-close')?.addEventListener('click', () => {
  findBar?.classList.add('hidden');
});
document.getElementById('btn-find-next')?.addEventListener('click', () => {
  if (!codeEditor.findNext(findInput?.value || '')) showToast('No match found');
});
document.getElementById('btn-replace-one')?.addEventListener('click', () => {
  codeEditor.replaceOne(findInput?.value || '', replaceInput?.value || '');
});
document.getElementById('btn-replace-all')?.addEventListener('click', () => {
  const count = codeEditor.replaceAll(findInput?.value || '', replaceInput?.value || '');
  showToast(`Replaced ${count} occurrence(s)`);
});

// Copy Full Code / Text to Clipboard
async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      // Fallback below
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
btnCopyCode?.addEventListener('click', async () => {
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
    const copyLabel = document.getElementById('copy-label');
    if (copyLabel) {
      copyLabel.textContent = 'Copied';
      showToast(`Copied all ${fullText.length} characters to clipboard`);
      setTimeout(() => {
        copyLabel.textContent = 'Copy';
      }, 1600);
    } else {
      showToast(`Copied all ${fullText.length} characters to clipboard`);
    }
  } else {
    showToast('Failed to copy to clipboard');
  }
});

// Word Wrap & Theme
document.getElementById('btn-wrap')?.addEventListener('click', (e) => {
  const wrapped = codeEditor.toggleWrap();
  e.currentTarget.classList.toggle('is-on', wrapped);
  showToast(wrapped ? 'Word wrap ON' : 'Word wrap OFF', 'wrap', 'info');
});
document.getElementById('btn-theme')?.addEventListener('click', () => {
  isDarkTheme = !isDarkTheme;
  document.body.classList.toggle('light-theme', !isDarkTheme);
  codeEditor.toggleTheme(isDarkTheme);
  const themeUse = document.querySelector('#btn-theme use');
  if (themeUse) {
    themeUse.setAttribute('href', isDarkTheme ? '#i-moon' : '#i-sun');
  }
  showToast(isDarkTheme ? 'Dark theme enabled' : 'Light theme enabled');
});

// CSV Toolbar
document.getElementById('csv-add-row')?.addEventListener('click', () => csvEditor.addRow());
document.getElementById('csv-add-col')?.addEventListener('click', () => csvEditor.addColumn());
document.getElementById('csv-del-row')?.addEventListener('click', () => csvEditor.deleteLastRow());
document.getElementById('csv-filter')?.addEventListener('input', (e) => csvEditor.setFilter(e.target.value));

// PDF Inline Line Editor, Pinch Zoom & Local Storage Save
document.getElementById('pdf-prev')?.addEventListener('click', () => {
  pdfInlineBar?.classList.add('hidden');
  pdfEditor.prevPage();
});
document.getElementById('pdf-next')?.addEventListener('click', () => {
  pdfInlineBar?.classList.add('hidden');
  pdfEditor.nextPage();
});
document.getElementById('pdf-zoom-in')?.addEventListener('click', () => pdfEditor.zoomIn());
document.getElementById('pdf-zoom-out')?.addEventListener('click', () => pdfEditor.zoomOut());
document.getElementById('pdf-rotate')?.addEventListener('click', () => pdfEditor.rotateCurrentPage());
document.getElementById('pdf-new-blank')?.addEventListener('click', () => pdfEditor.addBlankPage());
document.getElementById('pdf-del-page')?.addEventListener('click', async () => {
  const ok = await pdfEditor.deleteCurrentPage();
  if (!ok) showToast('Cannot delete the only page');
});

document.getElementById('pdf-boxes-toggle')?.addEventListener('click', () => {
  const shown = pdfEditor.toggleLineGuides();
  showToast(shown ? 'PDF line guides shown' : 'PDF line guides hidden');
});

document.getElementById('pdf-add-text')?.addEventListener('click', () => {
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
  const text = document.getElementById('pdf-text-input')?.value.trim() || '';
  const x = document.getElementById('pdf-text-x')?.value;
  const y = document.getElementById('pdf-text-y')?.value;
  const size = document.getElementById('pdf-text-size')?.value;
  const color = document.getElementById('pdf-text-color')?.value;
  const coverWidth = document.getElementById('pdf-cover-w')?.value;
  const coverHeight = document.getElementById('pdf-cover-h')?.value;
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
  const x = document.getElementById('pdf-img-x')?.value;
  const y = document.getElementById('pdf-img-y')?.value;
  const width = document.getElementById('pdf-img-w')?.value;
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

// AI Studio & Coding Agent Controller (writes directly into Code Space + populates Workflow pane)
const aiModal = document.getElementById('modal-ai-agent');
const aiSettingsBox = document.getElementById('ai-settings-box');
const aiApiKeyInput = document.getElementById('ai-api-key');
const aiModelSelect = document.getElementById('ai-model-select');
const aiLangSelect = document.getElementById('ai-lang-select');
const aiActionSelect = document.getElementById('ai-action-select');
const aiPromptInput = document.getElementById('ai-prompt-input');
const btnAiRun = document.getElementById('btn-ai-run');

document.getElementById('btn-ai-agent')?.addEventListener('click', () => {
  const cfg = getSavedAiConfig();
  if (aiApiKeyInput) aiApiKeyInput.value = cfg.apiKey;
  if (aiModelSelect) aiModelSelect.value = cfg.model;
  aiModal?.classList.remove('hidden');
  aiPromptInput?.focus();
});

document.getElementById('btn-ai-close')?.addEventListener('click', () => {
  aiModal?.classList.add('hidden');
});

document.getElementById('btn-ai-settings-toggle')?.addEventListener('click', () => {
  aiSettingsBox?.classList.toggle('hidden');
});

document.getElementById('btn-ai-save-key')?.addEventListener('click', () => {
  saveAiConfig({
    apiKey: aiApiKeyInput?.value || '',
    model: aiModelSelect?.value || 'gemini-2.5-flash'
  });
  aiSettingsBox?.classList.add('hidden');
  showToast((aiApiKeyInput?.value || '').trim() ? 'Gemini API key saved!' : 'Switched to Offline AI mode');
});

// Last AI result kept for the Insert / Replace / New File / Copy / Mini Screen actions
let lastAiResult = null;
const aiResultBox = document.getElementById('ai-result-box');
const aiExplanationEl = document.getElementById('ai-explanation');
const aiCodeContainer = document.getElementById('ai-code-container');
const aiCodeOutput = document.getElementById('ai-code-output');
const aiEmuWrap = document.getElementById('ai-emu-wrap');

// Save a multi-file generated project into the workspace and the workflow pane.
async function applyGeneratedProject(project) {
  if (!project || !Array.isArray(project.files) || !project.files.length) return;
  currentProjectName = project.appName || currentProjectName;

  const wfItems = [];
  let primaryRecord = null;
  for (const file of project.files) {
    const shortName = (file.path || 'file.txt').split('/').pop() || 'file.txt';
    const record = { name: shortName, content: file.content || '', isBinary: false };
    await saveWorkspaceFile(record);
    wfItems.push({
      path: file.path || shortName,
      name: shortName,
      content: file.content || '',
      status: 'Created'
    });
    if (shortName === 'App.kt' && !primaryRecord) primaryRecord = record;
  }

  workflowPane.setProjectFiles(currentProjectName, wfItems);
  await refreshFileDrawer();

  if (primaryRecord) {
    activeFile = primaryRecord;
    if (elFilename) elFilename.textContent = primaryRecord.name;
    if (elBadge) elBadge.textContent = getExtension(primaryRecord.name).toUpperCase();
    const modes = getAvailableModes(primaryRecord.name);
    modeTabs.forEach((btn) => btn.classList.toggle('hidden', !modes.includes(btn.dataset.mode)));
    codeEditor.setDocument(primaryRecord.content, primaryRecord.name);
  }

  showToast(
    `Saved ${wfItems.length} project files — Mini Screen for preview, Workflow → Run Debug APK for build`,
    'sparkles',
    'info'
  );
}

function showAiResult(code, explanation, ext, project = null) {
  lastAiResult = code
    ? { code, ext: ext || 'txt', explanation: explanation || '', project }
    : null;
  if (aiExplanationEl) aiExplanationEl.textContent = explanation || '';
  if (aiCodeOutput) aiCodeOutput.textContent = code || '';
  aiResultBox?.classList.remove('hidden');
  aiCodeContainer?.classList.toggle('hidden', !code);
  aiEmuWrap?.classList.add('hidden');
  document.getElementById('btn-ai-toggle-emu')?.classList.remove('is-on');
}

btnAiRun?.addEventListener('click', async () => {
  const prompt = aiPromptInput ? aiPromptInput.value.trim() : '';
  const action = aiActionSelect ? aiActionSelect.value : 'generate';
  if (!prompt && action === 'generate') {
    showToast('Please enter what code you want to generate', 'alert', 'err');
    return;
  }

  const aiRunLabel = document.getElementById('ai-run-label');
  btnAiRun.disabled = true;
  if (aiRunLabel) aiRunLabel.textContent = 'Generating…';
  try {
    const res = await askCodingAgent({
      prompt,
      action,
      language: aiLangSelect ? aiLangSelect.value : 'auto',
      currentCode: activeFile.isBinary ? '' : codeEditor.getValue(),
      filename: activeFile.name
    });

    if (res.code) {
      showAiResult(res.code, res.explanation, res.suggestedExt, res.project);
      if (res.project) {
        workflowPane.addLog(res.explanation || `Generated project: ${res.project.appName}`);
        await applyGeneratedProject(res.project);
      }
      workflowPane.addLog(`AI generated ${res.code.length} chars — awaiting Insert / Replace / New File.`);
      workflowPane.render();
      showToast('AI code ready — preview below, then Insert, Replace or New File', 'sparkles', 'info');
    } else if (res.explanation) {
      showAiResult('', res.explanation, '');
      workflowPane.addLog(`AI Note: ${res.explanation.slice(0, 120)}`);
      workflowPane.render();
    } else {
      showToast('AI returned nothing — try again', 'alert', 'err');
    }
  } catch (err) {
    showToast(err.message || 'AI Agent error', 'alert', 'err');
  } finally {
    btnAiRun.disabled = false;
    if (aiRunLabel) aiRunLabel.textContent = 'Generate Code with AI';
  }
});

// AI result actions: Insert at cursor / Replace file / New file / Copy / Mini Screen
function requireAiCode() {
  if (!lastAiResult || !lastAiResult.code) {
    showToast('Generate code first, then use these actions', 'alert', 'err');
    return null;
  }
  return lastAiResult;
}

document.getElementById('btn-ai-insert')?.addEventListener('click', async () => {
  const result = requireAiCode();
  if (!result) return;
  if (activeFile.isBinary) {
    showToast('Cannot insert into a binary file — use New File instead', 'alert', 'err');
    return;
  }
  codeEditor.insertAtCursor(result.code);
  activeFile.content = codeEditor.getValue();
  await saveWorkspaceFile(activeFile);
  aiModal?.classList.add('hidden');
  switchMode('code');
  showToast(`Inserted into ${activeFile.name} at cursor`);
  workflowPane.addLog(`AI code inserted into ${activeFile.name}.`);
  workflowPane.render();
});

document.getElementById('btn-ai-replace')?.addEventListener('click', async () => {
  const result = requireAiCode();
  if (!result) return;
  if (activeFile.isBinary) {
    showToast('Cannot replace a binary file — use New File instead', 'alert', 'err');
    return;
  }
  codeEditor.setDocument(result.code, activeFile.name);
  activeFile.content = result.code;
  await saveWorkspaceFile(activeFile);
  aiModal?.classList.add('hidden');
  switchMode('code');
  showToast(`Replaced ${activeFile.name} with AI code`);
  workflowPane.addLog(`AI code replaced ${activeFile.name}.`);
  workflowPane.render();
});

document.getElementById('btn-ai-newfile')?.addEventListener('click', async () => {
  const result = requireAiCode();
  if (!result) return;
  const outName = `ai_code_${Date.now().toString().slice(-4)}.${result.ext || 'txt'}`;
  await openFileRecord({ name: outName, content: result.code, isBinary: false });
  aiModal?.classList.add('hidden');
  switchMode('code');
  showToast(`Created ${outName} from AI code`);
  workflowPane.addLog(`AI code saved as new file ${outName}.`);
  workflowPane.render();
});

document.getElementById('btn-ai-copy')?.addEventListener('click', async () => {
  const result = requireAiCode();
  if (!result) return;
  const ok = await copyTextToClipboard(result.code);
  showToast(ok ? 'AI code copied to clipboard' : 'Failed to copy AI code', ok ? 'copy' : 'alert', ok ? '' : 'err');
});

document.getElementById('btn-ai-toggle-emu')?.addEventListener('click', () => {
  const result = requireAiCode();
  if (!result || !aiEmuWrap) return;
  const btn = document.getElementById('btn-ai-toggle-emu');
  if (!aiEmuWrap.classList.contains('hidden')) {
    aiEmuWrap.classList.add('hidden');
    btn?.classList.remove('is-on');
    return;
  }
  const previewName = result.project
    ? `${result.project.appName || 'App'} (Android + iOS)`
    : `ai_preview.${result.ext || 'txt'}`;
  aiEmuWrap.innerHTML =
    '<div class="ai-mini-emulator">' +
    '<div class="ai-emu-bar"><span class="ai-emu-dot"></span><span class="ai-emu-title"></span>' +
    svgIcon('smartphone') +
    '</div><iframe class="ai-emu-frame" sandbox="allow-scripts allow-same-origin" title="Mini Screen Preview"></iframe></div>';
  const titleEl = aiEmuWrap.querySelector('.ai-emu-title');
  if (titleEl) titleEl.textContent = previewName;
  const frame = aiEmuWrap.querySelector('.ai-emu-frame');
  if (frame) {
    if (result.project && result.project.previewHtml) {
      renderPreview(frame, result.project.previewHtml, 'html', previewName);
    } else {
      renderPreview(frame, result.code, detectFileCategory(previewName), previewName);
    }
  }
  aiEmuWrap.classList.remove('hidden');
  btn?.classList.add('is-on');
});

// AI Studio Tabs (Android App Builder vs Code Assistant)
const aiStudioTabs = document.querySelectorAll('.ai-studio-tab');
const panelAppBuilder = document.getElementById('ai-panel-appbuilder');
const panelCodeAssist = document.getElementById('ai-panel-code');

aiStudioTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.aiTab;
    aiStudioTabs.forEach((t) => t.classList.toggle('active', t === tab));
    panelAppBuilder?.classList.toggle('hidden', target !== 'appbuilder');
    panelCodeAssist?.classList.toggle('hidden', target !== 'code');
  });
});

// Android Studio Complete App Builder -> writes full project to Code Space & populates Workflow pane
const abAppName = document.getElementById('ab-app-name');
const abPkgName = document.getElementById('ab-pkg-name');
const abLangSelect = document.getElementById('ab-lang-select');
const abDescInput = document.getElementById('ab-desc-input');
const btnAbGenerate = document.getElementById('btn-ab-generate');

btnAbGenerate?.addEventListener('click', async () => {
  const appName = abAppName?.value.trim() || 'My Android App';
  const pkgName = abPkgName?.value.trim() || 'com.omnifile.myapp';
  const appLanguage = abLangSelect?.value || 'java';
  const description = abDescInput?.value.trim() || 'Complete Android Studio mobile app';

  const abGenerateLabel = document.getElementById('ab-generate-label');
  btnAbGenerate.disabled = true;
  if (abGenerateLabel) abGenerateLabel.textContent = 'Creating Project…';

  try {
    const project =
      appLanguage === 'kmp'
        ? buildKotlinMultiplatformProject({ appName, packageName: pkgName, description })
        : await buildCompleteAndroidAppProject({
            appName,
            packageName: pkgName,
            appLanguage,
            description
          });

    if (appLanguage === 'kmp') {
      await applyGeneratedProject(project);
      aiModal?.classList.add('hidden');
      switchMode('code');
      showToast(`Created ${project.files.length} Kotlin Multiplatform files — Mini Screen for preview`, 'sparkles', 'info');
      return;
    }

    currentProjectName = project.appName || appName;
    const wfItems = [];
    let primaryRecord = null;

    for (const f of project.files || []) {
      const shortName = (f.path || 'file.txt').split('/').pop() || 'file.txt';
      const rec = { name: shortName, content: f.content || '', isBinary: false };
      await saveWorkspaceFile(rec);
      wfItems.push({
        path: f.path || shortName,
        name: shortName,
        content: f.content || '',
        status: 'Created'
      });
      if (shortName.startsWith('MainActivity.')) {
        primaryRecord = rec;
      }
    }

    workflowPane.setProjectFiles(currentProjectName, wfItems);
    await refreshFileDrawer();

    const target = primaryRecord || (wfItems[0] ? { name: wfItems[0].name, content: wfItems[0].content, isBinary: false } : null);
    if (target) {
      activeFile = target;
      if (elFilename) elFilename.textContent = target.name;
      if (elBadge) elBadge.textContent = getExtension(target.name).toUpperCase();
      const modes = getAvailableModes(target.name);
      modeTabs.forEach((btn) => {
        btn.classList.toggle('hidden', !modes.includes(btn.dataset.mode));
      });
      codeEditor.setDocument(target.content, target.name);
      await saveWorkspaceFile(target);
    }

    aiModal?.classList.add('hidden');
    switchMode('code');
    showToast(`Created ${wfItems.length} files in Code Space & Workflow`);
  } catch (err) {
    showToast(err.message || 'Failed to generate Android project');
  } finally {
    btnAbGenerate.disabled = false;
    if (abGenerateLabel) abGenerateLabel.textContent = 'Build Complete Android Studio App';
    else btnAbGenerate.innerHTML = svgIcon('zap') + '<span>Build Complete Android Studio App</span>';
  }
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

// Files received through the Android share sheet are saved into the workspace,
// opened in the editor and shown in the file drawer.
async function handleSharedRecords(records) {
  for (const record of records) {
    await saveWorkspaceFile(record);
  }
  await refreshFileDrawer();
  await syncWorkspaceIntoWorkflow();
  await openFileRecord(records[records.length - 1]);
  showToast(
    `Saved ${records.length} file${records.length > 1 ? 's' : ''} to OmniFile`,
    'download'
  );
}

// Boot app
(async function init() {
  const saved = await listWorkspaceFiles();
  if (saved.length > 0) {
    await openFileRecord(saved[0]);
  } else {
    await openFileRecord(activeFile);
  }
  await syncWorkspaceIntoWorkflow();
  installSharedFileWatcher(handleSharedRecords);
})();

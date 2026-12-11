function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const GH_TOKEN_KEY = 'omnifile_gh_token';
const GH_REPO_KEY = 'omnifile_gh_repo';
const GH_WF_KEY = 'omnifile_gh_workflow_file';

export function getGitHubWorkflowConfig() {
  return {
    token: localStorage.getItem(GH_TOKEN_KEY) || '',
    repo: localStorage.getItem(GH_REPO_KEY) || '',
    workflowFile: localStorage.getItem(GH_WF_KEY) || 'build-apk.yml'
  };
}

export function saveGitHubWorkflowConfig({ token, repo, workflowFile }) {
  localStorage.setItem(GH_TOKEN_KEY, (token || '').trim());
  localStorage.setItem(GH_REPO_KEY, (repo || '').trim());
  localStorage.setItem(GH_WF_KEY, (workflowFile || 'build-apk.yml').trim() || 'build-apk.yml');
}

export class WorkflowPaneController {
  constructor(container, { onOpenFile, onSaveFile, onRunDebugApk }) {
    this.container = container;
    this.onOpenFile = onOpenFile;
    this.onSaveFile = onSaveFile;
    this.onRunDebugApk = onRunDebugApk;

    this.projectTitle = 'Workspace Project';
    this.files = [];
    this.logs = ['Workflow pane ready. Use GitHub Actions to compile an installable Android APK, or export the project ZIP.'];
    this.isBuilding = false;
    this.lastBundleInfo = null;
    this.showConfig = false;
  }

  setProjectFiles(title, fileList) {
    this.projectTitle = title || 'Workspace Project';
    this.files = (fileList || []).map((f) => {
      const fullPath = f.path || f.name;
      const shortName = fullPath.split('/').pop() || fullPath;
      return {
        path: fullPath,
        name: shortName,
        content: f.content || '',
        status: f.status || 'Created'
      };
    });
    this.addLog(`Loaded ${this.files.length} file(s) for "${this.projectTitle}".`);
    this.render();
  }

  addLog(msg) {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    this.logs.push(`[${time}] ${msg}`);
    if (this.logs.length > 40) this.logs.shift();
  }

  setBuildingState(building, statusMsg = '') {
    this.isBuilding = building;
    if (statusMsg) this.addLog(statusMsg);
    this.render();
  }

  setLastBundleResult(info) {
    this.lastBundleInfo = info;
    this.isBuilding = false;
    this.addLog(`Exported project bundle: ${info.fileName}`);
    this.render();
  }

  render() {
    if (!this.container) return;
    const cfg = getGitHubWorkflowConfig();

    const filesHtml = this.files.length
      ? this.files
          .map(
            (f, idx) => `
          <div class="wf-file-row">
            <div class="wf-file-info">
              <span class="wf-file-path">${escHtml(f.path)}</span>
              <span class="wf-file-status">${escHtml(f.status || 'Created')}</span>
            </div>
            <div class="wf-file-actions">
              <button class="pill-btn sm wf-btn-open" data-idx="${idx}">Open</button>
              <button class="pill-btn sm primary wf-btn-save" data-idx="${idx}">Save</button>
            </div>
          </div>`
          )
          .join('')
      : `<div class="wf-empty"><span class="ic lg" style="color:var(--muted);display:block;margin:8px auto;"><use href="#i-workflow"/></span><strong style="display:block;margin-top:6px;text-align:center">No workflow files yet</strong><div class="wf-sub" style="text-align:center">Use <strong>AI Studio</strong> to build an app or open/create files in Code Space.</div></div>`;

    const logsHtml = this.logs.map((l) => `<div class="wf-log-line">${escHtml(l)}</div>`).join('');

    this.container.innerHTML = `
      <div class="wf-wrap">
        <div class="wf-top-card">
          <div class="wf-title-row">
            <div>
              <h4 class="wf-title"><svg class="ic sm"><use href="#i-workflow"/></svg>APK Build & Project Workflow</h4>
              <div class="wf-sub">Project: <strong>${escHtml(this.projectTitle)}</strong> • Files: <strong>${this.files.length}</strong></div>
              <div class="wf-sub">Installable APKs are compiled by Android SDK/Gradle (GitHub Actions). Phone export saves a <strong>.zip</strong> source package.</div>
            </div>
            <div class="wf-top-btns">
              <button id="wf-toggle-gh" class="icon-btn sm" title="GitHub Actions Settings" aria-label="Settings"><svg class="ic sm"><use href="#i-sliders"/></svg></button>
              <button id="wf-btn-build-apk" class="pill-btn sm primary" ${this.isBuilding ? 'disabled' : ''}>
                ${this.isBuilding ? 'Working...' : 'Export Project ZIP / Trigger Build'}
              </button>
            </div>
          </div>

          <div id="wf-gh-box" class="wf-gh-box ${this.showConfig ? '' : 'hidden'}">
            <label>GitHub Repo (owner/repo)
              <input id="wf-gh-repo" type="text" value="${escHtml(cfg.repo)}" placeholder="e.g. Quickmusicindia2/Omnifile" />
            </label>
            <div class="row-2">
              <label>Workflow File
                <input id="wf-gh-file" type="text" value="${escHtml(cfg.workflowFile)}" placeholder="build-apk.yml" />
              </label>
              <label>GitHub PAT (Optional)
                <input id="wf-gh-token" type="password" value="${escHtml(cfg.token)}" placeholder="ghp_..." />
              </label>
            </div>
            <div class="modal-actions">
              <button id="wf-gh-save" class="pill-btn sm primary">Save Workflow Config</button>
            </div>
          </div>

          ${
            this.lastBundleInfo
              ? `<div class="wf-apk-banner">
                  <span><svg class="ic sm"><use href="#i-package"/></svg> <strong>${escHtml(this.lastBundleInfo.fileName)}</strong> (${escHtml(this.lastBundleInfo.location || 'Saved to Storage')})</span>
                </div>`
              : ''
          }
        </div>

        <div class="wf-section">
          <div class="wf-sec-head">Workflow Files (${this.files.length})</div>
          <div class="wf-file-list">${filesHtml}</div>
        </div>

        <div class="wf-section">
          <div class="wf-sec-head">Workflow Log</div>
          <div class="wf-log-box">${logsHtml}</div>
        </div>
      </div>
    `;

    this.container.querySelector('#wf-toggle-gh')?.addEventListener('click', () => {
      this.showConfig = !this.showConfig;
      this.render();
    });

    this.container.querySelector('#wf-gh-save')?.addEventListener('click', () => {
      const repoVal = this.container.querySelector('#wf-gh-repo')?.value || '';
      const fileVal = this.container.querySelector('#wf-gh-file')?.value || 'build-apk.yml';
      const tokenVal = this.container.querySelector('#wf-gh-token')?.value || '';
      saveGitHubWorkflowConfig({ repo: repoVal, workflowFile: fileVal, token: tokenVal });
      this.showConfig = false;
      this.addLog('Saved GitHub Actions workflow configuration.');
      this.render();
    });

    this.container.querySelector('#wf-btn-build-apk')?.addEventListener('click', () => {
      if (this.onRunDebugApk) this.onRunDebugApk(this.files);
    });

    this.container.querySelectorAll('.wf-btn-open').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const item = this.files[idx];
        if (item && this.onOpenFile) this.onOpenFile(item);
      });
    });

    this.container.querySelectorAll('.wf-btn-save').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const item = this.files[idx];
        if (item && this.onSaveFile) this.onSaveFile(item);
      });
    });
  }
}

import { getExtension } from '../utils/fileTypes.js';

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function markdownToHtml(md) {
  let html = esc(md);
  html = html
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/\n\n/g, '<br/><br/>');
  return html;
}

function checkBracketBalance(code) {
  const pairs = [
    ['{', '}', 'Braces {}'],
    ['(', ')', 'Parentheses ()'],
    ['[', ']', 'Brackets []']
  ];
  const warnings = [];
  for (const [openCh, closeCh, label] of pairs) {
    let bal = 0;
    for (let i = 0; i < code.length; i++) {
      if (code[i] === openCh) bal++;
      else if (code[i] === closeCh) bal--;
    }
    if (bal !== 0) {
      warnings.push(label + ' mismatch (delta ' + (bal > 0 ? '+' + bal : bal) + ')');
    }
  }
  return warnings;
}

function buildDiagnosticHtml({ title, ext, statusOk, statusText, details, previewBody, runJsCode = '' }) {
  const badgeBg = statusOk ? '#065f46' : '#7f1d1d';
  const badgeColor = statusOk ? '#6ee7b7' : '#fca5a5';
  const detailsHtml = (details || [])
    .map((d) => '<div class="diag-item">' + esc(d) + '</div>')
    .join('');

  const scriptHook = [
    '<script>(function(){',
    '  var logBox = document.getElementById("runtime-log");',
    '  var statusBadge = document.getElementById("status-badge");',
    '  function appendLog(msg, isErr){',
    '    if(!logBox) return;',
    '    var row = document.createElement("div");',
    '    row.className = isErr ? "log-err" : "log-ok";',
    '    row.textContent = (isErr ? "✖ " : "▸ ") + String(msg);',
    '    logBox.appendChild(row);',
    '  }',
    '  var origLog = console.log; var origErr = console.error; var origWarn = console.warn;',
    '  console.log = function(){ var txt = Array.prototype.slice.call(arguments).join(" "); appendLog(txt, false); if(origLog) origLog.apply(console, arguments); };',
    '  console.warn = function(){ var txt = Array.prototype.slice.call(arguments).join(" "); appendLog("Warn: " + txt, false); if(origWarn) origWarn.apply(console, arguments); };',
    '  console.error = function(){ var txt = Array.prototype.slice.call(arguments).join(" "); appendLog(txt, true); if(statusBadge){ statusBadge.textContent = "Runtime Error"; statusBadge.style.background = "#7f1d1d"; statusBadge.style.color = "#fca5a5"; } if(origErr) origErr.apply(console, arguments); };',
    '  window.onerror = function(msg, src, line){ appendLog(msg + (line ? " (line " + line + ")" : ""), true); if(statusBadge){ statusBadge.textContent = "Runtime Error"; statusBadge.style.background = "#7f1d1d"; statusBadge.style.color = "#fca5a5"; } };',
    '})();</script>'
  ].join('');

  const userJsBlock = runJsCode
    ? '<script>try { ' + runJsCode.replace(/<\/script>/gi, '<\\/script>') + ' } catch (e) { console.error(e && e.message ? e.message : String(e)); }</script>'
    : '';

  return [
    '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<style>',
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif}',
    'body{margin:0;padding:14px;background:#0f172a;color:#f8fafc;font-size:13px;line-height:1.5}',
    '.top-card{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:12px;margin-bottom:12px}',
    '.top-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
    '.file-lbl{font-weight:700;font-size:14px}',
    '.status-badge{padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;background:' + badgeBg + ';color:' + badgeColor + '}',
    '.diag-list{margin-top:8px;display:flex;flex-direction:column;gap:4px}',
    '.diag-item{font-size:12px;color:#cbd5e1;background:#0f172a;padding:6px 8px;border-radius:7px;border:1px solid #1e293b}',
    '.section-box{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:12px;margin-bottom:12px}',
    '.sec-title{font-size:11px;font-weight:700;text-transform:uppercase;color:#94a3b8;margin-bottom:8px;letter-spacing:0.04em}',
    'pre.code-view{margin:0;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:#e2e8f0}',
    '#runtime-log{display:flex;flex-direction:column;gap:5px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}',
    '.log-ok{color:#34d399;background:#064e3b33;padding:5px 8px;border-radius:6px}',
    '.log-err{color:#fca5a5;background:#7f1d1d44;padding:5px 8px;border-radius:6px}',
    '</style></head><body>',
    '<div class="top-card">',
    '  <div class="top-row">',
    '    <span class="file-lbl">' + esc(title) + ' (.' + esc(ext) + ')</span>',
    '    <span id="status-badge" class="status-badge">' + esc(statusText) + '</span>',
    '  </div>',
    (detailsHtml ? '  <div class="diag-list">' + detailsHtml + '</div>' : ''),
    '</div>',
    (previewBody ? '<div class="section-box"><div class="sec-title">Preview Output</div>' + previewBody + '</div>' : ''),
    '<div class="section-box"><div class="sec-title">Execution & Health Check</div><div id="runtime-log"><div class="log-ok">▸ Preview & health check rendered</div></div></div>',
    scriptHook,
    userJsBlock,
    '</body></html>'
  ].join('');
}

export function renderPreview(iframe, content, category, filename = '') {
  const text = String(content || '');
  const ext = getExtension(filename || (category === 'html' ? 'html' : category === 'markdown' ? 'md' : category === 'css' ? 'css' : 'txt'));

  if (category === 'html' || ext === 'html' || ext === 'htm' || ext === 'svg') {
    iframe.srcdoc = text || '<body style="font-family:sans-serif;padding:16px;color:#64748b">Empty HTML/SVG file</body>';
    return;
  }

  if (category === 'markdown' || ext === 'md' || ext === 'markdown') {
    const mdBody = '<div style="background:#ffffff;color:#0f172a;padding:16px;border-radius:10px">' + markdownToHtml(text) + '</div>';
    iframe.srcdoc = buildDiagnosticHtml({
      title: filename || 'Markdown Preview',
      ext,
      statusOk: true,
      statusText: 'Markdown Ready',
      details: ['Lines: ' + text.split(/\r?\n/).length + ' • Characters: ' + text.length],
      previewBody: mdBody
    });
    return;
  }

  if (category === 'css' || ['css', 'scss', 'less'].includes(ext)) {
    const cssDemo = '<style>' + text + '</style><div class="container" style="background:#ffffff;color:#0f172a;border-radius:10px"><h4>CSS Live Component Preview</h4><p>Sample paragraph styled with your stylesheet.</p><button class="btn-primary">Sample Button</button></div>';
    const brackets = checkBracketBalance(text);
    iframe.srcdoc = buildDiagnosticHtml({
      title: filename || 'Stylesheet',
      ext,
      statusOk: brackets.length === 0,
      statusText: brackets.length === 0 ? 'CSS Looks Good' : 'Check Brackets',
      details: brackets.length ? brackets : ['Rules & braces balanced • Lines: ' + text.split(/\r?\n/).length],
      previewBody: cssDemo
    });
    return;
  }

  if (ext === 'json') {
    try {
      JSON.parse(text);
      iframe.srcdoc = buildDiagnosticHtml({
        title: filename || 'data.json',
        ext,
        statusOk: true,
        statusText: 'Valid JSON',
        details: ['JSON.parse() succeeded with 0 syntax errors'],
        previewBody: '<pre class="code-view">' + esc(text) + '</pre>'
      });
    } catch (err) {
      iframe.srcdoc = buildDiagnosticHtml({
        title: filename || 'data.json',
        ext,
        statusOk: false,
        statusText: 'Invalid JSON',
        details: ['JSON Parse Error: ' + (err && err.message ? err.message : String(err))],
        previewBody: '<pre class="code-view">' + esc(text) + '</pre>'
      });
    }
    return;
  }

  if (['js', 'mjs', 'cjs', 'jsx'].includes(ext)) {
    const brackets = checkBracketBalance(text);
    let syntaxOk = true;
    let syntaxMsg = 'JavaScript syntax is valid';
    try {
      new Function(text);
    } catch (err) {
      syntaxOk = false;
      syntaxMsg = 'Syntax Error: ' + (err && err.message ? err.message : String(err));
    }
    const details = [syntaxMsg, ...brackets, 'Lines: ' + text.split(/\r?\n/).length];
    iframe.srcdoc = buildDiagnosticHtml({
      title: filename || 'script.js',
      ext,
      statusOk: syntaxOk && brackets.length === 0,
      statusText: syntaxOk && brackets.length === 0 ? 'Working (JS Valid)' : 'Needs Fix',
      details,
      previewBody: '<pre class="code-view">' + esc(text) + '</pre>',
      runJsCode: syntaxOk ? text : ''
    });
    return;
  }

  const lines = text.split(/\r?\n/);
  const brackets = checkBracketBalance(text);
  const nonEmptyLines = lines.filter((l) => l.trim().length > 0).length;
  const ok = brackets.length === 0 && nonEmptyLines > 0;
  const details = [
    'Total Lines: ' + lines.length + ' • Non-empty Lines: ' + nonEmptyLines,
    brackets.length ? brackets.join(' | ') : 'Bracket & parenthesis structure balanced'
  ];

  iframe.srcdoc = buildDiagnosticHtml({
    title: filename || 'code.' + ext,
    ext,
    statusOk: ok,
    statusText: ok ? 'File Structure OK' : (nonEmptyLines === 0 ? 'Empty File' : 'Check Syntax'),
    details,
    previewBody: '<pre class="code-view">' + esc(text) + '</pre>'
  });
}

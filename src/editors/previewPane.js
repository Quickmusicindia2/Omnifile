function markdownToHtml(md) {
  let html = (md || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  html = html
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/\n\n/g, '<br/><br/>');

  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    body{font-family:system-ui,sans-serif;padding:18px;line-height:1.6;color:#0f172a;background:#fff}
    code{background:#f1f5f9;padding:2px 6px;border-radius:4px;font-family:monospace}
    li{margin-left:18px}
  </style></head><body>${html}</body></html>`;
}

export function renderPreview(iframe, content, category) {
  if (category === 'markdown') {
    iframe.srcdoc = markdownToHtml(content);
  } else {
    iframe.srcdoc = content || '';
  }
}

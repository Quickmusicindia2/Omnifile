function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function highlightJavaLine(line) {
  const escaped = escapeHtml(line);
  const commentIdx = escaped.indexOf('//');
  let codePart = escaped;
  let commentPart = '';

  if (commentIdx !== -1) {
    codePart = escaped.slice(0, commentIdx);
    commentPart = '<span class="jv-comment">' + escaped.slice(commentIdx) + '</span>';
  }

  codePart = codePart.replace(/(&quot;.*?&quot;|".*?")/g, '<span class="jv-str">$1</span>');

  const kwRegex = /\b(package|import|public|private|protected|static|final|abstract|class|interface|enum|extends|implements|void|int|long|double|float|boolean|char|byte|short|new|return|if|else|for|while|do|switch|case|default|try|catch|finally|throw|throws|this|super|null|true|false)\b/g;
  codePart = codePart.replace(kwRegex, '<span class="jv-kw">$1</span>');

  codePart = codePart.replace(/(@[A-Za-z_][A-Za-z0-9_]*)/g, '<span class="jv-ann">$1</span>');

  return codePart + commentPart;
}

export function renderJavaViewer(container, sourceCode) {
  const text = sourceCode || '';
  const lines = text.split(/\r?\n/);

  const pkgMatch = text.match(/^\s*package\s+([a-zA-Z0-9_.]+)\s*;/m);
  const pkgName = pkgMatch ? pkgMatch[1] : '(default package)';

  const imports = [];
  const types = [];
  const methods = [];

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const imp = line.match(/^\s*import\s+(?:static\s+)?([a-zA-Z0-9_.*]+)\s*;/);
    if (imp) imports.push({ name: imp[1], line: lineNum });

    const typeMatch = line.match(/\b(class|interface|enum)\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (typeMatch) {
      types.push({ kind: typeMatch[1], name: typeMatch[2], line: lineNum });
    }

    const methodMatch = line.match(
      /^\s*(?:public|private|protected)?\s*(?:static\s+)?(?:final\s+)?(?:synchronized\s+)?(?:<[^>]+>\s+)?([A-Za-z_][A-Za-z0-9_<>,\[\]\s]*)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)\s*(?:throws\s+[^{;]+)?\{/
    );
    if (methodMatch && !['if', 'for', 'while', 'switch', 'catch'].includes(methodMatch[2])) {
      methods.push({
        ret: methodMatch[1].trim(),
        name: methodMatch[2],
        params: methodMatch[3].trim(),
        line: lineNum
      });
    }
  });

  const typeButtons = types
    .map(
      (t) =>
        '<button class="jv-jump-btn type" data-line="' +
        t.line +
        '">' +
        escapeHtml(t.kind) +
        ' ' +
        escapeHtml(t.name) +
        ' <small>:' +
        t.line +
        '</small></button>'
    )
    .join('');

  const methodButtons = methods
    .map(
      (m) =>
        '<button class="jv-jump-btn method" data-line="' +
        m.line +
        '">' +
        escapeHtml(m.name) +
        '(' +
        escapeHtml(m.params) +
        ') <small>:' +
        m.line +
        '</small></button>'
    )
    .join('');

  const outlineSection =
    types.length || methods.length
      ? '<div class="jv-outline">' + typeButtons + methodButtons + '</div>'
      : '';

  const summaryHtml =
    '<div class="jv-header-card">' +
    '<div class="jv-meta-row">' +
    '<span class="jv-chip">Package: <strong>' +
    escapeHtml(pkgName) +
    '</strong></span>' +
    '<span class="jv-chip">Lines: <strong>' +
    lines.length +
    '</strong></span>' +
    '<span class="jv-chip">Imports: <strong>' +
    imports.length +
    '</strong></span>' +
    '<span class="jv-chip">Methods: <strong>' +
    methods.length +
    '</strong></span>' +
    '</div>' +
    outlineSection +
    '</div>';

  const codeRowsHtml = lines
    .map(
      (ln, idx) =>
        '<div class="jv-line" id="jv-line-' +
        (idx + 1) +
        '"><span class="jv-ln">' +
        (idx + 1) +
        '</span><span class="jv-code">' +
        (highlightJavaLine(ln) || ' ') +
        '</span></div>'
    )
    .join('');

  container.innerHTML = summaryHtml + '<div class="jv-code-box">' + codeRowsHtml + '</div>';

  container.querySelectorAll('.jv-jump-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = container.querySelector('#jv-line-' + btn.dataset.line);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('highlight');
        setTimeout(() => target.classList.remove('highlight'), 1400);
      }
    });
  });
}

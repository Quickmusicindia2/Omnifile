const BINARY_EXTENSIONS = new Set([
  'ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'pot', 'potx', 'odp',
  'doc', 'docx', 'docm', 'dot', 'dotx', 'odt', 'rtf',
  'xls', 'xlsx', 'xlsm', 'xlsb', 'ods',
  'apk', 'aab', 'dex', 'arsc', 'jar', 'war', 'ear',
  'zip', 'gz', 'tgz', '7z', 'rar', 'tar', 'bz2', 'xz',
  'epub', 'mobi', 'sqlite', 'sqlite3', 'db',
  'exe', 'dll', 'so', 'dylib', 'bin', 'dat', 'class', 'wasm',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'mp3', 'wav', 'ogg', 'flac', 'mp4', 'mkv', 'avi',
  'ttf', 'otf', 'woff', 'woff2'
]);

export function getExtension(filename = '') {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : 'txt';
}

export function isBinaryExtension(filename = '') {
  return BINARY_EXTENSIONS.has(getExtension(filename));
}

export function detectFileCategory(filename) {
  const ext = getExtension(filename);
  if (ext === 'pdf') return 'pdf';
  if (ext === 'csv' || ext === 'tsv') return 'csv';
  if (ext === 'java') return 'java';
  if (['html', 'htm', 'svg'].includes(ext)) return 'html';
  if (['md', 'markdown'].includes(ext)) return 'markdown';
  if (['css', 'scss', 'less'].includes(ext)) return 'css';
  if (isBinaryExtension(filename)) return 'binary';
  return 'code';
}

export function getAvailableModes(filename) {
  const cat = detectFileCategory(filename);
  if (cat === 'pdf') return ['pdf', 'decoder'];
  if (cat === 'binary') return ['decoder', 'code'];
  if (cat === 'csv') return ['table', 'code', 'preview', 'decoder', 'workflow'];
  if (cat === 'java') return ['code', 'java', 'preview', 'decoder', 'workflow'];
  return ['code', 'preview', 'decoder', 'workflow'];
}

export function getTemplateContent(type) {
  switch (type) {
    case 'html':
      return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>My Mobile Page</title>
  <style>
    body { font-family: sans-serif; padding: 20px; background: #f8fafc; color: #0f172a; }
    .card { background: #fff; padding: 16px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
  </style>
</head>
<body>
  <div class="card">
    <h1>Hello from OmniFile Studio!</h1>
    <p>Edit this HTML in Code View and tap Preview to see live changes.</p>
  </div>
</body>
</html>`;
    case 'css':
      return `/* Custom Mobile Stylesheet */
:root {
  --accent: #3b82f6;
  --bg: #ffffff;
}

body {
  margin: 0;
  font-family: system-ui, sans-serif;
  background: var(--bg);
}`;
    case 'js':
      return `// JavaScript / Mobile Script
function greet(name) {
  return \`Hello, \${name}!\`;
}

console.log(greet('Android 13+'));`;
    case 'csv':
      return `ID,Name,Category,Status\n1,Sample Item,General,Active\n2,Second Row,Code,Ready`;
    case 'json':
      return `{\n  "app": "OmniFile Studio",\n  "android": "13+",\n  "dist": true\n}`;
    case 'py':
      return `# Python Script\ndef main():\n    print("Hello from OmniFile Studio")\n\nif __name__ == "__main__":\n    main()`;
    case 'java':
      return `// Java Source File
package com.example.app;

public class Main {
    public static void main(String[] args) {
        System.out.println("Hello from OmniFile Java Editor!");
    }

    public static int add(int a, int b) {
        return a + b;
    }
}`;
    case 'kt':
      return `// Kotlin (Android)
package com.example.app

fun main() {
    println("Hello Android 13+")
}`;
    case 'md':
      return `# New Document\n\nWrite your **Markdown** notes here and switch to **Preview** anytime.\n\n- Item 1\n- Item 2`;
    default:
      return '';
  }
}

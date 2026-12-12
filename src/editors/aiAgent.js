import { getExtension } from '../utils/fileTypes.js';
import { applyOfflineInstruction, hasOfflineSession } from '../utils/offlineAppBuilder.js';

const NL = String.fromCharCode(10);
const STORAGE_KEY_API = 'omnifile_ai_gemini_key';
const STORAGE_KEY_MODEL = 'omnifile_ai_gemini_model';

export function getSavedAiConfig() {
  return {
    apiKey: localStorage.getItem(STORAGE_KEY_API) || '',
    model: localStorage.getItem(STORAGE_KEY_MODEL) || 'gemini-2.5-flash'
  };
}

export function saveAiConfig({ apiKey, model }) {
  localStorage.setItem(STORAGE_KEY_API, (apiKey || '').trim());
  localStorage.setItem(STORAGE_KEY_MODEL, (model || 'gemini-2.5-flash').trim());
}

function detectLangLabel(filename, overrideLang) {
  if (overrideLang && overrideLang !== 'auto') return overrideLang;
  const ext = getExtension(filename);
  const map = {
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'css',
    js: 'javascript',
    mjs: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    jsx: 'javascript',
    py: 'python',
    java: 'java',
    kt: 'kotlin',
    kts: 'kotlin',
    cpp: 'cpp',
    cc: 'cpp',
    c: 'c',
    sql: 'sql',
    json: 'json',
    xml: 'xml',
    md: 'markdown',
    sh: 'bash'
  };
  return map[ext] || 'javascript';
}

function getExtForLang(lang) {
  const map = {
    html: 'html',
    css: 'css',
    javascript: 'js',
    typescript: 'ts',
    python: 'py',
    java: 'java',
    kotlin: 'kt',
    cpp: 'cpp',
    c: 'c',
    sql: 'sql',
    json: 'json',
    xml: 'xml',
    markdown: 'md',
    bash: 'sh'
  };
  return map[lang] || 'txt';
}

function splitLines(text) {
  return String(text || '').replace(/\r\n/g, NL).split(NL);
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function promptHas(text, words) {
  return words.some((word) => text.includes(word));
}

// The offline agent cannot call an LLM. Instead of echoing the request into a
// placeholder page, it recognises common app ideas (Hinglish or English) and
// emits a small, working HTML app the user can actually preview and edit.
function buildVoiceChatApp() {
  return `<!DOCTYPE html>
<html lang="hi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Awaaz Voice Chat</title>
<style>
  * { box-sizing: border-box; }
  body { margin:0; height:100vh; display:flex; flex-direction:column; font-family:system-ui,sans-serif; background:#0f172a; color:#e2e8f0; }
  header { display:flex; align-items:center; gap:10px; padding:14px 16px; background:#1e293b; border-bottom:1px solid #334155; }
  header b { font-size:16px; }
  .dot { width:9px; height:9px; border-radius:50%; background:#22c55e; }
  #status { margin-left:auto; font-size:12px; color:#94a3b8; }
  #log { flex:1; overflow-y:auto; padding:16px; display:flex; flex-direction:column; gap:10px; }
  .bubble { max-width:82%; padding:10px 14px; border-radius:14px; font-size:14px; line-height:1.45; }
  .user { align-self:flex-end; background:#3b82f6; color:#fff; border-bottom-right-radius:4px; }
  .bot { align-self:flex-start; background:#334155; border-bottom-left-radius:4px; }
  footer { display:flex; gap:8px; align-items:center; padding:10px; background:#1e293b; border-top:1px solid #334155; }
  input { flex:1; min-width:0; padding:11px 14px; border-radius:22px; border:1px solid #475569; background:#0f172a; color:#f8fafc; font-size:14px; outline:none; }
  button { border:0; border-radius:22px; padding:11px 16px; background:#3b82f6; color:#fff; font-size:14px; font-weight:700; cursor:pointer; }
  #mic { min-width:52px; background:#6366f1; font-size:18px; }
  #mic.listening { background:#ef4444; animation:pulse 1s infinite; }
  @keyframes pulse { 50% { opacity:.55; } }
  .hint { padding:0 10px 10px; text-align:center; font-size:11px; color:#64748b; }
</style>
</head>
<body>
<header><span class="dot"></span><b>Awaaz Voice Chat</b><span id="status">Mic dabayein aur bolein</span></header>
<div id="log"></div>
<footer>
  <button id="mic" title="Bolne ke liye dabayein">MIC</button>
  <input id="text" placeholder="Ya likh kar bhejein..." />
  <button id="send">Bhejein</button>
</footer>
<div class="hint">Offline demo &middot; Gemini API key se aur smart replies</div>
<script>
(function () {
  var log = document.getElementById('log');
  var status = document.getElementById('status');
  var mic = document.getElementById('mic');
  var input = document.getElementById('text');

  function add(text, who) {
    var bubble = document.createElement('div');
    bubble.className = 'bubble ' + who;
    bubble.textContent = text;
    log.appendChild(bubble);
    log.scrollTop = log.scrollHeight;
  }

  function speak(text) {
    if (!('speechSynthesis' in window)) return;
    try {
      var utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'hi-IN';
      speechSynthesis.cancel();
      speechSynthesis.speak(utterance);
    } catch (err) {}
  }

  function reply(text) {
    var t = String(text || '').toLowerCase();
    if (/namaste|namaskar|hello|hi|hey/.test(t)) return 'Namaste! Main Awaaz Voice Chat hoon. Aap kya poochna chahte hain?';
    if (/kaise ho|how are you/.test(t)) return 'Main bilkul theek hoon, dhanyavaad! Aap apni baat karein.';
    if (/kitne baje|time|samay/.test(t)) return 'Abhi ' + new Date().toLocaleTimeString('hi-IN', { hour: '2-digit', minute: '2-digit' }) + ' baj rahe hain.';
    if (/dhanyavaad|shukriya|thank/.test(t)) return 'Koi baat nahi! Aur kuch poochhna hai?';
    if (/madad|help|kya kar/.test(t)) return 'Bas mic dabayein aur bolein — main aapki awaaz ko text banakar jawab dunga.';
    return 'Aapne kaha: ' + text + '. Main offline mode me hoon; Gemini API key add karne par smart jawab milega.';
  }

  function send(text) {
    text = String(text || '').trim();
    if (!text) return;
    add(text, 'user');
    input.value = '';
    var answer = reply(text);
    setTimeout(function () { add(answer, 'bot'); speak(answer); status.textContent = 'Mic dabayein aur bolein'; }, 350);
  }

  document.getElementById('send').addEventListener('click', function () { send(input.value); });
  input.addEventListener('keydown', function (event) { if (event.key === 'Enter') send(input.value); });

  var SpeechRecognitionClass = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognitionClass) {
    var recognition = new SpeechRecognitionClass();
    recognition.lang = 'hi-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onstart = function () { mic.classList.add('listening'); status.textContent = 'Sun raha hoon...'; };
    recognition.onresult = function (event) {
      var transcript = '';
      for (var i = 0; i < event.results.length; i++) transcript += event.results[i][0].transcript;
      if (event.results[event.results.length - 1].isFinal) {
        mic.classList.remove('listening');
        send(transcript);
      } else {
        input.value = transcript;
        status.textContent = transcript;
      }
    };
    recognition.onerror = function (event) { mic.classList.remove('listening'); status.textContent = 'Mic error: ' + event.error; };
    recognition.onend = function () { mic.classList.remove('listening'); };
    mic.addEventListener('click', function () { try { recognition.start(); } catch (err) { status.textContent = 'Mic already running'; } });
  } else {
    mic.addEventListener('click', function () { status.textContent = 'Speech API nahi mila — text se baat karein'; input.focus(); });
  }

  add('Namaste! Main Awaaz Voice Chat hoon. Mic dabayein ya niche likhein.', 'bot');
})();
</script>
</body>
</html>`;
}

function buildCalculatorApp() {
  return `<!DOCTYPE html>
<html lang="hi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Calculator</title>
<style>
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; font-family:system-ui,sans-serif; background:#0f172a; color:#f8fafc; }
  .calc { width:min(360px,94vw); background:#1e293b; padding:18px; border-radius:18px; box-shadow:0 12px 32px rgba(0,0,0,.35); }
  #screen { min-height:64px; padding:14px; margin-bottom:12px; border-radius:10px; background:#0f172a; font-size:28px; text-align:right; overflow-wrap:anywhere; }
  .keys { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; }
  button { padding:16px 0; border:0; border-radius:10px; background:#334155; color:#f8fafc; font-size:18px; cursor:pointer; }
  button.op { background:#3b82f6; }
  button.eq { background:#14b8a6; color:#042f2e; font-weight:800; }
</style>
</head>
<body>
<div class="calc">
  <div id="screen">0</div>
  <div class="keys">
    <button data-k="C">C</button><button data-k="DEL">DEL</button><button data-k="%" class="op">%</button><button data-k="/" class="op">/</button>
    <button data-k="7">7</button><button data-k="8">8</button><button data-k="9">9</button><button data-k="*" class="op">x</button>
    <button data-k="4">4</button><button data-k="5">5</button><button data-k="6">6</button><button data-k="-" class="op">-</button>
    <button data-k="1">1</button><button data-k="2">2</button><button data-k="3">3</button><button data-k="+" class="op">+</button>
    <button data-k="0">0</button><button data-k=".">.</button><button data-k="(">(</button><button data-k=")" class="eq">=</button>
  </div>
</div>
<script>
(function () {
  var screen = document.getElementById('screen');
  var expression = '';
  function render() { screen.textContent = expression || '0'; }
  var buttons = document.querySelectorAll('[data-k]');
  for (var i = 0; i < buttons.length; i++) {
    buttons[i].addEventListener('click', function () {
      var key = this.getAttribute('data-k');
      if (key === 'C') expression = '';
      else if (key === 'DEL') expression = expression.slice(0, -1);
      else if (key === ')') {
        try {
          if (!/^[0-9+\\-*/().% ]+$/.test(expression)) throw new Error('bad expression');
          expression = String(Function('return ' + expression)());
        } catch (err) {
          expression = 'Error';
          setTimeout(function () { expression = ''; render(); }, 700);
        }
      } else expression += key;
      render();
    });
  }
  render();
})();
</script>
</body>
</html>`;
}

function buildTodoApp() {
  return `<!DOCTYPE html>
<html lang="hi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>My Tasks</title>
<style>
  body { margin:0; min-height:100vh; font-family:system-ui,sans-serif; background:#0f172a; color:#e2e8f0; padding:20px; }
  .wrap { max-width:520px; margin:0 auto; }
  h1 { font-size:22px; margin:0 0 4px; }
  .sub { color:#94a3b8; font-size:13px; margin-bottom:18px; }
  .row { display:flex; gap:8px; margin-bottom:14px; }
  input { flex:1; min-width:0; padding:12px 14px; border-radius:10px; border:1px solid #475569; background:#1e293b; color:#f8fafc; outline:none; }
  button { border:0; border-radius:10px; padding:12px 18px; background:#3b82f6; color:#fff; font-weight:700; cursor:pointer; }
  ul { list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:8px; }
  li { display:flex; align-items:center; gap:10px; padding:12px 14px; border-radius:10px; background:#1e293b; }
  li.done span { text-decoration:line-through; color:#64748b; }
  span { flex:1; font-size:14px; }
  .del { background:#ef4444; padding:6px 10px; font-size:12px; }
</style>
</head>
<body>
<div class="wrap">
  <h1>My Tasks</h1>
  <div class="sub">Aapke tasks is device par save hote hain.</div>
  <div class="row"><input id="task" placeholder="Naya task likhein..." /><button id="add">Add</button></div>
  <ul id="list"></ul>
</div>
<script>
(function () {
  var KEY = 'omnifile_offline_tasks';
  var input = document.getElementById('task');
  var list = document.getElementById('list');
  var items = [];
  try { items = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (err) { items = []; }

  function save() { localStorage.setItem(KEY, JSON.stringify(items)); }
  function render() {
    list.innerHTML = '';
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var li = document.createElement('li');
      if (item.done) li.className = 'done';
      var label = document.createElement('span');
      label.textContent = item.text;
      label.onclick = (function (index) { return function () { items[index].done = !items[index].done; save(); render(); }; })(i);
      var del = document.createElement('button');
      del.className = 'del';
      del.textContent = 'Del';
      del.onclick = (function (index) { return function () { items.splice(index, 1); save(); render(); }; })(i);
      li.appendChild(label);
      li.appendChild(del);
      list.appendChild(li);
    }
  }
  function add() {
    var text = String(input.value || '').trim();
    if (!text) return;
    items.push({ text: text, done: false });
    input.value = '';
    save();
    render();
  }
  document.getElementById('add').addEventListener('click', add);
  input.addEventListener('keydown', function (event) { if (event.key === 'Enter') add(); });
  render();
})();
</script>
</body>
</html>`;
}

function buildGenericApp(prompt) {
  var brief = escapeHtml(String(prompt || '').slice(0, 160));
  return `<!DOCTYPE html>
<html lang="hi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>My App</title>
<style>
  body { margin:0; min-height:100vh; font-family:system-ui,sans-serif; background:#0f172a; color:#e2e8f0; padding:20px; }
  .wrap { max-width:560px; margin:0 auto; }
  header { background:#1e293b; padding:16px; border-radius:12px 12px 0 0; }
  h1 { font-size:20px; margin:0 0 6px; }
  .brief { margin:0; color:#94a3b8; font-size:13px; line-height:1.5; }
  main { background:#1e293b; border-top:1px solid #334155; padding:16px; border-radius:0 0 12px 12px; }
  .row { display:flex; gap:8px; margin-bottom:14px; }
  input { flex:1; min-width:0; padding:12px 14px; border-radius:10px; border:1px solid #475569; background:#0f172a; color:#f8fafc; outline:none; }
  button { border:0; border-radius:10px; padding:12px 18px; background:#3b82f6; color:#fff; font-weight:700; cursor:pointer; }
  ul { list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:8px; }
  li { padding:12px 14px; border-radius:10px; background:#0f172a; font-size:14px; overflow-wrap:anywhere; }
  .empty { color:#64748b; font-size:13px; text-align:center; padding:18px 0; }
</style>
</head>
<body>
<div class="wrap">
  <header><h1>My App</h1><p class="brief">${brief}</p></header>
  <main>
    <div class="row"><input id="entry" placeholder="Koi bhi entry likhein..." /><button id="add">Add</button></div>
    <ul id="list"></ul>
    <div class="empty" id="empty">Abhi kuch nahi — upar se pehli entry add karein.</div>
  </main>
</div>
<script>
(function () {
  var KEY = 'omnifile_offline_entries';
  var input = document.getElementById('entry');
  var list = document.getElementById('list');
  var empty = document.getElementById('empty');
  var items = [];
  try { items = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (err) { items = []; }
  function render() {
    list.innerHTML = '';
    for (var i = 0; i < items.length; i++) {
      var li = document.createElement('li');
      li.textContent = items[i];
      list.appendChild(li);
    }
    empty.style.display = items.length ? 'none' : 'block';
  }
  function add() {
    var value = String(input.value || '').trim();
    if (!value) return;
    items.push(value);
    input.value = '';
    localStorage.setItem(KEY, JSON.stringify(items));
    render();
  }
  document.getElementById('add').addEventListener('click', add);
  input.addEventListener('keydown', function (event) { if (event.key === 'Enter') add(); });
  render();
})();
</script>
</body>
</html>`;
}

const OFFLINE_APP_RECIPES = [
  {
    summary: 'Voice Chat app with mic, Hindi speech-to-text and spoken replies',
    matches: (text) =>
      promptHas(text, [
        'voice', 'audio', 'mic', 'speak', 'speech', 'talk', 'songora',
        'awaaz', 'awaz', 'bolo', 'bolein', 'suno', 'sunna', 'vocal'
      ]) || (text.includes('chat') && promptHas(text, ['listen', 'sun', 'record', 'awaaz'])),
    build: buildVoiceChatApp
  },
  {
    summary: 'Calculator app with a working keypad',
    matches: (text) => promptHas(text, ['calculator', 'calculate', 'calc', 'hisaab', 'hisab', 'multiply', 'addition']),
    build: buildCalculatorApp
  },
  {
    summary: 'To-Do / notes app that saves items on the device',
    matches: (text) => promptHas(text, ['todo', 'to-do', 'task', 'notes', 'notepad', 'reminder', 'yaad']),
    build: buildTodoApp
  }
];

function pickOfflineApp(promptText) {
  const text = String(promptText || '').toLowerCase();
  return OFFLINE_APP_RECIPES.find((recipe) => recipe.matches(text)) || null;
}

function looksLikeAppRequest(promptText) {
  return promptHas(String(promptText || '').toLowerCase(), [
    'app', 'application', 'website', 'webpage', 'page', 'ui', 'game',
    'chat', 'voice', 'calculator', 'todo', 'notes', 'banayein', 'banao', 'chahiye'
  ]);
}

function runOfflineAgent({ prompt, action, lang, currentCode, filename }) {
  const cleanPrompt = (prompt || 'Sample Implementation').trim();
  const safeJsStr = cleanPrompt.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeJavaStr = cleanPrompt.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const safeSqlStr = cleanPrompt.replace(/'/g, "''");

  if (action === 'explain') {
    const lines = splitLines(currentCode);
    const declRegex = /\b(function|def|void|int|String|fun|class|interface)\b/;
    const funcs = lines
      .filter((l) => declRegex.test(l))
      .slice(0, 8)
      .map((f) => '• ' + f.trim())
      .join(NL);

    const summary =
      'File ' +
      filename +
      ' (' +
      lang.toUpperCase() +
      ') has ' +
      lines.length +
      ' lines.' +
      (funcs ? NL + 'Key declarations:' + NL + funcs : '');

    return {
      explanation: summary,
      code: '',
      suggestedExt: getExtForLang(lang)
    };
  }

  if (action === 'comment' && currentCode.trim()) {
    const prefix = ['python', 'bash'].includes(lang) ? '# ' : lang === 'sql' ? '-- ' : '// ';
    const declStart = /^(public|private|protected|function|def|class|fun|SELECT|CREATE)\b/;
    const commented = splitLines(currentCode)
      .map((line) => {
        const trimmed = line.trim();
        if (declStart.test(trimmed)) {
          const indentMatch = line.match(/^\s*/);
          const indent = indentMatch ? indentMatch[0] : '';
          return indent + prefix + 'Note: ' + trimmed.slice(0, 48) + NL + line;
        }
        return line;
      })
      .join(NL);

    return {
      explanation: 'Added structured comments to your ' + lang.toUpperCase() + ' code.',
      code: commented,
      suggestedExt: getExtForLang(lang)
    };
  }

  if (action === 'fix' && currentCode.trim()) {
    let fixed = currentCode;
    const openBraces = (fixed.match(/\{/g) || []).length;
    const closeBraces = (fixed.match(/\}/g) || []).length;
    if (openBraces > closeBraces) {
      fixed = fixed + NL + '}'.repeat(openBraces - closeBraces);
    }
    const openParens = (fixed.match(/\(/g) || []).length;
    const closeParens = (fixed.match(/\)/g) || []).length;
    let note = 'Checked syntax structure for ' + lang.toUpperCase() + '.';
    if (openBraces !== closeBraces) {
      note += ' Auto-closed ' + (openBraces - closeBraces) + ' missing } brace(s).';
    }
    if (openParens !== closeParens) {
      note += ' Check parentheses count (' + openParens + ' open vs ' + closeParens + ' close).';
    }
    return {
      explanation: note,
      code: fixed,
      suggestedExt: getExtForLang(lang)
    };
  }

  let generatedCode = '';
  let suggestedExt = getExtForLang(lang);
  let offlineSummary = '';

  // App-style requests get a real, interactive offline blueprint instead of a
  // page that simply repeats the prompt back to the user.
  const wantsApp = action === 'generate' && (lang === 'html' || looksLikeAppRequest(cleanPrompt));
  if (wantsApp) {
    const recipe = pickOfflineApp(cleanPrompt);
    generatedCode = recipe ? recipe.build() : buildGenericApp(cleanPrompt);
    offlineSummary = recipe ? recipe.summary : 'interactive app scaffold';
    suggestedExt = 'html';
  } else {
    switch (lang) {
      case 'html':
      generatedCode = [
        '<!DOCTYPE html>',
        '<html lang="en">',
        '<head>',
        '  <meta charset="UTF-8" />',
        '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        '  <title>' + cleanPrompt + '</title>',
        '  <style>',
        '    body { font-family: system-ui, sans-serif; padding: 20px; background: #0f172a; color: #f8fafc; }',
        '    .card { max-width: 420px; margin: 0 auto; background: #1e293b; padding: 18px; border-radius: 12px; }',
        '    button { background: #3b82f6; color: #fff; border: 0; padding: 10px 14px; border-radius: 8px; cursor: pointer; }',
        '  </style>',
        '</head>',
        '<body>',
        '  <div class="card">',
        '    <h2>' + cleanPrompt + '</h2>',
        '    <button onclick="runDemo()">Run</button>',
        '    <p id="out"></p>',
        '  </div>',
        '  <script>',
        '    function runDemo() {',
        '      document.getElementById("out").textContent = "Ready: ' + safeJavaStr + '";',
        '    }',
        '  </script>',
        '</body>',
        '</html>'
      ].join(NL);
      break;

    case 'css':
      generatedCode = [
        '/* Styles for: ' + cleanPrompt + ' */',
        '.container {',
        '  display: flex;',
        '  flex-direction: column;',
        '  gap: 12px;',
        '  padding: 16px;',
        '}',
        '.btn-primary {',
        '  background: #3b82f6;',
        '  color: #ffffff;',
        '  border: none;',
        '  border-radius: 8px;',
        '  padding: 10px 16px;',
        '}'
      ].join(NL);
      break;

    case 'python':
      generatedCode = [
        '# Generated Python for: ' + cleanPrompt,
        'def run_task(items):',
        '    return [item.strip() for item in items if item and item.strip()]',
        '',
        'if __name__ == "__main__":',
        '    output = run_task(["' + safeJavaStr + '"])',
        '    print("Result:", output)'
      ].join(NL);
      break;

    case 'java':
      generatedCode = [
        '// Generated Java for: ' + cleanPrompt,
        'package com.omnifile.generated;',
        '',
        'public class Main {',
        '    public static String process(String input) {',
        '        return input == null ? "" : input.trim();',
        '    }',
        '',
        '    public static void main(String[] args) {',
        '        System.out.println(process("' + safeJavaStr + '"));',
        '    }',
        '}'
      ].join(NL);
      break;

    case 'kotlin':
      generatedCode = [
        '// Generated Kotlin for: ' + cleanPrompt,
        'package com.omnifile.generated',
        '',
        'fun process(input: String): String = input.trim()',
        '',
        'fun main() {',
        '    println(process("' + safeJavaStr + '"))',
        '}'
      ].join(NL);
      break;

    case 'cpp':
      generatedCode = [
        '// Generated C++ for: ' + cleanPrompt,
        '#include <iostream>',
        '#include <string>',
        '',
        'int main() {',
        '    std::string task = "' + safeJavaStr + '";',
        '    std::cout << task << std::endl;',
        '    return 0;',
        '}'
      ].join(NL);
      break;

    case 'c':
      generatedCode = [
        '/* Generated C for: ' + cleanPrompt + ' */',
        '#include <stdio.h>',
        '',
        'int main(void) {',
        '    printf("' + safeJavaStr + '\\n");',
        '    return 0;',
        '}'
      ].join(NL);
      break;

    case 'sql':
      generatedCode = [
        '-- Generated SQL for: ' + cleanPrompt,
        'CREATE TABLE IF NOT EXISTS items (',
        '  id INTEGER PRIMARY KEY AUTOINCREMENT,',
        '  title TEXT NOT NULL,',
        '  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
        ');',
        "INSERT INTO items (title) VALUES ('" + safeSqlStr + "');",
        'SELECT * FROM items ORDER BY id DESC;'
      ].join(NL);
      break;

    case 'json':
      generatedCode = JSON.stringify(
        {
          task: cleanPrompt,
          status: 'ready',
          version: '1.0.0'
        },
        null,
        2
      );
      break;

    case 'markdown':
      generatedCode = [
        '# ' + cleanPrompt,
        '',
        'Generated with **OmniFile AI Coding Agent**.',
        '',
        '- Step 1: Review code',
        '- Step 2: Edit & save'
      ].join(NL);
      break;

    case 'typescript':
      generatedCode = [
        '// Generated TypeScript for: ' + cleanPrompt,
        'export function runTask(input: string): string {',
        '  return input.trim();',
        '}',
        '',
        "console.log(runTask('" + safeJsStr + "'));"
      ].join(NL);
      break;

    default:
      generatedCode = [
        '// Generated JavaScript for: ' + cleanPrompt,
        'function runTask(input) {',
        '  return String(input || "").trim();',
        '}',
        '',
        "console.log(runTask('" + safeJsStr + "'));"
      ].join(NL);
      break;
    }
  }

  return {
    explanation:
      'Offline blueprint' +
      (offlineSummary ? ': ' + offlineSummary : ' for ' + lang.toUpperCase()) +
      '. Add a Gemini API key in settings for custom full-context AI generation.',
    code: generatedCode,
    suggestedExt: suggestedExt
  };
}

export async function askCodingAgent({
  prompt,
  action = 'generate',
  language = 'auto',
  currentCode = '',
  filename = 'untitled.js'
}) {
  const lang = detectLangLabel(filename, language);
  const cfg = getSavedAiConfig();

  // App building is ALWAYS fully offline and stateful: every instruction adds
  // or edits files in the same project, with validation before anything changes.
  const isEditInstruction =
    hasOfflineSession() &&
    /\b(add|jodo|badlo|change|remove|hatao|hata|delete|theme|color|rang|naam|name|title|feature|screen|button|login|dark|light|edit)\b/i.test(
      String(prompt || '')
    );
  if (action === 'generate' && (looksLikeAppRequest(prompt) || isEditInstruction)) {
    const built = applyOfflineInstruction(prompt);
    if (!built.ok) {
      return { explanation: built.summary, code: '', suggestedExt: 'txt', project: null };
    }
    const sharedUi = (built.project.files || []).find(
      (file) => file.path.includes('commonMain') && file.path.endsWith('App.kt')
    );
    return {
      explanation:
        built.summary +
        ' Mini Screen dikhta hai preview ke liye. Agla instruction bhej kar aur features add/edit kar sakte hain.',
      code: sharedUi ? sharedUi.content : built.project.summary,
      suggestedExt: 'kt',
      project: built.project
    };
  }

  if (!cfg.apiKey) {
    return runOfflineAgent({ prompt, action, lang, currentCode, filename });
  }

  const actionMap = {
    generate: 'Write clean, complete, production-ready ' + lang + ' code for the request.',
    fix: 'Find and fix bugs or syntax issues in the provided ' + lang + ' code and return full corrected code.',
    optimize: 'Refactor and optimize the provided ' + lang + ' code for clarity and best practices.',
    comment: 'Add clear comments to the provided ' + lang + ' code without changing behavior.',
    explain: 'Explain what the provided ' + lang + ' code does clearly and concisely.'
  };

  const systemText = [
    'You are OmniFile AI Coding Agent inside an Android code editor.',
    'You write, debug, refactor, and explain code in all programming languages.',
    actionMap[action] || actionMap.generate,
    'Put code inside a single markdown code block using triple backticks and include a short explanation.'
  ].join(' ');

  const parts = [
    'Active File: ' + filename + ' (Language: ' + lang + ')',
    'Request: ' + (prompt || action)
  ];
  if (currentCode) {
    parts.push('Current Code:' + NL + currentCode.slice(0, 12000));
  }

  const url =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(cfg.model) +
    ':generateContent?key=' +
    encodeURIComponent(cfg.apiKey);

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: parts.join(NL + NL) }] }],
      generationConfig: { temperature: 0.25 }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error('Gemini API (' + response.status + '): ' + errText.slice(0, 160));
  }

  const data = await response.json();
  const candidates = Array.isArray(data && data.candidates) ? data.candidates : [];
  const firstPart = candidates[0] && candidates[0].content && candidates[0].content.parts;
  const rawText = Array.isArray(firstPart) ? firstPart.map((p) => p.text || '').join(NL) : '';

  const fenceRegex = /```[a-zA-Z0-9_+-]*\n([\s\S]*?)```/;
  const match = rawText.match(fenceRegex);
  const extractedCode = match ? match[1].trim() : '';
  const explanation = rawText.replace(fenceRegex, '').trim() || 'Code generated.';

  return {
    explanation,
    code: extractedCode,
    suggestedExt: getExtForLang(lang)
  };
}


function sanitizePackageName(pkg) {
  const cleaned = String(pkg || 'com.omnifile.myapp')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');
  return cleaned.includes('.') ? cleaned : 'com.omnifile.' + (cleaned || 'myapp');
}

function buildOfflineAndroidProject({ appName, packageName, appLanguage, description }) {
  const title = (appName || 'My Android App').trim();
  const pkg = sanitizePackageName(packageName);
  const pkgPath = pkg.replace(/\./g, '/');
  const desc = (description || 'Android Studio App generated by OmniFile Studio').trim();
  const isKotlin = appLanguage === 'kotlin';
  const safeTitleXml = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const safeDescStr = desc.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

  const manifestXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <uses-permission android:name="android.permission.INTERNET" />',
    '    <application',
    '        android:allowBackup="true"',
    '        android:label="@string/app_name"',
    '        android:supportsRtl="true"',
    '        android:theme="@style/Theme.Material3.DayNight.NoActionBar">',
    '        <activity',
    '            android:name=".MainActivity"',
    '            android:exported="true">',
    '            <intent-filter>',
    '                <action android:name="android.intent.action.MAIN" />',
    '                <category android:name="android.intent.category.LAUNCHER" />',
    '            </intent-filter>',
    '        </activity>',
    '    </application>',
    '</manifest>'
  ].join(NL);

  const layoutXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"',
    '    android:layout_width="match_parent"',
    '    android:layout_height="match_parent"',
    '    android:orientation="vertical"',
    '    android:padding="20dp"',
    '    android:background="#0F172A">',
    '',
    '    <TextView',
    '        android:id="@+id/tvHeader"',
    '        android:layout_width="match_parent"',
    '        android:layout_height="wrap_content"',
    '        android:text="@string/app_name"',
    '        android:textSize="24sp"',
    '        android:textStyle="bold"',
    '        android:textColor="#F8FAFC" />',
    '',
    '    <TextView',
    '        android:id="@+id/tvSubtitle"',
    '        android:layout_width="match_parent"',
    '        android:layout_height="wrap_content"',
    '        android:layout_marginTop="6dp"',
    '        android:text="' + safeTitleXml + ' - Android Studio Project"',
    '        android:textSize="14sp"',
    '        android:textColor="#94A3B8" />',
    '',
    '    <EditText',
    '        android:id="@+id/etInput"',
    '        android:layout_width="match_parent"',
    '        android:layout_height="wrap_content"',
    '        android:layout_marginTop="18dp"',
    '        android:hint="Enter item or task..."',
    '        android:textColor="#FFFFFF"',
    '        android:textColorHint="#64748B" />',
    '',
    '    <Button',
    '        android:id="@+id/btnAction"',
    '        android:layout_width="match_parent"',
    '        android:layout_height="wrap_content"',
    '        android:layout_marginTop="12dp"',
    '        android:text="Run Action" />',
    '',
    '    <TextView',
    '        android:id="@+id/tvOutput"',
    '        android:layout_width="match_parent"',
    '        android:layout_height="wrap_content"',
    '        android:layout_marginTop="16dp"',
    '        android:text="Ready."',
    '        android:textSize="15sp"',
    '        android:textColor="#38BDF8" />',
    '</LinearLayout>'
  ].join(NL);

  const stringsXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    '    <string name="app_name">' + safeTitleXml + '</string>',
    '</resources>'
  ].join(NL);

  const mainCode = isKotlin
    ? [
        'package ' + pkg,
        '',
        'import android.os.Bundle',
        'import android.widget.Button',
        'import android.widget.EditText',
        'import android.widget.TextView',
        'import androidx.appcompat.app.AppCompatActivity',
        '',
        'class MainActivity : AppCompatActivity() {',
        '    private val items = mutableListOf<String>()',
        '',
        '    override fun onCreate(savedInstanceState: Bundle?) {',
        '        super.onCreate(savedInstanceState)',
        '        setContentView(R.layout.activity_main)',
        '',
        '        val etInput = findViewById<EditText>(R.id.etInput)',
        '        val btnAction = findViewById<Button>(R.id.btnAction)',
        '        val tvOutput = findViewById<TextView>(R.id.tvOutput)',
        '',
        '        tvOutput.text = "' + safeDescStr + '"',
        '        btnAction.setOnClickListener {',
        '            val text = etInput.text.toString().trim()',
        '            if (text.isNotEmpty()) {',
        '                items.add(text)',
        '                etInput.text.clear()',
        '                tvOutput.text = items.mapIndexed { i, v -> "${i + 1}. $v" }.joinToString("\\n")',
        '            }',
        '        }',
        '    }',
        '}'
      ].join(NL)
    : [
        'package ' + pkg + ';',
        '',
        'import android.os.Bundle;',
        'import android.widget.Button;',
        'import android.widget.EditText;',
        'import android.widget.TextView;',
        'import androidx.appcompat.app.AppCompatActivity;',
        'import java.util.ArrayList;',
        'import java.util.List;',
        '',
        'public class MainActivity extends AppCompatActivity {',
        '    private final List<String> items = new ArrayList<>();',
        '',
        '    @Override',
        '    protected void onCreate(Bundle savedInstanceState) {',
        '        super.onCreate(savedInstanceState);',
        '        setContentView(R.layout.activity_main);',
        '',
        '        EditText etInput = findViewById(R.id.etInput);',
        '        Button btnAction = findViewById(R.id.btnAction);',
        '        TextView tvOutput = findViewById(R.id.tvOutput);',
        '',
        '        tvOutput.setText("' + safeDescStr + '");',
        '        btnAction.setOnClickListener(v -> {',
        '            String text = etInput.getText().toString().trim();',
        '            if (!text.isEmpty()) {',
        '                items.add(text);',
        '                etInput.setText("");',
        '                StringBuilder sb = new StringBuilder();',
        '                for (int i = 0; i < items.size(); i++) {',
        '                    sb.append(i + 1).append(". ").append(items.get(i)).append("\\n");',
        '                }',
        '                tvOutput.setText(sb.toString());',
        '            }',
        '        });',
        '    }',
        '}'
      ].join(NL);

  const appBuildGradle = [
    'plugins {',
    "    id 'com.android.application'",
    isKotlin ? "    id 'org.jetbrains.kotlin.android'" : '',
    '}',
    '',
    'android {',
    "    namespace '" + pkg + "'",
    '    compileSdk 34',
    '',
    '    defaultConfig {',
    "        applicationId '" + pkg + "'",
    '        minSdk 24',
    '        targetSdk 34',
    '        versionCode 1',
    "        versionName '1.0'",
    '    }',
    '    buildTypes {',
    '        release {',
    '            minifyEnabled false',
    '        }',
    '    }',
    '    compileOptions {',
    '        sourceCompatibility JavaVersion.VERSION_17',
    '        targetCompatibility JavaVersion.VERSION_17',
    '    }',
    '}',
    '',
    'dependencies {',
    "    implementation 'androidx.core:core-ktx:1.13.1'",
    "    implementation 'androidx.appcompat:appcompat:1.7.0'",
    "    implementation 'com.google.android.material:material:1.12.0'",
    '}'
  ].filter((l, idx) => !(idx === 2 && !isKotlin)).join(NL);

  const settingsGradle = [
    'pluginManagement {',
    '    repositories { google(); mavenCentral(); gradlePluginPortal() }',
    '}',
    'dependencyResolutionManagement {',
    '    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)',
    '    repositories { google(); mavenCentral() }',
    '}',
    "rootProject.name = '" + title.replace(/'/g, '') + "'",
    "include ':app'"
  ].join(NL);

  const rootBuildGradle = [
    'plugins {',
    "    id 'com.android.application' version '8.5.0' apply false",
    isKotlin ? "    id 'org.jetbrains.kotlin.android' version '1.9.24' apply false" : '',
    '}'
  ].filter((l, idx) => !(idx === 2 && !isKotlin)).join(NL);

  const githubWorkflowYml = [
    'name: Build Android APK',
    'on:',
    '  workflow_dispatch:',
    '  push:',
    '    branches: [ main, master ]',
    'jobs:',
    '  build:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '      - uses: actions/setup-java@v4',
    '        with:',
    "          distribution: 'temurin'",
    "          java-version: '17'",
    '      - name: Build Debug APK',
    '        run: gradle assembleDebug --no-daemon',
    '      - uses: actions/upload-artifact@v4',
    '        with:',
    '          name: app-debug-apk',
    '          path: app/build/outputs/apk/debug/*.apk'
  ].join(NL);

  const mainFileRel = isKotlin
    ? 'app/src/main/java/' + pkgPath + '/MainActivity.kt'
    : 'app/src/main/java/' + pkgPath + '/MainActivity.java';

  const files = [
    { path: 'settings.gradle', content: settingsGradle },
    { path: 'build.gradle', content: rootBuildGradle },
    { path: 'app/build.gradle', content: appBuildGradle },
    { path: 'app/src/main/AndroidManifest.xml', content: manifestXml },
    { path: mainFileRel, content: mainCode },
    { path: 'app/src/main/res/layout/activity_main.xml', content: layoutXml },
    { path: 'app/src/main/res/values/strings.xml', content: stringsXml },
    { path: '.github/workflows/build-apk.yml', content: githubWorkflowYml }
  ];

  const previewHtml = [
    '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>',
    '*{box-sizing:border-box;font-family:Roboto,system-ui,sans-serif}',
    'body{margin:0;background:#0f172a;color:#f8fafc;padding:14px}',
    '.appbar{background:#1e293b;padding:10px 12px;border-radius:10px;font-weight:700;font-size:14px;display:flex;justify-content:space-between;align-items:center;border:1px solid #334155}',
    '.pkg{font-size:10px;color:#38bdf8;font-weight:500}',
    '.desc{font-size:12px;color:#94a3b8;margin:10px 0}',
    'input{width:100%;padding:9px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:12px}',
    'button{width:100%;margin-top:8px;padding:9px;border-radius:8px;border:0;background:#3b82f6;color:#fff;font-weight:700;font-size:12px;cursor:pointer}',
    'ul{margin:10px 0 0;padding-left:18px;font-size:12px;color:#38bdf8}',
    '</style></head><body>',
    '<div class="appbar"><span>' + safeTitleXml + '</span><span class="pkg">' + pkg + '</span></div>',
    '<p class="desc">' + safeTitleXml + ' (' + (isKotlin ? 'Kotlin' : 'Java') + ' • Android Studio Project)</p>',
    '<input id="inp" placeholder="Enter item or task..." />',
    '<button onclick="addItem()">Run Action</button>',
    '<ul id="list"></ul>',
    '<script>function addItem(){var i=document.getElementById("inp");if(!i.value.trim())return;var li=document.createElement("li");li.textContent=i.value.trim();document.getElementById("list").appendChild(li);i.value="";}</script>',
    '</body></html>'
  ].join('');

  return {
    appName: title,
    packageName: pkg,
    language: isKotlin ? 'Kotlin' : 'Java',
    files,
    previewHtml,
    summary: 'Built complete Android Studio project (' + files.length + ' files) for ' + title + ' (' + pkg + ').'
  };
}

export async function buildCompleteAndroidAppProject({ appName, packageName, appLanguage = 'java', description }) {
  const cfg = getSavedAiConfig();
  if (!cfg.apiKey) {
    return buildOfflineAndroidProject({ appName, packageName, appLanguage, description });
  }

  const pkg = sanitizePackageName(packageName);
  const isKotlin = appLanguage === 'kotlin';
  const promptText = [
    'Build a complete, compilable Android Studio project in ' + (isKotlin ? 'Kotlin' : 'Java') + '.',
    'App Name: ' + (appName || 'My Android App'),
    'Package Name: ' + pkg,
    'Requirements: ' + (description || 'Full functional mobile app'),
    'Return strictly valid JSON with keys: "summary" (string), "previewHtml" (interactive mobile HTML simulation of the app UI), and "files" (array of {"path": string, "content": string} including AndroidManifest.xml, MainActivity.' + (isKotlin ? 'kt' : 'java') + ', activity_main.xml, strings.xml, and app/build.gradle).',
    'Do not wrap JSON in markdown fences.'
  ].join(NL);

  const url =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(cfg.model) +
    ':generateContent?key=' +
    encodeURIComponent(cfg.apiKey);

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: { temperature: 0.25, responseMimeType: 'application/json' }
    })
  });

  if (!response.ok) {
    return buildOfflineAndroidProject({ appName, packageName, appLanguage, description });
  }

  try {
    const data = await response.json();
    const raw = data.candidates[0].content.parts[0].text;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.files) && parsed.files.length > 0) {
      return {
        appName: appName || 'My Android App',
        packageName: pkg,
        language: isKotlin ? 'Kotlin' : 'Java',
        files: parsed.files,
        previewHtml: parsed.previewHtml || '',
        summary: parsed.summary || 'Complete Android Studio project generated by Gemini AI.'
      };
    }
  } catch (_) {
    // Fall back to deterministic Android Studio template
  }

  return buildOfflineAndroidProject({ appName, packageName, appLanguage, description });
}

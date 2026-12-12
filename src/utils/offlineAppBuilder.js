// Fully offline, stateful app builder.
// Every instruction updates a small spec; the project is re-rendered from that
// spec (never patched string-by-string), then validated before being committed.

import { buildKotlinMultiplatformProject } from './kmpProject.js';

const SESSION_KEY = 'omnifile_offline_builder_session_v1';

const FEATURE_KEYWORDS = [
  { id: 'voice', words: ['voice', 'audio', 'mic', 'speak', 'speech', 'songora', 'awaaz', 'bolo', 'suno', 'chat'] },
  { id: 'tasks', words: ['todo', 'to-do', 'task', 'notes', 'notepad', 'list', 'yaad', 'reminder'] },
  { id: 'calculator', words: ['calculator', 'calculate', 'calc', 'hisaab', 'hisab'] },
  { id: 'login', words: ['login', 'log in', 'sign in', 'signin', 'auth', 'password', 'email'] },
  { id: 'camera', words: ['camera', 'photo', 'picture', 'image', 'capture'] },
  { id: 'map', words: ['map', 'location', 'gps', 'nearby'] },
  { id: 'settings', words: ['settings', 'setting', 'preference', 'config'] },
  { id: 'notifications', words: ['notification', 'notify', 'alert', 'push'] },
  { id: 'storage', words: ['database', 'room', 'sqlite', 'save data', 'store data', 'local data'] },
  { id: 'navigation', words: ['bottom nav', 'navigation', 'tabs', 'drawer'] },
  { id: 'dark', words: ['dark mode', 'dark theme', 'dark'] },
  { id: 'light', words: ['light mode', 'light theme', 'light'] }
];

const COLOR_WORDS = {
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22c55e',
  purple: '#8b5cf6',
  orange: '#f97316',
  teal: '#14b8a6',
  black: '#0f172a',
  white: '#f8fafc'
};

function defaultSpec() {
  return {
    appName: 'My App',
    packageName: 'com.omnifile.myapp',
    title: 'My App',
    subtitle: 'OmniFile se banaya gaya app.',
    features: [],
    color: '#3b82f6',
    theme: 'dark',
    instructions: []
  };
}

function storageGet() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(SESSION_KEY);
  } catch (err) {
    /* storage blocked - keep working in memory */
  }
  return null;
}

function storageSet(value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SESSION_KEY, value);
  } catch (err) {
    /* storage blocked - keep working in memory */
  }
}

function loadSession() {
  const raw = storageGet();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.spec || !Array.isArray(parsed.files)) return null;
    return parsed;
  } catch (err) {
    return null;
  }
}

export function hasOfflineSession() {
  return Boolean(loadSession());
}

function detectFeatures(text) {
  return FEATURE_KEYWORDS.filter((item) => item.words.some((word) => text.includes(word))).map((item) => item.id);
}

function detectName(text) {
  let match = text.match(/(?:app\s*(?:ka\s*)?naam|app\s+name|name\s*(?:is|:|=))\s*([A-Za-z][\w ]{2,40})/i);
  if (match) {
    return match[1]
      .trim()
      .replace(/\s+(ka|wala|wali|app|banayein|banao|chahiye|ho|jaye|raho|rakho|karo|do|hai|ahe|se|aur).*$/i, '')
      .trim();
  }
  match = text.match(/"([^"]{2,40})"/);
  if (match) return match[1].trim();
  return null;
}

function detectColor(text) {
  const hex = text.match(/#([0-9a-f]{6})\b/i);
  if (hex) return '#' + hex[1].toLowerCase();
  const named = Object.keys(COLOR_WORDS).find((word) => new RegExp('\\b' + word + '\\b', 'i').test(text));
  return named ? COLOR_WORDS[named] : null;
}

function parseInstruction(text, spec) {
  const lower = String(text || '').toLowerCase();
  const removing = /\b(remove|hatao|hatana|hata|hatayo|delete|meti)\b/.test(lower);
  const changes = [];

  const found = detectFeatures(lower);
  if (found.length) {
    const before = spec.features.slice();
    if (removing) {
      spec.features = spec.features.filter((id) => !found.includes(id));
      if (spec.features.length !== before.length) changes.push('removed: ' + found.join(', '));
    } else {
      found.forEach((id) => {
        if (!spec.features.includes(id)) spec.features.push(id);
      });
      const added = spec.features.filter((id) => !before.includes(id));
      if (added.length) changes.push('added: ' + added.join(', '));
    }
  } else if (removing) {
    changes.push('nothing to remove for that feature');
  }

  const name = detectName(text);
  if (name && name.length >= 3) {
    spec.appName = name;
    spec.title = name;
    changes.push('app name: ' + name);
  }

  const pkg = String(text || '').match(/\b[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*){2,}\b/i);
  if (pkg && pkg[0].includes('.')) {
    spec.packageName = pkg[0].toLowerCase();
    changes.push('package: ' + spec.packageName);
  }

  const color = detectColor(text);
  if (color) {
    spec.color = color;
    changes.push('accent color: ' + color);
  }

  if (lower.includes('dark')) {
    spec.theme = 'dark';
    changes.push('theme: dark');
  } else if (lower.includes('light')) {
    spec.theme = 'light';
    changes.push('theme: light');
  }

  if (!changes.length) changes.push('kept current layout (no recognised change)');
  return changes;
}

function balanced(source) {
  const pairs = { '{': '}', '(': ')', '[': ']' };
  const closers = { '}': '{', ')': '(', ']': '[' };
  const stack = [];
  let quote = null;
  let lineComment = false;
  let blockComment = false;

  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    const n = source[i + 1];

    if (lineComment) {
      if (c === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (c === '*' && n === '/') {
        blockComment = false;
        i += 1;
      }
      continue;
    }
    if (quote) {
      if (c === '\\') {
        i += 1;
      } else if (c === quote) {
        quote = null;
      }
      continue;
    }
    if (c === '/' && n === '/') {
      lineComment = true;
      i += 1;
      continue;
    }
    if (c === '/' && n === '*') {
      blockComment = true;
      i += 1;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      continue;
    }
    if (pairs[c]) stack.push(c);
    else if (closers[c]) {
      if (stack.pop() !== closers[c]) return false;
    }
  }
  return stack.length === 0 && !quote && !blockComment;
}

function validateProject(files, spec) {
  const errors = [];
  const paths = files.map((file) => file.path);
  const required = [
    'App.kt',
    'MainActivity.kt',
    'MainViewController.kt',
    'iOSApp.swift',
    'ContentView.swift',
    'build.gradle.kts',
    'AndroidManifest.xml'
  ];

  required.forEach((suffix) => {
    if (!paths.some((p) => p.endsWith(suffix))) errors.push('Missing required file: ' + suffix);
  });

  const seen = new Set();
  files.forEach((file) => {
    if (seen.has(file.path)) errors.push('Duplicate path: ' + file.path);
    seen.add(file.path);

    if (!String(file.content || '').trim()) {
      errors.push('Empty file: ' + file.path);
      return;
    }

    if (/\.(kt|kts|java|swift|gradle)$/.test(file.path) && !balanced(String(file.content || ''))) {
      errors.push('Unbalanced brackets/quotes: ' + file.path);
    }

    if (file.path.includes('/kotlin/') && file.path.endsWith('.kt')) {
      if (!String(file.content).includes('package ' + spec.packageName)) {
        errors.push('Wrong package declaration: ' + file.path);
      }
    }
  });

  const appFile = files.find((file) => file.path.endsWith('App.kt'));
  if (appFile && !/fun App\(\)/.test(appFile.content)) {
    errors.push('Shared entry point App() missing in App.kt');
  }

  return { ok: errors.length === 0, errors };
}

function changedPaths(previousFiles, nextFiles) {
  if (!previousFiles) return nextFiles.map((file) => file.path);
  const before = new Map(previousFiles.map((file) => [file.path, file.content]));
  return nextFiles
    .filter((file) => before.get(file.path) !== file.content)
    .map((file) => file.path);
}

/**
 * Apply one user instruction. Returns a complete validated project plus a
 * summary of what changed, so callers can save it and show a preview.
 */
export function applyOfflineInstruction(instruction) {
  const text = String(instruction || '').trim();
  const previous = loadSession();
  const isReset = /\b(new app|naya app|fresh app|reset|start over|dobara se)\b/i.test(text);
  const spec = previous && !isReset ? JSON.parse(JSON.stringify(previous.spec)) : defaultSpec();

  const changes = parseInstruction(text, spec);
  if (!isReset) {
    spec.instructions = (spec.instructions || []).concat(text.slice(0, 180)).slice(-12);
  }

  const project = buildKotlinMultiplatformProject({
    appName: spec.appName,
    packageName: spec.packageName,
    description: spec.subtitle,
    spec
  });

  const validation = validateProject(project.files, spec);
  if (!validation.ok) {
    return {
      ok: false,
      errors: validation.errors,
      project: null,
      summary: 'Error check failed — previous project kept unchanged:\n- ' + validation.errors.join('\n- ')
    };
  }

  const changed = changedPaths(previous ? previous.files : null, project.files);
  const history = (previous && !isReset ? previous.history || [] : []).concat([
    {
      at: Date.now(),
      instruction: text.slice(0, 180),
      changes
    }
  ]);

  storageSet(JSON.stringify({ spec, files: project.files, history, updatedAt: Date.now() }));

  return {
    ok: true,
    project: Object.assign({}, project, {
      changedPaths: changed,
      history,
      validation,
      features: spec.features.slice(),
      theme: spec.theme,
      accentColor: spec.color
    }),
    summary:
      'Offline step ' +
      history.length +
      ' — ' +
      spec.appName +
      ' [' +
      (spec.features.length ? spec.features.join(', ') : 'base app') +
      ']. ' +
      changes.join('; ') +
      '. ' +
      changed.length +
      ' file(s) written. Error check: passed.'
  };
}

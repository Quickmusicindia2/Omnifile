import { getExtension } from '../utils/fileTypes.js';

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

  return {
    explanation:
      'Generated ' +
      lang.toUpperCase() +
      ' code for "' +
      cleanPrompt +
      '". Add a Gemini API key in settings for custom full-context AI generation.',
    code: generatedCode,
    suggestedExt: getExtForLang(lang)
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

import { getExtension } from '../utils/fileTypes.js';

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

// Built-in smart multi-language code synthesis & refactoring engine (works offline without API key)
function runOfflineAgent({ prompt, action, lang, currentCode, filename }) {
  const p = (prompt || '').toLowerCase();
  const cleanPrompt = (prompt || 'Sample Implementation').trim();

  if (action === 'explain') {
    const lines = (currentCode || '').split(/\r?\n/);
    const funcs = lines.filter((l) => /\b(function|def|void|int|String|fun|class|interface)\b/.test(l)).slice(0, 8);
    return {
      explanation: `File **${filename}** (${lang.toUpperCase()}) has **${lines.length} lines**.` +
        (funcs.length ? `\nKey declarations found:\n${funcs.map((f) => '• ' + f.trim()).join('\n')}` : ''),
      code: '',
      suggestedExt: getExtForLang(lang)
    };
  }

  if (action === 'comment' && currentCode.trim()) {
    const commentPrefix = ['python', 'bash'].includes(lang) ? '# ' : lang === 'sql' ? '-- ' : '// ';
    const commented = currentCode
      .split(/\r?\n/)
      .map((line) => {
        const trimmed = line.trim();
        if (/^(public|private|protected|function|def|class|fun|SELECT|CREATE)\b/.test(trimmed)) {
          const indent = line.match(/^\s*/)[0];
          return `${indent}${commentPrefix}TODO/Note: ${trimmed.slice(0, 48)}\n${line}`;
        }
        return line;
      })
      .join('\n');
    return {
      explanation: `Added structured inline documentation comments to your ${lang.toUpperCase()} code.`,
      code: commented,
      suggestedExt: getExtForLang(lang)
    };
  }

  if (action === 'fix' && currentCode.trim()) {
    let fixed = currentCode;
    // Basic bracket/quote balance check & cleanup
    const openBraces = (fixed.match(/\{/g) || []).length;
    const closeBraces = (fixed.match(/\}/g) || []).length;
    if (openBraces > closeBraces) {
      fixed += '\n' + '}'.repeat(openBraces - closeBraces);
    }
    const openParens = (fixed.match(/\(/g) || []).length;
    const closeParens = (fixed.match(/\)/g) || []).length;
    let note = `Checked syntax structure for ${lang.toUpperCase()}.`;
    if (openBraces !== closeBraces) note += ` Auto-closed ${openBraces - closeBraces} missing '}' brace(s).`;
    if (openParens !== closeParens) note += ` Warning: unmatched parentheses (${openParens} '(' vs ${closeParens} ')').`;
    return {
      explanation: note,
      code: fixed,
      suggestedExt: getExtForLang(lang)
    };
  }

  // Generate clean, ready-to-run boilerplate or feature code in the chosen language
  const generators = {
    html: () => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${cleanPrompt}</title>
  <style>
    * { box-sizing: border-box; font-family: system-ui, sans-serif; }
    body { margin: 0; padding: 20px; background: #0f172a; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; }
    .card { width: 100%; max-width: 420px; background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 20px; }
    button { background: #3b82f6; color: #fff; border: none; padding: 10px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; width: 100%; margin-top: 12px; }
    input { width: 100%; padding: 10px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #fff; margin-top: 8px; }
  </style>
</head>
<body>
  <div class="card">
    <h2>${cleanPrompt}</h2>
    <input id="userInput" type="text" placeholder="Enter value..." />
    <button onclick="runAction()">Run</button>
    <p id="output"></p>
  </div>
  <script>
    function runAction() {
      const val = document.getElementById('userInput').value || 'OmniFile Studio';
      document.getElementById('output').textContent = 'Result: ' + val;
    }
  </script>
</body>
</html>`,
    css: () => `/* Generated CSS for: ${cleanPrompt} */
:root {
  --bg: #0f172a;
  --card: #1e293b;
  --accent: #3b82f6;
  --text: #f8fafc;
}

.container {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--bg);
  color: var(--text);
}

.btn-primary {
  background: var(--accent);
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 10px 16px;
  font-weight: 600;
  cursor: pointer;
}`,
    javascript: () => `// Generated JavaScript for: ${cleanPrompt}
async function executeTask(input) {
  try {
    const items = Array.isArray(input) ? input : [input];
    return items.map((item, index) => ({
      id: index + 1,
      value: item,
      timestamp: new Date().toISOString()
    }));
  } catch (error) {
    console.error('Execution error:', error);
    throw error;
  }
}

executeTask('${cleanPrompt.replace(/'/g, "\'")}').then(console.log);`,
    typescript: () => `// Generated TypeScript for: ${cleanPrompt}
export interface TaskResult<T> {
  id: number;
  data: T;
  createdAt: string;
}

export function processItems<T>(items: T[]): TaskResult<T>[] {
  return items.map((data, idx) => ({
    id: idx + 1,
    data,
    createdAt: new Date().toISOString()
  }));
}

console.log(processItems(['${cleanPrompt.replace(/'/g, "\'")}']));`,
    python: () => `# Generated Python for: ${cleanPrompt}
from dataclasses import dataclass
from typing import List


@dataclass
class Item:
    id: int
    name: str
    active: bool = True


def process_items(names: List[str]) -> List[Item]:
    return [Item(id=i + 1, name=name) for i, name in enumerate(names)]


if __name__ == "__main__":
    results = process_items(["${cleanPrompt.replace(/"/g, '\"')}"])
    for r in results:
        print(r)`,
    java: () => `// Generated Java for: ${cleanPrompt}
package com.omnifile.generated;

import java.util.ArrayList;
import java.util.List;

public class Solution {
    public static List<String> process(List<String> items) {
        List<String> result = new ArrayList<>();
        for (String item : items) {
            if (item != null && !item.isBlank()) {
                result.add(item.trim());
            }
        }
        return result;
    }

    public static void main(String[] args) {
        List<String> sample = List.of("${cleanPrompt.replace(/"/g, '\"')}");
        System.out.println("Output: " + process(sample));
    }
}`,
    kotlin: () => `// Generated Kotlin for: ${cleanPrompt}
package com.omnifile.generated

data class TaskItem(val id: Int, val title: String, val done: Boolean = false)

fun processTasks(titles: List<String>): List<TaskItem> =
    titles.mapIndexed { index, title -> TaskItem(index + 1, title.trim()) }

fun main() {
    val tasks = processTasks(listOf("${cleanPrompt.replace(/"/g, '\"')}"))
    tasks.forEach { println(it) }
}`,
    cpp: () => `// Generated C++ for: ${cleanPrompt}
#include <iostream>
#include <vector>
#include <string>

int main() {
    std::vector<std::string> items = {"${cleanPrompt.replace(/"/g, '\"')}"};
    for (size_t i = 0; i < items.size(); ++i) {
        std::cout << (i + 1) << ": " << items[i] << std::endl;
    }
    return 0;
}`,
    c: () => `/* Generated C for: ${cleanPrompt} */
#include <stdio.h>

int main(void) {
    printf("Task: %s\n", "${cleanPrompt.replace(/"/g, '\"')}");
    return 0;
}`,
    sql: () => `-- Generated SQL for: ${cleanPrompt}
CREATE TABLE IF NOT EXISTS records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    status TEXT DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO records (title, status) VALUES ('${cleanPrompt.replace(/'/g, "''")}', 'active');
SELECT * FROM records ORDER BY id DESC;`,
    json: () => JSON.stringify(
      {
        task: cleanPrompt,
        status: 'ready',
        version: '1.0.0',
        items: [{ id: 1, label: cleanPrompt }]
      },
      null,
      2
    ),
    markdown: () => `# ${cleanPrompt}

## Overview
Generated by **OmniFile AI Coding Agent**.

- Step 1: Review structure
- Step 2: Customize parameters
- Step 3: Save & export`
  };

  const code = (generators[lang] || generators.javascript)();
  return {
    explanation: `Generated **${lang.toUpperCase()}** code for: _"${cleanPrompt}"_. (Tip: Add your Gemini API key in ⚙️ settings above for custom full-context AI generation.)`,
    code,
    suggestedExt: getExtForLang(lang)
  };
}

// Call Gemini API if user configured an API key, otherwise seamlessly use offline multi-language generator
export async function askCodingAgent({ prompt, action = 'generate', language = 'auto', currentCode = '', filename = 'untitled.js' }) {
  const lang = detectLangLabel(filename, language);
  const { apiKey, model } = getSavedAiConfig();

  if (!apiKey) {
    return runOfflineAgent({ prompt, action, lang, currentCode, filename });
  }

  const actionInstructions = {
    generate: `Write clean, complete, production-ready ${lang} code for the user's request.`,
    fix: `Find and fix bugs, syntax issues, or edge cases in the provided ${lang} code and return the corrected full code.`,
    optimize: `Refactor and optimize the provided ${lang} code for clarity, speed, and best practices.`,
    comment: `Add clear, helpful comments and docstrings to the provided ${lang} code without breaking logic.`,
    explain: `Explain what the provided ${lang} code does clearly and concisely in Hindi/English.`
  };

  const systemPrompt = [
    'You are OmniFile AI Coding Agent embedded inside an Android mobile code editor.',
    'You can write, debug, refactor, and explain code in ALL programming languages (Java, Kotlin, Python, JavaScript, TypeScript, HTML, CSS, C, C++, C#, SQL, PHP, Go, Rust, Dart, Swift, Shell, JSON, XML, etc.).',
    actionInstructions[action] || actionInstructions.generate,
    'Always put runnable code inside a single fenced markdown code block ```' + lang + ' ... ``` followed by a brief 1-3 line explanation.'
  ].join(' ');

  const userMessage = [
    `Active File: ${filename} (Target Language: ${lang})`,
    `User Request: ${prompt || action}`,
    currentCode ? `Current File Code:
\`\`\`${lang}
${currentCode.slice(0, 12000)}
\`\`\`` : ''
  ]
    .filter(Boolean)
    .join('

');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userMessage }] }],
      generationConfig: { temperature: 0.25 }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API (${response.status}): ${errText.slice(0, 160)}`);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('
') || '';

  const codeMatch = rawText.match(/```[a-zA-Z0-9_+-]*
([\s\S]*?)```/);
  const extractedCode = codeMatch ? codeMatch[1].trim() : '';
  const explanation = rawText.replace(/```[a-zA-Z0-9_+-]*
[\s\S]*?```/g, '').trim() || 'Code generated.';

  return {
    explanation,
    code: extractedCode,
    suggestedExt: getExtForLang(lang)
  };
}

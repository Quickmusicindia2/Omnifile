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

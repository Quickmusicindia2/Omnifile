// Offline Kotlin Multiplatform (Compose Multiplatform) project builder.
// One shared Kotlin codebase drives the Android app and the iOS app.

const NL = String.fromCharCode(10);

function promptHas(text, words) {
  return words.some((word) => text.includes(word));
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hexToKotlinColor(hex) {
  const raw = String(hex || '').replace('#', '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  return '0xFF' + full.toUpperCase();
}

function kstr(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '')
    .replace(/\n/g, ' ');
}

function sanitizePackageName(pkg) {
  const cleaned = String(pkg || 'com.omnifile.myapp')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');
  return cleaned.includes('.') ? cleaned : 'com.omnifile.' + (cleaned || 'myapp');
}

function screenConfig(description, spec = null) {
  const text = String(description || '').toLowerCase();
  const features = spec && Array.isArray(spec.features) ? spec.features.slice() : [];

  let config;
  if (
    features.includes('voice') ||
    promptHas(text, ['voice', 'awaaz', 'mic', 'speak', 'speech', 'songora', 'bolo', 'suno', 'chat'])
  ) {
    config = {
      name: 'Awaaz Voice Chat',
      title: 'Awaaz Voice Chat',
      subtitle: 'Mic dabayein aur aapki baat chat me dikhegi.',
      inputLabel: 'Message likhein...',
      buttonLabel: 'Bhejein',
      emptyHint: 'Abhi koi message nahi — pehla message bhejein.'
    };
  } else if (features.includes('calculator') || promptHas(text, ['calculator', 'calculate', 'calc', 'hisaab', 'hisab'])) {
    config = {
      name: 'Calculator',
      title: 'Calculator',
      subtitle: 'Simple offline calculator screen.',
      inputLabel: 'Expression likhein...',
      buttonLabel: 'Calculate',
      emptyHint: 'Result yahan dikhega.'
    };
  } else if (features.includes('tasks') || promptHas(text, ['todo', 'to-do', 'task', 'notes', 'notepad', 'reminder', 'yaad'])) {
    config = {
      name: 'My Tasks',
      title: 'My Tasks',
      subtitle: 'Aapke tasks ek hi jagah.',
      inputLabel: 'Naya task likhein...',
      buttonLabel: 'Add',
      emptyHint: 'Task list khali hai — upar se add karein.'
    };
  } else {
    config = {
      name: 'My App',
      title: 'My App',
      subtitle: String(description || 'Aapka naya mobile app.').slice(0, 110),
      inputLabel: 'Naya item likhein...',
      buttonLabel: 'Add',
      emptyHint: 'Abhi kuch nahi — pehla item add karein.'
    };
  }

  config.features = features;
  config.color = (spec && spec.color) || '#3b82f6';
  config.theme = (spec && spec.theme) || 'dark';
  if (spec && spec.title) config.title = String(spec.title);
  if (spec && spec.subtitle) config.subtitle = String(spec.subtitle);
  return config;
}

// Each recognised feature becomes a small Compose block. Everything is
// generated from the spec, so adding a feature never patches existing code.
function featureComposeBlocks(features) {
  const blocks = [];
  const has = (id) => features.includes(id);

  if (has('login')) {
    blocks.push('                Text("Login", style = MaterialTheme.typography.titleMedium)');
    blocks.push('                OutlinedTextField(value = input, onValueChange = { input = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth())');
    blocks.push('                OutlinedTextField(value = secondary, onValueChange = { secondary = it }, label = { Text("Password") }, modifier = Modifier.fillMaxWidth())');
    blocks.push('                Button(onClick = { entries = entries + "Logged in: " + input; input = ""; secondary = "" }) { Text("Login") }');
  }
  if (has('voice')) {
    blocks.push('                Text("Voice chat", style = MaterialTheme.typography.titleMedium)');
    blocks.push('                Button(onClick = { entries = entries + "Mic tapped" }) { Text("Mic") }');
  }
  if (has('calculator')) {
    blocks.push('                Button(onClick = { entries = entries + "Calculator ready" }) { Text("Calculate") }');
  }
  if (has('camera')) {
    blocks.push('                Button(onClick = { entries = entries + "Camera tapped" }) { Text("Camera") }');
  }
  if (has('map')) {
    blocks.push('                Text("Location screen ready", style = MaterialTheme.typography.bodyMedium)');
  }
  if (has('notifications')) {
    blocks.push('                Button(onClick = { entries = entries + "Notification sent" }) { Text("Notify") }');
  }
  if (has('storage')) {
    blocks.push('                Text("Data saved on this device", style = MaterialTheme.typography.bodyMedium)');
  }
  if (has('navigation')) {
    blocks.push('                Text("Home  |  Tasks  |  Profile", style = MaterialTheme.typography.bodyMedium)');
  }
  if (has('settings') || has('dark') || has('light')) {
    blocks.push('                Text("Settings & theme", style = MaterialTheme.typography.bodyMedium)');
  }

  return blocks.join(NL);
}

function buildPreviewHtml(screen, pkg, appName) {
  return [
    '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>',
    '*{box-sizing:border-box;font-family:Roboto,system-ui,sans-serif}',
    'body{margin:0;background:#0f172a;color:#f8fafc;padding:14px}',
    '.bar{display:flex;gap:6px;align-items:center;margin-bottom:12px;flex-wrap:wrap}',
    '.features{display:flex;gap:4px;flex-wrap:wrap;margin:8px 0}',
    '.chip{padding:4px 8px;border-radius:12px;font-size:10px;background:#1e293b;color:#94a3b8;border:1px solid #334155}',
    '.tag{padding:5px 9px;border-radius:20px;font-size:10px;font-weight:700;background:#1e293b;color:#94a3b8;border:1px solid #334155}',
    '.tag.active{background:#3b82f6;color:#fff;border-color:#3b82f6}',
    '.phone{max-width:420px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:16px;overflow:hidden}',
    '.appbar{background:#0f172a;padding:12px 14px;font-weight:700;font-size:14px;border-bottom:1px solid #334155}',
    '.pkg{float:right;font-size:9px;color:#38bdf8;font-weight:500}',
    '.body{padding:14px;font-size:12px;color:#94a3b8;min-height:230px;display:flex;flex-direction:column}',
    '.list{flex:1;margin:10px 0;overflow:auto}',
    '.item{padding:8px 10px;border-radius:8px;background:#0f172a;color:#e2e8f0;margin-bottom:6px}',
    '.empty{color:#64748b;text-align:center;padding:18px 0}',
    'input{width:100%;padding:9px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff;font-size:12px}',
    'button{width:100%;margin-top:8px;padding:9px;border-radius:8px;border:0;background:#3b82f6;color:#fff;font-weight:700;font-size:12px;cursor:pointer}',
    '</style></head><body>',
    '<div class="bar"><span class="tag active">Kotlin Multiplatform</span><span class="tag">Android</span><span class="tag">iOS</span></div>',
    '<div class="features">' +
      (screen.features || [])
        .map((feature) => '<span class="chip">' + escapeHtml(feature) + '</span>')
        .join('') +
      '</div>',
    '<div class="phone"><div class="appbar">' + escapeHtml(screen.title) + '<span class="pkg">' + escapeHtml(pkg) + '</span></div>',
    '<div class="body"><div>' + escapeHtml(screen.subtitle) + '</div><div class="list" id="list"><div class="empty">' + escapeHtml(screen.emptyHint) + '</div></div>',
    '<input id="inp" placeholder="' + escapeHtml(screen.inputLabel) + '" />',
    '<button onclick="addItem()">' + escapeHtml(screen.buttonLabel) + '</button></div></div>',
    '<script>function addItem(){var i=document.getElementById("inp"),v=i.value.trim();if(!v)return;var l=document.getElementById("list");if(l.querySelector(".empty"))l.innerHTML="";var d=document.createElement("div");d.className="item";d.textContent=v;l.appendChild(d);i.value="";}</script>',
    '</body></html>'
  ].join('');
}

/**
 * Build a complete, editable Kotlin Multiplatform project from a description.
 * Returns workspace-ready files, an interactive preview and a build summary.
 */
export function buildKotlinMultiplatformProject({
  appName = '',
  packageName = 'com.omnifile.myapp',
  description = '',
  spec = null
} = {}) {
  const screen = screenConfig(description || appName, spec);
  const featureBlocks = featureComposeBlocks(screen.features || []);
  const name = String(appName || '').trim() || screen.name;
  const pkg = sanitizePackageName(packageName);
  const pkgPath = pkg.replace(/\./g, '/');
  const titleKt = kstr(screen.title);
  const subtitleKt = kstr(screen.subtitle);
  const inputKt = kstr(screen.inputLabel);
  const buttonKt = kstr(screen.buttonLabel);
  const colorSchemeFn = screen.theme === 'light' ? 'lightColorScheme' : 'darkColorScheme';
  const colorKt = hexToKotlinColor(screen.color);

  const settingsGradle = [
    'pluginManagement {',
    '    repositories {',
    '        google()',
    '        mavenCentral()',
    '        gradlePluginPortal()',
    '    }',
    '}',
    'dependencyResolutionManagement {',
    '    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)',
    '    repositories {',
    '        google()',
    '        mavenCentral()',
    '    }',
    '}',
    '',
    'rootProject.name = "' + kstr(name) + '"',
    'include(":composeApp")'
  ].join(NL);

  const rootGradle = [
    'plugins {',
    '    id("org.jetbrains.kotlin.multiplatform") version "1.9.24" apply false',
    '    id("org.jetbrains.compose") version "1.6.11" apply false',
    '    id("com.android.application") version "8.5.0" apply false',
    '}'
  ].join(NL);

  const composeGradle = [
    'plugins {',
    '    id("org.jetbrains.kotlin.multiplatform")',
    '    id("org.jetbrains.compose")',
    '    id("com.android.application")',
    '}',
    '',
    'kotlin {',
    '    androidTarget {',
    '        compilations.all {',
    '            kotlinOptions { jvmTarget = "17" }',
    '        }',
    '    }',
    '',
    '    listOf(iosX64(), iosArm64(), iosSimulatorArm64()).forEach { target ->',
    '        target.binaries.framework {',
    '            baseName = "SharedApp"',
    '            isStatic = true',
    '        }',
    '    }',
    '',
    '    sourceSets {',
    '        val commonMain by getting {',
    '            dependencies {',
    '                implementation(compose.runtime)',
    '                implementation(compose.foundation)',
    '                implementation(compose.material3)',
    '                implementation(compose.ui)',
    '            }',
    '        }',
    '        val androidMain by getting {',
    '            dependencies {',
    '                implementation("androidx.activity:activity-compose:1.9.2")',
    '            }',
    '        }',
    '        val iosX64Main by getting',
    '        val iosArm64Main by getting',
    '        val iosSimulatorArm64Main by getting',
    '        val iosMain by creating {',
    '            dependsOn(commonMain)',
    '            iosX64Main.dependsOn(this)',
    '            iosArm64Main.dependsOn(this)',
    '            iosSimulatorArm64Main.dependsOn(this)',
    '        }',
    '    }',
    '}',
    '',
    'android {',
    '    namespace = "' + pkg + '"',
    '    compileSdk = 34',
    '    sourceSets["main"].manifest.srcFile("src/androidMain/AndroidManifest.xml")',
    '    defaultConfig {',
    '        applicationId = "' + pkg + '"',
    '        minSdk = 24',
    '        targetSdk = 34',
    '        versionCode = 1',
    '        versionName = "1.0"',
    '    }',
    '    compileOptions {',
    '        sourceCompatibility = JavaVersion.VERSION_17',
    '        targetCompatibility = JavaVersion.VERSION_17',
    '    }',
    '}'
  ].join(NL);

  const appKt = [
    'package ' + pkg,
    '',
    'import androidx.compose.foundation.layout.Arrangement',
    'import androidx.compose.foundation.layout.Column',
    'import androidx.compose.foundation.layout.Row',
    'import androidx.compose.foundation.layout.Spacer',
    'import androidx.compose.foundation.layout.fillMaxSize',
    'import androidx.compose.foundation.layout.fillMaxWidth',
    'import androidx.compose.foundation.layout.height',
    'import androidx.compose.foundation.layout.padding',
    'import androidx.compose.foundation.layout.width',
    'import androidx.compose.foundation.lazy.LazyColumn',
    'import androidx.compose.foundation.lazy.items',
    'import androidx.compose.material3.Button',
    'import androidx.compose.material3.ColorScheme',
    'import androidx.compose.material3.ExperimentalMaterial3Api',
    'import androidx.compose.material3.MaterialTheme',
    'import androidx.compose.material3.OutlinedTextField',
    'import androidx.compose.material3.Scaffold',
    'import androidx.compose.material3.Text',
    'import androidx.compose.material3.darkColorScheme',
    'import androidx.compose.material3.lightColorScheme',
    'import androidx.compose.material3.TopAppBar',
    'import androidx.compose.runtime.Composable',
    'import androidx.compose.runtime.getValue',
    'import androidx.compose.runtime.mutableStateOf',
    'import androidx.compose.runtime.remember',
    'import androidx.compose.runtime.setValue',
    'import androidx.compose.ui.Alignment',
    'import androidx.compose.ui.Modifier',
    'import androidx.compose.ui.graphics.Color',
    'import androidx.compose.ui.unit.dp',
    '',
    'private val AppColors: ColorScheme = ' + colorSchemeFn + '(primary = Color(' + colorKt + '))',
    '',
    '@OptIn(ExperimentalMaterial3Api::class)',
    '@Composable',
    'fun App() {',
    '    MaterialTheme(colorScheme = AppColors) {',
    '        var input by remember { mutableStateOf("") }',
    '        var secondary by remember { mutableStateOf("") }',
    '        var entries by remember { mutableStateOf(emptyList<String>()) }',
    '',
    '        Scaffold(topBar = { TopAppBar(title = { Text("' + titleKt + '") }) }) { padding ->',
    '            Column(',
    '                modifier = Modifier',
    '                    .fillMaxSize()',
    '                    .padding(padding)',
    '                    .padding(16.dp)',
    '            ) {',
    '                Text("' + subtitleKt + '", style = MaterialTheme.typography.bodyMedium)',
    '                Spacer(Modifier.height(12.dp))',
    featureBlocks,
    featureBlocks ? '                Spacer(Modifier.height(12.dp))' : '',
    '                LazyColumn(',
    '                    modifier = Modifier.weight(1f).fillMaxWidth(),',
    '                    verticalArrangement = Arrangement.spacedBy(8.dp)',
    '                ) {',
    '                    items(entries) { entry -> Text(entry, modifier = Modifier.fillMaxWidth()) }',
    '                }',
    '                Spacer(Modifier.height(12.dp))',
    '                Row(verticalAlignment = Alignment.CenterVertically) {',
    '                    OutlinedTextField(',
    '                        value = input,',
    '                        onValueChange = { input = it },',
    '                        label = { Text("' + inputKt + '") },',
    '                        modifier = Modifier.weight(1f),',
    '                    )',
    '                    Spacer(Modifier.width(8.dp))',
    '                    Button(onClick = {',
    '                        val value = input.trim()',
    '                        if (value.isNotEmpty()) {',
    '                            entries = entries + value',
    '                            input = ""',
    '                        }',
    '                    }) { Text("' + buttonKt + '") }',
    '                }',
    '            }',
    '        }',
    '    }',
    '}'
  ].join(NL);

  const mainActivityKt = [
    'package ' + pkg,
    '',
    'import android.os.Bundle',
    'import androidx.activity.ComponentActivity',
    'import androidx.activity.compose.setContent',
    '',
    'class MainActivity : ComponentActivity() {',
    '    override fun onCreate(savedInstanceState: Bundle?) {',
    '        super.onCreate(savedInstanceState)',
    '        setContent { App() }',
    '    }',
    '}'
  ].join(NL);

  const mainVcKt = [
    'package ' + pkg,
    '',
    'import androidx.compose.ui.window.ComposeUIViewController',
    'import platform.UIKit.UIViewController',
    '',
    'fun MainViewController(): UIViewController = ComposeUIViewController { App() }'
  ].join(NL);

  const manifestXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <application',
    '        android:allowBackup="true"',
    '        android:label="@string/app_name"',
    '        android:supportsRtl="true"',
    '        android:theme="@style/Theme.App">',
    '        <activity',
    '            android:name=".MainActivity"',
    '            android:exported="true"',
    '            android:label="@string/app_name">',
    '            <intent-filter>',
    '                <action android:name="android.intent.action.MAIN" />',
    '                <category android:name="android.intent.category.LAUNCHER" />',
    '            </intent-filter>',
    '        </activity>',
    '    </application>',
    '</manifest>'
  ].join(NL);

  const stringsXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    '    <string name="app_name">' + escapeHtml(name) + '</string>',
    '</resources>'
  ].join(NL);

  const stylesXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    '    <style name="Theme.App" parent="android:Theme.Material.Light.NoActionBar" />',
    '</resources>'
  ].join(NL);

  const iOSAppSwift = [
    'import SwiftUI',
    '',
    '@main',
    'struct iOSApp: App {',
    '    var body: some Scene {',
    '        WindowGroup {',
    '            ContentView()',
    '        }',
    '    }',
    '}'
  ].join(NL);

  const contentViewSwift = [
    'import SwiftUI',
    'import SharedApp',
    '',
    'struct SharedViewController: UIViewControllerRepresentable {',
    '    func makeUIViewController(context: Context) -> UIViewController {',
    '        MainViewController()',
    '    }',
    '',
    '    func updateUIViewController(_ uiViewController: UIViewController, context: Context) {}',
    '}',
    '',
    'struct ContentView: View {',
    '    var body: some View {',
    '        SharedViewController()',
    '            .ignoresSafeArea()',
    '    }',
    '}'
  ].join(NL);

  const infoPlist = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '    <key>CFBundleName</key><string>' + escapeHtml(name) + '</string>',
    '    <key>CFBundleIdentifier</key><string>' + pkg + '</string>',
    '    <key>CFBundleVersion</key><string>1</string>',
    '</dict>',
    '</plist>'
  ].join(NL);

  const buildApkWorkflow = [
    'name: Build Kotlin Multiplatform Android APK',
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
    '          distribution: temurin',
    "          java-version: '17'",
    '      - name: Build Android debug APK',
    '        run: gradle :composeApp:assembleDebug --no-daemon',
    '      - uses: actions/upload-artifact@v4',
    '        with:',
    '          name: kmp-debug-apk',
    '          path: composeApp/build/outputs/apk/debug/*.apk'
  ].join(NL);

  const gradleWrapperProps = [
    'distributionBase=GRADLE_USER_HOME',
    'distributionPath=wrapper/dists',
    'distributionUrl=https://services.gradle.org/distributions/gradle-8.7-bin.zip',
    'zipStoreBase=GRADLE_USER_HOME',
    'zipStorePath=wrapper/dists'
  ].join(NL);

  const readme = [
    '# ' + name,
    '',
    'Kotlin Multiplatform (Compose Multiplatform) app generated by OmniFile Studio.',
    'The shared UI lives in `composeApp/src/commonMain/kotlin/' + pkgPath + '/App.kt` and runs on both Android and iOS.',
    '',
    '## Android',
    'Open this folder in Android Studio / IntelliJ, then run:',
    '',
    '    gradle :composeApp:assembleDebug',
    '',
    'The APK appears in `composeApp/build/outputs/apk/debug/`. Pushing to GitHub builds it automatically via `.github/workflows/build-apk.yml`.',
    '',
    '## iOS',
    'iOS builds need macOS + Xcode. Create a new iOS App target in Xcode, add the files from `iosApp/iosApp/`, and add the `SharedApp` framework produced by the `composeApp` Gradle project to Frameworks, Libraries & Embedded Content.',
    '',
    'Package: ' + pkg
  ].join(NL);

  const files = [
    { path: 'settings.gradle.kts', content: settingsGradle },
    { path: 'build.gradle.kts', content: rootGradle },
    { path: 'gradle.properties', content: 'kotlin.code.style=official' + NL + 'android.nonTransitiveRClass=true' + NL + 'org.gradle.jvmargs=-Xmx2048m' },
    { path: 'gradle/wrapper/gradle-wrapper.properties', content: gradleWrapperProps },
    { path: 'composeApp/build.gradle.kts', content: composeGradle },
    { path: 'composeApp/src/commonMain/kotlin/' + pkgPath + '/App.kt', content: appKt },
    { path: 'composeApp/src/androidMain/kotlin/' + pkgPath + '/MainActivity.kt', content: mainActivityKt },
    { path: 'composeApp/src/androidMain/AndroidManifest.xml', content: manifestXml },
    { path: 'composeApp/src/androidMain/res/values/strings.xml', content: stringsXml },
    { path: 'composeApp/src/androidMain/res/values/styles.xml', content: stylesXml },
    { path: 'composeApp/src/iosMain/kotlin/' + pkgPath + '/MainViewController.kt', content: mainVcKt },
    { path: 'iosApp/iosApp/iOSApp.swift', content: iOSAppSwift },
    { path: 'iosApp/iosApp/ContentView.swift', content: contentViewSwift },
    { path: 'iosApp/iosApp/Info.plist', content: infoPlist },
    { path: 'iosApp/README.md', content: readme },
    { path: '.github/workflows/build-apk.yml', content: buildApkWorkflow },
    { path: 'README.md', content: readme }
  ];

  return {
    appName: name,
    packageName: pkg,
    language: 'Kotlin Multiplatform (Compose)',
    files,
    previewHtml: buildPreviewHtml(screen, pkg, name),
    summary:
      'Built a ' + files.length + '-file Kotlin Multiplatform project for ' + name +
      ' (' + pkg + '). Shared Compose UI targets Android and iOS; GitHub Actions builds the Android APK.'
  };
}

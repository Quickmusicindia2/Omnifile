const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const androidDir = path.join(process.cwd(), 'android');
if (!fs.existsSync(androidDir)) {
  console.error('android/ directory not found. Run "npx cap add android" first.');
  process.exit(1);
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createOmniFileIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);

  function setPixel(x, y, r, g, b, a = 255) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    const alpha = a / 255;
    rgba[idx] = Math.round(rgba[idx] * (1 - alpha) + r * alpha);
    rgba[idx + 1] = Math.round(rgba[idx + 1] * (1 - alpha) + g * alpha);
    rgba[idx + 2] = Math.round(rgba[idx + 2] * (1 - alpha) + b * alpha);
    rgba[idx + 3] = Math.max(rgba[idx + 3], a);
  }

  function fillRect(x0, y0, w, h, r, g, b, a = 255) {
    const startX = Math.max(0, Math.floor(x0));
    const endX = Math.min(size - 1, Math.ceil(x0 + w));
    const startY = Math.max(0, Math.floor(y0));
    const endY = Math.min(size - 1, Math.ceil(y0 + h));
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        setPixel(x, y, r, g, b, a);
      }
    }
  }

  function fillCircle(cx, cy, rad, r, g, b, a = 255) {
    const minX = Math.max(0, Math.floor(cx - rad - 1));
    const maxX = Math.min(size - 1, Math.ceil(cx + rad + 1));
    const minY = Math.max(0, Math.floor(cy - rad - 1));
    const maxY = Math.min(size - 1, Math.ceil(cy + rad + 1));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= rad * rad) {
          setPixel(x, y, r, g, b, a);
        }
      }
    }
  }

  // Deep navy background (#0f172a)
  fillRect(0, 0, size, size, 15, 23, 42, 255);

  const u = size / 64;

  // Document sheet behind folder (#f8fafc) & teal corner (#14b8a6)
  fillRect(21 * u, 13 * u, 20 * u, 15 * u, 248, 250, 252, 255);
  fillRect(36 * u, 13 * u, 5 * u, 5 * u, 20, 184, 166, 255);

  // Folder tab & body (#2563eb / #3b82f6)
  fillRect(11 * u, 18 * u, 15 * u, 6 * u, 37, 99, 235, 255);
  fillRect(11 * u, 22 * u, 42 * u, 29 * u, 37, 99, 235, 255);
  fillRect(11 * u, 27 * u, 42 * u, 24 * u, 59, 130, 246, 255);

  // White 'O' ring emblem
  fillCircle(25 * u, 39 * u, 8.5 * u, 255, 255, 255, 255);
  fillCircle(25 * u, 39 * u, 4.5 * u, 59, 130, 246, 255);

  // Upward diagonal arrow (#38bdf8)
  const steps = Math.max(20, Math.ceil(22 * u));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = (34 + t * 14) * u;
    const py = (45 - t * 15) * u;
    fillCircle(px, py, 2.1 * u, 56, 189, 248, 255);
  }
  fillCircle(48 * u, 30 * u, 2.2 * u, 56, 189, 248, 255);
  fillCircle(41 * u, 30 * u, 2.0 * u, 56, 189, 248, 255);
  fillCircle(48 * u, 37 * u, 2.0 * u, 56, 189, 248, 255);

  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

// 1. Patch variables.gradle for Android 13+ (API 33+)
const varsPath = path.join(androidDir, 'variables.gradle');
if (fs.existsSync(varsPath)) {
  let vars = fs.readFileSync(varsPath, 'utf8');
  vars = vars.replace(/minSdkVersion\s*=\s*\d+/g, 'minSdkVersion = 33');
  vars = vars.replace(/compileSdkVersion\s*=\s*\d+/g, 'compileSdkVersion = 34');
  vars = vars.replace(/targetSdkVersion\s*=\s*\d+/g, 'targetSdkVersion = 34');
  fs.writeFileSync(varsPath, vars, 'utf8');
  console.log('Patched variables.gradle for Android 13+ (minSdk 33, targetSdk 34).');
}

// 2. Patch AndroidManifest.xml safely without breaking existing attributes
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  const permissionsToAdd = [
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
    '<uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />'
  ];

  for (const perm of permissionsToAdd) {
    const match = perm.match(/android:name="([^"]+)"/);
    const permName = match ? match[1] : null;
    if (permName && !manifest.includes(permName)) {
      manifest = manifest.replace(/<application(\s|>)/, `    ${perm}\n\n    <application$1`);
    }
  }

  if (!manifest.includes('android:requestLegacyExternalStorage')) {
    manifest = manifest.replace(/<application(\s|>)/, '<application android:requestLegacyExternalStorage="true"$1');
  }

  // 2b. Register OmniFile as a target in the Android share sheet (single + multiple files).
  if (!manifest.includes('android.intent.action.SEND')) {
    const activityRe = /<activity[^>]*android:name="\.MainActivity"[^>]*>[\s\S]*?<\/activity>/;
    const activityMatch = manifest.match(activityRe);
    if (activityMatch) {
      let block = activityMatch[0];
      if (!/android:exported="true"/.test(block)) {
        block = block.replace(/<activity\b/, '<activity android:exported="true"');
      }
      const shareFilters = [
        '            <intent-filter>',
        '                <action android:name="android.intent.action.SEND" />',
        '                <category android:name="android.intent.category.DEFAULT" />',
        '                <data android:mimeType="*/*" />',
        '            </intent-filter>',
        '            <intent-filter>',
        '                <action android:name="android.intent.action.SEND_MULTIPLE" />',
        '                <category android:name="android.intent.category.DEFAULT" />',
        '                <data android:mimeType="*/*" />',
        '            </intent-filter>'
      ].join('\n');
      block = block.replace(/<\/intent-filter>\s*<\/activity>/, `</intent-filter>\n${shareFilters}\n        </activity>`);
      manifest = manifest.replace(activityMatch[0], block);
    }
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Patched AndroidManifest.xml with Android 13+ storage permissions and share intent filters.');
}

// 2c. Replace MainActivity.java with a version that receives files shared from other apps.
// The activity copies each shared file (content:// or file://) into the app's private files
// directory and drops a small JSON manifest that the web layer picks up and imports.
function findMainActivityJava(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivityJava(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

const javaRoot = path.join(androidDir, 'app', 'src', 'main', 'java');
const mainJavaPath = findMainActivityJava(javaRoot);
if (mainJavaPath) {
  const relative = path.relative(javaRoot, mainJavaPath);
  const packageName = path.dirname(relative).split(path.sep).join('.');
  const javaSource = `package ${packageName};

import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Log;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * OmniFile MainActivity.
 *
 * Besides hosting the Capacitor WebView it registers as a share target so that
 * choosing OmniFile from another app's share sheet imports the shared file(s)
 * straight into the OmniFile workspace.
 */
public class MainActivity extends BridgeActivity {
    private static final String TAG = "OmniFileShare";
    private static final String INCOMING_DIR = "omnifile-incoming";

    private int batchCounter = 0;

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null) return;
        setIntent(intent);

        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            return;
        }

        JSONArray entries = buildEntries(intent);

        // Some apps share plain text instead of a file URI - store it as a .txt file.
        if (entries.length() == 0) {
            CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (text != null && text.length() > 0) {
                JSONObject textEntry = buildTextEntry(text.toString());
                if (textEntry != null) entries.put(textEntry);
            }
        }

        publish(entries);
    }

    private JSONArray buildEntries(Intent intent) {
        JSONArray entries = new JSONArray();
        String mime = intent.getType() == null ? "" : intent.getType();

        for (Uri uri : extractUris(intent)) {
            try {
                byte[] bytes = readUriBytes(uri);
                String displayName = sanitize(resolveDisplayName(uri));

                File base = new File(getFilesDir(), INCOMING_DIR);
                if (!base.exists()) base.mkdirs();

                String storedName = System.currentTimeMillis() + "_" + (++batchCounter) + "__" + displayName;
                File out = new File(base, storedName);
                try (OutputStream os = new FileOutputStream(out)) {
                    os.write(bytes);
                }

                JSONObject entry = new JSONObject();
                entry.put("name", displayName);
                entry.put("path", INCOMING_DIR + "/" + storedName);
                entry.put("mime", mime);
                entries.put(entry);
            } catch (Exception ex) {
                Log.e(TAG, "Failed to import shared file " + uri, ex);
            }
        }
        return entries;
    }

    private JSONObject buildTextEntry(String text) {
        try {
            File base = new File(getFilesDir(), INCOMING_DIR);
            if (!base.exists()) base.mkdirs();

            String name = "shared_text_" + System.currentTimeMillis() + ".txt";
            String storedName = System.currentTimeMillis() + "_" + (++batchCounter) + "__" + name;
            File out = new File(base, storedName);
            try (OutputStream os = new FileOutputStream(out)) {
                os.write(text.getBytes(StandardCharsets.UTF_8));
            }

            JSONObject entry = new JSONObject();
            entry.put("name", name);
            entry.put("path", INCOMING_DIR + "/" + storedName);
            entry.put("mime", "text/plain");
            return entry;
        } catch (Exception ex) {
            Log.e(TAG, "Failed to store shared text", ex);
            return null;
        }
    }

    private List<Uri> extractUris(Intent intent) {
        List<Uri> uris = new ArrayList<>();
        try {
            if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
                ArrayList<Uri> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri.class);
                if (many != null) uris.addAll(many);
            } else {
                Uri one = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
                if (one != null) uris.add(one);
            }

            if (uris.isEmpty() && intent.getClipData() != null) {
                ClipData clip = intent.getClipData();
                for (int i = 0; i < clip.getItemCount(); i++) {
                    Uri uri = clip.getItemAt(i).getUri();
                    if (uri != null) uris.add(uri);
                }
            }
        } catch (Exception ex) {
            Log.e(TAG, "Failed to read shared URIs", ex);
        }
        return uris;
    }

    private byte[] readUriBytes(Uri uri) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        InputStream in = null;
        try {
            in = getContentResolver().openInputStream(uri);
            if (in == null) throw new java.io.IOException("Cannot open shared URI: " + uri);

            byte[] buffer = new byte[16384];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            return out.toByteArray();
        } finally {
            if (in != null) {
                try { in.close(); } catch (Exception ignored) {}
            }
            out.close();
        }
    }

    private String resolveDisplayName(Uri uri) {
        String name = null;
        try {
            Cursor cursor = getContentResolver().query(uri, null, null, null, null);
            if (cursor != null) {
                try {
                    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (idx >= 0 && cursor.moveToFirst()) name = cursor.getString(idx);
                } finally {
                    cursor.close();
                }
            }
        } catch (Exception ignored) {}

        if (name == null || name.isEmpty()) {
            String last = uri.getLastPathSegment();
            if (last != null && !last.isEmpty()) name = last;
        }
        return (name == null || name.isEmpty()) ? "shared_file" : name;
    }

    private String sanitize(String name) {
        StringBuilder sb = new StringBuilder();
        for (char c : name.toCharArray()) {
            if (c == '/' || c == '\\\\' || c < 32) sb.append('_');
            else sb.append(c);
        }
        String clean = sb.toString().trim();
        return clean.isEmpty() ? "shared_file" : clean;
    }

    private void publish(JSONArray entries) {
        if (entries == null || entries.length() == 0) return;
        try {
            File base = new File(getFilesDir(), INCOMING_DIR);
            if (!base.exists()) base.mkdirs();

            File manifest = new File(base, "manifest_" + System.currentTimeMillis() + "_" + (++batchCounter) + ".json");
            try (OutputStream os = new FileOutputStream(manifest)) {
                os.write(entries.toString().getBytes(StandardCharsets.UTF_8));
            }

            // Ping the running WebView so an already-open app imports immediately.
            Bridge bridge = getBridge();
            if (bridge != null) {
                bridge.eval("window.__omnifileCheckShared && window.__omnifileCheckShared();", null);
            }
        } catch (Exception ex) {
            Log.e(TAG, "Failed to publish shared files", ex);
        }
    }
}
`;
  fs.writeFileSync(mainJavaPath, javaSource, 'utf8');
  console.log('Patched MainActivity.java to receive files from the Android share sheet.');
}

// 3. Generate & write Android launcher icons programmatically in code
const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
const mipmapSpecs = [
  { dir: 'mipmap-mdpi', px: 48 },
  { dir: 'mipmap-hdpi', px: 72 },
  { dir: 'mipmap-xhdpi', px: 96 },
  { dir: 'mipmap-xxhdpi', px: 144 },
  { dir: 'mipmap-xxxhdpi', px: 192 }
];

for (const { dir, px } of mipmapSpecs) {
  const targetDir = path.join(resDir, dir);
  if (fs.existsSync(targetDir)) {
    const pngBuffer = createOmniFileIconPng(px);
    fs.writeFileSync(path.join(targetDir, 'ic_launcher.png'), pngBuffer);
    fs.writeFileSync(path.join(targetDir, 'ic_launcher_round.png'), pngBuffer);
    fs.writeFileSync(path.join(targetDir, 'ic_launcher_foreground.png'), pngBuffer);
  }
}
console.log('Generated code-based Android mipmap launcher icons.');

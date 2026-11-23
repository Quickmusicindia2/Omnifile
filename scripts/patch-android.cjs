const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const androidDir = path.join(process.cwd(), 'android');
if (!fs.existsSync(androidDir)) {
  console.error('android/ directory not found. Run "npx cap add android" first.');
  process.exit(1);
}

// Pure Node.js PNG encoder for generating launcher icons directly in code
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

  // Document sheet behind folder (#f8fafc)
  fillRect(21 * u, 13 * u, 20 * u, 15 * u, 248, 250, 252, 255);
  // Teal corner accent (#14b8a6)
  fillRect(36 * u, 13 * u, 5 * u, 5 * u, 20, 184, 166, 255);

  // Folder tab & body (#2563eb)
  fillRect(11 * u, 18 * u, 15 * u, 6 * u, 37, 99, 235, 255);
  fillRect(11 * u, 22 * u, 42 * u, 29 * u, 37, 99, 235, 255);
  // Lighter front folder flap (#3b82f6)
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

  // Build scanlines with filter byte 0
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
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

// 2. Patch AndroidManifest.xml for Storage & Media Permissions on Android 13+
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
    const permName = perm.match(/android:name="([^"]+)"/)[1];
    if (!manifest.includes(permName)) {
      manifest = manifest.replace(
        '<application',
        `    ${perm}

    <application`
      );
    }
  }

  if (!manifest.includes('android:requestLegacyExternalStorage')) {
    manifest = manifest.replace(
      '<application',
      '<application
        android:requestLegacyExternalStorage="true"'
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Patched AndroidManifest.xml with Android 13+ storage permissions.');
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

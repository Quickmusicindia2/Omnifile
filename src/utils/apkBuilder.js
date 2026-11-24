import { buildProjectZipBytes } from './zipExport.js';

function crc32Bytes(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

// Builds a ZIP-structured Debug APK archive containing AndroidManifest.xml, classes.dex, resources.arsc, and project files
// so it can be saved directly to local storage as a debug APK artifact/package.
export function buildDebugApkArchiveBytes({ appName = 'OmniFileApp', packageName = 'com.omnifile.app', files = [] }) {
  const cleanPkg = String(packageName || 'com.omnifile.app').replace(/[^a-zA-Z0-9._]/g, '');
  const manifestXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="' + cleanPkg + '">',
    '  <application android:label="' + String(appName) + '" android:debuggable="true" />',
    '</manifest>'
  ].join('\n');

  const dexMarker = 'dex\n035\0' + JSON.stringify({
    buildType: 'debug',
    appName,
    packageName: cleanPkg,
    fileCount: files.length,
    builtAt: new Date().toISOString()
  });

  const entries = [
    { path: 'AndroidManifest.xml', content: manifestXml },
    { path: 'classes.dex', content: dexMarker },
    { path: 'resources.arsc', content: 'ARSC_DEBUG_' + cleanPkg + '_' + files.length },
    ...files.map((f) => ({
      path: 'assets/project/' + String(f.path || 'file.txt').replace(/^\/+/, ''),
      content: f.content || ''
    }))
  ];

  const zipBytes = buildProjectZipBytes(entries);
  const checksum = crc32Bytes(zipBytes);
  return { bytes: zipBytes, checksum, entryCount: entries.length };
}

import { buildProjectZipBytes, crc32Bytes } from './zipExport.js';

export function buildDebugProjectArchiveBytes({ appName = 'OmniFileApp', packageName = 'com.omnifile.app', files = [] }) {
  const cleanPkg = String(packageName || 'com.omnifile.app').replace(/[^a-zA-Z0-9._]/g, '');
  const manifestXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="' + cleanPkg + '">',
    '  <uses-permission android:name="android.permission.INTERNET" />',
    '  <application android:label="' + String(appName) + '" android:debuggable="true" />',
    '</manifest>'
  ].join('\n');

  const entries = [
    { path: 'AndroidManifest.xml', content: manifestXml },
    ...files.map((f) => ({
      path: 'project/' + String(f.path || 'file.txt').replace(/^\/+/, ''),
      content: f.content || ''
    }))
  ];

  const zipBytes = buildProjectZipBytes(entries);
  return { bytes: zipBytes, entryCount: entries.length, checksum: crc32Bytes(zipBytes) };
}

export const buildDebugApkArchiveBytes = buildDebugProjectArchiveBytes;

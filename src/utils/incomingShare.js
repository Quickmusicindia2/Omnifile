import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { detectFileCategory, isBinaryExtension } from './fileTypes.js';
import { decodeAndroidBinaryXmlToText, isAndroidBinaryXml } from './universalDecoder.js';

const INCOMING_DIR = 'omnifile-incoming';
const MANIFEST_PREFIX = 'manifest_';

const MIME_EXTENSIONS = [
  [/\/pdf$/, 'pdf'],
  [/^text\/plain/, 'txt'],
  [/^text\/csv/, 'csv'],
  [/^application\/json/, 'json'],
  [/^application\/xml|^\w+\/[\w.+-]+\+xml$/, 'xml'],
  [/^application\/zip/, 'zip'],
  [/^image\/jpeg/, 'jpg'],
  [/^image\/png/, 'png'],
  [/^image\/gif/, 'gif'],
  [/^image\/webp/, 'webp'],
  [/^audio\/mpeg/, 'mp3'],
  [/^video\/mp4/, 'mp4']
];

function normalizeName(name, mime) {
  let result = String(name || '').trim() || 'shared_file';
  if (!result.includes('.')) {
    const match = MIME_EXTENSIONS.find(([re]) => re.test(String(mime || '')));
    if (match) result += `.${match[1]}`;
  }
  return result;
}

function base64ToBytes(base64) {
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function looksTextual(bytes) {
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 0) return false;
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch (err) {
    return false;
  }
}

function fileRecordFor(name, bytes) {
  if (isAndroidBinaryXml(bytes)) {
    return { name, content: decodeAndroidBinaryXmlToText(bytes), isBinary: false };
  }

  const category = detectFileCategory(name);
  if (category === 'pdf' || category === 'binary' || isBinaryExtension(name) || !looksTextual(bytes)) {
    return { name, content: bytes, isBinary: true };
  }

  return { name, content: new TextDecoder('utf-8', { fatal: false }).decode(bytes), isBinary: false };
}

/**
 * Read every share batch written by MainActivity, convert each file into an
 * OmniFile workspace record, and remove the temporary files afterwards.
 */
export async function consumeSharedFiles() {
  if (!Capacitor.isNativePlatform()) return [];

  let entries;
  try {
    const listing = await Filesystem.readdir({ path: INCOMING_DIR, directory: Directory.Data });
    entries = (listing.files || []).filter(
      (f) => f.name.startsWith(MANIFEST_PREFIX) && f.name.endsWith('.json')
    );
  } catch (err) {
    return [];
  }

  const records = [];
  for (const manifest of entries) {
    let batch = [];
    try {
      const res = await Filesystem.readFile({
        path: `${INCOMING_DIR}/${manifest.name}`,
        directory: Directory.Data,
        encoding: Encoding.UTF8
      });
      const parsed = JSON.parse(res.data);
      if (Array.isArray(parsed)) batch = parsed;
    } catch (err) {
      console.warn('OmniFile: could not read share manifest', err);
    }

    // Delete the batch up front so a crash or slow import cannot replay it forever.
    try {
      await Filesystem.deleteFile({
        path: `${INCOMING_DIR}/${manifest.name}`,
        directory: Directory.Data
      });
    } catch (err) {
      console.warn('OmniFile: could not remove share manifest', err);
    }

    for (const item of batch) {
      if (!item || !item.path) continue;
      try {
        const res = await Filesystem.readFile({ path: item.path, directory: Directory.Data });
        const bytes = base64ToBytes(res.data);
        records.push(fileRecordFor(normalizeName(item.name, item.mime), bytes));
      } catch (err) {
        console.warn('OmniFile: could not read shared file', item, err);
      }
      try {
        await Filesystem.deleteFile({ path: item.path, directory: Directory.Data });
      } catch (err) {
        console.warn('OmniFile: could not remove temporary shared file', err);
      }
    }
  }

  return records;
}

/**
 * Watch for share batches. onFiles receives an array of workspace-ready records.
 * Native calls window.__omnifileCheckShared() on a new intent; the timer and
 * visibility listener cover the case where the WebView was not ready yet.
 */
export function installSharedFileWatcher(onFiles) {
  if (!Capacitor.isNativePlatform()) return;

  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      const records = await consumeSharedFiles();
      if (records.length) await onFiles(records);
    } catch (err) {
      console.error('OmniFile: shared file import failed', err);
    } finally {
      busy = false;
    }
  };

  window.__omnifileCheckShared = run;
  window.addEventListener('omnifile-shared-files', run);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) run();
  });
  setInterval(run, 1500);
  run();
}

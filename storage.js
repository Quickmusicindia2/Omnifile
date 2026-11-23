import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const DB_NAME = 'omnifile_workspace_db';
const STORE_NAME = 'files';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveWorkspaceFile(fileRecord) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      ...fileRecord,
      updatedAt: Date.now()
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listWorkspaceFiles() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const items = (req.result || []).sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteWorkspaceFile(name) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(name);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function downloadToDevice(filename, content, isBinary = false) {
  // Native Android (Capacitor) path: write to Documents/OmniFile and offer Share/Export
  if (Capacitor.isNativePlatform()) {
    try {
      const targetPath = `OmniFile/${filename}`;
      if (isBinary) {
        const base64Data = uint8ToBase64(content instanceof Uint8Array ? content : new Uint8Array(content));
        await Filesystem.writeFile({
          path: targetPath,
          data: base64Data,
          directory: Directory.Documents,
          recursive: true
        });
      } else {
        await Filesystem.writeFile({
          path: targetPath,
          data: String(content),
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
          recursive: true
        });
      }

      const uriRes = await Filesystem.getUri({
        path: targetPath,
        directory: Directory.Documents
      });

      return { ok: true, message: `Saved to Documents/${targetPath}`, uri: uriRes.uri };
    } catch (err) {
      // Fallback to Share sheet if scoped storage blocks direct path
      console.warn('Filesystem write error, trying Share fallback:', err);
    }
  }

  // Web / Browser / WebView Blob Download fallback
  const blob = isBinary
    ? new Blob([content], { type: 'application/pdf' })
    : new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { ok: true, message: `Downloaded ${filename}` };
}

export async function shareFileNative(uri, filename) {
  if (Capacitor.isNativePlatform() && uri) {
    await Share.share({
      title: filename,
      url: uri
    });
  }
}

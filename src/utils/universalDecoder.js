// Universal File & Binary Decoder Engine for OmniFile Studio
// Decodes any file format: classic decks (PPT/PPTX/ODP), Office docs (DOC/DOCX/XLS/XLSX/ODT/ODS),
// Android packages (APK/DEX/AAB/ARSC), archives (ZIP/JAR/EPUB/TAR/GZ), databases (SQLite),
// media/fonts/executables, and UTF-8 / UTF-16LE / UTF-16BE / Windows-1252 / Base64 / Hex text.

const MAGIC_SIGNATURES = [
  { bytes: [0x50, 0x4b, 0x03, 0x04], type: 'ZIP / Office OpenXML / APK / JAR / EPUB Container', category: 'archive-zip', mime: 'application/zip' },
  { bytes: [0x50, 0x4b, 0x05, 0x06], type: 'ZIP Archive (Empty)', category: 'archive-zip', mime: 'application/zip' },
  { bytes: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], type: 'Microsoft Compound File Binary (Classic .PPT / .DOC / .XLS / .MSG)', category: 'ole2-classic', mime: 'application/vnd.ms-office' },
  { bytes: [0x25, 0x50, 0x44, 0x46, 0x2d], type: 'PDF Document (%PDF-)', category: 'pdf', mime: 'application/pdf' },
  { bytes: [0x64, 0x65, 0x78, 0x0a], type: 'Android Dalvik Executable (classes.dex)', category: 'android-dex', mime: 'application/vnd.android.dex' },
  { bytes: [0x03, 0x00, 0x08, 0x00], type: 'Android Binary XML (AXML)', category: 'android-axml', mime: 'application/xml' },
  { bytes: [0x02, 0x00, 0x0c, 0x00], type: 'Android Compiled Resources (resources.arsc)', category: 'android-arsc', mime: 'application/octet-stream' },
  { bytes: [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33], type: 'SQLite 3 Database (.db / .sqlite)', category: 'sqlite', mime: 'application/vnd.sqlite3' },
  { bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], type: 'PNG Image', category: 'image', mime: 'image/png' },
  { bytes: [0xff, 0xd8, 0xff], type: 'JPEG Image', category: 'image', mime: 'image/jpeg' },
  { bytes: [0x47, 0x49, 0x46, 0x38], type: 'GIF Image', category: 'image', mime: 'image/gif' },
  { bytes: [0x52, 0x49, 0x46, 0x46], type: 'RIFF Multimedia Container (WEBP / WAV / AVI)', category: 'media', mime: 'application/octet-stream' },
  { bytes: [0x1f, 0x8b], type: 'GZIP Compressed Archive (.gz / .tgz)', category: 'gzip', mime: 'application/gzip' },
  { bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], type: '7-Zip Archive (.7z)', category: 'archive', mime: 'application/x-7z-compressed' },
  { bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07], type: 'RAR Archive (.rar)', category: 'archive', mime: 'application/vnd.rar' },
  { bytes: [0x7f, 0x45, 0x4c, 0x46], type: 'ELF Native Binary / Shared Library (.so / Linux)', category: 'executable', mime: 'application/x-elf' },
  { bytes: [0x4d, 0x5a], type: 'Windows PE Executable / DLL (.exe / .dll)', category: 'executable', mime: 'application/vnd.microsoft.portable-executable' },
  { bytes: [0xca, 0xfe, 0xba, 0xbe], type: 'Java Compiled Class (.class) / Mach-O Universal', category: 'java-class', mime: 'application/java-vm' },
  { bytes: [0x00, 0x61, 0x73, 0x6d], type: 'WebAssembly Binary (.wasm)', category: 'wasm', mime: 'application/wasm' },
  { bytes: [0x49, 0x44, 0x33], type: 'MP3 Audio (ID3v2)', category: 'audio', mime: 'audio/mpeg' },
  { bytes: [0x4f, 0x67, 0x67, 0x53], type: 'OGG / Opus Media Container', category: 'audio', mime: 'audio/ogg' },
  { bytes: [0x66, 0x4c, 0x61, 0x43], type: 'FLAC Lossless Audio', category: 'audio', mime: 'audio/flac' },
  { bytes: [0x00, 0x01, 0x00, 0x00], type: 'TrueType Font (.ttf)', category: 'font', mime: 'font/ttf' },
  { bytes: [0x4f, 0x54, 0x54, 0x4f], type: 'OpenType Font (.otf)', category: 'font', mime: 'font/otf' },
  { bytes: [0x77, 0x4f, 0x46, 0x46], type: 'WOFF Web Font (.woff)', category: 'font', mime: 'font/woff' },
  { bytes: [0x77, 0x4f, 0x46, 0x32], type: 'WOFF2 Web Font (.woff2)', category: 'font', mime: 'font/woff2' }
];

export function detectBinarySignature(bytes, filename = '') {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const ext = (filename.split('.').pop() || '').toLowerCase();

  for (const sig of MAGIC_SIGNATURES) {
    if (u8.length >= sig.bytes.length) {
      let match = true;
      for (let i = 0; i < sig.bytes.length; i++) {
        if (u8[i] !== sig.bytes[i]) {
          match = false;
          break;
        }
      }
      if (match) {
        if (sig.category === 'archive-zip') {
          if (ext === 'pptx' || ext === 'pptm') return { ...sig, type: 'PowerPoint Presentation Deck (.pptx)' };
          if (ext === 'docx' || ext === 'docm') return { ...sig, type: 'Word Document (.docx)' };
          if (ext === 'xlsx' || ext === 'xlsm') return { ...sig, type: 'Excel Workbook (.xlsx)' };
          if (ext === 'odp') return { ...sig, type: 'OpenDocument Presentation Deck (.odp)' };
          if (ext === 'odt') return { ...sig, type: 'OpenDocument Text (.odt)' };
          if (ext === 'ods') return { ...sig, type: 'OpenDocument Spreadsheet (.ods)' };
          if (ext === 'apk') return { ...sig, type: 'Android Application Package (.apk)' };
          if (ext === 'aab') return { ...sig, type: 'Android App Bundle (.aab)' };
          if (ext === 'jar') return { ...sig, type: 'Java Archive (.jar)' };
          if (ext === 'epub') return { ...sig, type: 'EPUB E-Book (.epub)' };
        }
        return sig;
      }
    }
  }

  // Check MP4 / MOV ftyp box at offset 4
  if (u8.length >= 12 && u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70) {
    return { bytes: [], type: 'ISO Base Media / MP4 / MOV Video', category: 'video', mime: 'video/mp4' };
  }

  // Check BOM encodings
  if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) {
    return { bytes: [], type: 'UTF-8 Text with BOM', category: 'text', mime: 'text/plain;charset=utf-8' };
  }
  if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) {
    return { bytes: [], type: 'UTF-16 Little Endian Text', category: 'text-utf16le', mime: 'text/plain;charset=utf-16le' };
  }
  if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) {
    return { bytes: [], type: 'UTF-16 Big Endian Text', category: 'text-utf16be', mime: 'text/plain;charset=utf-16be' };
  }

  // Heuristic: check if mostly printable text vs raw binary
  const sampleLen = Math.min(u8.length, 4096);
  if (sampleLen === 0) {
    return { bytes: [], type: 'Empty File (0 bytes)', category: 'text', mime: 'text/plain' };
  }
  let nullCount = 0;
  let ctrlCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = u8[i];
    if (b === 0) nullCount++;
    else if (b < 32 && b !== 9 && b !== 10 && b !== 13) ctrlCount++;
  }
  if (nullCount === 0 && ctrlCount / sampleLen < 0.03) {
    return { bytes: [], type: `Source Code / Plain Text (.${ext || 'txt'})`, category: 'text', mime: 'text/plain' };
  }

  return { bytes: [], type: `Binary / Proprietary Format (.${ext || 'bin'})`, category: 'binary', mime: 'application/octet-stream' };
}

export function decodeTextWithEncoding(bytes, encoding = 'auto') {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  let chosen = encoding;

  if (chosen === 'auto') {
    if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) chosen = 'utf-16le';
    else if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) chosen = 'utf-16be';
    else {
      // Check alternating zero bytes heuristic for BOM-less UTF-16LE (common in classic Windows .PPT/.DOC)
      let evenZeros = 0;
      let oddZeros = 0;
      const lim = Math.min(u8.length, 512);
      for (let i = 0; i < lim; i++) {
        if (u8[i] === 0) {
          if (i % 2 === 0) evenZeros++;
          else oddZeros++;
        }
      }
      if (lim >= 16 && oddZeros > lim * 0.3 && evenZeros < lim * 0.05) {
        chosen = 'utf-16le';
      } else {
        chosen = 'utf-8';
      }
    }
  }

  try {
    const decoder = new TextDecoder(chosen, { fatal: false });
    return { text: decoder.decode(u8), encodingUsed: chosen };
  } catch (_) {
    const fallback = new TextDecoder('utf-8', { fatal: false });
    return { text: fallback.decode(u8), encodingUsed: 'utf-8' };
  }
}

export async function inflateRawBytes(compressedBytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream not supported in this WebView');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressedBytes);
  writer.close();
  const resp = new Response(ds.readable);
  const buf = await resp.arrayBuffer();
  return new Uint8Array(buf);
}

export async function inflateGzipBytes(gzipBytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream not supported in this WebView');
  }
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  writer.write(gzipBytes);
  writer.close();
  const resp = new Response(ds.readable);
  const buf = await resp.arrayBuffer();
  return new Uint8Array(buf);
}

// Parse ZIP-based containers (PPTX, ODP, DOCX, XLSX, APK, JAR, EPUB, ZIP)
export async function parseZipContainerEntries(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  // Locate End of Central Directory (EOCD: 0x06054b50) scanning backwards
  let eocdOffset = -1;
  const minScan = Math.max(0, u8.length - 65557);
  for (let i = u8.length - 22; i >= minScan; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  const entries = [];
  if (eocdOffset !== -1) {
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    let ptr = cdOffset;

    for (let idx = 0; idx < totalEntries && ptr + 46 <= u8.length; idx++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const compression = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const uncompSize = view.getUint32(ptr + 24, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      const path = decoder.decode(u8.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      entries.push({
        path,
        compression,
        compSize,
        uncompSize,
        localHeaderOffset,
        isDirectory: path.endsWith('/')
      });
    }
    return entries;
  }

  // Fallback: scan Local File Headers (0x04034b50) sequentially
  let pos = 0;
  while (pos + 30 <= u8.length) {
    if (view.getUint32(pos, true) !== 0x04034b50) break;
    const compression = view.getUint16(pos + 8, true);
    const compSize = view.getUint32(pos + 18, true);
    const uncompSize = view.getUint32(pos + 22, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const path = decoder.decode(u8.subarray(pos + 30, pos + 30 + nameLen));
    entries.push({
      path,
      compression,
      compSize,
      uncompSize,
      localHeaderOffset: pos,
      isDirectory: path.endsWith('/')
    });
    pos += 30 + nameLen + extraLen + compSize;
  }
  return entries;
}

export async function extractZipEntryBytes(zipBytes, entry) {
  const u8 = zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes || []);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const off = entry.localHeaderOffset;
  if (off + 30 > u8.length || view.getUint32(off, true) !== 0x04034b50) {
    throw new Error('Invalid local file header for ' + entry.path);
  }
  const nameLen = view.getUint16(off + 26, true);
  const extraLen = view.getUint16(off + 28, true);
  const dataStart = off + 30 + nameLen + extraLen;
  const slice = u8.subarray(dataStart, dataStart + entry.compSize);

  if (entry.compression === 0) {
    return slice;
  }
  if (entry.compression === 8) {
    return await inflateRawBytes(slice);
  }
  throw new Error('Unsupported ZIP compression method: ' + entry.compression);
}

// Extract clean readable text from XML tags (used for PPTX slides, ODP presentations, DOCX, XLSX, SVG, XML)
export function stripXmlToReadableText(xmlString) {
  return String(xmlString || '')
    .replace(/<\/(a:p|text:p|w:p|p|h1|h2|h3|h4|li|tr|row)>/gi, '\n')
    .replace(/<\/(a:t|text:span|w:t|td|th|v|c)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Extract human-readable strings (ASCII + UTF-16LE) from ANY binary file (including classic .PPT, .DOC, .XLS, .DEX, .EXE, .SQLITE, .BIN)
export function extractReadableStrings(bytes, minLen = 4, maxStrings = 600) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const results = [];
  const seen = new Set();

  const pushUnique = (s) => {
    const clean = s.replace(/\s+/g, ' ').trim();
    if (clean.length >= minLen && !seen.has(clean)) {
      seen.add(clean);
      results.push(clean);
    }
  };

  // 1. Scan ASCII / UTF-8 printable runs
  let asciiBuf = [];
  for (let i = 0; i < u8.length && results.length < maxStrings; i++) {
    const b = u8[i];
    if ((b >= 32 && b <= 126) || b === 9) {
      asciiBuf.push(String.fromCharCode(b));
    } else {
      if (asciiBuf.length >= minLen) {
        pushUnique(asciiBuf.join(''));
      }
      asciiBuf = [];
    }
  }
  if (asciiBuf.length >= minLen && results.length < maxStrings) {
    pushUnique(asciiBuf.join(''));
  }

  // 2. Scan UTF-16LE strings (essential for classic Microsoft PowerPoint .PPT, .DOC, .XLS, and Windows binaries)
  let u16Buf = [];
  for (let i = 0; i + 1 < u8.length && results.length < maxStrings; i += 2) {
    const code = u8[i] | (u8[i + 1] << 8);
    const isPrintableLatin = code >= 32 && code <= 126;
    const isDevanagariOrUnicode = (code >= 0x0900 && code <= 0x097f) || (code >= 0x00a0 && code <= 0x024f);
    if (isPrintableLatin || isDevanagariOrUnicode) {
      u16Buf.push(String.fromCharCode(code));
    } else {
      if (u16Buf.length >= minLen) {
        pushUnique(u16Buf.join(''));
      }
      u16Buf = [];
    }
  }
  if (u16Buf.length >= minLen && results.length < maxStrings) {
    pushUnique(u16Buf.join(''));
  }

  return results;
}

// Format Hex + ASCII Inspector dump for any byte slice
export function formatHexDump(bytes, maxBytes = 4096) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const limit = Math.min(u8.length, maxBytes);
  const lines = [];

  for (let offset = 0; offset < limit; offset += 16) {
    const addr = offset.toString(16).toUpperCase().padStart(8, '0');
    const hexCols = [];
    let asciiCol = '';

    for (let j = 0; j < 16; j++) {
      if (offset + j < limit) {
        const b = u8[offset + j];
        hexCols.push(b.toString(16).toUpperCase().padStart(2, '0'));
        asciiCol += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
      } else {
        hexCols.push('  ');
        asciiCol += ' ';
      }
    }

    lines.push(`${addr}  ${hexCols.slice(0, 8).join(' ')}  ${hexCols.slice(8).join(' ')}  |${asciiCol}|`);
  }

  if (u8.length > maxBytes) {
    lines.push(`\n... Showing first ${maxBytes} of ${u8.length} total bytes ...`);
  }
  return lines.join('\n');
}

// High-level decoder pipeline for Classic Decks (.PPT / .PPTX / .ODP), Archives, Docs, and Any Binary File
export async function decodeUniversalFile(bytes, filename = 'file.bin') {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const sig = detectBinarySignature(u8, filename);
  const ext = (filename.split('.').pop() || '').toLowerCase();

  const report = {
    filename,
    sizeBytes: u8.length,
    detectedType: sig.type,
    category: sig.category,
    mime: sig.mime,
    archiveEntries: [],
    extractedSlidesOrSections: [],
    extractedStrings: [],
    decodedText: '',
    hexDump: formatHexDump(u8, 4096)
  };

  // Case 1: ZIP-based containers (PPTX, ODP, DOCX, XLSX, APK, JAR, EPUB, ZIP)
  if (sig.category === 'archive-zip') {
    try {
      const entries = await parseZipContainerEntries(u8);
      report.archiveEntries = entries;

      // Check for Presentation Deck slides (PPTX: ppt/slides/slide1.xml... or ODP: content.xml)
      const slideEntries = entries
        .filter((e) => !e.isDirectory && /^ppt\/slides\/slide\d+\.xml$/i.test(e.path))
        .sort((a, b) => {
          const na = parseInt(a.path.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
          const nb = parseInt(b.path.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
          return na - nb;
        });

      if (slideEntries.length > 0) {
        report.detectedType = `Presentation Deck (${slideEntries.length} Slides • PPTX)`;
        for (let i = 0; i < slideEntries.length; i++) {
          const rawXmlBytes = await extractZipEntryBytes(u8, slideEntries[i]);
          const xmlStr = new TextDecoder('utf-8').decode(rawXmlBytes);
          const slideText = stripXmlToReadableText(xmlStr);
          report.extractedSlidesOrSections.push({
            title: `Slide ${i + 1} (${slideEntries[i].path})`,
            text: slideText || '(Empty slide or image-only slide)'
          });
        }
      } else {
        // Check ODP / ODT / ODS (`content.xml`), DOCX (`word/document.xml`), XLSX (`xl/sharedStrings.xml`), or EPUB HTML chapters
        const docTargets = entries.filter(
          (e) =>
            !e.isDirectory &&
            (/^(content\.xml|word\/document\.xml|xl\/sharedStrings\.xml)$/i.test(e.path) ||
              /\.(xhtml|html|htm|txt|md|json|xml|java|kt|js|py|css|properties|yml|yaml|gradle)$/i.test(e.path))
        ).slice(0, 20);

        for (const target of docTargets) {
          try {
            const rawBytes = await extractZipEntryBytes(u8, target);
            const rawStr = new TextDecoder('utf-8', { fatal: false }).decode(rawBytes);
            const clean = target.endsWith('.xml') || target.endsWith('.xhtml') || target.endsWith('.html')
              ? stripXmlToReadableText(rawStr)
              : rawStr.slice(0, 4000);
            if (clean.trim()) {
              report.extractedSlidesOrSections.push({
                title: target.path,
                text: clean.slice(0, 4000)
              });
            }
          } catch (_) {
            // Skip compressed entry if unsupported method
          }
        }
      }
    } catch (err) {
      report.extractedSlidesOrSections.push({
        title: 'Container Notice',
        text: 'Partial container inspection: ' + (err && err.message ? err.message : String(err))
      });
    }
  }

  // Case 2: GZIP archive (.gz / .tgz)
  if (sig.category === 'gzip') {
    try {
      const inflated = await inflateGzipBytes(u8);
      const { text } = decodeTextWithEncoding(inflated, 'auto');
      report.decodedText = text.slice(0, 30000);
      report.extractedSlidesOrSections.push({
        title: `Decompressed GZIP Payload (${inflated.length} bytes)`,
        text: text.slice(0, 8000)
      });
    } catch (err) {
      report.extractedSlidesOrSections.push({
        title: 'GZIP Notice',
        text: err && err.message ? err.message : 'Could not inflate GZIP stream'
      });
    }
  }

  // Case 3: Classic OLE2 Decks (.PPT / .DOC / .XLS) or ANY arbitrary binary format
  if (sig.category === 'ole2-classic' || ['ppt', 'doc', 'xls', 'pps', 'pot'].includes(ext)) {
    report.detectedType = `Classic Microsoft Office / Deck Binary (.${ext.toUpperCase()})`;
  }

  // Always extract human-readable ASCII + UTF-16LE strings for binary / classic files
  if (sig.category !== 'text') {
    report.extractedStrings = extractReadableStrings(u8, 4, 500);
  }

  // Always compute best-effort decoded text
  if (!report.decodedText) {
    const { text } = decodeTextWithEncoding(u8, 'auto');
    report.decodedText = text;
  }

  return report;
}

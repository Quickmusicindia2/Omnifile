// Universal File & Binary Decoder Engine for OmniFile Studio
// Includes real Android Binary XML (AXML) -> readable XML decoder, ZIP/APK/PPTX/DOCX/ODP container extractor,
// Classic binary/UTF-16LE string extractor, Charset converter, Hex inspector, and Base64/Hex/JWT codec.

const MAGIC_SIGNATURES = [
  { bytes: [0x50, 0x4b, 0x03, 0x04], type: 'ZIP / Office OpenXML / APK / JAR / EPUB Container', category: 'archive-zip', mime: 'application/zip' },
  { bytes: [0x50, 0x4b, 0x05, 0x06], type: 'ZIP Archive (Empty)', category: 'archive-zip', mime: 'application/zip' },
  { bytes: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], type: 'Microsoft Compound File Binary (Classic .PPT / .DOC / .XLS)', category: 'ole2-classic', mime: 'application/vnd.ms-office' },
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
  { bytes: [0x7f, 0x45, 0x4c, 0x46], type: 'ELF Native Binary / Shared Library (.so)', category: 'executable', mime: 'application/x-elf' },
  { bytes: [0x4d, 0x5a], type: 'Windows PE Executable / DLL (.exe / .dll)', category: 'executable', mime: 'application/vnd.microsoft.portable-executable' },
  { bytes: [0xca, 0xfe, 0xba, 0xbe], type: 'Java Compiled Class (.class)', category: 'java-class', mime: 'application/java-vm' },
  { bytes: [0x00, 0x61, 0x73, 0x6d], type: 'WebAssembly Binary (.wasm)', category: 'wasm', mime: 'application/wasm' }
];

export function isAndroidBinaryXml(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  return u8.length >= 8 && u8[0] === 0x03 && u8[1] === 0x00 && u8[2] === 0x08 && u8[3] === 0x00;
}

// Decode Android Binary XML (AXML) into readable XML text
export function decodeAndroidBinaryXmlToText(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (!isAndroidBinaryXml(u8)) return '';

  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const fileSize = view.getUint32(4, true);
  const limit = Math.min(u8.length, fileSize || u8.length);

  let strings = [];
  let resourceIds = [];
  const xmlLines = ['<?xml version="1.0" encoding="utf-8"?>'];
  let indent = 0;

  const escAttr = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const formatTypedValue = (type, data) => {
    switch (type) {
      case 0x03: // TYPE_STRING
        return strings[data] !== undefined ? strings[data] : `@str/${data}`;
      case 0x04: { // TYPE_FLOAT
        const fv = new DataView(new ArrayBuffer(4));
        fv.setUint32(0, data, true);
        const num = fv.getFloat32(0, true);
        return Number.isFinite(num) ? String(+num.toFixed(4)) : '0';
      }
      case 0x05: { // TYPE_DIMENSION
        const unit = data & 0xf;
        const val = (data >> 8) + ((data & 0xff) / 256);
        const units = ['px', 'dp', 'sp', 'pt', 'in', 'mm'];
        return `${+val.toFixed(2)}${units[unit] || 'px'}`;
      }
      case 0x10: // TYPE_INT_DEC
      case 0x11: // TYPE_INT_HEX
        return type === 0x11 ? `0x${data.toString(16)}` : String(data);
      case 0x12: // TYPE_INT_BOOLEAN
        return data !== 0 ? 'true' : 'false';
      case 0x1c: // TYPE_INT_COLOR_ARGB8
      case 0x1d: // TYPE_INT_COLOR_RGB8
      case 0x1e: // TYPE_INT_COLOR_ARGB4
      case 0x1f: // TYPE_INT_COLOR_RGB4
        return `#${(data >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;
      default:
        return data !== 0 ? String(data) : '';
    }
  };

  let offset = 8;
  while (offset + 8 <= limit) {
    const chunkType = view.getUint16(offset, true);
    const headerSize = view.getUint16(offset + 2, true);
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkSize < 8 || offset + chunkSize > limit) break;

    if (chunkType === 0x0001) {
      // RES_STRING_POOL_TYPE
      const stringCount = view.getUint32(offset + 8, true);
      const flags = view.getUint32(offset + 16, true);
      const stringsStart = offset + view.getUint32(offset + 20, true);
      const isUtf8 = (flags & (1 << 8)) !== 0;
      const decodedPool = [];

      for (let i = 0; i < stringCount; i++) {
        const strOffRel = view.getUint32(offset + headerSize + i * 4, true);
        const p = stringsStart + strOffRel;
        if (p >= offset + chunkSize) {
          decodedPool.push('');
          continue;
        }
        if (isUtf8) {
          let q = p;
          // Skip char length & byte length varints/bytes
          if (u8[q] & 0x80) q += 2;
          else q += 1;
          let byteLen = u8[q];
          if (byteLen & 0x80) {
            byteLen = ((byteLen & 0x7f) << 8) | u8[q + 1];
            q += 2;
          } else {
            q += 1;
          }
          const slice = u8.subarray(q, Math.min(limit, q + byteLen));
          decodedPool.push(new TextDecoder('utf-8', { fatal: false }).decode(slice));
        } else {
          // UTF-16LE length-prefixed string
          let charLen = view.getUint16(p, true);
          let q = p + 2;
          if (charLen & 0x8000) {
            charLen = ((charLen & 0x7fff) << 16) | view.getUint16(q, true);
            q += 2;
          }
          const chars = [];
          for (let c = 0; c < charLen && q + 1 < limit; c++, q += 2) {
            const code = view.getUint16(q, true);
            if (code !== 0) chars.push(String.fromCharCode(code));
          }
          decodedPool.push(chars.join(''));
        }
      }
      strings = decodedPool;
    } else if (chunkType === 0x0180) {
      // RES_XML_RESOURCE_MAP_TYPE
      const count = Math.floor((chunkSize - headerSize) / 4);
      for (let i = 0; i < count; i++) {
        resourceIds.push(view.getUint32(offset + headerSize + i * 4, true));
      }
    } else if (chunkType === 0x0102) {
      // RES_XML_START_ELEMENT_TYPE
      const nameIdx = view.getInt32(offset + 20, true);
      const attrStart = view.getUint16(offset + 24, true);
      const attrSize = view.getUint16(offset + 26, true);
      const attrCount = view.getUint16(offset + 28, true);

      const tagName = strings[nameIdx] || `element_${nameIdx}`;
      const pad = '  '.repeat(indent);
      const attrs = [];

      const attrBase = offset + 16 + attrStart;
      for (let a = 0; a < attrCount; a++) {
        const aOff = attrBase + a * attrSize;
        if (aOff + 20 > offset + chunkSize) break;
        const aNsIdx = view.getInt32(aOff, true);
        const aNameIdx = view.getInt32(aOff + 4, true);
        const aRawValIdx = view.getInt32(aOff + 8, true);
        const aValType = u8[aOff + 15];
        const aValData = view.getUint32(aOff + 16, true);

        const attrName = strings[aNameIdx] || `attr_${aNameIdx}`;
        const prefix = aNsIdx >= 0 && strings[aNsIdx] ? 'android:' : '';
        let valStr = '';
        if (aRawValIdx >= 0 && strings[aRawValIdx] !== undefined && strings[aRawValIdx] !== '') {
          valStr = strings[aRawValIdx];
        } else {
          valStr = formatTypedValue(aValType, aValData);
        }
        attrs.push(`${prefix}${attrName}="${escAttr(valStr)}"`);
      }

      const attrJoined = attrs.length ? ' ' + attrs.join(' ') : '';
      xmlLines.push(`${pad}<${tagName}${attrJoined}>`);
      indent++;
    } else if (chunkType === 0x0103) {
      // RES_XML_END_ELEMENT_TYPE
      indent = Math.max(0, indent - 1);
      const nameIdx = view.getInt32(offset + 20, true);
      const tagName = strings[nameIdx] || `element_${nameIdx}`;
      const pad = '  '.repeat(indent);
      xmlLines.push(`${pad}</${tagName}>`);
    } else if (chunkType === 0x0104) {
      // RES_XML_CDATA_TYPE
      const dataIdx = view.getInt32(offset + 16, true);
      const txt = strings[dataIdx] || '';
      if (txt.trim()) {
        xmlLines.push(`${'  '.repeat(indent)}${txt.trim()}`);
      }
    }

    offset += chunkSize;
  }

  return xmlLines.join('\n');
}

export function detectBinarySignature(bytes, filename = '') {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const ext = (filename.split('.').pop() || '').toLowerCase();

  if (isAndroidBinaryXml(u8)) {
    return { bytes: [0x03, 0x00, 0x08, 0x00], type: 'Android Binary XML (AXML)', category: 'android-axml', mime: 'application/xml' };
  }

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

  if (u8.length >= 12 && u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70) {
    return { bytes: [], type: 'ISO Base Media / MP4 / MOV Video', category: 'video', mime: 'video/mp4' };
  }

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
  if (isAndroidBinaryXml(u8)) {
    return { text: decodeAndroidBinaryXmlToText(u8), encodingUsed: 'AXML -> XML' };
  }

  let chosen = encoding;
  if (chosen === 'auto') {
    if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) chosen = 'utf-16le';
    else if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) chosen = 'utf-16be';
    else {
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

export async function parseZipContainerEntries(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });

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

  if (sig.category === 'android-axml') {
    const xmlText = decodeAndroidBinaryXmlToText(u8);
    report.decodedText = xmlText;
    report.extractedSlidesOrSections.push({
      title: `Decoded Android XML (${filename})`,
      text: xmlText
    });
    return report;
  }

  if (sig.category === 'archive-zip') {
    try {
      const entries = await parseZipContainerEntries(u8);
      report.archiveEntries = entries;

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
        const docTargets = entries.filter(
          (e) =>
            !e.isDirectory &&
            (/^(content\.xml|word\/document\.xml|xl\/sharedStrings\.xml)$/i.test(e.path) ||
              /\.(xhtml|html|htm|txt|md|json|xml|java|kt|js|py|css|properties|yml|yaml|gradle)$/i.test(e.path))
        ).slice(0, 20);

        for (const target of docTargets) {
          try {
            const rawBytes = await extractZipEntryBytes(u8, target);
            const rawStr = isAndroidBinaryXml(rawBytes)
              ? decodeAndroidBinaryXmlToText(rawBytes)
              : new TextDecoder('utf-8', { fatal: false }).decode(rawBytes);
            const clean = target.endsWith('.xml') || target.endsWith('.xhtml') || target.endsWith('.html')
              ? (isAndroidBinaryXml(rawBytes) ? rawStr : stripXmlToReadableText(rawStr))
              : rawStr.slice(0, 4000);
            if (clean.trim()) {
              report.extractedSlidesOrSections.push({
                title: target.path,
                text: clean.slice(0, 4000)
              });
            }
          } catch (_) {}
        }
      }
    } catch (err) {
      report.extractedSlidesOrSections.push({
        title: 'Container Notice',
        text: 'Partial container inspection: ' + (err && err.message ? err.message : String(err))
      });
    }
  }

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

  if (sig.category === 'ole2-classic' || ['ppt', 'doc', 'xls', 'pps', 'pot'].includes(ext)) {
    report.detectedType = `Classic Microsoft Office / Deck Binary (.${ext.toUpperCase()})`;
  }

  if (sig.category !== 'text' && sig.category !== 'android-axml') {
    report.extractedStrings = extractReadableStrings(u8, 4, 500);
  }

  if (!report.decodedText) {
    const { text } = decodeTextWithEncoding(u8, 'auto');
    report.decodedText = text;
  }

  return report;
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return new Uint8Array(0);
  const base64 = dataUrl.slice(comma + 1);
  if (!base64) return new Uint8Array(0);
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function buildZipParts(
  entries: ZipEntry[],
  date: Date = new Date()
): { parts: Uint8Array[]; totalSize: number } {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralDirs: Uint8Array[] = [];
  let offset = 0;

  // Standard DOS timestamp for universal ZIP extractor compatibility
  const year = Math.max(1980, date.getFullYear());
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    (Math.floor(date.getSeconds() / 2) & 0x1f);

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // Version needed: 2.0
    lv.setUint16(6, 2048, true); // Flags: bit 11 = 0x0800 (UTF-8 filename)
    lv.setUint16(8, 0, true); // Compression: 0 (store)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 0x0314, true); // Version made by: Unix 2.0
    cv.setUint16(6, 20, true); // Version needed: 2.0
    cv.setUint16(8, 2048, true); // Flags: bit 11 = 0x0800 (UTF-8 filename)
    cv.setUint16(10, 0, true); // Compression: 0 (store)
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra field length
    cv.setUint16(32, 0, true); // File comment length
    cv.setUint16(34, 0, true); // Disk number start
    cv.setUint16(36, 0, true); // Internal attributes
    cv.setUint32(38, 0x81a40020, true); // External attributes: -rw-r--r-- | archive
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    centralDirs.push(central);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralDirs.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return {
    parts: [...localChunks, ...centralDirs, eocd],
    totalSize: offset + centralSize + eocd.length,
  };
}

export function buildZipBytes(entries: ZipEntry[], date: Date = new Date()): Uint8Array {
  const { parts, totalSize } = buildZipParts(entries, date);
  const output = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of parts) {
    output.set(part, pos);
    pos += part.length;
  }
  return output;
}

/**
 * Builds a ZIP Blob directly from chunk views without allocating/copying a
 * single contiguous Uint8Array for the entire archive (reduces peak memory).
 */
export function createZipBlob(entries: ZipEntry[], date: Date = new Date()): Blob {
  const { parts } = buildZipParts(entries, date);
  return new Blob(parts as BlobPart[], { type: 'application/zip' });
}

export function sanitizeFilename(raw: string, fallback = 'cover'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\x00-\x1f\x7f/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 70);
  return cleaned || fallback;
}

type AndroidDownloadBridge = {
  saveDataUrl?: (fileName: string, dataUrl: string) => boolean | void;
  beginExport?: (fileName: string, mime: string, totalBytes: number) => boolean;
  appendExportChunk?: (base64Chunk: string) => boolean;
  finishExport?: () => boolean;
  cancelExport?: () => void;
};

const EXPORT_CHUNK_BYTES = 192 * 1024;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function streamBlobToAndroid(blob: Blob, filename: string, bridge: AndroidDownloadBridge): Promise<boolean> {
  if (!bridge.beginExport || !bridge.appendExportChunk || !bridge.finishExport) return false;
  try {
    if (bridge.beginExport(filename, blob.type || 'application/octet-stream', blob.size) !== true) return false;
    for (let offset = 0; offset < blob.size; offset += EXPORT_CHUNK_BYTES) {
      const bytes = new Uint8Array(await blob.slice(offset, offset + EXPORT_CHUNK_BYTES).arrayBuffer());
      if (bridge.appendExportChunk(bytesToBase64(bytes)) !== true) {
        bridge.cancelExport?.();
        return false;
      }
    }
    const saved = bridge.finishExport() === true;
    if (!saved) bridge.cancelExport?.();
    return saved;
  } catch {
    bridge.cancelExport?.();
    return false;
  }
}

function streamDataUrlToAndroid(dataUrl: string, filename: string, bridge: AndroidDownloadBridge): boolean {
  if (!bridge.beginExport || !bridge.appendExportChunk || !bridge.finishExport) return false;
  const comma = dataUrl.indexOf(',');
  if (comma < 0 || !dataUrl.slice(0, comma).toLowerCase().includes(';base64')) return false;
  const mime = dataUrl.slice(0, comma).match(/^data:([^;,]+)/i)?.[1] || 'application/octet-stream';
  const base64 = dataUrl.slice(comma + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const totalBytes = Math.floor(base64.length * 3 / 4) - padding;
  try {
    if (bridge.beginExport(filename, mime, totalBytes) !== true) return false;
    // The chunk size is divisible by three, so each Base64 slice is independently decodable.
    for (let offset = 0; offset < base64.length; offset += EXPORT_CHUNK_BYTES) {
      if (bridge.appendExportChunk(base64.slice(offset, offset + EXPORT_CHUNK_BYTES)) !== true) {
        bridge.cancelExport?.();
        return false;
      }
    }
    const saved = bridge.finishExport() === true;
    if (!saved) bridge.cancelExport?.();
    return saved;
  } catch {
    bridge.cancelExport?.();
    return false;
  }
}

function getAndroidDownloadBridge(): AndroidDownloadBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { AndroidDownload?: AndroidDownloadBridge }).AndroidDownload;
}

export function triggerBlobDownload(blob: Blob, filename: string): Promise<boolean> {
  const bridge = getAndroidDownloadBridge();
  if (bridge && bridge.beginExport && bridge.appendExportChunk && bridge.finishExport) {
    return streamBlobToAndroid(blob, filename, bridge);
  }
  if (bridge && typeof bridge.saveDataUrl === 'function') {
    return new Promise<boolean>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string' || !reader.result.includes(',')) {
          resolve(false);
          return;
        }
        try {
          const result = bridge.saveDataUrl!(filename, reader.result);
          resolve(result !== false);
        } catch {
          resolve(false);
        }
      };
      reader.onerror = () => resolve(false);
      reader.onabort = () => resolve(false);
      try {
        reader.readAsDataURL(blob);
      } catch {
        resolve(false);
      }
    });
  }
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): Promise<boolean> {
  if (!dataUrl || !dataUrl.includes(',')) {
    return Promise.resolve(false);
  }
  const bridge = getAndroidDownloadBridge();
  if (bridge && bridge.beginExport && bridge.appendExportChunk && bridge.finishExport) {
    return Promise.resolve(streamDataUrlToAndroid(dataUrl, filename, bridge));
  }
  if (bridge && typeof bridge.saveDataUrl === 'function') {
    try {
      const result = bridge.saveDataUrl(filename, dataUrl);
      return Promise.resolve(result !== false);
    } catch {
      return Promise.resolve(false);
    }
  }
  try {
    const bytes = dataUrlToBytes(dataUrl);
    if (!bytes.length) return Promise.resolve(false);
    const mimeMatch = dataUrl.match(/^data:([^;,]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
    return triggerBlobDownload(blob, filename);
  } catch {
    try {
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }
}

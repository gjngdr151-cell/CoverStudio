export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

export function crc32(bytes: Uint8Array): number {
  let crc = -1;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ -1) >>> 0;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function buildZipBytes(entries: ZipEntry[], date: Date = new Date()): Uint8Array {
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

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let pos = 0;
  for (const chunk of localChunks) {
    output.set(chunk, pos);
    pos += chunk.length;
  }
  for (const cd of centralDirs) {
    output.set(cd, pos);
    pos += cd.length;
  }
  output.set(eocd, pos);
  return output;
}

export function createZipBlob(entries: ZipEntry[]): Blob {
  const bytes = buildZipBytes(entries);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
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

type AndroidDownloadBridge = { saveDataUrl: (fileName: string, dataUrl: string) => void };

function getAndroidDownloadBridge(): AndroidDownloadBridge | undefined {
  return (window as Window & { AndroidDownload?: AndroidDownloadBridge }).AndroidDownload;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const bridge = getAndroidDownloadBridge();
  if (bridge) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') bridge.saveDataUrl(filename, reader.result);
    };
    reader.readAsDataURL(blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const bridge = getAndroidDownloadBridge();
  if (bridge) {
    bridge.saveDataUrl(filename, dataUrl);
    return;
  }
  try {
    const bytes = dataUrlToBytes(dataUrl);
    const mimeMatch = dataUrl.match(/^data:([^;,]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
    triggerBlobDownload(blob, filename);
  } catch {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

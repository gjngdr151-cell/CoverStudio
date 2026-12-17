import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Loader2, Palette, Play, Trash2, X } from 'lucide-react';
import type { ToastItem } from '../types/studio';
import { applyEdgeBackgroundMask } from '../utils/batchBackground';
import { createZipBlob, sanitizeFilename, triggerBlobDownload } from '../utils/zip';

type BatchMode = 'transparent' | 'edge';
type FillMode = 'solid' | 'gradient';

interface BatchSettings {
  mode: BatchMode;
  fillMode: FillMode;
  color: string;
  gradientTo: string;
  angle: number;
  tolerance: number;
  feather: number;
}

interface FileSource {
  kind: 'file';
  file: File;
  path: string;
}

interface ZipSource {
  kind: 'zip';
  archive: File;
  path: string;
  localHeaderOffset: number;
  compressedSize: number;
  uncompressedSize: number;
  compressionMethod: number;
}

type ImageSource = FileSource | ZipSource;

interface Props {
  open: boolean;
  onClose: () => void;
  onToast: (text: string, tone?: ToastItem['tone']) => void;
}

interface Progress {
  done: number;
  total: number;
  name: string;
}

const MAX_IMAGES = 3000;
const MAX_ARCHIVE_BYTES = 500 * 1024 * 1024;
const MAX_TOTAL_BYTES = 500 * 1024 * 1024;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 350 * 1024 * 1024;
const MAX_PIXELS = 8_000_000;
const MAX_SIDE = 8192;
const IMAGE_RE = /\.(png|jpe?g|webp|avif)$/i;

const DEFAULT_SETTINGS: BatchSettings = {
  mode: 'transparent',
  fillMode: 'solid',
  color: '#3157c8',
  gradientTo: '#8b5cf6',
  angle: 135,
  tolerance: 42,
  feather: 14,
};

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' КБ';
  return (bytes / (1024 * 1024)).toFixed(1) + ' МБ';
}

function safeOutputPath(path: string, used: Set<string>): string {
  const clean = path.replace(/\\/g, '/');
  const segments = clean.split('/').filter((part) => part && part !== '.' && part !== '..');
  const normalized = (segments.length ? segments : ['icon'])
    .map((part) => sanitizeFilename(part, 'icon'))
    .join('/');
  const base = normalized.replace(/\.[^.]+$/, '') || 'icon';
  let candidate = base + '.png';
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = base + '_' + suffix + '.png';
    suffix++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

async function parseZip(file: File): Promise<{ sources: ZipSource[]; skipped: number; totalBytes: number }> {
  if (file.size < 22 || file.size > MAX_ARCHIVE_BYTES) {
    throw new Error('ZIP-архив должен быть не больше 500 МБ');
  }

  const tailStart = Math.max(0, file.size - 65_557);
  const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let eocd = -1;

  for (let i = tail.length - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) !== 0x06054b50) continue;
    const commentLength = tailView.getUint16(i + 20, true);
    if (i + 22 + commentLength <= tail.length) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Не удалось прочитать структуру ZIP-архива');

  const disk = tailView.getUint16(eocd + 4, true);
  const centralDisk = tailView.getUint16(eocd + 6, true);
  const diskCount = tailView.getUint16(eocd + 8, true);
  const entryCount = tailView.getUint16(eocd + 10, true);
  const centralSize = tailView.getUint32(eocd + 12, true);
  const centralOffset = tailView.getUint32(eocd + 16, true);

  if (disk !== 0 || centralDisk !== 0 || diskCount !== entryCount) {
    throw new Error('Многочастные ZIP-архивы не поддерживаются');
  }
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error('ZIP64-архивы пока не поддерживаются');
  }
  if (entryCount > 20_000 || centralOffset + centralSize > file.size) {
    throw new Error('Повреждённая или слишком большая структура ZIP-архива');
  }

  const central = new Uint8Array(await file.slice(centralOffset, centralOffset + centralSize).arrayBuffer());
  const view = new DataView(central.buffer, central.byteOffset, central.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const sources: ZipSource[] = [];
  let skipped = 0;
  let totalBytes = 0;
  let offset = 0;

  for (let i = 0; i < entryCount; i++) {
    if (offset + 46 > central.length || view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('В ZIP-архиве обнаружена повреждённая запись');
    }

    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const externalAttributes = view.getUint32(offset + 38, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const end = offset + 46 + nameLength + extraLength + commentLength;

    if (end > central.length) throw new Error('Повреждён список файлов ZIP-архива');
    const path = decoder.decode(central.subarray(offset + 46, offset + 46 + nameLength)).replace(/\\/g, '/');
    offset = end;

    if (!path || path.endsWith('/') || path.startsWith('/') || path.split('/').includes('__MACOSX')) continue;
    if (!IMAGE_RE.test(path)) continue;

    const unixMode = externalAttributes >>> 16;
    const isSymlink = (unixMode & 0xf000) === 0xa000;
    const encrypted = (flags & 0x0001) !== 0 || (flags & 0x0040) !== 0;
    const invalidSize =
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff ||
      uncompressedSize === 0 ||
      uncompressedSize > MAX_FILE_BYTES;

    if (isSymlink || encrypted || (method !== 0 && method !== 8) || invalidSize) {
      skipped++;
      continue;
    }

    totalBytes += uncompressedSize;
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error('Распакованный размер изображений превышает 500 МБ');
    sources.push({
      kind: 'zip',
      archive: file,
      path,
      localHeaderOffset,
      compressedSize,
      uncompressedSize,
      compressionMethod: method,
    });
    if (sources.length > MAX_IMAGES) throw new Error('В одном пакете допускается не более 3000 изображений');
  }

  if (!sources.length) throw new Error('В ZIP не найдены подходящие PNG, JPG, WebP или AVIF');
  return { sources, skipped, totalBytes };
}

async function sourceToBlob(source: ImageSource): Promise<Blob> {
  if (source.kind === 'file') return source.file;

  const headerBuffer = await source.archive
    .slice(source.localHeaderOffset, source.localHeaderOffset + 30)
    .arrayBuffer();
  if (headerBuffer.byteLength !== 30) throw new Error('Повреждён заголовок изображения в ZIP');

  const header = new DataView(headerBuffer);
  if (header.getUint32(0, true) !== 0x04034b50) {
    throw new Error('Не найден локальный заголовок изображения в ZIP');
  }

  const dataStart =
    source.localHeaderOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const dataEnd = dataStart + source.compressedSize;
  if (dataEnd > source.archive.size) throw new Error('Данные изображения выходят за границы ZIP');

  const compressed = source.archive.slice(dataStart, dataEnd);
  if (source.compressionMethod === 0) {
    if (compressed.size !== source.uncompressedSize) throw new Error('Неверный размер изображения в ZIP');
    return compressed;
  }

  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Этот WebView не поддерживает распаковку ZIP. Обновите Android System WebView');
  }

  let decompressor: DecompressionStream;
  try {
    decompressor = new DecompressionStream('deflate-raw');
  } catch {
    throw new Error('Не поддерживается метод сжатия изображения в ZIP');
  }

  const reader = compressed.stream().pipeThrough(decompressor).getReader();
  const chunks: ArrayBuffer[] = [];
  let total = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      total += result.value.byteLength;
      if (total > source.uncompressedSize || total > MAX_FILE_BYTES) {
        await reader.cancel();
        throw new Error('Размер распакованного изображения превышает допустимый');
      }
      const safeChunk = new ArrayBuffer(result.value.byteLength);
      new Uint8Array(safeChunk).set(result.value);
      chunks.push(safeChunk);
    }
  } finally {
    reader.releaseLock();
  }
  if (total !== source.uncompressedSize) throw new Error('Распакованное изображение повреждено');
  return new Blob(chunks);
}

function drawFill(ctx: CanvasRenderingContext2D, width: number, height: number, settings: BatchSettings): void {
  if (settings.fillMode === 'solid') {
    ctx.fillStyle = settings.color;
  } else {
    const angle = (settings.angle * Math.PI) / 180;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const span = Math.hypot(width, height) * 0.5;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const gradient = ctx.createLinearGradient(
      cx - dx * span,
      cy - dy * span,
      cx + dx * span,
      cy + dy * span
    );
    gradient.addColorStop(0, settings.color);
    gradient.addColorStop(1, settings.gradientTo);
    ctx.fillStyle = gradient;
  }
  ctx.fillRect(0, 0, width, height);
}

function renderProcessedCanvas(
  image: HTMLImageElement,
  width: number,
  height: number,
  settings: BatchSettings
): HTMLCanvasElement {
  const foreground = document.createElement('canvas');
  foreground.width = width;
  foreground.height = height;
  const foregroundCtx = foreground.getContext('2d', { willReadFrequently: true });
  if (!foregroundCtx) throw new Error('Не удалось создать холст обработки');

  foregroundCtx.imageSmoothingEnabled = true;
  foregroundCtx.imageSmoothingQuality = 'high';
  foregroundCtx.drawImage(image, 0, 0, width, height);

  if (settings.mode === 'edge') {
    const pixels = foregroundCtx.getImageData(0, 0, width, height);
    applyEdgeBackgroundMask(pixels.data, width, height, settings.tolerance, settings.feather);
    foregroundCtx.putImageData(pixels, 0, 0);
  }

  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  const ctx = result.getContext('2d');
  if (!ctx) throw new Error('Не удалось создать холст результата');

  drawFill(ctx, width, height, settings);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(foreground, 0, 0);
  foreground.width = 0;
  foreground.height = 0;
  return result;
}

async function decodeImage(blob: Blob): Promise<{ image: HTMLImageElement; dispose: () => void }> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Файл не является читаемым изображением'));
      image.src = url;
    });
    return {
      image,
      dispose: () => {
        image.src = '';
        URL.revokeObjectURL(url);
      },
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Не удалось сохранить обработанное изображение'));
    }, 'image/png');
  });
}

export function BatchBackgroundEditor({ open, onClose, onToast }: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const afterPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const cancelledRef = useRef(false);

  const [items, setItems] = useState<ImageSource[]>([]);
  const [settings, setSettings] = useState<BatchSettings>(DEFAULT_SETTINGS);
  const [isImporting, setIsImporting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [sampleUrl, setSampleUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [summary, setSummary] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const sourceBytes = useMemo(
    () => items.reduce((sum, item) => sum + (item.kind === 'file' ? item.file.size : item.uncompressedSize), 0),
    [items]
  );

  const updateSettings = useCallback((patch: Partial<BatchSettings>) => {
    setSettings((current) => ({ ...current, ...patch }));
    setSummary('');
  }, []);

  useEffect(() => {
    if (!open || !items.length) {
      setSampleUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setSampleUrl(null);

    void (async () => {
      try {
        const blob = await sourceToBlob(items[0]);
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) setSampleUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      } catch {
        if (!cancelled) setErrorMessage('Не удалось подготовить образец для предпросмотра');
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, items]);

  useEffect(() => {
    if (!open || !sampleUrl || !afterPreviewRef.current) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled || !afterPreviewRef.current) return;
      const scale = Math.min(1, 240 / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      try {
        const rendered = renderProcessedCanvas(image, width, height, settings);
        const canvas = afterPreviewRef.current;
        if (!canvas || cancelled) return;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.drawImage(rendered, 0, 0);
        rendered.width = 0;
        rendered.height = 0;
      } catch {
        // Preview errors must not prevent processing the original files.
      }
    };
    image.src = sampleUrl;
    return () => {
      cancelled = true;
      image.onload = null;
      image.src = '';
    };
  }, [open, sampleUrl, settings]);

  const handleImport = async (selected: FileList | null) => {
    if (!selected?.length || isImporting || isProcessing) return;
    setIsImporting(true);
    setErrorMessage('');
    setSummary('');
    setNotice('');
    try {
      const incoming: ImageSource[] = [];
      let skipped = 0;
      let incomingBytes = 0;

      for (const file of Array.from(selected)) {
        if (file.name.toLowerCase().endsWith('.zip') || file.type === 'application/zip') {
          const parsed = await parseZip(file);
          incoming.push(...parsed.sources);
          skipped += parsed.skipped;
          incomingBytes += parsed.totalBytes;
        } else if (IMAGE_RE.test(file.name) || file.type.startsWith('image/')) {
          if (!IMAGE_RE.test(file.name) || file.size <= 0 || file.size > MAX_FILE_BYTES) {
            skipped++;
            continue;
          }
          incoming.push({ kind: 'file', file, path: file.name });
          incomingBytes += file.size;
        } else {
          skipped++;
        }
      }

      if (!incoming.length) throw new Error('Не найдены подходящие PNG, JPG, WebP или AVIF-файлы');
      if (items.length + incoming.length > MAX_IMAGES) throw new Error('В очереди допускается не более 3000 изображений');
      if (sourceBytes + incomingBytes > MAX_TOTAL_BYTES) throw new Error('Общий размер изображений превышает 500 МБ');

      setItems((current) => [...current, ...incoming]);
      setNotice(
        'Добавлено: ' + incoming.length +
        (skipped ? '. Пропущено неподдерживаемых или слишком больших файлов: ' + skipped : '.')
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Не удалось прочитать выбранные файлы');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const clearQueue = () => {
    if (isProcessing || isImporting) return;
    setItems([]);
    setProgress(null);
    setSummary('');
    setNotice('');
    setErrorMessage('');
  };

  const startProcessing = async () => {
    if (!items.length || isProcessing || isImporting) return;
    cancelledRef.current = false;
    setIsProcessing(true);
    setProgress({ done: 0, total: items.length, name: '' });
    setSummary('');
    setErrorMessage('');

    const entries: Array<{ name: string; data: Uint8Array }> = [];
    const usedPaths = new Set<string>();
    let failed = 0;
    let outputBytes = 0;
    let cancelled = false;

    try {
      for (let index = 0; index < items.length; index++) {
        if (cancelledRef.current) {
          cancelled = true;
          break;
        }

        const source = items[index];
        const displayName = source.path.split('/').pop() || source.path;
        setProgress({ done: index, total: items.length, name: displayName });

        let decoded: Awaited<ReturnType<typeof decodeImage>> | null = null;
        let outputCanvas: HTMLCanvasElement | null = null;
        try {
          const blob = await sourceToBlob(source);
          if (!blob.size || blob.size > MAX_FILE_BYTES) throw new Error('Файл превышает лимит 25 МБ');
          decoded = await decodeImage(blob);

          const width = decoded.image.naturalWidth;
          const height = decoded.image.naturalHeight;
          if (
            !width ||
            !height ||
            width > MAX_SIDE ||
            height > MAX_SIDE ||
            width * height > MAX_PIXELS
          ) {
            throw new Error('Размер изображения превышает 8 Мп или 8192 px по стороне');
          }

          outputCanvas = renderProcessedCanvas(decoded.image, width, height, settings);
          const png = await canvasToPng(outputCanvas);
          if (outputBytes + png.size > MAX_OUTPUT_BYTES) {
            throw new Error('Результат превысит лимит 350 МБ. Уменьшите число изображений');
          }

          entries.push({
            name: safeOutputPath(source.path, usedPaths),
            data: new Uint8Array(await png.arrayBuffer()),
          });
          outputBytes += png.size;
        } catch {
          failed++;
        } finally {
          if (decoded) decoded.dispose();
          if (outputCanvas) {
            outputCanvas.width = 0;
            outputCanvas.height = 0;
          }
        }

        if ((index + 1) % 4 === 0 || index + 1 === items.length) {
          setProgress({ done: index + 1, total: items.length, name: displayName });
        }
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }

      if (entries.length) {
        const zip = createZipBlob(entries);
        const saved = await triggerBlobDownload(zip, 'icons_background_updated.zip');
        if (!saved) throw new Error('Не удалось сохранить ZIP. Проверьте разрешение на сохранение файлов');

        const state = cancelled ? 'Обработка остановлена' : 'Обработка завершена';
        const text =
          state + ': ' + entries.length + ' успешно, ошибок: ' + failed + '. ZIP: ' + formatBytes(zip.size) + '.';
        setSummary(text);
        onToast(
          cancelled
            ? 'Сохранён неполный пакет: ' + entries.length + ' изображений'
            : 'Готово: обработано ' + entries.length + ' изображений',
          failed ? 'info' : 'success'
        );
      } else {
        const text = 'Не удалось обработать ни одного изображения. Ошибок: ' + failed + '.';
        setSummary(text);
        setErrorMessage(text);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Ошибка пакетной обработки');
    } finally {
      setIsProcessing(false);
      setProgress(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-background-title"
    >
      <div className="flex max-h-[94dvh] w-full max-w-3xl min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] text-[var(--cs-text)] shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--cs-border)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--cs-accent)]/12 text-[var(--cs-accent)]">
              <Palette className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 id="batch-background-title" className="truncate text-sm font-semibold">Пакетная обработка фона</h2>
              <p className="text-[11px] text-[var(--cs-text-muted)]">Локальная обработка без отправки изображений</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing || isImporting}
            aria-label="Закрыть"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)] disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3 sm:p-4">
          <section className="space-y-2 rounded-xl border border-[var(--cs-border)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold">1. Изображения</h3>
                <p className="mt-0.5 text-[11px] text-[var(--cs-text-muted)]">Выберите несколько файлов или один ZIP-архив</p>
              </div>
              <span className="text-[11px] tabular-nums text-[var(--cs-text-muted)]">{items.length} / {MAX_IMAGES}</span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,.avif,.zip,image/png,image/jpeg,image/webp,image/avif,application/zip"
              className="hidden"
              onChange={(event) => void handleImport(event.target.files)}
            />
            <button
              type="button"
              disabled={isImporting || isProcessing}
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--cs-accent)]/50 bg-[var(--cs-accent)]/5 px-3 py-2.5 text-xs font-semibold text-[var(--cs-accent)] disabled:opacity-50"
            >
              {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
              {isImporting ? 'Читаю список файлов…' : 'Добавить изображения или ZIP'}
            </button>
            {items.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--cs-surface-hover)] px-3 py-2">
                <div className="text-[11px] text-[var(--cs-text-muted)]">
                  <span className="font-semibold text-[var(--cs-text)]">{items.length} файлов</span>
                  {' · '}{formatBytes(sourceBytes)}
                </div>
                <button
                  type="button"
                  disabled={isProcessing || isImporting}
                  onClick={clearQueue}
                  className="flex items-center gap-1 text-[11px] font-medium text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Очистить
                </button>
              </div>
            )}
            {notice && <p className="text-[11px] text-[var(--cs-text-muted)]">{notice}</p>}
          </section>

          <section className="space-y-3 rounded-xl border border-[var(--cs-border)] p-3">
            <h3 className="text-xs font-semibold">2. Что делать с исходным фоном</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => updateSettings({ mode: 'transparent' })}
                className={'min-w-0 rounded-xl border p-3 text-left ' + (settings.mode === 'transparent' ? 'border-[var(--cs-accent)] bg-[var(--cs-accent)]/8' : 'border-[var(--cs-border)] bg-[var(--cs-surface-hover)]')}
              >
                <span className="block text-xs font-semibold">Заполнить прозрачность</span>
                <span className="mt-1 block text-[10px] leading-relaxed text-[var(--cs-text-muted)]">
                  Добавляет фон только под прозрачные участки. Сам объект и его цвета не меняются.
                </span>
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => updateSettings({ mode: 'edge' })}
                className={'min-w-0 rounded-xl border p-3 text-left ' + (settings.mode === 'edge' ? 'border-[var(--cs-accent)] bg-[var(--cs-accent)]/8' : 'border-[var(--cs-border)] bg-[var(--cs-surface-hover)]')}
              >
                <span className="block text-xs font-semibold">Заменить однотонный фон</span>
                <span className="mt-1 block text-[10px] leading-relaxed text-[var(--cs-text-muted)]">
                  Находит похожую на цвет по краям область, связанную с границами изображения.
                </span>
              </button>
            </div>
            {settings.mode === 'edge' && (
              <div className="space-y-3 rounded-lg bg-[var(--cs-surface-hover)] p-3">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="batch-tolerance" className="text-[11px] font-medium">Допуск похожести</label>
                    <span className="text-[11px] tabular-nums text-[var(--cs-text-muted)]">{settings.tolerance}</span>
                  </div>
                  <input
                    id="batch-tolerance"
                    type="range"
                    min="0"
                    max="180"
                    value={settings.tolerance}
                    disabled={isProcessing}
                    onChange={(event) => updateSettings({ tolerance: Number(event.target.value) })}
                    className="w-full accent-[var(--cs-accent)]"
                  />
                  <p className="text-[10px] text-[var(--cs-text-muted)]">Больший допуск удаляет больше оттенков фона, но может затронуть объект.</p>
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="batch-feather" className="text-[11px] font-medium">Мягкость края</label>
                    <span className="text-[11px] tabular-nums text-[var(--cs-text-muted)]">{settings.feather}</span>
                  </div>
                  <input
                    id="batch-feather"
                    type="range"
                    min="0"
                    max="60"
                    value={settings.feather}
                    disabled={isProcessing}
                    onChange={(event) => updateSettings({ feather: Number(event.target.value) })}
                    className="w-full accent-[var(--cs-accent)]"
                  />
                </div>
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-xl border border-[var(--cs-border)] p-3">
            <h3 className="text-xs font-semibold">3. Новый фон</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => updateSettings({ fillMode: 'solid' })}
                className={'min-h-9 rounded-lg border px-3 text-xs font-medium ' + (settings.fillMode === 'solid' ? 'border-[var(--cs-accent)] bg-[var(--cs-accent)]/8' : 'border-[var(--cs-border)]')}
              >Однотонный</button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => updateSettings({ fillMode: 'gradient' })}
                className={'min-h-9 rounded-lg border px-3 text-xs font-medium ' + (settings.fillMode === 'gradient' ? 'border-[var(--cs-accent)] bg-[var(--cs-accent)]/8' : 'border-[var(--cs-border)]')}
              >Градиент</button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="min-w-0 space-y-1">
                <span className="block text-[10px] text-[var(--cs-text-muted)]">{settings.fillMode === 'solid' ? 'Цвет фона' : 'Начальный цвет'}</span>
                <input
                  type="color"
                  value={settings.color}
                  disabled={isProcessing}
                  onChange={(event) => updateSettings({ color: event.target.value })}
                  className="h-10 w-full cursor-pointer rounded-lg border border-[var(--cs-border)] bg-transparent p-1"
                />
              </label>
              {settings.fillMode === 'gradient' && (
                <label className="min-w-0 space-y-1">
                  <span className="block text-[10px] text-[var(--cs-text-muted)]">Конечный цвет</span>
                  <input
                    type="color"
                    value={settings.gradientTo}
                    disabled={isProcessing}
                    onChange={(event) => updateSettings({ gradientTo: event.target.value })}
                    className="h-10 w-full cursor-pointer rounded-lg border border-[var(--cs-border)] bg-transparent p-1"
                  />
                </label>
              )}
            </div>
            {settings.fillMode === 'gradient' && (
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="batch-angle" className="text-[11px] font-medium">Направление градиента</label>
                  <span className="text-[11px] tabular-nums text-[var(--cs-text-muted)]">{settings.angle}°</span>
                </div>
                <input
                  id="batch-angle"
                  type="range"
                  min="0"
                  max="360"
                  value={settings.angle}
                  disabled={isProcessing}
                  onChange={(event) => updateSettings({ angle: Number(event.target.value) })}
                  className="w-full accent-[var(--cs-accent)]"
                />
              </div>
            )}
          </section>

          {items.length > 0 && (
            <section className="space-y-2 rounded-xl border border-[var(--cs-border)] p-3">
              <h3 className="text-xs font-semibold">Предпросмотр первой иконки</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 space-y-1.5">
                  <span className="block text-[10px] text-[var(--cs-text-muted)]">Исходная</span>
                  <div className="flex min-h-32 items-center justify-center overflow-hidden rounded-lg bg-[var(--cs-surface-hover)] p-2">
                    {sampleUrl ? <img src={sampleUrl} alt="Исходная иконка" className="max-h-40 max-w-full object-contain" /> : <Loader2 className="h-5 w-5 animate-spin text-[var(--cs-text-muted)]" />}
                  </div>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <span className="block text-[10px] text-[var(--cs-text-muted)]">После обработки</span>
                  <div className="flex min-h-32 items-center justify-center overflow-hidden rounded-lg bg-[var(--cs-surface-hover)] p-2">
                    <canvas ref={afterPreviewRef} className="max-h-40 max-w-full object-contain" />
                  </div>
                </div>
              </div>
              <p className="text-[10px] leading-relaxed text-[var(--cs-text-muted)]">Предпросмотр показывает первый файл. Проверьте, что объект сохранился, прежде чем запускать весь пакет.</p>
            </section>
          )}

          {progress && (
            <section className="space-y-2 rounded-xl border border-[var(--cs-border)] p-3" aria-live="polite">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold">Обработка файлов</span>
                <span className="tabular-nums text-[var(--cs-text-muted)]">{progress.done} / {progress.total}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--cs-surface-hover)]">
                <div className="h-full rounded-full bg-[var(--cs-accent)] transition-[width]" style={{ width: (progress.done / Math.max(1, progress.total)) * 100 + '%' }} />
              </div>
              <p className="truncate text-[10px] text-[var(--cs-text-muted)]">{progress.name}</p>
            </section>
          )}
          {summary && <p className="rounded-lg bg-[var(--cs-surface-hover)] px-3 py-2 text-[11px] leading-relaxed">{summary}</p>}
          {errorMessage && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-[11px] leading-relaxed text-red-600 dark:text-red-300">{errorMessage}</p>}
          <p className="text-[10px] leading-relaxed text-[var(--cs-text-muted)]">
            Обработка выполняется на устройстве. Поддерживаются PNG, JPG, WebP и AVIF, до 3000 файлов. Для замены фон должен быть однотонным и доходить до края. Сложные фотофоны и объекты, касающиеся края, алгоритм может отделить неточно.
          </p>
        </div>

        <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-[var(--cs-border)] p-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing || isImporting}
            className="min-h-10 rounded-xl border border-[var(--cs-border)] px-4 text-xs font-medium disabled:opacity-40"
          >Закрыть</button>
          {isProcessing ? (
            <button
              type="button"
              onClick={() => { cancelledRef.current = true; }}
              className="flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--cs-border)] px-4 text-xs font-semibold"
            >Остановить после текущего файла</button>
          ) : (
            <button
              type="button"
              onClick={() => void startProcessing()}
              disabled={!items.length || isImporting}
              className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[var(--cs-accent)] px-4 text-xs font-semibold text-white disabled:opacity-40"
            >
              <Play className="h-4 w-4" />
              Обработать {items.length ? items.length + ' иконок' : 'иконки'} и скачать ZIP
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

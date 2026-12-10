import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eraser,
  Eye,
  FlipHorizontal2,
  Paintbrush,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { StageBackdrop } from '../types/studio';
import { clamp } from '../utils/color';
import {
  applyBrushStroke,
  autoCutout,
  defringeEdges,
  findAlphaBounds,
  floodOrGlobalCutout,
  invertMask,
  manualBgCutout,
  smoothCutoutAlphaEdges,
} from '../utils/cutout';
import {
  BTN_GHOST_ICON,
  BTN_PRIMARY,
  BTN_SECONDARY,
  CHECKERBOARD_STYLE,
  DESKTOP_TAB_TRACK,
  MODAL_PANEL,
  SEG_TRACK,
  getOptionChipClass,
  getSegItemClass,
  getSubTabClass,
  useEscapeKey,
} from '../utils/uiConstants';
import { triggerDataUrlDownload } from '../utils/zip';
import { RangeSlider } from './RangeSlider';

interface CutoutModalProps {
  open: boolean;
  sourceImg: HTMLImageElement | null;
  sourceName: string;
  onClose: () => void;
  onApply: (img: HTMLImageElement, fileName: string) => void;
}

// Keep editing substantially sharper than the old 800px ceiling while bounding
// memory use for flood-fill buffers and undo history on mobile devices.
const MAX_CUTOUT_DIM = 2048;
const MAX_HISTORY_STEPS = 18;

export function CutoutModal({
  open,
  sourceImg,
  sourceName,
  onClose,
  onApply,
}: CutoutModalProps) {
  const [tool, setTool] = useState<'wand' | 'erase' | 'restore'>('wand');
  const [tolerance, setTolerance] = useState(32);
  const [feather, setFeather] = useState(10);
  const [globalMode, setGlobalMode] = useState(false);
  const [removeSpecks, setRemoveSpecks] = useState(true);
  const [brushSize, setBrushSize] = useState(22);
  const [defringe, setDefringe] = useState(35);
  const [edgeSmooth, setEdgeSmooth] = useState(24);
  const [autoCrop, setAutoCrop] = useState(true);
  const [backdrop, setBackdrop] = useState<StageBackdrop>('checker');
  const [liveMode, setLiveMode] = useState<'auto' | 'white' | 'black' | null>(null);
  const [compareOrig, setCompareOrig] = useState(false);
  const [zoom2x, setZoom2x] = useState(false);
  const [historyLen, setHistoryLen] = useState(0);
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [aiRunning, setAiRunning] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const aiPendingRef = useRef<{
    id: string;
    resolve: (result: { id: string; ok: boolean; mask?: string; error?: string }) => void;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const origRgbaRef = useRef<Uint8ClampedArray | null>(null);
  const origAlphaRef = useRef<Uint8ClampedArray | null>(null);
  const maskRef = useRef<Uint8ClampedArray | null>(null);
  const imgDataRef = useRef<ImageData | null>(null);
  const historyRef = useRef<Uint8ClampedArray[]>([]);
  const dimsRef = useRef({ w: 0, h: 0 });
  const strokeRef = useRef<{ active: boolean; pointerId: number; lastX: number; lastY: number } | null>(null);

  const renderPreview = useCallback(
    (overrideDefringe?: number, forceOriginal?: boolean) => {
      const canvas = canvasRef.current;
      const orig = origRgbaRef.current;
      const mask = maskRef.current;
      const { w, h } = dimsRef.current;
      if (!canvas || !orig || !mask || !w || !h) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (!imgDataRef.current || imgDataRef.current.width !== w || imgDataRef.current.height !== h) {
        imgDataRef.current = ctx.createImageData(w, h);
      }
      const out = imgDataRef.current.data;
      if (forceOriginal ?? compareOrig) {
        out.set(orig);
      } else {
        const amt = (overrideDefringe ?? defringe) / 100;
        defringeEdges(orig, mask, w, h, amt, out);
        smoothCutoutAlphaEdges(out, w, h, edgeSmooth / 100, out);
      }
      ctx.putImageData(imgDataRef.current, 0, 0);
    },
    [defringe, edgeSmooth, compareOrig]
  );

  const renderPreviewRef = useRef(renderPreview);
  useEffect(() => {
    renderPreviewRef.current = renderPreview;
  }, [renderPreview]);

  const pushUndo = useCallback(() => {
    if (!maskRef.current) return;
    historyRef.current.push(new Uint8ClampedArray(maskRef.current));
    if (historyRef.current.length > MAX_HISTORY_STEPS) {
      historyRef.current.shift();
    }
    setHistoryLen(historyRef.current.length);
  }, []);

  const runLiveMode = useCallback(
    (
      mode: 'auto' | 'white' | 'black',
      tol: number,
      feath: number,
      globalFlag: boolean,
      specksFlag: boolean
    ) => {
      const orig = origRgbaRef.current;
      const { w, h } = dimsRef.current;
      if (!orig || !w || !h) return;

      if (mode === 'auto') {
        const { mask } = autoCutout(orig, w, h, {
          tolerance: tol,
          feather: feath,
          globalMode: globalFlag,
          removeSpecks: specksFlag,
        });
        maskRef.current = mask;
      } else {
        maskRef.current = manualBgCutout(orig, w, h, mode, tol, feath, globalFlag);
      }
      renderPreviewRef.current();
    },
    []
  );

  useEffect(() => {
    if (!open || !sourceImg || sourceImg.naturalWidth === 0) return;
    const nw = sourceImg.naturalWidth;
    const nh = sourceImg.naturalHeight;
    const ratio = Math.min(1, MAX_CUTOUT_DIM / Math.max(nw, nh));
    const w = Math.max(1, Math.round(nw * ratio));
    const h = Math.max(1, Math.round(nh * ratio));

    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    let rgba: Uint8ClampedArray;
    try {
      const ctx = off.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sourceImg, 0, 0, w, h);

      const data = ctx.getImageData(0, 0, w, h);
      rgba = new Uint8ClampedArray(data.data);
    } finally {
      off.width = 0;
      off.height = 0;
    }
    const total = w * h;
    const alpha = new Uint8ClampedArray(total);
    for (let i = 0; i < total; i++) alpha[i] = rgba[i * 4 + 3];

    origRgbaRef.current = rgba;
    origAlphaRef.current = new Uint8ClampedArray(alpha);
    maskRef.current = alpha;
    imgDataRef.current = null;
    historyRef.current = [];
    dimsRef.current = { w, h };

    setHistoryLen(0);
    setLiveMode(null);
    setCompareOrig(false);
    setZoom2x(false);
    setDims({ w, h });

    requestAnimationFrame(() => {
      const c = canvasRef.current;
      if (c) {
        c.width = w;
        c.height = h;
      }
      renderPreviewRef.current(undefined, false);
    });
  }, [open, sourceImg]);

  useEffect(() => {
    if (!open || !liveMode) return;
    runLiveMode(liveMode, tolerance, feather, globalMode, removeSpecks);
  }, [open, liveMode, tolerance, feather, globalMode, removeSpecks, runLiveMode]);

  useEffect(() => {
    if (open) renderPreview(defringe, compareOrig);
  }, [open, defringe, edgeSmooth, compareOrig, renderPreview]);


  useEffect(() => {
    type IsNetResult = { id: string; ok: boolean; mask?: string; error?: string };
    type IsNetWindow = Window & { __csIsnetResult?: (payload: string) => void };
    const host = window as IsNetWindow;
    const callback = (payload: string) => {
      let result: IsNetResult;
      try {
        result = JSON.parse(payload) as IsNetResult;
      } catch {
        return;
      }
      const pending = aiPendingRef.current;
      if (pending && pending.id === result.id) {
        aiPendingRef.current = null;
        pending.resolve(result);
      }
    };
    host.__csIsnetResult = callback;
    return () => {
      if (host.__csIsnetResult === callback) delete host.__csIsnetResult;
    };
  }, []);

  useEscapeKey(open, onClose);


  const handleAiCutout = async () => {
    const original = origRgbaRef.current;
    const originalAlpha = origAlphaRef.current;
    const { w, h } = dimsRef.current;
    type IsNetWindow = Window & {
      AndroidCutoutAI?: { process: (dataUrl: string, requestId: string) => void };
    };
    const host = window as IsNetWindow;
    if (!original || !originalAlpha || !w || !h || aiRunning) return;
    if (!host.AndroidCutoutAI) {
      setAiMessage('Локальный ИИ доступен в установленном Android-приложении.');
      return;
    }

    setAiRunning(true);
    setAiMessage('Подготовка изображения для локального ИИ…');
    let sourceCanvas: HTMLCanvasElement | null = null;
    let inputCanvas: HTMLCanvasElement | null = null;
    try {
      sourceCanvas = document.createElement('canvas');
      sourceCanvas.width = w;
      sourceCanvas.height = h;
      const sourceContext = sourceCanvas.getContext('2d');
      if (!sourceContext) throw new Error('Не удалось подготовить изображение');
      sourceContext.putImageData(new ImageData(new Uint8ClampedArray(original), w, h), 0, 0);

      inputCanvas = document.createElement('canvas');
      inputCanvas.width = 1024;
      inputCanvas.height = 1024;
      const inputContext = inputCanvas.getContext('2d');
      if (!inputContext) throw new Error('Не удалось подготовить изображение');
      inputContext.fillStyle = '#ffffff';
      inputContext.fillRect(0, 0, 1024, 1024);
      inputContext.imageSmoothingEnabled = true;
      inputContext.imageSmoothingQuality = 'high';
      inputContext.drawImage(sourceCanvas, 0, 0, 1024, 1024);
      const dataUrl = inputCanvas.toDataURL('image/png');
      sourceCanvas.width = 0;
      inputCanvas.width = 0;
      sourceCanvas = null;
      inputCanvas = null;

      setAiMessage('ИИ анализирует объект. Это может занять некоторое время…');
      const requestId = 'isnet-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      const result = await new Promise<{ id: string; ok: boolean; mask?: string; error?: string }>(
        (resolve, reject) => {
          const timeout = window.setTimeout(() => {
            if (aiPendingRef.current?.id === requestId) aiPendingRef.current = null;
            reject(new Error('Превышено время ожидания локального ИИ'));
          }, 120000);
          aiPendingRef.current = {
            id: requestId,
            resolve: (value) => {
              window.clearTimeout(timeout);
              resolve(value);
            },
          };
          try {
            host.AndroidCutoutAI!.process(dataUrl, requestId);
          } catch (error) {
            window.clearTimeout(timeout);
            aiPendingRef.current = null;
            reject(error instanceof Error ? error : new Error('Не удалось запустить ИИ'));
          }
        }
      );
      if (!result.ok || !result.mask) {
        throw new Error(result.error || 'ИИ не смог обработать изображение');
      }

      const maskImage = new Image();
      maskImage.src = 'data:image/png;base64,' + result.mask;
      await new Promise<void>((resolve, reject) => {
        maskImage.onload = () => resolve();
        maskImage.onerror = () => reject(new Error('Не удалось прочитать маску ИИ'));
      });
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = w;
      maskCanvas.height = h;
      const maskContext = maskCanvas.getContext('2d', { willReadFrequently: true });
      if (!maskContext) throw new Error('Не удалось применить маску ИИ');
      maskContext.imageSmoothingEnabled = true;
      maskContext.imageSmoothingQuality = 'high';
      maskContext.drawImage(maskImage, 0, 0, w, h);
      const aiPixels = maskContext.getImageData(0, 0, w, h).data;
      const nextMask = new Uint8ClampedArray(w * h);
      for (let i = 0; i < nextMask.length; i++) {
        nextMask[i] = Math.round((originalAlpha[i] * aiPixels[i * 4]) / 255);
      }
      maskCanvas.width = 0;

      pushUndo();
      setLiveMode(null);
      maskRef.current = nextMask;
      renderPreviewRef.current();
      setAiMessage('Готово: маска объекта создана ИИ. Проверьте края и при необходимости поправьте их кистью.');
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : 'Ошибка локальной обработки ИИ');
    } finally {
      if (sourceCanvas) {
        sourceCanvas.width = 0;
        sourceCanvas.height = 0;
      }
      if (inputCanvas) {
        inputCanvas.width = 0;
        inputCanvas.height = 0;
      }
      setAiRunning(false);
    }
  };

  const handleQuickCut = (mode: 'auto' | 'white' | 'black') => {
    if (!origRgbaRef.current) return;
    if (liveMode !== mode) pushUndo();
    setLiveMode(mode);
    runLiveMode(mode, tolerance, feather, globalMode, removeSpecks);
  };

  const handleUndo = () => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    setLiveMode(null);
    maskRef.current = prev;
    setHistoryLen(historyRef.current.length);
    renderPreview();
  };

  const handleReset = () => {
    if (!origAlphaRef.current) return;
    pushUndo();
    setLiveMode(null);
    maskRef.current = new Uint8ClampedArray(origAlphaRef.current);
    renderPreview();
  };

  const handleInvert = () => {
    if (!origRgbaRef.current || !maskRef.current) return;
    pushUndo();
    setLiveMode(null);
    maskRef.current = invertMask(origRgbaRef.current, maskRef.current);
    renderPreview();
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * el.width;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * el.height;
    return [x, y];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (compareOrig) return;
    const orig = origRgbaRef.current;
    const mask = maskRef.current;
    const { w, h } = dimsRef.current;
    if (!orig || !mask || !w || !h) return;

    const [cx, cy] = getCanvasPoint(e);
    const ix = clamp(Math.round(cx), 0, w - 1);
    const iy = clamp(Math.round(cy), 0, h - 1);

    if (tool === 'wand') {
      const idx = (iy * w + ix) * 4;
      if (orig[idx + 3] < 10) return;
      pushUndo();
      setLiveMode(null);
      maskRef.current = floodOrGlobalCutout(
        orig,
        mask,
        w,
        h,
        [[ix, iy]],
        { r: orig[idx], g: orig[idx + 1], b: orig[idx + 2] },
        {
          tolerance,
          feather,
          globalMode,
          gradientStep: Math.min(24, Math.round(tolerance * 0.3)),
        }
      );
      renderPreview();
      return;
    }

    pushUndo();
    setLiveMode(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    const radius = Math.max(2, (brushSize / 400) * Math.max(w, h));
    applyBrushStroke(orig, mask, w, h, cx, cy, cx, cy, radius, tool);
    strokeRef.current = { active: true, pointerId: e.pointerId, lastX: cx, lastY: cy };
    renderPreview();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = strokeRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    const orig = origRgbaRef.current;
    const mask = maskRef.current;
    const { w, h } = dimsRef.current;
    if (!orig || !mask || !w || !h || tool === 'wand') return;

    const [cx, cy] = getCanvasPoint(e);
    const radius = Math.max(2, (brushSize / 400) * Math.max(w, h));
    applyBrushStroke(orig, mask, w, h, st.lastX, st.lastY, cx, cy, radius, tool);
    st.lastX = cx;
    st.lastY = cy;
    renderPreview();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (strokeRef.current?.pointerId === e.pointerId) {
      strokeRef.current = null;
    }
  };

  const exportCutoutDataUrl = (): string => {
    const orig = origRgbaRef.current;
    const mask = maskRef.current;
    const { w, h } = dimsRef.current;
    if (!orig || !mask || !w || !h) return '';

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = w;
    fullCanvas.height = h;
    let cropCanvas: HTMLCanvasElement | null = null;
    try {
      const fullCtx = fullCanvas.getContext('2d');
      if (!fullCtx) return '';

      const imgData = fullCtx.createImageData(w, h);
      const out = defringeEdges(orig, mask, w, h, defringe / 100, imgData.data);
      smoothCutoutAlphaEdges(out, w, h, edgeSmooth / 100, out);
      fullCtx.putImageData(imgData, 0, 0);

      if (!autoCrop) return fullCanvas.toDataURL('image/png');

      const total = w * h;
      const finalAlpha = new Uint8ClampedArray(total);
      for (let i = 0; i < total; i++) finalAlpha[i] = out[i * 4 + 3];
      const bounds = findAlphaBounds(finalAlpha, w, h, 14, 2);

      cropCanvas = document.createElement('canvas');
      cropCanvas.width = bounds.width;
      cropCanvas.height = bounds.height;
      const cropCtx = cropCanvas.getContext('2d');
      if (!cropCtx) return fullCanvas.toDataURL('image/png');
      cropCtx.drawImage(
        fullCanvas,
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
        0,
        0,
        bounds.width,
        bounds.height
      );
      return cropCanvas.toDataURL('image/png');
    } finally {
      fullCanvas.width = 0;
      fullCanvas.height = 0;
      if (cropCanvas) {
        cropCanvas.width = 0;
        cropCanvas.height = 0;
      }
    }
  };

  const handleApply = () => {
    const dataUrl = exportCutoutDataUrl();
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      const base = (sourceName || 'cutout').replace(/\.[^.]+$/, '');
      onApply(img, `${base}_cutout.png`);
      onClose();
    };
    img.src = dataUrl;
  };

  const handleDownloadPng = () => {
    const dataUrl = exportCutoutDataUrl();
    if (!dataUrl) return;
    const base = (sourceName || 'object').replace(/\.[^.]+$/, '');
    triggerDataUrlDownload(dataUrl, `${base}_cutout.png`);
  };

  if (!open || !sourceImg) return null;

  const stageBgClass =
    backdrop === 'dark'
      ? 'bg-[#090a0d]'
      : backdrop === 'light'
        ? 'bg-[#f1f3f7]'
        : 'bg-[var(--cs-surface-elevated)]';

  return (
    <div
      className="cs-motion-overlay fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 pt-[calc(12px+env(safe-area-inset-top))] pb-[calc(12px+env(safe-area-inset-bottom))] pl-[calc(12px+env(safe-area-inset-left))] pr-[calc(12px+env(safe-area-inset-right))] bg-[var(--cs-overlay)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cutout-modal-title"
    >
      <div className={`${MODAL_PANEL} max-w-3xl max-h-[min(92dvh,calc(100dvh-24px-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] flex flex-col`}>
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--cs-border)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 id="cutout-modal-title" className="text-sm font-semibold text-[var(--cs-text)] truncate">
              Вырезка фона
            </h2>
            <p className="text-[11px] text-[var(--cs-text-muted)] truncate tabular-nums">
              {dims.w}×{dims.h} px · {tool === 'wand' ? 'Нажмите на фон, чтобы удалить его' : tool === 'erase' ? 'Стирайте лишние области кистью' : 'Восстанавливайте детали кистью'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={historyLen === 0}
              onClick={handleUndo}
              className={`!min-h-[34px] !px-2.5 !rounded-lg ${BTN_SECONDARY}`}
            >
              Отменить
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть редактор вырезания"
              className={`!min-h-[34px] !min-w-[34px] ${BTN_GHOST_ICON}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-[1fr_256px] gap-4">
          {/* Canvas Stage */}
          <div data-cs-slider-preserve-container className="flex flex-col gap-2.5 min-w-0">
            <div
              data-cs-slider-preserve
              className={`relative rounded-xl border border-[var(--cs-border)] min-h-[280px] sm:min-h-[360px] flex items-center justify-center overflow-auto p-4 ${stageBgClass}`}
              style={backdrop === 'checker' ? CHECKERBOARD_STYLE : undefined}
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`block touch-none select-none transition-transform ${
                  tool === 'wand' ? 'cursor-crosshair' : 'cursor-cell'
                } ${zoom2x ? 'scale-150 origin-center' : 'max-w-full max-h-[360px] object-contain'}`}
              />
            </div>

            {/* Backdrop & Zoom Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`grid-cols-3 ${SEG_TRACK}`}
                role="group"
                aria-label="Подложка выреза"
              >
                {[
                  { id: 'checker', label: 'Сетка' },
                  { id: 'dark', label: 'Тёмный' },
                  { id: 'light', label: 'Светлый' },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBackdrop(b.id as StageBackdrop)}
                    className={`!min-h-[28px] !px-2.5 !text-[11px] ${getSegItemClass(backdrop === b.id)}`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onPointerDown={() => setCompareOrig(true)}
                  onPointerUp={() => setCompareOrig(false)}
                  onPointerLeave={() => setCompareOrig(false)}
                  className={`!min-h-[32px] !px-2.5 !rounded-lg ${BTN_SECONDARY}`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Оригинал</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoom2x((z) => !z)}
                  aria-pressed={zoom2x}
                  className={`min-h-[32px] px-2.5 !rounded-lg text-xs font-medium inline-flex items-center gap-1 ${getOptionChipClass(zoom2x)}`}
                >
                  {zoom2x ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                  <span>{zoom2x ? '1×' : '1.5×'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Tools Column */}
          <div className="space-y-3.5">

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleAiCutout}
                disabled={aiRunning}
                className="w-full min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 bg-[var(--cs-accent)] text-[var(--cs-accent-fg)] disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiRunning ? 'ИИ обрабатывает…' : 'Вырезать объект с ИИ'}</span>
              </button>
              {aiMessage && (
                <p className="text-[10px] leading-relaxed text-[var(--cs-text-muted)]" role="status">
                  {aiMessage}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => handleQuickCut('auto')}
                aria-pressed={liveMode === 'auto'}
                className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs ${
                  liveMode === 'auto'
                    ? 'bg-[var(--cs-accent2)] hover:bg-[var(--cs-accent2-hover)] text-[var(--cs-accent-fg)] ring-2 ring-[var(--cs-accent2-border)]'
                    : 'bg-[var(--cs-accent)] hover:bg-[var(--cs-accent-hover)] text-[var(--cs-accent-fg)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Убрать фон автоматически</span>
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleQuickCut('white')}
                  aria-pressed={liveMode === 'white'}
                  className={`min-h-[32px] px-2 !rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1.5 ${getOptionChipClass(liveMode === 'white')}`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-white border border-zinc-400 shrink-0" />
                  <span>Убрать белый</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickCut('black')}
                  aria-pressed={liveMode === 'black'}
                  className={`min-h-[32px] px-2 !rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1.5 ${getOptionChipClass(liveMode === 'black')}`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-950 border border-zinc-500 shrink-0" />
                  <span>Убрать чёрный</span>
                </button>
              </div>
              {liveMode && (
                <p className="text-[10px] text-[var(--cs-accent-text)]">
                  Ползунки ниже обновляют вырез в реальном времени
                </p>
              )}
            </div>

            {/* Tool Picker */}
            <div className={`grid-cols-3 ${DESKTOP_TAB_TRACK}`}>
              {[
                { id: 'wand', label: 'Палочка', icon: Wand2 },
                { id: 'erase', label: 'Ластик', icon: Eraser },
                { id: 'restore', label: 'Вернуть', icon: Paintbrush },
              ].map((item) => {
                const Icon = item.icon;
                const active = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTool(item.id as 'wand' | 'erase' | 'restore')}
                    className={`!min-h-[38px] !px-1 flex-col !gap-0.5 !text-[10px] ${getSubTabClass(active)}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {tool === 'wand' ? (
              <div className="space-y-2.5">
                <RangeSlider
                  id="cut-tol"
                  label="Допуск цвета"
                  value={tolerance}
                  min={4}
                  max={120}
                  onChange={setTolerance}
                />
                <RangeSlider
                  id="cut-feather"
                  label="Мягкость края"
                  value={feather}
                  min={0}
                  max={35}
                  onChange={setFeather}
                />
                <label className="flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={globalMode}
                    onChange={(e) => setGlobalMode(e.target.checked)}
                    className="w-4 h-4 accent-[var(--cs-accent)]"
                  />
                  <span>Убрать цвет везде (внутри букв)</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeSpecks}
                    onChange={(e) => setRemoveSpecks(e.target.checked)}
                    className="w-4 h-4 accent-[var(--cs-accent)]"
                  />
                  <span>Убирать мелкий мусор</span>
                </label>
              </div>
            ) : (
              <RangeSlider
                id="cut-brush"
                label="Размер кисти"
                value={brushSize}
                min={4}
                max={64}
                unit="px"
                onChange={setBrushSize}
              />
            )}

            <RangeSlider
              id="cut-defringe"
              label="Очистить цветную кайму"
              value={defringe}
              min={0}
              max={100}
              unit="%"
              onChange={setDefringe}
            />
            <RangeSlider
              id="cut-edge-smooth"
              label="Сгладить контур объекта"
              value={edgeSmooth}
              min={0}
              max={60}
              unit="%"
              onChange={setEdgeSmooth}
            />
            <p className="text-[10px] leading-relaxed text-[var(--cs-text-muted)]">
              Обработка до 2048 px по длинной стороне. Исходные цвета и детали сохраняются;
              сглаживание затрагивает только полупрозрачную границу.
            </p>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleInvert}
                title="Поменять местами фон и объект"
                className={`!min-h-[34px] !px-2 ${BTN_SECONDARY}`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span>Инвертировать</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className={`!min-h-[34px] !px-2 ${BTN_SECONDARY}`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Сбросить</span>
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={autoCrop}
                onChange={(e) => setAutoCrop(e.target.checked)}
                className="w-4 h-4 accent-[var(--cs-accent)]"
              />
              <span>Обрезать пустые поля по краям</span>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--cs-border)] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[var(--cs-surface-elevated)]">
          <button
            type="button"
            onClick={handleDownloadPng}
            className={`!min-h-[38px] ${BTN_SECONDARY}`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Скачать PNG</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3 rounded-xl text-xs font-medium text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)] transition-colors"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleApply}
              className={`!min-h-[38px] ${BTN_PRIMARY}`}
            >
              <Check className="w-4 h-4" />
              <span>Применить</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

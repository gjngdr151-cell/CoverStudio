import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eraser,
  Eye,
  FlipHorizontal2,
  Paintbrush,
  RotateCcw,
  RotateCw,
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
  defringeEdges,
  findAlphaBounds,
  getCutoutBrushRadius,
  invertMask,
  smoothCutoutAlphaEdges,
} from '../utils/cutout';
import { runCutoutTask } from '../utils/cutoutWorker';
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
import { triggerBlobDownload } from '../utils/zip';
import { RangeSlider } from './RangeSlider';

interface CutoutModalProps {
  open: boolean;
  sourceImg: HTMLImageElement | null;
  sourceName: string;
  onClose: () => void;
  onApply: (img: HTMLImageElement, fileName: string, blob: Blob) => Promise<void> | void;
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
  const [liveRunVersion, setLiveRunVersion] = useState(0);
  const [compareOrig, setCompareOrig] = useState(false);
  const [zoom2x, setZoom2x] = useState(false);
  const [historyLen, setHistoryLen] = useState(0);
  const [redoLen, setRedoLen] = useState(0);
  const [isApplying, setIsApplying] = useState(false);
  const [showAiConsent, setShowAiConsent] = useState(false);
  const [aiProcessing, setAiProcessing] = useState(false);
  const [aiError, setAiError] = useState('');
  const [dims, setDims] = useState({ w: 0, h: 0 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const origRgbaRef = useRef<Uint8ClampedArray | null>(null);
  const origAlphaRef = useRef<Uint8ClampedArray | null>(null);
  const maskRef = useRef<Uint8ClampedArray | null>(null);
  const imgDataRef = useRef<ImageData | null>(null);
  const previewIsOriginalRef = useRef(false);
  const historyRef = useRef<Uint8ClampedArray[]>([]);
  const redoHistoryRef = useRef<Uint8ClampedArray[]>([]);
  const liveParameterUndoArmedRef = useRef(false);
  const dimsRef = useRef({ w: 0, h: 0 });
  const strokeRef = useRef<{ active: boolean; pointerId: number; lastX: number; lastY: number } | null>(null);
  const lastLiveModeRunAtRef = useRef(0);
  const previewInitializedRef = useRef(false);
  const activeCutoutAbortRef = useRef<AbortController | null>(null);
  const activeCutoutKindRef = useRef<'live' | 'wand' | null>(null);

  const cancelActiveCutout = () => {
    activeCutoutAbortRef.current?.abort();
    activeCutoutAbortRef.current = null;
    activeCutoutKindRef.current = null;
  };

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
        previewIsOriginalRef.current = true;
        out.set(orig);
      } else {
        previewIsOriginalRef.current = false;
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
    redoHistoryRef.current = [];
    setRedoLen(0);
  }, []);

  const armLiveParameterUndo = () => {
    if (!liveMode || liveParameterUndoArmedRef.current) return;
    pushUndo();
    liveParameterUndoArmedRef.current = true;
  };

  const resetLiveParameterUndo = () => {
    liveParameterUndoArmedRef.current = false;
  };

  const runLiveMode = useCallback(
    async (
      mode: 'auto' | 'white' | 'black',
      tol: number,
      feath: number,
      globalFlag: boolean,
      specksFlag: boolean
    ) => {
      const orig = origRgbaRef.current;
      const { w, h } = dimsRef.current;
      if (!orig || !w || !h) return;

      cancelActiveCutout();
      const controller = new AbortController();
      activeCutoutAbortRef.current = controller;
      activeCutoutKindRef.current = 'live';
      try {
        const result = mode === 'auto'
          ? await runCutoutTask({
              type: 'auto',
              rgba: orig,
              w,
              h,
              options: { tolerance: tol, feather: feath, globalMode: globalFlag, removeSpecks: specksFlag },
            }, controller.signal)
          : await runCutoutTask({
              type: 'manual',
              rgba: orig,
              w,
              h,
              preset: mode,
              tolerance: tol,
              feather: feath,
              globalMode: globalFlag,
            }, controller.signal);

        if (controller.signal.aborted || activeCutoutAbortRef.current !== controller) return;
        maskRef.current = result.mask;
        renderPreviewRef.current();
      } catch (error) {
        if (!(error instanceof Error && error.name === 'AbortError')) throw error;
      } finally {
        if (activeCutoutAbortRef.current === controller) {
          activeCutoutAbortRef.current = null;
          activeCutoutKindRef.current = null;
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!open || !sourceImg || sourceImg.naturalWidth === 0) return;
    previewInitializedRef.current = false;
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
    redoHistoryRef.current = [];
    liveParameterUndoArmedRef.current = false;
    dimsRef.current = { w, h };

    setHistoryLen(0);
    setRedoLen(0);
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
      previewInitializedRef.current = true;
      renderPreviewRef.current(undefined, false);
    });
  }, [open, sourceImg]);

  useEffect(() => {
    if (!open || !liveMode) return;
    // Throttle requests while sliders move; the pixel work itself runs off-thread.
    const elapsed = Date.now() - lastLiveModeRunAtRef.current;
    const delay = Math.max(0, 120 - elapsed);
    const timer = window.setTimeout(() => {
      lastLiveModeRunAtRef.current = Date.now();
      void runLiveMode(liveMode, tolerance, feather, globalMode, removeSpecks);
    }, delay);
    return () => {
      window.clearTimeout(timer);
      // Do not cancel a newer wand task started by a pointer event in this render.
      if (activeCutoutKindRef.current === 'live') cancelActiveCutout();
    };
  }, [open, liveMode, tolerance, feather, globalMode, removeSpecks, liveRunVersion, runLiveMode]);

  useEffect(() => () => cancelActiveCutout(), [open]);

  useEffect(() => {
    // The source-image initialization effect already draws the first frame.
    // Avoid a second full-resolution pixel pass before its animation frame runs.
    if (open && previewInitializedRef.current) renderPreview(defringe, compareOrig);
  }, [open, defringe, edgeSmooth, compareOrig, renderPreview]);

  useEscapeKey(open, onClose);

  const handleQuickCut = (mode: 'auto' | 'white' | 'black') => {
    if (!origRgbaRef.current) return;
    // Every run is a new mask edit, including tapping the currently selected mode again.
    pushUndo();
    resetLiveParameterUndo();
    setLiveMode(mode);
    // The effect performs the work once after React has committed the mode.
    // Incrementing the version also lets tapping the active mode run it again.
    setLiveRunVersion((version) => version + 1);
  };

  const handleUndo = () => {
    cancelActiveCutout();
    const prev = historyRef.current.pop();
    if (!prev || !maskRef.current) return;
    redoHistoryRef.current.push(new Uint8ClampedArray(maskRef.current));
    if (redoHistoryRef.current.length > MAX_HISTORY_STEPS) redoHistoryRef.current.shift();
    setRedoLen(redoHistoryRef.current.length);
    setLiveMode(null);
    resetLiveParameterUndo();
    maskRef.current = prev;
    setHistoryLen(historyRef.current.length);
    renderPreview();
  };

  const handleRedo = () => {
    cancelActiveCutout();
    const next = redoHistoryRef.current.pop();
    if (!next || !maskRef.current) return;
    historyRef.current.push(new Uint8ClampedArray(maskRef.current));
    if (historyRef.current.length > MAX_HISTORY_STEPS) historyRef.current.shift();
    setHistoryLen(historyRef.current.length);
    setRedoLen(redoHistoryRef.current.length);
    setLiveMode(null);
    resetLiveParameterUndo();
    maskRef.current = next;
    renderPreview();
  };

  const handleReset = () => {
    cancelActiveCutout();
    if (!origAlphaRef.current) return;
    pushUndo();
    setLiveMode(null);
    maskRef.current = new Uint8ClampedArray(origAlphaRef.current);
    renderPreview();
  };

  const handleInvert = () => {
    cancelActiveCutout();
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
    cancelActiveCutout();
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
      const controller = new AbortController();
      activeCutoutAbortRef.current = controller;
      activeCutoutKindRef.current = 'wand';
      void runCutoutTask({
        type: 'flood',
        rgba: orig,
        mask,
        w,
        h,
        seeds: [[ix, iy]],
        targetColor: { r: orig[idx], g: orig[idx + 1], b: orig[idx + 2] },
        options: {
          tolerance,
          feather,
          globalMode,
          gradientStep: Math.min(24, Math.round(tolerance * 0.3)),
        },
      }, controller.signal).then((result) => {
        if (controller.signal.aborted || activeCutoutAbortRef.current !== controller) return;
        maskRef.current = result.mask;
        renderPreview();
      }).catch((error) => {
        if (!(error instanceof Error && error.name === 'AbortError')) throw error;
      }).finally(() => {
        if (activeCutoutAbortRef.current === controller) {
          activeCutoutAbortRef.current = null;
          activeCutoutKindRef.current = null;
        }
      });
      return;
    }

    pushUndo();
    setLiveMode(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    const radius = getCutoutBrushRadius(brushSize);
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
    const radius = getCutoutBrushRadius(brushSize);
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

  const exportCutoutBlob = async (): Promise<Blob> => {
    const orig = origRgbaRef.current;
    const mask = maskRef.current;
    const { w, h } = dimsRef.current;
    if (!orig || !mask || !w || !h) throw new Error('Нет готовой вырезки');

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = w;
    fullCanvas.height = h;
    let cropCanvas: HTMLCanvasElement | null = null;
    const encode = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Не удалось подготовить PNG')), 'image/png');
    });
    try {
      const fullCtx = fullCanvas.getContext('2d');
      if (!fullCtx) throw new Error('Canvas недоступен');
      // The preview already contains the full-resolution defringed + smoothed result.
      // Reuse it instead of running both expensive pixel passes a second time on Apply.
      if (
        previewIsOriginalRef.current ||
        !imgDataRef.current ||
        imgDataRef.current.width !== w ||
        imgDataRef.current.height !== h
      ) {
        renderPreview(undefined, false);
      }
      const renderedData = imgDataRef.current;
      if (!renderedData) throw new Error('Предпросмотр вырезки ещё не готов');
      fullCtx.putImageData(renderedData, 0, 0);

      if (!autoCrop) return await encode(fullCanvas);
      const total = w * h;
      const finalAlpha = new Uint8ClampedArray(total);
      const renderedPixels = renderedData.data;
      for (let i = 0; i < total; i++) finalAlpha[i] = renderedPixels[i * 4 + 3];
      const bounds = findAlphaBounds(finalAlpha, w, h, 14, 2);
      cropCanvas = document.createElement('canvas');
      cropCanvas.width = bounds.width;
      cropCanvas.height = bounds.height;
      const cropCtx = cropCanvas.getContext('2d');
      if (!cropCtx) throw new Error('Canvas обрезки недоступен');
      cropCtx.imageSmoothingEnabled = true;
      cropCtx.imageSmoothingQuality = 'high';
      cropCtx.drawImage(fullCanvas, bounds.x, bounds.y, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
      return await encode(cropCanvas);
    } finally {
      fullCanvas.width = 0;
      fullCanvas.height = 0;
      if (cropCanvas) {
        cropCanvas.width = 0;
        cropCanvas.height = 0;
      }
    }
  };

  const handleApply = async () => {
    if (isApplying) return;
    setIsApplying(true);
    let objectUrl: string | null = null;
    try {
      const blob = await exportCutoutBlob();
      objectUrl = URL.createObjectURL(blob);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Не удалось декодировать вырезанный объект'));
        img.src = objectUrl!;
      });
      const base = (sourceName || 'cutout').replace(/\\.[^.]+$/, '');
      await onApply(img, `${base}_cutout.png`, blob);
      onClose();
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setIsApplying(false);
    }
  };


  const handleAiCutout = async () => {
    const nativeBridge = (window as Window & {
      AndroidAI?: { removeBackground: (dataUrl: string, callbackId: string) => void };
      __csAiBackgroundResult?: (callbackId: string, dataUrl: string, error: string) => void;
    });
    if (!sourceImg || !nativeBridge.AndroidAI || aiProcessing) return;
    setAiProcessing(true);
    setAiError('');
    try {
      const uploadCanvas = document.createElement('canvas');
      const { w, h } = dimsRef.current;
      if (!w || !h) throw new Error('Изображение ещё не подготовлено');
      uploadCanvas.width = w;
      uploadCanvas.height = h;
      const uploadCtx = uploadCanvas.getContext('2d');
      if (!uploadCtx) throw new Error('Не удалось подготовить изображение');
      uploadCtx.drawImage(sourceImg, 0, 0, w, h);
      const uploadDataUrl = uploadCanvas.toDataURL('image/png');
      uploadCanvas.width = 0;
      uploadCanvas.height = 0;

      const callbackId = `cutout-${Date.now()}`;
      const resultDataUrl = await new Promise<string>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          delete nativeBridge.__csAiBackgroundResult;
          reject(new Error('Сервис не ответил за 2 минуты. Локальная вырезка сохранена.'));
        }, 125000);
        nativeBridge.__csAiBackgroundResult = (id, dataUrl, error) => {
          if (id !== callbackId) return;
          window.clearTimeout(timeout);
          delete nativeBridge.__csAiBackgroundResult;
          if (error) reject(new Error(error));
          else if (dataUrl) resolve(dataUrl);
          else reject(new Error('Сервис вернул пустой результат'));
        };
        nativeBridge.AndroidAI!.removeBackground(uploadDataUrl, callbackId);
      });
      const resultBlob = await (await fetch(resultDataUrl)).blob();
      if (resultBlob.type !== 'image/png') throw new Error('Сервис вернул неподдерживаемый результат');
      const resultUrl = URL.createObjectURL(resultBlob);
      try {
        const resultImage = new Image();
        await new Promise<void>((resolve, reject) => {
          resultImage.onload = () => resolve();
          resultImage.onerror = () => reject(new Error('Не удалось открыть результат ИИ'));
          resultImage.src = resultUrl;
        });
        const { w: targetW, h: targetH } = dimsRef.current;
        const resultCanvas = document.createElement('canvas');
        resultCanvas.width = targetW;
        resultCanvas.height = targetH;
        const resultCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
        if (!resultCtx) throw new Error('Не удалось прочитать результат ИИ');
        resultCtx.clearRect(0, 0, targetW, targetH);
        resultCtx.drawImage(resultImage, 0, 0, targetW, targetH);
        const pixels = resultCtx.getImageData(0, 0, targetW, targetH).data;
        const nextMask = new Uint8ClampedArray(targetW * targetH);
        let transparentPixels = 0;
        for (let i = 0; i < nextMask.length; i++) {
          nextMask[i] = pixels[i * 4 + 3];
          if (nextMask[i] < 250) transparentPixels++;
        }
        resultCanvas.width = 0;
        resultCanvas.height = 0;
        if (transparentPixels < Math.max(8, nextMask.length * 0.002)) {
          throw new Error('ИИ не вернул прозрачную вырезку. Текущий результат не изменён.');
        }
        pushUndo();
        cancelActiveCutout();
        setLiveMode(null);
        maskRef.current = nextMask;
        setRedoLen(0);
        redoHistoryRef.current = [];
        renderPreviewRef.current(undefined, false);
        setShowAiConsent(false);
      } finally {
        URL.revokeObjectURL(resultUrl);
      }
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'Не удалось улучшить вырезку ИИ');
    } finally {
      setAiProcessing(false);
    }
  };

  const handleDownloadPng = async () => {
    try {
      const blob = await exportCutoutBlob();
      const base = (sourceName || 'object').replace(/\\.[^.]+$/, '');
      await triggerBlobDownload(blob, `${base}_cutout.png`);
    } catch {
      // Keep the editor open; the user can retry the export.
    }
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
              disabled={redoLen === 0}
              onClick={handleRedo}
              title="Повторить действие"
              aria-label="Повторить действие"
              className={`!min-h-[34px] !min-w-[34px] !px-2 ${BTN_SECONDARY}`}
            >
              <RotateCw className="w-3.5 h-3.5" />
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


              <div className="rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] p-2.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold"><Sparkles className="h-4 w-4 text-[var(--cs-accent-text)]"/> ИИ-улучшение вырезки</div>
                <p className="text-[10px] leading-relaxed text-[var(--cs-text-muted)]">Облачная модель точнее отделяет сложные объекты, волосы и мелкие детали. Результат заменит только маску, сохранив исходные цвета и разрешение текущего редактора.</p>
                {!showAiConsent ? (
                  <button type="button" disabled={!(window as Window & { AndroidAI?: unknown }).AndroidAI || aiProcessing} onClick={() => { setAiError(''); setShowAiConsent(true); }} className={`w-full min-h-[36px] px-2 rounded-lg text-[11px] font-semibold ${BTN_SECONDARY} disabled:opacity-40`}>
                    <Sparkles className="h-3.5 w-3.5"/> Улучшить вырезку ИИ
                  </button>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[10px] leading-relaxed text-[var(--cs-text)]">Для обработки потребуется интернет. Изображение будет отправлено во внешний сервис BGNinja. По заявлению сервиса, изображения обрабатываются в памяти и не сохраняются. Бесплатный лимит — 10 обработок в сутки на IP-адрес; сервис получает сетевой IP для ограничения запросов. Имя, почта, телефон, проекты и история не отправляются. Продолжить?</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button type="button" onClick={() => setShowAiConsent(false)} className={`min-h-[34px] rounded-lg text-[11px] ${BTN_SECONDARY}`}>Не сейчас</button>
                      <button type="button" disabled={aiProcessing} onClick={() => void handleAiCutout()} className={`min-h-[34px] rounded-lg text-[11px] ${BTN_PRIMARY} disabled:opacity-50`}>{aiProcessing ? 'Обработка…' : 'Разрешить и улучшить'}</button>
                    </div>
                  </div>
                )}
                {!(window as Window & { AndroidAI?: unknown }).AndroidAI && <p className="text-[10px] text-[var(--cs-text-muted)]">ИИ доступен в установленной версии Android. Локальные инструменты продолжают работать.</p>}
                {aiError && <p role="alert" className="text-[10px] text-red-500">{aiError}</p>}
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
              <div
                className="space-y-2.5"
                onPointerDownCapture={armLiveParameterUndo}
                onPointerUpCapture={resetLiveParameterUndo}
                onPointerCancelCapture={resetLiveParameterUndo}
                onBlurCapture={resetLiveParameterUndo}
                onKeyDownCapture={armLiveParameterUndo}
              >
                <RangeSlider
                  id="cut-tol"
                  label="Допуск цвета"
                  value={tolerance}
                  min={4}
                  max={120}
                  onChange={(value) => { armLiveParameterUndo(); setTolerance(value); }}
                />
                <RangeSlider
                  id="cut-feather"
                  label="Мягкость края"
                  value={feather}
                  min={0}
                  max={35}
                  onChange={(value) => { armLiveParameterUndo(); setFeather(value); }}
                />
                <label className="flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={globalMode}
                    onChange={(e) => { armLiveParameterUndo(); setGlobalMode(e.target.checked); }}
                    className="w-4 h-4 accent-[var(--cs-accent)]"
                  />
                  <span>Убрать цвет везде (внутри букв)</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeSpecks}
                    onChange={(e) => { armLiveParameterUndo(); setRemoveSpecks(e.target.checked); }}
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
              onClick={() => void handleApply()}
              disabled={isApplying}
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

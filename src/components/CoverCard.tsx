import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Copy,
  Download,
  Image as ImageIcon,
  Maximize2,
  Palette,
  RotateCcw,
  Share2,
  Shuffle,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  CoverItem,
  CoverLiquidLayer,
  CoverSettings,
  LiquidLayerEffectMode,
  LiquidLayerEffects,
  LiquidLayerInheritedFlags,
} from '../types/studio';
import { clamp } from '../utils/color';
import { renderCoverCanvas } from '../utils/coverRenderer';
import {
  createDefaultLiquidLayerEffects,
  hasCustomLiquidEffectsModified,
  sanitizeLiquidLayerEffects,
} from '../utils/liquidLayerEffects';
import {
  type CanvasGestureSnapshot,
  exceedsDragDeadzone,
  exceedsPinchDeadzone,
  hasCanvasGestureChanged,
} from '../utils/coverHistoryHelpers';

interface CoverCardProps {
  item: CoverItem;
  index: number;
  total: number;
  isSelected: boolean;
  hideSliderPreserve?: boolean;
  effectiveSettings: CoverSettings;
  customLogoImg: HTMLImageElement | null;
  customFontFamily: string | null;
  onSelect: () => void;
  onUpdateTitle: (title: string) => void;
  onUpdateSubtitle: (subtitle: string) => void;
  onCommitText?: () => void;
  onUpdateTransform: (
    patch: Partial<Pick<CoverItem, 'offsetX' | 'offsetY' | 'zoom' | 'rotation'>>,
    commitHistory?: boolean
  ) => void;
  onUpdateTextOffset: (x: number, y: number, commitHistory?: boolean) => void;
  onUpdateLiquidLayer: (
    patch: Partial<Pick<CoverLiquidLayer, 'offsetX' | 'offsetY' | 'scale' | 'rotation' | 'effects'>>,
    commitHistory?: boolean
  ) => void;
  onRemoveLiquidLayer: () => void;
  onOpenLiquid3D: () => void;
  onCycleTextContrast: () => void;
  onReplacePhoto: (file: File) => void;
  onRandomGradient: () => void;
  onExtractPalette: () => void;
  onDownload: () => void;
  onShare: () => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

interface PointerPos {
  x: number;
  y: number;
}

interface InteractionState extends CanvasGestureSnapshot {
  moved: boolean;
  pinchMoved: boolean;
  startX: number;
  startY: number;
  pinchDist: number;
  pinchZoom: number;
  pinchLiquidScale: number;
}

export function CoverCard({
  item,
  index,
  total,
  isSelected,
  hideSliderPreserve = false,
  effectiveSettings,
  customLogoImg,
  customFontFamily,
  onSelect,
  onUpdateTitle,
  onUpdateSubtitle,
  onCommitText,
  onUpdateTransform,
  onUpdateTextOffset,
  onUpdateLiquidLayer,
  onRemoveLiquidLayer,
  onOpenLiquid3D,
  onCycleTextContrast,
  onReplacePhoto,
  onRandomGradient,
  onExtractPalette,
  onDownload,
  onShare,
  onMove,
  onDuplicate,
  onDelete,
}: CoverCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dragTarget, setDragTarget] = useState<'bg' | 'liquid' | 'text'>('bg');
  const [showFrameControls, setShowFrameControls] = useState(false);
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const prevHasLiquidRef = useRef(Boolean(item.liquidLayer));
  const pointersRef = useRef<Map<number, PointerPos>>(new Map());
  const gestureRef = useRef<InteractionState>({
    mode: 'none',
    moved: false,
    pinchMoved: false,
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
    origZoom: 1,
    lastOffsetX: 0,
    lastOffsetY: 0,
    lastZoom: 1,
    origTextX: 0,
    origTextY: 0,
    lastTextX: 0,
    lastTextY: 0,
    origLiquidX: 0,
    origLiquidY: 0,
    origLiquidScale: 0.88,
    lastLiquidX: 0,
    lastLiquidY: 0,
    lastLiquidScale: 0.88,
    pinchDist: 0,
    pinchZoom: 1,
    pinchLiquidScale: 0.88,
  });

  useEffect(() => {
    const hasNow = Boolean(item.liquidLayer);
    if (hasNow && !prevHasLiquidRef.current) {
      setDragTarget('liquid');
    } else if (!hasNow && dragTarget === 'liquid') {
      setDragTarget('bg');
    }
    prevHasLiquidRef.current = hasNow;
  }, [item.liquidLayer, dragTarget]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      renderCoverCanvas({
        canvas,
        item,
        index,
        settings: effectiveSettings,
        targetWidth: 640,
        customLogoImg,
        customFontFamily,
        showSnapGuides: dragTarget === 'text' || dragTarget === 'liquid' ? snapGuide : undefined,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [item, index, effectiveSettings, customLogoImg, customFontFamily, dragTarget, snapGuide]);

  const toCanvasScale = (canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    return 1000 / Math.max(200, rect.width);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    onSelect();
    const canvas = e.currentTarget;
    canvas.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const isLiquidPinch = dragTarget === 'liquid' && Boolean(item.liquidLayer);
      const prev = gestureRef.current;
      gestureRef.current = {
        ...prev,
        mode: isLiquidPinch ? 'pinch-liquid' : 'pinch',
        pinchMoved: false,
        pinchDist: Math.max(1, dist),
        pinchZoom: prev.mode === 'none' ? item.zoom : prev.lastZoom,
        pinchLiquidScale:
          prev.mode === 'none' ? (item.liquidLayer?.scale ?? 0.88) : prev.lastLiquidScale,
      };
      return;
    }

    const activeMode =
      dragTarget === 'text'
        ? 'text'
        : dragTarget === 'liquid' && item.liquidLayer
          ? 'liquid'
          : 'pan';

    const initLiquidX = item.liquidLayer?.offsetX ?? 0;
    const initLiquidY = item.liquidLayer?.offsetY ?? 0;
    const initLiquidScale = item.liquidLayer?.scale ?? 0.88;

    gestureRef.current = {
      mode: activeMode,
      moved: false,
      pinchMoved: false,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: item.offsetX,
      origOffsetY: item.offsetY,
      origZoom: item.zoom,
      lastOffsetX: item.offsetX,
      lastOffsetY: item.offsetY,
      lastZoom: item.zoom,
      origTextX: effectiveSettings.textOffsetX,
      origTextY: effectiveSettings.textOffsetY,
      lastTextX: effectiveSettings.textOffsetX,
      lastTextY: effectiveSettings.textOffsetY,
      origLiquidX: initLiquidX,
      origLiquidY: initLiquidY,
      origLiquidScale: initLiquidScale,
      lastLiquidX: initLiquidX,
      lastLiquidY: initLiquidY,
      lastLiquidScale: initLiquidScale,
      pinchDist: 0,
      pinchZoom: item.zoom,
      pinchLiquidScale: initLiquidScale,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const g = gestureRef.current;
    if (g.mode === 'pinch-liquid') {
      if (pointersRef.current.size < 2 || !item.liquidLayer) return;
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (!g.pinchMoved && !exceedsPinchDeadzone(dist, g.pinchDist)) return;
      g.pinchMoved = true;
      g.moved = true;
      const nextScale = Number(clamp(g.pinchLiquidScale * (dist / g.pinchDist), 0.25, 2.2).toFixed(2));
      if (nextScale === g.lastLiquidScale) return;
      g.lastLiquidScale = nextScale;
      onUpdateLiquidLayer({ scale: nextScale }, false);
      return;
    }
    if (g.mode === 'pinch') {
      if (pointersRef.current.size < 2) return;
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (!g.pinchMoved && !exceedsPinchDeadzone(dist, g.pinchDist)) return;
      g.pinchMoved = true;
      g.moved = true;
      const nextZoom = Number(clamp(g.pinchZoom * (dist / g.pinchDist), 1, 3).toFixed(2));
      if (nextZoom === g.lastZoom) return;
      g.lastZoom = nextZoom;
      onUpdateTransform({ zoom: nextZoom }, false);
      return;
    }
    if (g.mode === 'none') return;

    const rawDx = e.clientX - g.startX;
    const rawDy = e.clientY - g.startY;
    if (!g.moved && !exceedsDragDeadzone(rawDx, rawDy)) return;
    g.moved = true;

    const scale = toCanvasScale(e.currentTarget);
    const dx = rawDx * scale;
    const dy = rawDy * scale;

    if (g.mode === 'text') {
      let nx = clamp(Math.round(g.origTextX + dx), -220, 220);
      let ny = clamp(Math.round(g.origTextY + dy), -220, 220);
      const snapX = Math.abs(nx) <= 10;
      const snapY = Math.abs(ny) <= 10;
      if (snapX) nx = 0;
      if (snapY) ny = 0;
      setSnapGuide({ x: snapX, y: snapY });
      if (nx === g.lastTextX && ny === g.lastTextY) return;
      g.lastTextX = nx;
      g.lastTextY = ny;
      onUpdateTextOffset(nx, ny, false);
    } else if (g.mode === 'liquid' && item.liquidLayer) {
      let nx = clamp(Math.round(g.origLiquidX + dx), -500, 500);
      let ny = clamp(Math.round(g.origLiquidY + dy), -500, 500);
      const snapX = Math.abs(nx) <= 10;
      const snapY = Math.abs(ny) <= 10;
      if (snapX) nx = 0;
      if (snapY) ny = 0;
      setSnapGuide({ x: snapX, y: snapY });
      if (nx === g.lastLiquidX && ny === g.lastLiquidY) return;
      g.lastLiquidX = nx;
      g.lastLiquidY = ny;
      onUpdateLiquidLayer({ offsetX: nx, offsetY: ny }, false);
    } else if (g.mode === 'pan') {
      const nx = clamp(Math.round(g.origOffsetX + dx), -500, 500);
      const ny = clamp(Math.round(g.origOffsetY + dy), -500, 500);
      if (nx === g.lastOffsetX && ny === g.lastOffsetY) return;
      g.lastOffsetX = nx;
      g.lastOffsetY = ny;
      onUpdateTransform({ offsetX: nx, offsetY: ny }, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.delete(e.pointerId);
    const g = gestureRef.current;
    setSnapGuide({ x: false, y: false });
    if (pointersRef.current.size === 0 && g.mode !== 'none') {
      if (hasCanvasGestureChanged(g)) {
        if (g.mode === 'text') {
          onUpdateTextOffset(g.lastTextX, g.lastTextY, true);
        } else if ((g.mode === 'liquid' || g.mode === 'pinch-liquid') && item.liquidLayer) {
          onUpdateLiquidLayer(
            {
              offsetX: g.lastLiquidX,
              offsetY: g.lastLiquidY,
              scale: g.lastLiquidScale,
            },
            true
          );
        } else {
          onUpdateTransform(
            { offsetX: g.lastOffsetX, offsetY: g.lastOffsetY, zoom: g.lastZoom },
            true
          );
        }
      }
      g.mode = 'none';
      g.moved = false;
      g.pinchMoved = false;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!e.ctrlKey && !e.metaKey && !showFrameControls) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    if (dragTarget === 'liquid' && item.liquidLayer) {
      const nextScale = clamp(Number((item.liquidLayer.scale + delta).toFixed(2)), 0.25, 2.2);
      onUpdateLiquidLayer({ scale: nextScale }, true);
      return;
    }
    const nextZoom = clamp(Number((item.zoom + delta).toFixed(2)), 1, 3);
    onUpdateTransform({ zoom: nextZoom }, true);
  };

  const liquidEffects = item.liquidLayer
    ? sanitizeLiquidLayerEffects(item.liquidLayer.effects)
    : null;

  const updateLiquidEffects = (
    updater: (cur: LiquidLayerEffects) => LiquidLayerEffects,
    commitHistory: boolean
  ) => {
    if (!item.liquidLayer) return;
    const cur = sanitizeLiquidLayerEffects(item.liquidLayer.effects);
    onUpdateLiquidLayer({ effects: updater(cur) }, commitHistory);
  };

  const hasOverrides = Object.keys(item.overrides || {}).length > 0;
  const labelText = item.title.replace(/\n+/g, ' ').trim() || `Обложка ${index + 1}`;
  const contrastLabel =
    effectiveSettings.textColorMode === 'white'
      ? 'белый'
      : effectiveSettings.textColorMode === 'black'
        ? 'чёрный'
        : effectiveSettings.textColorMode === 'custom'
          ? 'свой'
          : 'авто';
  const liquidModeLabel =
    liquidEffects?.mode === 'custom'
      ? 'свои'
      : liquidEffects?.mode === 'combined'
        ? 'комбо'
        : 'общие';

  return (
    <article
      onClick={onSelect}
      className={`rounded-2xl border p-3.5 transition-all bg-white dark:bg-[#14161c] flex flex-col gap-3 ${
        isSelected
          ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-md shadow-blue-950/5'
          : 'border-zinc-200 dark:border-zinc-800/90 hover:border-zinc-300 dark:hover:border-zinc-700'
      }`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
            {String(index + 1).padStart(2, '0')}
          </span>
          {item.zoom > 1.01 && (
            <span className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[10px] font-medium tabular-nums text-zinc-600 dark:text-zinc-300">
              {item.zoom.toFixed(1)}×
            </span>
          )}
          {hasOverrides && (
            <span className="px-1.5 py-0.5 rounded-md bg-blue-500/10 text-[10px] font-medium text-blue-600 dark:text-blue-400 truncate">
              Свой стиль
            </span>
          )}
        </div>

        <div
          role="group"
          aria-label="Режим перетаскивания"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0"
        >
          <button
            type="button"
            onClick={() => setDragTarget('bg')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
              dragTarget === 'bg'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            Фон
          </button>
          {item.liquidLayer && (
            <button
              type="button"
              onClick={() => setDragTarget('liquid')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                dragTarget === 'liquid'
                  ? 'bg-white dark:bg-zinc-800 text-violet-600 dark:text-violet-400 shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              3D
            </button>
          )}
          <button
            type="button"
            onClick={() => setDragTarget('text')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
              dragTarget === 'text'
                ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            Текст
          </button>
        </div>
      </div>

      {/* Preview Canvas (sticky below mobile header while inline 3D / Frame drawer is open) */}
      <div
        data-cs-slider-preserve={isSelected && !hideSliderPreserve ? '' : undefined}
        data-testid={`cover-preview-wrap-${index}`}
        className={`relative ${
          showFrameControls
            ? 'max-lg:sticky max-lg:top-[var(--cs-header-h,124px)] max-lg:z-20 max-lg:-mx-2 max-lg:-mt-px max-lg:px-2 max-lg:pt-2 max-lg:pb-2 max-lg:rounded-b-xl max-lg:bg-white max-lg:dark:bg-[#14161c] max-lg:border-b max-lg:border-zinc-200/80 max-lg:dark:border-zinc-800/80 max-lg:shadow-sm max-lg:shadow-black/10'
            : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          data-testid={`cover-canvas-${index}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          className={`block touch-none select-none cursor-grab active:cursor-grabbing ${
            effectiveSettings.aspectRatio === '9:16' ? 'aspect-[9/16]' : 'aspect-square'
          } ${
            showFrameControls
              ? 'max-lg:h-[clamp(160px,29dvh,236px)] max-lg:w-auto max-lg:max-w-full max-lg:mx-auto lg:w-full'
              : 'w-full'
          } ${
            effectiveSettings.shapeMode === 'rounded' && effectiveSettings.aspectRatio === '1:1'
              ? 'rounded-[22px]'
              : 'rounded-lg'
          }`}
        />
      </div>
      <p className="-mt-1 text-[10px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        {dragTarget === 'text'
          ? 'Перетаскивайте текст пальцем · двумя пальцами изменяйте масштаб фона'
          : dragTarget === 'liquid' && item.liquidLayer
            ? 'Перетаскивайте 3D-фигуру пальцем · двумя пальцами изменяйте размер'
            : 'Перетаскивайте фон пальцем · двумя пальцами изменяйте масштаб'}
      </p>

      {item.liquidLayer && (
        <div
          className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border border-violet-500/30 bg-violet-500/8 dark:bg-violet-500/12 text-[11px]"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-violet-700 dark:text-violet-300 truncate">
            <Box className="w-3.5 h-3.5 shrink-0" />
            <span>
              3D-слой · {Math.round(item.liquidLayer.scale * 100)}% · {liquidModeLabel}
            </span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDragTarget('liquid');
                setShowFrameControls((prev) => !prev);
              }}
              className="px-2 py-1 rounded-lg bg-white/80 dark:bg-zinc-900/90 border border-violet-500/25 text-violet-700 dark:text-violet-300 font-medium hover:bg-white dark:hover:bg-zinc-800"
            >
              Настроить
            </button>
            <button
              type="button"
              onClick={onRemoveLiquidLayer}
              aria-label="Удалить 3D-слой"
              title="Удалить 3D-слой"
              className="p-1 rounded-lg text-zinc-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 hover:bg-rose-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Context-aware Frame / 3D Layer drawer */}
      {showFrameControls && (
        <div
          className="pt-2.5 pb-1.5 border-t border-b border-zinc-200 dark:border-zinc-800 space-y-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          {dragTarget === 'liquid' && item.liquidLayer && liquidEffects ? (
            <div className="space-y-3" data-testid={`l3d-panel-${index}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                  Параметры 3D-слоя
                </div>
                <span className="text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
                  X: {item.liquidLayer.offsetX} · Y: {item.liquidLayer.offsetY}
                </span>
              </div>

              <div data-cs-slider-group className="space-y-1">
                <div data-cs-slider-header className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                  <label htmlFor={`l3d-scale-${item.id}`}>Размер 3D</label>
                  <span>{Math.round(item.liquidLayer.scale * 100)}%</span>
                </div>
                <input
                  id={`l3d-scale-${item.id}`}
                  type="range"
                  min={25}
                  max={220}
                  value={Math.round(item.liquidLayer.scale * 100)}
                  onChange={(e) => onUpdateLiquidLayer({ scale: Number(e.target.value) / 100 }, false)}
                  onPointerUp={() =>
                    item.liquidLayer && onUpdateLiquidLayer({ scale: item.liquidLayer.scale }, true)
                  }
                  className="w-full h-5 accent-violet-600 cursor-pointer"
                />
              </div>

              <div data-cs-slider-group className="space-y-1">
                <div data-cs-slider-header className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                  <label htmlFor={`l3d-rot-${item.id}`}>Поворот 3D</label>
                  <span>{item.liquidLayer.rotation}°</span>
                </div>
                <input
                  id={`l3d-rot-${item.id}`}
                  type="range"
                  min={-180}
                  max={180}
                  value={item.liquidLayer.rotation}
                  onChange={(e) => onUpdateLiquidLayer({ rotation: Number(e.target.value) }, false)}
                  onPointerUp={() =>
                    item.liquidLayer && onUpdateLiquidLayer({ rotation: item.liquidLayer.rotation }, true)
                  }
                  className="w-full h-5 accent-violet-600 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div data-cs-slider-group className="space-y-0.5">
                  <div data-cs-slider-header className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    <label htmlFor={`l3d-ox-${item.id}`}>Смещение X</label>
                    <span>{item.liquidLayer.offsetX}</span>
                  </div>
                  <input
                    id={`l3d-ox-${item.id}`}
                    type="range"
                    min={-500}
                    max={500}
                    value={item.liquidLayer.offsetX}
                    onChange={(e) => onUpdateLiquidLayer({ offsetX: Number(e.target.value) }, false)}
                    onPointerUp={() =>
                      item.liquidLayer && onUpdateLiquidLayer({ offsetX: item.liquidLayer.offsetX }, true)
                    }
                    className="w-full h-4 accent-violet-600 cursor-pointer"
                  />
                </div>
                <div data-cs-slider-group className="space-y-0.5">
                  <div data-cs-slider-header className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    <label htmlFor={`l3d-oy-${item.id}`}>Смещение Y</label>
                    <span>{item.liquidLayer.offsetY}</span>
                  </div>
                  <input
                    id={`l3d-oy-${item.id}`}
                    type="range"
                    min={-500}
                    max={500}
                    value={item.liquidLayer.offsetY}
                    onChange={(e) => onUpdateLiquidLayer({ offsetY: Number(e.target.value) }, false)}
                    onPointerUp={() =>
                      item.liquidLayer && onUpdateLiquidLayer({ offsetY: item.liquidLayer.offsetY }, true)
                    }
                    className="w-full h-4 accent-violet-600 cursor-pointer"
                  />
                </div>
              </div>

              {/* Эффекты 3D-слоя */}
              <div className="pt-2.5 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                    Эффекты 3D-слоя
                  </span>
                  {hasCustomLiquidEffectsModified(liquidEffects) && (
                    <button
                      type="button"
                      onClick={() =>
                        updateLiquidEffects(
                          (cur) => ({
                            ...createDefaultLiquidLayerEffects(),
                            mode: cur.mode,
                            inherited: { ...cur.inherited },
                          }),
                          true
                        )
                      }
                      className="text-[10px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
                    >
                      Сбросить эффекты
                    </button>
                  )}
                </div>

                <div
                  role="radiogroup"
                  aria-label="Режим эффектов 3D-слоя"
                  className="grid grid-cols-3 p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 gap-0.5"
                >
                  {(
                    [
                      { id: 'inherit', label: 'Общие' },
                      { id: 'custom', label: 'Свои' },
                      { id: 'combined', label: 'Комбо' },
                    ] as { id: LiquidLayerEffectMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={liquidEffects.mode === opt.id}
                      data-testid={`l3d-mode-${opt.id}-${index}`}
                      onClick={() =>
                        updateLiquidEffects((cur) => ({ ...cur, mode: opt.id }), true)
                      }
                      className={`min-h-[30px] px-1.5 rounded-md text-[11px] font-medium transition-colors ${
                        liquidEffects.mode === opt.id
                          ? 'bg-white dark:bg-zinc-800 text-violet-700 dark:text-violet-300 shadow-xs'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
                  {liquidEffects.mode === 'inherit'
                    ? 'Фигура наследует выбранные общие эффекты обложки.'
                    : liquidEffects.mode === 'custom'
                      ? 'Только индивидуальные настройки 3D-слоя, без общих эффектов.'
                      : 'Общие эффекты обложки + индивидуальная доводка 3D-слоя.'}
                </p>

                {(liquidEffects.mode === 'inherit' || liquidEffects.mode === 'combined') && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                      Наследовать от обложки:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { key: 'colorMode', label: 'Цвет и тон' },
                          { key: 'texture', label: 'Текстура / плёнка' },
                          { key: 'grain', label: 'Зерно' },
                          { key: 'shade', label: 'Затемнение' },
                          { key: 'liquidGlass', label: 'Жидкое стекло' },
                        ] as { key: keyof LiquidLayerInheritedFlags; label: string }[]
                      ).map((flag) => {
                        const active = liquidEffects.inherited[flag.key];
                        return (
                          <button
                            key={flag.key}
                            type="button"
                            aria-pressed={active}
                            data-testid={`l3d-inh-${flag.key}-${index}`}
                            onClick={() =>
                              updateLiquidEffects(
                                (cur) => ({
                                  ...cur,
                                  inherited: {
                                    ...cur.inherited,
                                    [flag.key]: !cur.inherited[flag.key],
                                  },
                                }),
                                true
                              )
                            }
                            className={`px-2 py-1 rounded-md border text-[10px] font-medium transition-colors ${
                              active
                                ? 'border-violet-500/45 bg-violet-500/12 text-violet-700 dark:text-violet-300'
                                : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                            }`}
                          >
                            {flag.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(liquidEffects.mode === 'custom' || liquidEffects.mode === 'combined') && (
                  <div className="space-y-2 pt-1">
                    {(
                      [
                        { key: 'intensity', label: 'Интенсивность', min: 0, max: 100, unit: '%' },
                        { key: 'opacity', label: 'Прозрачность', min: 15, max: 100, unit: '%' },
                        { key: 'brightness', label: 'Яркость', min: 50, max: 160, unit: '%' },
                        { key: 'contrast', label: 'Контраст', min: 50, max: 160, unit: '%' },
                        { key: 'saturation', label: 'Насыщенность', min: 0, max: 200, unit: '%' },
                        { key: 'hue', label: 'Оттенок', min: -180, max: 180, unit: '°' },
                        { key: 'ambientMatch', label: 'Тон под фон', min: 0, max: 100, unit: '%' },
                        { key: 'glow', label: 'Свечение', min: 0, max: 100, unit: '%' },
                        { key: 'shadow', label: 'Тень', min: 0, max: 100, unit: '%' },
                        { key: 'blur', label: 'Размытие', min: 0, max: 16, unit: ' px' },
                      ] as const
                    ).map((s) => (
                      <div key={s.key} data-cs-slider-group className="space-y-0.5">
                        <div
                          data-cs-slider-header
                          className="flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums"
                        >
                          <label htmlFor={`l3d-${s.key}-${item.id}`}>{s.label}</label>
                          <span>
                            {liquidEffects[s.key]}
                            {s.unit}
                          </span>
                        </div>
                        <input
                          id={`l3d-${s.key}-${item.id}`}
                          type="range"
                          min={s.min}
                          max={s.max}
                          value={liquidEffects[s.key]}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            updateLiquidEffects((cur) => ({ ...cur, [s.key]: val }), false);
                          }}
                          onPointerUp={() =>
                            updateLiquidEffects((cur) => ({ ...cur }), true)
                          }
                          className="w-full h-4 accent-violet-600 cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={onOpenLiquid3D}
                  className="min-h-[34px] px-2 rounded-lg border border-violet-500/35 bg-violet-500/10 text-[11px] font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-500/20"
                >
                  Заменить
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLiquidLayer(
                      {
                        offsetX: 0,
                        offsetY: 0,
                        scale: 0.88,
                        rotation: 0,
                        effects: createDefaultLiquidLayerEffects(),
                      },
                      true
                    )
                  }
                  className="min-h-[34px] px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Сбросить
                </button>
                <button
                  type="button"
                  onClick={onRemoveLiquidLayer}
                  className="min-h-[34px] px-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
                >
                  Удалить
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5" data-testid={`bg-frame-panel-${index}`}>
              <div data-cs-slider-group className="space-y-1">
                <div data-cs-slider-header className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                  <label htmlFor={`zoom-${item.id}`}>Масштаб фона</label>
                  <span>{Math.round(item.zoom * 100)}%</span>
                </div>
                <input
                  id={`zoom-${item.id}`}
                  type="range"
                  min={100}
                  max={300}
                  value={Math.round(item.zoom * 100)}
                  onChange={(e) => onUpdateTransform({ zoom: Number(e.target.value) / 100 }, false)}
                  onPointerUp={() => onUpdateTransform({ zoom: item.zoom }, true)}
                  className="w-full h-5 accent-blue-600 cursor-pointer"
                />
              </div>
              <div data-cs-slider-group className="space-y-1">
                <div data-cs-slider-header className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                  <label htmlFor={`rot-${item.id}`}>Поворот фона</label>
                  <span>{item.rotation}°</span>
                </div>
                <input
                  id={`rot-${item.id}`}
                  type="range"
                  min={-180}
                  max={180}
                  value={item.rotation}
                  onChange={(e) => onUpdateTransform({ rotation: Number(e.target.value) }, false)}
                  onPointerUp={() => onUpdateTransform({ rotation: item.rotation }, true)}
                  className="w-full h-5 accent-blue-600 cursor-pointer"
                />
              </div>
              <button
                type="button"
                onClick={() => onUpdateTransform({ offsetX: 0, offsetY: 0, zoom: 1, rotation: 0 }, true)}
                className="w-full min-h-[36px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center justify-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Сбросить кадр</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Title & Subtitle inputs */}
      <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
        <textarea
          rows={2}
          value={item.title}
          onChange={(e) => onUpdateTitle(e.target.value)}
          onBlur={() => onCommitText?.()}
          placeholder="Название — Enter для переноса"
          aria-label={`Название обложки ${index + 1}`}
          className="w-full min-h-[46px] max-h-28 resize-none px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 text-sm font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 leading-snug"
        />
        <input
          type="text"
          value={item.subtitle}
          onChange={(e) => onUpdateSubtitle(e.target.value)}
          onBlur={() => onCommitText?.()}
          placeholder="Подзаголовок (жанр, год, автор)"
          aria-label={`Подзаголовок обложки ${index + 1}`}
          maxLength={120}
          className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 text-xs text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
        />
      </div>

      {/* Primary Download + Share */}
      <div className="grid grid-cols-[1fr_auto] gap-2" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onDownload}
          aria-label={`Скачать «${labelText}»`}
          className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Скачать</span>
        </button>
        <button
          type="button"
          onClick={onShare}
          aria-label={`Поделиться «${labelText}»`}
          title="Поделиться / Сохранить в Фото"
          className="min-h-[42px] min-w-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800/90 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 inline-flex items-center justify-center transition-colors"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Quick actions grid */}
      <div className="grid grid-cols-2 gap-1.5" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onCycleTextContrast}
          className="min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
        >
          <Type className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Текст: {contrastLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => setShowFrameControls((prev) => !prev)}
          aria-expanded={showFrameControls}
          className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            showFrameControls
              ? 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300'
              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Maximize2 className="w-3.5 h-3.5 shrink-0" />
          <span>Кадр / Зум</span>
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
        >
          <ImageIcon className="w-3.5 h-3.5 shrink-0" />
          <span>Фото</span>
        </button>
        <button
          type="button"
          onClick={onRandomGradient}
          className="min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
        >
          <Shuffle className="w-3.5 h-3.5 shrink-0" />
          <span>Градиент</span>
        </button>
      </div>

      {/* Card footer */}
      <div
        className="flex items-center justify-between gap-1 pt-2 border-t border-zinc-100 dark:border-zinc-800/80"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onExtractPalette}
          title="Взять 3 цвета из этой обложки для палитры"
          aria-label={`Извлечь палитру из «${labelText}»`}
          className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Palette className="w-3.5 h-3.5" />
          <span>Палитра</span>
        </button>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={`Переместить «${labelText}» назад`}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-30"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            aria-label={`Переместить «${labelText}» вперёд`}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-30"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={total >= 9}
            onClick={onDuplicate}
            aria-label={`Дублировать «${labelText}»`}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-30"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Удалить «${labelText}»`}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onReplacePhoto(f);
          e.target.value = '';
        }}
      />
    </article>
  );
}

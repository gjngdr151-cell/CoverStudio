import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  Image as ImageIcon,
  Maximize2,
  Move,
  Palette,
  RotateCcw,
  Shuffle,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  CoverItem,
  CoverSettings,
} from '../types/studio';
import { clamp } from '../utils/color';
import { renderCoverCanvas } from '../utils/coverRenderer';
import {
  type CanvasGestureSnapshot,
  type ScrollOffsetSnapshot,
  TOUCH_TAP_MAX_DIST_PX,
  captureElementScrollOffsets,
  exceedsDragDeadzone,
  exceedsPinchDeadzone,
  hasCanvasGestureChanged,
  hasScrollOffsetsMoved,
  isDeliberateTouchTap,
  isTouchOrPenPointerType,
  shouldSuppressCardClickAfterScroll,
  shouldTreatCanvasTouchAsScrollBrowse,
} from '../utils/coverHistoryHelpers';
import { BTN_SECONDARY, CARD_SURFACE } from '../utils/uiConstants';
import { RangeSlider } from './RangeSlider';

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
  onCycleTextContrast,
  onReplacePhoto,
  onRandomGradient,
  onExtractPalette,
  onDownload,
  onMove,
  onDuplicate,
  onDelete,
}: CoverCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dragTarget, setDragTarget] = useState<'bg' | 'text'>('bg');
  const [showFrameControls, setShowFrameControls] = useState(false);
  const [touchDragArmed, setTouchDragArmed] = useState(false);
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const touchCanvasEdit = showFrameControls || (isSelected && touchDragArmed);
  const pointersRef = useRef<Map<number, PointerPos>>(new Map());
  const pendingTouchTapRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    scrollSnapshots: ScrollOffsetSnapshot[];
  } | null>(null);
  const lastCanvasTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const cardGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrolledOrDragged: boolean;
    scrollSnapshots: ScrollOffsetSnapshot[];
  } | null>(null);
  const suppressCardClickUntilRef = useRef(0);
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
    pinchDist: 0,
    pinchZoom: 1,
  });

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
        showSnapGuides: dragTarget === 'text' ? snapGuide : undefined,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [item, index, effectiveSettings, customLogoImg, customFontFamily, dragTarget, snapGuide]);

  const toCanvasScale = (canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    return 1000 / Math.max(200, rect.width);
  };

  const handleCardPointerDownCapture = (e: React.PointerEvent<HTMLElement>) => {
    if (!isTouchOrPenPointerType(e.pointerType)) {
      cardGestureRef.current = null;
      return;
    }
    cardGestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrolledOrDragged: false,
      scrollSnapshots: captureElementScrollOffsets(e.currentTarget),
    };
  };

  const handleCardPointerMoveCapture = (e: React.PointerEvent<HTMLElement>) => {
    const g = cardGestureRef.current;
    if (!g || g.pointerId !== e.pointerId || g.scrolledOrDragged) return;
    if (
      shouldSuppressCardClickAfterScroll(
        e.clientX - g.startX,
        e.clientY - g.startY,
        hasScrollOffsetsMoved(g.scrollSnapshots)
      )
    ) {
      g.scrolledOrDragged = true;
    }
  };

  const handleCardPointerEndCapture = (e: React.PointerEvent<HTMLElement>) => {
    const g = cardGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const scrolledOrDragged =
      g.scrolledOrDragged ||
      shouldSuppressCardClickAfterScroll(
        e.clientX - g.startX,
        e.clientY - g.startY,
        hasScrollOffsetsMoved(g.scrollSnapshots)
      );
    if (scrolledOrDragged) {
      suppressCardClickUntilRef.current = performance.now() + 450;
    }
    cardGestureRef.current = null;
  };

  const handleCardClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (performance.now() < suppressCardClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressCardClickUntilRef.current = 0;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (shouldTreatCanvasTouchAsScrollBrowse(e.pointerType, touchCanvasEdit)) {
      pendingTouchTapRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: e.timeStamp || performance.now(),
        scrollSnapshots: captureElementScrollOffsets(e.currentTarget),
      };
      return;
    }

    pendingTouchTapRef.current = null;
    onSelect();
    const canvas = e.currentTarget;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers or detached elements may reject capture
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const prev = gestureRef.current;
      gestureRef.current = {
        ...prev,
        mode: 'pinch',
        pinchMoved: false,
        pinchDist: Math.max(1, dist),
        pinchZoom: prev.mode === 'none' ? item.zoom : prev.lastZoom,
      };
      return;
    }

    const activeMode = dragTarget === 'text' ? 'text' : 'pan';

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
      pinchDist: 0,
      pinchZoom: item.zoom,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pendingTap = pendingTouchTapRef.current;
    if (pendingTap && pendingTap.pointerId === e.pointerId) {
      if (
        Math.hypot(e.clientX - pendingTap.startX, e.clientY - pendingTap.startY) >
          TOUCH_TAP_MAX_DIST_PX ||
        hasScrollOffsetsMoved(pendingTap.scrollSnapshots)
      ) {
        pendingTouchTapRef.current = null;
      }
      return;
    }

    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const g = gestureRef.current;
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
    const pendingTap = pendingTouchTapRef.current;
    if (pendingTap && pendingTap.pointerId === e.pointerId) {
      pendingTouchTapRef.current = null;
      if (e.type === 'pointerup') {
        const now = e.timeStamp || performance.now();
        const deliberateTap = isDeliberateTouchTap(
          e.clientX - pendingTap.startX,
          e.clientY - pendingTap.startY,
          now - pendingTap.startTime,
          hasScrollOffsetsMoved(pendingTap.scrollSnapshots)
        );
        if (deliberateTap) {
          onSelect();
          const prevTap = lastCanvasTapRef.current;
          if (
            prevTap &&
            now - prevTap.time <= 320 &&
            Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <= 24
          ) {
            setTouchDragArmed(true);
            lastCanvasTapRef.current = null;
          } else {
            lastCanvasTapRef.current = { time: now, x: e.clientX, y: e.clientY };
          }
        }
      }
      return;
    }

    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.delete(e.pointerId);
    const g = gestureRef.current;
    setSnapGuide({ x: false, y: false });
    if (pointersRef.current.size === 0 && g.mode !== 'none') {
      if (hasCanvasGestureChanged(g)) {
        if (g.mode === 'text') {
          onUpdateTextOffset(g.lastTextX, g.lastTextY, true);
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
    const nextZoom = clamp(Number((item.zoom + delta).toFixed(2)), 1, 3);
    onUpdateTransform({ zoom: nextZoom }, true);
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
      data-testid={`cover-card-${index}`}
      onPointerDownCapture={handleCardPointerDownCapture}
      onPointerMoveCapture={handleCardPointerMoveCapture}
      onPointerUpCapture={handleCardPointerEndCapture}
      onPointerCancelCapture={handleCardPointerEndCapture}
      onClickCapture={handleCardClickCapture}
      onClick={onSelect}
      className={`${CARD_SURFACE} p-3.5 transition-all flex flex-col gap-3 ${
        isSelected
          ? '!border-[var(--cs-accent)] ring-2 ring-[var(--cs-accent-ring)] shadow-md'
          : 'hover:border-[var(--cs-border-strong)]'
      }`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-bold tabular-nums text-[var(--cs-text)]">
            {String(index + 1).padStart(2, '0')}
          </span>
          {item.zoom > 1.01 && (
            <span className="px-1.5 py-0.5 rounded-md bg-[var(--cs-surface-elevated)] border border-[var(--cs-border-subtle)] text-[10px] font-medium tabular-nums text-[var(--cs-text-muted)]">
              {item.zoom.toFixed(1)}×
            </span>
          )}
          {hasOverrides && (
            <span className="px-1.5 py-0.5 rounded-md bg-[var(--cs-accent-soft)] text-[10px] font-medium text-[var(--cs-accent-text)] truncate">
              Свой стиль
            </span>
          )}
        </div>

        <div
          role="group"
          aria-label="Режим перетаскивания"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center p-0.5 rounded-lg bg-[var(--cs-surface-elevated)] border border-[var(--cs-border)] shrink-0"
        >
          <button
            type="button"
            onClick={() => setDragTarget('bg')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
              dragTarget === 'bg'
                ? 'bg-[var(--cs-surface)] text-[var(--cs-text)] shadow-xs'
                : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
            }`}
          >
            Фон
          </button>
          <button
            type="button"
            onClick={() => setDragTarget('text')}
            className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
              dragTarget === 'text'
                ? 'bg-[var(--cs-surface)] text-[var(--cs-accent-text)] shadow-xs'
                : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
            }`}
          >
            Текст
          </button>
        </div>
      </div>

      {/* Preview Canvas (sticky below mobile header while the Frame drawer is open) */}
      <div
        data-cs-slider-preserve={isSelected && !hideSliderPreserve ? '' : undefined}
        data-testid={`cover-preview-wrap-${index}`}
        className={`relative ${
          showFrameControls
            ? 'max-lg:sticky max-lg:top-[var(--cs-header-h,124px)] max-lg:z-20 max-lg:-mx-2 max-lg:-mt-px max-lg:px-2 max-lg:pt-2 max-lg:pb-2 max-lg:rounded-b-xl max-lg:bg-[var(--cs-surface)] max-lg:border-b max-lg:border-[var(--cs-border)] max-lg:shadow-sm max-lg:shadow-black/10'
            : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          data-testid={`cover-canvas-${index}`}
          data-touch-edit={touchCanvasEdit ? 'active' : 'scroll-safe'}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          className={`block ${touchCanvasEdit ? 'touch-none ring-2 ring-[var(--cs-accent-ring)]' : 'touch-pan-y'} select-none cursor-grab active:cursor-grabbing transition-shadow ${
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
      <div
        className="-mt-1 flex items-center justify-between gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-[10px] leading-relaxed text-[var(--cs-text-muted)] min-w-0">
          <span className="hidden lg:inline">
            {dragTarget === 'text'
              ? 'Перетаскивайте текст по обложке · внизу «Кадр / Зум» для точной настройки'
              : 'Перетаскивайте фон по обложке · для масштаба нажмите «Кадр / Зум»'}
          </span>
          <span className="lg:hidden">
            {dragTarget === 'text'
              ? touchCanvasEdit
                ? 'Перетаскивайте текст пальцем · двумя пальцами изменяйте масштаб фона'
                : 'Нажмите «Двигать» или дважды по обложке, чтобы сдвинуть текст'
              : touchCanvasEdit
                ? 'Перетаскивайте фон пальцем · двумя пальцами изменяйте масштаб'
                : 'Прокрутка безопасна · нажмите «Двигать» для настройки кадра'}
          </span>
        </p>
        {!showFrameControls && (
          <button
            type="button"
            data-testid={`cover-touch-edit-btn-${index}`}
            aria-pressed={touchCanvasEdit}
            onClick={() => {
              onSelect();
              setTouchDragArmed((prev) => !(isSelected && prev));
            }}
            className={`lg:hidden shrink-0 min-h-[28px] px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              touchCanvasEdit
                ? 'border-[var(--cs-accent)] bg-[var(--cs-accent-soft)] text-[var(--cs-accent-text)]'
                : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
            }`}
          >
            <Move className="w-3 h-3 shrink-0" />
            <span>{touchCanvasEdit ? 'Готово' : 'Двигать'}</span>
          </button>
        )}
      </div>

      {/* Context-aware Frame drawer */}
      {showFrameControls && (
        <div
          className="pt-2.5 pb-1.5 border-t border-b border-[var(--cs-border)] space-y-2.5"
          onClick={(e) => e.stopPropagation()}
        >
            <div className="space-y-2.5" data-testid={`bg-frame-panel-${index}`}>
              <RangeSlider
                id={`zoom-${item.id}`}
                label="Масштаб фона"
                value={Math.round(item.zoom * 100)}
                min={100}
                max={300}
                unit="%"
                onChange={(v) => onUpdateTransform({ zoom: v / 100 }, false)}
                onCommit={(v) => onUpdateTransform({ zoom: v / 100 }, true)}
              />
              <RangeSlider
                id={`rot-${item.id}`}
                label="Поворот фона"
                value={item.rotation}
                min={-180}
                max={180}
                unit="°"
                onChange={(v) => onUpdateTransform({ rotation: v }, false)}
                onCommit={(v) => onUpdateTransform({ rotation: v }, true)}
              />
              <button
                type="button"
                onClick={() => onUpdateTransform({ offsetX: 0, offsetY: 0, zoom: 1, rotation: 0 }, true)}
                className={`w-full !min-h-[36px] !rounded-lg ${BTN_SECONDARY}`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Сбросить кадр</span>
              </button>
            </div>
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
          className="w-full min-h-[46px] max-h-28 resize-none px-3 py-2.5 rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-sm font-medium text-[var(--cs-text)] placeholder:text-[var(--cs-text-muted)]/60 focus:outline-none focus:border-[var(--cs-accent)] focus:ring-2 focus:ring-[var(--cs-accent-ring)] leading-snug"
        />
        {effectiveSettings.showSubtitle && <input
          type="text"
          value={item.subtitle}
          onChange={(e) => onUpdateSubtitle(e.target.value)}
          onBlur={() => onCommitText?.()}
          placeholder="Подзаголовок (жанр, год, автор)"
          aria-label={`Подзаголовок обложки ${index + 1}`}
          maxLength={120}
          className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-xs text-[var(--cs-text)] placeholder:text-[var(--cs-text-muted)]/60 focus:outline-none focus:border-[var(--cs-accent)] focus:ring-2 focus:ring-[var(--cs-accent-ring)]"
        />}
      </div>

      {/* Quick actions grid */}
      <div className="grid grid-cols-2 gap-1.5" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onCycleTextContrast}
          className={`!min-h-[38px] !px-2.5 ${BTN_SECONDARY}`}
        >
          <Type className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Текст: {contrastLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setShowFrameControls((prev) => {
              if (prev) setTouchDragArmed(false);
              return !prev;
            });
          }}
          aria-expanded={showFrameControls}
          className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            showFrameControls
              ? 'border-[var(--cs-accent)] bg-[var(--cs-accent-soft)] text-[var(--cs-accent-text)]'
              : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
          }`}
        >
          <Maximize2 className="w-3.5 h-3.5 shrink-0" />
          <span>Кадр / Зум</span>
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className={`!min-h-[38px] !px-2.5 ${BTN_SECONDARY}`}
        >
          <ImageIcon className="w-3.5 h-3.5 shrink-0" />
          <span>Фото</span>
        </button>
        <button
          type="button"
          onClick={onRandomGradient}
          className={`!min-h-[38px] !px-2.5 ${BTN_SECONDARY}`}
        >
          <Shuffle className="w-3.5 h-3.5 shrink-0" />
          <span>Градиент</span>
        </button>
      </div>

      {/* Card footer: all card actions share one compact bottom row. */}
      <div
        className="flex w-full min-w-0 items-center gap-0.5 pt-2 border-t border-[var(--cs-border-subtle)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onExtractPalette}
          title="Взять 3 цвета из этой обложки для палитры"
          aria-label={`Извлечь палитру из «${labelText}»`}
          className="min-h-[36px] min-w-0 shrink rounded-lg px-2 text-xs font-medium text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
        >
          <Palette className="w-3.5 h-3.5 shrink-0" />
          <span>Палитра</span>
        </button>
        <button
          type="button"
          onClick={onDownload}
          title={`Скачать «${labelText}»`}
          aria-label={`Скачать «${labelText}»`}
          className="min-h-[36px] min-w-[36px] shrink-0 px-2 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[var(--cs-surface-hover)] transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden min-[390px]:inline">Скачать</span>
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={`Переместить «${labelText}» назад`}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] disabled:opacity-30"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            aria-label={`Переместить «${labelText}» вперёд`}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] disabled:opacity-30"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={total >= 9}
            onClick={onDuplicate}
            aria-label={`Дублировать «${labelText}»`}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] disabled:opacity-30"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Удалить «${labelText}»`}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--cs-text-muted)] hover:bg-[var(--cs-danger-soft)] hover:text-[var(--cs-danger)]"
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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { StageBackdrop } from '../types/studio';
import {
  type CutoutContourExtractionResult,
  extractContoursFromImageElement,
} from '../utils/cutoutContour';
import { Cutout3DEngine } from '../utils/cutout3dEngine';
import {
  CUTOUT3D_MATERIAL_OPTIONS,
  type Cutout3DMaterialId,
  type Cutout3DParams,
  type Cutout3DQualityId,
  DEFAULT_CUTOUT3D_PARAMS,
  sanitizeCutout3DParams,
} from '../utils/cutout3dGeometry';
import { CHECKERBOARD_STYLE, useEscapeKey } from '../utils/uiConstants';
import { RangeSlider } from './RangeSlider';

export interface Cutout3DApplyResult {
  dataUrl: string;
  params: Cutout3DParams;
  layerName: string;
}

interface Cutout3DModalProps {
  open: boolean;
  sourceImg: HTMLImageElement | null;
  sourceName: string;
  initialParams?: Partial<Cutout3DParams> | Record<string, unknown> | null;
  isEditing?: boolean;
  onClose: () => void;
  onApply: (result: Cutout3DApplyResult) => void | Promise<void>;
}

const MATERIAL_COLOR_SWATCHES: Record<Cutout3DMaterialId, { hex: string; label: string }[]> = {
  liquidGlass: [
    { hex: '#dceeff', label: 'Лёд' },
    { hex: '#ffffff', label: 'Кристалл' },
    { hex: '#a5f3fc', label: 'Аква' },
    { hex: '#ddd6fe', label: 'Сирень' },
    { hex: '#bbf7d0', label: 'Мята' },
    { hex: '#fde68a', label: 'Янтарь' },
  ],
  chrome: [
    { hex: '#eef3fa', label: 'Серебро' },
    { hex: '#ffffff', label: 'Зеркало' },
    { hex: '#cbd5e1', label: 'Титан' },
    { hex: '#f5d08a', label: 'Шампань' },
    { hex: '#e9c4ff', label: 'Лиловый' },
  ],
  metal: [
    { hex: '#d0d7e2', label: 'Сталь' },
    { hex: '#f5c451', label: 'Золото' },
    { hex: '#d97757', label: 'Медь' },
    { hex: '#64748b', label: 'Графит' },
    { hex: '#38bdf8', label: 'Анодированный' },
  ],
  plastic: [
    { hex: '#3b82f6', label: 'Синий' },
    { hex: '#ec4899', label: 'Коралл' },
    { hex: '#10b981', label: 'Изумруд' },
    { hex: '#f59e0b', label: 'Оранжевый' },
    { hex: '#f4f4f5', label: 'Керамика' },
    { hex: '#18181b', label: 'Оникс' },
  ],
};

const QUALITY_OPTIONS: { id: Cutout3DQualityId; label: string }[] = [
  { id: 'fast', label: 'Быстро' },
  { id: 'balanced', label: 'Баланс' },
  { id: 'high', label: 'Детально' },
];

export function Cutout3DModal({
  open,
  sourceImg,
  sourceName,
  initialParams,
  isEditing = false,
  onClose,
  onApply,
}: Cutout3DModalProps) {
  const [params, setParams] = useState<Cutout3DParams>(() => sanitizeCutout3DParams(initialParams));
  const [backdrop, setBackdrop] = useState<StageBackdrop>('checker');
  const [contourError, setContourError] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Cutout3DEngine | null>(null);
  const contourRef = useRef<CutoutContourExtractionResult | null>(null);
  const lastGeoKeyRef = useRef<string>('');
  const paramsRef = useRef<Cutout3DParams>(params);
  paramsRef.current = params;

  const baseTitle = useMemo(() => {
    const clean = (sourceName || 'Объект').replace(/\.[^.]+$/, '').trim();
    return clean ? `${clean} 3D` : '3D-объект';
  }, [sourceName]);

  useEscapeKey(open, () => {
    if (!isApplying) onClose();
  });

  // Extract 2D contours & SDF whenever modal opens with sourceImg
  useEffect(() => {
    if (!open || !sourceImg) {
      contourRef.current = null;
      return;
    }

    const initialClean = sanitizeCutout3DParams(initialParams);
    setParams(initialClean);
    paramsRef.current = initialClean;
    lastGeoKeyRef.current = '';
    setWebglError(null);

    const extracted = extractContoursFromImageElement(sourceImg, {
      maxDim: 192,
      alphaThreshold: 120,
      smoothPasses: 1,
    });
    contourRef.current = extracted;
    if (extracted.error || extracted.parts.length === 0) {
      setContourError(
        extracted.error ||
          'Не удалось распознать замкнутый контур изображения. Попробуйте объект с чётким прозрачным фоном.',
      );
    } else {
      setContourError(null);
    }
  }, [open, sourceImg, initialParams]);

  // Mount single Three.js WebGL context cleanly on open, dispose on close
  useEffect(() => {
    if (!open || !sourceImg) return;
    const host = stageHostRef.current;
    if (!host) return;

    let engine: Cutout3DEngine | null = null;
    try {
      engine = new Cutout3DEngine(host, paramsRef.current, {
        onViewChanged: (rotX, rotY, zoom) => {
          setParams((prev) =>
            prev.rotX === rotX && prev.rotY === rotY && prev.zoom === zoom
              ? prev
              : { ...prev, rotX, rotY, zoom },
          );
        },
        onContextLost: () => {
          setWebglError('Графический контекст WebGL был прерван. Откройте окно 3D-преобразования заново.');
        },
      });
      engineRef.current = engine;
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'На устройстве не удалось запустить 3D-ускорение WebGL.',
      );
      return;
    }

    if (contourRef.current && !contourRef.current.error && contourRef.current.parts.length > 0) {
      const p = paramsRef.current;
      lastGeoKeyRef.current = `${p.depth}|${p.bevelRadius}|${p.bevelStrength}|${p.reliefHeight}|${p.quality}`;
      const res = engine.setMeshAndParams(contourRef.current, p, {
        rebuildGeometry: true,
        syncView: true,
      });
      if (!res.ok && res.error) {
        setContourError(res.error);
      }
    }

    return () => {
      engineRef.current = null;
      lastGeoKeyRef.current = '';
      engine?.dispose();
    };
  }, [open, sourceImg]);

  // Sync material or geometry updates into live WebGL engine
  useEffect(() => {
    const engine = engineRef.current;
    const contour = contourRef.current;
    if (!open || !engine || !contour || contour.error || contour.parts.length === 0) return;

    const geoKey = `${params.depth}|${params.bevelRadius}|${params.bevelStrength}|${params.reliefHeight}|${params.quality}`;
    const rebuildGeometry = geoKey !== lastGeoKeyRef.current;
    lastGeoKeyRef.current = geoKey;

    const res = engine.setMeshAndParams(contour, params, {
      rebuildGeometry,
      syncView: false,
    });
    if (!res.ok && res.error) {
      setContourError(res.error);
    } else if (res.ok) {
      setContourError(null);
    }
  }, [open, params]);

  const handleMaterialChange = useCallback((materialId: Cutout3DMaterialId) => {
    const meta = CUTOUT3D_MATERIAL_OPTIONS.find((m) => m.id === materialId);
    setParams((prev) => ({
      ...prev,
      material: materialId,
      color: meta?.defaultColor ?? prev.color,
      roughness: meta?.defaultRoughness ?? prev.roughness,
      envIntensity: meta?.defaultEnvIntensity ?? prev.envIntensity,
    }));
  }, []);

  const handleResetView = useCallback(() => {
    const next: Cutout3DParams = {
      ...paramsRef.current,
      rotX: DEFAULT_CUTOUT3D_PARAMS.rotX,
      rotY: DEFAULT_CUTOUT3D_PARAMS.rotY,
      rotZ: DEFAULT_CUTOUT3D_PARAMS.rotZ,
      zoom: DEFAULT_CUTOUT3D_PARAMS.zoom,
    };
    setParams(next);
    engineRef.current?.applyCameraAndRoll(next);
  }, []);

  const handleResetAll = useCallback(() => {
    const fresh = { ...DEFAULT_CUTOUT3D_PARAMS };
    setParams(fresh);
    engineRef.current?.applyCameraAndRoll(fresh);
  }, []);

  const handleApplyClick = async () => {
    const engine = engineRef.current;
    if (!engine || contourError || webglError) return;
    setIsApplying(true);
    try {
      const exported = engine.exportTransparentPng(512);
      await onApply({
        dataUrl: exported.dataUrl,
        params: sanitizeCutout3DParams(paramsRef.current),
        layerName: baseTitle,
      });
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'Не удалось сформировать прозрачный PNG для 3D-слоя.',
      );
    } finally {
      setIsApplying(false);
    }
  };

  if (!open || !sourceImg) return null;

  const stageBgClass =
    backdrop === 'dark'
      ? 'bg-[#0b0d13]'
      : backdrop === 'light'
        ? 'bg-[#f1f4f9]'
        : 'bg-[#e5e7eb] dark:bg-[#111319]';

  const canApply = !contourError && !webglError && !isApplying;
  const swatches = MATERIAL_COLOR_SWATCHES[params.material] ?? MATERIAL_COLOR_SWATCHES.liquidGlass;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-2.5 sm:p-5 bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cutout3d-modal-title"
      data-testid="cutout3d-modal"
    >
      <div className="w-full max-w-4xl max-h-[94dvh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Box className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="cutout3d-modal-title"
                className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate"
              >
                3D-преобразование объекта
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {sourceName || 'Вырезанный слой'} · Потяните модель мышью или пальцем для обзора
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isApplying}
            onClick={onClose}
            aria-label="Закрыть 3D-студию"
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body: Pinned Stage + Independently Scrollable Settings Panel */}
        <div className="flex-1 min-h-0 p-3 sm:p-4 flex flex-col md:grid md:grid-cols-[1.1fr_320px] lg:grid-cols-[1.15fr_340px] gap-3 sm:gap-4 overflow-hidden">
          {/* Left / Pinned Top: 3D Stage & View Controls */}
          <div
            data-cs-slider-preserve-container
            className="shrink-0 flex flex-col gap-2 sm:gap-2.5 min-w-0 md:min-h-0 md:flex-1 md:justify-between"
          >
            <div
              data-cs-slider-preserve
              className={`relative rounded-xl border border-zinc-200 dark:border-zinc-800 h-[clamp(170px,26dvh,230px)] md:h-[380px] lg:h-[420px] overflow-hidden ${stageBgClass}`}
              style={backdrop === 'checker' ? CHECKERBOARD_STYLE : undefined}
            >
              <div
                ref={stageHostRef}
                data-testid="cutout3d-stage"
                className="w-full h-full cursor-grab active:cursor-grabbing"
              />

              {/* Solid RGBA hint pill-free chip (no backdrop-blur over WebGL) */}
              {!contourError && !webglError && (
                <button
                  type="button"
                  onClick={handleResetView}
                  data-testid="cutout3d-reset-view-btn"
                  className="absolute bottom-2.5 right-2.5 min-h-[30px] px-2.5 rounded-lg border border-zinc-200/90 dark:border-zinc-700/90 bg-white/92 dark:bg-zinc-900/92 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 shadow-xs hover:bg-white dark:hover:bg-zinc-800"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Сброс ракурса</span>
                </button>
              )}

              {(contourError || webglError) && (
                <div
                  role="alert"
                  data-testid="cutout3d-error-banner"
                  className="absolute inset-0 p-5 flex flex-col items-center justify-center text-center bg-white/94 dark:bg-[#14161c]/95 gap-2.5"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 max-w-xs">
                    Не удалось построить 3D-объект
                  </p>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-300 max-w-sm leading-relaxed">
                    {webglError || contourError}
                  </p>
                </div>
              )}
            </div>

            {/* Stage Backdrop Switcher & Roll */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
              <div
                className="inline-flex items-center gap-1 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                role="group"
                aria-label="Фон 3D-сцены"
              >
                {[
                  { id: 'checker', label: 'Сетка' },
                  { id: 'dark', label: 'Тёмный' },
                  { id: 'light', label: 'Светлый' },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    data-testid={`cutout3d-backdrop-${b.id}`}
                    onClick={() => setBackdrop(b.id as StageBackdrop)}
                    className={`min-h-[28px] sm:min-h-[30px] px-2 sm:px-2.5 rounded-lg text-[10.5px] sm:text-[11px] font-medium transition-colors ${
                      backdrop === b.id
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                <span>Угол: {params.rotX}° / {params.rotY}°</span>
                <span>·</span>
                <span>{Math.round(params.zoom * 100)}%</span>
              </div>
            </div>

            <div className="shrink-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/40 p-2.5 sm:p-3 grid grid-cols-2 gap-2.5 sm:gap-3">
              <RangeSlider
                id="c3d-zoom"
                label="Приближение"
                value={Math.round(params.zoom * 100)}
                min={55}
                max={190}
                unit="%"
                onChange={(v) => {
                  const next = { ...paramsRef.current, zoom: v / 100 };
                  setParams(next);
                  engineRef.current?.applyCameraAndRoll(next);
                }}
              />
              <RangeSlider
                id="c3d-rotz"
                label="Поворот Z"
                value={params.rotZ}
                min={-180}
                max={180}
                unit="°"
                onChange={(v) => setParams((prev) => ({ ...prev, rotZ: v }))}
              />
            </div>
          </div>

          {/* Right / Independently Scrollable Settings Panel */}
          <div
            data-testid="cutout3d-settings-panel"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 sm:pr-1.5 space-y-3.5 sm:space-y-4 min-w-0"
          >
            {/* Material Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">Материал</span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {CUTOUT3D_MATERIAL_OPTIONS.find((m) => m.id === params.material)?.label}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {CUTOUT3D_MATERIAL_OPTIONS.map((mat) => {
                  const active = params.material === mat.id;
                  return (
                    <button
                      key={mat.id}
                      type="button"
                      data-testid={`cutout3d-mat-${mat.id}`}
                      aria-pressed={active}
                      onClick={() => handleMaterialChange(mat.id)}
                      className={`min-h-[50px] px-2.5 py-2 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        {mat.id === 'liquidGlass' && (
                          <Sparkles className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        )}
                        <span className="text-xs font-semibold truncate">{mat.label}</span>
                      </div>
                      <div className="text-[10px] opacity-75 truncate mt-0.5">{mat.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Color Swatches + Custom Color */}
            <div className="space-y-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Цвет материала
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Цвет 3D-материала"
                    value={params.color}
                    onChange={(e) => setParams((prev) => ({ ...prev, color: e.target.value }))}
                    className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                  />
                  <span className="text-[11px] font-mono uppercase text-zinc-500 dark:text-zinc-400">
                    {params.color}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {swatches.map((s) => {
                  const selected = params.color.toLowerCase() === s.hex.toLowerCase();
                  return (
                    <button
                      key={s.hex}
                      type="button"
                      onClick={() => setParams((prev) => ({ ...prev, color: s.hex }))}
                      className={`px-2 py-1 rounded-lg border text-[10.5px] font-medium inline-flex items-center gap-1 ${
                        selected
                          ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                          : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: s.hex }}
                      />
                      <span>{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Geometry Controls */}
            <div className="space-y-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3">
              <RangeSlider
                id="c3d-depth"
                label="Толщина / глубина"
                value={Math.round(params.depth * 100)}
                min={8}
                max={72}
                unit="%"
                onChange={(v) => setParams((prev) => ({ ...prev, depth: v / 100 }))}
              />
              <RangeSlider
                id="c3d-bevel-radius"
                label="Ширина фаски"
                value={Math.round(params.bevelRadius * 100)}
                min={1}
                max={28}
                unit="%"
                onChange={(v) => setParams((prev) => ({ ...prev, bevelRadius: v / 100 }))}
              />
              <RangeSlider
                id="c3d-bevel-strength"
                label="Выраженность фаски"
                value={Math.round(params.bevelStrength * 100)}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => setParams((prev) => ({ ...prev, bevelStrength: v / 100 }))}
              />
              <RangeSlider
                id="c3d-relief"
                label="Купольный рельеф"
                value={Math.round(params.reliefHeight * 100)}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => setParams((prev) => ({ ...prev, reliefHeight: v / 100 }))}
              />
            </div>

            {/* Surface & Lighting Controls */}
            <div className="space-y-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3">
              <RangeSlider
                id="c3d-roughness"
                label="Шероховатость"
                value={Math.round(params.roughness * 100)}
                min={2}
                max={92}
                unit="%"
                onChange={(v) => setParams((prev) => ({ ...prev, roughness: v / 100 }))}
              />
              <RangeSlider
                id="c3d-env"
                label="Сила отражений"
                value={Math.round(params.envIntensity * 100)}
                min={40}
                max={300}
                unit="%"
                onChange={(v) => setParams((prev) => ({ ...prev, envIntensity: v / 100 }))}
              />
              {params.material === 'liquidGlass' && (
                <RangeSlider
                  id="c3d-glass-opacity"
                  label="Плотность стекла"
                  value={Math.round(params.glassOpacity * 100)}
                  min={12}
                  max={92}
                  unit="%"
                  onChange={(v) => setParams((prev) => ({ ...prev, glassOpacity: v / 100 }))}
                />
              )}

              <div className="space-y-1 pt-0.5">
                <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Плотность 3D-сетки
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {QUALITY_OPTIONS.map((q) => {
                    const active = params.quality === q.id;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setParams((prev) => ({ ...prev, quality: q.id }))}
                        className={`min-h-[32px] px-2 rounded-lg border text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                            : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {q.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-zinc-50/75 dark:bg-zinc-900/55">
          <button
            type="button"
            disabled={isApplying}
            onClick={handleResetAll}
            data-testid="cutout3d-reset-all-btn"
            className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isApplying}
              onClick={onClose}
              className="min-h-[40px] px-3.5 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 disabled:opacity-40"
            >
              Отмена
            </button>
            <button
              type="button"
              disabled={!canApply}
              onClick={handleApplyClick}
              data-testid="cutout3d-apply-btn"
              className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>
                {isApplying
                  ? 'Рендер 3D…'
                  : isEditing
                    ? 'Обновить 3D-слой'
                    : 'Применить в слой'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

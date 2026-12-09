import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  Gauge,
  ImagePlus,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  DEFAULT_LIQUID_ART_STATE,
  LIGHT_PRESETS,
  MATERIAL_PRESETS,
  MATERIAL_QUICK_SWATCHES,
  NEW_SHAPES_COUNT,
  OBJECT_LIMITS_BY_QUALITY,
  QUALITY_CONFIGS,
  SHAPE_CATEGORIES,
  SHAPE_OPTIONS,
  cloneSceneObjects,
  createInitialSceneObjects,
  createSceneObject,
  duplicateSceneObject,
  getShapeOption,
  isOrganicWarpShape,
  reorderSceneObjects,
  sanitizeLiquidArtState,
  sanitizeSceneObject,
  type DetailTier,
  type LiquidArtSceneState,
  type LiquidLightPresetId,
  type LiquidMaterialId,
  type LiquidSceneObject,
  type LiquidShapeCategoryId,
  type LiquidShapeId,
  type PerfSummary,
  type QualityTier,
} from '../utils/liquidArt3d';
import {
  createLiquid3DPreset,
  deleteLiquid3DPreset,
  duplicateLiquid3DPreset,
  loadLiquid3DPresets,
  persistLiquid3DPresets,
  renameLiquid3DPreset,
  type Liquid3DUserPreset,
} from '../utils/liquidArt3dPresets';
import {
  LiquidArt3DEngine,
  detectWebGLSupport,
  type LiquidArtEngineStats,
  type WebGLCapabilitiesReport,
} from '../utils/liquidArt3dEngine';

type ControlTab =
  | 'shapes'
  | 'layers'
  | 'material'
  | 'transform'
  | 'light'
  | 'presets'
  | 'perf'
  | 'export';

type ShapeActionMode = 'replace' | 'add';

interface HistorySnapshot {
  sceneState: LiquidArtSceneState;
  objects: LiquidSceneObject[];
  selectedId: string | null;
}

const MAX_HISTORY_STEPS = 30;

interface LiquidArt3DPrototypeProps {
  onExit: () => void;
  onApplyToCover?: (dataUrl: string, size: number) => Promise<void> | void;
  targetCoverLabel?: string | null;
  isStandaloneLab?: boolean;
}

function triggerIsolatedPngDownload(dataUrl: string, fileName: string): void {
  const androidBridge = (
    window as unknown as {
      AndroidDownload?: { saveDataUrl?: (name: string, url: string) => void };
    }
  ).AndroidDownload;
  if (androidBridge && typeof androidBridge.saveDataUrl === 'function') {
    androidBridge.saveDataUrl(fileName, dataUrl);
    return;
  }
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

interface CompactSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
  onDragStart?: () => void;
}

const CompactSlider: React.FC<CompactSliderProps> = ({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  onDragStart,
}) => {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const startedRef = React.useRef(false);
  const onDragStartRef = React.useRef(onDragStart);
  onDragStartRef.current = onDragStart;

  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const handleFocusStart = (ev: Event) => {
      const detail = (ev as CustomEvent<{ target?: HTMLElement }>).detail;
      if (detail?.target === el && !startedRef.current) {
        startedRef.current = true;
        onDragStartRef.current?.();
      }
    };
    const handleFocusEnd = (ev: Event) => {
      const detail = (ev as CustomEvent<{ target?: HTMLElement }>).detail;
      if (detail?.target === el) {
        startedRef.current = false;
      }
    };
    document.addEventListener('cs-slider-focus-start', handleFocusStart);
    document.addEventListener('cs-slider-focus-end', handleFocusEnd);
    return () => {
      document.removeEventListener('cs-slider-focus-start', handleFocusStart);
      document.removeEventListener('cs-slider-focus-end', handleFocusEnd);
    };
  }, []);

  const triggerStartOnce = () => {
    if (startedRef.current) return;
    startedRef.current = true;
    onDragStartRef.current?.();
  };

  return (
    <div data-cs-slider-group className="space-y-1">
      <div
        data-cs-slider-header
        className="flex items-center justify-between text-[11px] text-[var(--cs-text-muted)]"
      >
        <label htmlFor={id} className="font-medium truncate pr-2">
          {label}
        </label>
        <span className="tabular-nums text-[var(--cs-text)] font-semibold shrink-0">
          {step < 1 ? value.toFixed(2) : Math.round(value)}
          {unit}
        </span>
      </div>
      <input
        ref={inputRef}
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') {
            triggerStartOnce();
          } else {
            startedRef.current = false;
          }
        }}
        onPointerUp={() => {
          startedRef.current = false;
        }}
        onPointerCancel={() => {
          startedRef.current = false;
        }}
        onKeyDown={() => triggerStartOnce()}
        onChange={(e) => {
          triggerStartOnce();
          onChange(parseFloat(e.target.value));
        }}
        className="w-full h-5 rounded-lg accent-violet-500 cursor-pointer touch-pan-y"
      />
    </div>
  );
};

function lodLabel(tier: DetailTier): string {
  if (tier === 'high') return 'Высокий';
  if (tier === 'mid') return 'Средний';
  return 'Эконом';
}

function makeDefaultSceneState(): LiquidArtSceneState {
  const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 480;
  return sanitizeLiquidArtState({
    ...DEFAULT_LIQUID_ART_STATE,
    quality: isNarrow ? 'mobile' : 'balanced',
  });
}

export const LiquidArt3DPrototype: React.FC<LiquidArt3DPrototypeProps> = ({
  onExit,
  onApplyToCover,
  targetCoverLabel = null,
  isStandaloneLab = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LiquidArt3DEngine | null>(null);

  const [sceneState, setSceneState] = useState<LiquidArtSceneState>(makeDefaultSceneState);
  const [objects, setObjects] = useState<LiquidSceneObject[]>(() =>
    createInitialSceneObjects(makeDefaultSceneState()),
  );
  const [selectedId, setSelectedId] = useState<string | null>('obj_initial_primary');

  // Undo / Redo stacks
  const [past, setPast] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);
  const stateRef = useRef({ sceneState, objects, selectedId });
  stateRef.current = { sceneState, objects, selectedId };

  // Personal offline presets
  const [presets, setPresets] = useState<Liquid3DUserPreset[]>(() => loadLiquid3DPresets());
  const [newPresetName, setNewPresetName] = useState('');
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null);
  const [renamingPresetValue, setRenamingPresetValue] = useState('');

  // Layer inline rename
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renamingLayerValue, setRenamingLayerValue] = useState('');

  // Dock UI state
  const [activeTab, setActiveTab] = useState<ControlTab>('shapes');
  const [activeCategory, setActiveCategory] = useState<LiquidShapeCategoryId>('classic');
  const [shapeActionMode, setShapeActionMode] = useState<ShapeActionMode>('replace');
  const [dockOpen, setDockOpen] = useState(true);
  const [exportSize, setExportSize] = useState<1000 | 2000>(1000);
  const [isApplying, setIsApplying] = useState(false);

  // Engine telemetry & diagnostics
  const [caps, setCaps] = useState<WebGLCapabilitiesReport | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [stats, setStats] = useState<LiquidArtEngineStats | null>(null);
  const [benchResult, setBenchResult] = useState<PerfSummary | null>(null);
  const [benchRunning, setBenchRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const initialStateRef = useRef(sceneState);
  const initialObjectsRef = useRef(objects);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const detected = detectWebGLSupport();
    setCaps(detected);
    if (!detected.supported || !mountRef.current) return;

    const engine = new LiquidArt3DEngine(
      mountRef.current,
      initialStateRef.current,
      detected,
      {
        onStats: (s) => setStats(s),
        onContextLost: () => setContextLost(true),
      },
      initialObjectsRef.current,
    );
    engineRef.current = engine;

    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.syncScene(sceneState, objects, selectedId);
  }, [sceneState, objects, selectedId]);

  const showStatusToast = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  const pushHistory = useCallback(() => {
    const snap: HistorySnapshot = {
      sceneState: { ...stateRef.current.sceneState },
      objects: cloneSceneObjects(stateRef.current.objects),
      selectedId: stateRef.current.selectedId,
    };
    setPast((prev) => [...prev.slice(-(MAX_HISTORY_STEPS - 1)), snap]);
    setFuture([]);
  }, []);

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      const currentSnap: HistorySnapshot = {
        sceneState: { ...stateRef.current.sceneState },
        objects: cloneSceneObjects(stateRef.current.objects),
        selectedId: stateRef.current.selectedId,
      };
      setFuture((f) => [currentSnap, ...f.slice(0, MAX_HISTORY_STEPS - 1)]);
      setSceneState(target.sceneState);
      setObjects(cloneSceneObjects(target.objects));
      setSelectedId(target.selectedId);
      setRenamingLayerId(null);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const [target, ...rest] = prev;
      const currentSnap: HistorySnapshot = {
        sceneState: { ...stateRef.current.sceneState },
        objects: cloneSceneObjects(stateRef.current.objects),
        selectedId: stateRef.current.selectedId,
      };
      setPast((p) => [...p.slice(-(MAX_HISTORY_STEPS - 1)), currentSnap]);
      setSceneState(target.sceneState);
      setObjects(cloneSceneObjects(target.objects));
      setSelectedId(target.selectedId);
      setRenamingLayerId(null);
      return rest;
    });
  }, []);

  const activeObject = useMemo(() => {
    if (objects.length === 0) return null;
    return objects.find((o) => o.id === selectedId) ?? objects[0];
  }, [objects, selectedId]);

  const limits = OBJECT_LIMITS_BY_QUALITY[sceneState.quality];
  const atHardLimit = objects.length >= limits.hardMax;
  const nearSoftLimit = objects.length >= limits.softWarning && !atHardLimit;
  const visibleCount = useMemo(() => objects.filter((o) => o.visible).length, [objects]);

  const isLodSteppedDown = useMemo(() => {
    if (!stats) return false;
    if (sceneState.quality === 'high' && stats.effectiveLod !== 'high') return true;
    if (sceneState.quality === 'balanced' && stats.effectiveLod === 'low') return true;
    return false;
  }, [sceneState.quality, stats]);

  const patchSceneState = useCallback(
    (patch: Partial<LiquidArtSceneState>, recordHistory = false) => {
      if (recordHistory) pushHistory();
      setSceneState((prev) => sanitizeLiquidArtState({ ...prev, ...patch }));
    },
    [pushHistory],
  );

  const patchActiveObject = useCallback(
    (patch: Partial<LiquidSceneObject>, recordHistory = false) => {
      const targetId = activeObject?.id;
      if (!targetId) return;
      if (recordHistory) pushHistory();
      setObjects((prev) =>
        prev.map((obj, idx) =>
          obj.id === targetId ? sanitizeSceneObject({ ...obj, ...patch }, idx) : obj,
        ),
      );
    },
    [activeObject?.id, pushHistory],
  );

  const handleAddShape = useCallback(
    (shapeId: LiquidShapeId) => {
      if (objects.length >= limits.hardMax) {
        showStatusToast(`Лимит профиля «${QUALITY_CONFIGS[sceneState.quality].label}»: ${limits.hardMax}`);
        return;
      }
      pushHistory();
      const created = createSceneObject(shapeId, objects);
      setObjects((prev) => [...prev, created]);
      setSelectedId(created.id);
      const opt = getShapeOption(shapeId);
      showStatusToast(`Добавлено: ${opt.label}`);
    },
    [limits.hardMax, objects, pushHistory, sceneState.quality, showStatusToast],
  );

  const handlePickShape = useCallback(
    (shapeId: LiquidShapeId) => {
      if (shapeActionMode === 'add' || !activeObject) {
        handleAddShape(shapeId);
        return;
      }
      pushHistory();
      const prevOpt = getShapeOption(activeObject.shape);
      const nextOpt = getShapeOption(shapeId);
      const keepCustomName =
        activeObject.name !== prevOpt.label &&
        !activeObject.name.startsWith(`${prevOpt.label} `);
      setObjects((prev) =>
        prev.map((obj, idx) =>
          obj.id === activeObject.id
            ? sanitizeSceneObject(
                {
                  ...obj,
                  shape: shapeId,
                  name: keepCustomName ? obj.name : nextOpt.label,
                },
                idx,
              )
            : obj,
        ),
      );
      setSceneState((prev) => sanitizeLiquidArtState({ ...prev, shape: shapeId }));
    },
    [activeObject, handleAddShape, pushHistory, shapeActionMode],
  );

  const handleToggleVisible = useCallback(
    (id: string) => {
      pushHistory();
      setObjects((prev) =>
        prev.map((obj) => (obj.id === id ? { ...obj, visible: !obj.visible } : obj)),
      );
    },
    [pushHistory],
  );

  const handleDuplicateLayer = useCallback(
    (id: string) => {
      if (objects.length >= limits.hardMax) {
        showStatusToast(`Достигнут лимит объектов (${limits.hardMax})`);
        return;
      }
      const src = objects.find((o) => o.id === id);
      if (!src) return;
      pushHistory();
      const copy = duplicateSceneObject(src, objects);
      setObjects((prev) => [...prev, copy]);
      setSelectedId(copy.id);
      showStatusToast(`Дубликат: ${copy.name}`);
    },
    [limits.hardMax, objects, pushHistory, showStatusToast],
  );

  const handleDeleteLayer = useCallback(
    (id: string) => {
      pushHistory();
      setObjects((prev) => {
        const next = prev.filter((o) => o.id !== id).map((o, i) => ({ ...o, order: i }));
        if (selectedId === id) {
          setSelectedId(next[0]?.id ?? null);
        }
        return next;
      });
      if (renamingLayerId === id) setRenamingLayerId(null);
    },
    [pushHistory, renamingLayerId, selectedId],
  );

  const handleReorderLayer = useCallback(
    (id: string, dir: -1 | 1) => {
      pushHistory();
      setObjects((prev) => reorderSceneObjects(prev, id, dir));
    },
    [pushHistory],
  );

  const commitLayerRename = useCallback(() => {
    if (!renamingLayerId) return;
    const clean = renamingLayerValue.replace(/\s+/g, ' ').trim();
    if (clean) {
      pushHistory();
      setObjects((prev) =>
        prev.map((o) => (o.id === renamingLayerId ? { ...o, name: clean.slice(0, 48) } : o)),
      );
    }
    setRenamingLayerId(null);
    setRenamingLayerValue('');
  }, [pushHistory, renamingLayerId, renamingLayerValue]);

  const handleResetActiveTransform = useCallback(() => {
    if (!activeObject) return;
    patchActiveObject(
      { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 1 },
      true,
    );
    showStatusToast('Позиция слоя сброшена');
  }, [activeObject, patchActiveObject, showStatusToast]);

  const handleResetActiveMaterial = useCallback(() => {
    if (!activeObject) return;
    patchActiveObject(
      { customColor: null, roughness: null, metalness: null, iridescence: null },
      true,
    );
    showStatusToast('Параметры материала сброшены');
  }, [activeObject, patchActiveObject, showStatusToast]);

  const handleResetScene = useCallback(() => {
    pushHistory();
    const nextState = makeDefaultSceneState();
    const nextObjects = createInitialSceneObjects(nextState);
    setSceneState(nextState);
    setObjects(nextObjects);
    setSelectedId(nextObjects[0].id);
    setActiveCategory('classic');
    setRenamingLayerId(null);
    engineRef.current?.resetCamera();
    showStatusToast('Сцена сброшена');
  }, [pushHistory, showStatusToast]);

  const handleResetCamera = useCallback(() => {
    engineRef.current?.resetCamera();
    showStatusToast('Камера сброшена');
  }, [showStatusToast]);

  // Preset actions
  const updatePresets = useCallback((next: Liquid3DUserPreset[]) => {
    setPresets(next);
    persistLiquid3DPresets(next);
  }, []);

  const handleSavePreset = useCallback(() => {
    if (objects.length === 0) {
      showStatusToast('Добавьте хотя бы одну фигуру');
      return;
    }
    const { presets: next, created } = createLiquid3DPreset(
      presets,
      newPresetName,
      sceneState,
      objects,
    );
    updatePresets(next);
    setNewPresetName('');
    showStatusToast(`Пресет «${created.name}» сохранён`);
  }, [newPresetName, objects, presets, sceneState, showStatusToast, updatePresets]);

  const handleLoadPreset = useCallback(
    (preset: Liquid3DUserPreset) => {
      pushHistory();
      const loadedObjects = cloneSceneObjects(preset.objects);
      setObjects(loadedObjects);
      setSelectedId(loadedObjects[0]?.id ?? null);
      setSceneState((prev) =>
        sanitizeLiquidArtState({
          ...prev,
          shape: loadedObjects[0]?.shape ?? prev.shape,
          material: loadedObjects[0]?.material ?? prev.material,
          lightPreset: preset.lightPreset,
          lightAngle: preset.lightAngle,
          lightIntensity: preset.lightIntensity,
          envIntensity: preset.envIntensity,
          wireframe: preset.wireframe,
        }),
      );
      showStatusToast(`Загружен «${preset.name}»`);
    },
    [pushHistory, showStatusToast],
  );

  const commitPresetRename = useCallback(() => {
    if (!renamingPresetId) return;
    if (renamingPresetValue.trim()) {
      updatePresets(renameLiquid3DPreset(presets, renamingPresetId, renamingPresetValue));
      showStatusToast('Пресет переименован');
    }
    setRenamingPresetId(null);
    setRenamingPresetValue('');
  }, [presets, renamingPresetId, renamingPresetValue, showStatusToast, updatePresets]);

  const handleDuplicatePreset = useCallback(
    (id: string) => {
      updatePresets(duplicateLiquid3DPreset(presets, id));
      showStatusToast('Пресет продублирован');
    },
    [presets, showStatusToast, updatePresets],
  );

  const handleDeletePreset = useCallback(
    (id: string) => {
      updatePresets(deleteLiquid3DPreset(presets, id));
      if (renamingPresetId === id) setRenamingPresetId(null);
      showStatusToast('Пресет удалён');
    },
    [presets, renamingPresetId, showStatusToast, updatePresets],
  );

  // Export & apply
  const handleExport = useCallback(
    (requestedSize: number) => {
      const engine = engineRef.current;
      if (!engine) return;
      try {
        const { dataUrl, size } = engine.exportPngDataUrl(requestedSize);
        const tag = objects.length > 1 ? `scene_${objects.length}obj` : (activeObject?.shape ?? 'scene');
        const fileName = `CoverStudio_3D_${tag}_${size}x${size}.png`;
        triggerIsolatedPngDownload(dataUrl, fileName);
        showStatusToast(`PNG ${size}×${size} сохранён`);
      } catch {
        showStatusToast('Ошибка экспорта PNG');
      }
    },
    [activeObject?.shape, objects.length, showStatusToast],
  );

  const handleApply = useCallback(
    async (requestedSize: number) => {
      const engine = engineRef.current;
      if (!engine || !onApplyToCover || !targetCoverLabel || isApplying) return;
      setIsApplying(true);
      try {
        const { dataUrl, size } = engine.exportPngDataUrl(requestedSize);
        await onApplyToCover(dataUrl, size);
      } catch {
        showStatusToast('Не удалось передать изображение в обложку');
      } finally {
        setIsApplying(false);
      }
    },
    [isApplying, onApplyToCover, showStatusToast, targetCoverLabel],
  );

  const handleBenchmark = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || benchRunning) return;
    setBenchRunning(true);
    setBenchResult(null);
    try {
      const summary = await engine.runBenchmark();
      setBenchResult(summary);
    } finally {
      setBenchRunning(false);
    }
  }, [benchRunning]);

  const categoryShapes = useMemo(
    () => SHAPE_OPTIONS.filter((opt) => opt.category === activeCategory),
    [activeCategory],
  );
  const materialList = useMemo(() => Object.values(MATERIAL_PRESETS), []);
  const lightList = useMemo(() => Object.values(LIGHT_PRESETS), []);
  const qualityList = useMemo(() => Object.values(QUALITY_CONFIGS), []);

  const activeMatSpec = activeObject ? MATERIAL_PRESETS[activeObject.material] : MATERIAL_PRESETS.iridescent;
  const effectiveColor = activeObject?.customColor ?? activeMatSpec.color;
  const effectiveRoughness = activeObject?.roughness ?? activeMatSpec.roughness;
  const effectiveMetalness = activeObject?.metalness ?? activeMatSpec.metalness;
  const effectiveIridescence = activeObject?.iridescence ?? activeMatSpec.iridescence;

  const canRender = Boolean(caps?.supported && !contextLost);
  const canApplyToCover = Boolean(
    canRender && onApplyToCover && targetCoverLabel && !isApplying && visibleCount > 0,
  );

  const ratingLabel = (r: PerfSummary['rating']) => {
    if (r === 'excellent') return 'Отлично';
    if (r === 'good') return 'Хорошо';
    if (r === 'fair') return 'Умеренно';
    return 'Тяжело';
  };

  return (
    <div
      data-testid="liquid3d-editor"
      className="h-dvh w-full overflow-hidden bg-[var(--cs-bg)] text-[var(--cs-text)] flex flex-col select-none"
    >
      {/* Compact opaque header (no backdrop-filter over WebGL) */}
      <header className="shrink-0 z-20 flex items-center justify-between gap-1.5 px-2.5 sm:px-3 py-2 border-b border-[var(--cs-border)] bg-[var(--cs-surface)] pt-[calc(8px+env(safe-area-inset-top))] pl-[calc(10px+env(safe-area-inset-left))] pr-[calc(10px+env(safe-area-inset-right))]">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onExit}
            aria-label="Вернуться в редактор обложек"
            className="min-h-[34px] px-2 sm:px-2.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-xs font-medium text-[var(--cs-text)] inline-flex items-center gap-1 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden xs:inline sm:inline">Назад</span>
          </button>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold tracking-tight text-[var(--cs-text)] truncate">
              3D-элементы
            </div>
            <div className="text-[10px] text-[var(--cs-text-muted)] truncate tabular-nums">
              {isStandaloneLab
                ? `Слоёв: ${objects.length}/${limits.hardMax}`
                : targetCoverLabel
                  ? `${targetCoverLabel} · слоёв: ${objects.length}`
                  : `Слоёв: ${objects.length}/${limits.hardMax}`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="liquid3d-undo"
            onClick={handleUndo}
            disabled={past.length === 0}
            className="min-h-[34px] min-w-[32px] px-1.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] disabled:opacity-35 text-[var(--cs-text)] inline-flex items-center justify-center"
            title="Отменить"
            aria-label="Отменить действие"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="liquid3d-redo"
            onClick={handleRedo}
            disabled={future.length === 0}
            className="min-h-[34px] min-w-[32px] px-1.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] disabled:opacity-35 text-[var(--cs-text)] inline-flex items-center justify-center"
            title="Повторить"
            aria-label="Повторить действие"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => patchSceneState({ autoRotate: !sceneState.autoRotate })}
            className="min-h-[34px] min-w-[32px] px-1.5 sm:px-2 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-xs font-medium text-[var(--cs-text)] inline-flex items-center justify-center gap-1"
            title={sceneState.autoRotate ? 'Пауза вращения' : 'Запустить вращение'}
            aria-label={sceneState.autoRotate ? 'Пауза вращения' : 'Запустить вращение'}
          >
            {sceneState.autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{sceneState.autoRotate ? 'Пауза' : 'Крутить'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetScene}
            className="min-h-[34px] min-w-[32px] px-1.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-[var(--cs-text)] inline-flex items-center justify-center"
            title="Сбросить сцену и камеру"
            aria-label="Сбросить сцену и камеру"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          {onApplyToCover && targetCoverLabel ? (
            <button
              type="button"
              onClick={() => void handleApply(exportSize)}
              disabled={!canApplyToCover}
              className="min-h-[34px] px-2.5 sm:px-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{isApplying ? 'Применяю…' : 'В обложку'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleExport(exportSize)}
              disabled={!canRender || visibleCount === 0}
              className="min-h-[34px] px-2.5 sm:px-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>PNG</span>
            </button>
          )}
        </div>
      </header>

      {/* Main unobstructed 1:1 album cover viewport */}
      <main className="min-h-0 flex-1 flex flex-col items-center justify-center p-2 sm:p-3.5 gap-1 overflow-hidden">
        <div
          data-cs-slider-preserve
          className="relative h-full max-h-[min(100%,88vw,500px)] max-w-full aspect-square rounded-2xl overflow-hidden border border-[var(--cs-border)] bg-[#0b0c10] shadow-xl dark:shadow-2xl"
        >
          <div ref={mountRef} className="w-full h-full" data-testid="liquid3d-canvas-host" />

          {caps && !caps.supported && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[var(--cs-surface)] text-[var(--cs-text)]">
              <p className="text-sm font-semibold">WebGL недоступен на этом устройстве</p>
              <p className="mt-1 text-xs text-[var(--cs-text-muted)]">
                Для раздела «3D-элементы» требуется поддержка WebGL / WebGL2 в браузере или Android WebView.
              </p>
            </div>
          )}

          {contextLost && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[var(--cs-surface)] text-[var(--cs-text)]">
              <p className="text-sm font-semibold">Контекст WebGL был потерян</p>
              <p className="mt-1 text-xs text-[var(--cs-text-muted)]">
                Вернитесь в редактор и откройте «3D-элементы» снова или перезагрузите страницу.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onExit}
                  className="px-3 py-1.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-xs font-medium text-[var(--cs-text)]"
                >
                  Вернуться
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 text-xs font-semibold text-white"
                >
                  Перезагрузить
                </button>
              </div>
            </div>
          )}

          {statusMessage && (
            <div className="absolute top-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-lg bg-[var(--cs-surface)]/95 border border-violet-500/50 text-[11px] font-medium text-[var(--cs-text)] shadow-lg whitespace-nowrap max-w-[92%] truncate">
              {statusMessage}
            </div>
          )}

          {objects.length > 1 && activeObject && !statusMessage && (
            <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/55 text-[10px] font-medium text-white/90 max-w-[75%] truncate pointer-events-none">
              Активный: {activeObject.name}
            </div>
          )}
        </div>

        <p className="shrink-0 text-[10px] sm:text-[11px] text-[var(--cs-text-muted)] text-center leading-tight px-2">
          Вращайте сцену пальцем или мышью · Колесо / щипок — приближение
        </p>
      </main>

      {/* Collapsible bottom control dock */}
      <section className="shrink-0 z-20 border-t border-[var(--cs-border)] bg-[var(--cs-surface)] pb-[calc(8px+env(safe-area-inset-bottom))] pl-[calc(8px+env(safe-area-inset-left))] pr-[calc(8px+env(safe-area-inset-right))]">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between px-2 sm:px-3 py-1.5 border-b border-[var(--cs-border-subtle)] gap-1">
            <div
              role="tablist"
              aria-label="Разделы 3D-мастерской"
              className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0"
            >
              {(
                [
                  ['shapes', 'Фигуры'],
                  ['layers', `Слои (${objects.length})`],
                  ['material', 'Материал'],
                  ['transform', 'Позиция'],
                  ['light', 'Свет'],
                  ['presets', 'Пресеты'],
                  ['perf', 'Качество'],
                  ['export', 'Экспорт'],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  data-testid={`liquid3d-tab-${tabId}`}
                  aria-selected={activeTab === tabId && dockOpen}
                  onClick={() => {
                    setActiveTab(tabId);
                    setDockOpen(true);
                  }}
                  className={`min-h-[30px] px-2 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-semibold whitespace-nowrap transition-colors shrink-0 ${
                    activeTab === tabId && dockOpen
                      ? 'bg-violet-600 text-white'
                      : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="min-h-[30px] min-w-[30px] px-1 rounded-lg text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)] inline-flex items-center justify-center shrink-0"
              aria-label={dockOpen ? 'Свернуть панель' : 'Развернуть панель'}
            >
              {dockOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>

          {dockOpen && (
            <div className="p-2.5 sm:p-3 space-y-2.5 max-h-[39dvh] overflow-y-auto overscroll-contain">
              {/* TAB: SHAPES */}
              {activeTab === 'shapes' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="inline-flex rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] p-0.5 text-[11px]">
                      <button
                        type="button"
                        data-testid="liquid3d-mode-replace"
                        onClick={() => setShapeActionMode('replace')}
                        className={`px-2 py-1 rounded-md font-semibold transition-colors ${
                          shapeActionMode === 'replace'
                            ? 'bg-violet-600 text-white'
                            : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                        }`}
                      >
                        Заменить
                      </button>
                      <button
                        type="button"
                        data-testid="liquid3d-mode-add"
                        onClick={() => setShapeActionMode('add')}
                        className={`px-2 py-1 rounded-md font-semibold transition-colors inline-flex items-center gap-1 ${
                          shapeActionMode === 'add'
                            ? 'bg-violet-600 text-white'
                            : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                        }`}
                      >
                        <Plus className="w-3 h-3" />
                        <span>Добавить</span>
                      </button>
                    </div>
                    <span className="text-[10px] text-[var(--cs-text-muted)] tabular-nums">
                      Библиотека: {SHAPE_OPTIONS.length} (+{NEW_SHAPES_COUNT} новых)
                    </span>
                  </div>

                  {/* Category bar */}
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                    {SHAPE_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        data-testid={`liquid3d-cat-${cat.id}`}
                        onClick={() => setActiveCategory(cat.id)}
                        className={`min-h-[28px] px-2 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                          activeCategory === cat.id
                            ? 'border-violet-500 bg-violet-600/12 dark:bg-violet-600/25 text-violet-700 dark:text-white'
                            : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
                        }`}
                      >
                        {cat.shortLabel}
                      </button>
                    ))}
                  </div>

                  {(atHardLimit || nearSoftLimit) && (
                    <div
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                        atHardLimit
                          ? 'border-amber-500/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                          : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text-muted)]'
                      }`}
                    >
                      {atHardLimit
                        ? `Достигнут лимит объектов (${limits.hardMax}) для профиля «${QUALITY_CONFIGS[sceneState.quality].label}». Удалите слой или повысьте профиль.`
                        : `Слоёв: ${objects.length}/${limits.hardMax}. Для плавности на Android активна адаптивная детализация (LOD).`}
                    </div>
                  )}

                  {/* Shapes grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {categoryShapes.map((opt) => {
                      const isCurrent = activeObject?.shape === opt.id;
                      const disabledAdd = shapeActionMode === 'add' && atHardLimit;
                      return (
                        <div key={opt.id} className="flex items-stretch gap-1 min-w-0">
                          <button
                            type="button"
                            data-testid={`liquid3d-shape-${opt.id}`}
                            disabled={disabledAdd}
                            onClick={() => handlePickShape(opt.id)}
                            className={`flex-1 min-w-0 min-h-[36px] px-2 py-1.5 rounded-lg border text-[11px] font-medium text-left transition-colors whitespace-normal leading-tight disabled:opacity-40 ${
                              isCurrent && shapeActionMode === 'replace'
                                ? 'border-violet-500 bg-violet-600/12 dark:bg-violet-600/25 text-violet-700 dark:text-white'
                                : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
                            }`}
                            title={opt.label}
                          >
                            {shapeActionMode === 'add' ? `+ ${opt.label}` : opt.label}
                          </button>
                          {shapeActionMode === 'replace' && (
                            <button
                              type="button"
                              data-testid={`liquid3d-add-${opt.id}`}
                              disabled={atHardLimit}
                              onClick={() => handleAddShape(opt.id)}
                              className="min-h-[36px] min-w-[30px] rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-violet-600 hover:border-violet-600 hover:text-white text-[var(--cs-text-muted)] inline-flex items-center justify-center shrink-0 transition-colors disabled:opacity-35"
                              title={`Добавить «${opt.label}» как новый слой`}
                              aria-label={`Добавить ${opt.label}`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {activeObject && isOrganicWarpShape(activeObject.shape) && (
                    <CompactSlider
                      id="l3d-warp"
                      label="Деформация органики"
                      value={activeObject.organicWarp}
                      min={0}
                      max={100}
                      unit="%"
                      onDragStart={pushHistory}
                      onChange={(v) => patchActiveObject({ organicWarp: v })}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer min-h-[26px]">
                      <input
                        type="checkbox"
                        checked={sceneState.wireframe}
                        onChange={(e) => patchSceneState({ wireframe: e.target.checked }, true)}
                        className="w-4 h-4 accent-violet-500"
                      />
                      <span>Сетка полигонов (wireframe)</span>
                    </label>
                  </div>
                </div>
              )}

              {/* TAB: LAYERS */}
              {activeTab === 'layers' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      data-testid="liquid3d-layer-count"
                      className="text-[11px] font-medium text-[var(--cs-text-muted)] tabular-nums inline-flex items-center gap-1.5"
                    >
                      <Layers className="w-3.5 h-3.5 text-violet-500" />
                      <span>
                        Объектов: <strong className="text-[var(--cs-text)]">{objects.length}</strong> / {limits.hardMax}
                      </span>
                      {isLodSteppedDown && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-600/12 dark:bg-violet-500/20 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                          LOD: {lodLabel(stats!.effectiveLod)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={atHardLimit}
                      onClick={() => {
                        setShapeActionMode('add');
                        setActiveTab('shapes');
                      }}
                      className="min-h-[30px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-[11px] font-semibold text-white inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Добавить</span>
                    </button>
                  </div>

                  {objects.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--cs-border-strong)] p-4 text-center space-y-2">
                      <p className="text-xs text-[var(--cs-text-muted)]">
                        В сцене пока нет объектов.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleAddShape('composition')}
                        className="px-3 py-1.5 rounded-lg bg-violet-600 text-xs font-semibold text-white"
                      >
                        Добавить базовую фигуру
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {objects.map((obj, idx) => {
                        const isSelected = activeObject?.id === obj.id;
                        const isRenaming = renamingLayerId === obj.id;
                        const swatchColor = obj.customColor ?? MATERIAL_PRESETS[obj.material].color;
                        return (
                          <div
                            key={obj.id}
                            data-testid={`liquid3d-layer-${idx}`}
                            className={`flex items-center gap-1.5 p-1.5 rounded-lg border transition-colors ${
                              isSelected
                                ? 'border-violet-500 bg-violet-600/10 dark:bg-violet-600/20'
                                : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)]'
                            }`}
                          >
                            <span
                              className="w-3 h-3 rounded-full border border-black/15 dark:border-white/20 shrink-0"
                              style={{ backgroundColor: swatchColor }}
                              aria-hidden="true"
                            />

                            {isRenaming ? (
                              <div className="flex-1 flex items-center gap-1 min-w-0">
                                <input
                                  type="text"
                                  value={renamingLayerValue}
                                  maxLength={48}
                                  autoFocus
                                  onChange={(e) => setRenamingLayerValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitLayerRename();
                                    if (e.key === 'Escape') setRenamingLayerId(null);
                                  }}
                                  className="flex-1 min-w-0 h-7 px-2 rounded border border-violet-500 bg-[var(--cs-surface)] text-xs text-[var(--cs-text)] outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={commitLayerRename}
                                  className="h-7 w-7 rounded bg-violet-600 text-white inline-flex items-center justify-center shrink-0"
                                  aria-label="Сохранить имя слоя"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingLayerId(null)}
                                  className="h-7 w-7 rounded border border-[var(--cs-border)] text-[var(--cs-text-muted)] inline-flex items-center justify-center shrink-0"
                                  aria-label="Отменить переименование"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSelectedId(obj.id)}
                                className={`flex-1 min-w-0 text-left text-xs font-medium truncate ${
                                  obj.visible
                                    ? 'text-[var(--cs-text)]'
                                    : 'text-[var(--cs-text-muted)] line-through'
                                }`}
                              >
                                {obj.name}
                              </button>
                            )}

                            {!isRenaming && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingLayerId(obj.id);
                                    setRenamingLayerValue(obj.name);
                                  }}
                                  className="h-7 w-7 rounded hover:bg-[var(--cs-surface-hover)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] inline-flex items-center justify-center"
                                  title="Переименовать"
                                  aria-label={`Переименовать ${obj.name}`}
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleVisible(obj.id)}
                                  className="h-7 w-7 rounded hover:bg-[var(--cs-surface-hover)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] inline-flex items-center justify-center"
                                  title={obj.visible ? 'Скрыть' : 'Показать'}
                                  aria-label={obj.visible ? `Скрыть ${obj.name}` : `Показать ${obj.name}`}
                                >
                                  {obj.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleReorderLayer(obj.id, -1)}
                                  className="h-7 w-6 rounded hover:bg-[var(--cs-surface-hover)] disabled:opacity-30 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] inline-flex items-center justify-center"
                                  title="Поднять выше"
                                  aria-label="Поднять слой выше"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === objects.length - 1}
                                  onClick={() => handleReorderLayer(obj.id, 1)}
                                  className="h-7 w-6 rounded hover:bg-[var(--cs-surface-hover)] disabled:opacity-30 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] inline-flex items-center justify-center"
                                  title="Опустить ниже"
                                  aria-label="Опустить слой ниже"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={atHardLimit}
                                  onClick={() => handleDuplicateLayer(obj.id)}
                                  className="h-7 w-7 rounded hover:bg-[var(--cs-surface-hover)] disabled:opacity-30 text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] inline-flex items-center justify-center"
                                  title="Дублировать"
                                  aria-label={`Дублировать ${obj.name}`}
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLayer(obj.id)}
                                  className="h-7 w-7 rounded hover:bg-[var(--cs-danger-soft)] text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)] inline-flex items-center justify-center"
                                  title="Удалить"
                                  aria-label={`Удалить ${obj.name}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: MATERIAL */}
              {activeTab === 'material' && (
                <div className="space-y-2.5">
                  {activeObject ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-[var(--cs-text-muted)] truncate">
                          Слой: <strong className="text-[var(--cs-text)]">{activeObject.name}</strong>
                        </span>
                        {(activeObject.customColor !== null ||
                          activeObject.roughness !== null ||
                          activeObject.metalness !== null ||
                          activeObject.iridescence !== null) && (
                          <button
                            type="button"
                            onClick={handleResetActiveMaterial}
                            className="text-violet-600 dark:text-violet-400 font-medium hover:underline shrink-0"
                          >
                            Сбросить
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
                        {materialList.map((mat) => {
                          const isLast = mat.id === 'iridescent';
                          return (
                            <button
                              key={mat.id}
                              type="button"
                              data-testid={`liquid3d-mat-${mat.id}`}
                              onClick={() => {
                                patchActiveObject({ material: mat.id as LiquidMaterialId }, true);
                                setSceneState((prev) =>
                                  sanitizeLiquidArtState({ ...prev, material: mat.id as LiquidMaterialId }),
                                );
                              }}
                              className={`min-h-[36px] px-2 py-1 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1 transition-colors min-w-0 ${
                                isLast ? 'col-span-2 sm:col-span-1' : ''
                              } ${
                                activeObject.material === mat.id
                                  ? 'border-violet-500 bg-violet-600/12 dark:bg-violet-600/25 text-violet-700 dark:text-white'
                                  : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
                              }`}
                            >
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span className="whitespace-nowrap">{mat.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Color swatches + picker */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-medium text-[var(--cs-text-muted)] mr-0.5">
                          Цвет:
                        </span>
                        {MATERIAL_QUICK_SWATCHES.map((hex) => {
                          const selected =
                            activeObject.customColor?.toLowerCase() === hex.toLowerCase();
                          return (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => patchActiveObject({ customColor: hex }, true)}
                              className={`w-6 h-6 rounded-full border transition-transform ${
                                selected
                                  ? 'border-violet-500 ring-2 ring-violet-500/40 scale-110'
                                  : 'border-black/20 dark:border-white/25'
                              }`}
                              style={{ backgroundColor: hex }}
                              aria-label={`Цвет ${hex}`}
                              title={hex}
                            />
                          );
                        })}
                        <label
                          className="w-6 h-6 rounded-full border border-dashed border-[var(--cs-border-strong)] overflow-hidden cursor-pointer shrink-0"
                          title="Свой цвет"
                        >
                          <input
                            type="color"
                            value={effectiveColor}
                            onChange={(e) => patchActiveObject({ customColor: e.target.value })}
                            className="w-8 h-8 -m-1 cursor-pointer border-0 bg-transparent"
                            aria-label="Выбрать произвольный цвет"
                          />
                        </label>
                        {activeObject.customColor && (
                          <button
                            type="button"
                            onClick={() => patchActiveObject({ customColor: null }, true)}
                            className="text-[10px] px-1.5 py-0.5 rounded border border-[var(--cs-border)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]"
                          >
                            Авто
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <CompactSlider
                          id="l3d-roughness"
                          label="Шероховатость"
                          value={effectiveRoughness}
                          min={0.01}
                          max={1}
                          step={0.01}
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ roughness: v })}
                        />
                        <CompactSlider
                          id="l3d-metalness"
                          label="Металличность"
                          value={effectiveMetalness}
                          min={0}
                          max={1}
                          step={0.01}
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ metalness: v })}
                        />
                        <CompactSlider
                          id="l3d-iridescence"
                          label="Перелив (iridescence)"
                          value={effectiveIridescence}
                          min={0}
                          max={1}
                          step={0.01}
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ iridescence: v })}
                        />
                        <CompactSlider
                          id="l3d-env"
                          label="Отражения сцены (IBL)"
                          value={sceneState.envIntensity}
                          min={0.2}
                          max={3.0}
                          step={0.05}
                          unit="×"
                          onDragStart={pushHistory}
                          onChange={(v) => patchSceneState({ envIntensity: v })}
                        />
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-[var(--cs-text-muted)]">
                      Добавьте объект во вкладке «Фигуры», чтобы настроить материал.
                    </p>
                  )}
                </div>
              )}

              {/* TAB: TRANSFORM */}
              {activeTab === 'transform' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => patchSceneState({ autoRotate: !sceneState.autoRotate })}
                      className="min-h-[34px] px-2 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-[11px] font-medium text-[var(--cs-text)] inline-flex items-center justify-center gap-1 truncate"
                    >
                      {sceneState.autoRotate ? (
                        <Pause className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Play className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{sceneState.autoRotate ? 'Стоп' : 'Крутить'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetCamera}
                      className="min-h-[34px] px-2 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-[11px] font-medium text-[var(--cs-text)] inline-flex items-center justify-center gap-1 truncate"
                    >
                      <RotateCcw className="w-3 h-3 shrink-0" />
                      <span className="truncate">Камера</span>
                    </button>
                    <button
                      type="button"
                      disabled={!activeObject}
                      onClick={handleResetActiveTransform}
                      className="min-h-[34px] px-2 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] disabled:opacity-40 text-[11px] font-medium text-[var(--cs-text)] inline-flex items-center justify-center gap-1 truncate"
                    >
                      <RotateCcw className="w-3 h-3 shrink-0" />
                      <span className="truncate">Объект</span>
                    </button>
                  </div>

                  {activeObject ? (
                    <>
                      <div className="text-[11px] text-[var(--cs-text-muted)] truncate">
                        Слой: <strong className="text-[var(--cs-text)]">{activeObject.name}</strong>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <CompactSlider
                          id="l3d-scale"
                          label="Масштаб"
                          value={activeObject.scale}
                          min={0.2}
                          max={2.2}
                          step={0.02}
                          unit="×"
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ scale: v })}
                        />
                        <CompactSlider
                          id="l3d-px"
                          label="Смещение X"
                          value={activeObject.posX}
                          min={-2.8}
                          max={2.8}
                          step={0.05}
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ posX: v })}
                        />
                        <CompactSlider
                          id="l3d-py"
                          label="Смещение Y"
                          value={activeObject.posY}
                          min={-2.8}
                          max={2.8}
                          step={0.05}
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ posY: v })}
                        />
                        <CompactSlider
                          id="l3d-pz"
                          label="Смещение Z (глубина)"
                          value={activeObject.posZ}
                          min={-2.8}
                          max={2.8}
                          step={0.05}
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ posZ: v })}
                        />
                        <CompactSlider
                          id="l3d-rx"
                          label="Поворот X"
                          value={activeObject.rotX}
                          min={-180}
                          max={180}
                          unit="°"
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ rotX: v })}
                        />
                        <CompactSlider
                          id="l3d-ry"
                          label="Поворот Y"
                          value={activeObject.rotY}
                          min={-180}
                          max={180}
                          unit="°"
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ rotY: v })}
                        />
                        <CompactSlider
                          id="l3d-rz"
                          label="Поворот Z"
                          value={activeObject.rotZ}
                          min={-180}
                          max={180}
                          unit="°"
                          onDragStart={pushHistory}
                          onChange={(v) => patchActiveObject({ rotZ: v })}
                        />
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-[var(--cs-text-muted)]">
                      Нет активного объекта для трансформации.
                    </p>
                  )}
                </div>
              )}

              {/* TAB: LIGHT */}
              {activeTab === 'light' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
                    {lightList.map((lp) => {
                      const isLast = lp.id === 'obsidianGold';
                      return (
                        <button
                          key={lp.id}
                          type="button"
                          onClick={() =>
                            patchSceneState({ lightPreset: lp.id as LiquidLightPresetId }, true)
                          }
                          className={`min-h-[36px] px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors min-w-0 ${
                            isLast ? 'col-span-2 sm:col-span-1' : ''
                          } ${
                            sceneState.lightPreset === lp.id
                              ? 'border-violet-500 bg-violet-600/12 dark:bg-violet-600/25 text-violet-700 dark:text-white'
                              : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
                          }`}
                        >
                          <Sun className="w-3 h-3 shrink-0" />
                          <span className="whitespace-nowrap">{lp.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <CompactSlider
                      id="l3d-light-angle"
                      label="Угол освещения"
                      value={sceneState.lightAngle}
                      min={0}
                      max={360}
                      unit="°"
                      onDragStart={pushHistory}
                      onChange={(v) => patchSceneState({ lightAngle: v })}
                    />
                    <CompactSlider
                      id="l3d-light-int"
                      label="Яркость ламп"
                      value={sceneState.lightIntensity}
                      min={0.2}
                      max={3.0}
                      step={0.05}
                      unit="×"
                      onDragStart={pushHistory}
                      onChange={(v) => patchSceneState({ lightIntensity: v })}
                    />
                  </div>
                </div>
              )}

              {/* TAB: PRESETS */}
              {activeTab === 'presets' && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      data-testid="liquid3d-preset-input"
                      value={newPresetName}
                      maxLength={48}
                      placeholder="Название композиции..."
                      onChange={(e) => setNewPresetName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSavePreset();
                      }}
                      className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-xs text-[var(--cs-text)] placeholder:text-[var(--cs-text-muted)]/60 outline-none focus:border-violet-500"
                    />
                    <button
                      type="button"
                      data-testid="liquid3d-preset-save"
                      onClick={handleSavePreset}
                      disabled={objects.length === 0}
                      className="min-h-[36px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>Сохранить</span>
                    </button>
                  </div>

                  {presets.length === 0 ? (
                    <p className="text-[11px] text-[var(--cs-text-muted)] py-2 text-center">
                      Сохранённых пресетов пока нет. Они хранятся локально на устройстве (офлайн).
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {presets.map((preset) => {
                        const isRenaming = renamingPresetId === preset.id;
                        return (
                          <div
                            key={preset.id}
                            data-testid="liquid3d-preset-item"
                            className="flex items-center gap-1.5 p-2 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)]"
                          >
                            {isRenaming ? (
                              <div className="flex-1 flex items-center gap-1 min-w-0">
                                <input
                                  type="text"
                                  value={renamingPresetValue}
                                  maxLength={48}
                                  autoFocus
                                  onChange={(e) => setRenamingPresetValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitPresetRename();
                                    if (e.key === 'Escape') setRenamingPresetId(null);
                                  }}
                                  className="flex-1 min-w-0 h-7 px-2 rounded border border-violet-500 bg-[var(--cs-surface)] text-xs text-[var(--cs-text)] outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={commitPresetRename}
                                  className="h-7 w-7 rounded bg-violet-600 text-white inline-flex items-center justify-center shrink-0"
                                  aria-label="Сохранить название пресета"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingPresetId(null)}
                                  className="h-7 w-7 rounded border border-[var(--cs-border)] text-[var(--cs-text-muted)] inline-flex items-center justify-center shrink-0"
                                  aria-label="Отменить переименование пресета"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleLoadPreset(preset)}
                                  className="flex-1 min-w-0 text-left"
                                >
                                  <div className="text-xs font-semibold text-[var(--cs-text)] truncate">
                                    {preset.name}
                                  </div>
                                  <div className="text-[10px] text-[var(--cs-text-muted)] tabular-nums">
                                    Слоёв: {preset.objects.length} · {LIGHT_PRESETS[preset.lightPreset].label}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleLoadPreset(preset)}
                                  className="h-7 px-2 rounded-md bg-violet-600/12 dark:bg-violet-600/25 text-violet-700 dark:text-violet-200 text-[11px] font-semibold hover:bg-violet-600 hover:text-white transition-colors shrink-0"
                                >
                                  Открыть
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingPresetId(preset.id);
                                    setRenamingPresetValue(preset.name);
                                  }}
                                  className="h-7 w-7 rounded hover:bg-[var(--cs-surface-hover)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] inline-flex items-center justify-center shrink-0"
                                  title="Переименовать"
                                  aria-label={`Переименовать пресет ${preset.name}`}
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDuplicatePreset(preset.id)}
                                  className="h-7 w-7 rounded hover:bg-[var(--cs-surface-hover)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] inline-flex items-center justify-center shrink-0"
                                  title="Дублировать"
                                  aria-label={`Дублировать пресет ${preset.name}`}
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePreset(preset.id)}
                                  className="h-7 w-7 rounded hover:bg-[var(--cs-danger-soft)] text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)] inline-flex items-center justify-center shrink-0"
                                  title="Удалить"
                                  aria-label={`Удалить пресет ${preset.name}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: QUALITY / PERF */}
              {activeTab === 'perf' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    {qualityList.map((q) => {
                      const lim = OBJECT_LIMITS_BY_QUALITY[q.id];
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => patchSceneState({ quality: q.id as QualityTier })}
                          className={`min-h-[40px] px-2 py-1 rounded-lg border text-center transition-colors ${
                            sceneState.quality === q.id
                              ? 'border-violet-500 bg-violet-600/12 dark:bg-violet-600/25 text-violet-700 dark:text-white'
                              : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
                          }`}
                        >
                          <div className="text-[11px] font-semibold">{q.label}</div>
                          <div className="text-[9px] opacity-75 tabular-nums">
                            до {lim.hardMax} слоёв
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div
                    data-testid="liquid3d-stats"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] p-2.5 text-[11px]"
                  >
                    <div className="space-y-0.5 text-[var(--cs-text-muted)] tabular-nums min-w-0">
                      <div>
                        API: <strong className="text-[var(--cs-text)]">{caps?.version ?? '—'}</strong> · DPR:{' '}
                        <strong className="text-[var(--cs-text)]">{stats?.dpr ?? '—'}</strong> · LOD:{' '}
                        <strong className="text-[var(--cs-text)]">
                          {stats ? lodLabel(stats.effectiveLod) : '—'}
                        </strong>
                      </div>
                      <div>
                        Слоёв: <strong className="text-[var(--cs-text)]">{stats?.visibleCount ?? visibleCount}/{stats?.objectCount ?? objects.length}</strong> · Полигонов:{' '}
                        <strong className="text-[var(--cs-text)]">{stats?.triangles ?? '—'}</strong> · Draw calls:{' '}
                        <strong className="text-[var(--cs-text)]">{stats?.drawCalls ?? '—'}</strong>
                      </div>
                      <div>
                        Кэш геом./мат.:{' '}
                        <strong className="text-[var(--cs-text)]">
                          {stats ? `${stats.cachedGeos}/${stats.cachedMats}` : '—'}
                        </strong>{' '}
                        · GPU геом.:{' '}
                        <strong className="text-[var(--cs-text)]">{stats?.geometries ?? '—'}</strong> · Кадр:{' '}
                        <strong className="text-[var(--cs-text)]">
                          {stats ? `${stats.frameMs} мс (${stats.liveFps} FPS)` : '—'}
                        </strong>
                      </div>
                      <div className="text-[var(--cs-text-muted)] truncate max-w-[260px] sm:max-w-[480px]">
                        GPU: {caps?.rendererName ?? '—'}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="liquid3d-bench-btn"
                      onClick={handleBenchmark}
                      disabled={benchRunning || !caps?.supported}
                      className="min-h-[36px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Gauge className="w-3.5 h-3.5" />
                      <span>{benchRunning ? 'Тест...' : 'Замерить FPS'}</span>
                    </button>
                  </div>

                  {benchResult && (
                    <div
                      data-testid="liquid3d-bench-result"
                      className="rounded-lg border border-violet-500/40 bg-violet-50 dark:bg-violet-950/30 p-2.5 text-xs text-[var(--cs-text)] tabular-nums flex flex-wrap gap-x-4 gap-y-1"
                    >
                      <span>Кадров: <strong>{benchResult.samples}</strong></span>
                      <span>Сред. FPS: <strong>{benchResult.avgFps}</strong></span>
                      <span>Мин. FPS: <strong>{benchResult.minFps}</strong></span>
                      <span>Сред. кадр: <strong>{benchResult.avgMs} мс</strong></span>
                      <span>P95: <strong>{benchResult.p95Ms} мс</strong></span>
                      <span>Оценка: <strong>{ratingLabel(benchResult.rating)}</strong></span>
                    </div>
                  )}
                </div>
              )}

              {/* TAB: EXPORT */}
              {activeTab === 'export' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-[var(--cs-text-muted)]">
                      Разрешение PNG
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {([1000, 2000] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setExportSize(sz)}
                          className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                            exportSize === sz
                              ? 'border-violet-500 bg-violet-600/12 dark:bg-violet-600/25 text-violet-700 dark:text-white'
                              : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
                          }`}
                        >
                          {sz}×{sz} px
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {onApplyToCover && (
                      <button
                        type="button"
                        onClick={() => void handleApply(exportSize)}
                        disabled={!canApplyToCover}
                        className="min-h-[42px] px-3 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <ImagePlus className="w-4 h-4 shrink-0" />
                        <span>{isApplying ? 'Применяю…' : 'Использовать в обложке'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleExport(exportSize)}
                      disabled={!canRender || visibleCount === 0}
                      className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40 ${
                        onApplyToCover
                          ? 'border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-[var(--cs-text)]'
                          : 'bg-violet-600 hover:bg-violet-500 text-white sm:col-span-2'
                      }`}
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>Экспортировать PNG</span>
                    </button>
                  </div>

                  {onApplyToCover ? (
                    <p className="text-[11px] leading-relaxed text-[var(--cs-text-muted)]">
                      {targetCoverLabel
                        ? `Экспортируется вся видимая композиция (${visibleCount} сл.) в PNG с прозрачным фоном (альфа-канал). Она добавится отдельным слоем поверх фона «${targetCoverLabel}».`
                        : 'Экспортируется PNG с прозрачным фоном. Нет выбранной карточки — сначала создайте обложку или сохраните PNG отдельно.'}
                    </p>
                  ) : (
                    <p className="text-[11px] leading-relaxed text-[var(--cs-text-muted)]">
                      PNG сохраняется с прозрачным фоном (альфа-канал); фон редактора используется только для предпросмотра.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

export default LiquidArt3DPrototype;

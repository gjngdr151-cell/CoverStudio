import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Download,
  ChevronDown,
  Grid,
  ImagePlus,
  Monitor,
  Plus,
  Redo2,
  Sparkles,
  Sun,
  Moon,
  Undo2,
  X,
} from 'lucide-react';
import { CoverCard } from './components/CoverCard';
import {
  COVER_MOBILE_SHEET_TITLES,
  COVER_SIDEBAR_TABS,
  CoverSidebar,
} from './components/CoverSidebar';
import { GridPreviewModal } from './components/GridPreviewModal';
import { PinnedCoverPreview } from './components/PinnedCoverPreview';
import { PromptDialog } from './components/PromptDialog';
import { ToastContainer } from './components/ToastContainer';

let iconEditorPromise: Promise<{
  default: typeof import('./components/IconEditor').IconEditor;
}> | null = null;
const loadIconEditor = () =>
  (iconEditorPromise ??= import('./components/IconEditor').then((m) => ({
    default: m.IconEditor,
  })));

let dockEditorPromise: Promise<{
  default: typeof import('./components/DockEditor').DockEditor;
}> | null = null;
const loadDockEditor = () =>
  (dockEditorPromise ??= import('./components/DockEditor').then((m) => ({
    default: m.DockEditor,
  })));

function preloadStudioMode(mode: 'covers' | 'icons' | 'dock'): void {
  if (mode === 'icons') {
    void loadIconEditor();
  } else if (mode === 'dock') {
    void loadDockEditor();
  }
}

const IconEditor = lazy(loadIconEditor);
const DockEditor = lazy(loadDockEditor);
const LiquidArt3DPrototype = lazy(() => import('./components/LiquidArt3DPrototype'));

function EditorModeSkeleton({ mode }: { mode: 'icons' | 'dock' }) {
  return (
    <div
      role="status"
      aria-label={mode === 'icons' ? 'Подготовка редактора иконок' : 'Подготовка редактора док-бара'}
      className="flex flex-col lg:flex-row lg:items-start gap-6"
    >
      <div className="flex-1 min-w-0 space-y-4">
        <div className="h-7 w-44 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] p-5 sm:p-10 flex flex-col items-center justify-center gap-5 min-h-[320px] sm:min-h-[380px]">
          {mode === 'icons' ? (
            <div className="w-[220px] sm:w-[280px] aspect-square rounded-[26%] bg-zinc-200/75 dark:bg-zinc-800/75 animate-pulse" />
          ) : (
            <>
              <div className="w-[116px] h-[116px] rounded-[26%] bg-zinc-200/75 dark:bg-zinc-800/75 animate-pulse" />
              <div className="w-full max-w-[520px] h-[72px] sm:h-[96px] rounded-[28px] bg-zinc-200/75 dark:bg-zinc-800/75 animate-pulse" />
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="h-[38px] w-28 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
          <div className="h-[38px] w-32 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
          <div className="h-[38px] w-24 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
        </div>
      </div>
      <div className="hidden lg:block w-[368px] xl:w-[392px] shrink-0 rounded-2xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#14161c] p-4 space-y-4 min-h-[420px]">
        <div className="grid grid-cols-4 gap-1.5">
          <div className="h-9 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
          <div className="h-9 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
          <div className="h-9 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
          <div className="h-9 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
        </div>
        <div className="h-24 rounded-xl bg-zinc-200/60 dark:bg-zinc-800/60 animate-pulse" />
        <div className="h-32 rounded-xl bg-zinc-200/60 dark:bg-zinc-800/60 animate-pulse" />
      </div>
    </div>
  );
}
import type {
  CoverItem,
  CoverSettings,
  CustomFontData,
  ExportOptions,
  FavoriteGradient,
  HistoryHandler,
  HistoryStatus,
  PhotoAdjustments,
  ReferenceGradientConfig,
  SidebarTabId,
  StudioMode,
} from './types/studio';
import { extractPaletteFromImage, generateGradientImage } from './utils/color';
import { exportCoverDataUrl } from './utils/coverRenderer';
import { collectRevocableBlobUrls, hasUncommittedCoverText } from './utils/coverHistoryHelpers';
import { cloneLiquidLayerEffects } from './utils/liquidLayerEffects';
import {
  type ThemePreference,
  applyDocumentTheme,
  detectSystemDarkTheme,
  getThemeButtonMeta,
  nextThemePreference,
  parseThemePreference,
  resolveIsDarkTheme,
  subscribeSystemTheme,
  syncAndroidThemeBridge,
} from './utils/theme';
import {
  DEFAULT_COVER_SETTINGS,
  DEFAULT_EXPORT_OPTIONS,
  DEFAULT_PHOTO_ADJUSTMENTS,
  FAVORITE_BACKGROUND_SETTING_KEYS,
  STARTER_SUBTITLES,
  STARTER_TITLES,
  applyBackgroundPatchToSettings,
  applyPhotoPatch,
  cloneCoverOverrides,
  cloneReferenceGradient,
  decodePresetCode,
  extractFavoriteBackgroundPatch,
  mergeSettings,
  reconcileClassicReferenceOverride,
  resolveInspectorLiveGradient,
  sanitizeSettings,
  stripOverrideKeys,
} from './utils/presets';
import {
  LEGACY_PRESET_KEY,
  MAX_COVERS,
  PRESET_STORAGE_KEY,
  THEME_MODE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  canAddCover,
  createCoalescedSaveRunner,
  hydrateProjectPayload,
  isQuotaExceededError,
  loadFavorites,
  loadImageFile,
  loadWorkspaceFromIndexedDb,
  planCoverPhotoAddition,
  readStorage,
  registerCustomFontFace,
  removeStorage,
  saveFavorites,
  saveWorkspaceToIndexedDb,
  serializeProjectJson,
  writeStorage,
  type CoalescedSaveRunner,
} from './utils/storage';
import { useEscapeKey, useToasts } from './utils/uiConstants';
import {
  createZipBlob,
  dataUrlToBytes,
  sanitizeFilename,
  triggerBlobDownload,
  triggerDataUrlDownload,
} from './utils/zip';

const MAX_HISTORY = 60;
const MAX_JSON_SIZE = 100 * 1024 * 1024;

function makeId(prefix = 'cover'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadInitialSettings(): CoverSettings {
  try {
    const raw = readStorage(PRESET_STORAGE_KEY) ?? readStorage(LEGACY_PRESET_KEY);
    if (raw) {
      return sanitizeSettings(JSON.parse(raw), DEFAULT_COVER_SETTINGS);
    }
  } catch {
    // ignore storage errors
  }
  return sanitizeSettings(null, DEFAULT_COVER_SETTINGS);
}

function cloneCoverItems(list: CoverItem[]): CoverItem[] {
  return list.map((item) => ({
    ...item,
    extractedPalette: item.extractedPalette ? [...item.extractedPalette] : null,
    referenceGradientConfig: cloneReferenceGradient(item.referenceGradientConfig),
    overrides: cloneCoverOverrides(item.overrides),
    liquidLayer: item.liquidLayer
      ? {
          ...item.liquidLayer,
          effects: cloneLiquidLayerEffects(item.liquidLayer.effects),
        }
      : null,
  }));
}

function cloneCoverSettings(s: CoverSettings): CoverSettings {
  return {
    ...s,
    referenceGradient: {
      ...s.referenceGradient,
      colors: [...s.referenceGradient.colors] as [string, string, string],
    },
    photo: { ...s.photo },
  };
}

export default function App() {
  // Slider focus mode: hide every control except the active range input and
  // explicitly preserved live previews. Ancestor shells stay only as invisible
  // layout paths, so no menu surface can blur or tint the workspace.
  useEffect(() => {
    let activeSlider: HTMLInputElement | null = null;
    const touched = new Set<HTMLElement>();

    const addClass = (element: HTMLElement, className: string) => {
      if (!element.classList.contains(className)) {
        element.classList.add(className);
        touched.add(element);
      }
    };

    const clearSliderFocus = () => {
      touched.forEach((element) => {
        element.classList.remove('cs-slider-focus-active', 'cs-slider-focus-header');
      });
      touched.clear();
      activeSlider = null;
      document.body.classList.remove('cs-slider-active');
    };

    const focusSlider = (target: EventTarget | null) => {
      if (!(target instanceof HTMLInputElement) || target.type !== 'range') return;
      if (activeSlider === target) return;

      clearSliderFocus();
      activeSlider = target;

      // Mark ONLY the active range input and its label row — never mutate
      // ancestor chains or hide the workspace/panel (eliminates WebView flicker).
      addClass(target, 'cs-slider-focus-active');
      const sliderHeader = target
        .closest<HTMLElement>('[data-cs-slider-group]')
        ?.querySelector<HTMLElement>('[data-cs-slider-header]');
      if (sliderHeader) {
        addClass(sliderHeader, 'cs-slider-focus-header');
      }
      document.body.classList.add('cs-slider-active');
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') {
        focusSlider(event.target);
      }
    };
    const onTouchSliderFocusStart = (event: Event) => {
      const detail = (event as CustomEvent<{ target?: EventTarget | null }>).detail;
      focusSlider(detail?.target ?? null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.startsWith('Arrow') ||
        event.key === 'Home' ||
        event.key === 'End' ||
        event.key === 'PageUp' ||
        event.key === 'PageDown'
      ) {
        focusSlider(event.target);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (activeSlider && event.target === activeSlider) clearSliderFocus();
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('cs-slider-focus-start', onTouchSliderFocusStart);
    document.addEventListener('cs-slider-focus-end', clearSliderFocus);
    document.addEventListener('pointerup', clearSliderFocus, true);
    document.addEventListener('pointercancel', clearSliderFocus, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', clearSliderFocus);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('cs-slider-focus-start', onTouchSliderFocusStart);
      document.removeEventListener('cs-slider-focus-end', clearSliderFocus);
      document.removeEventListener('pointerup', clearSliderFocus, true);
      document.removeEventListener('pointercancel', clearSliderFocus, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', clearSliderFocus);
      clearSliderFocus();
    };
  }, []);
  const { toasts, pushToast, dismissToast, clearToasts } = useToasts();

  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    parseThemePreference(readStorage(THEME_MODE_STORAGE_KEY))
  );
  const [systemIsDark, setSystemIsDark] = useState<boolean>(() => detectSystemDarkTheme());
  const isDark = resolveIsDarkTheme(themePreference, systemIsDark);
  const themeMountedRef = useRef(false);
  const themeButtonMeta = useMemo(
    () => getThemeButtonMeta(themePreference, isDark),
    [themePreference, isDark]
  );
  const handleCycleTheme = useCallback(() => {
    setThemePreference((prev) => nextThemePreference(prev, systemIsDark));
  }, [systemIsDark]);

  const [studioMode, setStudioMode] = useState<StudioMode>('covers');
  const [visitedModes, setVisitedModes] = useState<{ icons: boolean; dock: boolean }>({
    icons: false,
    dock: false,
  });
  const [iconExportSize, setIconExportSize] = useState(500);

  // Gentle sequential idle preload of editor chunks AFTER initial paint (never parallel, never 3D).
  useEffect(() => {
    let cancelled = false;
    let t1: number | undefined;
    let t2: number | undefined;
    let idleId: number | undefined;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const scheduleIdle = (fn: () => void, delayMs: number) => {
      return window.setTimeout(() => {
        if (cancelled) return;
        if (typeof win.requestIdleCallback === 'function') {
          idleId = win.requestIdleCallback(() => {
            if (!cancelled) fn();
          }, { timeout: 2000 });
        } else {
          fn();
        }
      }, delayMs);
    };
    t1 = scheduleIdle(() => {
      void loadIconEditor()
        .catch(() => {})
        .finally(() => {
          if (cancelled) return;
          t2 = scheduleIdle(() => {
            void loadDockEditor().catch(() => {});
          }, 900);
        });
    }, 1400);
    return () => {
      cancelled = true;
      if (t1 !== undefined) window.clearTimeout(t1);
      if (t2 !== undefined) window.clearTimeout(t2);
      if (idleId !== undefined && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
    };
  }, []);

  const [iconHistoryStatus, setIconHistoryStatus] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
  });
  const [dockHistoryStatus, setDockHistoryStatus] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
  });

  const iconDownloadRef = useRef<(() => void) | null>(null);
  const iconHistoryRef = useRef<HistoryHandler | null>(null);
  const dockDownloadRef = useRef<(() => void) | null>(null);
  const dockHistoryRef = useRef<HistoryHandler | null>(null);

  const registerIconDownload = useCallback((fn: (() => void) | null) => {
    iconDownloadRef.current = fn;
  }, []);
  const registerIconHistory = useCallback((h: HistoryHandler | null) => {
    iconHistoryRef.current = h;
  }, []);
  const registerDockDownload = useCallback((fn: (() => void) | null) => {
    dockDownloadRef.current = fn;
  }, []);
  const registerDockHistory = useCallback((h: HistoryHandler | null) => {
    dockHistoryRef.current = h;
  }, []);

  const [settings, setSettings] = useState<CoverSettings>(loadInitialSettings);
  const [items, setItems] = useState<CoverItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SidebarTabId>('covers');
  const [mobileSheetTab, setMobileSheetTab] = useState<SidebarTabId | null>(null);
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [exportOptions, setExportOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [favorites, setFavorites] = useState<FavoriteGradient[]>(loadFavorites);

  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string | null>(null);
  const [customLogoImg, setCustomLogoImg] = useState<HTMLImageElement | null>(null);
  const [customFont, setCustomFont] = useState<CustomFontData | null>(null);

  const [gridOpen, setGridOpen] = useState(false);
  const [liquid3DOpen, setLiquid3DOpen] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [autosaveLabel, setAutosaveLabel] = useState('Автосохранение включено');
  const [isHydrating, setIsHydrating] = useState(true);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dialogState, setDialogState] = useState<
    | { kind: 'none' }
    | { kind: 'saveFavorite'; defaultName: string }
    | { kind: 'resetPreset' }
  >({ kind: 'none' });

  const headerRef = useRef<HTMLElement | null>(null);
  const starterUploadRef = useRef<HTMLInputElement | null>(null);
  const lockedPaletteRef = useRef<number | null>(null);
  const lockedCompSeedRef = useRef<number | null>(null);
  const lastClassicSeedRef = useRef<number>(123456);
  const gradTaskRef = useRef(0);
  const hasUserMutatedRef = useRef(false);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const syncHeaderHeight = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--cs-header-h', `${h}px`);
      }
    };
    syncHeaderHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncHeaderHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', syncHeaderHeight);
    return () => window.removeEventListener('resize', syncHeaderHeight);
  }, [studioMode]);
  const autosaveTimerRef = useRef<number | null>(null);
  const isHydratingRef = useRef(true);
  const storageErrorNotifiedRef = useRef(false);
  const pushToastRef = useRef(pushToast);
  pushToastRef.current = pushToast;

  const settingsRef = useRef<CoverSettings>(settings);
  const itemsRef = useRef<CoverItem[]>(items);
  const customLogoRef = useRef<string | null>(customLogoDataUrl);
  const customFontRef = useRef<CustomFontData | null>(customFont);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(() => {
    customLogoRef.current = customLogoDataUrl;
  }, [customLogoDataUrl]);
  useEffect(() => {
    customFontRef.current = customFont;
  }, [customFont]);

  const saveRunnerRef = useRef<CoalescedSaveRunner | null>(null);
  if (!saveRunnerRef.current) {
    saveRunnerRef.current = createCoalescedSaveRunner({
      save: async () => {
        await saveWorkspaceToIndexedDb(
          settingsRef.current,
          itemsRef.current,
          customLogoRef.current,
          customFontRef.current
        );
      },
      onSuccess: () => {
        storageErrorNotifiedRef.current = false;
        setAutosaveLabel('Автоматически сохранено');
      },
      onError: (err) => {
        const quota = isQuotaExceededError(err);
        setAutosaveLabel(
          quota
            ? 'Недостаточно места на устройстве — сохраните JSON'
            : 'Автосохранение недоступно — используйте экспорт JSON'
        );
        if (!storageErrorNotifiedRef.current) {
          storageErrorNotifiedRef.current = true;
          pushToastRef.current(
            quota
              ? 'Недостаточно места в хранилище устройства — скачайте проект в JSON'
              : 'Автосохранение недоступно — скачайте резервную копию в JSON',
            'error'
          );
        }
      },
    });
  }

  const coversHistoryRef = useRef<{ settings: CoverSettings; items: CoverItem[] }[]>([]);
  const coversHistIdxRef = useRef(-1);
  const isUndoingCoversRef = useRef(false);
  const [coversHistStatus, setCoversHistStatus] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
  });

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      setShowScrollTop(y > 240);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    return subscribeSystemTheme((nextDark) => {
      setSystemIsDark(nextDark);
    });
  }, []);

  useEffect(() => {
    const animate = themeMountedRef.current;
    themeMountedRef.current = true;
    applyDocumentTheme(isDark, animate);
    writeStorage(THEME_MODE_STORAGE_KEY, themePreference);
    writeStorage(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    syncAndroidThemeBridge(themePreference, isDark);
  }, [isDark, themePreference]);

  useEffect(() => {
    if (!helpOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [helpOpen]);

  useEffect(() => {
    if (!customLogoDataUrl) {
      setCustomLogoImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setCustomLogoImg(img);
    img.onerror = () => setCustomLogoImg(null);
    img.src = customLogoDataUrl;
  }, [customLogoDataUrl]);

  const pushCoversHistory = useCallback(
    (nextSettings: CoverSettings, nextItems: CoverItem[]) => {
      if (isUndoingCoversRef.current) return;
      const snap = {
        settings: cloneCoverSettings(nextSettings),
        items: cloneCoverItems(nextItems),
      };
      const prevStack = coversHistoryRef.current;
      const trimmed = prevStack.slice(coversHistIdxRef.current + 1);
      const nextStack = prevStack.slice(0, coversHistIdxRef.current + 1);
      nextStack.push(snap);
      const shifted: { settings: CoverSettings; items: CoverItem[] }[] = [];
      if (nextStack.length > MAX_HISTORY) {
        const drop = nextStack.shift();
        if (drop) shifted.push(drop);
      }
      coversHistoryRef.current = nextStack;
      coversHistIdxRef.current = nextStack.length - 1;
      setCoversHistStatus({
        canUndo: coversHistIdxRef.current > 0,
        canRedo: false,
      });
      const droppedLists = [...trimmed, ...shifted].map((s) => s.items);
      if (droppedLists.length) {
        const toRevoke = collectRevocableBlobUrls(
          droppedLists,
          nextStack.map((s) => s.items),
          nextItems
        );
        for (const u of toRevoke) URL.revokeObjectURL(u);
      }
    },
    []
  );

  const syncCoversHistoryStatusForText = useCallback(() => {
    const head = coversHistoryRef.current[coversHistIdxRef.current];
    const pendingText = Boolean(head && hasUncommittedCoverText(head.items, itemsRef.current));
    const canUndo = coversHistIdxRef.current > 0 || pendingText;
    const canRedo = pendingText ? false : coversHistIdxRef.current < coversHistoryRef.current.length - 1;
    setCoversHistStatus((prev) =>
      prev.canUndo === canUndo && prev.canRedo === canRedo ? prev : { canUndo, canRedo }
    );
  }, []);

  const commitCoverTextIfChanged = useCallback(
    (onlyId?: string) => {
      if (isUndoingCoversRef.current) return;
      const head = coversHistoryRef.current[coversHistIdxRef.current];
      if (!head) return;
      if (hasUncommittedCoverText(head.items, itemsRef.current, onlyId)) {
        pushCoversHistory(settingsRef.current, itemsRef.current);
      } else {
        syncCoversHistoryStatusForText();
      }
    },
    [pushCoversHistory, syncCoversHistoryStatusForText]
  );

  const markMutated = useCallback(() => {
    hasUserMutatedRef.current = true;
    saveRunnerRef.current?.markDirty();
    setAutosaveLabel((prev) =>
      prev === 'Есть несохранённые правки' ? prev : 'Есть несохранённые правки'
    );
  }, []);

  const flushCoverAutosave = useCallback((): Promise<boolean> => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (isHydratingRef.current && !hasUserMutatedRef.current) {
      return Promise.resolve(true);
    }
    return saveRunnerRef.current ? saveRunnerRef.current.flush() : Promise.resolve(true);
  }, []);

  // Restore the saved workspace; a fresh install starts with an empty cover list
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const stored = await loadWorkspaceFromIndexedDb();
        if (!alive || hasUserMutatedRef.current) return;
        if (stored && typeof stored === 'object') {
          const payload = await hydrateProjectPayload(stored);
          if (!alive || hasUserMutatedRef.current) return;
          const restoredItems = payload.items.filter(
            (item) => !/^starter_[012]_(soft|liquid|bluePulse)$/.test(item.id)
          );
          settingsRef.current = payload.settings;
          itemsRef.current = restoredItems;
          customLogoRef.current = payload.customLogoDataUrl;
          setSettings(payload.settings);
          setItems(restoredItems);
          setSelectedId(restoredItems[0]?.id ?? null);
          setCustomLogoDataUrl(payload.customLogoDataUrl);
          if (payload.customFont) {
            await registerCustomFontFace(payload.customFont);
            if (!alive || hasUserMutatedRef.current) return;
            customFontRef.current = payload.customFont;
            setCustomFont(payload.customFont);
          } else {
            customFontRef.current = null;
          }
          pushCoversHistory(payload.settings, restoredItems);
          saveRunnerRef.current?.markSynced();
          setAutosaveLabel(
            restoredItems.length > MAX_COVERS
              ? `Восстановлен проект (${restoredItems.length} из ${MAX_COVERS})`
              : 'Восстановлен последний проект'
          );
          if (restoredItems.length > MAX_COVERS) {
            pushToast(
              `В проекте ${restoredItems.length} обложек (лимит — ${MAX_COVERS}). Все обложки сохранены, добавление заблокировано до удаления лишних.`,
              'info'
            );
          }
          return;
        }

        const base = loadInitialSettings();
        settingsRef.current = base;
        itemsRef.current = [];
        customLogoRef.current = null;
        customFontRef.current = null;
        setItems([]);
        setSelectedId(null);
        pushCoversHistory(base, []);
        saveRunnerRef.current?.markSynced();
      } catch {
        // fallback cleanly
      } finally {
        if (alive) {
          isHydratingRef.current = false;
          setIsHydrating(false);
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [pushCoversHistory, pushToast]);

  // Debounced autosave to IndexedDB
  useEffect(() => {
    if (isHydrating || !saveRunnerRef.current?.hasPending()) return;
    if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void saveRunnerRef.current?.flush();
    }, 800);
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [isHydrating, settings, items, customLogoDataUrl, customFont]);

  // Flush pending cover changes immediately when backgrounding, switching browser tabs, or closing
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushCoverAutosave();
      }
    };
    const onPageHide = () => {
      void flushCoverAutosave();
    };
    const onBeforeUnload = () => {
      void flushCoverAutosave();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
      void flushCoverAutosave();
    };
  }, [flushCoverAutosave]);

  // Keep selectedId valid
  useEffect(() => {
    if (!items.length) {
      if (selectedId !== null) setSelectedId(null);
      if (scope === 'selected') setScope('all');
      return;
    }
    if (!items.some((item) => item.id === selectedId)) {
      setSelectedId(items[0].id);
    }
  }, [items, selectedId, scope]);

  const selectedIndex = useMemo(() => {
    const idx = items.findIndex((i) => i.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [items, selectedId]);

  const selectedCover = items[selectedIndex] ?? null;

  const getEffectiveSettings = useCallback(
    (item: CoverItem) => mergeSettings(settings, item.overrides),
    [settings]
  );

  const activeInspectorSettings = useMemo(
    () => (scope === 'selected' && selectedCover ? mergeSettings(settings, selectedCover.overrides) : settings),
    [scope, selectedCover, settings]
  );

  const undoCovers = useCallback(() => {
    commitCoverTextIfChanged();
    if (coversHistIdxRef.current <= 0) return;
    isUndoingCoversRef.current = true;
    coversHistIdxRef.current -= 1;
    const snap = coversHistoryRef.current[coversHistIdxRef.current];
    const restoredSettings = cloneCoverSettings(snap.settings);
    const restoredItems = cloneCoverItems(snap.items);
    settingsRef.current = restoredSettings;
    itemsRef.current = restoredItems;
    setSettings(restoredSettings);
    setItems(restoredItems);
    setCoversHistStatus({
      canUndo: coversHistIdxRef.current > 0,
      canRedo: coversHistIdxRef.current < coversHistoryRef.current.length - 1,
    });
    markMutated();
    requestAnimationFrame(() => {
      isUndoingCoversRef.current = false;
    });
  }, [commitCoverTextIfChanged, markMutated]);

  const redoCovers = useCallback(() => {
    if (coversHistIdxRef.current >= coversHistoryRef.current.length - 1) return;
    isUndoingCoversRef.current = true;
    coversHistIdxRef.current += 1;
    const snap = coversHistoryRef.current[coversHistIdxRef.current];
    const restoredSettings = cloneCoverSettings(snap.settings);
    const restoredItems = cloneCoverItems(snap.items);
    settingsRef.current = restoredSettings;
    itemsRef.current = restoredItems;
    setSettings(restoredSettings);
    setItems(restoredItems);
    setCoversHistStatus({
      canUndo: coversHistIdxRef.current > 0,
      canRedo: coversHistIdxRef.current < coversHistoryRef.current.length - 1,
    });
    markMutated();
    requestAnimationFrame(() => {
      isUndoingCoversRef.current = false;
    });
  }, [markMutated]);

  useEscapeKey(Boolean(mobileSheetTab), () => setMobileSheetTab(null));

  // Global keyboard shortcuts (Cmd/Ctrl + Z / Y)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && (k === 'z' || k === 'y')) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        const isRedo = k === 'y' || e.shiftKey;
        if (studioMode === 'icons') {
          isRedo ? iconHistoryRef.current?.redo() : iconHistoryRef.current?.undo();
        } else if (studioMode === 'dock') {
          isRedo ? dockHistoryRef.current?.redo() : dockHistoryRef.current?.undo();
        } else {
          isRedo ? redoCovers() : undoCovers();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studioMode, undoCovers, redoCovers]);

  const regenerateClassicCovers = useCallback(
    async (
      nextSettings: CoverSettings,
      onlyId: string | null,
      glowOnly = false,
      switchAllLive = false,
      baseItems?: CoverItem[],
      baseChanged = false
    ) => {
      const taskId = ++gradTaskRef.current;
      if (!nextSettings.lockPalette) lockedPaletteRef.current = null;
      if (!nextSettings.lockComposition) lockedCompSeedRef.current = null;

      const sourceItems = baseItems ?? itemsRef.current;
      let changedAny = false;
      const updated = await Promise.all(
        sourceItems.map(async (item) => {
          const skipLive =
            item.referenceGradient && (glowOnly || (!onlyId && !switchAllLive));
          if ((onlyId && item.id !== onlyId) || item.isPhoto || skipLive) {
            return item;
          }
          changedAny = true;
          const seed =
            glowOnly && item.classicSeed
              ? item.classicSeed
              : nextSettings.lockComposition
                ? (lockedCompSeedRef.current ??
                  (lockedCompSeedRef.current = Math.floor(Math.random() * 2147483646) + 1))
                : Math.floor(Math.random() * 2147483646) + 1;

          const { img, seed: usedSeed, paletteIndex } = await generateGradientImage({
            settings: nextSettings,
            referenceConfig: null,
            seed,
            paletteIndex: nextSettings.lockPalette ? lockedPaletteRef.current : null,
          });
          if (nextSettings.lockPalette) lockedPaletteRef.current = paletteIndex;
          lastClassicSeedRef.current = usedSeed;
          return {
            ...item,
            img,
            isPhoto: false,
            referenceGradient: false,
            referenceGradientConfig: null,
            classicSeed: usedSeed,
            extractedPalette: extractPaletteFromImage(img),
          };
        })
      );

      if (taskId === gradTaskRef.current) {
        const finalItems = changedAny ? updated : sourceItems;
        if (changedAny || baseChanged) {
          itemsRef.current = finalItems;
          markMutated();
          setItems(finalItems);
        }
        pushCoversHistory(settingsRef.current, finalItems);
      }
    },
    [markMutated, pushCoversHistory]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<CoverSettings>, regenerateGradient = false) => {
      markMutated();
      const curSettings = settingsRef.current;
      const curItems = itemsRef.current;
      const isGlowOnly =
        regenerateGradient && Object.keys(patch).length === 1 && 'glowIntensity' in patch;
      const explicitClassic = patch.referenceGradient?.style === 'classic';
      if (scope === 'selected' && selectedCover) {
        const nextItems = curItems.map((item) => {
          if (item.id !== selectedCover.id) return item;
          const mergedOverrides: CoverItem['overrides'] = {
            ...item.overrides,
            ...patch,
          };
          const nextOverrides = explicitClassic
            ? reconcileClassicReferenceOverride(mergedOverrides, curSettings)
            : mergedOverrides;
          return { ...item, overrides: nextOverrides };
        });
        itemsRef.current = nextItems;
        setItems(nextItems);
        if (regenerateGradient) {
          const updatedTarget = nextItems.find((item) => item.id === selectedCover.id);
          const eff = mergeSettings(curSettings, updatedTarget?.overrides);
          void regenerateClassicCovers(eff, selectedCover.id, isGlowOnly, false, nextItems, true);
        } else {
          pushCoversHistory(curSettings, nextItems);
        }
        return;
      }

      const nextSettings = applyBackgroundPatchToSettings(curSettings, patch);
      settingsRef.current = nextSettings;
      setSettings(nextSettings);

      const patchKeys = Object.keys(patch);
      let cleanedChanged = false;
      const cleanedItems = curItems.map((item) => {
        const stripped = stripOverrideKeys(item.overrides, patchKeys);
        if (stripped === item.overrides) return item;
        cleanedChanged = true;
        return { ...item, overrides: stripped };
      });

      if (regenerateGradient) {
        if (cleanedChanged) {
          itemsRef.current = cleanedItems;
        }
        void regenerateClassicCovers(
          nextSettings,
          null,
          isGlowOnly,
          explicitClassic && !isGlowOnly,
          cleanedItems,
          cleanedChanged
        );
      } else {
        if (cleanedChanged) {
          itemsRef.current = cleanedItems;
          setItems(cleanedItems);
        }
        pushCoversHistory(nextSettings, cleanedChanged ? cleanedItems : curItems);
      }
    },
    [scope, selectedCover, markMutated, pushCoversHistory, regenerateClassicCovers]
  );

  const handleUpdatePhoto = useCallback(
    (patch: Partial<PhotoAdjustments>) => {
      handleUpdateSettings({ photo: applyPhotoPatch(activeInspectorSettings.photo, patch) }, false);
    },
    [activeInspectorSettings.photo, handleUpdateSettings]
  );

  const handleResetSelectedOverrides = useCallback(() => {
    if (!selectedCover) return;
    markMutated();
    const curSettings = settingsRef.current;
    const nextItems = itemsRef.current.map((item) =>
      item.id === selectedCover.id ? { ...item, overrides: {} } : item
    );
    itemsRef.current = nextItems;
    setItems(nextItems);
    pushCoversHistory(curSettings, nextItems);
    pushToast('Индивидуальные настройки обложки сброшены', 'info');
  }, [selectedCover, markMutated, pushCoversHistory, pushToast]);

  const handleResetSection = useCallback(
    (tab: SidebarTabId) => {
      if (tab === 'covers') {
        handleUpdateSettings({
          aspectRatio: DEFAULT_COVER_SETTINGS.aspectRatio,
          shapeMode: DEFAULT_COVER_SETTINGS.shapeMode,
          showNum: DEFAULT_COVER_SETTINGS.showNum,
          showSubtitle: DEFAULT_COVER_SETTINGS.showSubtitle,
          showSideLines: DEFAULT_COVER_SETTINGS.showSideLines,
          showDash: DEFAULT_COVER_SETTINGS.showDash,
          showDot: DEFAULT_COVER_SETTINGS.showDot,
          logoMode: DEFAULT_COVER_SETTINGS.logoMode,
          waveStyle: DEFAULT_COVER_SETTINGS.waveStyle,
          wavePos: DEFAULT_COVER_SETTINGS.wavePos,
          logoScale: DEFAULT_COVER_SETTINGS.logoScale,
          logoOpacity: DEFAULT_COVER_SETTINGS.logoOpacity,
        });
      } else if (tab === 'background') {
        lockedPaletteRef.current = null;
        lockedCompSeedRef.current = null;
        handleUpdateSettings(
          {
            paletteMood: DEFAULT_COVER_SETTINGS.paletteMood,
            gradientAmount: DEFAULT_COVER_SETTINGS.gradientAmount,
            colorBlobAmount: DEFAULT_COVER_SETTINGS.colorBlobAmount,
            lockPalette: false,
            gradientPosition: DEFAULT_COVER_SETTINGS.gradientPosition,
            glowIntensity: DEFAULT_COVER_SETTINGS.glowIntensity,
            blobSize: DEFAULT_COVER_SETTINGS.blobSize,
            lockComposition: false,
          },
          true
        );
      } else if (tab === 'text') {
        handleUpdateSettings({
          layoutStyle: DEFAULT_COVER_SETTINGS.layoutStyle,
          fontChoice: DEFAULT_COVER_SETTINGS.fontChoice,
          fontScale: DEFAULT_COVER_SETTINGS.fontScale,
          firstLineScale: DEFAULT_COVER_SETTINGS.firstLineScale,
          subtitleScale: DEFAULT_COVER_SETTINGS.subtitleScale,
          textAlignChoice: DEFAULT_COVER_SETTINGS.textAlignChoice,
          letterSpacing: DEFAULT_COVER_SETTINGS.letterSpacing,
          lineSpacing: DEFAULT_COVER_SETTINGS.lineSpacing,
          textOffsetX: 0,
          textOffsetY: 0,
          textAlpha: DEFAULT_COVER_SETTINGS.textAlpha,
          textColorMode: DEFAULT_COVER_SETTINGS.textColorMode,
          customTextColor: DEFAULT_COVER_SETTINGS.customTextColor,
          textShadow: DEFAULT_COVER_SETTINGS.textShadow,
          textStroke: DEFAULT_COVER_SETTINGS.textStroke,
        });
      } else if (tab === 'effects') {
        handleUpdateSettings({
          showLiquidGlass: DEFAULT_COVER_SETTINGS.showLiquidGlass,
          glassEdge: DEFAULT_COVER_SETTINGS.glassEdge,
          glassWave: DEFAULT_COVER_SETTINGS.glassWave,
          shadeMode: DEFAULT_COVER_SETTINGS.shadeMode,
          shadePower: DEFAULT_COVER_SETTINGS.shadePower,
          grainAmount: DEFAULT_COVER_SETTINGS.grainAmount,
          textureMode: DEFAULT_COVER_SETTINGS.textureMode,
          geometryMode: DEFAULT_COVER_SETTINGS.geometryMode,
          geometryOpacity: DEFAULT_COVER_SETTINGS.geometryOpacity,
          geometryGlow: DEFAULT_COVER_SETTINGS.geometryGlow,
          photo: { ...DEFAULT_PHOTO_ADJUSTMENTS },
        });
      }
      pushToast('Настройки раздела сброшены', 'info');
    },
    [handleUpdateSettings, pushToast]
  );

  const handleAddGradient = useCallback(async () => {
    const curItems = itemsRef.current;
    const curSettings = settingsRef.current;
    if (!canAddCover(curItems.length, 1)) {
      pushToast(`Максимум ${MAX_COVERS} обложек`, 'error');
      return;
    }
    markMutated();
    const isLive = curSettings.referenceGradient.style !== 'classic';
    try {
      const { img, seed } = await generateGradientImage({
        settings: curSettings,
        referenceConfig: isLive ? curSettings.referenceGradient : null,
      });
      lastClassicSeedRef.current = seed;
      const latestItems = itemsRef.current;
      if (!canAddCover(latestItems.length, 1)) {
        pushToast(`Максимум ${MAX_COVERS} обложек`, 'error');
        return;
      }
      const latestSettings = settingsRef.current;
      const idx = latestItems.length;
      const newCover: CoverItem = {
        id: makeId(),
        title: STARTER_TITLES[idx] || `Vibe ${idx + 1}`,
        subtitle: STARTER_SUBTITLES[idx] || '',
        img,
        objectUrl: null,
        isPhoto: false,
        offsetX: 0,
        offsetY: 0,
        zoom: 1,
        rotation: 0,
        extractedPalette: isLive
          ? ([...latestSettings.referenceGradient.colors] as [string, string, string])
          : extractPaletteFromImage(img),
        referenceGradient: isLive,
        referenceGradientConfig: isLive ? cloneReferenceGradient(latestSettings.referenceGradient) : null,
        classicSeed: isLive ? null : seed,
        overrides: {},
      };
      const next = [...latestItems, newCover];
      itemsRef.current = next;
      setItems(next);
      setSelectedId(newCover.id);
      pushCoversHistory(latestSettings, next);
      pushToast('Добавлена новая обложка', 'success');
    } catch {
      pushToast('Не удалось создать градиент', 'error');
    }
  }, [markMutated, pushCoversHistory, pushToast]);

  const handleUploadPhotos = useCallback(
    async (files: FileList) => {
      const initialPlan = planCoverPhotoAddition(itemsRef.current.length, files.length);
      if (initialPlan.blocked) {
        pushToast(`Максимум ${MAX_COVERS} обложек. Удалите лишние, чтобы добавить новые.`, 'error');
        return;
      }
      const list = Array.from(files).slice(0, initialPlan.allowedCount);
      if (!list.length) return;
      const loaded = (
        await Promise.all(
          list.map(async (f) => {
            try {
              return await loadImageFile(f);
            } catch {
              return null;
            }
          })
        )
      ).filter((x): x is { img: HTMLImageElement; objectUrl: string } => Boolean(x));

      if (!loaded.length) {
        pushToast('Не удалось открыть выбранные файлы (лимит 25 МБ)', 'error');
        return;
      }

      const curItems = itemsRef.current;
      const curSettings = settingsRef.current;
      const finalPlan = planCoverPhotoAddition(curItems.length, loaded.length);
      if (finalPlan.blocked) {
        loaded.forEach((res) => {
          if (res.objectUrl) URL.revokeObjectURL(res.objectUrl);
        });
        pushToast(`Максимум ${MAX_COVERS} обложек. Удалите лишние, чтобы добавить новые.`, 'error');
        return;
      }

      const accepted = loaded.slice(0, finalPlan.allowedCount);
      const discarded = loaded.slice(finalPlan.allowedCount);
      discarded.forEach((res) => {
        if (res.objectUrl) URL.revokeObjectURL(res.objectUrl);
      });

      const baseIdx = curItems.length;
      const created: CoverItem[] = accepted.map((res, idx) => ({
        id: makeId('photo'),
        title: STARTER_TITLES[baseIdx + idx] || `Playlist ${baseIdx + idx + 1}`,
        subtitle: STARTER_SUBTITLES[baseIdx + idx] || '',
        img: res.img,
        objectUrl: res.objectUrl || null,
        isPhoto: true,
        offsetX: 0,
        offsetY: 0,
        zoom: 1,
        rotation: 0,
        extractedPalette: extractPaletteFromImage(res.img),
        referenceGradient: false,
        referenceGradientConfig: null,
        classicSeed: null,
        overrides: {},
      }));

      const next = [...curItems, ...created];
      itemsRef.current = next;
      markMutated();
      setItems(next);
      setSelectedId(created[0].id);
      pushCoversHistory(curSettings, next);

      if (initialPlan.skippedCount > 0 || finalPlan.skippedCount > 0) {
        pushToast(`Добавлено фото: ${created.length} (достигнут лимит ${MAX_COVERS} обложек)`, 'info');
      } else if (loaded.length < list.length) {
        pushToast(`Загружено ${loaded.length} из ${list.length} файлов`, 'info');
      } else {
        pushToast(`Загружено фото: ${created.length}`, 'success');
      }
    },
    [markMutated, pushCoversHistory, pushToast]
  );

  const handleApplyLiveGradient = useCallback(
    async (cfg: ReferenceGradientConfig) => {
      markMutated();
      const curSettings = settingsRef.current;
      const curItems = itemsRef.current;
      const normalizedCfg = cloneReferenceGradient(cfg) || curSettings.referenceGradient;
      const isLive = normalizedCfg.style !== 'classic';
      const taskId = ++gradTaskRef.current;

      try {
        if (scope === 'selected' && selectedCover) {
          const targetId = selectedCover.id;
          const nextOverrides: CoverItem['overrides'] = {
            ...selectedCover.overrides,
            referenceGradient: cloneReferenceGradient(normalizedCfg) || normalizedCfg,
          };
          const effSettings = mergeSettings(curSettings, nextOverrides);
          const { img, seed } = await generateGradientImage({
            settings: effSettings,
            referenceConfig: isLive ? normalizedCfg : null,
          });
          if (taskId !== gradTaskRef.current) return;
          if (!isLive) lastClassicSeedRef.current = seed;

          const latestItems = itemsRef.current;
          const nextItems = latestItems.map((item) =>
            item.id === targetId
              ? {
                  ...item,
                  img,
                  isPhoto: false,
                  offsetX: 0,
                  offsetY: 0,
                  zoom: 1,
                  rotation: 0,
                  referenceGradient: isLive,
                  referenceGradientConfig: isLive ? cloneReferenceGradient(normalizedCfg) : null,
                  classicSeed: isLive ? null : seed,
                  extractedPalette: isLive
                    ? ([...normalizedCfg.colors] as [string, string, string])
                    : extractPaletteFromImage(img),
                  overrides: nextOverrides,
                }
              : item
          );
          itemsRef.current = nextItems;
          markMutated();
          setItems(nextItems);
          pushCoversHistory(curSettings, nextItems);
          return;
        }

        const nextSettings = applyBackgroundPatchToSettings(curSettings, {
          referenceGradient: normalizedCfg,
        });
        settingsRef.current = nextSettings;
        setSettings(nextSettings);

        if (!curItems.length) {
          pushCoversHistory(nextSettings, curItems);
          return;
        }

        const { img, seed } = await generateGradientImage({
          settings: nextSettings,
          referenceConfig: isLive ? normalizedCfg : null,
        });
        if (taskId !== gradTaskRef.current) return;
        if (!isLive) lastClassicSeedRef.current = seed;
        const palette = isLive
          ? ([...normalizedCfg.colors] as [string, string, string])
          : extractPaletteFromImage(img);

        const nextItems = itemsRef.current.map((item) => {
          const nextOverrides = stripOverrideKeys(item.overrides, ['referenceGradient']);
          if (item.isPhoto) {
            return nextOverrides === item.overrides ? item : { ...item, overrides: nextOverrides };
          }
          return {
            ...item,
            img,
            isPhoto: false,
            offsetX: 0,
            offsetY: 0,
            zoom: 1,
            rotation: 0,
            referenceGradient: isLive,
            referenceGradientConfig: isLive ? cloneReferenceGradient(normalizedCfg) : null,
            classicSeed: isLive ? null : seed,
            extractedPalette: [...palette] as [string, string, string],
            overrides: nextOverrides,
          };
        });
        itemsRef.current = nextItems;
        markMutated();
        setItems(nextItems);
        pushCoversHistory(nextSettings, nextItems);
      } catch {
        pushToast('Ошибка генерации живого градиента', 'error');
      }
    },
    [scope, selectedCover, markMutated, pushCoversHistory, pushToast]
  );

  const handleReturnToClassic = useCallback(async () => {
    markMutated();
    const curSettings = settingsRef.current;
    const curItems = itemsRef.current;
    const taskId = ++gradTaskRef.current;

    try {
      if (scope === 'selected' && selectedCover) {
        const targetId = selectedCover.id;
        const nextOverrides = reconcileClassicReferenceOverride(selectedCover.overrides, curSettings);
        const effSettings = mergeSettings(curSettings, nextOverrides);
        const { img, seed } = await generateGradientImage({
          settings: effSettings,
          referenceConfig: null,
        });
        if (taskId !== gradTaskRef.current) return;
        lastClassicSeedRef.current = seed;

        const nextItems = itemsRef.current.map((item) =>
          item.id === targetId
            ? {
                ...item,
                img,
                isPhoto: false,
                referenceGradient: false,
                referenceGradientConfig: null,
                classicSeed: seed,
                extractedPalette: extractPaletteFromImage(img),
                overrides: nextOverrides,
              }
            : item
        );
        itemsRef.current = nextItems;
        markMutated();
        setItems(nextItems);
        pushCoversHistory(curSettings, nextItems);
        pushToast('Возвращён классический градиент', 'info');
        return;
      }

      const nextSettings = applyBackgroundPatchToSettings(curSettings, {
        referenceGradient: { ...curSettings.referenceGradient, style: 'classic' },
      });
      settingsRef.current = nextSettings;
      setSettings(nextSettings);

      if (!curItems.length) {
        pushCoversHistory(nextSettings, curItems);
        return;
      }

      const nextItems = await Promise.all(
        curItems.map(async (item) => {
          const nextOverrides = stripOverrideKeys(item.overrides, ['referenceGradient']);
          if (item.isPhoto) {
            return nextOverrides === item.overrides ? item : { ...item, overrides: nextOverrides };
          }
          const { img, seed } = await generateGradientImage({
            settings: nextSettings,
            referenceConfig: null,
          });
          lastClassicSeedRef.current = seed;
          return {
            ...item,
            img,
            isPhoto: false,
            referenceGradient: false,
            referenceGradientConfig: null,
            classicSeed: seed,
            extractedPalette: extractPaletteFromImage(img),
            overrides: nextOverrides,
          };
        })
      );
      if (taskId !== gradTaskRef.current) return;
      itemsRef.current = nextItems;
      markMutated();
      setItems(nextItems);
      pushCoversHistory(nextSettings, nextItems);
      pushToast('Возвращён классический градиент', 'info');
    } catch {
      pushToast('Не удалось обновить фон', 'error');
    }
  }, [scope, selectedCover, markMutated, pushCoversHistory, pushToast]);

  const handleSaveFavorite = useCallback(
    (rawName: string) => {
      const name = rawName || `Мой градиент ${favorites.length + 1}`;
      const eff = activeInspectorSettings;
      const liveCfg = resolveInspectorLiveGradient(selectedCover, eff);
      const fav: FavoriteGradient = {
        id: makeId('fav'),
        name,
        settings: {
          paletteMood: eff.paletteMood,
          gradientAmount: eff.gradientAmount,
          colorBlobAmount: eff.colorBlobAmount,
          gradientPosition: eff.gradientPosition,
          glowIntensity: eff.glowIntensity,
          blobSize: eff.blobSize,
          referenceGradient: cloneReferenceGradient(liveCfg) || eff.referenceGradient,
        },
        seed: selectedCover?.classicSeed || lastClassicSeedRef.current,
        paletteIndex: lockedPaletteRef.current,
      };
      const next = [fav, ...favorites].slice(0, 24);
      setFavorites(next);
      saveFavorites(next);
      setDialogState({ kind: 'none' });
      pushToast(`Градиент «${name}» добавлен в избранное`, 'success');
    },
    [favorites, activeInspectorSettings, selectedCover, pushToast]
  );

  const handleLoadFavorite = useCallback(
    async (fav: FavoriteGradient) => {
      markMutated();
      const curSettings = settingsRef.current;
      const curItems = itemsRef.current;
      const taskId = ++gradTaskRef.current;
      const bgPatch = extractFavoriteBackgroundPatch(fav.settings, curSettings);
      const isLive = bgPatch.referenceGradient.style !== 'classic';

      if (scope === 'selected' && selectedCover) {
        const targetId = selectedCover.id;
        const nextOverrides: CoverItem['overrides'] = {
          ...selectedCover.overrides,
          ...bgPatch,
          referenceGradient: cloneReferenceGradient(bgPatch.referenceGradient) || bgPatch.referenceGradient,
        };
        const eff = mergeSettings(curSettings, nextOverrides);
        const { img } = await generateGradientImage({
          settings: eff,
          referenceConfig: isLive ? bgPatch.referenceGradient : null,
          seed: fav.seed,
          paletteIndex: fav.paletteIndex,
        });
        if (taskId !== gradTaskRef.current) return;
        if (!isLive) lastClassicSeedRef.current = fav.seed;

        const nextItems = itemsRef.current.map((item) =>
          item.id === targetId
            ? {
                ...item,
                img,
                isPhoto: false,
                offsetX: 0,
                offsetY: 0,
                zoom: 1,
                rotation: 0,
                referenceGradient: isLive,
                referenceGradientConfig: isLive ? cloneReferenceGradient(bgPatch.referenceGradient) : null,
                classicSeed: isLive ? null : fav.seed,
                extractedPalette: isLive
                  ? ([...bgPatch.referenceGradient.colors] as [string, string, string])
                  : extractPaletteFromImage(img),
                overrides: nextOverrides,
              }
            : item
        );
        itemsRef.current = nextItems;
        markMutated();
        setItems(nextItems);
        pushCoversHistory(curSettings, nextItems);
        pushToast(`Загружен «${fav.name}»`, 'success');
        return;
      }

      const nextSettings = applyBackgroundPatchToSettings(curSettings, bgPatch);
      settingsRef.current = nextSettings;
      setSettings(nextSettings);

      if (!curItems.length) {
        pushCoversHistory(nextSettings, curItems);
        pushToast(`Загружен «${fav.name}»`, 'success');
        return;
      }

      const { img } = await generateGradientImage({
        settings: nextSettings,
        referenceConfig: isLive ? bgPatch.referenceGradient : null,
        seed: fav.seed,
        paletteIndex: fav.paletteIndex,
      });
      if (taskId !== gradTaskRef.current) return;
      if (!isLive) lastClassicSeedRef.current = fav.seed;
      const palette = isLive
        ? ([...bgPatch.referenceGradient.colors] as [string, string, string])
        : extractPaletteFromImage(img);

      const nextItems = itemsRef.current.map((item) => {
        const nextOverrides = stripOverrideKeys(item.overrides, FAVORITE_BACKGROUND_SETTING_KEYS);
        if (item.isPhoto) {
          return nextOverrides === item.overrides ? item : { ...item, overrides: nextOverrides };
        }
        return {
          ...item,
          img,
          isPhoto: false,
          offsetX: 0,
          offsetY: 0,
          zoom: 1,
          rotation: 0,
          referenceGradient: isLive,
          referenceGradientConfig: isLive ? cloneReferenceGradient(bgPatch.referenceGradient) : null,
          classicSeed: isLive ? null : fav.seed,
          extractedPalette: [...palette] as [string, string, string],
          overrides: nextOverrides,
        };
      });
      itemsRef.current = nextItems;
      markMutated();
      setItems(nextItems);
      pushCoversHistory(nextSettings, nextItems);
      pushToast(`Загружен «${fav.name}»`, 'success');
    },
    [scope, selectedCover, markMutated, pushCoversHistory, pushToast]
  );

  const handleDeleteFavorite = useCallback(
    (id: string) => {
      const next = favorites.filter((f) => f.id !== id);
      setFavorites(next);
      saveFavorites(next);
      pushToast('Градиент удалён из избранного', 'info');
    },
    [favorites, pushToast]
  );

  const handleUploadCustomFont = useCallback(
    async (file: File) => {
      if (file.size > 10 * 1024 * 1024) {
        pushToast('Шрифт не должен превышать 10 МБ', 'error');
        return;
      }
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(new Error('Ошибка чтения'));
          r.readAsDataURL(file);
        });
        const name = file.name.replace(/\.(woff2?|ttf|otf)$/i, '').slice(0, 28);
        const fontData: CustomFontData = {
          name,
          family: `CustomCoverFont_${Date.now()}`,
          dataUrl,
        };
        await registerCustomFontFace(fontData);
        customFontRef.current = fontData;
        setCustomFont(fontData);
        handleUpdateSettings({ fontChoice: 'custom' });
        pushToast(`Шрифт «${name}» подключён`, 'success');
      } catch {
        pushToast('Не удалось загрузить файл шрифта', 'error');
      }
    },
    [handleUpdateSettings, pushToast]
  );

  const handleUploadCustomLogo = useCallback(
    async (file: File) => {
      if (file.size > 5 * 1024 * 1024) {
        pushToast('Логотип не должен превышать 5 МБ', 'error');
        return;
      }
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(new Error('Ошибка чтения'));
          r.readAsDataURL(file);
        });
        customLogoRef.current = dataUrl;
        setCustomLogoDataUrl(dataUrl);
        handleUpdateSettings({ logoMode: 'custom' });
        pushToast('Логотип загружен', 'success');
      } catch {
        pushToast('Не удалось загрузить логотип', 'error');
      }
    },
    [handleUpdateSettings, pushToast]
  );

  const handleDownloadCover = useCallback(
    async (item: CoverItem, idx: number) => {
      try {
        const eff = getEffectiveSettings(item);
        const { dataUrl, ext } = exportCoverDataUrl({
          item,
          index: idx,
          settings: eff,
          resolution: exportOptions.resolution,
          format: exportOptions.format,
          quality: exportOptions.quality,
          customLogoImg,
          customFontFamily: customFont?.family ?? null,
          isLightTheme: !isDark,
        });
        const saved = await triggerDataUrlDownload(
          dataUrl,
          `${sanitizeFilename(item.title || `cover_${idx + 1}`)}.${ext}`
        );
        if (saved) {
          pushToast(`Сохранено в ${exportOptions.resolution} px (${ext.toUpperCase()})`, 'success');
        } else {
          pushToast('Не удалось сохранить обложку', 'error');
        }
      } catch {
        pushToast('Ошибка при экспорте обложки', 'error');
      }
    },
    [getEffectiveSettings, exportOptions, customLogoImg, customFont, isDark, pushToast]
  );

  const handleShareCover = useCallback(
    async (item: CoverItem, idx: number) => {
      let rendered: { dataUrl: string; mime: string; ext: string };
      try {
        const eff = getEffectiveSettings(item);
        rendered = exportCoverDataUrl({
          item,
          index: idx,
          settings: eff,
          resolution: exportOptions.resolution,
          format: exportOptions.format,
          quality: exportOptions.quality,
          customLogoImg,
          customFontFamily: customFont?.family ?? null,
          isLightTheme: !isDark,
        });
      } catch {
        pushToast('Ошибка при экспорте обложки', 'error');
        return;
      }

      const fileName = `${sanitizeFilename(item.title || `cover_${idx + 1}`)}.${rendered.ext}`;
      const fallbackDownload = async () => {
        const saved = await triggerDataUrlDownload(rendered.dataUrl, fileName);
        if (saved) {
          pushToast(
            `Сохранено в ${exportOptions.resolution} px (${rendered.ext.toUpperCase()})`,
            'success'
          );
        } else {
          pushToast('Не удалось сохранить обложку', 'error');
        }
      };

      try {
        const bytes = dataUrlToBytes(rendered.dataUrl);
        if (!bytes.length) {
          pushToast('Не удалось сформировать файл обложки', 'error');
          return;
        }
        const file = new File([bytes.buffer as ArrayBuffer], fileName, { type: rendered.mime });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: item.title || 'Cover Studio' });
          return;
        }
        await fallbackDownload();
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          await fallbackDownload();
        }
      }
    },
    [getEffectiveSettings, exportOptions, customLogoImg, customFont, isDark, pushToast]
  );

  const handleDownloadZip = useCallback(async () => {
    if (!items.length || isZipping) return;
    setIsZipping(true);
    try {
      await new Promise((r) => setTimeout(r, 30));
      const files: { name: string; data: Uint8Array }[] = [];
      let failCount = 0;

      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        try {
          if (idx > 0) {
            // Yield between covers to let GC reclaim canvas buffers and prevent UI thread stall
            await new Promise((r) => setTimeout(r, 20));
          }
          const eff = getEffectiveSettings(item);
          const { dataUrl, ext } = exportCoverDataUrl({
            item,
            index: idx,
            settings: eff,
            resolution: exportOptions.resolution,
            format: exportOptions.format,
            quality: exportOptions.quality,
            customLogoImg,
            customFontFamily: customFont?.family ?? null,
            isLightTheme: !isDark,
          });
          const data = dataUrlToBytes(dataUrl);
          const safeName = sanitizeFilename(item.title || `cover_${idx + 1}`);
          files.push({
            name: `${String(idx + 1).padStart(2, '0')}_${safeName}.${ext}`,
            data,
          });
        } catch (itemErr) {
          console.warn(`[handleDownloadZip] Error exporting cover #${idx + 1}:`, itemErr);
          failCount++;
        }
      }

      if (!files.length) {
        pushToast('Не удалось сформировать обложки для ZIP', 'error');
        return;
      }

      const blob = createZipBlob(files);
      const saved = await triggerBlobDownload(blob, `cover_studio_${exportOptions.resolution}px.zip`);
      if (!saved) {
        pushToast('Не удалось сохранить ZIP-архив', 'error');
      } else if (failCount > 0) {
        pushToast(`ZIP готов: ${files.length} из ${items.length} файлов (${exportOptions.resolution} px)`, 'info');
      } else {
        pushToast(`ZIP готов: ${files.length} файлов (${exportOptions.resolution} px)`, 'success');
      }
    } catch {
      pushToast('Не удалось собрать ZIP — попробуйте скачать по одной', 'error');
    } finally {
      setIsZipping(false);
    }
  }, [items, isZipping, getEffectiveSettings, exportOptions, customLogoImg, customFont, isDark, pushToast]);

  const handleSavePresetLocal = useCallback(() => {
    const ok = writeStorage(PRESET_STORAGE_KEY, JSON.stringify(settings));
    pushToast(
      ok ? 'Пресет сохранён локально' : 'Хранилище недоступно — скопируйте код',
      ok ? 'success' : 'error'
    );
  }, [settings, pushToast]);

  const handleApplyPresetCode = useCallback(
    (code: string) => {
      const parsed = decodePresetCode(code);
      if (!parsed) {
        pushToast('Неверный код пресета', 'error');
        return false;
      }
      settingsRef.current = parsed;
      setSettings(parsed);
      markMutated();
      writeStorage(PRESET_STORAGE_KEY, JSON.stringify(parsed));
      pushCoversHistory(parsed, itemsRef.current);
      pushToast('Пресет применён', 'success');
      return true;
    },
    [markMutated, pushCoversHistory, pushToast]
  );

  const handleResetAllSettings = useCallback(() => {
    removeStorage(PRESET_STORAGE_KEY);
    removeStorage(LEGACY_PRESET_KEY);
    const fresh = sanitizeSettings(DEFAULT_COVER_SETTINGS);
    settingsRef.current = fresh;
    setSettings(fresh);
    markMutated();
    pushCoversHistory(fresh, itemsRef.current);
    setDialogState({ kind: 'none' });
    pushToast('Все глобальные настройки сброшены', 'info');
  }, [markMutated, pushCoversHistory, pushToast]);

  const handleExportJson = useCallback(async () => {
    try {
      const payload = serializeProjectJson(settings, items, customLogoDataUrl, customFont);
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      const saved = await triggerBlobDownload(blob, 'cover-studio-project.json');
      if (saved) {
        setAutosaveLabel('Файл проекта экспортирован');
        pushToast('Проект экспортирован в JSON', 'success');
      } else {
        pushToast('Не удалось сохранить файл проекта', 'error');
      }
    } catch {
      pushToast('Не удалось экспортировать проект', 'error');
    }
  }, [settings, items, customLogoDataUrl, customFont, pushToast]);

  const handleImportJson = useCallback(
    async (file: File) => {
      try {
        if (file.size > MAX_JSON_SIZE) throw new Error('Файл превышает лимит 100 МБ');
        const parsed = JSON.parse(await file.text());
        const hydrated = await hydrateProjectPayload(parsed);
        settingsRef.current = hydrated.settings;
        itemsRef.current = hydrated.items;
        customLogoRef.current = hydrated.customLogoDataUrl;
        setSettings(hydrated.settings);
        setItems(hydrated.items);
        setSelectedId(hydrated.items[0]?.id ?? null);
        setCustomLogoDataUrl(hydrated.customLogoDataUrl);
        if (hydrated.customFont) {
          await registerCustomFontFace(hydrated.customFont);
          customFontRef.current = hydrated.customFont;
          setCustomFont(hydrated.customFont);
        } else {
          customFontRef.current = null;
          setCustomFont(null);
        }
        markMutated();
        pushCoversHistory(hydrated.settings, hydrated.items);
        void flushCoverAutosave();
        if (hydrated.items.length > MAX_COVERS) {
          pushToast(
            `Импортировано обложек: ${hydrated.items.length} (лимит — ${MAX_COVERS}). Все обложки сохранены, добавление заблокировано до удаления лишних.`,
            'info'
          );
        } else {
          pushToast(`Импортировано обложек: ${hydrated.items.length}`, 'success');
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Не удалось открыть JSON-проект', 'error');
      }
    },
    [flushCoverAutosave, markMutated, pushCoversHistory, pushToast]
  );

  const mutateCover = useCallback(
    (id: string, fn: (item: CoverItem) => CoverItem, commit = false) => {
      const next = itemsRef.current.map((item) => (item.id === id ? fn(item) : item));
      itemsRef.current = next;
      markMutated();
      setItems(next);
      if (commit) pushCoversHistory(settingsRef.current, next);
    },
    [markMutated, pushCoversHistory]
  );

  const moveCover = useCallback(
    (idx: number, delta: -1 | 1) => {
      const curItems = itemsRef.current;
      const target = idx + delta;
      if (target < 0 || target >= curItems.length) return;
      const next = [...curItems];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      itemsRef.current = next;
      markMutated();
      setItems(next);
      pushCoversHistory(settingsRef.current, next);
    },
    [markMutated, pushCoversHistory]
  );

  const duplicateCover = useCallback(
    (item: CoverItem) => {
      const curItems = itemsRef.current;
      if (!canAddCover(curItems.length, 1)) {
        pushToast(`Максимум ${MAX_COVERS} обложек`, 'error');
        return;
      }
      const copy: CoverItem = {
        ...cloneCoverItems([item])[0],
        id: makeId('copy'),
        title: `${item.title} — копия`,
      };
      const next = [...curItems, copy];
      itemsRef.current = next;
      markMutated();
      setItems(next);
      setSelectedId(copy.id);
      pushCoversHistory(settingsRef.current, next);
      pushToast('Обложка продублирована', 'info');
    },
    [markMutated, pushCoversHistory, pushToast]
  );

  const deleteCover = useCallback(
    (id: string) => {
      const next = itemsRef.current.filter((i) => i.id !== id);
      itemsRef.current = next;
      markMutated();
      setItems(next);
      pushCoversHistory(settingsRef.current, next);
    },
    [markMutated, pushCoversHistory]
  );

  const replaceCoverPhoto = useCallback(
    async (id: string, file: File) => {
      try {
        const { img, objectUrl } = await loadImageFile(file);
        const palette = extractPaletteFromImage(img);
        const next = itemsRef.current.map((item) =>
          item.id === id
            ? {
                ...item,
                img,
                objectUrl: objectUrl || null,
                isPhoto: true,
                offsetX: 0,
                offsetY: 0,
                zoom: 1,
                rotation: 0,
                referenceGradient: false,
                referenceGradientConfig: null,
                classicSeed: null,
                extractedPalette: palette,
              }
            : item
        );
        itemsRef.current = next;
        markMutated();
        setItems(next);
        pushCoversHistory(settingsRef.current, next);
        pushToast('Фотография заменена · палитра извлечена', 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Не удалось загрузить фото', 'error');
      }
    },
    [markMutated, pushCoversHistory, pushToast]
  );

  const applyLiquid3DToSelectedCover = useCallback(
    async (dataUrl: string, size: number) => {
      if (!selectedCover) {
        pushToast('Сначала выберите карточку обложки', 'info');
        return;
      }
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Не удалось декодировать 3D-изображение'));
        el.src = dataUrl;
      });
      const targetId = selectedCover.id;
      const curItems = itemsRef.current;
      const curSettings = settingsRef.current;
      markMutated();
      const next = curItems.map((item) =>
        item.id === targetId
          ? {
              ...item,
              liquidLayer: {
                img,
                objectUrl: null,
                offsetX: item.liquidLayer?.offsetX ?? 0,
                offsetY: item.liquidLayer?.offsetY ?? 0,
                scale: item.liquidLayer?.scale ?? 0.88,
                rotation: item.liquidLayer?.rotation ?? 0,
                effects: cloneLiquidLayerEffects(item.liquidLayer?.effects),
              },
            }
          : item
      );
      itemsRef.current = next;
      setItems(next);
      pushCoversHistory(curSettings, next);
      setLiquid3DOpen(false);
      pushToast(`3D-слой (${size}×${size} PNG с прозрачностью) добавлен`, 'success');
    },
    [selectedCover, markMutated, pushCoversHistory, pushToast]
  );

  const randomizeCoverGradient = useCallback(
    async (id: string) => {
      markMutated();
      const curSettings = settingsRef.current;
      const targetItem = itemsRef.current.find((item) => item.id === id);
      if (!targetItem) return;
      try {
        const eff = mergeSettings(curSettings, targetItem.overrides);
        const { img, seed } = await generateGradientImage({ settings: eff, referenceConfig: null });
        lastClassicSeedRef.current = seed;
        const palette = extractPaletteFromImage(img);
        const next = itemsRef.current.map((item) =>
          item.id === id
            ? {
                ...item,
                img,
                objectUrl: null,
                isPhoto: false,
                offsetX: 0,
                offsetY: 0,
                zoom: 1,
                rotation: 0,
                referenceGradient: false,
                referenceGradientConfig: null,
                classicSeed: seed,
                extractedPalette: palette,
                overrides: reconcileClassicReferenceOverride(item.overrides, curSettings),
              }
            : item
        );
        itemsRef.current = next;
        markMutated();
        setItems(next);
        pushCoversHistory(curSettings, next);
      } catch {
        pushToast('Не удалось сгенерировать градиент', 'error');
      }
    },
    [markMutated, pushCoversHistory, pushToast]
  );

  const extractPaletteToStudio = useCallback(
    (item: CoverItem) => {
      const pal = extractPaletteFromImage(item.img);
      const nextCfg: ReferenceGradientConfig = {
        ...activeInspectorSettings.referenceGradient,
        style:
          activeInspectorSettings.referenceGradient.style === 'classic'
            ? 'soft'
            : activeInspectorSettings.referenceGradient.style,
        colors: pal,
      };
      void handleApplyLiveGradient(nextCfg);
      pushToast(`Палитра взята с «${item.title.replace(/\n+/g, ' ').trim() || 'обложки'}»`, 'success');
    },
    [activeInspectorSettings.referenceGradient, handleApplyLiveGradient, pushToast]
  );

  const activeHistoryStatus =
    studioMode === 'icons'
      ? iconHistoryStatus
      : studioMode === 'dock'
        ? dockHistoryStatus
        : coversHistStatus;

  const handleGlobalUndo = () => {
    if (studioMode === 'icons') iconHistoryRef.current?.undo();
    else if (studioMode === 'dock') dockHistoryRef.current?.undo();
    else undoCovers();
  };

  const handleGlobalRedo = () => {
    if (studioMode === 'icons') iconHistoryRef.current?.redo();
    else if (studioMode === 'dock') dockHistoryRef.current?.redo();
    else redoCovers();
  };

  const switchStudioMode = (mode: StudioMode) => {
    if (studioMode === 'covers' && mode !== 'covers') {
      commitCoverTextIfChanged();
      void flushCoverAutosave();
    }
    preloadStudioMode(mode);
    if (mode === 'icons' || mode === 'dock') {
      setVisitedModes((prev) => (prev[mode] ? prev : { ...prev, [mode]: true }));
    }
    clearToasts();
    setMobileSheetTab(null);
    setStudioMode(mode);
  };

  const sidebarSharedProps = {
    scope,
    onChangeScope: setScope,
    selectedIndex,
    selectedCover,
    items,
    settings: activeInspectorSettings,
    exportOptions,
    favorites,
    customLogoDataUrl,
    customFont,
    autosaveLabel,
    isZipping,
    onUpdateSettings: handleUpdateSettings,
    onUpdatePhoto: handleUpdatePhoto,
    onResetSelectedOverrides: handleResetSelectedOverrides,
    onResetSection: handleResetSection,
    onOpenLiquid3D: () => {
      setMobileSheetTab(null);
      setLiquid3DOpen(true);
    },
    onApplyLiveGradient: handleApplyLiveGradient,
    onReturnToClassic: handleReturnToClassic,
    onOpenSaveFavorite: () =>
      setDialogState({
        kind: 'saveFavorite',
        defaultName: `Мой градиент ${favorites.length + 1}`,
      }),
    onLoadFavorite: handleLoadFavorite,
    onDeleteFavorite: handleDeleteFavorite,
    onUploadCustomFont: handleUploadCustomFont,
    onRemoveCustomFont: () => {
      customFontRef.current = null;
      setCustomFont(null);
      handleUpdateSettings({ fontChoice: 'jakarta' });
    },
    onUploadCustomLogo: handleUploadCustomLogo,
    onRemoveCustomLogo: () => {
      customLogoRef.current = null;
      setCustomLogoDataUrl(null);
      handleUpdateSettings({ logoMode: 'none' });
    },
    onChangeExportOptions: (patch: Partial<ExportOptions>) =>
      setExportOptions((prev) => ({ ...prev, ...patch })),
    onDownloadZip: handleDownloadZip,
    onSavePresetLocal: handleSavePresetLocal,
    onApplyPresetCode: handleApplyPresetCode,
    onRequestResetAll: () => setDialogState({ kind: 'resetPreset' }),
    onExportJson: handleExportJson,
    onImportJson: handleImportJson,
  };

  return (
    <div className="min-h-dvh bg-[#f5f6fa] dark:bg-[#090a0d] text-zinc-900 dark:text-zinc-100 flex flex-col">
      <input
        ref={starterUploadRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleUploadPhotos(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Sticky Header */}
      <header
        ref={headerRef}
        className="fixed top-0 left-0 right-0 z-40 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-[#f5f6fa]/90 dark:bg-[#090a0d]/90 backdrop-blur-md pt-[env(safe-area-inset-top)]"
      >
        <div className="max-w-[1440px] mx-auto px-3 md:px-4 lg:px-6 min-h-[46px] md:min-h-[56px] lg:min-h-[60px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 lg:gap-4 shrink-0">
            <span className="text-[15px] md:text-base lg:text-lg font-bold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0">
              Cover Studio
            </span>

            {/* Desktop 3-mode switcher */}
            <div
              role="group"
              aria-label="Режим студии"
              className="hidden md:inline-flex items-center p-0.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100/90 dark:bg-zinc-900/90"
            >
              {(
                [
                  { id: 'covers', label: 'Обложки' },
                  { id: 'icons', label: 'Иконки' },
                  { id: 'dock', label: 'Док-бар' },
                ] as const
              ).map((m) => {
                const active = studioMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onPointerEnter={() => preloadStudioMode(m.id)}
                    onPointerDown={() => preloadStudioMode(m.id)}
                    onFocus={() => preloadStudioMode(m.id)}
                    onTouchStart={() => preloadStudioMode(m.id)}
                    onClick={() => switchStudioMode(m.id)}
                    className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? m.id === 'covers'
                          ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                          : 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop Toolbar */}
          <nav className="hidden md:flex items-center gap-1 lg:gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-300" aria-label="Инструменты студии">
            <button
              type="button"
              disabled={!activeHistoryStatus.canUndo}
              onClick={handleGlobalUndo}
              aria-label="Шаг назад"
              className="min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1.5 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-white disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
            >
              <Undo2 className="w-4 h-4" />
              <span>Назад</span>
            </button>
            <button
              type="button"
              disabled={!activeHistoryStatus.canRedo}
              onClick={handleGlobalRedo}
              aria-label="Шаг вперёд"
              className="min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1.5 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-white disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
            >
              <Redo2 className="w-4 h-4" />
              <span>Вперёд</span>
            </button>
            {studioMode === 'covers' && (
              <button
                type="button"
                disabled={!items.length}
                onClick={() => setGridOpen(true)}
                className="min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1.5 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-white disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
              >
                <Grid className="w-4 h-4" />
                <span>Сетка</span>
              </button>
            )}
            <button
              type="button"
              data-testid="theme-toggle-desktop"
              data-theme-mode={themePreference}
              onClick={handleCycleTheme}
              aria-label={themeButtonMeta.ariaLabel}
              title={themeButtonMeta.title}
              className="min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1.5 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {themePreference === 'system' ? (
                <Monitor className="w-4 h-4" />
              ) : isDark ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4" />
              )}
              <span>{themeButtonMeta.label}</span>
            </button>
          </nav>

          {/* Header Right CTA */}
          <div className="flex items-center gap-1 md:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setHelpOpen((open) => !open)}
              aria-label="Справка по текущему режиму"
              aria-expanded={helpOpen}
              aria-haspopup="dialog"
              className="md:hidden min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 transition-colors"
            >
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold leading-none">
                ?
              </span>
            </button>
            <button
              type="button"
              data-testid="theme-toggle-mobile"
              data-theme-mode={themePreference}
              onClick={handleCycleTheme}
              aria-label={themeButtonMeta.ariaLabel}
              title={themeButtonMeta.title}
              className="md:hidden min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
            >
              {themePreference === 'system' ? (
                <Monitor className="w-4 h-4" />
              ) : isDark ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4" />
              )}
            </button>

            {studioMode === 'covers' ? (
              <button
                type="button"
                disabled={!items.length || isZipping}
                onClick={handleDownloadZip}
                className="min-h-[36px] md:min-h-[38px] px-3.5 lg:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isZipping ? 'ZIP…' : 'Скачать ZIP'}</span>
              </button>
            ) : studioMode === 'icons' ? (
              <button
                type="button"
                onClick={() => iconDownloadRef.current?.()}
                aria-label="Скачать иконку PNG"
                className="min-h-[36px] md:min-h-[38px] px-3.5 lg:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Скачать PNG</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => dockDownloadRef.current?.()}
                className="min-h-[36px] md:min-h-[38px] px-3.5 lg:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Скачать ZIP</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile 3-mode Switcher + Undo/Redo Bar */}
        <div className="md:hidden px-3 pb-1.5 space-y-1">
          <div
            role="group"
            aria-label="Режим студии (мобильный)"
            className="grid grid-cols-3 gap-1 p-0.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100/90 dark:bg-zinc-900/90"
          >
            {(
              [
                { id: 'covers', label: 'Обложки' },
                { id: 'icons', label: 'Иконки' },
                { id: 'dock', label: 'Док-бар' },
              ] as const
            ).map((m) => {
              const active = studioMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onPointerEnter={() => preloadStudioMode(m.id)}
                  onPointerDown={() => preloadStudioMode(m.id)}
                  onFocus={() => preloadStudioMode(m.id)}
                  onTouchStart={() => preloadStudioMode(m.id)}
                  onClick={() => switchStudioMode(m.id)}
                  className={`min-h-[28px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? m.id === 'covers'
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                        : 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!activeHistoryStatus.canUndo}
              onClick={handleGlobalUndo}
              aria-label="Отменить действие"
              className="flex-1 min-h-[30px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 disabled:opacity-35 transition-colors whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5 shrink-0" />
              <span>Назад</span>
            </button>
            <button
              type="button"
              disabled={!activeHistoryStatus.canRedo}
              onClick={handleGlobalRedo}
              aria-label="Повторить действие"
              className="flex-1 min-h-[30px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 disabled:opacity-35 transition-colors whitespace-nowrap"
            >
              <Redo2 className="w-3.5 h-3.5 shrink-0" />
              <span>Вперёд</span>
            </button>
            {studioMode === 'covers' && (
              <button
                type="button"
                disabled={!items.length}
                onClick={() => setGridOpen(true)}
                aria-label="Открыть сетку 3×3"
                className="min-h-[30px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 disabled:opacity-35 transition-colors shrink-0"
              >
                <Grid className="w-3.5 h-3.5" />
                <span>Сетка</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile On-Demand Help Dialog */}
      {helpOpen && (
        <div
          className="md:hidden fixed inset-0 z-[110] flex items-start justify-center bg-black/40 px-3 pt-[calc(58px+env(safe-area-inset-top))] pb-6"
          role="presentation"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-help-title"
            className="w-full max-w-md rounded-2xl border border-blue-200/90 dark:border-blue-900/70 bg-white dark:bg-[#151820] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-zinc-200/80 dark:border-zinc-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                  ?
                </span>
                <h2
                  id="studio-help-title"
                  className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate"
                >
                  {studioMode === 'covers'
                    ? 'Как создать обложки?'
                    : studioMode === 'icons'
                      ? 'Как сделать иконку?'
                      : 'Как оформить док-бар?'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Закрыть справку"
                className="min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {studioMode === 'covers' ? (
              <ol className="pt-3 space-y-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-200 list-decimal list-inside">
                <li><strong>Добавьте основу:</strong> откройте раздел «Обложки» в нижней панели и загрузите фото или создайте градиент.</li>
                <li><strong>Настройте дизайн:</strong> включайте слои оформления и меняйте параметры в разделах «Фон», «Текст» и «Эффекты».</li>
                <li><strong>Работайте прямо на обложке:</strong> перетаскивайте фон или текст; двумя пальцами меняйте масштаб. В «Кадр / Зум» можно точно настроить изображение.</li>
                <li><strong>Сохраните результат:</strong> выберите PNG, JPEG или WebP и разрешение в разделе «Сохранить» либо скачайте все обложки одним ZIP.</li>
              </ol>
            ) : studioMode === 'icons' ? (
              <ol className="pt-3 space-y-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-200 list-decimal list-inside">
                <li><strong>Выберите фон:</strong> откройте «Фон» и задайте цвет, градиент или фотографию.</li>
                <li><strong>Настройте значок:</strong> в разделах «Форма», «Подложка» и «Картинка» задайте внешний вид.</li>
                <li><strong>Сохраните результат:</strong> откройте раздел «Сохранить» на нижней панели и выберите нужный формат PNG.</li>
              </ol>
            ) : (
              <ol className="pt-3 space-y-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-200 list-decimal list-inside">
                <li><strong>Выберите стиль:</strong> откройте «Док-бар» и задайте стекло, панель или градиент.</li>
                <li><strong>Добавьте оформление:</strong> в «Обоях» выберите фон, а в «Иконке» настройте значок.</li>
                <li><strong>Сохраните результат:</strong> нажмите «Скачать ZIP» вверху или сохраните PNG под предпросмотром и в разделе «Сохранить».</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="mt-4 w-full min-h-[38px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              Понятно
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 md:px-4 lg:px-6 pt-[calc(132px+env(safe-area-inset-top))] md:pt-[calc(76px+env(safe-area-inset-top))] lg:pt-[calc(84px+env(safe-area-inset-top))] pb-24 lg:pb-10">
        <details className="hidden md:block mb-4 group rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/20">
          <summary className="min-h-11 px-3.5 flex items-center gap-2 cursor-pointer list-none text-sm font-semibold text-blue-900 dark:text-blue-200 [&::-webkit-details-marker]:hidden">
            <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">?</span>
            <span className="flex-1">
              {studioMode === 'covers' ? 'Как создать обложки?' : studioMode === 'icons' ? 'Как сделать иконку?' : 'Как оформить док-бар?'}
            </span>
            <ChevronDown className="w-4 h-4 text-blue-700/70 dark:text-blue-300/70 transition-transform group-open:rotate-180" />
          </summary>
          {studioMode === 'covers' ? (
            <ol className="px-4 pb-3.5 pt-1 space-y-2 text-xs leading-relaxed text-blue-950/80 dark:text-blue-100/80 list-decimal list-inside">
              <li><strong>Добавьте основу:</strong> откройте раздел «Обложки» в нижней панели и загрузите фото или создайте градиент.</li>
              <li><strong>Настройте дизайн:</strong> выберите быстрый стиль, включайте слои оформления и меняйте параметры в разделах «Фон», «Текст» и «Эффекты».</li>
              <li><strong>Работайте прямо на обложке:</strong> перетаскивайте фон или текст; двумя пальцами меняйте масштаб. В «Кадр / Зум» можно точно настроить изображение.</li>
              <li><strong>Сохраните результат:</strong> выберите PNG, JPEG или WebP и разрешение в разделе «Сохранить» либо скачайте все обложки одним ZIP.</li>
            </ol>
          ) : studioMode === 'icons' ? (
            <ol className="px-4 pb-3.5 pt-1 space-y-2 text-xs leading-relaxed text-blue-950/80 dark:text-blue-100/80 list-decimal list-inside">
              <li><strong>Выберите фон:</strong> откройте «Фон» и задайте цвет, градиент или фотографию.</li>
              <li><strong>Настройте значок:</strong> в разделах «Форма», «Подложка» и «Картинка» задайте внешний вид.</li>
              <li><strong>Сохраните результат:</strong> откройте раздел «Сохранить» на нижней панели и выберите нужный формат PNG.</li>
            </ol>
          ) : (
            <ol className="px-4 pb-3.5 pt-1 space-y-2 text-xs leading-relaxed text-blue-950/80 dark:text-blue-100/80 list-decimal list-inside">
              <li><strong>Выберите стиль:</strong> откройте «Док-бар» и задайте стекло, панель или градиент.</li>
              <li><strong>Добавьте оформление:</strong> в «Обоях» выберите фон, а в «Иконке» настройте значок.</li>
              <li><strong>Сохраните результат:</strong> нажмите «Скачать ZIP» вверху или сохраните PNG под предпросмотром и в разделе «Сохранить».</li>
            </ol>
          )}
        </details>

        {(visitedModes.icons || studioMode === 'icons') && (
          <div
            className={studioMode === 'icons' ? '' : 'hidden'}
            aria-hidden={studioMode !== 'icons' || undefined}
          >
            <Suspense fallback={<EditorModeSkeleton mode="icons" />}>
              <IconEditor
                onToast={pushToast}
                onRegisterDownload={registerIconDownload}
                onRegisterHistory={registerIconHistory}
                onHistoryChange={setIconHistoryStatus}
                onSizeChange={setIconExportSize}
              />
            </Suspense>
          </div>
        )}

        {(visitedModes.dock || studioMode === 'dock') && (
          <div
            className={studioMode === 'dock' ? '' : 'hidden'}
            aria-hidden={studioMode !== 'dock' || undefined}
          >
            <Suspense fallback={<EditorModeSkeleton mode="dock" />}>
              <DockEditor
                onToast={pushToast}
                onRegisterDownload={registerDockDownload}
                onRegisterHistory={registerDockHistory}
                onHistoryChange={setDockHistoryStatus}
              />
            </Suspense>
          </div>
        )}

        <div
          className={
            studioMode === 'covers' ? 'flex flex-col lg:flex-row lg:items-start gap-6' : 'hidden'
          }
          aria-hidden={studioMode !== 'covers' || undefined}
        >
            {/* Left Covers Workspace */}
            <div className="flex-1 min-w-0 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Обложки: {items.length}/{MAX_COVERS}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{exportOptions.resolution} px {exportOptions.format.toUpperCase()}</span>
                </div>
                <span className="hidden sm:inline text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {autosaveLabel}
                </span>
              </div>

              {items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#14161c] px-6 py-14 flex flex-col items-center justify-center text-center gap-4">
                  <div className="space-y-1 max-w-sm">
                    <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Пока нет обложек
                    </h2>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      Загрузите до 9 фотографий или создайте обложку с живым градиентом и эффектом жидкого стекла.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-[380px] pt-1">
                    <button
                      type="button"
                      onClick={handleAddGradient}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-[#ec4899] via-[#7c3aed] to-[#2563eb] hover:brightness-110 active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-md shadow-violet-600/25 transition-all whitespace-nowrap"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>Создать градиент</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => starterUploadRef.current?.click()}
                      className="w-full min-h-[46px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.98] transition-all whitespace-nowrap"
                    >
                      <ImagePlus className="w-4 h-4 shrink-0" />
                      <span>Выбрать фото</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  data-testid="cover-grid"
                  className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4"
                >
                  {items.map((item, idx) => {
                    const eff = getEffectiveSettings(item);
                    return (
                      <CoverCard
                        key={item.id}
                        item={item}
                        index={idx}
                        total={items.length}
                        isSelected={item.id === selectedId}
                        hideSliderPreserve={Boolean(mobileSheetTab)}
                        effectiveSettings={eff}
                        customLogoImg={customLogoImg}
                        customFontFamily={customFont?.family ?? null}
                        onSelect={() => setSelectedId(item.id)}
                        onUpdateTitle={(title) => {
                          mutateCover(item.id, (prev) => ({ ...prev, title }), false);
                          syncCoversHistoryStatusForText();
                        }}
                        onUpdateSubtitle={(subtitle) => {
                          mutateCover(item.id, (prev) => ({ ...prev, subtitle }), false);
                          syncCoversHistoryStatusForText();
                        }}
                        onCommitText={() => commitCoverTextIfChanged(item.id)}
                        onUpdateTransform={(patch, commit) =>
                          mutateCover(item.id, (prev) => ({ ...prev, ...patch }), Boolean(commit))
                        }
                        onUpdateTextOffset={(tx, ty, commit) => {
                          markMutated();
                          if (scope === 'selected') {
                            mutateCover(
                              item.id,
                              (prev) => ({
                                ...prev,
                                overrides: { ...prev.overrides, textOffsetX: tx, textOffsetY: ty },
                              }),
                              Boolean(commit)
                            );
                          } else {
                            const next = { ...settingsRef.current, textOffsetX: tx, textOffsetY: ty };
                            settingsRef.current = next;
                            setSettings(next);
                            if (commit) pushCoversHistory(next, itemsRef.current);
                          }
                        }}
                        onUpdateLiquidLayer={(patch, commit) =>
                          mutateCover(
                            item.id,
                            (prev) =>
                              prev.liquidLayer
                                ? {
                                    ...prev,
                                    liquidLayer: {
                                      ...prev.liquidLayer,
                                      ...patch,
                                      effects: patch.effects
                                        ? cloneLiquidLayerEffects(patch.effects)
                                        : prev.liquidLayer.effects,
                                    },
                                  }
                                : prev,
                            Boolean(commit)
                          )
                        }
                        onRemoveLiquidLayer={() => {
                          mutateCover(item.id, (prev) => ({ ...prev, liquidLayer: null }), true);
                          pushToast('3D-слой удалён · можно вернуть кнопкой «Назад»', 'info');
                        }}
                        onOpenLiquid3D={() => {
                          setSelectedId(item.id);
                          setMobileSheetTab(null);
                          setLiquid3DOpen(true);
                        }}
                        onCycleTextContrast={() => {
                          const cycle: ('auto' | 'white' | 'black')[] = ['auto', 'white', 'black'];
                          const cur = eff.textColorMode;
                          const nextMode = cycle[(cycle.indexOf(cur as 'auto' | 'white' | 'black') + 1) % cycle.length];
                          mutateCover(
                            item.id,
                            (prev) => ({
                              ...prev,
                              overrides: { ...prev.overrides, textColorMode: nextMode },
                            }),
                            true
                          );
                        }}
                        onReplacePhoto={(file) => void replaceCoverPhoto(item.id, file)}
                        onRandomGradient={() => void randomizeCoverGradient(item.id)}
                        onExtractPalette={() => extractPaletteToStudio(item)}
                        onDownload={() => handleDownloadCover(item, idx)}
                        onShare={() => void handleShareCover(item, idx)}
                        onMove={(delta) => moveCover(idx, delta)}
                        onDuplicate={() => duplicateCover(item)}
                        onDelete={() => deleteCover(item.id)}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Desktop Covers Sidebar */}
            <aside
              aria-label="Панель настроек"
              className="hidden lg:block w-[360px] xl:w-[384px] shrink-0 sticky top-[76px] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#14161c] p-4"
            >
              <CoverSidebar
                activeTab={activeTab}
                onChangeTab={setActiveTab}
                {...sidebarSharedProps}
              />
            </aside>
          </div>
      </main>

      {/* Scroll-to-top button */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Наверх"
        title="Наверх"
        tabIndex={showScrollTop && !mobileSheetTab && !gridOpen ? 0 : -1}
        className={`fixed right-4 lg:right-6 bottom-[calc(72px+env(safe-area-inset-bottom))] lg:bottom-6 z-30 w-11 h-11 rounded-full border border-zinc-200/90 dark:border-zinc-700/90 bg-white/92 dark:bg-[#1a1d26]/92 backdrop-blur-md text-zinc-800 dark:text-zinc-100 shadow-lg hover:bg-blue-600 hover:border-blue-600 hover:text-white dark:hover:bg-blue-600 dark:hover:border-blue-600 active:scale-95 flex items-center justify-center transition-all duration-200 ${
          showScrollTop && !mobileSheetTab && !gridOpen
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        <ArrowUp className="w-5 h-5" />
      </button>

      {/* Mobile Covers Bottom Navigation */}
      {studioMode === 'covers' && (
        <nav
          aria-label="Мобильная навигация"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-50 h-[calc(58px+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] border-t border-zinc-200/90 dark:border-zinc-800/90 bg-white/94 dark:bg-[#12141a]/94 backdrop-blur-md grid grid-cols-6 items-center gap-0.5 px-1"
        >
          {COVER_SIDEBAR_TABS.map((t) => {
            const Icon = t.icon;
            const active = mobileSheetTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (mobileSheetTab === t.id) {
                    setMobileSheetTab(null);
                  } else {
                    setActiveTab(t.id);
                    setMobileSheetTab(t.id);
                  }
                }}
                aria-expanded={active}
                className={`min-w-0 w-full h-12 px-0 flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <span className="h-5 flex items-center justify-center shrink-0">
                  <Icon className="w-[18px] h-[18px]" />
                </span>
                <span className="whitespace-nowrap text-[9.5px] min-[360px]:text-[10px] min-[390px]:text-[11px] leading-none font-medium tracking-[-0.015em]">
                  {t.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            disabled={items.length >= MAX_COVERS}
            onClick={() => {
              setMobileSheetTab(null);
              void handleAddGradient();
            }}
            aria-label="Добавить новую обложку"
            className="min-w-0 w-full h-12 px-0 flex flex-col items-center justify-center gap-1 rounded-xl text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 active:scale-95 transition-all disabled:opacity-35"
          >
            <span className="w-7 h-5 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            </span>
            <span className="whitespace-nowrap text-[9.5px] min-[360px]:text-[10px] min-[390px]:text-[11px] leading-none font-semibold tracking-[-0.015em]">
              Новая
            </span>
          </button>
        </nav>
      )}

      {/* Mobile Covers Split-Screen Sheet with Pinned Live Cover Preview */}
      {studioMode === 'covers' && mobileSheetTab && (
        <div
          className={`lg:hidden fixed left-0 right-0 z-40 flex flex-col ${
            selectedCover ? 'bg-[#f5f6fa] dark:bg-[#090a0d]' : ''
          }`}
          style={{
            top: 'var(--cs-header-h, calc(124px + env(safe-area-inset-top)))',
            bottom: 'calc(58px + env(safe-area-inset-bottom))',
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-sheet-title"
        >
          {selectedCover ? (
            <PinnedCoverPreview
              item={selectedCover}
              index={Math.max(0, items.findIndex((x) => x.id === selectedCover.id))}
              total={items.length}
              settings={getEffectiveSettings(selectedCover)}
              customLogoImg={customLogoImg}
              customFontFamily={customFont?.family ?? null}
              onDismiss={() => setMobileSheetTab(null)}
            />
          ) : (
            <div className="flex-1 min-h-0 bg-black/20" onClick={() => setMobileSheetTab(null)} />
          )}
          <section
            className={`${
              selectedCover ? 'flex-1 min-h-0' : 'max-h-[68%]'
            } flex flex-col rounded-t-2xl border-t border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#15171f] shadow-2xl overflow-hidden`}
          >
            <div className="pt-2 pb-1 flex justify-center shrink-0 touch-none">
              <span className="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            </div>
            <div className="px-4 pb-2.5 flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800/80 shrink-0 touch-none">
              <h2 id="mobile-sheet-title" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {COVER_MOBILE_SHEET_TITLES[mobileSheetTab]}
              </h2>
              <button
                type="button"
                onClick={() => setMobileSheetTab(null)}
                aria-label="Закрыть панель настроек"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              data-testid="mobile-cover-sheet-scroll"
              className="flex-1 min-h-0 p-4 overflow-y-auto overscroll-contain"
            >
              <CoverSidebar
                activeTab={mobileSheetTab}
                onChangeTab={(t) => {
                  setActiveTab(t);
                  setMobileSheetTab(t);
                }}
                hideTabs
                {...sidebarSharedProps}
              />
            </div>
          </section>
        </div>
      )}

      <GridPreviewModal
        open={gridOpen}
        items={items}
        getEffectiveSettings={getEffectiveSettings}
        customLogoImg={customLogoImg}
        customFontFamily={customFont?.family ?? null}
        isLightTheme={!isDark}
        onClose={() => setGridOpen(false)}
        onNotify={pushToast}
      />

      <PromptDialog
        open={dialogState.kind !== 'none'}
        mode={dialogState.kind === 'saveFavorite' ? 'prompt' : 'confirm'}
        title={dialogState.kind === 'saveFavorite' ? 'Сохранить градиент' : 'Сбросить настройки?'}
        description={
          dialogState.kind === 'saveFavorite'
            ? 'Введите название, чтобы быстро возвращаться к этой палитре.'
            : 'Все глобальные настройки пресета вернутся к значениям по умолчанию. Ваши обложки останутся.'
        }
        defaultValue={dialogState.kind === 'saveFavorite' ? dialogState.defaultName : ''}
        placeholder="Например, Ночной неон"
        confirmLabel={dialogState.kind === 'saveFavorite' ? 'Сохранить' : 'Сбросить'}
        danger={dialogState.kind === 'resetPreset'}
        onCancel={() => setDialogState({ kind: 'none' })}
        onConfirm={(val) => {
          if (dialogState.kind === 'saveFavorite') handleSaveFavorite(val);
          else if (dialogState.kind === 'resetPreset') handleResetAllSettings();
        }}
      />

      {liquid3DOpen && (
        <div className="fixed inset-0 z-50 bg-[#f4f5f8] dark:bg-[#090a0d] cs-overlay-enter">
          <Suspense
            fallback={
              <div className="h-dvh w-full bg-[#f4f5f8] dark:bg-[#090a0d] text-zinc-600 dark:text-zinc-300 flex items-center justify-center text-xs">
                Загрузка раздела «3D-элементы»…
              </div>
            }
          >
            <LiquidArt3DPrototype
              onExit={() => setLiquid3DOpen(false)}
              onApplyToCover={applyLiquid3DToSelectedCover}
              targetCoverLabel={
                selectedCover
                  ? `${String(selectedIndex + 1).padStart(2, '0')} · ${
                      selectedCover.title.trim().split('\n')[0] || 'Без названия'
                    }`
                  : null
              }
            />
          </Suspense>
        </div>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

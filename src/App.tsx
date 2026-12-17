import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  Grid,
  ImagePlus,
  Layers,
  Monitor,
  Plus,
  Redo2,
  Shapes,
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
import { MobileBottomSheet } from './components/MobileBottomSheet';
import { PinnedCoverPreview } from './components/PinnedCoverPreview';
import { PromptDialog } from './components/PromptDialog';
import { ToastContainer } from './components/ToastContainer';
import {
  CARD_SURFACE,
  MOBILE_NAV_BAR,
  SIDEBAR_ASIDE,
} from './utils/uiConstants';

let iconEditorPromise: Promise<{
  default: typeof import('./components/IconEditor').IconEditor;
}> | null = null;
const loadIconEditor = () => {
  if (!iconEditorPromise) {
    iconEditorPromise = import('./components/IconEditor')
      .then((m) => ({ default: m.IconEditor }))
      .catch((error) => {
        iconEditorPromise = null;
        throw error;
      });
  }
  return iconEditorPromise;
};

let dockEditorPromise: Promise<{
  default: typeof import('./components/DockEditor').DockEditor;
}> | null = null;
const loadDockEditor = () => {
  if (!dockEditorPromise) {
    dockEditorPromise = import('./components/DockEditor')
      .then((m) => ({ default: m.DockEditor }))
      .catch((error) => {
        dockEditorPromise = null;
        throw error;
      });
  }
  return dockEditorPromise;
};

function preloadStudioMode(mode: 'covers' | 'icons' | 'dock'): void {
  if (mode === 'icons') {
    void loadIconEditor().catch(() => {});
  } else if (mode === 'dock') {
    void loadDockEditor().catch(() => {});
  }
}

const IconEditor = lazy(loadIconEditor);
const DockEditor = lazy(loadDockEditor);

function EditorModeSkeleton({ mode }: { mode: 'icons' | 'dock' }) {
  return (
    <div
      role="status"
      aria-label={mode === 'icons' ? 'Подготовка редактора иконок' : 'Подготовка редактора док-бара'}
      className="flex flex-col lg:flex-row lg:items-start gap-6"
    >
      <div className="flex-1 min-w-0 space-y-4">
        <div className="h-7 w-44 rounded-lg bg-[var(--cs-surface-hover)] animate-pulse" />
        <div className={`${CARD_SURFACE} p-5 sm:p-10 flex flex-col items-center justify-center gap-5 min-h-[320px] sm:min-h-[380px]`}>
          {mode === 'icons' ? (
            <div className="w-[220px] sm:w-[280px] aspect-square rounded-[26%] bg-[var(--cs-surface-hover)] animate-pulse" />
          ) : (
            <>
              <div className="w-[116px] h-[116px] rounded-[26%] bg-[var(--cs-surface-hover)] animate-pulse" />
              <div className="w-full max-w-[520px] h-[72px] sm:h-[96px] rounded-[28px] bg-[var(--cs-surface-hover)] animate-pulse" />
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="h-[38px] w-28 rounded-xl bg-[var(--cs-surface-hover)] animate-pulse" />
          <div className="h-[38px] w-32 rounded-xl bg-[var(--cs-surface-hover)] animate-pulse" />
          <div className="h-[38px] w-24 rounded-xl bg-[var(--cs-surface-hover)] animate-pulse" />
        </div>
      </div>
      <div className={`hidden lg:block w-[368px] xl:w-[392px] shrink-0 ${CARD_SURFACE} p-4 space-y-4 min-h-[420px]`}>
        <div className="grid grid-cols-4 gap-1.5">
          <div className="h-9 rounded-xl bg-[var(--cs-surface-hover)] animate-pulse" />
          <div className="h-9 rounded-xl bg-[var(--cs-surface-hover)] animate-pulse" />
          <div className="h-9 rounded-xl bg-[var(--cs-surface-hover)] animate-pulse" />
          <div className="h-9 rounded-xl bg-[var(--cs-surface-hover)] animate-pulse" />
        </div>
        <div className="h-24 rounded-xl bg-[var(--cs-surface-hover)] animate-pulse" />
        <div className="h-32 rounded-xl bg-[var(--cs-surface-hover)] animate-pulse" />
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
import {
  type AndroidSystemPalette,
  type ThemePreference,
  applyDocumentTheme,
  detectSystemDarkTheme,
  detectSystemPalette,
  getThemeButtonMeta,
  nextThemePreference,
  parseThemePreference,
  resolveIsDarkTheme,
  subscribeSystemPalette,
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

const STUDIO_MODE_STORAGE_KEY = 'cover_studio_active_mode_v1';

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
  const [systemPalette, setSystemPalette] = useState<AndroidSystemPalette | null>(() =>
    detectSystemPalette()
  );
  const isDark = resolveIsDarkTheme(themePreference, systemIsDark);
  const themeMountedRef = useRef(false);
  const themeButtonMeta = useMemo(
    () => getThemeButtonMeta(themePreference, isDark),
    [themePreference, isDark]
  );
  const handleCycleTheme = useCallback(() => {
    setThemePreference((prev) => nextThemePreference(prev, systemIsDark));
  }, [systemIsDark]);

  const [studioMode, setStudioMode] = useState<StudioMode>(() => {
    const savedMode = readStorage(STUDIO_MODE_STORAGE_KEY);
    return savedMode === 'covers' || savedMode === 'icons' || savedMode === 'dock'
      ? savedMode
      : 'covers';
  });
  useEffect(() => {
    writeStorage(STUDIO_MODE_STORAGE_KEY, studioMode);
  }, [studioMode]);
  const [visitedModes, setVisitedModes] = useState<{ icons: boolean; dock: boolean }>({
    icons: studioMode === 'icons',
    dock: studioMode === 'dock',
  });

  // Warm editor chunks during the first available idle windows. Imports remain
  // sequential to avoid a simultaneous parse/decode spike on lower-memory phones.
  useEffect(() => {
    let cancelled = false;
    const idleIds = new Set<number>();
    const timerIds = new Set<number>();
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const scheduleIdle = (fn: () => void) => {
      if (typeof win.requestIdleCallback === 'function') {
        const id = win.requestIdleCallback(() => {
          if (!cancelled) fn();
        }, { timeout: 1400 });
        idleIds.add(id);
        return;
      }

      const id = window.setTimeout(() => {
        if (!cancelled) fn();
      }, 250);
      timerIds.add(id);
    };

    // Preload and mount each editor progressively while the main thread is idle.
    // Mounting hidden editors lets their IndexedDB hydration and first canvas preview
    // finish before the user opens the mode. They remain mounted afterwards, so
    // switching modes does not recreate their state or reload their assets.
    scheduleIdle(() => {
      void loadIconEditor()
        .then(() => {
          if (!cancelled) {
            setVisitedModes((prev) => (prev.icons ? prev : { ...prev, icons: true }));
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) {
            scheduleIdle(() => {
              void loadDockEditor()
                .then(() => {
                  if (!cancelled) {
                    setVisitedModes((prev) => (prev.dock ? prev : { ...prev, dock: true }));
                  }
                })
                .catch(() => {});
            });
          }
        });
    });

    return () => {
      cancelled = true;
      timerIds.forEach((id) => window.clearTimeout(id));
      if (typeof win.cancelIdleCallback === 'function') {
        idleIds.forEach((id) => win.cancelIdleCallback?.(id));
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

  const iconHistoryRef = useRef<HistoryHandler | null>(null);
  const dockHistoryRef = useRef<HistoryHandler | null>(null);

  const registerIconHistory = useCallback((h: HistoryHandler | null) => {
    iconHistoryRef.current = h;
  }, []);
  const registerDockHistory = useCallback((h: HistoryHandler | null) => {
    dockHistoryRef.current = h;
  }, []);

  const [settings, setSettings] = useState<CoverSettings>(loadInitialSettings);
  const [items, setItems] = useState<CoverItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SidebarTabId>('background');
  const [mobileSheetTab, setMobileSheetTab] = useState<SidebarTabId | null>(null);
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [exportOptions, setExportOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [favorites, setFavorites] = useState<FavoriteGradient[]>(loadFavorites);

  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string | null>(null);
  const [customLogoImg, setCustomLogoImg] = useState<HTMLImageElement | null>(null);
  const [customFont, setCustomFont] = useState<CustomFontData | null>(null);

  const [gridOpen, setGridOpen] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [autosaveLabel, setAutosaveLabel] = useState('Автосохранение включено');
  const [isHydrating, setIsHydrating] = useState(true);
  const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null);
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
  const workspaceReadyRef = useRef(false);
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
        if (!workspaceReadyRef.current) {
          throw new Error('Сохранение заблокировано: рабочее пространство ещё не восстановлено');
        }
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
    let frameId: number | null = null;
    let buttonVisible = false;

    const updateScrollButton = () => {
      frameId = null;
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      const nextVisible = y > 240;
      // Avoid scheduling React work for every scroll event. The button only
      // needs an update when crossing its visibility threshold.
      if (nextVisible !== buttonVisible) {
        buttonVisible = nextVisible;
        setShowScrollTop(nextVisible);
      }
    };

    const onScroll = () => {
      if (frameId !== null) return;
      frameId = window.requestAnimationFrame(updateScrollButton);
    };

    updateScrollButton();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frameId !== null) window.cancelAnimationFrame(frameId);
    };
  }, []);

  useEffect(() => {
    const unsubTheme = subscribeSystemTheme((nextDark) => {
      setSystemIsDark(nextDark);
    });
    const unsubPalette = subscribeSystemPalette((nextPalette) => {
      setSystemPalette(nextPalette);
    });
    return () => {
      unsubTheme();
      unsubPalette();
    };
  }, []);

  useEffect(() => {
    const animate = themeMountedRef.current;
    themeMountedRef.current = true;
    applyDocumentTheme(isDark, animate, systemPalette);
    writeStorage(THEME_MODE_STORAGE_KEY, themePreference);
    writeStorage(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    syncAndroidThemeBridge(themePreference, isDark);
  }, [isDark, themePreference, systemPalette]);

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
    if (!workspaceReadyRef.current) return;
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
    if (!workspaceReadyRef.current) {
      return Promise.resolve(false);
    }
    return saveRunnerRef.current ? saveRunnerRef.current.flush() : Promise.resolve(true);
  }, []);

  // Restore the saved workspace; never treat a read/hydration failure as a fresh install.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const stored = await loadWorkspaceFromIndexedDb();
        if (!alive) return;
        if (stored !== null && stored !== undefined) {
          const payload = await hydrateProjectPayload(stored);
          if (!alive) return;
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
            try {
              await registerCustomFontFace(payload.customFont);
            } catch {
              if (alive) pushToast('Проект восстановлен, но пользовательский шрифт не удалось загрузить.', 'info');
            }
            if (!alive) return;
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
        } else {
          const base = loadInitialSettings();
          settingsRef.current = base;
          itemsRef.current = [];
          customLogoRef.current = null;
          customFontRef.current = null;
          setItems([]);
          setSelectedId(null);
          pushCoversHistory(base, []);
          saveRunnerRef.current?.markSynced();
        }

        if (alive) {
          workspaceReadyRef.current = true;
          setWorkspaceLoadError(null);
        }
      } catch (err) {
        if (alive) {
          workspaceReadyRef.current = false;
          setWorkspaceLoadError(
            err instanceof Error
              ? err.message
              : 'Не удалось восстановить сохранённый проект.'
          );
          setAutosaveLabel('Проект не загружен — сохранение заблокировано');
        }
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
    if (isHydrating || !workspaceReadyRef.current || !saveRunnerRef.current?.hasPending()) return;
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
  }, [isHydrating, workspaceLoadError, settings, items, customLogoDataUrl, customFont]);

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

  // Keep effective settings stable across UI-only state changes. A sheet close
  // must not hand fresh objects to every CoverCard or trigger canvas rerenders.
  const effectiveSettingsById = useMemo(
    () => new Map(items.map((item) => [item.id, mergeSettings(settings, item.overrides)])),
    [items, settings]
  );
  const getEffectiveSettings = useCallback(
    (item: CoverItem) =>
      effectiveSettingsById.get(item.id) ?? mergeSettings(settings, item.overrides),
    [effectiveSettingsById, settings]
  );
  const pinnedCoverSettings = useMemo(
    () => (selectedCover ? getEffectiveSettings(selectedCover) : null),
    [selectedCover, getEffectiveSettings]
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
      if (tab === 'background') {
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
    else if (studioMode === 'covers') undoCovers();
  };

  const handleGlobalRedo = () => {
    if (studioMode === 'icons') iconHistoryRef.current?.redo();
    else if (studioMode === 'dock') dockHistoryRef.current?.redo();
    else if (studioMode === 'covers') redoCovers();
  };

  const switchStudioMode = (mode: StudioMode) => {
    writeStorage(STUDIO_MODE_STORAGE_KEY, mode);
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

  if (isHydrating) {
    return (
      <main className="min-h-dvh bg-[var(--cs-bg)] text-[var(--cs-text)] flex items-center justify-center p-6">
        <div role="status" aria-live="polite" className="max-w-sm text-center space-y-3">
          <div className="mx-auto h-8 w-8 rounded-full border-2 border-[var(--cs-border)] border-t-[var(--cs-accent)] animate-spin" />
          <p className="font-semibold">Восстановление сохранённого проекта…</p>
          <p className="text-sm text-[var(--cs-muted)]">Пожалуйста, не закрывайте приложение.</p>
        </div>
      </main>
    );
  }

  if (workspaceLoadError) {
    return (
      <main className="min-h-dvh bg-[var(--cs-bg)] text-[var(--cs-text)] flex items-center justify-center p-6">
        <section role="alert" className="w-full max-w-md rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-5 space-y-4">
          <div className="space-y-2">
            <h1 className="text-lg font-bold">Не удалось восстановить проект</h1>
            <p className="text-sm text-[var(--cs-muted)]">
              Сохранённые данные не изменены. Автосохранение заблокировано, чтобы не перезаписать их пустым проектом.
            </p>
            <p className="text-xs text-[var(--cs-muted)] break-words">{workspaceLoadError}</p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full rounded-xl px-4 py-3 font-semibold bg-[var(--cs-accent)] text-white"
          >
            Повторить восстановление
          </button>
          <p className="text-xs text-[var(--cs-muted)]">
            Не очищайте данные приложения и кэш браузера: это может удалить локальные проекты.
          </p>
        </section>
      </main>
    );
  }

  const renderMobileBottomNav = (embedded = false) => (
    <nav
      aria-label="Мобильная навигация"
      className={embedded
        ? 'cs-mobile-tools-dock cs-mobile-sheet-dock grid grid-cols-5 items-center gap-1'
        : `${MOBILE_NAV_BAR} touch-manipulation grid-cols-5`}
    >
      {COVER_SIDEBAR_TABS.slice(0, 2).map((t) => {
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
            className={`cs-mobile-nav-item touch-manipulation min-w-0 w-full h-12 px-0 flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
              active
                ? 'text-[var(--cs-accent-text)]'
                : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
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
        className="cs-mobile-nav-action min-w-0 w-full h-12 px-0 flex flex-col items-center justify-center gap-1 rounded-xl text-[var(--cs-accent-text)] hover:bg-[var(--cs-accent-soft)] active:scale-95 transition-all disabled:opacity-35"
      >
        <span className="w-7 h-5 rounded-md bg-[var(--cs-accent)] text-[var(--cs-accent-fg)] flex items-center justify-center shrink-0 shadow-xs">
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
        </span>
        <span className="whitespace-nowrap text-[9.5px] min-[360px]:text-[10px] min-[390px]:text-[11px] leading-none font-semibold tracking-[-0.015em]">
          Новая
        </span>
      </button>
      {COVER_SIDEBAR_TABS.slice(2).map((t) => {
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
            className={`cs-mobile-nav-item touch-manipulation min-w-0 w-full h-12 px-0 flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
              active
                ? 'text-[var(--cs-accent-text)]'
                : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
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
    </nav>
  );


  return (
    <div className="cs-app-shell min-h-dvh bg-[var(--cs-bg)] text-[var(--cs-text)] flex flex-col">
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
        className="cs-app-header fixed top-0 left-0 right-0 z-40 border-b border-[var(--cs-border)] bg-[var(--cs-bg)] pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
      >
        <div className="cs-app-header-row max-w-[1440px] mx-auto px-3 md:px-4 lg:px-6 min-h-[50px] md:min-h-[62px] lg:min-h-[66px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 lg:gap-4 min-w-0">
            <span className="cs-brand-title text-[15px] md:text-base lg:text-lg font-bold tracking-tight text-[var(--cs-text)] whitespace-nowrap shrink-0">
              Cover Studio
            </span>

            {/* Desktop 3-mode switcher */}
            <div
              role="group"
              aria-label="Режим студии"
              className="cs-mode-switcher hidden md:inline-flex items-center p-1 rounded-[17px] border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] gap-1 shrink-0"
            >
              {(
                [
                  { id: 'covers', label: 'Обложки' },
                  { id: 'icons', label: 'Иконки' },
                  { id: 'dock', label: 'Док-бар' },
                ] as const
              ).map((m) => {
                const active = studioMode === m.id;
                const ModeIcon = m.id === 'covers' ? ImagePlus : m.id === 'icons' ? Shapes : Layers;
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
                    className={`cs-mode-tab min-h-[38px] px-3.5 rounded-[13px] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[var(--cs-surface)] text-[var(--cs-accent-text)] shadow-xs'
                        : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                    }`}
                  >
                    <ModeIcon className="w-4 h-4 shrink-0" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Header Right Toolbar (Help, Undo, Redo, Grid in Covers, Theme) */}
          <nav
            aria-label="Инструменты студии"
            className="cs-header-actions flex items-center gap-1 md:gap-1.5 text-xs font-medium text-[var(--cs-text-muted)] shrink-0"
          >
            <button
              type="button"
              onClick={() => setHelpOpen((open) => !open)}
              aria-label="Справка по текущему режиму"
              aria-expanded={helpOpen}
              aria-haspopup="dialog"
              className="md:hidden min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-[var(--cs-accent-text)] hover:bg-[var(--cs-accent-soft)] transition-colors shrink-0"
            >
              <span className="w-5 h-5 rounded-full bg-[var(--cs-accent)] text-[var(--cs-accent-fg)] flex items-center justify-center text-[11px] font-bold leading-none">
                ?
              </span>
            </button>
            <button
              type="button"
              disabled={!activeHistoryStatus.canUndo}
              onClick={handleGlobalUndo}
              aria-label="Шаг назад"
              title="Назад"
              className="min-h-[34px] min-w-[34px] md:min-h-[38px] px-1.5 sm:px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
            >
              <Undo2 className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Назад</span>
            </button>
            <button
              type="button"
              disabled={!activeHistoryStatus.canRedo}
              onClick={handleGlobalRedo}
              aria-label="Шаг вперёд"
              title="Вперёд"
              className="min-h-[34px] min-w-[34px] md:min-h-[38px] px-1.5 sm:px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
            >
              <Redo2 className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Вперёд</span>
            </button>
            {studioMode === 'covers' && (
              <button
                type="button"
                disabled={!items.length}
                onClick={() => setGridOpen(true)}
                aria-label="Открыть сетку 3×3"
                title="Сетка"
                className="min-h-[34px] min-w-[34px] md:min-h-[38px] px-1.5 sm:px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
              >
                <Grid className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Сетка</span>
              </button>
            )}
            <button
              type="button"
              data-testid="theme-toggle-desktop"
              data-theme-mode={themePreference}
              onClick={handleCycleTheme}
              aria-label={themeButtonMeta.ariaLabel}
              title={themeButtonMeta.title}
              className="hidden md:inline-flex min-h-[38px] px-2.5 rounded-lg items-center gap-1.5 hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] transition-colors whitespace-nowrap shrink-0"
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
            <button
              type="button"
              data-testid="theme-toggle-mobile"
              data-theme-mode={themePreference}
              onClick={handleCycleTheme}
              aria-label={themeButtonMeta.ariaLabel}
              title={themeButtonMeta.title}
              className="md:hidden min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] transition-colors shrink-0"
            >
              {themePreference === 'system' ? (
                <Monitor className="w-4 h-4" />
              ) : isDark ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4" />
              )}
            </button>
          </nav>
        </div>

        {/* Mobile 3-mode Switcher */}
        <div className="cs-mobile-mode-wrap md:hidden px-3 pb-2">
          <div
            role="group"
            aria-label="Режим студии (мобильный)"
            className="cs-mobile-mode-switcher grid grid-cols-3 gap-1 p-1 rounded-[17px] border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)]"
          >
            {(
              [
                { id: 'covers', label: 'Обложки' },
                { id: 'icons', label: 'Иконки' },
                { id: 'dock', label: 'Док-бар' },
              ] as const
            ).map((m) => {
              const active = studioMode === m.id;
              const ModeIcon = m.id === 'covers' ? ImagePlus : m.id === 'icons' ? Shapes : Layers;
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
                  className={`cs-mode-tab-mobile min-h-[40px] px-2 rounded-[12px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                    active
                      ? 'bg-[var(--cs-surface)] text-[var(--cs-accent-text)] shadow-xs'
                      : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                  }`}
                >
                  <ModeIcon className="w-4 h-4 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Mobile On-Demand Help Dialog */}
      {helpOpen && (
        <div
          className="cs-motion-overlay md:hidden fixed inset-0 z-[110] flex items-start justify-center bg-[var(--cs-overlay)] px-3 pt-[calc(var(--cs-header-h,124px)+8px)] pb-[calc(24px+env(safe-area-inset-bottom))] pl-[calc(12px+env(safe-area-inset-left))] pr-[calc(12px+env(safe-area-inset-right))]"
          role="presentation"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-help-title"
            className="cs-motion-panel w-full max-w-md rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] text-[var(--cs-text)] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--cs-border-subtle)]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-full bg-[var(--cs-accent)] text-[var(--cs-accent-fg)] flex items-center justify-center text-xs font-bold shrink-0">
                  ?
                </span>
                <h2
                  id="studio-help-title"
                  className="text-sm font-semibold text-[var(--cs-text)] truncate"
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
                className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)] transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {studioMode === 'covers' ? (
              <ol className="pt-3 space-y-2 text-xs leading-relaxed text-[var(--cs-text-muted)] list-decimal list-inside">
                <li><strong className="text-[var(--cs-text)]">Добавьте основу:</strong> нажмите «+ Новая» на нижней панели или загрузите свои фотографии и выберите градиент в разделе «Фон».</li>
                <li><strong className="text-[var(--cs-text)]">Настройте дизайн:</strong> меняйте цвета, эффекты, форму, макет, логотип и текст в разделах «Фон», «Эффекты» и «Текст».</li>
                <li><strong className="text-[var(--cs-text)]">Работайте прямо на обложке:</strong> перетаскивайте фон или текст; двумя пальцами меняйте масштаб. В «Кадр / Зум» можно точно настроить изображение.</li>
                <li><strong className="text-[var(--cs-text)]">Сохраните результат:</strong> выберите PNG, JPEG или WebP и разрешение в разделе «Сохранить» либо скачайте все обложки одним ZIP.</li>
              </ol>
            ) : studioMode === 'icons' ? (
              <ol className="pt-3 space-y-2 text-xs leading-relaxed text-[var(--cs-text-muted)] list-decimal list-inside">
                <li><strong className="text-[var(--cs-text)]">Выберите фон:</strong> откройте «Фон» и задайте цвет, градиент или фотографию.</li>
                <li><strong className="text-[var(--cs-text)]">Настройте значок:</strong> в разделах «Картинка» и «Форма» задайте слои, отступы, форму и блик.</li>
                <li><strong className="text-[var(--cs-text)]">Сохраните результат:</strong> откройте раздел «Сохранить» на нижней панели и выберите нужный формат PNG.</li>
              </ol>
            ) : (
              <ol className="pt-3 space-y-2 text-xs leading-relaxed text-[var(--cs-text-muted)] list-decimal list-inside">
                <li><strong className="text-[var(--cs-text)]">Выберите стиль:</strong> откройте «Док-бар» и настройте прозрачность, цвет или фото.</li>
                <li><strong className="text-[var(--cs-text)]">Добавьте оформление:</strong> в «Обоях» выберите фон сцены, а в «Иконке» настройте цвет, прозрачность, форму и PNG-слой.</li>
                <li><strong className="text-[var(--cs-text)]">Сохраните результат:</strong> откройте раздел «Сохранить» на нижней панели для скачивания PNG или ZIP-набора.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="mt-4 w-full min-h-[40px] rounded-xl bg-[var(--cs-accent)] hover:bg-[var(--cs-accent-hover)] text-[var(--cs-accent-fg)] text-xs font-semibold transition-colors shadow-xs"
            >
              Понятно
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="cs-main-workspace flex-1 max-w-[1440px] w-full mx-auto px-3 md:px-4 lg:px-6 pt-[calc(var(--cs-header-h,92px)+10px)] md:pt-[calc(76px+env(safe-area-inset-top))] lg:pt-[calc(84px+env(safe-area-inset-top))] pb-[calc(96px+env(safe-area-inset-bottom,0px))] pl-[calc(12px+env(safe-area-inset-left))] pr-[calc(12px+env(safe-area-inset-right))]">
        <details className="hidden md:block mb-4 group rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] transition-colors">
          <summary className="min-h-11 px-4 flex items-center gap-2.5 cursor-pointer list-none text-sm font-semibold text-[var(--cs-text)] [&::-webkit-details-marker]:hidden">
            <span className="w-6 h-6 rounded-full bg-[var(--cs-accent)] text-[var(--cs-accent-fg)] flex items-center justify-center text-xs font-bold shrink-0 shadow-xs">?</span>
            <span className="flex-1">
              {studioMode === 'covers' ? 'Как создать обложки?' : studioMode === 'icons' ? 'Как сделать иконку?' : 'Как оформить док-бар?'}
            </span>
            <ChevronDown className="w-4 h-4 text-[var(--cs-text-muted)] transition-transform group-open:rotate-180" />
          </summary>
          {studioMode === 'covers' ? (
            <ol className="px-4 pb-3.5 pt-2 space-y-2 text-xs leading-relaxed text-[var(--cs-text-muted)] list-decimal list-inside border-t border-[var(--cs-border-subtle)] mt-1">
              <li><strong className="text-[var(--cs-text)]">Добавьте основу:</strong> создайте новую обложку, загрузите свои фотографии или настройте живой градиент в разделе «Фон».</li>
              <li><strong className="text-[var(--cs-text)]">Настройте дизайн:</strong> меняйте форму, элементы макета, логотип, дополнительные слои, эффекты и типографику в разделах «Фон», «Эффекты» и «Текст».</li>
              <li><strong className="text-[var(--cs-text)]">Работайте прямо на обложке:</strong> перетаскивайте фон или текст; двумя пальцами меняйте масштаб. В «Кадр / Зум» можно точно настроить изображение.</li>
              <li><strong className="text-[var(--cs-text)]">Сохраните результат:</strong> выберите PNG, JPEG или WebP и разрешение в разделе «Сохранить» либо скачайте все обложки одним ZIP.</li>
            </ol>
          ) : studioMode === 'icons' ? (
            <ol className="px-4 pb-3.5 pt-2 space-y-2 text-xs leading-relaxed text-[var(--cs-text-muted)] list-decimal list-inside border-t border-[var(--cs-border-subtle)] mt-1">
              <li><strong className="text-[var(--cs-text)]">Выберите фон:</strong> откройте «Фон» и задайте цвет, градиент или фотографию.</li>
              <li><strong className="text-[var(--cs-text)]">Настройте значок:</strong> в разделах «Картинка» и «Форма» задайте слои, отступы, форму и блик.</li>
              <li><strong className="text-[var(--cs-text)]">Сохраните результат:</strong> откройте раздел «Сохранить» на панели справа и выберите нужный формат PNG.</li>
            </ol>
          ) : (
            <ol className="px-4 pb-3.5 pt-2 space-y-2 text-xs leading-relaxed text-[var(--cs-text-muted)] list-decimal list-inside border-t border-[var(--cs-border-subtle)] mt-1">
              <li><strong className="text-[var(--cs-text)]">Выберите стиль:</strong> откройте «Док-бар» и настройте прозрачность, цвет или фото.</li>
              <li><strong className="text-[var(--cs-text)]">Добавьте оформление:</strong> в «Обоях» выберите фон сцены, а в «Иконке» настройте цвет, прозрачность, форму и PNG-слой.</li>
              <li><strong className="text-[var(--cs-text)]">Сохраните результат:</strong> откройте раздел «Сохранить» на панели справа для скачивания PNG или ZIP-набора.</li>
            </ol>
          )}
        </details>

        {(visitedModes.icons || studioMode === 'icons') && (
          <div
            className={studioMode === 'icons' ? 'cs-studio-mode-enter' : 'hidden'}
            aria-hidden={studioMode !== 'icons' || undefined}
          >
            <Suspense fallback={<EditorModeSkeleton mode="icons" />}>
              <IconEditor
                onToast={pushToast}
                onRegisterHistory={registerIconHistory}
                onHistoryChange={setIconHistoryStatus}
              />
            </Suspense>
          </div>
        )}

        {(visitedModes.dock || studioMode === 'dock') && (
          <div
            className={studioMode === 'dock' ? 'cs-studio-mode-enter' : 'hidden'}
            aria-hidden={studioMode !== 'dock' || undefined}
          >
            <Suspense fallback={<EditorModeSkeleton mode="dock" />}>
              <DockEditor
                isDark={isDark}
                onToast={pushToast}
                onRegisterHistory={registerDockHistory}
                onHistoryChange={setDockHistoryStatus}
              />
            </Suspense>
          </div>
        )}

        <div
          className={
            studioMode === 'covers' ? 'cs-studio-mode-enter flex flex-col lg:flex-row lg:items-start gap-6 cs-cover-layout' : 'hidden'
          }
          aria-hidden={studioMode !== 'covers' || undefined}
        >
            {/* Left Covers Workspace */}
            <div className="cs-gallery-column flex-1 min-w-0 space-y-4">
              <div className="cs-gallery-meta flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[var(--cs-text-muted)] tabular-nums whitespace-nowrap">
                  <span className="font-semibold text-[var(--cs-text)]">
                    Обложки: {items.length}/{MAX_COVERS}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{exportOptions.resolution} px {exportOptions.format.toUpperCase()}</span>
                </div>
                <span className="hidden sm:inline text-[11px] text-[var(--cs-text-muted)] truncate">
                  {autosaveLabel}
                </span>
              </div>

              {items.length === 0 ? (
                <div className="cs-empty-state rounded-[26px] border border-dashed border-[var(--cs-border-strong)] bg-[var(--cs-surface)] px-6 py-14 flex flex-col items-center justify-center text-center gap-4">
                  <div className="space-y-1 max-w-sm">
                    <h2 className="text-base font-semibold text-[var(--cs-text)]">
                      Пока нет обложек
                    </h2>
                    <p className="text-sm text-[var(--cs-text-muted)] leading-relaxed">
                      Загрузите до 9 фотографий или создайте обложку с живым градиентом и эффектом жидкого стекла.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-[380px] pt-1">
                    <button
                      type="button"
                      onClick={handleAddGradient}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[var(--cs-accent)] hover:bg-[var(--cs-accent-hover)] active:scale-[0.98] text-[var(--cs-accent-fg)] text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-all whitespace-nowrap"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>Создать градиент</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => starterUploadRef.current?.click()}
                      className="w-full min-h-[46px] px-4 rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-[var(--cs-surface-hover)] active:scale-[0.98] transition-all whitespace-nowrap"
                    >
                      <ImagePlus className="w-4 h-4 shrink-0" />
                      <span>Выбрать фото</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  data-testid="cover-grid"
                  className="cs-cover-grid grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4"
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
              className={`${SIDEBAR_ASIDE} cs-settings-rail`}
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
        className={`fixed right-[calc(16px+env(safe-area-inset-right))] lg:right-[calc(24px+env(safe-area-inset-right))] bottom-[calc(72px+env(safe-area-inset-bottom))] lg:bottom-[calc(24px+env(safe-area-inset-bottom))] z-30 w-11 h-11 rounded-full border border-[var(--cs-border-strong)] bg-[var(--cs-surface)] text-[var(--cs-text)] shadow-lg hover:bg-[var(--cs-accent)] hover:border-[var(--cs-accent)] hover:text-[var(--cs-accent-fg)] active:scale-95 flex items-center justify-center transition-all duration-200 ${
          showScrollTop && !mobileSheetTab && !gridOpen
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        <ArrowUp className="w-5 h-5" />
      </button>

      {/* Mobile Covers Split-Screen Sheet with Pinned Live Cover Preview */}
      <MobileBottomSheet
        open={studioMode === 'covers' && Boolean(mobileSheetTab)}
        title={mobileSheetTab ? COVER_MOBILE_SHEET_TITLES[mobileSheetTab] : ''}
        titleId="mobile-sheet-title"
        onClose={() => setMobileSheetTab(null)}
        bottomOffset="0px"
        bottomNavigation={renderMobileBottomNav(true)}
        scrollTestId="mobile-cover-sheet-scroll"
        pinnedPreview={
          selectedCover ? (
            <PinnedCoverPreview
              item={selectedCover}
              index={Math.max(0, items.findIndex((x) => x.id === selectedCover.id))}
              total={items.length}
              settings={pinnedCoverSettings ?? DEFAULT_COVER_SETTINGS}
              customLogoImg={customLogoImg}
              customFontFamily={customFont?.family ?? null}
              onDismiss={() => setMobileSheetTab(null)}
            />
          ) : undefined
        }
      >
        <CoverSidebar
          activeTab={activeTab}
          onChangeTab={(t) => {
            setActiveTab(t);
            setMobileSheetTab(t);
          }}
          hideTabs
          {...sidebarSharedProps}
        />
      </MobileBottomSheet>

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



      {/* Keep the dock floating only when its matching sheet is closed. When open,
          the same dock is rendered as the sheet footer to form one continuous surface. */}
      {studioMode === 'covers' && !mobileSheetTab && renderMobileBottomNav(false)}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

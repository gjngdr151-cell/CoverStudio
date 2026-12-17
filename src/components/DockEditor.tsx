import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Download,
  Droplets,
  ImagePlus,
  Layers,
  RotateCcw,
  Shapes,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  DockBarStyleSettings,
  DockIconStyleSettings,
  DockSettings,
  DockTabId,
  HistoryHandler,
  HistoryStatus,
  IconOverlayFit,
  ToastItem,
} from '../types/studio';
import {
  DEFAULT_DOCK_BAR_STYLE,
  DEFAULT_DOCK_ICON_STYLE,
  DEFAULT_DOCK_SETTINGS,
  DOCK_CANVAS_H,
  DOCK_CANVAS_W,
  DOCK_CAPSULE_H,
  DOCK_CAPSULE_W,
  DOCK_ICON_SHAPE_OPTIONS,
  DOCK_ICON_SIZE,
  DOCK_WALLPAPER_PRESETS,
  computeDockGlassVars,
  exportDockOrIconDataUrl,
  exportDockOrIconPng,
  getDockExportFilename,
  renderDockBarCanvas,
  renderDockIconCanvas,
  sanitizeDockSettings,
  syncBarPatchToDockSettings,
  syncIconPatchToDockSettings,
} from '../utils/dockRenderer';
import {
  MAX_ICON_SIZE,
  MIN_ICON_SIZE,
  clampIconSize,
  computeIconFitFromImage,
  getIconShapeClipPath,
} from '../utils/iconRenderer';
import {
  type DockAssetSlot,
  clearDockAssetsFromDb,
  deleteDockAssetFromDb,
  imageToPngBlob,
  loadDockAssetsFromDb,
  loadImageFile,
  readStorage,
  saveDockAssetToDb,
  writeStorage,
} from '../utils/storage';
import { clamp } from '../utils/color';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_STAGE_SECONDARY,
  CARD_SURFACE,
  DESKTOP_TAB_TRACK,
  MOBILE_NAV_BAR,
  SIDEBAR_ASIDE,
  STAGE_SPEC_CHIP,
  getDesktopTabClass,
  getOptionChipClass,
  useIsDesktop,
} from '../utils/uiConstants';
import { createZipBlob, dataUrlToBytes, triggerBlobDownload } from '../utils/zip';
import { CutoutModal } from './CutoutModal';
import { DOCK_BAR_BG_LABELS, DockBarPanel, type DockBarSubTab } from './DockBarPanel';
import { DOCK_ICON_BG_LABELS, DockIconPanel, type DockIconSubTab } from './DockIconPanel';
import { IconSizeControl } from './IconSizeControl';
import { MobileBottomSheet } from './MobileBottomSheet';

const DOCK_SETTINGS_KEY = 'cover_studio_dock_settings_v1';
const DOCK_EDITOR_VIEW_STATE_KEY = 'cover_studio_dock_editor_view_v1';
const DOCK_WALLPAPER_THEME_MIGRATION_KEY = 'cover_studio_dock_wallpaper_theme_auto_v1';
const DOCK_CONTOUR_DEFAULT_MIGRATION_KEY = 'cover_studio_dock_contour_default_zero_v1';

interface DockEditorViewState {
  activeTab: DockTabId;
  barSubTab: DockBarSubTab;
  iconSubTab: DockIconSubTab;
}

const DEFAULT_DOCK_EDITOR_VIEW_STATE: DockEditorViewState = {
  activeTab: 'optics',
  barSubTab: 'style',
  iconSubTab: 'style',
};

function loadDockEditorViewState(): DockEditorViewState {
  try {
    const raw = readStorage(DOCK_EDITOR_VIEW_STATE_KEY);
    if (!raw) return DEFAULT_DOCK_EDITOR_VIEW_STATE;
    const value = JSON.parse(raw) as Record<string, unknown>;
    return {
      activeTab:
        value.activeTab === 'optics' || value.activeTab === 'lens' ||
        value.activeTab === 'icon' || value.activeTab === 'export'
          ? value.activeTab
          : DEFAULT_DOCK_EDITOR_VIEW_STATE.activeTab,
      barSubTab:
        value.barSubTab === 'style' || value.barSubTab === 'shape'
          ? value.barSubTab
          : DEFAULT_DOCK_EDITOR_VIEW_STATE.barSubTab,
      iconSubTab:
        value.iconSubTab === 'style' || value.iconSubTab === 'shape' || value.iconSubTab === 'overlay'
          ? value.iconSubTab
          : DEFAULT_DOCK_EDITOR_VIEW_STATE.iconSubTab,
    };
  } catch {
    return DEFAULT_DOCK_EDITOR_VIEW_STATE;
  }
}

const DOCK_TABS: { id: DockTabId; label: string; mobileLabel: string; icon: typeof Sparkles }[] = [
  { id: 'optics', label: 'Док-бар', mobileLabel: 'Док-бар', icon: Sparkles },
  { id: 'lens', label: 'Обои и фон', mobileLabel: 'Обои', icon: Layers },
  { id: 'icon', label: 'Иконка', mobileLabel: 'Иконка', icon: Shapes },
  { id: 'export', label: 'Сохранить', mobileLabel: 'Сохранить', icon: Download },
];

const DOCK_TAB_TITLES: Record<DockTabId, string> = {
  optics: 'Стили док-бара',
  lens: 'Обои и сцена',
  icon: 'Стиль иконки',
  export: 'Сохранить док-бар',
};

interface DockEditorProps {
  isDark: boolean;
  onToast: (text: string, tone?: ToastItem['tone']) => void;
  onRegisterHistory?: (handler: HistoryHandler | null) => void;
  onHistoryChange?: (status: HistoryStatus) => void;
}

export function DockEditor({
  isDark,
  onToast,
  onRegisterHistory,
  onHistoryChange,
}: DockEditorProps) {
  const [settings, setSettings] = useState<DockSettings>(() => {
    try {
      const saved = readStorage(DOCK_SETTINGS_KEY);
      if (!saved) {
        writeStorage(DOCK_WALLPAPER_THEME_MIGRATION_KEY, '1');
        writeStorage(DOCK_CONTOUR_DEFAULT_MIGRATION_KEY, '1');
        return { ...DEFAULT_DOCK_SETTINGS };
      }
      const restored = sanitizeDockSettings(JSON.parse(saved));
      // One-time migration: the former default was 192 px. Upgrade only untouched
      // default-sized icons; preserve any custom size chosen by the user.
      const migrationKey = 'cover_studio_dock_icon_500_default_migrated_v1';
      if (readStorage(migrationKey) !== '1') {
        if (restored.iconSize === 192) {
          restored.iconSize = 500;
          writeStorage(DOCK_SETTINGS_KEY, JSON.stringify(restored));
        }
        writeStorage(migrationKey, '1');
      }
      // On the first version with theme-aware wallpapers, switch built-in
      // selections to automatic mode. Keep an intentionally loaded user image.
      if (readStorage(DOCK_WALLPAPER_THEME_MIGRATION_KEY) !== '1') {
        if (restored.bgPreset !== 'custom') {
          restored.bgPreset = 'auto';
          writeStorage(DOCK_SETTINGS_KEY, JSON.stringify(restored));
        }
        writeStorage(DOCK_WALLPAPER_THEME_MIGRATION_KEY, '1');
      }
      // Replace only the previous untouched default; custom contour settings remain intact.
      if (readStorage(DOCK_CONTOUR_DEFAULT_MIGRATION_KEY) !== '1') {
        if (restored.borderWidth === 2) {
          restored.borderWidth = 0;
        }
        writeStorage(DOCK_CONTOUR_DEFAULT_MIGRATION_KEY, '1');
      }
      const normalized = JSON.stringify(restored);
      if (normalized !== saved) writeStorage(DOCK_SETTINGS_KEY, normalized);
      return restored;
    } catch {
      return { ...DEFAULT_DOCK_SETTINGS };
    }
  });
  const [initialViewState] = useState<DockEditorViewState>(loadDockEditorViewState);
  const [activeTab, setActiveTab] = useState<DockTabId>(initialViewState.activeTab);
  const [barSubTab, setBarSubTab] = useState<DockBarSubTab>(initialViewState.barSubTab);
  const [iconSubTab, setIconSubTab] = useState<DockIconSubTab>(initialViewState.iconSubTab);
  const [mobileSheetTab, setMobileSheetTab] = useState<DockTabId | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [customBgName, setCustomBgName] = useState('');

  const [barBgPhotoImg, setBarBgPhotoImg] = useState<HTMLImageElement | null>(null);
  const [barBgPhotoName, setBarBgPhotoName] = useState('');

  const [iconBgPhotoImg, setIconBgPhotoImg] = useState<HTMLImageElement | null>(null);
  const [iconOverlayImg, setIconOverlayImg] = useState<HTMLImageElement | null>(null);
  const [iconOverlayName, setIconOverlayName] = useState('');
  const [cutoutOpen, setCutoutOpen] = useState(false);
  const [cutoutImg, setCutoutImg] = useState<HTMLImageElement | null>(null);
  const [cutoutName, setCutoutName] = useState('');

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const dockCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const iconCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const barBgPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const iconOverlayInputRef = useRef<HTMLInputElement | null>(null);
  const iconCutoutInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    target: 'icon' | 'bar';
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const dragMovedRef = useRef(false);
  const [dockScale, setDockScale] = useState(0.75);

  const settingsRef = useRef<DockSettings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const lastPersistedJsonRef = useRef<string | null>(null);
  const storageErrorNotifiedRef = useRef(false);

  const persistDockSettingsNow = useCallback((target: DockSettings, notifyError = true) => {
    try {
      const serialized = JSON.stringify(target);
      if (serialized === lastPersistedJsonRef.current) return;
      const ok = writeStorage(DOCK_SETTINGS_KEY, serialized);
      if (ok) {
        lastPersistedJsonRef.current = serialized;
        storageErrorNotifiedRef.current = false;
      } else if (notifyError && !storageErrorNotifiedRef.current) {
        storageErrorNotifiedRef.current = true;
        onToastRef.current(
          'Не удалось сохранить настройки док-бара в локальное хранилище',
          'error'
        );
      }
    } catch {
      if (notifyError && !storageErrorNotifiedRef.current) {
        storageErrorNotifiedRef.current = true;
        onToastRef.current(
          'Не удалось сохранить настройки док-бара в локальное хранилище',
          'error'
        );
      }
    }
  }, []);

  useEffect(() => {
    persistDockSettingsNow(settings, true);
  }, [settings, persistDockSettingsNow]);

  useEffect(() => {
    const viewState: DockEditorViewState = { activeTab, barSubTab, iconSubTab };
    writeStorage(DOCK_EDITOR_VIEW_STATE_KEY, JSON.stringify(viewState));
  }, [activeTab, barSubTab, iconSubTab]);

  useEffect(() => {
    const flushDock = () => {
      persistDockSettingsNow(settingsRef.current, false);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushDock();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushDock);
    window.addEventListener('beforeunload', flushDock);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushDock);
      window.removeEventListener('beforeunload', flushDock);
      flushDock();
    };
  }, [persistDockSettingsNow]);

  const historyRef = useRef<DockSettings[]>([settings]);
  const historyIdxRef = useRef(0);
  const isUndoingRef = useRef(false);

  const syncHistoryStatus = useCallback(() => {
    onHistoryChange?.({
      canUndo: historyIdxRef.current > 0,
      canRedo: historyIdxRef.current < historyRef.current.length - 1,
    });
  }, [onHistoryChange]);

  const commitSettings = useCallback(
    (updater: Partial<DockSettings> | ((prev: DockSettings) => DockSettings)) => {
      const prev = settingsRef.current;
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      settingsRef.current = next;
      setSettings(next);
      persistDockSettingsNow(next, true);
      if (!isUndoingRef.current) {
        const slice = historyRef.current.slice(0, historyIdxRef.current + 1);
        slice.push(next);
        if (slice.length > 40) slice.shift();
        historyRef.current = slice;
        historyIdxRef.current = slice.length - 1;
        syncHistoryStatus();
      }
    },
    [persistDockSettingsNow, syncHistoryStatus]
  );

  const undo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    isUndoingRef.current = true;
    historyIdxRef.current -= 1;
    const target = historyRef.current[historyIdxRef.current];
    settingsRef.current = target;
    setSettings(target);
    persistDockSettingsNow(target, true);
    syncHistoryStatus();
    requestAnimationFrame(() => {
      isUndoingRef.current = false;
    });
  }, [persistDockSettingsNow, syncHistoryStatus]);

  const redo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    isUndoingRef.current = true;
    historyIdxRef.current += 1;
    const target = historyRef.current[historyIdxRef.current];
    settingsRef.current = target;
    setSettings(target);
    persistDockSettingsNow(target, true);
    syncHistoryStatus();
    requestAnimationFrame(() => {
      isUndoingRef.current = false;
    });
  }, [persistDockSettingsNow, syncHistoryStatus]);

  useEffect(() => {
    onRegisterHistory?.({ undo, redo });
    syncHistoryStatus();
    return () => onRegisterHistory?.(null);
  }, [onRegisterHistory, undo, redo, syncHistoryStatus]);

  const isDesktop = useIsDesktop(() => setMobileSheetTab(null));

  // Responsive scaling for the 1024×318 dock canvas frame
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth === 0) return;
      const avail = Math.max(240, el.clientWidth - 24);
      setDockScale(Math.min(1, avail / DOCK_CANVAS_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (customBgUrl && customBgUrl.startsWith('blob:')) URL.revokeObjectURL(customBgUrl);
    };
  }, [customBgUrl]);

  const dockSlotGenRef = useRef<Record<DockAssetSlot, number>>({
    barBg: 0,
    iconBg: 0,
    iconOverlay: 0,
    wallpaper: 0,
  });

  useEffect(() => {
    let alive = true;
    const startGen = { ...dockSlotGenRef.current };
    const decodeBlob = (blob: Blob): Promise<HTMLImageElement | null> =>
      new Promise((resolve) => {
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          if (!alive) {
            URL.revokeObjectURL(url);
            resolve(null);
            return;
          }
          resolve(img);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve(null);
        };
        img.src = url;
      });

    void loadDockAssetsFromDb().then(async (saved) => {
      if (!alive) return;

      if (saved.barBg && dockSlotGenRef.current.barBg === startGen.barBg) {
        const img = await decodeBlob(saved.barBg.blob);
        if (img) {
          if (alive && dockSlotGenRef.current.barBg === startGen.barBg) {
            setBarBgPhotoImg(img);
            setBarBgPhotoName(saved.barBg.name);
          } else if (img.src.startsWith('blob:')) {
            URL.revokeObjectURL(img.src);
          }
        }
      }

      if (saved.iconBg && dockSlotGenRef.current.iconBg === startGen.iconBg) {
        const img = await decodeBlob(saved.iconBg.blob);
        if (img) {
          if (alive && dockSlotGenRef.current.iconBg === startGen.iconBg) {
            setIconBgPhotoImg(img);
          } else if (img.src.startsWith('blob:')) {
            URL.revokeObjectURL(img.src);
          }
        }
      }

      if (saved.iconOverlay && dockSlotGenRef.current.iconOverlay === startGen.iconOverlay) {
        const img = await decodeBlob(saved.iconOverlay.blob);
        if (img) {
          if (alive && dockSlotGenRef.current.iconOverlay === startGen.iconOverlay) {
            setIconOverlayImg(img);
            setIconOverlayName(saved.iconOverlay.name);
          } else if (img.src.startsWith('blob:')) {
            URL.revokeObjectURL(img.src);
          }
        }
      }

      if (saved.wallpaper && dockSlotGenRef.current.wallpaper === startGen.wallpaper) {
        const url = URL.createObjectURL(saved.wallpaper.blob);
        if (alive && dockSlotGenRef.current.wallpaper === startGen.wallpaper) {
          setCustomBgUrl(url);
          setCustomBgName(saved.wallpaper.name);
        } else {
          URL.revokeObjectURL(url);
        }
      }
    });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const src = customBgUrl;
    return () => {
      if (src && src.startsWith('blob:')) URL.revokeObjectURL(src);
    };
  }, [customBgUrl]);

  useEffect(() => {
    const src = barBgPhotoImg?.src;
    return () => {
      if (src && src.startsWith('blob:')) URL.revokeObjectURL(src);
    };
  }, [barBgPhotoImg]);

  useEffect(() => {
    const src = iconBgPhotoImg?.src;
    return () => {
      if (src && src.startsWith('blob:')) URL.revokeObjectURL(src);
    };
  }, [iconBgPhotoImg]);

  useEffect(() => {
    const src = iconOverlayImg?.src;
    return () => {
      if (src && src.startsWith('blob:')) URL.revokeObjectURL(src);
    };
  }, [iconOverlayImg]);

  const barStyle = settings.barStyle ?? DEFAULT_DOCK_BAR_STYLE;
  const iconStyle = settings.iconStyle ?? DEFAULT_DOCK_ICON_STYLE;

  const draftBarStyle = useCallback((patch: Partial<DockBarStyleSettings>) => {
    const prev = settingsRef.current;
    const next = syncBarPatchToDockSettings(prev, patch);
    settingsRef.current = next;
    setSettings(next);
  }, []);

  const commitBarStyle = useCallback(
    (
      updater:
        | Partial<DockBarStyleSettings>
        | ((prev: DockBarStyleSettings) => DockBarStyleSettings)
    ) => {
      commitSettings((prev) => {
        const prevBar = prev.barStyle ?? DEFAULT_DOCK_BAR_STYLE;
        if (typeof updater !== 'function') {
          return syncBarPatchToDockSettings(prev, updater);
        }
        const computed = updater(prevBar);
        const diff: Partial<DockBarStyleSettings> = {};
        (Object.keys(computed) as (keyof DockBarStyleSettings)[]).forEach((k) => {
          if (computed[k] !== prevBar[k]) {
            (diff as Record<string, unknown>)[k] = computed[k];
          }
        });
        return syncBarPatchToDockSettings(prev, diff);
      });
    },
    [commitSettings]
  );

  const draftIconStyle = useCallback((patch: Partial<DockIconStyleSettings>) => {
    const prev = settingsRef.current;
    const next = syncIconPatchToDockSettings(prev, patch);
    settingsRef.current = next;
    setSettings(next);
  }, []);

  const commitIconStyle = useCallback(
    (
      updater:
        | Partial<DockIconStyleSettings>
        | ((prev: DockIconStyleSettings) => DockIconStyleSettings)
    ) => {
      commitSettings((prev) => {
        const prevIcon = prev.iconStyle ?? DEFAULT_DOCK_ICON_STYLE;
        if (typeof updater !== 'function') {
          return syncIconPatchToDockSettings(prev, updater);
        }
        const computed = updater(prevIcon);
        const diff: Partial<DockIconStyleSettings> = {};
        (Object.keys(computed) as (keyof DockIconStyleSettings)[]).forEach((k) => {
          if (computed[k] !== prevIcon[k]) {
            (diff as Record<string, unknown>)[k] = computed[k];
          }
        });
        return syncIconPatchToDockSettings(prev, diff);
      });
    },
    [commitSettings]
  );

  const handleLoadWallpaper = async (file: File) => {
    try {
      const { img, objectUrl, blob } = await loadImageFile(file);
      const resolvedUrl = objectUrl || img.src;
      dockSlotGenRef.current.wallpaper += 1;
      setCustomBgUrl(resolvedUrl);
      setCustomBgName(file.name);
      commitSettings({ bgPreset: 'custom' });
      void saveDockAssetToDb('wallpaper', blob ?? file, file.name).catch(() => {});
      onToast('Фоновые обои загружены', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось загрузить обои', 'error');
    }
  };

  const handleLoadIconImage = useCallback(
    async (file: File, target: 'overlay' | 'cutout' | 'bg') => {
      try {
        const { img, blob } = await loadImageFile(file);
        if (target === 'overlay') {
          dockSlotGenRef.current.iconOverlay += 1;
          setIconOverlayImg(img);
          setIconOverlayName(file.name);
          setActiveTab('icon');
          setIconSubTab('overlay');
          if (!isDesktop) setMobileSheetTab('icon');
          commitIconStyle((prev) => {
            const fit = prev.overlayFit === 'manual' ? 'auto' : prev.overlayFit;
            const computed = computeIconFitFromImage(img, prev.shape, fit);
            return {
              ...prev,
              overlayFit: fit,
              overlayScale: computed.overlayScale,
              overlayX: computed.overlayX,
              overlayY: computed.overlayY,
              overlayRotation: 0,
            };
          });
          void saveDockAssetToDb('iconOverlay', blob ?? file, file.name).catch(() => {});
          onToast('PNG-слой добавлен на иконку и подогнан под форму', 'success');
        } else if (target === 'cutout') {
          setCutoutImg(img);
          setCutoutName(file.name);
          setCutoutOpen(true);
        } else {
          dockSlotGenRef.current.iconBg += 1;
          setIconBgPhotoImg(img);
          setActiveTab('icon');
          setIconSubTab('style');
          if (!isDesktop) setMobileSheetTab('icon');
          commitIconStyle({ bgMode: 'photo' });
          void saveDockAssetToDb('iconBg', blob ?? file, file.name).catch(() => {});
          onToast('Фоновое изображение иконки загружено', 'success');
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Не удалось загрузить файл', 'error');
      }
    },
    [commitIconStyle, isDesktop, onToast]
  );

  const openCutoutModal = () => {
    if (iconOverlayImg) {
      setCutoutImg(iconOverlayImg);
      setCutoutName(iconOverlayName || 'icon.png');
      setCutoutOpen(true);
    } else {
      iconCutoutInputRef.current?.click();
    }
  };

  const applyIconFitMode = useCallback(
    (fit: IconOverlayFit, targetImg?: HTMLImageElement | null) => {
      const img = targetImg ?? iconOverlayImg;
      if (!img) {
        commitIconStyle({ overlayFit: fit });
        return;
      }
      const computed = computeIconFitFromImage(img, iconStyle.shape, fit);
      commitIconStyle({
        overlayFit: fit,
        overlayScale: computed.overlayScale,
        overlayX: computed.overlayX,
        overlayY: computed.overlayY,
        overlayRotation: 0,
      });
    },
    [iconOverlayImg, iconStyle.shape, commitIconStyle]
  );

  const handleResetWallpaper = () => {
    dockSlotGenRef.current.wallpaper += 1;
    setCustomBgUrl(null);
    setCustomBgName('');
    void deleteDockAssetFromDb('wallpaper').catch(() => {});
    commitSettings({ bgPreset: 'auto' });
    onToast('Фон возвращён к теме приложения', 'info');
  };

  const iconSize = clampIconSize(settings.iconSize ?? DOCK_ICON_SIZE);

  const handleLoadBarBgPhoto = async (file: File) => {
    try {
      const { img, blob } = await loadImageFile(file);
      dockSlotGenRef.current.barBg += 1;
      setBarBgPhotoImg(img);
      setBarBgPhotoName(file.name);
      setActiveTab('optics');
      setBarSubTab('style');
      if (!isDesktop) setMobileSheetTab('optics');
      commitBarStyle({ bgMode: 'photo' });
      void saveDockAssetToDb('barBg', blob ?? file, file.name).catch(() => {});
      onToast('Фоновая текстура док-бара загружена', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось загрузить файл', 'error');
    }
  };

  const handleDownloadAsset = useCallback(
    async (type: 'dock' | 'icon') => {
      setIsExporting(true);
      try {
        const blob = await exportDockOrIconPng(
          type,
          settings,
          iconBgPhotoImg,
          iconOverlayImg,
          null,
          barBgPhotoImg
        );
        if (!blob) {
          onToast('Не удалось сформировать PNG', 'error');
          return;
        }
        const fileName = getDockExportFilename(type, settings);
        const saved = await triggerBlobDownload(blob, fileName);
        if (!saved) {
          onToast('Не удалось сохранить PNG', 'error');
          return;
        }
        onToast(
          type === 'dock'
            ? `Скачан док-бар ${DOCK_CANVAS_W}×${DOCK_CANVAS_H} px PNG`
            : `Скачана иконка ${iconSize}×${iconSize} px PNG`,
          'success'
        );
      } catch {
        onToast('Ошибка при экспорте PNG', 'error');
      } finally {
        setIsExporting(false);
      }
    },
    [
      settings,
      iconBgPhotoImg,
      iconOverlayImg,
      barBgPhotoImg,
      iconSize,
      onToast,
    ]
  );

  const handleDownloadZip = async () => {
    setIsExporting(true);
    try {
      const dockUrl = exportDockOrIconDataUrl(
        'dock',
        settings,
        iconBgPhotoImg,
        iconOverlayImg,
        null,
        barBgPhotoImg
      );
      const iconUrl = exportDockOrIconDataUrl(
        'icon',
        settings,
        iconBgPhotoImg,
        iconOverlayImg,
        null,
        barBgPhotoImg
      );
      const zip = createZipBlob([
        { name: getDockExportFilename('dock', settings), data: dataUrlToBytes(dockUrl) },
        { name: getDockExportFilename('icon', settings), data: dataUrlToBytes(iconUrl) },
      ]);
      const saved = await triggerBlobDownload(zip, `dock_studio_${settings.mode}.zip`);
      if (saved) {
        onToast(`ZIP-набор (Док ${DOCK_CANVAS_W}×${DOCK_CANVAS_H} + Иконка ${iconSize}×${iconSize}) скачан`, 'success');
      } else {
        onToast('Не удалось сохранить ZIP-архив', 'error');
      }
    } catch {
      onToast('Не удалось собрать ZIP-архив', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const cssVars = useMemo(() => computeDockGlassVars(settings), [settings]);

  const stageBgStyle: CSSProperties = useMemo(() => {
    const themeBackground = isDark ? '#171a20' : '#eef0f3';
    if (settings.bgPreset === 'custom') {
      return { backgroundColor: themeBackground };
    }
    const preset = DOCK_WALLPAPER_PRESETS.find((p) => p.id === settings.bgPreset);
    return {
      background: preset?.backgroundCss ?? themeBackground,
    };
  }, [settings.bgPreset, isDark]);

  const sizeRatio = (iconSize - MIN_ICON_SIZE) / (MAX_ICON_SIZE - MIN_ICON_SIZE);
  const iconVisualPx = Math.round(
    (dockScale < 0.45 ? 116 : 150) + sizeRatio * (dockScale < 0.45 ? 24 : 38)
  );
  const iconCanvasScale = iconVisualPx / iconSize;
  const borderWidth = Number.isFinite(settings.borderWidth)
    ? Math.max(0, Math.min(8, settings.borderWidth))
    : DEFAULT_DOCK_SETTINGS.borderWidth;

  const makeScaleOpticsVars = (scale: number): CSSProperties => {
    const safeScale = Math.max(0.2, scale);
    return {
      '--border-width': borderWidth > 0 ? `${(borderWidth / safeScale).toFixed(2)}px` : '0px',
      '--border-opacity': borderWidth > 0 ? '1' : '0',
      '--rim-y': `${(3 / safeScale).toFixed(2)}px`,
      '--rim-blur': `${(5 / safeScale).toFixed(2)}px`,
    } as CSSProperties;
  };

  const dockOpticsStyle: CSSProperties = makeScaleOpticsVars(dockScale);
  const iconShapeClipPath = useMemo(
    () => getIconShapeClipPath(iconStyle.shape),
    [iconStyle.shape]
  );

  const activePanelImg: HTMLImageElement | null = null;

  // Render live styled dock bar canvas when using PNG panels, live gradients, solid colors, or custom photos
  useEffect(() => {
    if (barStyle.bgMode === 'glass') return;
    const raf = requestAnimationFrame(() => {
      const canvas = dockCanvasRef.current;
      if (!canvas) return;
      if (canvas.width !== DOCK_CANVAS_W || canvas.height !== DOCK_CANVAS_H) {
        canvas.width = DOCK_CANVAS_W;
        canvas.height = DOCK_CANVAS_H;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderDockBarCanvas({
        ctx,
        settings,
        panelImg: activePanelImg,
        barBgPhotoImg,
        highQuality: false,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [settings, barStyle.bgMode, activePanelImg, barBgPhotoImg]);

  // Render the live icon canvas (glass, gradient, solid, photo, shapes and raster overlays)
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const canvas = iconCanvasRef.current;
      if (!canvas) return;
      if (canvas.width !== iconSize || canvas.height !== iconSize) {
        canvas.width = iconSize;
        canvas.height = iconSize;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderDockIconCanvas({
        ctx,
        size: iconSize,
        settings,
        bgPhotoImg: iconBgPhotoImg,
        overlayImg: iconOverlayImg,
        highQuality: false,
        previewScale: iconCanvasScale,
        glassBackdropRenderedByCss: iconStyle.bgMode === 'glass',
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [settings, iconSize, iconCanvasScale, iconBgPhotoImg, iconOverlayImg, iconStyle.bgMode]);

  const canDragOverlay = Boolean(iconOverlayImg);
  const canDragBg =
    !canDragOverlay && iconStyle.bgMode === 'photo' && Boolean(iconBgPhotoImg);
  const canDragIcon = canDragOverlay || canDragBg;
  const canDragBarBg = barStyle.bgMode === 'photo' && Boolean(barBgPhotoImg);

  const handleIconPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDragIcon) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragMovedRef.current = false;
    dragRef.current = {
      active: true,
      target: 'icon',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: canDragOverlay ? iconStyle.overlayX : iconStyle.bgPhotoX,
      origY: canDragOverlay ? iconStyle.overlayY : iconStyle.bgPhotoY,
    };
  };

  const handleBarPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDragBarBg) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragMovedRef.current = false;
    dragRef.current = {
      active: true,
      target: 'bar',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: barStyle.bgPhotoX,
      origY: barStyle.bgPhotoY,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const dr = dragRef.current;
    if (!dr || !dr.active || dr.pointerId !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - dr.startX) / Math.max(1, rect.width * 0.5)) * 100;
    const dy = ((e.clientY - dr.startY) / Math.max(1, rect.height * 0.5)) * 100;
    if (Math.abs(e.clientX - dr.startX) > 1 || Math.abs(e.clientY - dr.startY) > 1) {
      dragMovedRef.current = true;
      if (dr.target === 'bar') {
        draftBarStyle({
          bgPhotoX: clamp(Math.round(dr.origX + dx), -100, 100),
          bgPhotoY: clamp(Math.round(dr.origY + dy), -100, 100),
        });
      } else if (canDragOverlay) {
        draftIconStyle({
          overlayX: clamp(Math.round(dr.origX + dx), -100, 100),
          overlayY: clamp(Math.round(dr.origY + dy), -100, 100),
          overlayFit: 'manual',
        });
      } else if (canDragBg) {
        draftIconStyle({
          bgPhotoX: clamp(Math.round(dr.origX + dx), -100, 100),
          bgPhotoY: clamp(Math.round(dr.origY + dy), -100, 100),
        });
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const dr = dragRef.current;
    if (dr?.pointerId === e.pointerId) {
      dragRef.current = null;
      if (dragMovedRef.current) {
        dragMovedRef.current = false;
        if (dr.target === 'bar') commitBarStyle({});
        else commitIconStyle({});
      }
    }
  };

  const renderPanelContent = (tab: DockTabId) => (
    <div key={tab} className="cs-panel-enter space-y-4">
      {tab === 'optics' && (
        <DockBarPanel
          settings={settings}
          activeSubTab={barSubTab}
          onSubTabChange={setBarSubTab}
          barBgPhotoImg={barBgPhotoImg}
          barBgPhotoName={barBgPhotoName}
          onCommitSettings={(patch) => commitSettings(patch)}
          onCommitBarStyle={(patch) => commitBarStyle(patch)}
          onResetBarStyle={() => {
            dockSlotGenRef.current.barBg += 1;
            setBarBgPhotoImg(null);
            setBarBgPhotoName('');
            void deleteDockAssetFromDb('barBg').catch(() => {});
            commitBarStyle({
              ...DEFAULT_DOCK_BAR_STYLE,
              referenceGradient: {
                ...DEFAULT_DOCK_BAR_STYLE.referenceGradient,
                colors: [...DEFAULT_DOCK_BAR_STYLE.referenceGradient.colors] as [
                  string,
                  string,
                  string,
                ],
              },
            });
            onToast('Стиль док-бара сброшен', 'info');
          }}
          onPickBarBgPhoto={() => barBgPhotoInputRef.current?.click()}
          onClearBarBgPhoto={() => {
            dockSlotGenRef.current.barBg += 1;
            setBarBgPhotoImg(null);
            setBarBgPhotoName('');
            void deleteDockAssetFromDb('barBg').catch(() => {});
            commitBarStyle({ bgMode: 'solid' });
          }}
        />
      )}

      {tab === 'lens' && (
        <>
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">Фоновые обои</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {DOCK_WALLPAPER_PRESETS.map((wp) => {
                const active = settings.bgPreset === wp.id;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => commitSettings({ bgPreset: wp.id })}
                    className={`p-1.5 text-left flex flex-col gap-1.5 ${getOptionChipClass(active)}`}
                  >
                    <span
                      className="block w-full h-7 rounded-lg border border-black/15 dark:border-white/15"
                      style={{ background: wp.backgroundCss }}
                    />
                    <span className="text-[11px] font-medium text-[var(--cs-text)] truncate">
                      {wp.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => wallpaperInputRef.current?.click()}
                className={`flex-1 ${BTN_SECONDARY}`}
              >
                <ImagePlus className="w-3.5 h-3.5 text-[var(--cs-accent-text)]" />
                <span>{customBgUrl ? 'Заменить свои обои' : 'Загрузить свои обои'}</span>
              </button>
              {customBgUrl && (
                <button
                  type="button"
                  onClick={handleResetWallpaper}
                  aria-label="Сбросить свои обои"
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] flex items-center justify-center text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            {customBgName && (
              <p className="text-[11px] text-[var(--cs-text-muted)] truncate">
                Обои: {customBgName}
              </p>
            )}
          </section>

          </>
      )}

      {tab === 'icon' && (
        <DockIconPanel
          iconStyle={iconStyle}
          barStyle={barStyle}
          highlight={settings.highlight}
          borderWidth={settings.borderWidth}
          activeSubTab={iconSubTab}
          onSubTabChange={setIconSubTab}
          overlayImg={iconOverlayImg}
          overlayName={iconOverlayName}
          onCommitStyle={(patch) => commitIconStyle(patch)}
          onCommitBarStyle={(patch) => commitBarStyle(patch)}
          onCommitSettings={(patch) => commitSettings(patch)}
          onResetIconStyle={() => {
            commitIconStyle({
              ...DEFAULT_DOCK_ICON_STYLE,
              shape: iconStyle.shape,
              bgMode: iconStyle.bgMode === 'photo' ? 'photo' : 'glass',
              backgroundOpacity: barStyle.panelOpacity,
              rimGloss: barStyle.rimGloss,
              materialTintEnabled: barStyle.panelTintEnabled,
              materialTintColor: barStyle.panelTintColor,
              materialExtraBorder: barStyle.panelExtraBorder,
              referenceGradient: {
                ...DEFAULT_DOCK_ICON_STYLE.referenceGradient,
                colors: [...DEFAULT_DOCK_ICON_STYLE.referenceGradient.colors] as [
                  string,
                  string,
                  string,
                ],
              },
            });
            onToast('Стиль иконки сброшен', 'info');
          }}
          onPickOverlay={() => iconOverlayInputRef.current?.click()}
          onClearOverlay={() => {
            dockSlotGenRef.current.iconOverlay += 1;
            setIconOverlayImg(null);
            setIconOverlayName('');
            void deleteDockAssetFromDb('iconOverlay').catch(() => {});
          }}
          onOpenCutout={openCutoutModal}
          onPickCutoutOther={() => iconCutoutInputRef.current?.click()}
          onApplyFitMode={applyIconFitMode}
        />
      )}

      {tab === 'export' && (
        <>
          <IconSizeControl
            idPrefix="dock-icon"
            size={settings.iconSize}
            onDraftChange={(v) => {
              const next = { ...settingsRef.current, iconSize: v };
              settingsRef.current = next;
              setSettings(next);
            }}
            onCommit={(v) => commitSettings({ iconSize: v })}
          />

          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">
              Сохранить готовые файлы 1:1
            </h3>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleDownloadAsset('dock')}
              className={`w-full min-h-[46px] text-sm ${BTN_PRIMARY}`}
            >
              <Download className="w-4 h-4" />
              <span>PNG Док ({DOCK_CANVAS_W}×{DOCK_CANVAS_H})</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleDownloadAsset('icon')}
              className={`w-full ${BTN_SECONDARY}`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>PNG Иконка ({iconSize}×{iconSize})</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownloadZip}
              className={`w-full ${BTN_SECONDARY}`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>ZIP-набор (Док + Иконка PNG)</span>
            </button>
          </section>

          <p className="text-[11px] text-[var(--cs-text-muted)] leading-relaxed">
            Экспорт док-бара и иконки в PNG 1:1 с поддержкой альфа-канала и прозрачности.
          </p>

          <button
            type="button"
            onClick={() => {
              dockSlotGenRef.current.barBg += 1;
              dockSlotGenRef.current.iconBg += 1;
              dockSlotGenRef.current.iconOverlay += 1;
              setBarBgPhotoImg(null);
              setBarBgPhotoName('');
              setIconBgPhotoImg(null);
              setIconOverlayImg(null);
              setIconOverlayName('');
              void clearDockAssetsFromDb(['barBg', 'iconBg', 'iconOverlay']).catch(() => {});
              commitSettings({
                ...DEFAULT_DOCK_SETTINGS,
                barStyle: {
                  ...DEFAULT_DOCK_BAR_STYLE,
                  referenceGradient: {
                    ...DEFAULT_DOCK_BAR_STYLE.referenceGradient,
                    colors: [...DEFAULT_DOCK_BAR_STYLE.referenceGradient.colors] as [
                      string,
                      string,
                      string,
                    ],
                  },
                },
                iconStyle: {
                  ...DEFAULT_DOCK_ICON_STYLE,
                  referenceGradient: {
                    ...DEFAULT_DOCK_ICON_STYLE.referenceGradient,
                    colors: [...DEFAULT_DOCK_ICON_STYLE.referenceGradient.colors] as [
                      string,
                      string,
                      string,
                    ],
                  },
                },
              });
              onToast('Настройки док-бара и иконки сброшены', 'info');
            }}
            className={`w-full ${BTN_SECONDARY}`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить настройки док-бара</span>
          </button>
        </>
      )}
    </div>
  );

  const activeShapeLabel =
    DOCK_ICON_SHAPE_OPTIONS.find((s) => s.id === iconStyle.shape)?.label ?? 'iOS';
  const activeBgLabel = DOCK_ICON_BG_LABELS[iconStyle.bgMode] ?? 'Цвет';
  const activeBarBgLabel = DOCK_BAR_BG_LABELS[barStyle.bgMode] ?? 'Однотонный';

  return (
    <div className="cs-editor-layout flex flex-col lg:flex-row lg:items-start gap-6">
      <input
        ref={wallpaperInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadWallpaper(f);
          e.target.value = '';
        }}
      />
      <input
        ref={barBgPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadBarBgPhoto(f);
          e.target.value = '';
        }}
      />
      <input
        ref={iconOverlayInputRef}
        type="file"
        accept="image/png,image/svg+xml,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadIconImage(f, 'overlay');
          e.target.value = '';
        }}
      />
      <input
        ref={iconCutoutInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadIconImage(f, 'cutout');
          e.target.value = '';
        }}
      />

      {/* Left Stage Column */}
      <div className="flex-1 min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[var(--cs-text-muted)] tabular-nums">
            <span className="font-semibold text-[var(--cs-text)]">
              Док-бар и Иконка
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {DOCK_CANVAS_W}×{DOCK_CANVAS_H} &amp; {iconSize}×{iconSize} px PNG
            </span>
          </div>
        </div>

        {/* Live Optical Stage */}
        <section
          ref={stageContainerRef}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleLoadWallpaper(f);
          }}
          data-cs-slider-preserve-container
          data-testid="dock-stage-section"
          className={`cs-editor-stage dock-preview-static relative touch-pan-y transition-[box-shadow] flex flex-col items-center ${
            mobileSheetTab
              ? 'max-lg:fixed max-lg:left-0 max-lg:right-0 max-lg:top-[var(--cs-header-bottom,124px)] max-lg:h-[var(--cs-mobile-dock-stage-height)] max-lg:z-[41] max-lg:border-x-0 max-lg:border-t-0 max-lg:px-3 max-lg:py-2 max-lg:overflow-x-hidden max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:justify-start lg:rounded-2xl lg:p-6 lg:overflow-clip lg:justify-center'
              : 'rounded-2xl p-4 sm:p-6 overflow-clip justify-center'
          } ${
            isDragOver
              ? 'ring-2 ring-[var(--cs-accent-ring)]'
              : ''
          }`}
          style={{
            ...stageBgStyle,
            ...(cssVars as CSSProperties),
            ...(mobileSheetTab
              ? {
                  height: 'calc(var(--cs-mobile-dock-stage-height) + var(--cs-mobile-stage-sheet-gap))',
                  paddingBottom: 32,
                }
              : {}),
          }}
        >
          {settings.bgPreset === 'custom' && customBgUrl && (
            <img
              src={customBgUrl}
              alt=""
              aria-hidden="true"
              data-testid="dock-custom-wallpaper-img"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center select-none"
            />
          )}

          <div
            className={`relative z-10 w-full my-auto flex flex-col items-center ${
              mobileSheetTab ? 'max-lg:gap-1.5 lg:gap-5' : 'gap-4 sm:gap-5'
            }`}
          >

          {/* Icon Preview */}
          <div
            data-cs-slider-preserve
            className={`relative z-10 flex flex-col items-center ${
              mobileSheetTab ? 'max-lg:gap-1 lg:gap-2' : 'gap-2'
            }`}
          >
            <span className={`text-[10px] font-semibold tracking-wider uppercase text-center ${isDark
              ? 'text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]'
              : 'text-[#30343b] drop-shadow-[0_1px_2px_rgba(255,255,255,0.75)]'}`}>
              Иконка
            </span>
            <div
              data-testid="dock-icon-preview"
              data-border-width={borderWidth}
              data-icon-bg={iconStyle.bgMode}
              data-icon-shape={iconStyle.shape}
              className={`relative flex items-center justify-center shrink-0 ${
                mobileSheetTab ? 'max-lg:w-[88px]! max-lg:h-[88px]!' : ''
              }`}
              style={{
                width: iconVisualPx,
                height: iconVisualPx,
                filter: 'drop-shadow(0 18px 24px rgba(0, 0, 0, 0.34))',
              }}
            >
              {iconStyle.bgMode === 'glass' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute"
                  style={{
                    inset: `${iconStyle.padding}%`,
                    clipPath: iconShapeClipPath,
                    backgroundColor: 'var(--glass-bg, rgba(255, 255, 255, 0.08))',
                  }}
                />
              )}
              <canvas
                ref={iconCanvasRef}
                data-testid="dock-icon-canvas"
                width={iconSize}
                height={iconSize}
                onPointerDown={handleIconPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onDoubleClick={() => {
                  if (canDragOverlay) {
                    applyIconFitMode(iconStyle.overlayFit === 'manual' ? 'auto' : iconStyle.overlayFit);
                  } else if (canDragBg) {
                    commitIconStyle({ bgPhotoX: 0, bgPhotoY: 0 });
                  }
                }}
                className={`relative z-10 w-full h-full block select-none ${
                  canDragIcon ? 'touch-none cursor-grab active:cursor-grabbing' : 'touch-pan-y cursor-default'
                }`}
              />
            </div>
          </div>

          {/* Dock 1024x318 Scaled Preview */}
          <div
            data-cs-slider-preserve
            className={`relative z-10 w-full flex flex-col items-center ${
              mobileSheetTab ? 'max-lg:gap-1 lg:gap-2' : 'gap-2'
            }`}
          >
            <span className={`text-[10px] font-semibold tracking-wider uppercase text-center ${isDark
              ? 'text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]'
              : 'text-[#30343b] drop-shadow-[0_1px_2px_rgba(255,255,255,0.75)]'}`}>
              Док-бар
            </span>
            <div
              className="w-full flex justify-center overflow-hidden"
              style={{ height: Math.round(DOCK_CANVAS_H * dockScale) }}
            >
              <div
                className="dock-canvas-frame"
                data-bar-bg={barStyle.bgMode}
                style={{
                  transform: `scale(${dockScale})`,
                  transformOrigin: 'top center',
                }}
              >
                {barStyle.bgMode === 'glass' ? (
                  <div
                    data-testid="dock-capsule-preview"
                    className="dock-shape liquid-glass"
                    style={{
                      ...dockOpticsStyle,
                      borderRadius: `${barStyle.capsuleRadius}px`,
                    }}
                  >
                    {barStyle.rimGloss > 0 && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          borderRadius: 'inherit',
                          background: `radial-gradient(110% 55% at 50% -10%, rgba(255,255,255,${(0.24 * (barStyle.rimGloss / 100)).toFixed(3)}) 0%, transparent 65%)`,
                        }}
                      />
                    )}
                  </div>
                ) : (
                  <div
                    data-testid="dock-capsule-preview"
                    className="absolute inset-0"
                  >
                    <canvas
                      ref={dockCanvasRef}
                      data-testid="dock-capsule-canvas"
                      width={DOCK_CANVAS_W}
                      height={DOCK_CANVAS_H}
                      onPointerDown={handleBarPointerDown}
                      onPointerMove={handleCanvasPointerMove}
                      onPointerUp={handleCanvasPointerUp}
                      onPointerCancel={handleCanvasPointerUp}
                      onDoubleClick={() => {
                        if (canDragBarBg) commitBarStyle({ bgPhotoX: 0, bgPhotoY: 0 });
                      }}
                      className={`relative z-10 w-full h-full block select-none ${
                        canDragBarBg ? 'touch-none cursor-grab active:cursor-grabbing' : 'touch-pan-y cursor-default'
                      }`}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
          </div>

        </section>

        {/* Quick Wallpaper Action Bar Below Preview */}
        <div
          aria-label="Действия с обоями сцены"
          className="flex flex-wrap items-center justify-center gap-2"
        >
          <button
            type="button"
            onClick={() => wallpaperInputRef.current?.click()}
            className={BTN_STAGE_SECONDARY}
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Свои обои</span>
          </button>
          {customBgUrl && (
            <button
              type="button"
              onClick={handleResetWallpaper}
              className={BTN_STAGE_SECONDARY}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Сбросить обои</span>
            </button>
          )}
        </div>

        {/* Bottom Optics Spec Strip (matching IconEditor) */}
        <section className={`${CARD_SURFACE} p-4 flex flex-wrap items-center justify-between gap-4`}>
          <div className="space-y-0.5">
            <h3 className="text-xs font-semibold text-[var(--cs-text)] flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5 text-[var(--cs-accent-text)]" />
              <span>Параметры рендера</span>
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
            <button
              type="button"
              onClick={() => {
                setActiveTab('optics');
                if (!isDesktop) setMobileSheetTab('optics');
              }}
              className={`${STAGE_SPEC_CHIP} hover:border-[var(--cs-accent)] hover:text-[var(--cs-text)]`}
            >
              Док: {DOCK_CANVAS_W}×{DOCK_CANVAS_H} · {activeBarBgLabel} · {DOCK_CAPSULE_W}×{DOCK_CAPSULE_H} · R{barStyle.capsuleRadius}
            </button>
            <span className={STAGE_SPEC_CHIP}>
              Прозрачность дока: {barStyle.barOpacity ?? 100}%
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTab('icon');
                if (!isDesktop) setMobileSheetTab('icon');
              }}
              className={`${STAGE_SPEC_CHIP} hover:border-[var(--cs-accent)] hover:text-[var(--cs-text)]`}
            >
              Иконка: {iconSize}×{iconSize} · {activeShapeLabel} · {activeBgLabel}
            </button>
            <span className={STAGE_SPEC_CHIP}>
              Прозрачность иконки: {iconStyle.iconOpacity ?? 100}%
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTab('optics');
                if (!isDesktop) setMobileSheetTab('optics');
              }}
              className={`${STAGE_SPEC_CHIP} hover:border-[var(--cs-accent)] hover:text-[var(--cs-text)]`}
            >
              Обводка: {borderWidth}px
            </button>
          </div>
        </section>
      </div>

      {/* Desktop Right Sticky Sidebar */}
      <aside
        aria-label="Настройки док-бара"
        className={`${SIDEBAR_ASIDE} space-y-4`}
      >
        <nav
          className={`${DESKTOP_TAB_TRACK} grid-cols-4`}
          role="tablist"
          aria-label="Вкладки док-бара"
        >
          {DOCK_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(t.id)}
                className={getDesktopTabClass(active)}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {renderPanelContent(activeTab)}
      </aside>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Инструменты док-бара"
        className={`${MOBILE_NAV_BAR} touch-manipulation grid-cols-4`}
      >
        {DOCK_TABS.map((t) => {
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
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="whitespace-nowrap text-[9.5px] min-[360px]:text-[10px] min-[390px]:text-[11px] leading-none font-medium tracking-[-0.015em]">
                {t.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Slide-Up Sheet (split below pinned dock stage) */}
      <MobileBottomSheet
        open={Boolean(mobileSheetTab)}
        title={mobileSheetTab ? DOCK_TAB_TITLES[mobileSheetTab] : ''}
        titleId="dock-mobile-sheet-title"
        splitBelowPinned
        bottomOffset="0px"
        zIndexClass="z-[42]"
        topOffset="calc(var(--cs-header-bottom, 124px) + var(--cs-mobile-dock-stage-height) + var(--cs-mobile-stage-sheet-gap))"
        onClose={() => setMobileSheetTab(null)}
        scrollTestId="mobile-dock-sheet-scroll"
      >
        {renderPanelContent(activeTab)}
      </MobileBottomSheet>

      <CutoutModal
        open={cutoutOpen}
        sourceImg={cutoutImg}
        sourceName={cutoutName}
        onClose={() => setCutoutOpen(false)}
        onApply={(img, fileName) => {
          dockSlotGenRef.current.iconOverlay += 1;
          setIconOverlayImg(img);
          setIconOverlayName(fileName);
          setActiveTab('icon');
          setIconSubTab('overlay');
          if (!isDesktop) setMobileSheetTab('icon');
          commitIconStyle((prev) => {
            const fit = prev.overlayFit === 'manual' ? 'auto' : prev.overlayFit;
            const computed = computeIconFitFromImage(img, prev.shape, fit);
            return {
              ...prev,
              overlayFit: fit,
              overlayScale: computed.overlayScale,
              overlayX: computed.overlayX,
              overlayY: computed.overlayY,
              overlayRotation: 0,
            };
          });
          void imageToPngBlob(img)
            .then((pngBlob) => saveDockAssetToDb('iconOverlay', pngBlob, fileName))
            .catch(() => {});
          onToast('Объект вырезан и подогнан под форму иконки', 'success');
        }}
      />
    </div>
  );
}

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
  Upload,
  X,
} from 'lucide-react';
import type {
  DockBarStyleSettings,
  DockGlassMode,
  DockIconStyleSettings,
  DockPanelPresetId,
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
  DOCK_BLUR_PRESET,
  DOCK_CANVAS_H,
  DOCK_CANVAS_W,
  DOCK_CAPSULE_H,
  DOCK_CAPSULE_W,
  DOCK_ICON_SIZE,
  DOCK_LIQUID_PRESET,
  DOCK_PANEL_PRESETS,
  DOCK_WALLPAPER_PRESETS,
  buildHarmonizedDockSettings,
  computeDockGlassVars,
  exportDockOrIconDataUrl,
  exportDockOrIconPng,
  getDockExportFilename,
  getDockIconRadius,
  renderDockBarCanvas,
  renderDockIconCanvas,
  sanitizeDockSettings,
  syncBarPatchToDockSettings,
  syncIconPatchToDockSettings,
} from '../utils/dockRenderer';
import {
  ICON_SHAPE_OPTIONS,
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
import { BTN_SECONDARY, useEscapeKey, useIsDesktop } from '../utils/uiConstants';
import { createZipBlob, dataUrlToBytes, triggerBlobDownload } from '../utils/zip';
import { CutoutModal } from './CutoutModal';
import { DOCK_BAR_BG_LABELS, DockBarPanel, type DockBarSubTab } from './DockBarPanel';
import { DOCK_ICON_BG_LABELS, DockIconPanel, type DockIconSubTab } from './DockIconPanel';
import { IconSizeControl } from './IconSizeControl';

const DOCK_SETTINGS_KEY = 'cover_studio_dock_settings_v1';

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
  onToast: (text: string, tone?: ToastItem['tone']) => void;
  onRegisterDownload?: (fn: (() => void) | null) => void;
  onRegisterHistory?: (handler: HistoryHandler | null) => void;
  onHistoryChange?: (status: HistoryStatus) => void;
}

export function DockEditor({
  onToast,
  onRegisterDownload,
  onRegisterHistory,
  onHistoryChange,
}: DockEditorProps) {
  const [settings, setSettings] = useState<DockSettings>(() => {
    try {
      const saved = readStorage(DOCK_SETTINGS_KEY);
      if (!saved) return { ...DEFAULT_DOCK_SETTINGS };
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
      return restored;
    } catch {
      return { ...DEFAULT_DOCK_SETTINGS };
    }
  });
  const [activeTab, setActiveTab] = useState<DockTabId>('optics');
  const [barSubTab, setBarSubTab] = useState<DockBarSubTab>('style');
  const [iconSubTab, setIconSubTab] = useState<DockIconSubTab>('style');
  const [mobileSheetTab, setMobileSheetTab] = useState<DockTabId | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [customBgName, setCustomBgName] = useState('');

  const [barBgPhotoImg, setBarBgPhotoImg] = useState<HTMLImageElement | null>(null);
  const [barBgPhotoName, setBarBgPhotoName] = useState('');

  const [iconBgPhotoImg, setIconBgPhotoImg] = useState<HTMLImageElement | null>(null);
  const [iconBgPhotoName, setIconBgPhotoName] = useState('');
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
  const iconBgPhotoInputRef = useRef<HTMLInputElement | null>(null);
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
  const lastPersistedJsonRef = useRef<string | null>(JSON.stringify(settings));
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
  useEscapeKey(Boolean(mobileSheetTab), () => setMobileSheetTab(null));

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

  const handleApplyPanelPreset = useCallback(
    (presetId: DockPanelPresetId) => {
      const preset = DOCK_PANEL_PRESETS.find((p) => p.id === presetId) ?? DOCK_PANEL_PRESETS[0];
      commitSettings((prev) => buildHarmonizedDockSettings(prev, preset.id, true));
      onToast(`Применён единый стиль «${preset.label}» для док-бара и иконки`, 'info');
    },
    [commitSettings, onToast]
  );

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
            setIconBgPhotoName(saved.iconBg.name);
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

  const applyGlassPreset = (mode: DockGlassMode) => {
    const preset = mode === 'liquid' ? DOCK_LIQUID_PRESET : DOCK_BLUR_PRESET;
    commitSettings((prev) =>
      syncBarPatchToDockSettings(
        {
          ...prev,
          ...preset,
        },
        { bgMode: 'glass' }
      )
    );
    onToast(
      mode === 'liquid' ? 'Включён режим «Жидкое стекло» (линза)' : 'Включён матовый режим',
      'info'
    );
  };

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
          setIconBgPhotoName(file.name);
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

  const applyDarkSquirclePreset = () => {
    commitIconStyle({
      shape: 'squircle',
      bgMode: 'solid',
      solidColor: '#1b1c1f',
      solidDepth: true,
      rimGloss: 75,
      showLiquidGlass: false,
      padding: 0,
    });
    onToast('Для иконки применён стиль тёмного сквиркла', 'info');
  };

  const handleResetWallpaper = () => {
    dockSlotGenRef.current.wallpaper += 1;
    setCustomBgUrl(null);
    setCustomBgName('');
    void deleteDockAssetFromDb('wallpaper').catch(() => {});
    commitSettings({ bgPreset: 'neon' });
    onToast('Возвращены обои «Неон»', 'info');
  };

  const iconSize = clampIconSize(settings.iconSize ?? DOCK_ICON_SIZE);
  const iconRadius = getDockIconRadius(iconSize);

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

  useEffect(() => {
    onRegisterDownload?.(() => {
      void handleDownloadZip();
    });
    return () => onRegisterDownload?.(null);
  }, [handleDownloadZip, onRegisterDownload]);

  const cssVars = useMemo(() => computeDockGlassVars(settings), [settings]);

  const stageBgStyle: CSSProperties = useMemo(() => {
    if (settings.bgPreset === 'custom' && customBgUrl) {
      return {
        backgroundImage: `url(${customBgUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }
    const preset =
      DOCK_WALLPAPER_PRESETS.find((p) => p.id === settings.bgPreset) || DOCK_WALLPAPER_PRESETS[0];
    return {
      background: preset.backgroundCss,
    };
  }, [settings.bgPreset, customBgUrl]);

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

  const activePanelPreset =
    DOCK_PANEL_PRESETS.find((p) => p.id === barStyle.panelId) ?? DOCK_PANEL_PRESETS[0];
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

  // Render live styled icon canvas (supports glass, gradient, solid, photo, shapes, PNG/3D overlays)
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
    const bound = (v: number) => Math.max(-100, Math.min(100, Math.round(v)));
    if (Math.abs(e.clientX - dr.startX) > 1 || Math.abs(e.clientY - dr.startY) > 1) {
      dragMovedRef.current = true;
      if (dr.target === 'bar') {
        draftBarStyle({
          bgPhotoX: bound(dr.origX + dx),
          bgPhotoY: bound(dr.origY + dy),
        });
      } else if (canDragOverlay) {
        draftIconStyle({
          overlayX: bound(dr.origX + dx),
          overlayY: bound(dr.origY + dy),
          overlayFit: 'manual',
        });
      } else if (canDragBg) {
        draftIconStyle({
          bgPhotoX: bound(dr.origX + dx),
          bgPhotoY: bound(dr.origY + dy),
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
    <div className="space-y-4">
      {tab === 'optics' && (
        <DockBarPanel
          settings={settings}
          activeSubTab={barSubTab}
          onSubTabChange={setBarSubTab}
          isPanelOpen={activeTab === 'optics' || mobileSheetTab === 'optics'}
          barBgPhotoImg={barBgPhotoImg}
          barBgPhotoName={barBgPhotoName}
          onCommitSettings={(patch) => commitSettings(patch)}
          onCommitBarStyle={(patch) => commitBarStyle(patch)}
          onApplyPanelPreset={handleApplyPanelPreset}
          onApplyGlassPreset={applyGlassPreset}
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
            onToast('Стиль док-бара сброшен к стеклу', 'info');
          }}
          onPickBarBgPhoto={() => barBgPhotoInputRef.current?.click()}
          onClearBarBgPhoto={() => {
            dockSlotGenRef.current.barBg += 1;
            setBarBgPhotoImg(null);
            setBarBgPhotoName('');
            void deleteDockAssetFromDb('barBg').catch(() => {});
            commitBarStyle({ bgMode: 'glass' });
          }}
        />
      )}

      {tab === 'lens' && (
        <>
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Фоновые обои</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {DOCK_WALLPAPER_PRESETS.map((wp) => {
                const active = settings.bgPreset === wp.id;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => commitSettings({ bgPreset: wp.id })}
                    className={`p-1.5 rounded-xl border text-left transition-colors bg-zinc-50 dark:bg-zinc-900 flex flex-col gap-1.5 ${
                      active
                        ? 'border-blue-500 ring-1 ring-blue-500/35'
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <span
                      className="block w-full h-7 rounded-lg border border-black/15 dark:border-white/15"
                      style={{ background: wp.backgroundCss }}
                    />
                    <span className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 truncate">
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
                <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{customBgUrl ? 'Заменить свои обои' : 'Загрузить свои обои'}</span>
              </button>
              {customBgUrl && (
                <button
                  type="button"
                  onClick={handleResetWallpaper}
                  aria-label="Сбросить свои обои"
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-500 hover:text-rose-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            {customBgName && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Обои: {customBgName}
              </p>
            )}
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

        </>
      )}

      {tab === 'icon' && (
        <DockIconPanel
          iconStyle={iconStyle}
          activeSubTab={iconSubTab}
          onSubTabChange={setIconSubTab}
          isPanelOpen={activeTab === 'icon' || mobileSheetTab === 'icon'}
          bgPhotoImg={iconBgPhotoImg}
          bgPhotoName={iconBgPhotoName}
          overlayImg={iconOverlayImg}
          overlayName={iconOverlayName}
          onCommitStyle={(patch) => commitIconStyle(patch)}
          onApplyDarkSquircle={applyDarkSquirclePreset}
          onResetIconStyle={() => {
            commitIconStyle({
              ...DEFAULT_DOCK_ICON_STYLE,
              referenceGradient: {
                ...DEFAULT_DOCK_ICON_STYLE.referenceGradient,
                colors: [...DEFAULT_DOCK_ICON_STYLE.referenceGradient.colors] as [
                  string,
                  string,
                  string,
                ],
              },
            });
            onToast('Стиль иконки сброшен к стеклу док-бара', 'info');
          }}
          onPickBgPhoto={() => iconBgPhotoInputRef.current?.click()}
          onClearBgPhoto={() => {
            dockSlotGenRef.current.iconBg += 1;
            setIconBgPhotoImg(null);
            setIconBgPhotoName('');
            void deleteDockAssetFromDb('iconBg').catch(() => {});
            commitIconStyle({ bgMode: 'glass' });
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

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Сохранить готовые файлы 1:1
            </h3>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleDownloadAsset('dock')}
              className="w-full min-h-[46px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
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

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Экспорт прозрачного стекла PNG 1:1 с альфа-каналом для тем, скин-паков и лаунчеров.
          </p>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <button
            type="button"
            onClick={() => {
              dockSlotGenRef.current.barBg += 1;
              dockSlotGenRef.current.iconBg += 1;
              dockSlotGenRef.current.iconOverlay += 1;
              setBarBgPhotoImg(null);
              setBarBgPhotoName('');
              setIconBgPhotoImg(null);
              setIconBgPhotoName('');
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
    ICON_SHAPE_OPTIONS.find((s) => s.id === iconStyle.shape)?.label ?? 'iOS';
  const activeBgLabel = DOCK_ICON_BG_LABELS[iconStyle.bgMode] ?? 'Стекло';
  const activeBarBgLabel =
    barStyle.bgMode === 'panel'
      ? `Панель: ${activePanelPreset.label}`
      : barStyle.bgMode === 'glass'
        ? settings.mode === 'liquid'
          ? 'Жидкое стекло'
          : 'Матовый режим'
        : (DOCK_BAR_BG_LABELS[barStyle.bgMode] ?? 'Стекло');

  return (
    <div className="flex flex-col lg:flex-row lg:items-start gap-6">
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
      <input
        ref={iconBgPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadIconImage(f, 'bg');
          e.target.value = '';
        }}
      />

      {/* Left Stage Column */}
      <div className="flex-1 min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              Док-бар и Иконка
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {DOCK_CANVAS_W}×{DOCK_CANVAS_H} &amp; {iconSize}×{iconSize} px PNG
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <div
              className="inline-flex items-center gap-1 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c]"
              role="group"
              aria-label="Быстрый режим стекла"
            >
              {[
                { id: 'liquid', label: 'Жидкое стекло' },
                { id: 'blur', label: 'Матовый режим' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => applyGlassPreset(m.id as DockGlassMode)}
                  className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                    barStyle.bgMode === 'glass' && settings.mode === m.id
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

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
          className={`dock-preview-static relative border touch-pan-y transition-colors flex flex-col items-center ${
            mobileSheetTab
              ? 'max-lg:fixed max-lg:left-0 max-lg:right-0 max-lg:top-[var(--cs-header-h,124px)] max-lg:h-[clamp(192px,35dvh,268px)] max-lg:z-[41] max-lg:rounded-none max-lg:border-x-0 max-lg:border-t-0 max-lg:px-3 max-lg:py-2 max-lg:overflow-x-hidden max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:justify-start lg:rounded-2xl lg:p-6 lg:overflow-clip lg:justify-center'
              : 'rounded-2xl p-4 sm:p-6 overflow-clip justify-center'
          } ${
            isDragOver
              ? 'border-blue-500 ring-2 ring-blue-500/35'
              : 'border-zinc-200 dark:border-zinc-800'
          }`}
          style={{ ...stageBgStyle, ...(cssVars as CSSProperties) }}
        >
          {/* Subtle readability scrim at corners */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/25" />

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
            <span className="text-[10px] font-semibold tracking-wider uppercase text-white/80 drop-shadow-xs text-center">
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
                    backdropFilter:
                      'blur(var(--glass-blur, 3px)) saturate(var(--glass-saturate, 185%)) contrast(108%)',
                    WebkitBackdropFilter:
                      'blur(var(--glass-blur, 3px)) saturate(var(--glass-saturate, 185%)) contrast(108%)',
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
            <span className="text-[10px] font-semibold tracking-wider uppercase text-white/80 drop-shadow-xs text-center">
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
                    {barStyle.bgMode === 'panel' && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute"
                        style={{
                          left: activePanelPreset.box.x,
                          top: activePanelPreset.box.y,
                          width: activePanelPreset.box.w,
                          height: activePanelPreset.box.h,
                          borderRadius: `${activePanelPreset.box.r}px`,
                          backdropFilter:
                            'blur(var(--glass-blur, 3px)) saturate(var(--glass-saturate, 185%))',
                          WebkitBackdropFilter:
                            'blur(var(--glass-blur, 3px)) saturate(var(--glass-saturate, 185%))',
                        }}
                      />
                    )}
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

        {/* Quick Stage Action Bar Below Preview */}
        <div
          aria-label="Быстрые действия с док-баром"
          className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center gap-1.5 sm:gap-2"
        >
          <button
            type="button"
            onClick={() => handleDownloadAsset('dock')}
            disabled={isExporting}
            className="min-h-[36px] px-2.5 sm:px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">PNG Док ({DOCK_CANVAS_W}×{DOCK_CANVAS_H})</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadAsset('icon')}
            disabled={isExporting}
            className="min-h-[36px] px-2.5 sm:px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] text-zinc-800 dark:text-zinc-100 text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">PNG Иконка ({iconSize}×{iconSize})</span>
          </button>
          <button
            type="button"
            onClick={() => iconOverlayInputRef.current?.click()}
            className="min-h-[36px] px-2.5 sm:px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] text-zinc-800 dark:text-zinc-100 text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{iconOverlayImg ? 'Заменить PNG' : 'PNG на иконку'}</span>
          </button>
          <button
            type="button"
            onClick={() => wallpaperInputRef.current?.click()}
            className="min-h-[36px] px-2.5 sm:px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] text-zinc-800 dark:text-zinc-100 text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Свои обои</span>
          </button>
          {customBgUrl && (
            <button
              type="button"
              onClick={handleResetWallpaper}
              className="col-span-2 sm:col-span-1 min-h-[36px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] text-zinc-800 dark:text-zinc-100 text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Сбросить обои</span>
            </button>
          )}
        </div>

        {/* Bottom Optics Spec Strip (matching IconEditor) */}
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#14161c] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5 text-blue-500" />
              <span>Параметры рендера</span>
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Перетащите обои прямо на сцену или настройте стиль док-бара и иконки
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
            <button
              type="button"
              onClick={() => {
                setActiveTab('optics');
                if (!isDesktop) setMobileSheetTab('optics');
              }}
              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-blue-500/60 font-medium text-zinc-700 dark:text-zinc-300 transition-colors"
            >
              Док: {DOCK_CANVAS_W}×{DOCK_CANVAS_H} · {activeBarBgLabel}
              {barStyle.bgMode !== 'panel' ? ` · ${DOCK_CAPSULE_W}×${DOCK_CAPSULE_H} · R${barStyle.capsuleRadius}` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('icon');
                if (!isDesktop) setMobileSheetTab('icon');
              }}
              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-blue-500/60 font-medium text-zinc-700 dark:text-zinc-300 transition-colors"
            >
              Иконка: {iconSize}×{iconSize} · {activeShapeLabel} · {activeBgLabel}
              {iconStyle.shape === 'ios' && iconStyle.bgMode === 'glass' ? ` · R${iconRadius}` : ''}
            </button>
            <span className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-medium text-zinc-700 dark:text-zinc-300">
              Плотность: {settings.density}%
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-medium text-zinc-700 dark:text-zinc-300">
              Размытие: {settings.blur}px
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTab('optics');
                if (!isDesktop) setMobileSheetTab('optics');
              }}
              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-blue-500/60 font-medium text-zinc-700 dark:text-zinc-300 transition-colors"
            >
              Обводка: {borderWidth}px
            </button>
            <span className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/25"
                style={{ backgroundColor: settings.colorHex }}
              />
              <span className="font-mono uppercase">{settings.colorHex}</span>
            </span>
          </div>
        </section>
      </div>

      {/* Desktop Right Sticky Sidebar */}
      <aside
        aria-label="Настройки док-бара"
        className="hidden lg:block w-[368px] xl:w-[392px] shrink-0 sticky top-[76px] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#14161c] p-4 space-y-4"
      >
        <nav
          className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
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
                className={`min-h-[44px] px-1 py-1.5 rounded-lg flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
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
        className="lg:hidden fixed bottom-0 left-0 right-0 z-50 h-[calc(58px+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] border-t border-zinc-200/90 dark:border-zinc-800/90 bg-white/94 dark:bg-[#12141a]/94 backdrop-blur-md grid grid-cols-4 items-center gap-0.5 px-1"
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
              className={`min-w-0 w-full h-12 px-0 flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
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
      {mobileSheetTab && (
        <div
          className="lg:hidden fixed left-0 right-0 z-40 flex flex-col"
          style={{
            top: 'calc(var(--cs-header-h, 124px) + clamp(192px, 35dvh, 268px))',
            bottom: 'calc(58px + env(safe-area-inset-bottom))',
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="dock-mobile-sheet-title"
        >
          <section className="flex-1 min-h-0 flex flex-col border-t border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#15171f] shadow-2xl overflow-hidden">
            <div className="pt-2 pb-1 flex justify-center shrink-0 touch-none">
              <span className="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            </div>
            <div className="px-4 pb-2.5 flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800/80 shrink-0 touch-none">
              <h2 id="dock-mobile-sheet-title" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {DOCK_TAB_TITLES[mobileSheetTab]}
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
            <div className="flex-1 min-h-0 p-4 overflow-y-auto overscroll-contain">
              {renderPanelContent(mobileSheetTab)}
            </div>
          </section>
        </div>
      )}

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

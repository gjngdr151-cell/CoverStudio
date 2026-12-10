import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Crosshair,
  Download,
  FileUp,
  Image as ImageIcon,
  Layers,
  Palette,
  RotateCcw,
  Scissors,
  Shapes,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  IconDocument,
  IconLayer,
  IconProjectRecord,
} from '../types/iconStudio';
import type {
  HistoryHandler,
  HistoryStatus,
  IconOverlayFit,
  IconSettings,
  IconTabId,
  ReferenceGradientConfig,
  StageBackdrop,
  ToastItem,
} from '../types/studio';
import {
  MAX_ICON_HISTORY,
  MAX_ICON_LAYERS,
  IconAssetRegistry,
  type IconHistoryState,
  addCutout3DLayer,
  addIconLayer,
  cloneIconDocument,
  collectDocumentAssetIds,
  createDefaultIconDocument,
  createInitialIconHistory,
  dataUrlToBlob,
  duplicateIconLayer,
  getActiveIconLayer,
  hydrateDocumentAssets,
  importIconProjectFromJson,
  loadActiveOrLatestIconProject,
  loadIconAssetRecordFromDb,
  loadIconProjectFromDb,
  pushIconHistorySnapshot,
  removeIconLayer,
  reorderIconLayer,
  sanitizeIconDocument,
  saveIconProjectToDb,
  selectIconLayer,
  serializeIconProjectToJson,
  stepIconHistoryRedo,
  stepIconHistoryUndo,
  toggleIconLayerLock,
  toggleIconLayerVisibility,
  updateIconLayer,
} from '../utils/iconProjects';
import {
  DEFAULT_ICON_SETTINGS,
  ICON_EXPORT_SIZES,
  ICON_PREVIEW_SIZES,
  ICON_SHAPE_OPTIONS,
  ICON_SOLID_SWATCHES,
  clampIconSize,
  computeIconFitFromImage,
  drawIconGuideOverlay,
  ensureIconPlateImage,
  exportIconDocumentDataUrl,
  formatIconFilename,
  renderIconDocumentCanvas,
  renderIconDocumentThumbnail,
} from '../utils/iconRenderer';
import { LIVE_GRADIENT_PRESETS } from '../utils/presets';
import {
  type CoalescedSaveRunner,
  createCoalescedSaveRunner,
  isQuotaExceededError,
} from '../utils/storage';
import { clamp } from '../utils/color';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_STAGE_ACCENT_SOFT,
  BTN_STAGE_PRIMARY,
  BTN_STAGE_SECONDARY,
  CARD_INSET,
  CARD_SURFACE,
  CHECKERBOARD_STYLE,
  DESKTOP_TAB_TRACK,
  INPUT_CLASS,
  MOBILE_NAV_BAR,
  SEG_TRACK,
  SIDEBAR_ASIDE,
  getDesktopTabClass,
  getOptionChipClass,
  getSegItemClass,
  getSubTabClass,
  scheduleLiveThumbRender,
  useIsDesktop,
} from '../utils/uiConstants';
import {
  createZipBlob,
  dataUrlToBytes,
  sanitizeFilename,
  triggerBlobDownload,
  triggerDataUrlDownload,
} from '../utils/zip';
import type { Cutout3DApplyResult } from './Cutout3DModal';
import { CutoutModal } from './CutoutModal';

const Cutout3DModal = lazy(() =>
  import('./Cutout3DModal').then((m) => ({ default: m.Cutout3DModal }))
);
import { IconLayersPanel } from './IconLayersPanel';
import { IconShapeSelector } from './IconShapeSelector';
import { IconSizeControl } from './IconSizeControl';
import { MobileBottomSheet } from './MobileBottomSheet';
import { PromptDialog } from './PromptDialog';
import { RangeSlider } from './RangeSlider';

const ICON_TABS: { id: IconTabId; label: string; icon: typeof Palette }[] = [
  { id: 'bg', label: 'Фон', icon: Palette },
  { id: 'overlay', label: 'Картинка', icon: Layers },
  { id: 'shape', label: 'Форма', icon: Shapes },
  { id: 'export', label: 'Сохранить', icon: Download },
];

const ICON_TAB_TITLES: Record<IconTabId, string> = {
  bg: 'Фон и градиент',
  overlay: 'Слои и объекты',
  shape: 'Форма и стекло',
  export: 'Сохранить иконку',
};

interface BaseDraftSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onDraft: (v: number) => void;
  onCommitDraft: () => void;
}

function BaseDraftSlider({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onDraft,
  onCommitDraft,
}: BaseDraftSliderProps) {
  const draggingRef = useRef(false);
  const changedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const flush = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (draggingRef.current) {
      draggingRef.current = false;
      if (changedRef.current) {
        changedRef.current = false;
        onCommitDraft();
      }
    }
  }, [onCommitDraft]);

  useEffect(() => {
    const onUp = () => flush();
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [flush]);

  return (
    <div
      onPointerDownCapture={() => {
        draggingRef.current = true;
        changedRef.current = false;
      }}
      onBlur={() => flush()}
    >
      <RangeSlider
        id={id}
        label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        unit={unit}
        onChange={(v) => {
          onDraft(v);
          if (draggingRef.current) {
            changedRef.current = true;
          } else {
            if (timerRef.current !== null) window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => {
              timerRef.current = null;
              onCommitDraft();
            }, 340);
          }
        }}
      />
    </div>
  );
}

interface IconEditorProps {
  onToast: (text: string, tone?: ToastItem['tone']) => void;
  onRegisterHistory?: (handler: HistoryHandler | null) => void;
  onHistoryChange?: (status: HistoryStatus) => void;
}

export function IconEditor({
  onToast,
  onRegisterHistory,
  onHistoryChange,
}: IconEditorProps) {
  const [doc, setDoc] = useState<IconDocument>(() => createDefaultIconDocument());
  const docRef = useRef<IconDocument>(doc);
  docRef.current = doc;

  const [assetVersion, setAssetVersion] = useState(0);
  const bumpAssets = useCallback(() => setAssetVersion((v) => v + 1), []);

  const registryRef = useRef<IconAssetRegistry | null>(null);
  if (!registryRef.current) {
    registryRef.current = new IconAssetRegistry({ dbLoader: loadIconAssetRecordFromDb });
  }
  const registry = registryRef.current;

  const [activeTab, setActiveTab] = useState<IconTabId>('bg');
  const [mobileSheetTab, setMobileSheetTab] = useState<IconTabId | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const [storageAvailable, setStorageAvailable] = useState(true);
  const [autosaveStatus, setAutosaveStatus] = useState<string>('Готово');

  const [cutoutOpen, setCutoutOpen] = useState(false);
  const [cutoutImg, setCutoutImg] = useState<HTMLImageElement | null>(null);
  const [cutoutName, setCutoutName] = useState('');
  const cutoutModeRef = useRef<{ mode: 'add' } | { mode: 'replace'; layerId: string }>({
    mode: 'add',
  });

  const [cutout3dState, setCutout3dState] = useState<{
    open: boolean;
    sourceImg: HTMLImageElement | null;
    sourceAssetId: string | null;
    sourceName: string;
    editingLayerId: string | null;
    initialParams: Record<string, unknown> | null;
  }>({
    open: false,
    sourceImg: null,
    sourceAssetId: null,
    sourceName: '',
    editingLayerId: null,
    initialParams: null,
  });

  const [showGuide, setShowGuide] = useState(false);

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRefs = useRef<Record<number, HTMLCanvasElement | null>>({});
  const thumbCanvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  const addLayerInputRef = useRef<HTMLInputElement | null>(null);
  const replaceLayerInputRef = useRef<HTMLInputElement | null>(null);
  const cutoutInputRef = useRef<HTMLInputElement | null>(null);
  const bgPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const jsonImportInputRef = useRef<HTMLInputElement | null>(null);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    target: 'layer' | 'bg';
    layerId?: string;
  } | null>(null);
  const dragMovedRef = useRef(false);

  const historyStateRef = useRef<IconHistoryState>(createInitialIconHistory(doc));
  const isUndoingRef = useRef(false);
  const isHydratingRef = useRef(true);
  const isMountedRef = useRef(true);
  const hasUserMutatedRef = useRef(false);
  const storageErrorNotifiedRef = useRef(false);
  const autosaveTimerRef = useRef<number | null>(null);
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const saveRunnerRef = useRef<CoalescedSaveRunner | null>(null);

  const syncRegistryWithDocumentAndHistory = useCallback(
    (activeDoc: IconDocument, histState: IconHistoryState) => {
      registry.setOwnerAssets('active-document', collectDocumentAssetIds(activeDoc));
      for (let i = 0; i < MAX_ICON_HISTORY; i++) {
        const snap = histState.snapshots[i];
        if (snap) {
          registry.setOwnerAssets(`history:${i}`, snap.assetIds);
        } else {
          registry.removeOwner(`history:${i}`);
        }
      }
    },
    [registry]
  );

  const syncHistoryStatus = useCallback(() => {
    const hs = historyStateRef.current;
    onHistoryChange?.({
      canUndo: hs.index > 0,
      canRedo: hs.index < hs.snapshots.length - 1,
    });
  }, [onHistoryChange]);

  const markMutated = useCallback(() => {
    hasUserMutatedRef.current = true;
    saveRunnerRef.current?.markDirty();
    setAutosaveStatus('Есть несохранённые правки');
  }, []);

  const draftDocument = useCallback(
    (updater: (prev: IconDocument) => IconDocument) => {
      const next = updater(docRef.current);
      if (next === docRef.current) return;
      docRef.current = next;
      setDoc(next);
      syncRegistryWithDocumentAndHistory(next, historyStateRef.current);
      markMutated();
    },
    [markMutated, syncRegistryWithDocumentAndHistory]
  );

  const commitDocument = useCallback(
    (updater: (prev: IconDocument) => IconDocument) => {
      const prev = docRef.current;
      const next = updater(prev);
      docRef.current = next;
      setDoc(next);
      if (!isUndoingRef.current) {
        historyStateRef.current = pushIconHistorySnapshot(historyStateRef.current, next, MAX_ICON_HISTORY);
        syncHistoryStatus();
      }
      syncRegistryWithDocumentAndHistory(next, historyStateRef.current);
      markMutated();
    },
    [markMutated, syncHistoryStatus, syncRegistryWithDocumentAndHistory]
  );

  const commitCurrentDraft = useCallback(() => {
    const current = docRef.current;
    const head = historyStateRef.current.snapshots[historyStateRef.current.index]?.document;
    if (head && JSON.stringify(head) === JSON.stringify(current)) {
      return;
    }
    if (!isUndoingRef.current) {
      historyStateRef.current = pushIconHistorySnapshot(
        historyStateRef.current,
        current,
        MAX_ICON_HISTORY
      );
      syncHistoryStatus();
    }
    syncRegistryWithDocumentAndHistory(current, historyStateRef.current);
    markMutated();
  }, [markMutated, syncHistoryStatus, syncRegistryWithDocumentAndHistory]);

  const draftBaseSettings = useCallback(
    (patch: Partial<IconSettings>) => {
      draftDocument((prev) => ({
        ...prev,
        base: {
          ...prev.base,
          ...patch,
          referenceGradient: patch.referenceGradient
            ? {
                ...patch.referenceGradient,
                colors: [...patch.referenceGradient.colors] as [string, string, string],
              }
            : prev.base.referenceGradient,
        },
        updatedAt: Date.now(),
      }));
    },
    [draftDocument]
  );

  const commitBaseSettings = useCallback(
    (updater: Partial<IconSettings> | ((prev: IconSettings) => IconSettings)) => {
      commitDocument((prev) => {
        const nextBase =
          typeof updater === 'function'
            ? updater(prev.base)
            : {
                ...prev.base,
                ...updater,
                referenceGradient: updater.referenceGradient
                  ? {
                      ...updater.referenceGradient,
                      colors: [...updater.referenceGradient.colors] as [string, string, string],
                    }
                  : prev.base.referenceGradient,
              };
        return {
          ...prev,
          base: nextBase,
          updatedAt: Date.now(),
        };
      });
    },
    [commitDocument]
  );

  const hydrateAndRefreshDocument = useCallback(
    async (targetDoc: IconDocument, updateLiveIfSame = true) => {
      await hydrateDocumentAssets(targetDoc, registry);
      if (targetDoc.customPlateAssetId) {
        const previewUrl = registry.getPreviewUrl(targetDoc.customPlateAssetId);
        if (previewUrl) {
          try {
            await ensureIconPlateImage(previewUrl);
          } catch {
            // ignore plate preload error
          }
          if (updateLiveIfSame && docRef.current.id === targetDoc.id && docRef.current.base.customPlateUrl !== previewUrl) {
            const refreshed: IconDocument = {
              ...docRef.current,
              base: { ...docRef.current.base, customPlateUrl: previewUrl },
            };
            docRef.current = refreshed;
            setDoc(refreshed);
          }
        }
      }
      bumpAssets();
    },
    [bumpAssets, registry]
  );

  const undo = useCallback(() => {
    const { nextState, snapshot } = stepIconHistoryUndo(historyStateRef.current);
    if (!snapshot) return;
    isUndoingRef.current = true;
    historyStateRef.current = nextState;
    const restored = cloneIconDocument(snapshot.document);
    docRef.current = restored;
    setDoc(restored);
    syncRegistryWithDocumentAndHistory(restored, nextState);
    syncHistoryStatus();
    void hydrateAndRefreshDocument(restored);
    markMutated();
    requestAnimationFrame(() => {
      isUndoingRef.current = false;
    });
  }, [hydrateAndRefreshDocument, markMutated, syncHistoryStatus, syncRegistryWithDocumentAndHistory]);

  const redo = useCallback(() => {
    const { nextState, snapshot } = stepIconHistoryRedo(historyStateRef.current);
    if (!snapshot) return;
    isUndoingRef.current = true;
    historyStateRef.current = nextState;
    const restored = cloneIconDocument(snapshot.document);
    docRef.current = restored;
    setDoc(restored);
    syncRegistryWithDocumentAndHistory(restored, nextState);
    syncHistoryStatus();
    void hydrateAndRefreshDocument(restored);
    markMutated();
    requestAnimationFrame(() => {
      isUndoingRef.current = false;
    });
  }, [hydrateAndRefreshDocument, markMutated, syncHistoryStatus, syncRegistryWithDocumentAndHistory]);

  useEffect(() => {
    onRegisterHistory?.({ undo, redo });
    syncHistoryStatus();
    return () => onRegisterHistory?.(null);
  }, [onRegisterHistory, undo, redo, syncHistoryStatus]);

  // Hydrate active/latest icon project from IndexedDB v2 on mount
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const activeProject = await loadActiveOrLatestIconProject(registry);
        if (!alive) return;
        setStorageAvailable(true);
        if (activeProject && !hasUserMutatedRef.current) {
          let clean = sanitizeIconDocument(activeProject.document);
          if (clean.customPlateAssetId) {
            const plateUrl = registry.getPreviewUrl(clean.customPlateAssetId);
            if (plateUrl) {
              await ensureIconPlateImage(plateUrl).catch(() => {});
              clean = { ...clean, base: { ...clean.base, customPlateUrl: plateUrl } };
            }
          }
          if (!alive || hasUserMutatedRef.current) return;
          docRef.current = clean;
          setDoc(clean);
          historyStateRef.current = createInitialIconHistory(clean);
          syncRegistryWithDocumentAndHistory(clean, historyStateRef.current);
          syncHistoryStatus();
          bumpAssets();
          saveRunnerRef.current?.markSynced();
          setAutosaveStatus('Восстановлен проект');
        } else if (!hasUserMutatedRef.current) {
          saveRunnerRef.current?.markSynced();
        }
      } catch {
        if (!alive) return;
        setStorageAvailable(false);
        setAutosaveStatus('Сессионный режим');
        onToast(
          'Локальное хранилище иконок недоступно — изменения сохранятся в текущей сессии и через JSON',
          'info'
        );
      } finally {
        if (alive) {
          isHydratingRef.current = false;
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [bumpAssets, onToast, registry, syncHistoryStatus, syncRegistryWithDocumentAndHistory]);

  const resolveLayerImage = useCallback(
    (layer: IconLayer) => registry.getImage(layer.assetId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registry, assetVersion]
  );

  const bgPhotoImg = useMemo(
    () => registry.getImage(doc.bgPhotoAssetId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registry, doc.bgPhotoAssetId, assetVersion]
  );

  const writeIconRecordToDb = useCallback(
    async (targetDoc: IconDocument): Promise<IconProjectRecord> => {
      const thumb = renderIconDocumentThumbnail(
        targetDoc,
        registry.getImage(targetDoc.bgPhotoAssetId),
        (l) => registry.getImage(l.assetId)
      );
      const record: IconProjectRecord = {
        id: targetDoc.id,
        name: targetDoc.name,
        document: targetDoc,
        thumbnailDataUrl: thumb,
        layerCount: targetDoc.layers.length,
        createdAt: targetDoc.createdAt,
        updatedAt: targetDoc.updatedAt || Date.now(),
      };
      await saveIconProjectToDb(record, registry);
      if (isMountedRef.current) {
        storageErrorNotifiedRef.current = false;
        setStorageAvailable(true);
        setAutosaveStatus('Сохранено');
      }
      return record;
    },
    [registry]
  );

  if (!saveRunnerRef.current) {
    saveRunnerRef.current = createCoalescedSaveRunner({
      save: async () => {
        await writeIconRecordToDb(docRef.current);
      },
      onSuccess: () => {
        storageErrorNotifiedRef.current = false;
        if (isMountedRef.current) {
          setStorageAvailable(true);
          setAutosaveStatus('Сохранено');
        }
      },
      onError: (err) => {
        const quota = isQuotaExceededError(err);
        if (isMountedRef.current) {
          setStorageAvailable(false);
          setAutosaveStatus(
            quota
              ? 'Недостаточно места (доступен JSON)'
              : 'Ошибка сохранения (доступен JSON)'
          );
          if (!storageErrorNotifiedRef.current) {
            storageErrorNotifiedRef.current = true;
            onToastRef.current(
              quota
                ? 'Недостаточно места в хранилище устройства — скачайте проект иконки в JSON'
                : 'Не удалось автосохранить проект иконки — скачайте JSON-копию',
              'error'
            );
          }
        }
      },
    });
  }

  const flushIconAutosave = useCallback((): Promise<boolean> => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (isHydratingRef.current && !hasUserMutatedRef.current) {
      return Promise.resolve(true);
    }
    return saveRunnerRef.current ? saveRunnerRef.current.flush() : Promise.resolve(true);
  }, []);

  const persistDocumentRecord = useCallback(
    async (targetDoc: IconDocument, silent = true): Promise<IconProjectRecord | null> => {
      try {
        const record = await writeIconRecordToDb(targetDoc);
        if (targetDoc.id === docRef.current.id) {
          saveRunnerRef.current?.markSynced();
        }
        return record;
      } catch (err) {
        const quota = isQuotaExceededError(err);
        if (isMountedRef.current) {
          setStorageAvailable(false);
          setAutosaveStatus(
            quota
              ? 'Недостаточно места (доступен JSON)'
              : 'Ошибка сохранения (доступен JSON)'
          );
          if (!silent) {
            onToast(
              quota
                ? 'Недостаточно места на устройстве — скачайте проект иконки в JSON'
                : 'Не удалось сохранить проект в IndexedDB — скачайте JSON-копию',
              'error'
            );
          }
        }
        return null;
      }
    },
    [onToast, writeIconRecordToDb]
  );

  // Debounced autosave (~650 ms)
  useEffect(() => {
    if (isHydratingRef.current || !saveRunnerRef.current?.hasPending()) return;
    if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void saveRunnerRef.current?.flush();
    }, 650);
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [doc]);

  // Flush pending icon edits on hide/unload/tab switch BEFORE releasing in-memory registry blobs
  useEffect(() => {
    isMountedRef.current = true;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushIconAutosave();
      }
    };
    const onPageHide = () => {
      void flushIconAutosave();
    };
    const onBeforeUnload = () => {
      void flushIconAutosave();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      isMountedRef.current = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      const runner = saveRunnerRef.current;
      const shouldFlush =
        runner && (!isHydratingRef.current || hasUserMutatedRef.current) && (runner.hasPending() || runner.isInFlight());
      if (shouldFlush) {
        void runner.flush().finally(() => {
          registry.clearMemory();
        });
      } else {
        registry.clearMemory();
      }
    };
  }, [flushIconAutosave, registry]);

  const isDesktop = useIsDesktop(() => setMobileSheetTab(null));

  const settings = doc.base;
  const activeLayer = useMemo(() => getActiveIconLayer(doc), [doc]);

  const applyLayerFitMode = useCallback(
    (layerId: string, fit: IconOverlayFit, targetImg?: HTMLImageElement | null) => {
      const layer = docRef.current.layers.find((l) => l.id === layerId);
      if (!layer || layer.locked) return;
      const img = targetImg ?? registry.getImage(layer.assetId);
      if (!img) {
        commitDocument((prev) => updateIconLayer(prev, layerId, { fit }));
        return;
      }
      const computed = computeIconFitFromImage(img, docRef.current.base.shape, fit);
      commitDocument((prev) =>
        updateIconLayer(prev, layerId, {
          fit,
          scale: computed.overlayScale,
          x: computed.overlayX,
          y: computed.overlayY,
          rotation: 0,
        })
      );
    },
    [commitDocument, registry]
  );

  const handleLoadImage = useCallback(
    async (
      file: File,
      target: 'add-layer' | 'replace-layer' | 'cutout' | 'bg'
    ) => {
      try {
        const asset = await registry.registerFile(file, { retain: false });
        const img = registry.getImage(asset.id);

        if (target === 'cutout') {
          if (img) {
            cutoutModeRef.current = { mode: 'add' };
            setCutoutImg(img);
            setCutoutName(file.name);
            setCutoutOpen(true);
          }
          return;
        }

        if (target === 'bg') {
          commitDocument((prev) => ({
            ...prev,
            bgPhotoAssetId: asset.id,
            bgPhotoName: file.name,
            base: { ...prev.base, bgMode: 'photo' },
            updatedAt: Date.now(),
          }));
          bumpAssets();
          onToast('Фоновое изображение загружено', 'success');
          return;
        }

        if (target === 'replace-layer' && activeLayer && !activeLayer.locked) {
          const fit = activeLayer.fit === 'manual' ? 'auto' : activeLayer.fit;
          const computed = img
            ? computeIconFitFromImage(img, docRef.current.base.shape, fit)
            : { overlayScale: activeLayer.scale, overlayX: 0, overlayY: 0 };
          commitDocument((prev) =>
            updateIconLayer(prev, activeLayer.id, {
              assetId: asset.id,
              sourceName: file.name,
              fit,
              scale: computed.overlayScale,
              x: computed.overlayX,
              y: computed.overlayY,
              rotation: 0,
            })
          );
          bumpAssets();
          onToast('Изображение слоя заменено', 'success');
          return;
        }

        // Default: add-layer
        if (docRef.current.layers.length >= MAX_ICON_LAYERS) {
          onToast(`Достигнут лимит слоёв (${MAX_ICON_LAYERS})`, 'error');
          return;
        }
        const computed = img
          ? computeIconFitFromImage(img, docRef.current.base.shape, 'auto')
          : { overlayScale: 62, overlayX: 0, overlayY: 0 };
        const baseName = file.name.replace(/\.[^.]+$/, '').trim() || `Слой ${docRef.current.layers.length + 1}`;
        commitDocument((prev) =>
          addIconLayer(prev, {
            name: baseName,
            assetId: asset.id,
            sourceName: file.name,
            fit: 'auto',
            scale: computed.overlayScale,
            x: computed.overlayX,
            y: computed.overlayY,
          })
        );
        setActiveTab('overlay');
        if (!isDesktop) setMobileSheetTab('overlay');
        bumpAssets();
        onToast('Новый слой добавлен и подогнан под форму', 'success');
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Не удалось загрузить файл', 'error');
      }
    },
    [activeLayer, bumpAssets, commitDocument, isDesktop, onToast, registry]
  );

  const openCutoutModal = () => {
    const activeImg = activeLayer ? registry.getImage(activeLayer.assetId) : null;
    if (activeLayer && activeImg && !activeLayer.locked) {
      cutoutModeRef.current = { mode: 'replace', layerId: activeLayer.id };
      setCutoutImg(activeImg);
      setCutoutName(activeLayer.sourceName || `${activeLayer.name}.png`);
      setCutoutOpen(true);
    } else {
      cutoutModeRef.current = { mode: 'add' };
      cutoutInputRef.current?.click();
    }
  };

  const applyCutoutImageToLayers = useCallback(
    async (img: HTMLImageElement, fileName: string, openPanel = true): Promise<string> => {
      const asset = await registry.registerImageElement(img, fileName, { retain: false });
      const mode = cutoutModeRef.current;

      if (mode.mode === 'replace') {
        const targetLayer = docRef.current.layers.find((l) => l.id === mode.layerId);
        if (targetLayer && !targetLayer.locked) {
          const fit = targetLayer.fit === 'manual' ? 'auto' : targetLayer.fit;
          const computed = computeIconFitFromImage(img, docRef.current.base.shape, fit);
          commitDocument((prev) =>
            updateIconLayer(prev, targetLayer.id, {
              assetId: asset.id,
              sourceName: fileName,
              fit,
              scale: computed.overlayScale,
              x: computed.overlayX,
              y: computed.overlayY,
              rotation: 0,
            })
          );
          if (openPanel) {
            setActiveTab('overlay');
            if (!isDesktop) setMobileSheetTab('overlay');
          }
          bumpAssets();
          return asset.id;
        }
      }

      const computed = computeIconFitFromImage(img, docRef.current.base.shape, 'auto');
      const baseName =
        fileName.replace(/\.[^.]+$/, '').trim() || `Вырезка ${docRef.current.layers.length + 1}`;
      commitDocument((prev) =>
        addIconLayer(prev, {
          name: baseName,
          assetId: asset.id,
          sourceName: fileName,
          fit: 'auto',
          scale: computed.overlayScale,
          x: computed.overlayX,
          y: computed.overlayY,
        })
      );
      if (openPanel) {
        setActiveTab('overlay');
        if (!isDesktop) setMobileSheetTab('overlay');
      }
      bumpAssets();
      return asset.id;
    },
    [bumpAssets, commitDocument, isDesktop, registry]
  );

  const openCutout3DForLayer = useCallback(
    async (layerId: string) => {
      const layer = docRef.current.layers.find((l) => l.id === layerId);
      if (!layer) return;
      if (layer.kind !== 'cutout3d' && docRef.current.layers.length >= MAX_ICON_LAYERS) {
        onToast(`Достигнут лимит слоёв (${MAX_ICON_LAYERS})`, 'error');
        return;
      }
      const sourceAssetId =
        layer.kind === 'cutout3d' ? layer.sourceAssetId || layer.assetId : layer.assetId;
      if (!sourceAssetId) {
        onToast('У слоя отсутствует исходное изображение для 3D', 'error');
        return;
      }
      let img = registry.getImage(sourceAssetId);
      if (!img) {
        img = await registry.ensureDecoded(sourceAssetId);
      }
      if (!img) {
        onToast('Не удалось загрузить исходник слоя для 3D-редактора', 'error');
        return;
      }
      setCutout3dState({
        open: true,
        sourceImg: img,
        sourceAssetId,
        sourceName: layer.sourceName || layer.name || 'object.png',
        editingLayerId: layer.kind === 'cutout3d' ? layer.id : null,
        initialParams: layer.kind === 'cutout3d' ? layer.params3d : null,
      });
    },
    [onToast, registry]
  );

  const handleApplyCutout3D = useCallback(
    async (result: Cutout3DApplyResult) => {
      try {
        const blob = dataUrlToBlob(result.dataUrl);
        const bakedAsset = await registry.registerBlob(blob, {
          name: `${result.layerName}.png`,
          retain: false,
        });
        const bakedImg = registry.getImage(bakedAsset.id) ?? (await registry.ensureDecoded(bakedAsset.id));
        const editingId = cutout3dState.editingLayerId;
        const srcAssetId = cutout3dState.sourceAssetId;

        if (editingId) {
          const existing = docRef.current.layers.find((l) => l.id === editingId);
          if (existing && !existing.locked) {
            const fit = existing.fit === 'manual' ? 'auto' : existing.fit;
            const computed = bakedImg
              ? computeIconFitFromImage(bakedImg, docRef.current.base.shape, fit)
              : { overlayScale: existing.scale, overlayX: existing.x, overlayY: existing.y };
            commitDocument((prev) =>
              updateIconLayer(prev, existing.id, {
                assetId: bakedAsset.id,
                sourceAssetId: srcAssetId,
                params3d: { ...result.params },
                fit,
                scale: computed.overlayScale,
                x: computed.overlayX,
                y: computed.overlayY,
              })
            );
            setCutout3dState((prev) => ({ ...prev, open: false }));
            bumpAssets();
            onToast('3D-слой обновлён', 'success');
            return;
          }
        }

        if (docRef.current.layers.length >= MAX_ICON_LAYERS) {
          onToast(`Достигнут лимит слоёв (${MAX_ICON_LAYERS})`, 'error');
          return;
        }

        const computed = bakedImg
          ? computeIconFitFromImage(bakedImg, docRef.current.base.shape, 'auto')
          : { overlayScale: 64, overlayX: 0, overlayY: 0 };

        commitDocument((prev) =>
          addCutout3DLayer(prev, {
            name: result.layerName,
            assetId: bakedAsset.id,
            sourceAssetId: srcAssetId,
            sourceName: `${result.layerName}.png`,
            params3d: { ...result.params },
            fit: 'auto',
            scale: computed.overlayScale,
            x: computed.overlayX,
            y: computed.overlayY,
          })
        );
        setCutout3dState((prev) => ({ ...prev, open: false }));
        setActiveTab('overlay');
        if (!isDesktop) setMobileSheetTab('overlay');
        bumpAssets();
        onToast('3D-объект добавлен на новый слой', 'success');
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Не удалось применить 3D-слой', 'error');
      }
    },
    [bumpAssets, commitDocument, cutout3dState.editingLayerId, cutout3dState.sourceAssetId, isDesktop, onToast, registry]
  );

  // Live gradient thumbnails
  useEffect(() => {
    const visible = activeTab === 'bg' || mobileSheetTab === 'bg';
    return scheduleLiveThumbRender(visible, settings.referenceGradient, thumbCanvasRefs.current);
  }, [
    activeTab,
    mobileSheetTab,
    settings.bgMode,
    settings.referenceGradient.style,
    settings.referenceGradient.colors[0],
    settings.referenceGradient.colors[1],
    settings.referenceGradient.colors[2],
    settings.referenceGradient.softness,
    settings.referenceGradient.intensity,
  ]);

  // Render main multi-layer icon preview & mini dock previews
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const canvas = mainCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const sz = clampIconSize(doc.base.size);
      const dpr =
        typeof window !== 'undefined' ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1;
      const previewPx = Math.min(1000, Math.max(sz, Math.round(360 * dpr)));
      if (canvas.width !== previewPx || canvas.height !== previewPx) {
        canvas.width = previewPx;
        canvas.height = previewPx;
      }
      renderIconDocumentCanvas({
        ctx,
        size: previewPx,
        document: doc,
        bgPhotoImg,
        resolveLayerImage,
        highQuality: false,
      });

      for (const pSize of ICON_PREVIEW_SIZES) {
        const pCanvas = previewCanvasRefs.current[pSize];
        if (!pCanvas) continue;
        const pCtx = pCanvas.getContext('2d');
        if (!pCtx) continue;
        const hiDpi = pSize * 2;
        if (pCanvas.width !== hiDpi || pCanvas.height !== hiDpi) {
          pCanvas.width = hiDpi;
          pCanvas.height = hiDpi;
        }
        pCtx.clearRect(0, 0, hiDpi, hiDpi);
        pCtx.imageSmoothingEnabled = true;
        pCtx.imageSmoothingQuality = 'high';
        pCtx.drawImage(canvas, 0, 0, hiDpi, hiDpi);
      }

      if (showGuide) {
        drawIconGuideOverlay(ctx, previewPx, doc.base);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [doc, bgPhotoImg, resolveLayerImage, assetVersion, showGuide]);

  const handleDownloadPng = useCallback(
    async (explicitSize?: number) => {
      const targetSize = clampIconSize(explicitSize ?? docRef.current.base.size);
      const dataUrl = exportIconDocumentDataUrl(
        docRef.current,
        targetSize,
        registry.getImage(docRef.current.bgPhotoAssetId),
        (l) => registry.getImage(l.assetId)
      );
      if (!dataUrl || !dataUrl.includes(',')) {
        onToast('Не удалось сформировать PNG', 'error');
        return;
      }
      const saved = await triggerDataUrlDownload(
        dataUrl,
        formatIconFilename(docRef.current.base.name, targetSize)
      );
      if (saved) {
        onToast(`Скачана иконка ${targetSize}×${targetSize} px`, 'success');
      } else {
        onToast('Не удалось сохранить PNG', 'error');
      }
    },
    [onToast, registry]
  );

  const handleDownloadZip = async () => {
    if (isZipping) return;
    setIsZipping(true);
    try {
      const current = docRef.current;
      const base = sanitizeFilename(current.base.name || 'app-icon', 'app-icon');
      const sizes = Array.from(new Set([...ICON_EXPORT_SIZES, clampIconSize(current.base.size)])).sort(
        (a, b) => a - b
      );
      const bgImg = registry.getImage(current.bgPhotoAssetId);
      const entries: { name: string; data: Uint8Array }[] = [];
      const exportedSizes: number[] = [];
      let failCount = 0;

      for (let i = 0; i < sizes.length; i++) {
        const sz = sizes[i];
        if (i > 0) {
          await new Promise((r) => setTimeout(r, 16));
        }
        try {
          const dataUrl = exportIconDocumentDataUrl(current, sz, bgImg, (l) =>
            registry.getImage(l.assetId)
          );
          if (!dataUrl || !dataUrl.includes(',')) {
            failCount++;
            continue;
          }
          const data = dataUrlToBytes(dataUrl);
          if (!data.length) {
            failCount++;
            continue;
          }
          entries.push({ name: `${base}_${sz}x${sz}.png`, data });
          exportedSizes.push(sz);
        } catch {
          failCount++;
        }
      }

      if (!entries.length) {
        onToast('Не удалось сформировать PNG для ZIP-архива', 'error');
        return;
      }

      const zipBlob = createZipBlob(entries);
      const saved = await triggerBlobDownload(zipBlob, `${base}_icons.zip`);
      if (!saved) {
        onToast('Не удалось сохранить ZIP-архив', 'error');
      } else if (failCount > 0) {
        onToast(
          `ZIP-набор: ${entries.length} из ${sizes.length} (${exportedSizes.join(', ')} px)`,
          'info'
        );
      } else {
        onToast(`ZIP-набор (${exportedSizes.join(', ')} px) скачан`, 'success');
      }
    } catch {
      onToast('Ошибка создания ZIP-архива', 'error');
    } finally {
      setIsZipping(false);
    }
  };

  // =========================================================================
  // JSON Import/Export Actions
  // =========================================================================

  const handleExportProjectJson = async (projectId?: string) => {
    try {
      let target: IconProjectRecord;
      if (!projectId || projectId === docRef.current.id) {
        const cur = docRef.current;
        target = {
          id: cur.id,
          name: cur.name,
          document: cur,
          thumbnailDataUrl: null,
          layerCount: cur.layers.length,
          createdAt: cur.createdAt,
          updatedAt: cur.updatedAt,
        };
      } else {
        const loaded = await loadIconProjectFromDb(projectId);
        if (!loaded) throw new Error('Проект не найден');
        await hydrateDocumentAssets(loaded.document, registry);
        target = loaded;
      }

      const jsonText = await serializeIconProjectToJson(target, registry);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const fileName = `${sanitizeFilename(target.name || 'icon-project', 'icon-project')}.iconstudio.json`;
      const saved = await triggerBlobDownload(blob, fileName);
      if (saved) {
        onToast(`Проект экспортирован в ${fileName}`, 'success');
      } else {
        onToast('Не удалось сохранить файл проекта JSON', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка экспорта проекта JSON', 'error');
    }
  };

  const handleImportProjectJson = async (file: File) => {
    try {
      if (file.size > 50 * 1024 * 1024) {
        throw new Error('JSON-файл превышает 50 МБ');
      }
      const text = await file.text();
      const imported = await importIconProjectFromJson(text, registry);
      await hydrateDocumentAssets(imported.document, registry);
      let hydratedDoc = imported.document;
      if (hydratedDoc.customPlateAssetId) {
        const plateUrl = registry.getPreviewUrl(hydratedDoc.customPlateAssetId);
        if (plateUrl) {
          await ensureIconPlateImage(plateUrl).catch(() => {});
          hydratedDoc = { ...hydratedDoc, base: { ...hydratedDoc.base, customPlateUrl: plateUrl } };
        }
      }

      docRef.current = hydratedDoc;
      setDoc(hydratedDoc);
      historyStateRef.current = createInitialIconHistory(hydratedDoc);
      syncRegistryWithDocumentAndHistory(hydratedDoc, historyStateRef.current);
      syncHistoryStatus();
      bumpAssets();
      await persistDocumentRecord(hydratedDoc, true);
      onToast(`Проект «${imported.name}» импортирован`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Повреждённый или несовместимый файл проекта', 'error');
    }
  };

  // =========================================================================
  // Canvas Pointer Drag (Layer or Background Photo)
  // =========================================================================

  const canDragLayer =
    activeTab === 'overlay' &&
    Boolean(activeLayer && !activeLayer.locked && resolveLayerImage(activeLayer));
  const canDragBg = activeTab === 'bg' && settings.bgMode === 'photo' && Boolean(bgPhotoImg);
  const canDrag = canDragLayer || canDragBg;

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDrag) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragMovedRef.current = false;
    if (canDragLayer && activeLayer) {
      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: activeLayer.x,
        origY: activeLayer.y,
        target: 'layer',
        layerId: activeLayer.id,
      };
    } else if (canDragBg) {
      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: settings.bgPhotoX,
        origY: settings.bgPhotoY,
        target: 'bg',
      };
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const dr = dragRef.current;
    if (!dr || !dr.active || dr.pointerId !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - dr.startX) / Math.max(1, rect.width * 0.5)) * 100;
    const dy = ((e.clientY - dr.startY) / Math.max(1, rect.height * 0.5)) * 100;
    if (Math.abs(e.clientX - dr.startX) <= 1 && Math.abs(e.clientY - dr.startY) <= 1) {
      return;
    }
    dragMovedRef.current = true;
    if (dr.target === 'layer' && dr.layerId) {
      draftDocument((prev) =>
        updateIconLayer(prev, dr.layerId!, {
          x: clamp(Math.round(dr.origX + dx), -100, 100),
          y: clamp(Math.round(dr.origY + dy), -100, 100),
          fit: 'manual',
        })
      );
    } else if (dr.target === 'bg') {
      draftBaseSettings({
        bgPhotoX: clamp(Math.round(dr.origX + dx), -100, 100),
        bgPhotoY: clamp(Math.round(dr.origY + dy), -100, 100),
      });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      if (dragMovedRef.current) {
        dragMovedRef.current = false;
        commitCurrentDraft();
      }
    }
  };

  const updateRefGradient = (cfg: ReferenceGradientConfig, isDraft = false) => {
    if (isDraft) {
      draftBaseSettings({ referenceGradient: cfg, bgMode: 'live' });
    } else {
      commitBaseSettings({ referenceGradient: cfg, bgMode: 'live' });
    }
  };

  const renderPanelContent = (tab: IconTabId) => (
    <div className="space-y-4">
      {tab === 'bg' && (
        <>
          <div className={`space-y-2 ${CARD_INSET} p-3`}>
            <BaseDraftSlider
              id="icon-background-opacity"
              label="Прозрачность фона"
              value={settings.backgroundOpacity}
              min={0}
              max={100}
              unit="%"
              onDraft={(v) => draftBaseSettings({ backgroundOpacity: v })}
              onCommitDraft={commitCurrentDraft}
            />
            <p className="text-[10px] text-[var(--cs-text-muted)]">
              Управляет общей прозрачностью выбранного фона: градиента, цвета или фото
            </p>
          </div>

          <label
            title="Вспомогательная разметка предпросмотра (не экспортируется)"
            className={`flex items-center justify-between gap-2.5 px-3 py-2.5 ${CARD_INSET} text-xs font-medium text-[var(--cs-text)] cursor-pointer`}
          >
            <span>Показать разметку</span>
            <input
              type="checkbox"
              checked={showGuide}
              onChange={(e) => setShowGuide(e.target.checked)}
              className="w-4 h-4 accent-[var(--cs-accent)] shrink-0"
            />
          </label>

          <div className={`${DESKTOP_TAB_TRACK} grid-cols-3`}>
            {[
              { id: 'live', label: 'Градиент' },
              { id: 'solid', label: 'Цвет' },
              { id: 'photo', label: 'Фото' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => commitBaseSettings({ bgMode: m.id as IconSettings['bgMode'] })}
                className={`${getSubTabClass(settings.bgMode === m.id)} px-1`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {settings.bgMode === 'live' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {LIVE_GRADIENT_PRESETS.map((preset) => {
                  const active = settings.referenceGradient.style === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateRefGradient({
                          style: preset.id,
                          colors: [...preset.defaults],
                          softness: settings.referenceGradient.softness,
                          intensity: settings.referenceGradient.intensity,
                        })
                      }
                      className={`p-1.5 text-left flex flex-col gap-1.5 ${getOptionChipClass(active)}`}
                    >
                      <canvas
                        ref={(el) => {
                          thumbCanvasRefs.current[preset.id] = el;
                        }}
                        width={96}
                        height={96}
                        className="w-full aspect-square rounded-lg block"
                      />
                      <span className="text-[11px] font-semibold text-[var(--cs-text)] leading-tight truncate">
                        {preset.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(['Цвет 1', 'Цвет 2', 'Фон'] as const).map((lbl, idx) => (
                  <label
                    key={lbl}
                    className="flex flex-col items-center gap-1 text-[11px] text-[var(--cs-text-muted)]"
                  >
                    <input
                      type="color"
                      value={settings.referenceGradient.colors[idx]}
                      onChange={(e) => {
                        const colors = [...settings.referenceGradient.colors] as [
                          string,
                          string,
                          string,
                        ];
                        colors[idx] = e.target.value;
                        updateRefGradient({ ...settings.referenceGradient, colors });
                      }}
                      className="w-full h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer"
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>

              <details className={`${CARD_INSET} p-3`}>
                <summary className="cursor-pointer text-xs font-semibold text-[var(--cs-text)]">
                  Дополнительно: точная настройка градиента
                </summary>
                <div className="pt-3 space-y-3">
                  <BaseDraftSlider
                    id="icon-grad-soft"
                    label="Плавность"
                    value={settings.referenceGradient.softness}
                    min={20}
                    max={100}
                    unit="%"
                    onDraft={(v) =>
                      updateRefGradient({ ...settings.referenceGradient, softness: v }, true)
                    }
                    onCommitDraft={commitCurrentDraft}
                  />
                  <BaseDraftSlider
                    id="icon-grad-int"
                    label="Свечение"
                    value={settings.referenceGradient.intensity}
                    min={50}
                    max={150}
                    unit="%"
                    onDraft={(v) =>
                      updateRefGradient({ ...settings.referenceGradient, intensity: v }, true)
                    }
                    onCommitDraft={commitCurrentDraft}
                  />
                </div>
              </details>
            </div>
          )}

          {settings.bgMode === 'solid' && (
            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-2">
                {ICON_SOLID_SWATCHES.map((sw) => {
                  const active = settings.solidColor.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => commitBaseSettings({ solidColor: sw.hex })}
                      className={`p-1.5 flex flex-col items-center gap-1 ${getOptionChipClass(active)}`}
                    >
                      <span
                        className="w-7 h-7 rounded-lg border border-black/15 dark:border-white/15"
                        style={{ backgroundColor: sw.hex }}
                      />
                      <span className="text-[10px] font-medium text-[var(--cs-text)] truncate max-w-full">
                        {sw.name}
                      </span>
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)] cursor-pointer">
                <span className="font-medium">Свой цвет фона</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase text-[var(--cs-text-muted)]">
                    {settings.solidColor}
                  </span>
                  <input
                    type="color"
                    value={settings.solidColor}
                    onChange={(e) => commitBaseSettings({ solidColor: e.target.value })}
                    className="w-8 h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer"
                  />
                </div>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={settings.solidDepth}
                  onChange={(e) => commitBaseSettings({ solidDepth: e.target.checked })}
                  className="w-4 h-4 accent-[var(--cs-accent)]"
                />
                <span>Мягкий матовый объём (сверху светлее)</span>
              </label>
            </div>
          )}

          {settings.bgMode === 'photo' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => bgPhotoInputRef.current?.click()}
                  className={`flex-1 ${BTN_SECONDARY}`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{bgPhotoImg ? 'Заменить фон' : 'Выбрать картинку'}</span>
                </button>
                {doc.bgPhotoAssetId && (
                  <button
                    type="button"
                    aria-label="Удалить фоновое изображение"
                    onClick={() => {
                      commitDocument((prev) => ({
                        ...prev,
                        bgPhotoAssetId: null,
                        bgPhotoName: '',
                        updatedAt: Date.now(),
                      }));
                    }}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] flex items-center justify-center text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)] hover:bg-[var(--cs-danger-soft)] transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              {doc.bgPhotoName && (
                <p className="text-[11px] text-[var(--cs-text-muted)] truncate">
                  Файл: {doc.bgPhotoName}
                </p>
              )}
              <BaseDraftSlider
                id="icon-bg-zoom"
                label="Масштаб фона"
                value={settings.bgPhotoZoom}
                min={100}
                max={280}
                unit="%"
                onDraft={(v) => draftBaseSettings({ bgPhotoZoom: v })}
                onCommitDraft={commitCurrentDraft}
              />
              <BaseDraftSlider
                id="icon-bg-blur"
                label="Размытие фона"
                value={settings.bgPhotoBlur}
                min={0}
                max={24}
                unit="px"
                onDraft={(v) => draftBaseSettings({ bgPhotoBlur: v })}
                onCommitDraft={commitCurrentDraft}
              />
              <BaseDraftSlider
                id="icon-bg-bright"
                label="Яркость фона"
                value={settings.bgPhotoBrightness}
                min={40}
                max={160}
                unit="%"
                onDraft={(v) => draftBaseSettings({ bgPhotoBrightness: v })}
                onCommitDraft={commitCurrentDraft}
              />
            </div>
          )}
        </>
      )}

      {tab === 'overlay' && (
        <IconLayersPanel
          layers={doc.layers}
          activeLayerId={activeLayer?.id ?? null}
          iconShape={settings.shape}
          maxLayers={MAX_ICON_LAYERS}
          getPreviewUrl={(assetId) => registry.getPreviewUrl(assetId)}
          onAddLayerClick={() => addLayerInputRef.current?.click()}
          onCutoutClick={openCutoutModal}
          onReplaceLayerImageClick={() => replaceLayerInputRef.current?.click()}
          onSelectLayer={(layerId) =>
            setDoc((prev) => {
              const next = selectIconLayer(prev, layerId);
              docRef.current = next;
              return next;
            })
          }
          onToggleVisible={(layerId) =>
            commitDocument((prev) => toggleIconLayerVisibility(prev, layerId))
          }
          onToggleLock={(layerId) =>
            commitDocument((prev) => toggleIconLayerLock(prev, layerId))
          }
          onMoveLayer={(layerId, dir) =>
            commitDocument((prev) => reorderIconLayer(prev, layerId, dir))
          }
          onDuplicateLayer={(layerId) => {
            commitDocument((prev) => duplicateIconLayer(prev, layerId));
            onToast('Слой дублирован', 'success');
          }}
          onDeleteLayer={(layerId) => {
            commitDocument((prev) => removeIconLayer(prev, layerId));
            onToast('Слой удалён', 'info');
          }}
          onDraftLayerPatch={(layerId, patch) =>
            draftDocument((prev) => updateIconLayer(prev, layerId, patch))
          }
          onCommitLayerPatch={(layerId, patch) =>
            commitDocument((prev) => updateIconLayer(prev, layerId, patch))
          }
          onCommitDraft={commitCurrentDraft}
          onApplyFit={(layerId, fit) => applyLayerFitMode(layerId, fit)}
          onConvertLayerTo3D={(layerId) => void openCutout3DForLayer(layerId)}
        />
      )}

      {tab === 'shape' && (
        <>
          <div className={`${CARD_INSET} p-3 space-y-3`}>
            <BaseDraftSlider
              id="icon-pad"
              label="Прозрачный отступ по краям"
              value={settings.padding}
              min={0}
              max={16}
              unit="%"
              onDraft={(v) => draftBaseSettings({ padding: v })}
              onCommitDraft={commitCurrentDraft}
            />
            <BaseDraftSlider
              id="icon-rim"
              label="Верхний блик / фаска"
              value={settings.rimGloss}
              min={0}
              max={100}
              unit="%"
              onDraft={(v) => draftBaseSettings({ rimGloss: v })}
              onCommitDraft={commitCurrentDraft}
            />
            <BaseDraftSlider
              id="icon-outline-width"
              label="Толщина обводки"
              value={settings.outlineWidth ?? 0}
              min={0}
              max={100}
              unit="%"
              onDraft={(v) => draftBaseSettings({ outlineWidth: v })}
              onCommitDraft={commitCurrentDraft}
            />
          </div>

          <IconShapeSelector
            options={ICON_SHAPE_OPTIONS}
            value={settings.shape}
            onChange={(shape) => commitBaseSettings({ shape })}
            gridTestId="icon-shape-grid"
            thumbTestIdPrefix="icon-shape-thumb"
            buttonTestIdPrefix="icon-shape-btn"
          />

          <div className="space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--cs-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showLiquidGlass}
                onChange={(e) => commitBaseSettings({ showLiquidGlass: e.target.checked })}
                className="w-4 h-4 accent-[var(--cs-accent)]"
              />
              <span>Эффект жидкого стекла</span>
            </label>
            {settings.showLiquidGlass && (
              <details className={`${CARD_INSET} p-3`}>
                <summary className="cursor-pointer text-xs font-semibold text-[var(--cs-text)]">
                  Тонкая настройка стекла
                </summary>
                <div className="pt-3 space-y-3">
                  <BaseDraftSlider
                    id="icon-glass-edge"
                    label="Преломление краёв"
                    value={settings.glassEdge}
                    min={0}
                    max={100}
                    unit="%"
                    onDraft={(v) => draftBaseSettings({ glassEdge: v })}
                    onCommitDraft={commitCurrentDraft}
                  />
                  <BaseDraftSlider
                    id="icon-glass-wave"
                    label="Волна стекла"
                    value={settings.glassWave}
                    min={0}
                    max={100}
                    unit="%"
                    onDraft={(v) => draftBaseSettings({ glassWave: v })}
                    onCommitDraft={commitCurrentDraft}
                  />
                </div>
              </details>
            )}
          </div>

          <button
            type="button"
            onClick={() => commitBaseSettings(DEFAULT_ICON_SETTINGS)}
            className={`w-full ${BTN_SECONDARY}`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить базовые настройки</span>
          </button>
        </>
      )}

      {tab === 'export' && (
        <>
          <div className="space-y-1.5">
            <label htmlFor="icon-file-name" className="text-xs font-medium text-[var(--cs-text-muted)]">
              Имя файла
            </label>
            <input
              id="icon-file-name"
              type="text"
              value={settings.name}
              onChange={(e) => commitBaseSettings({ name: e.target.value })}
              placeholder="app-icon"
              className={INPUT_CLASS}
            />
          </div>

          <IconSizeControl
            idPrefix="icon"
            size={settings.size}
            onDraftChange={(v) => draftBaseSettings({ size: v })}
            onCommit={(v) => commitBaseSettings({ size: v })}
          />

          <button
            type="button"
            onClick={() => handleDownloadPng()}
            className={`w-full min-h-[46px] text-sm ${BTN_PRIMARY}`}
          >
            <Download className="w-4 h-4" />
            <span>
              Скачать PNG ({clampIconSize(settings.size)}×{clampIconSize(settings.size)})
            </span>
          </button>

          <button
            type="button"
            disabled={isZipping}
            onClick={handleDownloadZip}
            className={`w-full ${BTN_SECONDARY}`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isZipping ? 'Собираю набор…' : 'Скачать набор ZIP (192–500 px)'}</span>
          </button>

          <hr className="border-[var(--cs-border-subtle)]" />

          <div className="space-y-2">
            <span className="text-xs font-semibold text-[var(--cs-text)]">
              Резервная копия JSON
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleExportProjectJson()}
                className={BTN_SECONDARY}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Экспорт JSON</span>
              </button>
              <button
                type="button"
                onClick={() => jsonImportInputRef.current?.click()}
                className={BTN_SECONDARY}
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Импорт JSON</span>
              </button>
            </div>
          </div>

          <p className="text-[11px] text-[var(--cs-text-muted)] leading-relaxed">
            Экспортируется PNG с прозрачным альфа-каналом вокруг формы для iOS, macOS, Android, One UI и веб-манифестов.
          </p>
        </>
      )}
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row lg:items-start gap-6">
      <input
        ref={addLayerInputRef}
        type="file"
        accept="image/png,image/svg+xml,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadImage(f, 'add-layer');
          e.target.value = '';
        }}
      />
      <input
        ref={replaceLayerInputRef}
        type="file"
        accept="image/png,image/svg+xml,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadImage(f, 'replace-layer');
          e.target.value = '';
        }}
      />
      <input
        ref={cutoutInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadImage(f, 'cutout');
          e.target.value = '';
        }}
      />
      <input
        ref={bgPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadImage(f, 'bg');
          e.target.value = '';
        }}
      />
      <input
        ref={jsonImportInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportProjectJson(f);
          e.target.value = '';
        }}
      />

      {/* Left Stage Column */}
      <div className="flex-1 min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--cs-text-muted)] tabular-nums">
            <span className="font-semibold text-[var(--cs-text)] truncate max-w-[160px] sm:max-w-[220px]">
              {doc.name}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {doc.layers.length} сл.
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {clampIconSize(settings.size)}×{clampIconSize(settings.size)} px
            </span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline text-[11px]">{autosaveStatus}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`${SEG_TRACK} grid-cols-3`}
              role="group"
              aria-label="Подложка предпросмотра"
            >
              {[
                { id: 'checker', label: 'Сетка' },
                { id: 'dark', label: 'Тёмный' },
                { id: 'light', label: 'Светлый' },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => commitBaseSettings({ stageBackdrop: b.id as StageBackdrop })}
                  className={`${getSegItemClass(settings.stageBackdrop === b.id)} min-h-[28px] px-2.5 text-[11px]`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Interactive Stage */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleLoadImage(f, 'add-layer');
          }}
          data-cs-slider-preserve-container
          data-testid="icon-stage-section"
          className={`relative border overflow-x-hidden touch-pan-y transition-colors flex flex-col items-center ${
            mobileSheetTab
              ? 'max-lg:fixed max-lg:left-0 max-lg:right-0 max-lg:top-[var(--cs-header-h,124px)] max-lg:h-[clamp(172px,33dvh,256px)] max-lg:z-[41] max-lg:rounded-b-2xl max-lg:border-x-0 max-lg:border-t-0 max-lg:p-3 max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:justify-start lg:rounded-2xl lg:p-10 lg:justify-center'
              : 'rounded-2xl p-5 sm:p-10 justify-center'
          } ${
            isDragOver ? 'border-[var(--cs-accent)] ring-2 ring-[var(--cs-accent-ring)]' : 'border-[var(--cs-border)]'
          } ${
            settings.stageBackdrop === 'dark'
              ? 'bg-[#0c0e13]'
              : settings.stageBackdrop === 'light'
                ? 'bg-[#eef1f6]'
                : 'bg-[#e5e7eb] dark:bg-[#111319]'
          }`}
          style={{
            ...(settings.stageBackdrop === 'checker' ? CHECKERBOARD_STYLE : {}),
            ...(mobileSheetTab
              ? {
                  height: 'calc(clamp(172px, 33dvh, 256px) + 24px)',
                  paddingBottom: 36,
                  borderBottomLeftRadius: 24,
                  borderBottomRightRadius: 24,
                  clipPath: 'inset(0 round 0 0 24px 24px)',
                  WebkitClipPath: 'inset(0 round 0 0 24px 24px)',
                }
              : {}),
          }}
        >
          <div
            data-cs-slider-preserve
            className={`aspect-square my-auto flex items-center justify-center ${
              mobileSheetTab
                ? 'max-lg:h-full max-lg:w-auto max-lg:max-w-full lg:w-full lg:max-w-[360px]'
                : 'w-full max-w-[300px] sm:max-w-[360px]'
            }`}
          >
            <canvas
              ref={mainCanvasRef}
              data-testid="icon-preview-canvas"
              width={clampIconSize(settings.size)}
              height={clampIconSize(settings.size)}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              onDoubleClick={() => {
                if (canDragLayer && activeLayer) {
                  applyLayerFitMode(
                    activeLayer.id,
                    activeLayer.fit === 'manual' ? 'auto' : activeLayer.fit
                  );
                } else if (canDragBg) {
                  commitBaseSettings({ bgPhotoX: 0, bgPhotoY: 0 });
                }
              }}
              className={`w-full h-full object-contain select-none drop-shadow-[0_18px_36px_rgba(0,0,0,0.38)] ${
                canDrag ? 'touch-none cursor-grab active:cursor-grabbing' : 'touch-pan-y cursor-default'
              }`}
            />
          </div>
        </section>

        {/* Compact Stage Actions Below Preview */}
        <div
          aria-label="Быстрые действия с иконкой"
          className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2"
        >
          <button
            type="button"
            onClick={() => addLayerInputRef.current?.click()}
            className={BTN_STAGE_PRIMARY}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Добавить PNG</span>
          </button>
          <button
            type="button"
            onClick={openCutoutModal}
            className={BTN_STAGE_SECONDARY}
          >
            <Scissors className="w-3.5 h-3.5 text-[var(--cs-accent2-text)] shrink-0" />
            <span>Вырезать объект</span>
          </button>
          <button
            type="button"
            onClick={() => bgPhotoInputRef.current?.click()}
            className={BTN_STAGE_SECONDARY}
          >
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Свой фон</span>
          </button>
          {activeLayer && (activeLayer.assetId || (activeLayer.kind === 'cutout3d' && activeLayer.sourceAssetId)) && (
            <button
              type="button"
              data-testid="stage-to-3d-btn"
              onClick={() => void openCutout3DForLayer(activeLayer.id)}
              className={BTN_STAGE_ACCENT_SOFT}
            >
              <Box className="w-3.5 h-3.5 shrink-0" />
              <span>{activeLayer.kind === 'cutout3d' ? 'Настроить 3D' : 'В 3D'}</span>
            </button>
          )}
          {activeLayer && !activeLayer.locked && (
            <button
              type="button"
              onClick={() => applyLayerFitMode(activeLayer.id, 'auto')}
              className={BTN_STAGE_SECONDARY}
            >
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
              <span>Центр</span>
            </button>
          )}
        </div>

        {/* Live Dock Size Preview Strip */}
        <section className={`${CARD_SURFACE} p-4 flex flex-wrap items-center justify-between gap-4`}>
          <div className="space-y-0.5">
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">
              Размеры на экране
            </h3>
            <p className="text-[11px] text-[var(--cs-text-muted)]">
              Док, домашний экран, настройки и мини-значок
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3 sm:gap-4">
            {ICON_PREVIEW_SIZES.map((sz) => (
              <div key={sz} className="flex flex-col items-center gap-1.5">
                <canvas
                  ref={(el) => {
                    previewCanvasRefs.current[sz] = el;
                  }}
                  width={sz * 2}
                  height={sz * 2}
                  style={{ width: sz, height: sz }}
                  className="block drop-shadow-xs"
                />
                <span className="text-[10px] font-medium tabular-nums text-[var(--cs-text-muted)]">
                  {sz}px
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Subtle Reset Action */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowResetConfirm(true)}
            className="min-h-[34px] px-3 rounded-xl border border-transparent hover:border-[var(--cs-danger)]/35 text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)] hover:bg-[var(--cs-danger-soft)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить всё</span>
          </button>
        </div>

        <PromptDialog
          open={showResetConfirm}
          mode="confirm"
          title="Сбросить настройки и слои иконки?"
          description="Фон, форма, эффекты и все слои текущего проекта будут сброшены. Вы сможете отменить сброс кнопкой «Назад»."
          confirmLabel="Да, сбросить"
          danger
          onCancel={() => setShowResetConfirm(false)}
          onConfirm={() => {
            commitDocument((prev) => ({
              ...createDefaultIconDocument(DEFAULT_ICON_SETTINGS, prev.name),
              id: prev.id,
              createdAt: prev.createdAt,
            }));
            setCutoutImg(null);
            setCutoutName('');
            setCutoutOpen(false);
            setShowResetConfirm(false);
            onToast('Настройки и слои сброшены', 'success');
          }}
        />
      </div>

      {/* Desktop Right Sticky Sidebar */}
      <aside
        aria-label="Настройки иконки"
        className={`${SIDEBAR_ASIDE} space-y-4`}
      >
        <nav
          className={`${DESKTOP_TAB_TRACK} grid-cols-4`}
          role="tablist"
          aria-label="Вкладки редактора иконок"
        >
          {ICON_TABS.map((t) => {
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

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Инструменты редактора иконок"
        className={`${MOBILE_NAV_BAR} touch-manipulation grid-cols-4`}
      >
        {ICON_TABS.map((t) => {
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
              className={`touch-manipulation min-w-0 w-full h-12 px-0 flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                active
                  ? 'text-[var(--cs-accent-text)]'
                  : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="whitespace-nowrap text-[9.5px] min-[360px]:text-[10px] min-[390px]:text-[11px] leading-none font-medium tracking-[-0.015em]">
                {t.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Slide-Up Sheet */}
      <MobileBottomSheet
        open={Boolean(mobileSheetTab)}
        title={mobileSheetTab ? ICON_TAB_TITLES[mobileSheetTab] : ''}
        titleId="icon-mobile-sheet-title"
        splitBelowPinned
        zIndexClass="z-[42]"
        topOffset="calc(var(--cs-header-h, 124px) + clamp(172px, 33dvh, 256px) + 24px)"
        onClose={() => setMobileSheetTab(null)}
        scrollTestId="mobile-icon-sheet-scroll"
      >
        {renderPanelContent(activeTab)}
      </MobileBottomSheet>

      <CutoutModal
        open={cutoutOpen}
        sourceImg={cutoutImg}
        sourceName={cutoutName}
        onClose={() => setCutoutOpen(false)}
        onApply={async (img, fileName) => {
          try {
            const wasReplace = cutoutModeRef.current.mode === 'replace';
            await applyCutoutImageToLayers(img, fileName, true);
            onToast(
              wasReplace ? 'Объект вырезан и обновлён в слое' : 'Вырезанный объект добавлен новым слоем',
              'success'
            );
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Не удалось применить вырезку', 'error');
          }
        }}
        onOpen3D={async (img, fileName) => {
          try {
            const sourceAssetId = await applyCutoutImageToLayers(img, fileName, false);
            setCutout3dState({
              open: true,
              sourceImg: img,
              sourceAssetId,
              sourceName: fileName,
              editingLayerId: null,
              initialParams: null,
            });
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Не удалось открыть 3D-редактор', 'error');
          }
        }}
      />

      {cutout3dState.open && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs text-white flex items-center justify-center text-xs">
              Загрузка 3D-редактора…
            </div>
          }
        >
          <Cutout3DModal
            open={cutout3dState.open}
            sourceImg={cutout3dState.sourceImg}
            sourceName={cutout3dState.sourceName}
            initialParams={cutout3dState.initialParams}
            isEditing={Boolean(cutout3dState.editingLayerId)}
            onClose={() => setCutout3dState((prev) => ({ ...prev, open: false }))}
            onApply={handleApplyCutout3D}
          />
        </Suspense>
      )}
    </div>
  );
}

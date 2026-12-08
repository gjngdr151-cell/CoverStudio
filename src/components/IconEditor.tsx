import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Crosshair,
  Download,
  FileUp,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Palette,
  RotateCcw,
  Scissors,
  Shapes,
  Shield,
  Trash2,
  Upload,
  X,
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
  IconShape,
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
  deleteIconProjectFromDb,
  duplicateIconLayer,
  getActiveIconLayer,
  hydrateDocumentAssets,
  importIconProjectFromJson,
  listIconProjectsFromDb,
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
  ICON_PLATE_COLOR_SWATCHES,
  ICON_PLATE_GRADIENT_PRESETS,
  ICON_PLATE_MATERIAL_OPTIONS,
  ICON_PLATE_PRESETS,
  ICON_PLATE_SHAPE_OPTIONS,
  ICON_PREVIEW_SIZES,
  ICON_SHAPE_OPTIONS,
  ICON_SOLID_SWATCHES,
  clampIconSize,
  computeIconFitFromImage,
  computeIconSurfaceRect,
  drawMagicOsSafeGuide,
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
import {
  BTN_SECONDARY,
  CHECKERBOARD_STYLE,
  scheduleLiveThumbRender,
  useEscapeKey,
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
import { IconProjectsModal } from './IconProjectsModal';
import { IconSizeControl } from './IconSizeControl';
import { RangeSlider } from './RangeSlider';

const ICON_TABS: { id: IconTabId; label: string; icon: typeof Palette }[] = [
  { id: 'bg', label: 'Фон', icon: Palette },
  { id: 'plate', label: 'Подложка', icon: Shield },
  { id: 'overlay', label: 'Картинка', icon: Layers },
  { id: 'shape', label: 'Форма', icon: Shapes },
  { id: 'export', label: 'Сохранить', icon: Download },
];

const ICON_TAB_TITLES: Record<IconTabId, string> = {
  bg: 'Фон и градиент',
  plate: 'Подложка и рамка',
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
  onRegisterDownload?: (fn: (() => void) | null) => void;
  onRegisterHistory?: (handler: HistoryHandler | null) => void;
  onHistoryChange?: (status: HistoryStatus) => void;
  onSizeChange?: (size: number) => void;
}

export function IconEditor({
  onToast,
  onRegisterDownload,
  onRegisterHistory,
  onHistoryChange,
  onSizeChange,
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

  const [projectsOpen, setProjectsOpen] = useState(false);
  const [projects, setProjects] = useState<IconProjectRecord[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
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

  const [showMagicOsGuide, setShowMagicOsGuide] = useState(false);

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRefs = useRef<Record<number, HTMLCanvasElement | null>>({});
  const thumbCanvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  const addLayerInputRef = useRef<HTMLInputElement | null>(null);
  const replaceLayerInputRef = useRef<HTMLInputElement | null>(null);
  const cutoutInputRef = useRef<HTMLInputElement | null>(null);
  const bgPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const plateFileInputRef = useRef<HTMLInputElement | null>(null);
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

  useEffect(() => {
    onSizeChange?.(clampIconSize(doc.base.size));
  }, [doc.base.size, onSizeChange]);

  // Hydrate active/latest icon project from IndexedDB v2 on mount
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [activeProject, list] = await Promise.all([
          loadActiveOrLatestIconProject(registry),
          listIconProjectsFromDb(),
        ]);
        if (!alive) return;
        setProjects(list);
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
          'Локальное хранилище проектов иконок недоступно — изменения сохранятся в текущей сессии и через JSON',
          'info'
        );
      } finally {
        if (alive) {
          isHydratingRef.current = false;
          setProjectsLoading(false);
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
        const list = await listIconProjectsFromDb();
        if (isMountedRef.current) {
          setProjects(list);
          setAutosaveStatus('Сохранено');
        }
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
  useEscapeKey(Boolean(mobileSheetTab), () => setMobileSheetTab(null));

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

  const handleLoadPlateFile = useCallback(
    async (file: File) => {
      try {
        const asset = await registry.registerFile(file, { retain: false });
        const previewUrl = registry.getPreviewUrl(asset.id);
        if (previewUrl) {
          await ensureIconPlateImage(previewUrl);
          commitDocument((prev) => ({
            ...prev,
            customPlateAssetId: asset.id,
            base: {
              ...prev.base,
              plateEnabled: true,
              platePreset: 'custom',
              customPlateUrl: previewUrl,
            },
            updatedAt: Date.now(),
          }));
          bumpAssets();
          onToast('Собственная подложка загружена', 'success');
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Не удалось загрузить подложку', 'error');
      }
    },
    [bumpAssets, commitDocument, onToast, registry]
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
      if (canvas.width !== sz || canvas.height !== sz) {
        canvas.width = sz;
        canvas.height = sz;
      }
      renderIconDocumentCanvas({
        ctx,
        size: sz,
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

      if (showMagicOsGuide) {
        drawMagicOsSafeGuide(ctx, sz);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [doc, bgPhotoImg, resolveLayerImage, assetVersion, showMagicOsGuide]);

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

  useEffect(() => {
    onRegisterDownload?.(() => {
      void handleDownloadPng();
    });
    return () => onRegisterDownload?.(null);
  }, [handleDownloadPng, onRegisterDownload]);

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
  // Project Manager & JSON Import/Export Actions
  // =========================================================================

  const handleOpenProjectsModal = async () => {
    setProjectsOpen(true);
    setProjectsLoading(true);
    try {
      const list = await listIconProjectsFromDb();
      setProjects(list);
    } catch {
      setStorageAvailable(false);
    } finally {
      setProjectsLoading(false);
    }
  };

  const handleCreateNewProject = async (name: string) => {
    await flushIconAutosave();
    const fresh = createDefaultIconDocument(undefined, name);
    fresh.base.name = sanitizeFilename(name, 'app-icon');
    docRef.current = fresh;
    setDoc(fresh);
    historyStateRef.current = createInitialIconHistory(fresh);
    syncRegistryWithDocumentAndHistory(fresh, historyStateRef.current);
    syncHistoryStatus();
    bumpAssets();
    await persistDocumentRecord(fresh, false);
    onToast(`Создан проект «${fresh.name}»`, 'success');
  };

  const handleSaveCurrentProject = async () => {
    const res = await persistDocumentRecord(docRef.current, false);
    if (res) {
      onToast(`Проект «${res.name}» сохранён`, 'success');
    }
  };

  const handleOpenSavedProject = async (projectId: string) => {
    try {
      if (projectId !== docRef.current.id) {
        await flushIconAutosave();
      }
      const loaded = await loadIconProjectFromDb(projectId);
      if (!loaded) {
        onToast('Проект не найден в базе данных', 'error');
        return;
      }
      await hydrateDocumentAssets(loaded.document, registry);
      let hydratedDoc = loaded.document;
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
      saveRunnerRef.current?.markSynced();
      setAutosaveStatus('Открыт проект');
      onToast(`Открыт проект «${loaded.name}»`, 'success');
    } catch {
      onToast('Не удалось открыть проект', 'error');
    }
  };

  const handleRenameSavedProject = async (projectId: string, nextName: string) => {
    if (projectId === docRef.current.id) {
      const updated: IconDocument = {
        ...docRef.current,
        name: nextName,
        updatedAt: Date.now(),
      };
      docRef.current = updated;
      setDoc(updated);
      await persistDocumentRecord(updated, false);
      onToast('Проект переименован', 'success');
      return;
    }
    const existing = await loadIconProjectFromDb(projectId);
    if (!existing) return;
    const updatedDoc: IconDocument = {
      ...existing.document,
      name: nextName,
      updatedAt: Date.now(),
    };
    await saveIconProjectToDb(
      { ...existing, name: nextName, document: updatedDoc, updatedAt: Date.now() },
      registry
    );
    setProjects(await listIconProjectsFromDb());
    onToast('Проект переименован', 'success');
  };

  const handleDuplicateSavedProject = async (projectId: string) => {
    const sourceRecord =
      projectId === docRef.current.id
        ? {
            id: docRef.current.id,
            name: docRef.current.name,
            document: docRef.current,
            thumbnailDataUrl: renderIconDocumentThumbnail(
              docRef.current,
              registry.getImage(docRef.current.bgPhotoAssetId),
              (l) => registry.getImage(l.assetId)
            ),
            layerCount: docRef.current.layers.length,
            createdAt: docRef.current.createdAt,
            updatedAt: docRef.current.updatedAt,
          }
        : await loadIconProjectFromDb(projectId);
    if (!sourceRecord) return;
    const now = Date.now();
    const copyId = `icon_proj_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const copyName = `${sourceRecord.name} (копия)`;
    const copyDoc: IconDocument = {
      ...cloneIconDocument(sourceRecord.document),
      id: copyId,
      name: copyName,
      createdAt: now,
      updatedAt: now,
    };
    await hydrateDocumentAssets(copyDoc, registry);
    await saveIconProjectToDb(
      {
        id: copyId,
        name: copyName,
        document: copyDoc,
        thumbnailDataUrl: sourceRecord.thumbnailDataUrl,
        layerCount: copyDoc.layers.length,
        createdAt: now,
        updatedAt: now,
      },
      registry
    );
    setProjects(await listIconProjectsFromDb());
    onToast(`Создана копия «${copyName}»`, 'success');
  };

  const handleDeleteSavedProject = async (projectId: string) => {
    try {
      const keepIds = registry.listRetainedAssetIds();
      await deleteIconProjectFromDb(projectId, keepIds);
      const list = await listIconProjectsFromDb();
      setProjects(list);
      if (projectId === docRef.current.id) {
        if (list.length > 0) {
          await handleOpenSavedProject(list[0].id);
        } else {
          const fresh = createDefaultIconDocument();
          docRef.current = fresh;
          setDoc(fresh);
          historyStateRef.current = createInitialIconHistory(fresh);
          syncRegistryWithDocumentAndHistory(fresh, historyStateRef.current);
          syncHistoryStatus();
          bumpAssets();
        }
      }
      onToast('Проект удалён', 'info');
    } catch {
      onToast('Не удалось удалить проект', 'error');
    }
  };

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
    const bound = (v: number) => Math.max(-100, Math.min(100, Math.round(v)));
    if (Math.abs(e.clientX - dr.startX) <= 1 && Math.abs(e.clientY - dr.startY) <= 1) {
      return;
    }
    dragMovedRef.current = true;
    if (dr.target === 'layer' && dr.layerId) {
      draftDocument((prev) =>
        updateIconLayer(prev, dr.layerId!, {
          x: bound(dr.origX + dx),
          y: bound(dr.origY + dy),
          fit: 'manual',
        })
      );
    } else if (dr.target === 'bg') {
      draftBaseSettings({
        bgPhotoX: bound(dr.origX + dx),
        bgPhotoY: bound(dr.origY + dy),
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
          <div className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 p-3">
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
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
              Управляет общей прозрачностью выбранного фона: подложки, цвета, фото или градиента
            </p>
          </div>

          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            {[
              { id: 'live', label: 'Градиент' },
              { id: 'plate', label: 'Подложка' },
              { id: 'solid', label: 'Цвет' },
              { id: 'photo', label: 'Фото' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (m.id === 'plate') {
                    commitBaseSettings({ bgMode: 'plate', plateEnabled: true });
                  } else {
                    commitBaseSettings({ bgMode: m.id as IconSettings['bgMode'] });
                  }
                }}
                className={`min-h-[34px] px-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap text-center ${
                  settings.bgMode === m.id
                    ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {settings.bgMode === 'plate' && (
            <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 space-y-2.5">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Рамка-подложка
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Выбран пресет:{' '}
                {ICON_PLATE_PRESETS.find((p) => p.id === settings.platePreset)?.label ?? 'Акриловая'}.
                Пресеты, прозрачность и оттенок подложки настраиваются во вкладке «Подложка».
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('plate');
                  if (!isDesktop) setMobileSheetTab('plate');
                }}
                className="w-full min-h-[36px] px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Перейти к разделу «Подложка»</span>
              </button>
            </div>
          )}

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
                      className={`p-1.5 rounded-xl border text-left transition-colors bg-zinc-50 dark:bg-zinc-900 flex flex-col gap-1.5 ${
                        active
                          ? 'border-blue-500 ring-1 ring-blue-500/35'
                          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                      }`}
                    >
                      <canvas
                        ref={(el) => {
                          thumbCanvasRefs.current[preset.id] = el;
                        }}
                        width={96}
                        height={96}
                        className="w-full aspect-square rounded-lg block"
                      />
                      <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 leading-tight truncate">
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
                    className="flex flex-col items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400"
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
                      className="w-full h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>

              <details className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-zinc-700 dark:text-zinc-300">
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
                      className={`p-1.5 rounded-xl border flex flex-col items-center gap-1 transition-colors ${
                        active
                          ? 'border-blue-500 ring-1 ring-blue-500/35 bg-blue-500/5'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900'
                      }`}
                    >
                      <span
                        className="w-7 h-7 rounded-lg border border-black/15 dark:border-white/15"
                        style={{ backgroundColor: sw.hex }}
                      />
                      <span className="text-[10px] font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-full">
                        {sw.name}
                      </span>
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center justify-between gap-3 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <span className="font-medium">Свой цвет фона</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase text-zinc-500">
                    {settings.solidColor}
                  </span>
                  <input
                    type="color"
                    value={settings.solidColor}
                    onChange={(e) => commitBaseSettings({ solidColor: e.target.value })}
                    className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                  />
                </div>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={settings.solidDepth}
                  onChange={(e) => commitBaseSettings({ solidDepth: e.target.checked })}
                  className="w-4 h-4 accent-blue-600"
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
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-500 hover:text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              {doc.bgPhotoName && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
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

      {tab === 'plate' && (
        <>
          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Подложка под иконку
                </span>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {settings.plateEnabled ? 'Программная генерация активна' : 'Отключена'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.plateEnabled}
                onClick={() => commitBaseSettings({ plateEnabled: !settings.plateEnabled })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                  settings.plateEnabled ? 'bg-blue-600' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    settings.plateEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                Режим применения
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80">
                <button
                  type="button"
                  onClick={() => commitBaseSettings({ plateMode: 'background', plateEnabled: true })}
                  className={`min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                    settings.plateMode === 'background'
                      ? 'bg-white dark:bg-zinc-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Как основа (фон)
                </button>
                <button
                  type="button"
                  onClick={() => commitBaseSettings({ plateMode: 'frame', plateEnabled: true })}
                  className={`min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                    settings.plateMode === 'frame'
                      ? 'bg-white dark:bg-zinc-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Рамка поверх фона
                </button>
              </div>
            </div>
          </div>

          {/* 1. Форма и 2. Скругление */}
          <div className="space-y-2.5 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40">
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              1. Форма подложки
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {ICON_PLATE_SHAPE_OPTIONS.map((opt) => {
                const active = (settings.plateShape ?? 'match') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      commitBaseSettings({ plateShape: opt.id, plateEnabled: true })
                    }
                    className={`min-h-[36px] px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {(settings.plateShape ?? 'match') === 'rounded' && (
              <div className="pt-1">
                <BaseDraftSlider
                  id="icon-plate-radius"
                  label="Скругление углов"
                  value={settings.plateRadius ?? 28}
                  min={0}
                  max={50}
                  unit="%"
                  onDraft={(v) =>
                    draftBaseSettings({ plateShape: 'rounded', plateRadius: v, plateEnabled: true })
                  }
                  onCommitDraft={commitCurrentDraft}
                />
              </div>
            )}
          </div>

          {/* 3. Цвет / 4. Градиент */}
          <div className="space-y-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                2. Цвет и градиент
              </span>
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80">
                <button
                  type="button"
                  onClick={() =>
                    commitBaseSettings({
                      plateFillMode: 'solid',
                      plateTintEnabled: false,
                      plateEnabled: true,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    (settings.plateFillMode ?? 'gradient') === 'solid'
                      ? 'bg-white dark:bg-zinc-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Цвет
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitBaseSettings({
                      plateFillMode: 'gradient',
                      plateTintEnabled: false,
                      plateEnabled: true,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    (settings.plateFillMode ?? 'gradient') === 'gradient'
                      ? 'bg-white dark:bg-zinc-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Градиент
                </button>
              </div>
            </div>

            {(settings.plateFillMode ?? 'gradient') === 'solid' ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Цвет подложки"
                    value={settings.plateColor ?? '#2563eb'}
                    onChange={(e) =>
                      commitBaseSettings({
                        plateColor: e.target.value,
                        plateFillMode: 'solid',
                        plateTintEnabled: false,
                        plateEnabled: true,
                      })
                    }
                    className="w-9 h-9 rounded-lg border border-zinc-300 dark:border-zinc-700 cursor-pointer p-0.5 bg-transparent shrink-0"
                  />
                  <input
                    type="text"
                    aria-label="HEX цвет подложки"
                    value={settings.plateColor ?? '#2563eb'}
                    onChange={(e) =>
                      commitBaseSettings({
                        plateColor: e.target.value,
                        plateFillMode: 'solid',
                        plateTintEnabled: false,
                        plateEnabled: true,
                      })
                    }
                    className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-mono text-xs uppercase"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {ICON_PLATE_COLOR_SWATCHES.map((sw) => {
                    const active =
                      (settings.plateColor ?? '#2563eb').toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() =>
                          commitBaseSettings({
                            plateColor: sw.hex,
                            plateFillMode: 'solid',
                            plateTintEnabled: false,
                            plateEnabled: true,
                          })
                        }
                        className={`px-1.5 py-1.5 rounded-lg border text-[10px] font-medium flex items-center gap-1 transition-colors min-w-0 ${
                          active
                            ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                            : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: sw.hex }}
                        />
                        <span className="truncate">{sw.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {ICON_PLATE_GRADIENT_PRESETS.map((gp) => {
                    const active =
                      (settings.plateGradientFrom ?? '').toLowerCase() === gp.from.toLowerCase() &&
                      (settings.plateGradientTo ?? '').toLowerCase() === gp.to.toLowerCase();
                    return (
                      <button
                        key={gp.id}
                        type="button"
                        onClick={() =>
                          commitBaseSettings({
                            plateFillMode: 'gradient',
                            plateGradientFrom: gp.from,
                            plateGradientTo: gp.to,
                            plateGradientAngle: gp.angle,
                            plateTintEnabled: false,
                            plateEnabled: true,
                          })
                        }
                        className={`p-1.5 rounded-lg border text-left transition-all flex items-center gap-1.5 min-w-0 ${
                          active
                            ? 'border-blue-500 ring-1 ring-blue-500/35 bg-blue-500/10'
                            : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-md border border-black/10 shrink-0"
                          style={{
                            backgroundImage: `linear-gradient(${gp.angle}deg, ${gp.from}, ${gp.to})`,
                          }}
                        />
                        <span className="text-[10px] font-semibold truncate text-zinc-800 dark:text-zinc-200">
                          {gp.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <input
                      type="color"
                      value={settings.plateGradientFrom ?? '#38bdf8'}
                      onChange={(e) =>
                        commitBaseSettings({
                          plateFillMode: 'gradient',
                          plateGradientFrom: e.target.value,
                          plateTintEnabled: false,
                          plateEnabled: true,
                        })
                      }
                      className="w-8 h-8 rounded-lg border border-zinc-300 dark:border-zinc-700 cursor-pointer p-0.5 bg-transparent shrink-0"
                    />
                    <span>Цвет 1</span>
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <input
                      type="color"
                      value={settings.plateGradientTo ?? '#1d4ed8'}
                      onChange={(e) =>
                        commitBaseSettings({
                          plateFillMode: 'gradient',
                          plateGradientTo: e.target.value,
                          plateTintEnabled: false,
                          plateEnabled: true,
                        })
                      }
                      className="w-8 h-8 rounded-lg border border-zinc-300 dark:border-zinc-700 cursor-pointer p-0.5 bg-transparent shrink-0"
                    />
                    <span>Цвет 2</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80">
                  <button
                    type="button"
                    onClick={() =>
                      commitBaseSettings({ plateGradientType: 'linear', plateEnabled: true })
                    }
                    className={`min-h-[30px] rounded-md text-[11px] font-semibold transition-colors ${
                      (settings.plateGradientType ?? 'linear') === 'linear'
                        ? 'bg-white dark:bg-zinc-700 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Линейный
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitBaseSettings({ plateGradientType: 'radial', plateEnabled: true })
                    }
                    className={`min-h-[30px] rounded-md text-[11px] font-semibold transition-colors ${
                      (settings.plateGradientType ?? 'linear') === 'radial'
                        ? 'bg-white dark:bg-zinc-700 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Радиальный
                  </button>
                </div>
                {(settings.plateGradientType ?? 'linear') === 'linear' && (
                  <BaseDraftSlider
                    id="icon-plate-angle"
                    label="Угол градиента"
                    value={settings.plateGradientAngle ?? 145}
                    min={0}
                    max={360}
                    unit="°"
                    onDraft={(v) =>
                      draftBaseSettings({
                        plateFillMode: 'gradient',
                        plateGradientAngle: v,
                        plateEnabled: true,
                      })
                    }
                    onCommitDraft={commitCurrentDraft}
                  />
                )}
              </div>
            )}
          </div>

          {/* 5. Материал */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              3. Материал поверхности
            </span>
            <div className="grid grid-cols-2 gap-2">
              {ICON_PLATE_MATERIAL_OPTIONS.map((mat) => {
                const active = (settings.plateMaterial ?? 'volume') === mat.id && settings.plateEnabled;
                const c1 =
                  (settings.plateFillMode ?? 'gradient') === 'solid'
                    ? (settings.plateColor ?? '#2563eb')
                    : (settings.plateGradientFrom ?? '#38bdf8');
                const c2 =
                  (settings.plateFillMode ?? 'gradient') === 'solid'
                    ? (settings.plateColor ?? '#2563eb')
                    : (settings.plateGradientTo ?? '#1d4ed8');
                const previewStyle: React.CSSProperties =
                  mat.id === 'matte'
                    ? { background: `linear-gradient(180deg, ${c1}, ${c2})` }
                    : mat.id === 'glossy'
                      ? {
                          background: `radial-gradient(ellipse at 50% 0%, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.12) 48%, transparent 52%), linear-gradient(160deg, ${c1}, ${c2})`,
                          boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.75)',
                        }
                      : mat.id === 'volume'
                        ? {
                            background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,0.48), transparent 60%), linear-gradient(155deg, ${c1}, ${c2})`,
                            boxShadow:
                              'inset 0 2px 3px rgba(255,255,255,0.55), inset 0 -3px 5px rgba(0,0,0,0.45)',
                          }
                        : mat.id === 'glass'
                          ? {
                              background: `linear-gradient(135deg, rgba(255,255,255,0.65), rgba(255,255,255,0.12) 45%, rgba(255,255,255,0.32)), linear-gradient(135deg, ${c1}55, ${c2}55)`,
                              boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.85)',
                            }
                          : mat.id === 'metallic'
                            ? {
                                background: `linear-gradient(135deg, rgba(255,255,255,0.5) 0%, rgba(0,0,0,0.22) 26%, rgba(255,255,255,0.58) 50%, rgba(0,0,0,0.3) 76%, rgba(255,255,255,0.36) 100%), linear-gradient(145deg, ${c1}, ${c2})`,
                              }
                            : {
                                background: '#0b0e16',
                                boxShadow: `inset 0 0 0 2px ${c1}, 0 0 8px ${c1}`,
                              };
                return (
                  <button
                    key={mat.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      commitBaseSettings({ plateMaterial: mat.id, plateEnabled: true })
                    }
                    className={`p-2 rounded-xl border text-left transition-all flex items-center gap-2.5 min-w-0 ${
                      active
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20 ring-1 ring-blue-500/35'
                        : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <span
                      className="w-8 h-8 rounded-lg shrink-0 border border-black/15 dark:border-white/15"
                      style={previewStyle}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {mat.label}
                      </div>
                      <div className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-tight line-clamp-2">
                        {mat.sub}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40">
            <BaseDraftSlider
              id="icon-plate-scale"
              label="Масштаб подложки"
              value={settings.plateScale}
              min={80}
              max={115}
              unit="%"
              onDraft={(v) => draftBaseSettings({ plateScale: v, plateEnabled: true })}
              onCommitDraft={commitCurrentDraft}
            />
            <BaseDraftSlider
              id="icon-plate-opacity"
              label="Непрозрачность"
              value={settings.plateOpacity}
              min={10}
              max={100}
              unit="%"
              onDraft={(v) => draftBaseSettings({ plateOpacity: v, plateEnabled: true })}
              onCommitDraft={commitCurrentDraft}
            />
            <BaseDraftSlider
              id="icon-plate-blur"
              label="Мягкость / размытие"
              value={settings.plateBlur}
              min={0}
              max={20}
              unit="px"
              onDraft={(v) => draftBaseSettings({ plateBlur: v, plateEnabled: true })}
              onCommitDraft={commitCurrentDraft}
            />
          </div>

          <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 cursor-pointer">
            <div className="pr-2">
              <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                Обрезать по форме иконки
              </span>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Маскирование под контур ({ICON_SHAPE_OPTIONS.find((s) => s.id === settings.shape)?.label ?? settings.shape})
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.plateMatchShape}
              onChange={(e) => commitBaseSettings({ plateMatchShape: e.target.checked })}
              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
            />
          </label>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                commitBaseSettings({
                  platePreset: 'borderAlt',
                  plateShape: 'match',
                  plateRadius: 28,
                  plateFillMode: 'gradient',
                  plateColor: '#2563eb',
                  plateGradientFrom: '#38bdf8',
                  plateGradientTo: '#1d4ed8',
                  plateGradientAngle: 145,
                  plateGradientType: 'linear',
                  plateMaterial: 'volume',
                  plateScale: 100,
                  plateOpacity: 100,
                  plateBlur: 0,
                  plateTintEnabled: false,
                  plateTintColor: '#ffffff',
                  plateMatchShape: true,
                  plateMode: 'background',
                  plateEnabled: true,
                })
              }
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Сброс</span>
            </button>
          </div>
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
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Форма маски</h3>
            <div className="grid grid-cols-2 gap-2">
              {ICON_SHAPE_OPTIONS.map((opt) => {
                const active = settings.shape === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => commitBaseSettings({ shape: opt.id as IconShape })}
                    className={`min-h-[46px] px-3 py-2 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                    <div className="text-[10px] opacity-70 mt-0.5">{opt.sub}</div>
                  </button>
                );
              })}
            </div>
            {settings.shape === 'magicos' && (() => {
              const rect = computeIconSurfaceRect(settings.size, 'magicos', settings.padding);
              return (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                  Поверхность MagicOS 8: {rect.innerSize}×{rect.innerSize} px внутри {rect.fullSize}×{rect.fullSize} px (отступ {rect.padPx} px со всех сторон, безопасная зона значка {rect.safeGlyphSize} px).
                </p>
              );
            })()}
            <label className="flex items-center gap-2.5 pt-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showMagicOsGuide}
                onChange={(e) => setShowMagicOsGuide(e.target.checked)}
                className="w-4 h-4 accent-blue-600"
              />
              <span>Показать разметку MagicOS 8 (не экспортируется)</span>
            </label>
          </div>

          <div className="space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showLiquidGlass}
                onChange={(e) => commitBaseSettings({ showLiquidGlass: e.target.checked })}
                className="w-4 h-4 accent-blue-600"
              />
              <span>Эффект жидкого стекла</span>
            </label>
            {settings.showLiquidGlass && (
              <details className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-zinc-700 dark:text-zinc-300">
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

          <details className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3">
            <summary className="cursor-pointer text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Дополнительно: отступы и блики
            </summary>
            <div className="pt-3 space-y-3">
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
            </div>
          </details>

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
            <label htmlFor="icon-file-name" className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Имя файла
            </label>
            <input
              id="icon-file-name"
              type="text"
              value={settings.name}
              onChange={(e) => commitBaseSettings({ name: e.target.value })}
              placeholder="app-icon"
              className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs font-medium focus:outline-none focus:border-blue-500"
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
            className="w-full min-h-[46px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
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

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <div className="space-y-2">
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Локальные проекты и JSON
            </span>
            <button
              type="button"
              onClick={handleOpenProjectsModal}
              className={`w-full min-h-[42px] ${BTN_SECONDARY}`}
            >
              <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Проекты иконок ({projects.length})</span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleExportProjectJson()}
                className={`min-h-[40px] ${BTN_SECONDARY}`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Экспорт JSON</span>
              </button>
              <button
                type="button"
                onClick={() => jsonImportInputRef.current?.click()}
                className={`min-h-[40px] ${BTN_SECONDARY}`}
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Импорт JSON</span>
              </button>
            </div>
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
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
        ref={plateFileInputRef}
        type="file"
        accept="image/png,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadPlateFile(f);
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
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate max-w-[160px] sm:max-w-[220px]">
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

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenProjectsModal}
              data-testid="open-icon-projects-btn"
              className="min-h-[34px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] text-zinc-800 dark:text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Проекты</span>
            </button>

            <div
              className="inline-flex items-center gap-1 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c]"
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
                  className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                    settings.stageBackdrop === b.id
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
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
              ? 'max-lg:fixed max-lg:left-0 max-lg:right-0 max-lg:top-[var(--cs-header-h,124px)] max-lg:h-[clamp(172px,33dvh,256px)] max-lg:z-[41] max-lg:rounded-none max-lg:border-x-0 max-lg:border-t-0 max-lg:p-3 max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:justify-start lg:rounded-2xl lg:p-10 lg:justify-center'
              : 'rounded-2xl p-5 sm:p-10 justify-center'
          } ${
            isDragOver ? 'border-blue-500 ring-2 ring-blue-500/30' : 'border-zinc-200 dark:border-zinc-800'
          } ${
            settings.stageBackdrop === 'dark'
              ? 'bg-[#0c0e13]'
              : settings.stageBackdrop === 'light'
                ? 'bg-[#eef1f6]'
                : 'bg-[#e5e7eb] dark:bg-[#111319]'
          }`}
          style={settings.stageBackdrop === 'checker' ? CHECKERBOARD_STYLE : undefined}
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
            className="min-h-[38px] px-2.5 sm:px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[10.5px] min-[390px]:text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 shadow-xs transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Добавить PNG</span>
          </button>
          <button
            type="button"
            onClick={openCutoutModal}
            className="min-h-[38px] px-2.5 sm:px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] text-zinc-800 dark:text-zinc-100 text-[10.5px] min-[390px]:text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-violet-500 shrink-0" />
            <span>Вырезать объект</span>
          </button>
          <button
            type="button"
            onClick={() => bgPhotoInputRef.current?.click()}
            className="min-h-[38px] px-2.5 sm:px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] text-zinc-800 dark:text-zinc-100 text-[10.5px] min-[390px]:text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
          >
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Свой фон</span>
          </button>
          {activeLayer && (activeLayer.assetId || (activeLayer.kind === 'cutout3d' && activeLayer.sourceAssetId)) && (
            <button
              type="button"
              data-testid="stage-to-3d-btn"
              onClick={() => void openCutout3DForLayer(activeLayer.id)}
              className="min-h-[38px] px-2.5 sm:px-3.5 rounded-xl border border-blue-500/35 bg-blue-500/8 text-blue-700 dark:text-blue-300 text-[10.5px] min-[390px]:text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 hover:bg-blue-500/15 transition-colors whitespace-nowrap"
            >
              <Box className="w-3.5 h-3.5 shrink-0" />
              <span>{activeLayer.kind === 'cutout3d' ? 'Настроить 3D' : 'В 3D'}</span>
            </button>
          )}
          {activeLayer && !activeLayer.locked && (
            <button
              type="button"
              onClick={() => applyLayerFitMode(activeLayer.id, 'auto')}
              className="min-h-[38px] px-2.5 sm:px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161c] text-zinc-800 dark:text-zinc-100 text-[10.5px] min-[390px]:text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
              <span>Центр</span>
            </button>
          )}
        </div>

        {/* Live Dock Size Preview Strip */}
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#14161c] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Размеры на экране
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Док, домашний экран, настройки и мини-значок
            </p>
          </div>
          <div className="flex items-end gap-4">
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
                <span className="text-[10px] font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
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
            className="min-h-[34px] px-3 rounded-xl border border-transparent hover:border-rose-200/80 dark:hover:border-rose-500/30 text-zinc-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50/70 dark:hover:bg-rose-950/25 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить всё</span>
          </button>
        </div>

        {showResetConfirm && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4"
            role="presentation"
            onClick={() => setShowResetConfirm(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="icon-reset-title"
              className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#191c23] p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="icon-reset-title" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Сбросить настройки и слои иконки?
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                Фон, форма, подложка, эффекты и все слои текущего проекта будут сброшены. Вы сможете отменить сброс кнопкой «Назад».
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(false)}
                  className="min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-200"
                >
                  Нет
                </button>
                <button
                  type="button"
                  onClick={() => {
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
                  className="min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
                >
                  Да, сбросить
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Desktop Right Sticky Sidebar */}
      <aside
        aria-label="Настройки иконки"
        className="hidden lg:block w-[368px] xl:w-[392px] shrink-0 sticky top-[76px] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#14161c] p-4 space-y-4"
      >
        <nav
          className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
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

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Инструменты редактора иконок"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-50 h-[calc(58px+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] border-t border-zinc-200/90 dark:border-zinc-800/90 bg-white/94 dark:bg-[#12141a]/94 backdrop-blur-md grid grid-cols-5 items-center gap-0.5 px-1"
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
              className={`min-w-0 w-full h-12 px-0 flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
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
      {mobileSheetTab && (
        <div
          className="lg:hidden fixed left-0 right-0 z-40 flex flex-col"
          style={{
            top: 'calc(var(--cs-header-h, 124px) + clamp(172px, 33dvh, 256px))',
            bottom: 'calc(58px + env(safe-area-inset-bottom))',
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="icon-mobile-sheet-title"
        >
          <section className="flex-1 min-h-0 flex flex-col border-t border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#15171f] shadow-2xl overflow-hidden">
            <div className="pt-2 pb-1 flex justify-center shrink-0 touch-none">
              <span className="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            </div>
            <div className="px-4 pb-2.5 flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800/80 shrink-0 touch-none">
              <h2 id="icon-mobile-sheet-title" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {ICON_TAB_TITLES[mobileSheetTab]}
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

      <IconProjectsModal
        open={projectsOpen}
        projects={projects}
        currentProjectId={doc.id}
        currentProjectName={doc.name}
        isLoading={projectsLoading}
        storageAvailable={storageAvailable}
        onClose={() => setProjectsOpen(false)}
        onCreateNew={(name) => void handleCreateNewProject(name)}
        onSaveCurrent={() => void handleSaveCurrentProject()}
        onOpenProject={(id) => void handleOpenSavedProject(id)}
        onRenameProject={(id, name) => void handleRenameSavedProject(id, name)}
        onDuplicateProject={(id) => void handleDuplicateSavedProject(id)}
        onDeleteProject={(id) => void handleDeleteSavedProject(id)}
        onExportJson={(id) => void handleExportProjectJson(id)}
        onImportJson={(file) => void handleImportProjectJson(file)}
      />
    </div>
  );
}

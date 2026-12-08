import type {
  CoverItem,
  CoverSettings,
  CustomFontData,
  FavoriteGradient,
} from '../types/studio';
import { cloneCoverOverrides, cloneReferenceGradient, sanitizeSettings } from './presets';
import { sanitizeLiquidLayerEffects } from './liquidLayerEffects';

export const MAX_COVERS = 9;
export const MAX_LEGACY_RESTORE_COVERS = 100;

export function getRemainingCoverSlots(currentCount: number, limit = MAX_COVERS): number {
  if (!Number.isFinite(currentCount)) return 0;
  return Math.max(0, limit - Math.max(0, Math.floor(currentCount)));
}

export function canAddCover(currentCount: number, countToAdd = 1, limit = MAX_COVERS): boolean {
  if (!Number.isFinite(currentCount) || !Number.isFinite(countToAdd)) return false;
  const current = Math.max(0, Math.floor(currentCount));
  const add = Math.floor(countToAdd);
  return add > 0 && current + add <= limit;
}

export function planCoverPhotoAddition(
  currentCount: number,
  incomingCount: number,
  limit = MAX_COVERS
): { allowedCount: number; skippedCount: number; blocked: boolean } {
  const incoming = Number.isFinite(incomingCount) ? Math.max(0, Math.floor(incomingCount)) : 0;
  if (incoming === 0) {
    return { allowedCount: 0, skippedCount: 0, blocked: false };
  }
  const slotsLeft = getRemainingCoverSlots(currentCount, limit);
  if (slotsLeft <= 0) {
    return { allowedCount: 0, skippedCount: incoming, blocked: true };
  }
  const allowedCount = Math.min(incoming, slotsLeft);
  return {
    allowedCount,
    skippedCount: incoming - allowedCount,
    blocked: false,
  };
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const obj = err as { name?: unknown; code?: unknown; message?: unknown };
    if (obj.name === 'QuotaExceededError' || obj.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      return true;
    }
    if (obj.code === 22 || obj.code === 1014) {
      return true;
    }
    if (
      typeof obj.message === 'string' &&
      /quota|storage.*full|disk.*full|exceeded/i.test(obj.message)
    ) {
      return true;
    }
  }
  if (err instanceof Error && /quota|storage.*full|disk.*full|exceeded/i.test(err.message)) {
    return true;
  }
  return false;
}

export interface CoalescedSaveRunner {
  markDirty(): number;
  markSynced(revision?: number): void;
  getRevision(): number;
  getSyncedRevision(): number;
  hasPending(): boolean;
  isInFlight(): boolean;
  flush(): Promise<boolean>;
}

/**
 * Single-flight coalesced persistence runner:
 * - Skips I/O completely when nothing changed since last synced revision.
 * - Coalesces multiple mutations arriving mid-save into at most one follow-up save.
 * - Preserves dirty state on failure without spinning in a retry loop.
 */
export function createCoalescedSaveRunner(options: {
  save: () => Promise<void>;
  onSuccess?: () => void;
  onError?: (err: unknown) => void;
}): CoalescedSaveRunner {
  let revision = 0;
  let syncedRevision = 0;
  let activePromise: Promise<boolean> | null = null;

  return {
    markDirty() {
      revision += 1;
      return revision;
    },
    markSynced(targetRev?: number) {
      const next = targetRev === undefined ? revision : Math.min(targetRev, revision);
      if (next > syncedRevision) {
        syncedRevision = next;
      }
    },
    getRevision() {
      return revision;
    },
    getSyncedRevision() {
      return syncedRevision;
    },
    hasPending() {
      return revision > syncedRevision;
    },
    isInFlight() {
      return activePromise !== null;
    },
    flush() {
      if (activePromise) return activePromise;
      if (revision <= syncedRevision) {
        return Promise.resolve(true);
      }

      activePromise = (async () => {
        try {
          while (revision > syncedRevision) {
            const targetRevision = revision;
            await options.save();
            if (targetRevision > syncedRevision) {
              syncedRevision = targetRevision;
            }
          }
          options.onSuccess?.();
          return true;
        } catch (err) {
          options.onError?.(err);
          return false;
        } finally {
          activePromise = null;
        }
      })();

      return activePromise;
    },
  };
}

export const PRESET_STORAGE_KEY = 'cover_studio_preset_v4';
export const LEGACY_PRESET_KEY = 'playlist_cover_preset_v23';
export const FAVORITES_STORAGE_KEY = 'cover_generator_gradient_favorites_v1';
export const THEME_STORAGE_KEY = 'coverStudioTheme';
export const THEME_MODE_STORAGE_KEY = 'coverStudioThemeMode';

export const ACTIVE_ICON_PROJECT_KEY = 'cover_studio_active_icon_project_v1';

export const STUDIO_DB_NAME = 'cover-generator-projects';
export const STUDIO_DB_VERSION = 3;
export const WORKSPACE_STORE_NAME = 'workspace';
export const ICON_PROJECTS_STORE_NAME = 'icon_projects';
export const ICON_STYLES_STORE_NAME = 'icon_styles';
export const ICON_ASSETS_STORE_NAME = 'icon_assets';
export const DOCK_ASSETS_STORE_NAME = 'dock_assets';

export type DockAssetSlot = 'barBg' | 'iconBg' | 'iconOverlay' | 'wallpaper';

export interface DockAssetRecord {
  key: DockAssetSlot;
  blob: Blob;
  name: string;
  updatedAt: number;
}

const DB_NAME = STUDIO_DB_NAME;
const STORE_NAME = WORKSPACE_STORE_NAME;
const CURRENT_KEY = 'current';
const DB_OPEN_TIMEOUT_MS = 4500;
const MAX_IMAGE_DATA_LENGTH = 40_000_000;
const MAX_IMAGE_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/svg+xml',
]);

export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, val: string): boolean {
  try {
    window.localStorage.setItem(key, val);
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(key: string): boolean {
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function loadFavorites(): FavoriteGradient[] {
  try {
    const raw = readStorage(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x === 'object')
      .map((x, idx) => ({
        id: typeof x.id === 'string' ? x.id : `fav_${idx}_${Date.now()}`,
        name: typeof x.name === 'string' && x.name.trim() ? x.name.trim() : `Градиент ${idx + 1}`,
        settings: x.settings && typeof x.settings === 'object' ? x.settings : {},
        seed: Number.isFinite(Number(x.seed)) ? Number(x.seed) : 12345,
        paletteIndex: typeof x.paletteIndex === 'number' ? x.paletteIndex : null,
      }));
  } catch {
    return [];
  }
}

export function saveFavorites(items: FavoriteGradient[]): boolean {
  return writeStorage(FAVORITES_STORAGE_KEY, JSON.stringify(items.slice(0, 24)));
}

export function selectDownscaleMime(fileType: string): { mime: string; quality?: number } {
  const normalized = (fileType || '').toLowerCase().trim();
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') {
    return { mime: 'image/jpeg', quality: 0.92 };
  }
  if (normalized === 'image/webp') {
    return { mime: 'image/webp', quality: 0.92 };
  }
  // Preserve alpha channel for PNG, GIF, AVIF, SVG, and unknown image MIME types.
  return { mime: 'image/png' };
}

export function loadImageFile(
  file: File
): Promise<{ img: HTMLImageElement; objectUrl: string; blob?: Blob }> {
  return new Promise((resolve, reject) => {
    if (!file || (!ALLOWED_IMAGE_MIME.has(file.type) && !file.type.startsWith('image/'))) {
      reject(new Error('Неподдерживаемый формат файла'));
      return;
    }
    if (file.size > MAX_IMAGE_FILE_SIZE) {
      reject(new Error('Файл превышает лимит 25 МБ'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h || w * h > 24_000_000) {
        URL.revokeObjectURL(url);
        reject(new Error('Слишком большое разрешение изображения'));
        return;
      }
      const maxDim = 4096;
      if (Math.max(w, h) > maxDim) {
        const ratio = maxDim / Math.max(w, h);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * ratio));
        canvas.height = Math.max(1, Math.round(h * ratio));
        const dispose = () => {
          canvas.width = 0;
          canvas.height = 0;
        };
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          dispose();
          URL.revokeObjectURL(url);
          reject(new Error('Canvas недоступен'));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const { mime, quality } = selectDownscaleMime(file.type);
        const finishWithDataUrl = () => {
          let dataUrl = '';
          try {
            dataUrl = canvas.toDataURL(mime, quality);
          } catch {
            dispose();
            URL.revokeObjectURL(url);
            reject(new Error('Не удалось обработать изображение'));
            return;
          }
          dispose();
          const scaled = new Image();
          scaled.onload = () => {
            URL.revokeObjectURL(url);
            resolve({ img: scaled, objectUrl: '' });
          };
          scaled.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Не удалось обработать изображение'));
          };
          scaled.src = dataUrl;
        };

        if (typeof canvas.toBlob === 'function') {
          try {
            canvas.toBlob(
              (scaledBlob) => {
                if (!scaledBlob) {
                  finishWithDataUrl();
                  return;
                }
                dispose();
                const scaledUrl = URL.createObjectURL(scaledBlob);
                const scaled = new Image();
                scaled.onload = () => {
                  URL.revokeObjectURL(url);
                  resolve({ img: scaled, objectUrl: scaledUrl, blob: scaledBlob });
                };
                scaled.onerror = () => {
                  URL.revokeObjectURL(url);
                  URL.revokeObjectURL(scaledUrl);
                  reject(new Error('Не удалось обработать изображение'));
                };
                scaled.src = scaledUrl;
              },
              mime,
              quality
            );
          } catch {
            finishWithDataUrl();
          }
        } else {
          finishWithDataUrl();
        }
      } else {
        resolve({ img, objectUrl: url, blob: file });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось загрузить изображение'));
    };
    img.src = url;
  });
}

const webpBlobCache = new WeakMap<HTMLImageElement, Blob>();
const pngBlobCache = new WeakMap<HTMLImageElement, Blob>();

function imageToDataUrl(img: HTMLImageElement): string {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) {
    throw new Error('Изображение ещё не декодировано');
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  try {
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas недоступен');
    ctx.drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

async function imageToWebpBlob(img: HTMLImageElement): Promise<Blob> {
  const cached = webpBlobCache.get(img);
  if (cached) return cached;

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) {
    throw new Error('Изображение ещё не декодировано');
  }

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  try {
    const ctx = c.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas недоступен');
    }
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      c.toBlob(
        (result) => (result ? resolve(result) : reject(new Error('Не удалось подготовить Blob'))),
        'image/webp',
        0.92
      );
    });
    webpBlobCache.set(img, blob);
    return blob;
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

export async function imageToPngBlob(img: HTMLImageElement): Promise<Blob> {
  const cached = pngBlobCache.get(img);
  if (cached) return cached;

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) {
    throw new Error('3D-слой ещё не декодирован');
  }

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  try {
    const ctx = c.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas недоступен');
    }
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      c.toBlob(
        (result) => (result ? resolve(result) : reject(new Error('Не удалось подготовить PNG Blob'))),
        'image/png'
      );
    });
    pngBlobCache.set(img, blob);
    return blob;
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

export function sanitizeLiquidLayerTransform(raw: {
  offsetX?: unknown;
  offsetY?: unknown;
  scale?: unknown;
  rotation?: unknown;
}): { offsetX: number; offsetY: number; scale: number; rotation: number } {
  const ox = Number(raw.offsetX);
  const oy = Number(raw.offsetY);
  const sc = Number(raw.scale);
  const rot = Number(raw.rotation);
  return {
    offsetX: Number.isFinite(ox) ? Math.max(-500, Math.min(500, Math.round(ox))) : 0,
    offsetY: Number.isFinite(oy) ? Math.max(-500, Math.min(500, Math.round(oy))) : 0,
    scale: Number.isFinite(sc) ? Math.round(Math.max(0.25, Math.min(2.2, sc)) * 100) / 100 : 0.88,
    rotation: Number.isFinite(rot) ? Math.max(-180, Math.min(180, Math.round(rot))) : 0,
  };
}

export interface StudioDbStoreLike {
  createIndex(name: string, keyPath: string, options?: IDBIndexParameters): unknown;
}

export interface StudioDbLike {
  objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string, options?: IDBObjectStoreParameters): StudioDbStoreLike;
}

/**
 * Pure additive schema migration v1 -> v2 -> v3.
 * Never deletes, clears, or alters existing stores (`workspace`, `icon_*`) or their records.
 */
export function applyStudioDbUpgrade(db: StudioDbLike): void {
  if (!db.objectStoreNames.contains(WORKSPACE_STORE_NAME)) {
    db.createObjectStore(WORKSPACE_STORE_NAME);
  }
  if (!db.objectStoreNames.contains(ICON_PROJECTS_STORE_NAME)) {
    const projectStore = db.createObjectStore(ICON_PROJECTS_STORE_NAME, { keyPath: 'id' });
    projectStore.createIndex('by_updatedAt', 'updatedAt', { unique: false });
  }
  if (!db.objectStoreNames.contains(ICON_STYLES_STORE_NAME)) {
    const stylesStore = db.createObjectStore(ICON_STYLES_STORE_NAME, { keyPath: 'id' });
    stylesStore.createIndex('by_updatedAt', 'updatedAt', { unique: false });
  }
  if (!db.objectStoreNames.contains(ICON_ASSETS_STORE_NAME)) {
    db.createObjectStore(ICON_ASSETS_STORE_NAME, { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains(DOCK_ASSETS_STORE_NAME)) {
    db.createObjectStore(DOCK_ASSETS_STORE_NAME, { keyPath: 'key' });
  }
}

export function openStudioDb(options?: { onBlocked?: () => void }): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB недоступен на этом устройстве'));
      return;
    }

    let settled = false;
    let blockedTimer: number | null = null;
    const clearTimer = () => {
      if (blockedTimer !== null) {
        window.clearTimeout(blockedTimer);
        blockedTimer = null;
      }
    };

    let req: IDBOpenDBRequest;
    try {
      req = window.indexedDB.open(DB_NAME, STUDIO_DB_VERSION);
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Не удалось открыть локальное хранилище'));
      return;
    }

    req.onupgradeneeded = () => {
      try {
        applyStudioDbUpgrade(req.result);
      } catch (err) {
        try {
          req.transaction?.abort();
        } catch {
          // ignore abort errors
        }
        if (!settled) {
          settled = true;
          clearTimer();
          reject(err instanceof Error ? err : new Error('Не удалось обновить схему базы данных'));
        }
      }
    };

    req.onblocked = () => {
      options?.onBlocked?.();
      if (blockedTimer === null) {
        blockedTimer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(
              new Error('База данных заблокирована другой открытой вкладкой Cover Studio'),
            );
          }
        }, DB_OPEN_TIMEOUT_MS);
      }
    };

    req.onsuccess = () => {
      clearTimer();
      const db = req.result;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // ignore close errors
        }
      };
      if (settled) {
        try {
          db.close();
        } catch {
          // ignore close errors
        }
        return;
      }
      settled = true;
      resolve(db);
    };

    req.onerror = () => {
      clearTimer();
      if (!settled) {
        settled = true;
        // Never call deleteDatabase() on failure so existing cover projects stay untouched.
        reject(req.error || new Error('Ошибка открытия локального хранилища IndexedDB'));
      }
    };
  });
}

function openWorkspaceDb(): Promise<IDBDatabase> {
  return openStudioDb();
}

export function serializeProjectJson(
  settings: CoverSettings,
  items: CoverItem[],
  customLogoDataUrl: string | null,
  customFont: CustomFontData | null
) {
  return {
    version: 4,
    settings,
    customLogoDataUrl,
    customFont,
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      image: imageToDataUrl(item.img),
      isPhoto: item.isPhoto,
      offsetX: item.offsetX,
      offsetY: item.offsetY,
      zoom: item.zoom,
      rotation: item.rotation,
      extractedPalette: item.extractedPalette,
      referenceGradient: item.referenceGradient,
      referenceGradientConfig: cloneReferenceGradient(item.referenceGradientConfig),
      classicSeed: item.classicSeed,
      overrides: item.overrides,
      liquidLayer: item.liquidLayer
        ? {
            image: imageToDataUrl(item.liquidLayer.img),
            offsetX: item.liquidLayer.offsetX,
            offsetY: item.liquidLayer.offsetY,
            scale: item.liquidLayer.scale,
            rotation: item.liquidLayer.rotation,
            effects: sanitizeLiquidLayerEffects(item.liquidLayer.effects),
          }
        : null,
    })),
  };
}

export async function saveWorkspaceToIndexedDb(
  settings: CoverSettings,
  items: CoverItem[],
  customLogoDataUrl: string | null,
  customFont: CustomFontData | null
): Promise<void> {
  // Encode sequentially so mobile WebView allocates at most one temporary canvas at a time.
  const serializedItems = [];
  for (const item of items) {
    const imageBlob = await imageToWebpBlob(item.img);
    const liquidBlob = item.liquidLayer ? await imageToPngBlob(item.liquidLayer.img) : null;
    serializedItems.push({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      image: imageBlob,
      isPhoto: item.isPhoto,
      offsetX: item.offsetX,
      offsetY: item.offsetY,
      zoom: item.zoom,
      rotation: item.rotation,
      extractedPalette: item.extractedPalette,
      referenceGradient: item.referenceGradient,
      referenceGradientConfig: cloneReferenceGradient(item.referenceGradientConfig),
      classicSeed: item.classicSeed,
      overrides: cloneCoverOverrides(item.overrides),
      liquidLayer: item.liquidLayer && liquidBlob
        ? {
            image: liquidBlob,
            offsetX: item.liquidLayer.offsetX,
            offsetY: item.liquidLayer.offsetY,
            scale: item.liquidLayer.scale,
            rotation: item.liquidLayer.rotation,
            effects: sanitizeLiquidLayerEffects(item.liquidLayer.effects),
          }
        : null,
    });
  }

  const payload = {
    version: 4,
    settings,
    customLogoDataUrl,
    customFont,
    items: serializedItems,
  };

  let db: IDBDatabase | null = null;
  try {
    db = await openWorkspaceDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(payload, CURRENT_KEY);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Ошибка записи IndexedDB'));
      tx.onabort = () => reject(tx.error || new Error('Запись отменена'));
    });
  } finally {
    db?.close();
  }
}

export async function loadWorkspaceFromIndexedDb(): Promise<unknown> {
  let db: IDBDatabase | null = null;
  try {
    db = await openWorkspaceDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(CURRENT_KEY);
    return await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err: unknown) => {
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error('Ошибка чтения IndexedDB'));
        }
      };
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          resolve(req.result ?? null);
        }
      };
      req.onerror = () => fail(req.error);
      tx.onerror = () => fail(tx.error);
      tx.onabort = () => fail(tx.error || new Error('Чтение IndexedDB отменено'));
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function saveDockAssetToDb(
  slot: DockAssetSlot,
  blob: Blob,
  name: string
): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openStudioDb();
    const tx = db.transaction(DOCK_ASSETS_STORE_NAME, 'readwrite');
    const record: DockAssetRecord = {
      key: slot,
      blob,
      name,
      updatedAt: Date.now(),
    };
    tx.objectStore(DOCK_ASSETS_STORE_NAME).put(record);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Ошибка сохранения изображения док-бара'));
      tx.onabort = () => reject(tx.error || new Error('Сохранение изображения док-бара отменено'));
    });
  } finally {
    db?.close();
  }
}

export async function deleteDockAssetFromDb(slot: DockAssetSlot): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openStudioDb();
    const tx = db.transaction(DOCK_ASSETS_STORE_NAME, 'readwrite');
    tx.objectStore(DOCK_ASSETS_STORE_NAME).delete(slot);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Ошибка удаления изображения док-бара'));
      tx.onabort = () => reject(tx.error || new Error('Удаление изображения док-бара отменено'));
    });
  } finally {
    db?.close();
  }
}

export async function clearDockAssetsFromDb(slots?: DockAssetSlot[]): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openStudioDb();
    const tx = db.transaction(DOCK_ASSETS_STORE_NAME, 'readwrite');
    const store = tx.objectStore(DOCK_ASSETS_STORE_NAME);
    if (slots && slots.length > 0) {
      for (const slot of slots) {
        store.delete(slot);
      }
    } else {
      store.clear();
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Ошибка очистки изображений док-бара'));
      tx.onabort = () => reject(tx.error || new Error('Очистка изображений док-бара отменена'));
    });
  } finally {
    db?.close();
  }
}

export async function loadDockAssetsFromDb(): Promise<
  Partial<Record<DockAssetSlot, { blob: Blob; name: string }>>
> {
  let db: IDBDatabase | null = null;
  try {
    db = await openStudioDb();
    if (!db.objectStoreNames.contains(DOCK_ASSETS_STORE_NAME)) {
      return {};
    }
    const tx = db.transaction(DOCK_ASSETS_STORE_NAME, 'readonly');
    const req = tx.objectStore(DOCK_ASSETS_STORE_NAME).getAll();
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      let settled = false;
      const fail = (err: unknown) => {
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error('Ошибка чтения изображений док-бара'));
        }
      };
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          resolve(Array.isArray(req.result) ? req.result : []);
        }
      };
      req.onerror = () => fail(req.error);
      tx.onerror = () => fail(tx.error);
      tx.onabort = () => fail(tx.error || new Error('Чтение изображений док-бара отменено'));
    });
    const out: Partial<Record<DockAssetSlot, { blob: Blob; name: string }>> = {};
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      if (
        (r.key === 'barBg' ||
          r.key === 'iconBg' ||
          r.key === 'iconOverlay' ||
          r.key === 'wallpaper') &&
        r.blob instanceof Blob
      ) {
        out[r.key] = {
          blob: r.blob,
          name: typeof r.name === 'string' ? r.name : '',
        };
      }
    }
    return out;
  } catch {
    return {};
  } finally {
    db?.close();
  }
}

function loadImageFromSource(
  src: string | Blob,
  blobCacheKind?: 'webp' | 'png'
): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let objUrl = '';
    img.onload = () => {
      if (src instanceof Blob) {
        if (blobCacheKind === 'webp' && src.type === 'image/webp') {
          webpBlobCache.set(img, src);
        } else if (blobCacheKind === 'png' && src.type === 'image/png') {
          pngBlobCache.set(img, src);
        }
      }
      resolve({ img, objectUrl: objUrl });
    };
    img.onerror = () => {
      if (objUrl) URL.revokeObjectURL(objUrl);
      reject(new Error('Не удалось декодировать изображение'));
    };
    if (typeof src === 'string') {
      img.src = src;
    } else {
      objUrl = URL.createObjectURL(src);
      img.src = objUrl;
    }
  });
}

export async function hydrateProjectPayload(raw: unknown): Promise<{
  settings: CoverSettings;
  items: CoverItem[];
  customLogoDataUrl: string | null;
  customFont: CustomFontData | null;
}> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Некорректный файл проекта');
  }
  const obj = raw as Record<string, unknown>;
  if (![2, 3, 4].includes(Number(obj.version))) {
    throw new Error('Неподдерживаемая версия проекта');
  }
  if (!Array.isArray(obj.items) || obj.items.length > MAX_LEGACY_RESTORE_COVERS) {
    throw new Error('Некорректный список обложек в проекте');
  }

  const settings = sanitizeSettings(obj.settings);
  const items: CoverItem[] = [];
  const createdObjectUrls: string[] = [];

  try {
    for (let idx = 0; idx < obj.items.length; idx++) {
      const rawItem = obj.items[idx];
      if (!rawItem || typeof rawItem !== 'object') {
        throw new Error('Повреждённая карточка в проекте');
      }
      const item = rawItem as Record<string, unknown>;
      const isStr = typeof item.image === 'string' && item.image.startsWith('data:image/');
      const isBlob = item.image instanceof Blob;
      if (!isStr && !isBlob) {
        throw new Error('Некорректное изображение в проекте');
      }
      if (isStr && (item.image as string).length > MAX_IMAGE_DATA_LENGTH) {
        throw new Error('Слишком большой размер изображения в проекте');
      }
      const { img, objectUrl } = await loadImageFromSource(item.image as string | Blob, 'webp');
      if (objectUrl) createdObjectUrls.push(objectUrl);

      const palRaw = item.extractedPalette;
      const extractedPalette: [string, string, string] | null =
        Array.isArray(palRaw) && palRaw.length === 3 && palRaw.every((c) => typeof c === 'string')
          ? [palRaw[0], palRaw[1], palRaw[2]]
          : null;

      let liquidLayer: CoverItem['liquidLayer'] = null;
      if (item.liquidLayer && typeof item.liquidLayer === 'object' && !Array.isArray(item.liquidLayer)) {
        const rawLayer = item.liquidLayer as Record<string, unknown>;
        const lIsStr = typeof rawLayer.image === 'string' && rawLayer.image.startsWith('data:image/');
        const lIsBlob = rawLayer.image instanceof Blob;
        if (lIsBlob || (lIsStr && (rawLayer.image as string).length <= MAX_IMAGE_DATA_LENGTH)) {
          const loaded = await loadImageFromSource(rawLayer.image as string | Blob, 'png');
          if (loaded.objectUrl) createdObjectUrls.push(loaded.objectUrl);
          const tr = sanitizeLiquidLayerTransform(rawLayer);
          liquidLayer = {
            img: loaded.img,
            objectUrl: loaded.objectUrl || null,
            ...tr,
            effects: sanitizeLiquidLayerEffects(rawLayer.effects),
          };
        }
      }

      items.push({
        id: typeof item.id === 'string' ? item.id : `cover_${Date.now()}_${idx}`,
        title: typeof item.title === 'string' ? item.title : '',
        subtitle: typeof item.subtitle === 'string' ? item.subtitle : '',
        img,
        objectUrl: objectUrl || null,
        isPhoto: Boolean(item.isPhoto),
        offsetX: Number.isFinite(Number(item.offsetX)) ? Number(item.offsetX) : 0,
        offsetY: Number.isFinite(Number(item.offsetY)) ? Number(item.offsetY) : 0,
        zoom: Number.isFinite(Number(item.zoom)) ? Math.max(1, Math.min(3, Number(item.zoom))) : 1,
        rotation: Number.isFinite(Number(item.rotation)) ? Number(item.rotation) : 0,
        extractedPalette,
        referenceGradient: Boolean(item.referenceGradient),
        referenceGradientConfig: cloneReferenceGradient(
          (item.referenceGradientConfig ?? null) as never
        ),
        classicSeed: Number.isFinite(Number(item.classicSeed)) ? Number(item.classicSeed) : null,
        overrides:
          item.overrides && typeof item.overrides === 'object' && !Array.isArray(item.overrides)
            ? cloneCoverOverrides(item.overrides as CoverItem['overrides'])
            : {},
        liquidLayer,
      });
    }
  } catch (err) {
    for (const url of createdObjectUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore revoke errors
      }
    }
    throw err;
  }

  const customLogoDataUrl =
    typeof obj.customLogoDataUrl === 'string' && obj.customLogoDataUrl.startsWith('data:image/')
      ? obj.customLogoDataUrl
      : null;

  let customFont: CustomFontData | null = null;
  if (obj.customFont && typeof obj.customFont === 'object') {
    const f = obj.customFont as Record<string, unknown>;
    if (
      typeof f.name === 'string' &&
      typeof f.family === 'string' &&
      typeof f.dataUrl === 'string' &&
      f.dataUrl.startsWith('data:')
    ) {
      customFont = { name: f.name, family: f.family, dataUrl: f.dataUrl };
    }
  }

  return { settings, items, customLogoDataUrl, customFont };
}

export async function registerCustomFontFace(font: CustomFontData): Promise<void> {
  const face = new FontFace(font.family, `url(${font.dataUrl})`);
  await face.load();
  document.fonts.add(face);
}

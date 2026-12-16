import type {
  IconAssetRecord,
  IconDocument,
  IconExportedAsset,
  IconHistorySnapshot,
  IconLayer,
  IconProjectExportPayload,
  IconProjectRecord,
  IconRasterLayer,
} from '../types/iconStudio';
import type {
  IconBgMode,
  IconOverlayBlend,
  IconOverlayFit,
  IconOverlayStyle,
  IconLayerTintMode,
  IconPlateFillMode,
  IconPlateGradientType,
  IconPlateMaterial,
  IconPlateMode,
  IconPlatePresetId,
  IconPlateShape,
  IconSettings,
  IconShape,
  LiveGradientStyleId,
  StageBackdrop,
} from '../types/studio';
import { clamp } from './color';
import { DEFAULT_ICON_SETTINGS, clampIconSize } from './iconRenderer';
import { LIVE_GRADIENT_PRESETS } from './presets';
import {
  ACTIVE_ICON_PROJECT_KEY,
  ICON_ASSETS_STORE_NAME,
  ICON_PROJECTS_STORE_NAME,
  openStudioDb,
  readStorage,
  writeStorage,
} from './storage';

export const ICON_DOCUMENT_SCHEMA_VERSION = 1;
export const MAX_ICON_HISTORY = 40;
export const MAX_ICON_LAYERS = 24;
export const MAX_ICON_PROJECT_JSON_BYTES = 50 * 1024 * 1024;
export const MAX_ICON_ASSET_BYTES = 25 * 1024 * 1024;
export const MAX_ICON_ASSET_PIXELS = 24_000_000;
export const MAX_ICON_ASSET_DIM = 4096;

const VALID_SHAPES = new Set<IconShape>(['squircle', 'ios', 'ios27', 'circle', 'square', 'samsung', 'oneuiClassic']);
const VALID_BG_MODES = new Set<IconBgMode>(['live', 'solid', 'photo', 'plate']);
const VALID_PLATE_PRESETS = new Set<IconPlatePresetId>([
  'borderAlt',
  'border',
  'both',
  'dark',
  'glass',
  'pearl',
  'neon',
  'ceramic',
  'aurora',
  'titanium',
  'custom',
]);
const VALID_PLATE_MODES = new Set<IconPlateMode>(['background', 'frame']);
const VALID_PLATE_SHAPES = new Set<IconPlateShape>(['match', 'squircle', 'rounded', 'circle', 'square']);
const VALID_PLATE_FILL_MODES = new Set<IconPlateFillMode>(['solid', 'gradient']);
const VALID_PLATE_GRADIENT_TYPES = new Set<IconPlateGradientType>(['linear', 'radial']);
const VALID_PLATE_MATERIALS = new Set<IconPlateMaterial>(['matte', 'glossy', 'volume', 'glass', 'metallic', 'neon']);
const VALID_FITS = new Set<IconOverlayFit>(['auto', 'contain', 'compact', 'cover', 'stretch', 'manual']);
const VALID_STYLES = new Set<IconOverlayStyle>(['none', 'bevel', 'enamel', 'clay', 'glass', 'neon', 'acrylic', 'acrylicGlass', 'lens', 'liquidGlass', 'sticker', 'chrome', 'gel']);
const VALID_TINT_MODES = new Set<IconLayerTintMode>(['solid', 'gradient']);
const VALID_BLENDS = new Set<IconOverlayBlend>(['source-over', 'screen', 'multiply', 'overlay']);
const VALID_BACKDROPS = new Set<StageBackdrop>(['checker', 'dark', 'light']);
const VALID_GRADIENT_STYLES = new Set<LiveGradientStyleId>(LIVE_GRADIENT_PRESETS.map((p) => p.id));

const HEX_RE = /^#[0-9a-f]{6}$/i;

function sanitizeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && HEX_RE.test(val.trim()) ? val.trim().toLowerCase() : fallback;
}

function sanitizeNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? clamp(Math.round(n), min, max) : fallback;
}

function sanitizeLabel(val: unknown, fallback: string, maxLen = 64): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed || fallback;
}

export function createStudioId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeIconSettings(raw: unknown): IconSettings {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_ICON_SETTINGS;
  const rawGrad =
    obj.referenceGradient && typeof obj.referenceGradient === 'object' && !Array.isArray(obj.referenceGradient)
      ? (obj.referenceGradient as Record<string, unknown>)
      : {};
  const gradStyle = VALID_GRADIENT_STYLES.has(rawGrad.style as LiveGradientStyleId)
    ? (rawGrad.style as LiveGradientStyleId)
    : d.referenceGradient.style;
  const rawColors = Array.isArray(rawGrad.colors) ? rawGrad.colors : d.referenceGradient.colors;

  return {
    name: sanitizeLabel(obj.name, d.name, 70),
    size: clampIconSize(Number.isFinite(Number(obj.size)) ? Number(obj.size) : d.size),
    shape: VALID_SHAPES.has(obj.shape as IconShape) ? (obj.shape as IconShape) : d.shape,
    padding: sanitizeNumber(obj.padding, 0, 16, d.padding),
    bgMode: VALID_BG_MODES.has(obj.bgMode as IconBgMode) ? (obj.bgMode as IconBgMode) : d.bgMode,
    backgroundOpacity: sanitizeNumber(obj.backgroundOpacity, 0, 100, d.backgroundOpacity),
    solidColor: sanitizeHex(obj.solidColor, d.solidColor),
    solidDepth: typeof obj.solidDepth === 'boolean' ? obj.solidDepth : d.solidDepth,
    referenceGradient: {
      style: gradStyle,
      colors: [
        sanitizeHex(rawColors[0], d.referenceGradient.colors[0]),
        sanitizeHex(rawColors[1], d.referenceGradient.colors[1]),
        sanitizeHex(rawColors[2], d.referenceGradient.colors[2]),
      ],
      softness: sanitizeNumber(rawGrad.softness, 20, 100, d.referenceGradient.softness),
      intensity: sanitizeNumber(rawGrad.intensity, 50, 150, d.referenceGradient.intensity),
    },
    bgPhotoZoom: sanitizeNumber(obj.bgPhotoZoom, 100, 280, d.bgPhotoZoom),
    bgPhotoX: sanitizeNumber(obj.bgPhotoX, -100, 100, d.bgPhotoX),
    bgPhotoY: sanitizeNumber(obj.bgPhotoY, -100, 100, d.bgPhotoY),
    bgPhotoBlur: sanitizeNumber(obj.bgPhotoBlur, 0, 24, d.bgPhotoBlur),
    bgPhotoBrightness: sanitizeNumber(obj.bgPhotoBrightness, 40, 160, d.bgPhotoBrightness),
    plateEnabled: typeof obj.plateEnabled === 'boolean' ? obj.plateEnabled : d.plateEnabled,
    platePreset: VALID_PLATE_PRESETS.has(obj.platePreset as IconPlatePresetId)
      ? (obj.platePreset as IconPlatePresetId)
      : d.platePreset,
    plateMode: VALID_PLATE_MODES.has(obj.plateMode as IconPlateMode)
      ? (obj.plateMode as IconPlateMode)
      : d.plateMode,
    plateShape: VALID_PLATE_SHAPES.has(obj.plateShape as IconPlateShape)
      ? (obj.plateShape as IconPlateShape)
      : d.plateShape,
    plateRadius: sanitizeNumber(obj.plateRadius, 0, 50, d.plateRadius ?? 28),
    plateFillMode: VALID_PLATE_FILL_MODES.has(obj.plateFillMode as IconPlateFillMode)
      ? (obj.plateFillMode as IconPlateFillMode)
      : d.plateFillMode,
    plateColor: sanitizeHex(obj.plateColor, d.plateColor ?? '#2563eb'),
    plateGradientFrom: sanitizeHex(obj.plateGradientFrom, d.plateGradientFrom ?? '#38bdf8'),
    plateGradientTo: sanitizeHex(obj.plateGradientTo, d.plateGradientTo ?? '#1d4ed8'),
    plateGradientAngle: sanitizeNumber(obj.plateGradientAngle, 0, 360, d.plateGradientAngle ?? 145),
    plateGradientType: VALID_PLATE_GRADIENT_TYPES.has(obj.plateGradientType as IconPlateGradientType)
      ? (obj.plateGradientType as IconPlateGradientType)
      : d.plateGradientType,
    plateMaterial: VALID_PLATE_MATERIALS.has(obj.plateMaterial as IconPlateMaterial)
      ? (obj.plateMaterial as IconPlateMaterial)
      : d.plateMaterial,
    plateOpacity: sanitizeNumber(obj.plateOpacity, 10, 150, d.plateOpacity),
    plateScale: sanitizeNumber(obj.plateScale, 80, 115, d.plateScale),
    plateBlur: sanitizeNumber(obj.plateBlur, 0, 20, d.plateBlur),
    plateMatchShape: typeof obj.plateMatchShape === 'boolean' ? obj.plateMatchShape : d.plateMatchShape,
    plateTintEnabled: typeof obj.plateTintEnabled === 'boolean' ? obj.plateTintEnabled : d.plateTintEnabled,
    plateTintColor: sanitizeHex(obj.plateTintColor, d.plateTintColor),
    customPlateUrl: typeof obj.customPlateUrl === 'string' ? obj.customPlateUrl : null,
    rimGloss: sanitizeNumber(obj.rimGloss, 0, 100, d.rimGloss),
    outlineWidth: sanitizeNumber(obj.outlineWidth, 0, 100, d.outlineWidth),
    outlineColor: sanitizeHex(obj.outlineColor, d.outlineColor),
    showLiquidGlass: typeof obj.showLiquidGlass === 'boolean' ? obj.showLiquidGlass : d.showLiquidGlass,
    glassEdge: sanitizeNumber(obj.glassEdge, 0, 100, d.glassEdge),
    glassWave: sanitizeNumber(obj.glassWave, 0, 100, d.glassWave),
    overlayScale: sanitizeNumber(obj.overlayScale, 10, 250, d.overlayScale),
    overlayX: sanitizeNumber(obj.overlayX, -100, 100, d.overlayX),
    overlayY: sanitizeNumber(obj.overlayY, -100, 100, d.overlayY),
    overlayRotation: sanitizeNumber(obj.overlayRotation, -180, 180, d.overlayRotation),
    overlayOpacity: sanitizeNumber(obj.overlayOpacity, 0, 100, d.overlayOpacity),
    overlayShadow: sanitizeNumber(obj.overlayShadow, 0, 100, d.overlayShadow),
    overlayTintEnabled:
      typeof obj.overlayTintEnabled === 'boolean' ? obj.overlayTintEnabled : d.overlayTintEnabled,
    overlayTintColor: sanitizeHex(obj.overlayTintColor, d.overlayTintColor),
    overlayBlend: VALID_BLENDS.has(obj.overlayBlend as IconOverlayBlend)
      ? (obj.overlayBlend as IconOverlayBlend)
      : d.overlayBlend,
    overlayFit: VALID_FITS.has(obj.overlayFit as IconOverlayFit)
      ? (obj.overlayFit as IconOverlayFit)
      : d.overlayFit,
    overlayStyle: VALID_STYLES.has(obj.overlayStyle as IconOverlayStyle)
      ? (obj.overlayStyle as IconOverlayStyle)
      : d.overlayStyle,
    overlayStyleDepth: sanitizeNumber(obj.overlayStyleDepth, 10, 100, d.overlayStyleDepth),
    overlayStyleGloss: sanitizeNumber(obj.overlayStyleGloss, 0, 100, d.overlayStyleGloss),
    overlayStyleLight: sanitizeNumber(obj.overlayStyleLight, 0, 360, d.overlayStyleLight),
    clipOverlayToMask: typeof obj.clipOverlayToMask === 'boolean' ? obj.clipOverlayToMask : d.clipOverlayToMask,
    stageBackdrop: VALID_BACKDROPS.has(obj.stageBackdrop as StageBackdrop)
      ? (obj.stageBackdrop as StageBackdrop)
      : d.stageBackdrop,
  };
}

export function cloneIconSettings(s: IconSettings): IconSettings {
  return {
    ...s,
    referenceGradient: {
      ...s.referenceGradient,
      colors: [...s.referenceGradient.colors] as [string, string, string],
    },
  };
}

export function createDefaultRasterLayer(
  overrides?: Partial<Omit<IconRasterLayer, 'kind'>>,
): IconRasterLayer {
  const d = DEFAULT_ICON_SETTINGS;
  return {
    id: overrides?.id || createStudioId('layer'),
    name: sanitizeLabel(overrides?.name, 'Слой 1'),
    kind: 'raster',
    visible: overrides?.visible ?? true,
    locked: overrides?.locked ?? false,
    order: overrides?.order ?? 0,
    assetId: overrides?.assetId ?? null,
    sourceName: typeof overrides?.sourceName === 'string' ? overrides.sourceName : '',
    scale: sanitizeNumber(overrides?.scale, 10, 250, d.overlayScale),
    x: sanitizeNumber(overrides?.x, -100, 100, d.overlayX),
    y: sanitizeNumber(overrides?.y, -100, 100, d.overlayY),
    rotation: sanitizeNumber(overrides?.rotation, -180, 180, d.overlayRotation),
    fit: VALID_FITS.has(overrides?.fit as IconOverlayFit) ? (overrides!.fit as IconOverlayFit) : d.overlayFit,
    opacity: sanitizeNumber(overrides?.opacity, 0, 100, d.overlayOpacity),
    shadow: sanitizeNumber(overrides?.shadow, 0, 100, d.overlayShadow),
    tintEnabled: overrides?.tintEnabled ?? d.overlayTintEnabled,
    tintColor: sanitizeHex(overrides?.tintColor, d.overlayTintColor),
    tintMode: VALID_TINT_MODES.has(overrides?.tintMode as IconLayerTintMode) ? (overrides!.tintMode as IconLayerTintMode) : 'solid',
    gradientFrom: sanitizeHex(overrides?.gradientFrom, '#ff6177'),
    gradientMid: sanitizeHex(overrides?.gradientMid, '#9b73e8'),
    gradientTo: sanitizeHex(overrides?.gradientTo, '#318cff'),
    gradientAngle: sanitizeNumber(overrides?.gradientAngle, 0, 360, 90),
    rimColor: sanitizeHex(overrides?.rimColor, '#ffffff'),
    rimWidth: sanitizeNumber(overrides?.rimWidth, 10, 100, 58),
    shadowColor: sanitizeHex(overrides?.shadowColor, '#28354b'),
    blend: VALID_BLENDS.has(overrides?.blend as IconOverlayBlend)
      ? (overrides!.blend as IconOverlayBlend)
      : d.overlayBlend,
    clipToMask: overrides?.clipToMask ?? d.clipOverlayToMask,
    overlayStyle: VALID_STYLES.has(overrides?.overlayStyle as IconOverlayStyle)
      ? (overrides!.overlayStyle as IconOverlayStyle)
      : d.overlayStyle,
    overlayStyleDepth: sanitizeNumber(overrides?.overlayStyleDepth, 10, 100, d.overlayStyleDepth),
    overlayStyleGloss: sanitizeNumber(overrides?.overlayStyleGloss, 0, 100, d.overlayStyleGloss),
    overlayStyleLight: sanitizeNumber(overrides?.overlayStyleLight, 0, 360, d.overlayStyleLight),
  };
}

export function sanitizeIconLayer(raw: unknown, index = 0): IconLayer | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const d = DEFAULT_ICON_SETTINGS;
  const baseFields = {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : createStudioId('layer'),
    name: sanitizeLabel(obj.name, `Слой ${index + 1}`),
    visible: typeof obj.visible === 'boolean' ? obj.visible : true,
    locked: typeof obj.locked === 'boolean' ? obj.locked : false,
    order: Number.isFinite(Number(obj.order)) ? Math.max(0, Math.round(Number(obj.order))) : index,
    assetId: typeof obj.assetId === 'string' && obj.assetId.trim() ? obj.assetId.trim() : null,
    sourceName: typeof obj.sourceName === 'string' ? obj.sourceName.slice(0, 140) : '',
    scale: sanitizeNumber(obj.scale, 10, 250, d.overlayScale),
    x: sanitizeNumber(obj.x, -100, 100, d.overlayX),
    y: sanitizeNumber(obj.y, -100, 100, d.overlayY),
    rotation: sanitizeNumber(obj.rotation, -180, 180, d.overlayRotation),
    fit: VALID_FITS.has(obj.fit as IconOverlayFit) ? (obj.fit as IconOverlayFit) : d.overlayFit,
    opacity: sanitizeNumber(obj.opacity, 0, 100, d.overlayOpacity),
    shadow: sanitizeNumber(obj.shadow, 0, 100, d.overlayShadow),
    tintEnabled: typeof obj.tintEnabled === 'boolean' ? obj.tintEnabled : d.overlayTintEnabled,
    tintColor: sanitizeHex(obj.tintColor, d.overlayTintColor),
    tintMode: VALID_TINT_MODES.has(obj.tintMode as IconLayerTintMode) ? (obj.tintMode as IconLayerTintMode) : 'solid',
    gradientFrom: sanitizeHex(obj.gradientFrom, '#ff6177'),
    gradientMid: sanitizeHex(obj.gradientMid, '#9b73e8'),
    gradientTo: sanitizeHex(obj.gradientTo, '#318cff'),
    gradientAngle: sanitizeNumber(obj.gradientAngle, 0, 360, 90),
    rimColor: sanitizeHex(obj.rimColor, '#ffffff'),
    rimWidth: sanitizeNumber(obj.rimWidth, 10, 100, 58),
    shadowColor: sanitizeHex(obj.shadowColor, '#28354b'),
    blend: VALID_BLENDS.has(obj.blend as IconOverlayBlend)
      ? (obj.blend as IconOverlayBlend)
      : d.overlayBlend,
    clipToMask: typeof obj.clipToMask === 'boolean' ? obj.clipToMask : d.clipOverlayToMask,
    overlayStyle: VALID_STYLES.has(obj.overlayStyle as IconOverlayStyle)
      ? (obj.overlayStyle as IconOverlayStyle)
      : d.overlayStyle,
    overlayStyleDepth: sanitizeNumber(obj.overlayStyleDepth, 10, 100, d.overlayStyleDepth),
    overlayStyleGloss: sanitizeNumber(obj.overlayStyleGloss, 0, 100, d.overlayStyleGloss),
    overlayStyleLight: sanitizeNumber(obj.overlayStyleLight, 0, 360, d.overlayStyleLight),
  };

  // Old rendered output was already an image; retain its baked asset as a normal raster layer.
  return {
    ...baseFields,
    kind: 'raster',
  };
}

function normalizeLayersOrder(layers: IconLayer[]): IconLayer[] {
  return [...layers]
    .sort((a, b) => a.order - b.order)
    .map((layer, idx) => ({ ...layer, order: idx }));
}

export function cloneIconLayer(layer: IconLayer): IconLayer {
  return { ...layer };
}

export function cloneIconDocument(doc: IconDocument): IconDocument {
  return {
    ...doc,
    base: cloneIconSettings(doc.base),
    layers: doc.layers.map(cloneIconLayer),
  };
}

export function createDefaultIconDocument(
  baseOverrides?: Partial<IconSettings>,
  name = 'Новый проект',
): IconDocument {
  const now = Date.now();
  const base = sanitizeIconSettings({ ...DEFAULT_ICON_SETTINGS, ...baseOverrides });
  return {
    schemaVersion: ICON_DOCUMENT_SCHEMA_VERSION,
    id: createStudioId('icon_proj'),
    name: sanitizeLabel(name, 'Новый проект'),
    base,
    bgPhotoAssetId: null,
    bgPhotoName: '',
    customPlateAssetId: null,
    layers: [],
    activeLayerId: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Backward-compatibility adapter: converts a single-layer IconSettings state
 * (plus optional background/overlay/plate asset references) into an IconDocument.
 */
export function iconSettingsToDocument(
  settings: IconSettings,
  options?: {
    id?: string;
    name?: string;
    bgPhotoAssetId?: string | null;
    bgPhotoName?: string;
    customPlateAssetId?: string | null;
    overlayAssetId?: string | null;
    overlayName?: string;
    createdAt?: number;
    updatedAt?: number;
  },
): IconDocument {
  const clean = sanitizeIconSettings(settings);
  const now = Date.now();
  const layers: IconLayer[] = [];

  if (options?.overlayAssetId) {
    layers.push(
      createDefaultRasterLayer({
        name: sanitizeLabel(options.overlayName?.replace(/\.[^.]+$/, ''), 'Слой 1'),
        order: 0,
        assetId: options.overlayAssetId,
        sourceName: options.overlayName || 'layer.png',
        scale: clean.overlayScale,
        x: clean.overlayX,
        y: clean.overlayY,
        rotation: clean.overlayRotation,
        fit: clean.overlayFit,
        opacity: clean.overlayOpacity,
        shadow: clean.overlayShadow,
        tintEnabled: clean.overlayTintEnabled,
        tintColor: clean.overlayTintColor,
        blend: clean.overlayBlend,
        clipToMask: clean.clipOverlayToMask,
        overlayStyle: clean.overlayStyle,
        overlayStyleDepth: clean.overlayStyleDepth,
        overlayStyleGloss: clean.overlayStyleGloss,
        overlayStyleLight: clean.overlayStyleLight,
      }),
    );
  }

  return {
    schemaVersion: ICON_DOCUMENT_SCHEMA_VERSION,
    id: options?.id || createStudioId('icon_proj'),
    name: sanitizeLabel(options?.name || clean.name, 'Новый проект'),
    base: clean,
    bgPhotoAssetId: options?.bgPhotoAssetId ?? null,
    bgPhotoName: options?.bgPhotoName ?? '',
    customPlateAssetId: options?.customPlateAssetId ?? null,
    layers,
    activeLayerId: layers[0]?.id ?? null,
    createdAt: options?.createdAt ?? now,
    updatedAt: options?.updatedAt ?? now,
  };
}

export function sanitizeIconDocument(raw: unknown): IconDocument {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultIconDocument();
  }
  const obj = raw as Record<string, unknown>;
  const now = Date.now();
  const base = sanitizeIconSettings(obj.base ?? obj.settings);
  const rawLayers = Array.isArray(obj.layers) ? obj.layers.slice(0, MAX_ICON_LAYERS) : [];
  const layers = normalizeLayersOrder(
    rawLayers
      .map((item, idx) => sanitizeIconLayer(item, idx))
      .filter((item): item is IconLayer => item !== null),
  );

  const requestedActive = typeof obj.activeLayerId === 'string' ? obj.activeLayerId : null;
  const activeLayerId =
    requestedActive && layers.some((l) => l.id === requestedActive)
      ? requestedActive
      : layers[layers.length - 1]?.id ?? null;

  return {
    schemaVersion: ICON_DOCUMENT_SCHEMA_VERSION,
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : createStudioId('icon_proj'),
    name: sanitizeLabel(obj.name, base.name || 'Проект иконки'),
    base,
    bgPhotoAssetId:
      typeof obj.bgPhotoAssetId === 'string' && obj.bgPhotoAssetId.trim()
        ? obj.bgPhotoAssetId.trim()
        : null,
    bgPhotoName: typeof obj.bgPhotoName === 'string' ? obj.bgPhotoName.slice(0, 140) : '',
    customPlateAssetId:
      typeof obj.customPlateAssetId === 'string' && obj.customPlateAssetId.trim()
        ? obj.customPlateAssetId.trim()
        : null,
    layers,
    activeLayerId,
    createdAt: Number.isFinite(Number(obj.createdAt)) && Number(obj.createdAt) > 0 ? Number(obj.createdAt) : now,
    updatedAt: Number.isFinite(Number(obj.updatedAt)) && Number(obj.updatedAt) > 0 ? Number(obj.updatedAt) : now,
  };
}

/**
 * Keeps `doc.base` overlay fields mirrored with the active (or topmost) layer so
 * legacy callers reading `IconSettings` see coherent state.
 */
export function syncActiveLayerToBaseSettings(doc: IconDocument): IconDocument {
  const active = getActiveIconLayer(doc);
  if (!active) return doc;
  return {
    ...doc,
    base: {
      ...doc.base,
      overlayScale: active.scale,
      overlayX: active.x,
      overlayY: active.y,
      overlayRotation: active.rotation,
      overlayOpacity: active.opacity,
      overlayShadow: active.shadow,
      overlayTintEnabled: active.tintEnabled,
      overlayTintColor: active.tintColor,
      overlayBlend: active.blend,
      overlayFit: active.fit,
      overlayStyle: active.overlayStyle,
      overlayStyleDepth: active.overlayStyleDepth,
      overlayStyleGloss: active.overlayStyleGloss,
      overlayStyleLight: active.overlayStyleLight,
      clipOverlayToMask: active.clipToMask,
    },
  };
}

export function getActiveIconLayer(doc: IconDocument): IconLayer | null {
  if (!doc.layers.length) return null;
  if (doc.activeLayerId) {
    const match = doc.layers.find((l) => l.id === doc.activeLayerId);
    if (match) return match;
  }
  return doc.layers[doc.layers.length - 1] ?? null;
}

export function collectDocumentAssetIds(doc: IconDocument): string[] {
  const ids = new Set<string>();
  if (doc.bgPhotoAssetId) ids.add(doc.bgPhotoAssetId);
  if (doc.customPlateAssetId) ids.add(doc.customPlateAssetId);
  for (const layer of doc.layers) {
    if (layer.assetId) ids.add(layer.assetId);
  }
  return Array.from(ids);
}

// =============================================================================
// Pure Layer Operations
// =============================================================================

export function addIconLayer(
  doc: IconDocument,
  input: Partial<Omit<IconRasterLayer, 'kind'>> & { assetId: string | null },
): IconDocument {
  if (doc.layers.length >= MAX_ICON_LAYERS) {
    return doc;
  }
  const nextOrder = doc.layers.reduce((m, l) => Math.max(m, l.order + 1), 0);
  const layer = createDefaultRasterLayer({
    ...input,
    name: input.name || `Слой ${doc.layers.length + 1}`,
    order: nextOrder,
  });
  const nextDoc: IconDocument = {
    ...doc,
    layers: normalizeLayersOrder([...doc.layers, layer]),
    activeLayerId: layer.id,
    updatedAt: Date.now(),
  };
  return syncActiveLayerToBaseSettings(nextDoc);
}

export function duplicateIconLayer(doc: IconDocument, layerId: string): IconDocument {
  if (doc.layers.length >= MAX_ICON_LAYERS) return doc;
  const idx = doc.layers.findIndex((l) => l.id === layerId);
  if (idx === -1) return doc;
  const source = doc.layers[idx];
  const copyId = createStudioId('layer');
  const copyBase = cloneIconLayer(source);
  const copy: IconLayer = {
    ...copyBase,
    id: copyId,
    name: sanitizeLabel(`${source.name} (копия)`, 'Копия слоя'),
    locked: false,
    x: clamp(source.x + 6, -100, 100),
    y: clamp(source.y + 6, -100, 100),
    order: source.order + 0.5,
  };
  const nextDoc: IconDocument = {
    ...doc,
    layers: normalizeLayersOrder([...doc.layers, copy]),
    activeLayerId: copyId,
    updatedAt: Date.now(),
  };
  return syncActiveLayerToBaseSettings(nextDoc);
}

export function removeIconLayer(doc: IconDocument, layerId: string): IconDocument {
  const target = doc.layers.find((l) => l.id === layerId);
  if (!target || target.locked) return doc;
  const remaining = normalizeLayersOrder(doc.layers.filter((l) => l.id !== layerId));
  let nextActive = doc.activeLayerId;
  if (nextActive === layerId) {
    nextActive = remaining[remaining.length - 1]?.id ?? null;
  }
  const nextDoc: IconDocument = {
    ...doc,
    layers: remaining,
    activeLayerId: nextActive,
    updatedAt: Date.now(),
  };
  return syncActiveLayerToBaseSettings(nextDoc);
}

/**
 * Moves a layer up (higher z-order / front) or down (lower z-order / back).
 */
export function reorderIconLayer(
  doc: IconDocument,
  layerId: string,
  direction: 'up' | 'down',
): IconDocument {
  const ordered = normalizeLayersOrder(doc.layers);
  const idx = ordered.findIndex((l) => l.id === layerId);
  if (idx === -1) return doc;
  const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= ordered.length) return doc;

  const swapped = [...ordered];
  const [moved] = swapped.splice(idx, 1);
  swapped.splice(targetIdx, 0, moved);
  return {
    ...doc,
    layers: swapped.map((l, i) => ({ ...l, order: i })),
    updatedAt: Date.now(),
  };
}

export function toggleIconLayerVisibility(doc: IconDocument, layerId: string): IconDocument {
  let changed = false;
  const layers = doc.layers.map((l) => {
    if (l.id !== layerId) return l;
    changed = true;
    return { ...l, visible: !l.visible };
  });
  return changed ? { ...doc, layers, updatedAt: Date.now() } : doc;
}

export function toggleIconLayerLock(doc: IconDocument, layerId: string): IconDocument {
  let changed = false;
  const layers = doc.layers.map((l) => {
    if (l.id !== layerId) return l;
    changed = true;
    return { ...l, locked: !l.locked };
  });
  return changed ? { ...doc, layers, updatedAt: Date.now() } : doc;
}

export function selectIconLayer(doc: IconDocument, layerId: string | null): IconDocument {
  if (layerId && !doc.layers.some((l) => l.id === layerId)) return doc;
  if (doc.activeLayerId === layerId) return doc;
  return syncActiveLayerToBaseSettings({
    ...doc,
    activeLayerId: layerId,
  });
}

export function updateIconLayer(
  doc: IconDocument,
  layerId: string,
  patch: Partial<Omit<IconRasterLayer, 'id' | 'kind' | 'order'>>,
  options?: { allowLockedMeta?: boolean },
): IconDocument {
  const idx = doc.layers.findIndex((l) => l.id === layerId);
  if (idx === -1) return doc;
  const current = doc.layers[idx];

  // Respect layer lock for geometric/style/image edits. Unlocking or toggling visibility remains allowed.
  if (current.locked && !options?.allowLockedMeta) {
    const keys = Object.keys(patch);
    const onlyLockOrVis = keys.every((k) => k === 'locked' || k === 'visible');
    if (!onlyLockOrVis) return doc;
  }

  const nextLayer = sanitizeIconLayer({ ...current, ...patch, id: current.id, order: current.order }, idx);
  if (!nextLayer) return doc;
  const layers = doc.layers.map((l, i) => (i === idx ? nextLayer : l));
  return syncActiveLayerToBaseSettings({
    ...doc,
    layers,
    updatedAt: Date.now(),
  });
}

// =============================================================================
// Pure Undo/Redo History State (max 40 steps, stores lightweight JSON + assetIds)
// =============================================================================

export interface IconHistoryState {
  snapshots: IconHistorySnapshot[];
  index: number;
}

export function createIconHistorySnapshot(doc: IconDocument): IconHistorySnapshot {
  return {
    document: cloneIconDocument(doc),
    assetIds: collectDocumentAssetIds(doc),
    timestamp: Date.now(),
  };
}

export function createInitialIconHistory(doc: IconDocument): IconHistoryState {
  return {
    snapshots: [createIconHistorySnapshot(doc)],
    index: 0,
  };
}

export function pushIconHistorySnapshot(
  state: IconHistoryState,
  doc: IconDocument,
  maxSteps = MAX_ICON_HISTORY,
): IconHistoryState {
  const slice = state.snapshots.slice(0, state.index + 1);
  slice.push(createIconHistorySnapshot(doc));
  while (slice.length > maxSteps) {
    slice.shift();
  }
  return {
    snapshots: slice,
    index: slice.length - 1,
  };
}

export function stepIconHistoryUndo(state: IconHistoryState): {
  nextState: IconHistoryState;
  snapshot: IconHistorySnapshot | null;
} {
  if (state.index <= 0) {
    return { nextState: state, snapshot: null };
  }
  const nextIndex = state.index - 1;
  const snapshot = state.snapshots[nextIndex] ?? null;
  return {
    nextState: { ...state, index: nextIndex },
    snapshot: snapshot
      ? {
          ...snapshot,
          document: cloneIconDocument(snapshot.document),
          assetIds: [...snapshot.assetIds],
        }
      : null,
  };
}

export function stepIconHistoryRedo(state: IconHistoryState): {
  nextState: IconHistoryState;
  snapshot: IconHistorySnapshot | null;
} {
  if (state.index >= state.snapshots.length - 1) {
    return { nextState: state, snapshot: null };
  }
  const nextIndex = state.index + 1;
  const snapshot = state.snapshots[nextIndex] ?? null;
  return {
    nextState: { ...state, index: nextIndex },
    snapshot: snapshot
      ? {
          ...snapshot,
          document: cloneIconDocument(snapshot.document),
          assetIds: [...snapshot.assetIds],
        }
      : null,
  };
}

// =============================================================================
// IconAssetRegistry: binary Blob storage, decoded image cache, ref-counting
// =============================================================================

export interface AssetUrlAdapter {
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
  decodeImage?: (src: string, blob: Blob) => Promise<{ img: HTMLImageElement; width: number; height: number }>;
}

interface InternalAssetEntry {
  record: IconAssetRecord;
  objectUrl: string | null;
  img: HTMLImageElement | null;
  decodePromise: Promise<HTMLImageElement | null> | null;
  manualRefs: number;
}

const defaultBrowserUrlAdapter: AssetUrlAdapter = {
  createObjectURL: (blob: Blob) => URL.createObjectURL(blob),
  revokeObjectURL: (url: string) => URL.revokeObjectURL(url),
  decodeImage: (src: string) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h || w * h > MAX_ICON_ASSET_PIXELS) {
          reject(new Error('Изображение превышает допустимое разрешение'));
          return;
        }
        resolve({ img, width: w, height: h });
      };
      img.onerror = () => reject(new Error('Не удалось декодировать изображение'));
      img.src = src;
    }),
};

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Не удалось прочитать Blob'));
    };
    reader.onerror = () => reject(reader.error || new Error('Ошибка чтения Blob'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/i.exec(dataUrl);
  if (!match) {
    throw new Error('Некорректный формат data URL изображения');
  }
  const mimeType = match[1] || 'image/png';
  const isBase64 = Boolean(match[2]);
  const rawData = match[3] || '';
  if (isBase64) {
    const bin = atob(rawData);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  }
  const decoded = decodeURIComponent(rawData);
  return new Blob([decoded], { type: mimeType });
}

export class IconAssetRegistry {
  private readonly entries = new Map<string, InternalAssetEntry>();
  private readonly owners = new Map<string, Set<string>>();
  private readonly adapter: AssetUrlAdapter;
  private readonly dbLoader?: (id: string) => Promise<IconAssetRecord | null>;

  constructor(options?: {
    adapter?: AssetUrlAdapter;
    dbLoader?: (id: string) => Promise<IconAssetRecord | null>;
  }) {
    this.adapter = options?.adapter ?? defaultBrowserUrlAdapter;
    this.dbLoader = options?.dbLoader;
  }

  public getRefCount(assetId: string): number {
    const entry = this.entries.get(assetId);
    if (!entry) return 0;
    let ownerCount = 0;
    for (const set of this.owners.values()) {
      if (set.has(assetId)) ownerCount += 1;
    }
    return entry.manualRefs + ownerCount;
  }

  public hasAsset(assetId: string): boolean {
    return this.entries.has(assetId);
  }

  public getRecord(assetId: string): IconAssetRecord | null {
    return this.entries.get(assetId)?.record ?? null;
  }

  public getImage(assetId: string | null | undefined): HTMLImageElement | null {
    if (!assetId) return null;
    return this.entries.get(assetId)?.img ?? null;
  }

  public getPreviewUrl(assetId: string | null | undefined): string | null {
    if (!assetId) return null;
    const entry = this.entries.get(assetId);
    if (!entry) return null;
    if (!entry.objectUrl && typeof URL !== 'undefined') {
      entry.objectUrl = this.adapter.createObjectURL(entry.record.blob);
    }
    return entry.objectUrl;
  }

  public retain(assetId: string): void {
    const entry = this.entries.get(assetId);
    if (entry) {
      entry.manualRefs += 1;
    }
  }

  public release(assetId: string): boolean {
    const entry = this.entries.get(assetId);
    if (!entry) return false;
    if (entry.manualRefs > 0) {
      entry.manualRefs -= 1;
    }
    return this.pruneIfUnreferenced(assetId);
  }

  /**
   * Synchronizes the exact set of assetIds retained by a logical owner
   * (e.g. 'active-document', 'history:0', 'history:1') idempotently.
   * Only revokes ObjectURL and evicts memory when total refs reach 0.
   */
  public setOwnerAssets(ownerKey: string, assetIds: Iterable<string>): void {
    const prev = this.owners.get(ownerKey) ?? new Set<string>();
    const next = new Set<string>();
    for (const id of assetIds) {
      if (id) next.add(id);
    }
    this.owners.set(ownerKey, next);

    for (const oldId of prev) {
      if (!next.has(oldId)) {
        this.pruneIfUnreferenced(oldId);
      }
    }
  }

  public removeOwner(ownerKey: string): void {
    const prev = this.owners.get(ownerKey);
    if (!prev) return;
    this.owners.delete(ownerKey);
    for (const id of prev) {
      this.pruneIfUnreferenced(id);
    }
  }

  public listRetainedAssetIds(): string[] {
    const ids = new Set<string>();
    for (const set of this.owners.values()) {
      for (const id of set) ids.add(id);
    }
    for (const [id, entry] of this.entries.entries()) {
      if (entry.manualRefs > 0) ids.add(id);
    }
    return Array.from(ids);
  }

  private pruneIfUnreferenced(assetId: string): boolean {
    if (this.getRefCount(assetId) > 0) return false;
    const entry = this.entries.get(assetId);
    if (!entry) return false;
    if (entry.objectUrl && entry.objectUrl.startsWith('blob:')) {
      try {
        this.adapter.revokeObjectURL(entry.objectUrl);
      } catch {
        // ignore URL revoke errors
      }
    }
    entry.objectUrl = null;
    entry.img = null;
    entry.decodePromise = null;
    this.entries.delete(assetId);
    return true;
  }

  public registerRecord(
    record: IconAssetRecord,
    extras?: { img?: HTMLImageElement | null; objectUrl?: string | null; retain?: boolean },
  ): IconAssetRecord {
    const existing = this.entries.get(record.id);
    if (existing) {
      if (extras?.img && !existing.img) existing.img = extras.img;
      if (extras?.objectUrl && !existing.objectUrl) existing.objectUrl = extras.objectUrl;
      if (extras?.retain) existing.manualRefs += 1;
      return existing.record;
    }
    this.entries.set(record.id, {
      record,
      objectUrl: extras?.objectUrl ?? null,
      img: extras?.img ?? null,
      decodePromise: null,
      manualRefs: extras?.retain ? 1 : 0,
    });
    return record;
  }

  public async registerBlob(
    blob: Blob,
    meta?: {
      id?: string;
      name?: string;
      width?: number;
      height?: number;
      img?: HTMLImageElement;
      objectUrl?: string;
      createdAt?: number;
      retain?: boolean;
    },
  ): Promise<IconAssetRecord> {
    if (blob.size > MAX_ICON_ASSET_BYTES) {
      throw new Error('Размер изображения превышает 25 МБ');
    }

    const id = meta?.id || createStudioId('icon_asset');
    let width = meta?.width ?? 0;
    let height = meta?.height ?? 0;
    let img = meta?.img ?? null;
    let objectUrl = meta?.objectUrl || null;

    if ((!width || !height || !img) && this.adapter.decodeImage) {
      if (!objectUrl) {
        objectUrl = this.adapter.createObjectURL(blob);
      }
      try {
        const decoded = await this.adapter.decodeImage(objectUrl, blob);
        img = decoded.img;
        width = decoded.width;
        height = decoded.height;
      } catch (err) {
        if (objectUrl && objectUrl.startsWith('blob:') && !meta?.objectUrl) {
          try {
            this.adapter.revokeObjectURL(objectUrl);
          } catch {
            // ignore
          }
        }
        throw err;
      }
    }

    const record: IconAssetRecord = {
      id,
      blob,
      mimeType: blob.type || 'image/png',
      width: Math.max(1, width || 1),
      height: Math.max(1, height || 1),
      name: sanitizeLabel(meta?.name, 'image.png', 140),
      createdAt: meta?.createdAt ?? Date.now(),
      byteSize: blob.size,
    };

    return this.registerRecord(record, { img, objectUrl, retain: meta?.retain });
  }

  public async registerFile(file: File, options?: { retain?: boolean }): Promise<IconAssetRecord> {
    if (!file || !file.type.startsWith('image/')) {
      throw new Error('Неподдерживаемый формат изображения');
    }
    if (file.size > MAX_ICON_ASSET_BYTES) {
      throw new Error('Файл превышает лимит 25 МБ');
    }

    const tempUrl = this.adapter.createObjectURL(file);
    try {
      if (!this.adapter.decodeImage) {
        return await this.registerBlob(file, {
          name: file.name,
          objectUrl: tempUrl,
          retain: options?.retain,
        });
      }
      const decoded = await this.adapter.decodeImage(tempUrl, file);
      if (Math.max(decoded.width, decoded.height) > MAX_ICON_ASSET_DIM && typeof document !== 'undefined') {
        const ratio = MAX_ICON_ASSET_DIM / Math.max(decoded.width, decoded.height);
        const scaledW = Math.max(1, Math.round(decoded.width * ratio));
        const scaledH = Math.max(1, Math.round(decoded.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = scaledW;
        canvas.height = scaledH;
        let scaledBlob: Blob;
        try {
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas недоступен');
          ctx.drawImage(decoded.img, 0, 0, scaledW, scaledH);
          scaledBlob = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(
              (b) => (b ? resolve(b) : reject(new Error('Не удалось масштабировать изображение'))),
              'image/png',
            );
          });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
        this.adapter.revokeObjectURL(tempUrl);
        return await this.registerBlob(scaledBlob, {
          name: file.name,
          width: scaledW,
          height: scaledH,
          retain: options?.retain,
        });
      }
      return await this.registerBlob(file, {
        name: file.name,
        width: decoded.width,
        height: decoded.height,
        img: decoded.img,
        objectUrl: tempUrl,
        retain: options?.retain,
      });
    } catch (err) {
      if (tempUrl.startsWith('blob:')) {
        try {
          this.adapter.revokeObjectURL(tempUrl);
        } catch {
          // ignore
        }
      }
      throw err;
    }
  }

  public async registerImageElement(
    img: HTMLImageElement,
    name = 'cutout.png',
    options?: { retain?: boolean },
  ): Promise<IconAssetRecord> {
    if (typeof document === 'undefined') {
      throw new Error('Canvas недоступен');
    }
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const targetW = Math.max(1, w);
    const targetH = Math.max(1, h);
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    let blob: Blob;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas недоступен');
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0);
      blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Не удалось сохранить слой'))), 'image/png');
      });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
    return this.registerBlob(blob, {
      name,
      width: targetW,
      height: targetH,
      img,
      retain: options?.retain,
    });
  }

  public async ensureDecoded(assetId: string): Promise<HTMLImageElement | null> {
    let entry = this.entries.get(assetId);
    if (!entry && this.dbLoader) {
      const dbRec = await this.dbLoader(assetId);
      if (dbRec) {
        this.registerRecord(dbRec);
        entry = this.entries.get(assetId);
      }
    }
    if (!entry) return null;
    if (entry.img) return entry.img;
    if (entry.decodePromise) return entry.decodePromise;

    if (!this.adapter.decodeImage) return null;
    if (!entry.objectUrl) {
      entry.objectUrl = this.adapter.createObjectURL(entry.record.blob);
    }
    const src = entry.objectUrl;
    entry.decodePromise = this.adapter
      .decodeImage(src, entry.record.blob)
      .then((res) => {
        entry!.img = res.img;
        entry!.record.width = res.width;
        entry!.record.height = res.height;
        return res.img;
      })
      .catch(() => null)
      .finally(() => {
        if (entry) entry.decodePromise = null;
      });
    return entry.decodePromise;
  }

  public async exportAssetPayload(assetId: string): Promise<IconExportedAsset | null> {
    let rec = this.getRecord(assetId);
    if (!rec && this.dbLoader) {
      rec = await this.dbLoader(assetId);
      if (rec) this.registerRecord(rec);
    }
    if (!rec) return null;
    const dataUrl = await blobToDataUrl(rec.blob);
    return {
      id: rec.id,
      name: rec.name,
      mimeType: rec.mimeType,
      width: rec.width,
      height: rec.height,
      dataUrl,
    };
  }

  public clearMemory(): void {
    for (const entry of this.entries.values()) {
      if (entry.objectUrl && entry.objectUrl.startsWith('blob:')) {
        try {
          this.adapter.revokeObjectURL(entry.objectUrl);
        } catch {
          // ignore
        }
      }
    }
    this.entries.clear();
    this.owners.clear();
  }
}

// =============================================================================
// JSON Project Export & Import (Zero dangling assetIds)
// =============================================================================

export function buildIconProjectExportPayload(
  project: IconProjectRecord,
  assets: Record<string, IconExportedAsset>,
): IconProjectExportPayload {
  const cleanDoc = sanitizeIconDocument(project.document);
  const requiredAssetIds = collectDocumentAssetIds(cleanDoc);
  const embeddedAssets: Record<string, IconExportedAsset> = {};

  for (const assetId of requiredAssetIds) {
    const asset = assets[assetId];
    if (!asset || typeof asset.dataUrl !== 'string' || !asset.dataUrl.startsWith('data:image/')) {
      throw new Error(`Отсутствуют данные изображения для ресурса ${assetId}`);
    }
    embeddedAssets[assetId] = {
      id: assetId,
      name: sanitizeLabel(asset.name, 'asset.png', 140),
      mimeType: typeof asset.mimeType === 'string' && asset.mimeType ? asset.mimeType : 'image/png',
      width: Math.max(1, Math.round(Number(asset.width) || 1)),
      height: Math.max(1, Math.round(Number(asset.height) || 1)),
      dataUrl: asset.dataUrl,
    };
  }

  return {
    format: 'cover-studio-icon-project',
    schemaVersion: ICON_DOCUMENT_SCHEMA_VERSION,
    exportedAt: Date.now(),
    project: {
      id: project.id,
      name: sanitizeLabel(project.name || cleanDoc.name, 'Проект иконки'),
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      document: cleanDoc,
    },
    assets: embeddedAssets,
  };
}

export async function serializeIconProjectToJson(
  project: IconProjectRecord,
  registry: IconAssetRegistry,
): Promise<string> {
  const requiredIds = collectDocumentAssetIds(project.document);
  const assets: Record<string, IconExportedAsset> = {};
  for (const id of requiredIds) {
    const exported = await registry.exportAssetPayload(id);
    if (!exported) {
      throw new Error(`Не удалось подготовить изображение (${id}) для экспорта`);
    }
    assets[id] = exported;
  }
  const payload = buildIconProjectExportPayload(project, assets);
  const jsonText = JSON.stringify(payload, null, 2);
  if (new TextEncoder().encode(jsonText).byteLength > MAX_ICON_PROJECT_JSON_BYTES) {
    throw new Error('Проект слишком велик для JSON-экспорта (максимум 50 МБ). Уменьшите исходные изображения или число слоёв.');
  }
  return jsonText;
}

export function validateIconProjectImportJson(rawText: string): {
  name: string;
  document: IconDocument;
  assets: Record<string, IconExportedAsset>;
} {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Файл проекта пуст');
  }
  if (new TextEncoder().encode(rawText).byteLength > MAX_ICON_PROJECT_JSON_BYTES) {
    throw new Error('Файл проекта превышает допустимый размер 50 МБ');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Повреждённый JSON-файл проекта');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Некорректная структура файла проекта');
  }
  const root = parsed as Record<string, unknown>;
  if (root.format !== 'cover-studio-icon-project') {
    throw new Error('Файл не является проектом иконок Cover Studio');
  }
  if (Number(root.schemaVersion) !== ICON_DOCUMENT_SCHEMA_VERSION) {
    throw new Error('Неподдерживаемая версия формата проекта');
  }

  const rawProject =
    root.project && typeof root.project === 'object' && !Array.isArray(root.project)
      ? (root.project as Record<string, unknown>)
      : null;
  if (!rawProject || !rawProject.document || typeof rawProject.document !== 'object') {
    throw new Error('В файле отсутствуют данные документа иконки');
  }

  const rawAssets =
    root.assets && typeof root.assets === 'object' && !Array.isArray(root.assets)
      ? (root.assets as Record<string, unknown>)
      : {};

  const doc = sanitizeIconDocument(rawProject.document);
  const requiredIds = collectDocumentAssetIds(doc);
  const validatedAssets: Record<string, IconExportedAsset> = {};

  for (const assetId of requiredIds) {
    const candidate = rawAssets[assetId];
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new Error(`В файле отсутствует изображение для слоя (${assetId})`);
    }
    const a = candidate as Record<string, unknown>;
    if (typeof a.dataUrl !== 'string' || !a.dataUrl.startsWith('data:image/')) {
      throw new Error(`Повреждённые данные изображения (${assetId})`);
    }
    if (a.dataUrl.length > MAX_ICON_PROJECT_JSON_BYTES) {
      throw new Error('Изображение в проекте превышает допустимый размер');
    }
    const width = Number(a.width);
    const height = Number(a.height);
    if (
      (Number.isFinite(width) && (width < 1 || width > MAX_ICON_ASSET_DIM * 2)) ||
      (Number.isFinite(height) && (height < 1 || height > MAX_ICON_ASSET_DIM * 2))
    ) {
      throw new Error('Недопустимые размеры изображения в проекте');
    }
    validatedAssets[assetId] = {
      id: assetId,
      name: sanitizeLabel(a.name, 'image.png', 140),
      mimeType: typeof a.mimeType === 'string' && a.mimeType.startsWith('image/') ? a.mimeType : 'image/png',
      width: Number.isFinite(width) && width > 0 ? Math.round(width) : 512,
      height: Number.isFinite(height) && height > 0 ? Math.round(height) : 512,
      dataUrl: a.dataUrl,
    };
  }

  return {
    name: sanitizeLabel(rawProject.name || doc.name, 'Импортированная иконка'),
    document: doc,
    assets: validatedAssets,
  };
}

export async function importIconProjectFromJson(
  rawText: string,
  registry: IconAssetRegistry,
): Promise<IconProjectRecord> {
  const validated = validateIconProjectImportJson(rawText);
  const idMap = new Map<string, string>();

  // Re-assign fresh project & asset IDs so importing never collides with existing projects.
  for (const [oldId, asset] of Object.entries(validated.assets)) {
    const blob = dataUrlToBlob(asset.dataUrl);
    if (blob.size > MAX_ICON_ASSET_BYTES) {
      throw new Error('Размер встроенного изображения превышает 25 МБ');
    }
    const newId = createStudioId('icon_asset');
    await registry.registerBlob(blob, {
      id: newId,
      name: asset.name,
      width: asset.width,
      height: asset.height,
    });
    idMap.set(oldId, newId);
  }

  const now = Date.now();
  const newProjectId = createStudioId('icon_proj');
  const remappedDoc: IconDocument = {
    ...validated.document,
    id: newProjectId,
    name: validated.name,
    bgPhotoAssetId: validated.document.bgPhotoAssetId
      ? idMap.get(validated.document.bgPhotoAssetId) ?? null
      : null,
    customPlateAssetId: validated.document.customPlateAssetId
      ? idMap.get(validated.document.customPlateAssetId) ?? null
      : null,
    layers: validated.document.layers.map((layer) => ({
      ...layer,
      assetId: layer.assetId ? idMap.get(layer.assetId) ?? null : null,
    })),
    createdAt: now,
    updatedAt: now,
  };

  return {
    id: newProjectId,
    name: validated.name,
    document: remappedDoc,
    thumbnailDataUrl: null,
    layerCount: remappedDoc.layers.length,
    createdAt: now,
    updatedAt: now,
  };
}

// =============================================================================
// IndexedDB Persistence for icon_projects & icon_assets
// =============================================================================

export async function loadIconAssetRecordFromDb(assetId: string): Promise<IconAssetRecord | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openStudioDb();
    const tx = db.transaction(ICON_ASSETS_STORE_NAME, 'readonly');
    const req = tx.objectStore(ICON_ASSETS_STORE_NAME).get(assetId);
    const res = await new Promise<unknown>((resolve, reject) => {
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    if (!res || typeof res !== 'object') return null;
    const r = res as IconAssetRecord;
    if (!(r.blob instanceof Blob)) return null;
    return r;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function saveIconProjectToDb(
  record: IconProjectRecord,
  registry: IconAssetRegistry,
): Promise<void> {
  const cleanDoc = sanitizeIconDocument(record.document);
  const assetIds = collectDocumentAssetIds(cleanDoc);
  const assetsToWrite: IconAssetRecord[] = [];
  for (const id of assetIds) {
    const rec = registry.getRecord(id);
    if (rec && rec.blob instanceof Blob) {
      assetsToWrite.push(rec);
    }
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openStudioDb();
    const tx = db.transaction([ICON_ASSETS_STORE_NAME, ICON_PROJECTS_STORE_NAME], 'readwrite');
    const assetStore = tx.objectStore(ICON_ASSETS_STORE_NAME);
    for (const asset of assetsToWrite) {
      assetStore.put(asset);
    }
    const storedRecord: IconProjectRecord = {
      id: record.id,
      name: sanitizeLabel(record.name || cleanDoc.name, 'Проект иконки'),
      document: { ...cleanDoc, id: record.id, name: sanitizeLabel(record.name || cleanDoc.name, 'Проект иконки') },
      thumbnailDataUrl: record.thumbnailDataUrl ?? null,
      layerCount: cleanDoc.layers.length,
      createdAt: record.createdAt || cleanDoc.createdAt,
      updatedAt: record.updatedAt || Date.now(),
    };
    tx.objectStore(ICON_PROJECTS_STORE_NAME).put(storedRecord);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Ошибка сохранения проекта иконок'));
      tx.onabort = () => reject(tx.error || new Error('Сохранение проекта отменено'));
    });
    writeStorage(ACTIVE_ICON_PROJECT_KEY, storedRecord.id);
  } finally {
    db?.close();
  }
}

export async function listIconProjectsFromDb(): Promise<IconProjectRecord[]> {
  let db: IDBDatabase | null = null;
  try {
    db = await openStudioDb();
    const tx = db.transaction(ICON_PROJECTS_STORE_NAME, 'readonly');
    const req = tx.objectStore(ICON_PROJECTS_STORE_NAME).getAll();
    const rawList = await new Promise<unknown[]>((resolve, reject) => {
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
    return rawList
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => {
        const doc = sanitizeIconDocument(item.document);
        return {
          id: typeof item.id === 'string' ? item.id : doc.id,
          name: sanitizeLabel(item.name || doc.name, 'Проект иконки'),
          document: doc,
          thumbnailDataUrl: typeof item.thumbnailDataUrl === 'string' ? item.thumbnailDataUrl : null,
          layerCount: doc.layers.length,
          createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : doc.createdAt,
          updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : doc.updatedAt,
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } finally {
    db?.close();
  }
}

export async function loadIconProjectFromDb(projectId: string): Promise<IconProjectRecord | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openStudioDb();
    const tx = db.transaction(ICON_PROJECTS_STORE_NAME, 'readonly');
    const req = tx.objectStore(ICON_PROJECTS_STORE_NAME).get(projectId);
    const item = await new Promise<unknown>((resolve, reject) => {
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    if (!item || typeof item !== 'object') return null;
    const raw = item as Record<string, unknown>;
    const doc = sanitizeIconDocument(raw.document);
    return {
      id: typeof raw.id === 'string' ? raw.id : doc.id,
      name: sanitizeLabel(raw.name || doc.name, 'Проект иконки'),
      document: doc,
      thumbnailDataUrl: typeof raw.thumbnailDataUrl === 'string' ? raw.thumbnailDataUrl : null,
      layerCount: doc.layers.length,
      createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : doc.createdAt,
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : doc.updatedAt,
    };
  } finally {
    db?.close();
  }
}

export async function hydrateDocumentAssets(
  doc: IconDocument,
  registry: IconAssetRegistry,
): Promise<void> {
  // The legacy customPlateAssetId remains in project files for backward compatibility,
  // but the current procedural plate renderer does not consume that bitmap.
  // Keep the asset available for export without decoding an unused image into memory.
  const ids = new Set<string>();
  if (doc.bgPhotoAssetId) ids.add(doc.bgPhotoAssetId);
  for (const layer of doc.layers) {
    if (layer.assetId) ids.add(layer.assetId);
  }
  await Promise.all([...ids].map((id) => registry.ensureDecoded(id)));
}

export async function loadActiveOrLatestIconProject(
  registry: IconAssetRegistry,
): Promise<IconProjectRecord | null> {
  const activeId = readStorage(ACTIVE_ICON_PROJECT_KEY);
  if (activeId) {
    const exact = await loadIconProjectFromDb(activeId);
    if (exact) {
      await hydrateDocumentAssets(exact.document, registry);
      return exact;
    }
  }
  const all = await listIconProjectsFromDb();
  const latest = all[0] ?? null;
  if (latest) {
    await hydrateDocumentAssets(latest.document, registry);
    writeStorage(ACTIVE_ICON_PROJECT_KEY, latest.id);
  }
  return latest;
}

export async function deleteIconProjectFromDb(
  projectId: string,
  keepAssetIds: Iterable<string> = [],
): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openStudioDb();
    // 1. Delete project
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(ICON_PROJECTS_STORE_NAME, 'readwrite');
      tx.objectStore(ICON_PROJECTS_STORE_NAME).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Ошибка удаления проекта'));
    });

    // 2. Garbage-collect truly orphaned blobs from icon_assets
    const remaining = await new Promise<IconProjectRecord[]>((resolve, reject) => {
      const tx = db!.transaction(ICON_PROJECTS_STORE_NAME, 'readonly');
      const req = tx.objectStore(ICON_PROJECTS_STORE_NAME).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });

    const referenced = new Set<string>(keepAssetIds);
    for (const proj of remaining) {
      if (proj?.document) {
        for (const id of collectDocumentAssetIds(sanitizeIconDocument(proj.document))) {
          referenced.add(id);
        }
      }
    }

    const allAssetKeys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = db!.transaction(ICON_ASSETS_STORE_NAME, 'readonly');
      const req = tx.objectStore(ICON_ASSETS_STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });

    const orphaned = allAssetKeys.filter((k) => typeof k === 'string' && !referenced.has(k));
    if (orphaned.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(ICON_ASSETS_STORE_NAME, 'readwrite');
        const store = tx.objectStore(ICON_ASSETS_STORE_NAME);
        for (const key of orphaned) {
          store.delete(key);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  } finally {
    db?.close();
  }
}

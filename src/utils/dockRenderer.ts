import type {
  DockBarBgMode,
  DockBarStyleSettings,
  DockBgPresetId,
  DockGlassMode,
  DockIconBgMode,
  DockIconStyleSettings,
  DockPanelPresetId,
  DockSettings,
  IconOverlayBlend,
  IconOverlayFit,
  IconOverlayStyle,
  IconPlateMode,
  IconPlatePresetId,
  IconShape,
  LiveGradientStyleId,
} from '../types/studio';
import { adjustHexColor, clamp, hexToRgb, renderLiveGradient } from './color';
import { applyLiquidGlassRefraction } from './coverRenderer';
import {
  DEFAULT_ICON_SETTINGS,
  ICON_BLEND_OPTIONS,
  ICON_PLATE_PRESETS,
  ICON_SHAPE_OPTIONS,
  ICON_STYLE_OPTIONS,
  MAX_ICON_SIZE,
  MIN_ICON_SIZE,
  clampIconSize,
  createIconBackdropCanvas,
  drawIconOverlayLayer,
  drawIconPlateLayer,
  drawIconRimGloss,
  traceIconShapePath,
} from './iconRenderer';
import { LIVE_GRADIENT_PRESETS } from './presets';

export const DOCK_CANVAS_W = 1024;
export const DOCK_CANVAS_H = 318;
export const DOCK_CAPSULE_X = 33;
export const DOCK_CAPSULE_Y = 51;
export const DOCK_CAPSULE_W = 958;
export const DOCK_CAPSULE_H = 224;
export const DOCK_CAPSULE_RADIUS = 78;

export const DOCK_ICON_SIZE = 500;
// The radius preset is defined against the historical 192 px icon size.
// Keep that reference so the visual corner ratio scales consistently at 500 px.
export const DOCK_ICON_RADIUS = 47;
export const DOCK_ICON_RADIUS_REFERENCE_SIZE = 192;

export const DEFAULT_DOCK_ICON_STYLE: DockIconStyleSettings = {
  shape: 'ios',
  padding: 0,
  bgMode: 'glass',
  backgroundOpacity: DEFAULT_ICON_SETTINGS.backgroundOpacity,
  solidColor: DEFAULT_ICON_SETTINGS.solidColor,
  solidDepth: DEFAULT_ICON_SETTINGS.solidDepth,
  referenceGradient: {
    style: DEFAULT_ICON_SETTINGS.referenceGradient.style,
    colors: [...DEFAULT_ICON_SETTINGS.referenceGradient.colors] as [string, string, string],
    softness: DEFAULT_ICON_SETTINGS.referenceGradient.softness,
    intensity: DEFAULT_ICON_SETTINGS.referenceGradient.intensity,
  },
  bgPhotoZoom: DEFAULT_ICON_SETTINGS.bgPhotoZoom,
  bgPhotoX: DEFAULT_ICON_SETTINGS.bgPhotoX,
  bgPhotoY: DEFAULT_ICON_SETTINGS.bgPhotoY,
  bgPhotoBlur: DEFAULT_ICON_SETTINGS.bgPhotoBlur,
  bgPhotoBrightness: DEFAULT_ICON_SETTINGS.bgPhotoBrightness,
  plateEnabled: false,
  platePreset: 'borderAlt',
  plateMode: 'background',
  plateOpacity: 100,
  plateScale: 100,
  plateBlur: 0,
  plateMatchShape: true,
  plateTintEnabled: false,
  plateTintColor: '#ffffff',
  customPlateUrl: null,
  rimGloss: 0,
  showLiquidGlass: false,
  glassEdge: DEFAULT_ICON_SETTINGS.glassEdge,
  glassWave: DEFAULT_ICON_SETTINGS.glassWave,
  overlayScale: DEFAULT_ICON_SETTINGS.overlayScale,
  overlayX: DEFAULT_ICON_SETTINGS.overlayX,
  overlayY: DEFAULT_ICON_SETTINGS.overlayY,
  overlayRotation: DEFAULT_ICON_SETTINGS.overlayRotation,
  overlayOpacity: DEFAULT_ICON_SETTINGS.overlayOpacity,
  overlayShadow: DEFAULT_ICON_SETTINGS.overlayShadow,
  overlayTintEnabled: DEFAULT_ICON_SETTINGS.overlayTintEnabled,
  overlayTintColor: DEFAULT_ICON_SETTINGS.overlayTintColor,
  overlayBlend: DEFAULT_ICON_SETTINGS.overlayBlend,
  overlayFit: DEFAULT_ICON_SETTINGS.overlayFit,
  overlayStyle: DEFAULT_ICON_SETTINGS.overlayStyle,
  overlayStyleDepth: DEFAULT_ICON_SETTINGS.overlayStyleDepth,
  overlayStyleGloss: DEFAULT_ICON_SETTINGS.overlayStyleGloss,
  overlayStyleLight: DEFAULT_ICON_SETTINGS.overlayStyleLight,
  clipOverlayToMask: DEFAULT_ICON_SETTINGS.clipOverlayToMask,
};

export const DOCK_LIQUID_PRESET: Partial<DockSettings> = {
  mode: 'liquid',
  density: 16,
  blur: 2,
  colorHex: '#ffffff',
  highlight: 90,
  borderWidth: 2,
};

export const DOCK_BLUR_PRESET: Partial<DockSettings> = {
  mode: 'blur',
  density: 42,
  blur: 32,
  colorHex: '#e8eef5',
  highlight: 25,
  borderWidth: 1.5,
};

export interface DockPanelPreset {
  id: DockPanelPresetId;
  label: string;
  sub: string;
  src: string;
  box: { x: number; y: number; w: number; h: number; r: number };
}

export const DOCK_PANEL_PRESETS: DockPanelPreset[] = [
  { id: 'crystal', label: 'Кристалл', sub: 'Чистое стекло и светлая кромка', src: '', box: { x: DOCK_CAPSULE_X, y: DOCK_CAPSULE_Y, w: DOCK_CAPSULE_W, h: DOCK_CAPSULE_H, r: DOCK_CAPSULE_RADIUS } },
  { id: 'silverRim', label: 'Серебряный борт', sub: 'Металлическая окантовка', src: '', box: { x: DOCK_CAPSULE_X, y: DOCK_CAPSULE_Y, w: DOCK_CAPSULE_W, h: DOCK_CAPSULE_H, r: DOCK_CAPSULE_RADIUS } },
  { id: 'smokyAcrylic', label: 'Дымчатый акрил', sub: 'Полупрозрачный графит', src: '', box: { x: DOCK_CAPSULE_X, y: DOCK_CAPSULE_Y, w: DOCK_CAPSULE_W, h: DOCK_CAPSULE_H, r: DOCK_CAPSULE_RADIUS } },
  { id: 'midnight', label: 'Полночь', sub: 'Глубокий чёрный глянец', src: '', box: { x: DOCK_CAPSULE_X, y: DOCK_CAPSULE_Y, w: DOCK_CAPSULE_W, h: DOCK_CAPSULE_H, r: DOCK_CAPSULE_RADIUS } },
  { id: 'pearl', label: 'Жемчуг', sub: 'Светлый перламутр', src: '', box: { x: DOCK_CAPSULE_X, y: DOCK_CAPSULE_Y, w: DOCK_CAPSULE_W, h: DOCK_CAPSULE_H, r: DOCK_CAPSULE_RADIUS } },
  { id: 'neon', label: 'Неон', sub: 'Цветной световой кант', src: '', box: { x: DOCK_CAPSULE_X, y: DOCK_CAPSULE_Y, w: DOCK_CAPSULE_W, h: DOCK_CAPSULE_H, r: DOCK_CAPSULE_RADIUS } },
  { id: 'aurora', label: 'Аврора', sub: 'Переливчатое стекло', src: '', box: { x: DOCK_CAPSULE_X, y: DOCK_CAPSULE_Y, w: DOCK_CAPSULE_W, h: DOCK_CAPSULE_H, r: DOCK_CAPSULE_RADIUS } },
  { id: 'titanium', label: 'Титан', sub: 'Холодный металлический объём', src: '', box: { x: DOCK_CAPSULE_X, y: DOCK_CAPSULE_Y, w: DOCK_CAPSULE_W, h: DOCK_CAPSULE_H, r: DOCK_CAPSULE_RADIUS } },
];

export const DOCK_CAPSULE_RADIUS_PRESETS: { radius: number; label: string }[] = [
  { radius: 78, label: 'Капсула' },
  { radius: 112, label: 'Таблетка' },
  { radius: 44, label: 'Мягкий' },
  { radius: 20, label: 'Строгий' },
  { radius: 0, label: 'Квадрат' },
];

export const DEFAULT_DOCK_BAR_STYLE: DockBarStyleSettings = {
  bgMode: 'glass',
  panelId: 'crystal',
  panelOpacity: 100,
  panelTintEnabled: false,
  panelTintColor: '#ffffff',
  panelExtraBorder: false,
  capsuleRadius: DOCK_CAPSULE_RADIUS,
  rimGloss: 0,
  solidColor: '#1b1c1f',
  solidDepth: true,
  referenceGradient: {
    style: DEFAULT_ICON_SETTINGS.referenceGradient.style,
    colors: [...DEFAULT_ICON_SETTINGS.referenceGradient.colors] as [string, string, string],
    softness: DEFAULT_ICON_SETTINGS.referenceGradient.softness,
    intensity: DEFAULT_ICON_SETTINGS.referenceGradient.intensity,
  },
  bgPhotoZoom: 100,
  bgPhotoX: 0,
  bgPhotoY: 0,
  bgPhotoBlur: 0,
  bgPhotoBrightness: 100,
  showLiquidGlass: false,
  glassEdge: 42,
  glassWave: 18,
};

export const DEFAULT_DOCK_SETTINGS: DockSettings = {
  mode: 'liquid',
  density: 18,
  blur: 3,
  colorHex: '#ffffff',
  highlight: 88,
  borderWidth: 2,
  iconSize: DOCK_ICON_SIZE,
  bgPreset: 'neon',
  barStyle: {
    ...DEFAULT_DOCK_BAR_STYLE,
    referenceGradient: {
      ...DEFAULT_DOCK_BAR_STYLE.referenceGradient,
      colors: [...DEFAULT_DOCK_BAR_STYLE.referenceGradient.colors] as [string, string, string],
    },
  },
  iconStyle: {
    ...DEFAULT_DOCK_ICON_STYLE,
    referenceGradient: {
      ...DEFAULT_DOCK_ICON_STYLE.referenceGradient,
      colors: [...DEFAULT_DOCK_ICON_STYLE.referenceGradient.colors] as [string, string, string],
    },
  },
};

export function getDockIconRadius(iconSize: number): number {
  const clamped = clampIconSize(iconSize);
  return Math.round(clamped * (DOCK_ICON_RADIUS / DOCK_ICON_RADIUS_REFERENCE_SIZE));
}

export interface DockWallpaperPreset {
  id: Exclude<DockBgPresetId, 'custom'>;
  label: string;
  backgroundCss: string;
}

export const DOCK_WALLPAPER_PRESETS: DockWallpaperPreset[] = [
  {
    id: 'ios26',
    label: 'iOS 26',
    backgroundCss: 'radial-gradient(circle at 25% 25%, #00f2fe, #4facfe 45%, #f093fb 80%, #1a1a2e)',
  },
  {
    id: 'neon',
    label: 'Неон',
    backgroundCss: 'radial-gradient(circle at 75% 40%, #ff0844, #ffb199 35%, #2b5876 70%, #090a0f)',
  },
  {
    id: 'ocean',
    label: 'Океан',
    backgroundCss: 'linear-gradient(160deg, #0093E9 0%, #80D0C7 100%)',
  },
  {
    id: 'black',
    label: 'Чёрный',
    backgroundCss: '#000000',
  },
  {
    id: 'checker',
    label: 'Сетка',
    backgroundCss: 'repeating-conic-gradient(#444 0% 25%, #222 0% 50%) 50% / 12px 12px',
  },
];

export const DOCK_GLASS_TINTS = [
  { name: 'Чистый белый', hex: '#ffffff' },
  { name: 'Дымка', hex: '#e8eef5' },
  { name: 'Небесный лёд', hex: '#cce7ff' },
  { name: 'Лавандовый', hex: '#ece0ff' },
  { name: 'Тёмный графит', hex: '#1c1f26' },
  { name: 'Полночный синий', hex: '#0f172a' },
];

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const VALID_SHAPES = new Set<IconShape>(ICON_SHAPE_OPTIONS.map((o) => o.id));
const VALID_BG_MODES = new Set<DockIconBgMode>(['glass', 'live', 'solid', 'photo', 'plate']);
const VALID_PLATE_PRESETS = new Set<IconPlatePresetId>(['borderAlt', 'border', 'both', 'dark', 'glass', 'custom']);
const VALID_FITS = new Set<IconOverlayFit>(['auto', 'contain', 'compact', 'cover', 'stretch', 'manual']);
const VALID_STYLES = new Set<IconOverlayStyle>(ICON_STYLE_OPTIONS.map((o) => o.id));
const VALID_BLENDS = new Set<IconOverlayBlend>(ICON_BLEND_OPTIONS.map((o) => o.id as IconOverlayBlend));
const VALID_GRAD_STYLES = new Set<LiveGradientStyleId>(LIVE_GRADIENT_PRESETS.map((p) => p.id));

function clampInt(v: unknown, min: number, max: number, fb: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(Math.round(n), min, max) : fb;
}

export function sanitizeDockIconStyle(raw: unknown): DockIconStyleSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_DOCK_ICON_STYLE,
      referenceGradient: {
        ...DEFAULT_DOCK_ICON_STYLE.referenceGradient,
        colors: [...DEFAULT_DOCK_ICON_STYLE.referenceGradient.colors] as [string, string, string],
      },
    };
  }
  const obj = raw as Record<string, unknown>;
  const rgRaw =
    obj.referenceGradient && typeof obj.referenceGradient === 'object' && !Array.isArray(obj.referenceGradient)
      ? (obj.referenceGradient as Record<string, unknown>)
      : {};
  const rgStyle =
    typeof rgRaw.style === 'string' && VALID_GRAD_STYLES.has(rgRaw.style as LiveGradientStyleId)
      ? (rgRaw.style as LiveGradientStyleId)
      : DEFAULT_DOCK_ICON_STYLE.referenceGradient.style;
  const rawColors = Array.isArray(rgRaw.colors) ? rgRaw.colors : [];
  const colors: [string, string, string] = [
    typeof rawColors[0] === 'string' && HEX_COLOR_RE.test(rawColors[0])
      ? rawColors[0]
      : DEFAULT_DOCK_ICON_STYLE.referenceGradient.colors[0],
    typeof rawColors[1] === 'string' && HEX_COLOR_RE.test(rawColors[1])
      ? rawColors[1]
      : DEFAULT_DOCK_ICON_STYLE.referenceGradient.colors[1],
    typeof rawColors[2] === 'string' && HEX_COLOR_RE.test(rawColors[2])
      ? rawColors[2]
      : DEFAULT_DOCK_ICON_STYLE.referenceGradient.colors[2],
  ];

  return {
    shape:
      typeof obj.shape === 'string' && VALID_SHAPES.has(obj.shape as IconShape)
        ? (obj.shape as IconShape)
        : DEFAULT_DOCK_ICON_STYLE.shape,
    padding: clampInt(obj.padding, 0, 16, DEFAULT_DOCK_ICON_STYLE.padding),
    bgMode:
      typeof obj.bgMode === 'string' && VALID_BG_MODES.has(obj.bgMode as DockIconBgMode)
        ? (obj.bgMode as DockIconBgMode)
        : DEFAULT_DOCK_ICON_STYLE.bgMode,
    backgroundOpacity: clampInt(obj.backgroundOpacity, 0, 100, DEFAULT_DOCK_ICON_STYLE.backgroundOpacity),
    solidColor:
      typeof obj.solidColor === 'string' && HEX_COLOR_RE.test(obj.solidColor)
        ? obj.solidColor
        : DEFAULT_DOCK_ICON_STYLE.solidColor,
    solidDepth:
      typeof obj.solidDepth === 'boolean' ? obj.solidDepth : DEFAULT_DOCK_ICON_STYLE.solidDepth,
    referenceGradient: {
      style: rgStyle,
      colors,
      softness: clampInt(rgRaw.softness, 20, 100, DEFAULT_DOCK_ICON_STYLE.referenceGradient.softness),
      intensity: clampInt(rgRaw.intensity, 50, 150, DEFAULT_DOCK_ICON_STYLE.referenceGradient.intensity),
    },
    bgPhotoZoom: clampInt(obj.bgPhotoZoom, 100, 280, DEFAULT_DOCK_ICON_STYLE.bgPhotoZoom),
    bgPhotoX: clampInt(obj.bgPhotoX, -100, 100, DEFAULT_DOCK_ICON_STYLE.bgPhotoX),
    bgPhotoY: clampInt(obj.bgPhotoY, -100, 100, DEFAULT_DOCK_ICON_STYLE.bgPhotoY),
    bgPhotoBlur: clampInt(obj.bgPhotoBlur, 0, 24, DEFAULT_DOCK_ICON_STYLE.bgPhotoBlur),
    bgPhotoBrightness: clampInt(obj.bgPhotoBrightness, 40, 160, DEFAULT_DOCK_ICON_STYLE.bgPhotoBrightness),
    plateEnabled:
      typeof obj.plateEnabled === 'boolean'
        ? obj.plateEnabled
        : DEFAULT_DOCK_ICON_STYLE.plateEnabled,
    platePreset:
      typeof obj.platePreset === 'string' && VALID_PLATE_PRESETS.has(obj.platePreset as IconPlatePresetId)
        ? (obj.platePreset as IconPlatePresetId)
        : DEFAULT_DOCK_ICON_STYLE.platePreset,
    plateMode: obj.plateMode === 'frame' ? 'frame' : 'background',
    plateOpacity: clampInt(obj.plateOpacity, 10, 150, DEFAULT_DOCK_ICON_STYLE.plateOpacity),
    plateScale: clampInt(obj.plateScale, 80, 115, DEFAULT_DOCK_ICON_STYLE.plateScale),
    plateBlur: clampInt(obj.plateBlur, 0, 20, DEFAULT_DOCK_ICON_STYLE.plateBlur),
    plateMatchShape:
      typeof obj.plateMatchShape === 'boolean'
        ? obj.plateMatchShape
        : DEFAULT_DOCK_ICON_STYLE.plateMatchShape,
    plateTintEnabled:
      typeof obj.plateTintEnabled === 'boolean'
        ? obj.plateTintEnabled
        : DEFAULT_DOCK_ICON_STYLE.plateTintEnabled,
    plateTintColor:
      typeof obj.plateTintColor === 'string' && HEX_COLOR_RE.test(obj.plateTintColor)
        ? obj.plateTintColor
        : DEFAULT_DOCK_ICON_STYLE.plateTintColor,
    customPlateUrl: typeof obj.customPlateUrl === 'string' ? obj.customPlateUrl : null,
    rimGloss: clampInt(obj.rimGloss, 0, 100, DEFAULT_DOCK_ICON_STYLE.rimGloss),
    showLiquidGlass:
      typeof obj.showLiquidGlass === 'boolean'
        ? obj.showLiquidGlass
        : DEFAULT_DOCK_ICON_STYLE.showLiquidGlass,
    glassEdge: clampInt(obj.glassEdge, 0, 100, DEFAULT_DOCK_ICON_STYLE.glassEdge),
    glassWave: clampInt(obj.glassWave, 0, 100, DEFAULT_DOCK_ICON_STYLE.glassWave),
    overlayScale: clampInt(obj.overlayScale, 10, 250, DEFAULT_DOCK_ICON_STYLE.overlayScale),
    overlayX: clampInt(obj.overlayX, -100, 100, DEFAULT_DOCK_ICON_STYLE.overlayX),
    overlayY: clampInt(obj.overlayY, -100, 100, DEFAULT_DOCK_ICON_STYLE.overlayY),
    overlayRotation: clampInt(obj.overlayRotation, -180, 180, DEFAULT_DOCK_ICON_STYLE.overlayRotation),
    overlayOpacity: clampInt(obj.overlayOpacity, 10, 100, DEFAULT_DOCK_ICON_STYLE.overlayOpacity),
    overlayShadow: clampInt(obj.overlayShadow, 0, 100, DEFAULT_DOCK_ICON_STYLE.overlayShadow),
    overlayTintEnabled:
      typeof obj.overlayTintEnabled === 'boolean'
        ? obj.overlayTintEnabled
        : DEFAULT_DOCK_ICON_STYLE.overlayTintEnabled,
    overlayTintColor:
      typeof obj.overlayTintColor === 'string' && HEX_COLOR_RE.test(obj.overlayTintColor)
        ? obj.overlayTintColor
        : DEFAULT_DOCK_ICON_STYLE.overlayTintColor,
    overlayBlend:
      typeof obj.overlayBlend === 'string' && VALID_BLENDS.has(obj.overlayBlend as IconOverlayBlend)
        ? (obj.overlayBlend as IconOverlayBlend)
        : DEFAULT_DOCK_ICON_STYLE.overlayBlend,
    overlayFit:
      typeof obj.overlayFit === 'string' && VALID_FITS.has(obj.overlayFit as IconOverlayFit)
        ? (obj.overlayFit as IconOverlayFit)
        : DEFAULT_DOCK_ICON_STYLE.overlayFit,
    overlayStyle:
      typeof obj.overlayStyle === 'string' && VALID_STYLES.has(obj.overlayStyle as IconOverlayStyle)
        ? (obj.overlayStyle as IconOverlayStyle)
        : DEFAULT_DOCK_ICON_STYLE.overlayStyle,
    overlayStyleDepth: clampInt(obj.overlayStyleDepth, 10, 100, DEFAULT_DOCK_ICON_STYLE.overlayStyleDepth),
    overlayStyleGloss: clampInt(obj.overlayStyleGloss, 0, 100, DEFAULT_DOCK_ICON_STYLE.overlayStyleGloss),
    overlayStyleLight: clampInt(obj.overlayStyleLight, 0, 360, DEFAULT_DOCK_ICON_STYLE.overlayStyleLight),
    clipOverlayToMask:
      typeof obj.clipOverlayToMask === 'boolean'
        ? obj.clipOverlayToMask
        : DEFAULT_DOCK_ICON_STYLE.clipOverlayToMask,
  };
}

const VALID_BAR_BG_MODES = new Set<DockBarBgMode>(['glass', 'panel', 'live', 'solid', 'photo']);
const VALID_PANEL_IDS = new Set<DockPanelPresetId>(DOCK_PANEL_PRESETS.map((p) => p.id));

export function sanitizeDockBarStyle(raw: unknown): DockBarStyleSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_DOCK_BAR_STYLE,
      referenceGradient: {
        ...DEFAULT_DOCK_BAR_STYLE.referenceGradient,
        colors: [...DEFAULT_DOCK_BAR_STYLE.referenceGradient.colors] as [string, string, string],
      },
    };
  }
  const obj = raw as Record<string, unknown>;
  const rgRaw =
    obj.referenceGradient && typeof obj.referenceGradient === 'object' && !Array.isArray(obj.referenceGradient)
      ? (obj.referenceGradient as Record<string, unknown>)
      : {};
  const rgStyle =
    typeof rgRaw.style === 'string' && VALID_GRAD_STYLES.has(rgRaw.style as LiveGradientStyleId)
      ? (rgRaw.style as LiveGradientStyleId)
      : DEFAULT_DOCK_BAR_STYLE.referenceGradient.style;
  const rawColors = Array.isArray(rgRaw.colors) ? rgRaw.colors : [];
  const colors: [string, string, string] = [
    typeof rawColors[0] === 'string' && HEX_COLOR_RE.test(rawColors[0])
      ? rawColors[0]
      : DEFAULT_DOCK_BAR_STYLE.referenceGradient.colors[0],
    typeof rawColors[1] === 'string' && HEX_COLOR_RE.test(rawColors[1])
      ? rawColors[1]
      : DEFAULT_DOCK_BAR_STYLE.referenceGradient.colors[1],
    typeof rawColors[2] === 'string' && HEX_COLOR_RE.test(rawColors[2])
      ? rawColors[2]
      : DEFAULT_DOCK_BAR_STYLE.referenceGradient.colors[2],
  ];

  return {
    bgMode:
      typeof obj.bgMode === 'string' && VALID_BAR_BG_MODES.has(obj.bgMode as DockBarBgMode)
        ? (obj.bgMode as DockBarBgMode)
        : DEFAULT_DOCK_BAR_STYLE.bgMode,
    panelId:
      typeof obj.panelId === 'string' && VALID_PANEL_IDS.has(obj.panelId as DockPanelPresetId)
        ? (obj.panelId as DockPanelPresetId)
        : DEFAULT_DOCK_BAR_STYLE.panelId,
    panelOpacity: clampInt(obj.panelOpacity, 30, 200, DEFAULT_DOCK_BAR_STYLE.panelOpacity),
    panelTintEnabled:
      typeof obj.panelTintEnabled === 'boolean'
        ? obj.panelTintEnabled
        : DEFAULT_DOCK_BAR_STYLE.panelTintEnabled,
    panelTintColor:
      typeof obj.panelTintColor === 'string' && HEX_COLOR_RE.test(obj.panelTintColor)
        ? obj.panelTintColor
        : DEFAULT_DOCK_BAR_STYLE.panelTintColor,
    panelExtraBorder:
      typeof obj.panelExtraBorder === 'boolean'
        ? obj.panelExtraBorder
        : DEFAULT_DOCK_BAR_STYLE.panelExtraBorder,
    capsuleRadius: clampInt(obj.capsuleRadius, 0, 112, DEFAULT_DOCK_BAR_STYLE.capsuleRadius),
    rimGloss: clampInt(obj.rimGloss, 0, 100, DEFAULT_DOCK_BAR_STYLE.rimGloss),
    solidColor:
      typeof obj.solidColor === 'string' && HEX_COLOR_RE.test(obj.solidColor)
        ? obj.solidColor
        : DEFAULT_DOCK_BAR_STYLE.solidColor,
    solidDepth:
      typeof obj.solidDepth === 'boolean' ? obj.solidDepth : DEFAULT_DOCK_BAR_STYLE.solidDepth,
    referenceGradient: {
      style: rgStyle,
      colors,
      softness: clampInt(rgRaw.softness, 20, 100, DEFAULT_DOCK_BAR_STYLE.referenceGradient.softness),
      intensity: clampInt(rgRaw.intensity, 50, 150, DEFAULT_DOCK_BAR_STYLE.referenceGradient.intensity),
    },
    bgPhotoZoom: clampInt(obj.bgPhotoZoom, 100, 280, DEFAULT_DOCK_BAR_STYLE.bgPhotoZoom),
    bgPhotoX: clampInt(obj.bgPhotoX, -100, 100, DEFAULT_DOCK_BAR_STYLE.bgPhotoX),
    bgPhotoY: clampInt(obj.bgPhotoY, -100, 100, DEFAULT_DOCK_BAR_STYLE.bgPhotoY),
    bgPhotoBlur: clampInt(obj.bgPhotoBlur, 0, 24, DEFAULT_DOCK_BAR_STYLE.bgPhotoBlur),
    bgPhotoBrightness: clampInt(obj.bgPhotoBrightness, 40, 160, DEFAULT_DOCK_BAR_STYLE.bgPhotoBrightness),
    showLiquidGlass:
      typeof obj.showLiquidGlass === 'boolean'
        ? obj.showLiquidGlass
        : DEFAULT_DOCK_BAR_STYLE.showLiquidGlass,
    glassEdge: clampInt(obj.glassEdge, 0, 100, DEFAULT_DOCK_BAR_STYLE.glassEdge),
    glassWave: clampInt(obj.glassWave, 0, 100, DEFAULT_DOCK_BAR_STYLE.glassWave),
  };
}

export function sanitizeDockSettings(raw: unknown): DockSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_DOCK_SETTINGS,
      barStyle: sanitizeDockBarStyle(null),
      iconStyle: sanitizeDockIconStyle(null),
    };
  }
  const obj = raw as Record<string, unknown>;
  const mode: DockGlassMode = obj.mode === 'blur' ? 'blur' : 'liquid';
  const allowedBgs: DockBgPresetId[] = ['ios26', 'neon', 'ocean', 'black', 'checker', 'custom'];
  const bgPreset: DockBgPresetId =
    typeof obj.bgPreset === 'string' && allowedBgs.includes(obj.bgPreset as DockBgPresetId)
      ? (obj.bgPreset as DockBgPresetId)
      : DEFAULT_DOCK_SETTINGS.bgPreset;

  const iconSizeRaw = Number(obj.iconSize);
  const iconSize = Number.isFinite(iconSizeRaw)
    ? clamp(Math.round(iconSizeRaw), MIN_ICON_SIZE, MAX_ICON_SIZE)
    : DEFAULT_DOCK_SETTINGS.iconSize;

  const borderRaw = Number(obj.borderWidth);
  const borderWidth = Number.isFinite(borderRaw)
    ? clamp(Math.round(borderRaw * 2) / 2, 0, 8)
    : DEFAULT_DOCK_SETTINGS.borderWidth;

  return {
    mode,
    density: clampInt(obj.density, 0, 100, DEFAULT_DOCK_SETTINGS.density),
    blur: clampInt(obj.blur, 0, 45, DEFAULT_DOCK_SETTINGS.blur),
    colorHex:
      typeof obj.colorHex === 'string' && HEX_COLOR_RE.test(obj.colorHex)
        ? obj.colorHex
        : DEFAULT_DOCK_SETTINGS.colorHex,
    highlight: clampInt(obj.highlight, 0, 100, DEFAULT_DOCK_SETTINGS.highlight),
    borderWidth,
    iconSize,
    bgPreset,
    barStyle: sanitizeDockBarStyle(obj.barStyle),
    iconStyle: sanitizeDockIconStyle(obj.iconStyle),
  };
}

export interface DockGlassCssVars {
  '--glass-bg': string;
  '--glass-blur': string;
  '--glass-saturate': string;
  '--lens-top': string;
  '--lens-bot': string;
  '--rim-top': string;
  '--rim-bottom': string;
  '--border-hi': string;
}

export function computeDockGlassVars(settings: DockSettings): DockGlassCssVars {
  const t = clamp(settings.density / 100, 0, 1);
  const rgb = hexToRgb(settings.colorHex);
  const hi = clamp(settings.highlight / 100, 0, 1);

  const bgAlpha = 0.04 + Math.pow(t, 1.2) * 0.81;
  const saturatePct = settings.mode === 'liquid' ? 185 : 140;

  return {
    '--glass-bg': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${bgAlpha.toFixed(3)})`,
    '--glass-blur': `${clamp(settings.blur, 0, 45)}px`,
    '--glass-saturate': `${saturatePct}%`,
    '--lens-top': (hi * 0.56).toFixed(2),
    '--lens-bot': (hi * 0.3).toFixed(2),
    '--rim-top': (hi * 0.96).toFixed(2),
    '--rim-bottom': (hi * 0.6).toFixed(2),
    '--border-hi': (0.25 + hi * 0.72).toFixed(2),
  };
}

export function getDockExportFilename(type: 'dock' | 'icon', settings: DockSettings): string {
  const iconSize = clampIconSize(settings.iconSize ?? DOCK_ICON_SIZE);
  if (type === 'dock') {
    const barStyle = settings.barStyle ?? DEFAULT_DOCK_BAR_STYLE;
    if (barStyle.bgMode === 'panel') {
      return `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-panel-${barStyle.panelId}.png`;
    }
    if (barStyle.bgMode !== 'glass') {
      return `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-${barStyle.bgMode}-r${barStyle.capsuleRadius}.png`;
    }
    return `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-${settings.mode}-${settings.density}p-${settings.blur}b.png`;
  }
  const style = settings.iconStyle ?? DEFAULT_DOCK_ICON_STYLE;
  const styleTag =
    style.bgMode === 'glass'
      ? `${settings.mode}-${settings.density}p-${settings.blur}b`
      : `${style.bgMode}-${style.shape}`;
  return `icon-${iconSize}x${iconSize}-${styleTag}.png`;
}

function traceDockRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function strokeInnerGlassBorder(
  ctx: CanvasRenderingContext2D,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  rimWidth: number,
  hi: number,
  tracePath: (x: number, y: number, w: number, h: number) => void
): void {
  if (rimWidth <= 0) return;
  const inset = rimWidth / 2;
  ctx.save();
  ctx.lineWidth = rimWidth;
  const gradBorder = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
  gradBorder.addColorStop(0, `rgba(255, 255, 255, ${Math.min(1, 0.25 + hi * 0.72).toFixed(3)})`);
  gradBorder.addColorStop(0.5, `rgba(255, 255, 255, ${(0.08 + hi * 0.16).toFixed(3)})`);
  gradBorder.addColorStop(1, `rgba(255, 255, 255, ${Math.min(1, 0.18 + hi * 0.62).toFixed(3)})`);
  ctx.strokeStyle = gradBorder;
  tracePath(boxX + inset, boxY + inset, Math.max(2, boxW - rimWidth), Math.max(2, boxH - rimWidth));
  ctx.stroke();
  ctx.restore();
}

export function renderDockIconCanvas(params: {
  ctx: CanvasRenderingContext2D;
  size: number;
  settings: DockSettings;
  bgPhotoImg?: HTMLImageElement | null;
  overlayImg?: HTMLImageElement | null;
  highQuality?: boolean;
  previewScale?: number;
  glassBackdropRenderedByCss?: boolean;
}): void {
  const {
    ctx,
    size,
    settings,
    bgPhotoImg = null,
    overlayImg = null,
    highQuality = true,
    previewScale = 1,
    glassBackdropRenderedByCss = false,
  } = params;
  const fullSize = clampIconSize(size);
  const iconStyle = settings.iconStyle ?? DEFAULT_DOCK_ICON_STYLE;
  const padPx = Math.round((fullSize * iconStyle.padding) / 100);
  const innerSize = Math.max(20, fullSize - padPx * 2);

  const safeScale = Math.max(0.2, previewScale);
  const rawBorder = clamp(
    Number.isFinite(settings.borderWidth) ? settings.borderWidth : DEFAULT_DOCK_SETTINGS.borderWidth,
    0,
    8
  );
  const rimWidth = rawBorder / safeScale;
  const hi = clamp(settings.highlight / 100, 0, 1);

  ctx.save();
  ctx.clearRect(0, 0, fullSize, fullSize);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  traceIconShapePath(ctx, iconStyle.shape, padPx, padPx, innerSize, innerSize);
  ctx.clip();

  if (iconStyle.bgMode === 'glass') {
    if (!glassBackdropRenderedByCss) {
      const t = clamp(settings.density / 100, 0, 1);
      const rgb = hexToRgb(settings.colorHex);
      const bgAlpha = 0.04 + Math.pow(t, 1.2) * 0.81;
      ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${bgAlpha.toFixed(3)})`;
      ctx.fillRect(padPx, padPx, innerSize, innerSize);
    }

    if (hi > 0) {
      const gradTop = ctx.createLinearGradient(padPx, padPx, padPx, padPx + innerSize * 0.55);
      gradTop.addColorStop(0, `rgba(255, 255, 255, ${(hi * 0.56).toFixed(3)})`);
      gradTop.addColorStop(0.35, `rgba(255, 255, 255, ${(hi * 0.12).toFixed(3)})`);
      gradTop.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gradTop;
      ctx.fillRect(padPx, padPx, innerSize, innerSize * 0.55);

      const gradBot = ctx.createLinearGradient(padPx, padPx + innerSize, padPx, padPx + innerSize * 0.72);
      gradBot.addColorStop(0, `rgba(255, 255, 255, ${(hi * 0.3).toFixed(3)})`);
      gradBot.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gradBot;
      ctx.fillRect(padPx, padPx + innerSize * 0.72, innerSize, innerSize * 0.28);
    }
  } else {
    const bgCanvas = createIconBackdropCanvas(innerSize, iconStyle, bgPhotoImg, highQuality);
    if (bgCanvas) {
      ctx.globalAlpha = clamp(iconStyle.backgroundOpacity ?? 100, 0, 100) / 100;
      ctx.drawImage(bgCanvas, padPx, padPx, innerSize, innerSize);
      ctx.globalAlpha = 1;
    }
  }

  if (iconStyle.plateEnabled && iconStyle.plateMode === 'frame') {
    ctx.save();
    ctx.translate(padPx, padPx);
    drawIconPlateLayer(ctx, innerSize, iconStyle);
    ctx.restore();
  }

  drawIconRimGloss(ctx, fullSize, padPx, innerSize, iconStyle.shape, iconStyle.rimGloss);

  if (iconStyle.clipOverlayToMask) {
    drawIconOverlayLayer(ctx, fullSize, innerSize, iconStyle, overlayImg, highQuality);
  }

  strokeInnerGlassBorder(
    ctx,
    padPx,
    padPx,
    innerSize,
    innerSize,
    rimWidth,
    hi,
    (x, y, w, h) => traceIconShapePath(ctx, iconStyle.shape, x, y, w, h)
  );

  ctx.restore();

  if (!iconStyle.clipOverlayToMask) {
    drawIconOverlayLayer(ctx, fullSize, innerSize, iconStyle, overlayImg, highQuality);
  }
  ctx.restore();
}

const dockPanelImageCache = new Map<DockPanelPresetId, HTMLImageElement>();
const dockPanelPromiseCache = new Map<DockPanelPresetId, Promise<HTMLImageElement | null>>();

export function getCachedDockPanelImage(panelId: DockPanelPresetId): HTMLImageElement | null {
  return dockPanelImageCache.get(panelId) ?? null;
}

export function ensureDockPanelImage(panelId: DockPanelPresetId): Promise<HTMLImageElement | null> {
  const existing = dockPanelImageCache.get(panelId);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  const pending = dockPanelPromiseCache.get(panelId);
  if (pending) return pending;

  const preset = DOCK_PANEL_PRESETS.find((p) => p.id === panelId) ?? DOCK_PANEL_PRESETS[0];
  if (!preset.src || typeof Image === 'undefined') return Promise.resolve(null);

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      dockPanelImageCache.set(panelId, img);
      resolve(img);
    };
    img.onerror = () => {
      dockPanelPromiseCache.delete(panelId);
      resolve(null);
    };
    img.src = preset.src;
  });
  dockPanelPromiseCache.set(panelId, promise);
  return promise;
}

function createDockBackdropCanvas(
  boxW: number,
  boxH: number,
  barStyle: DockBarStyleSettings,
  barBgPhotoImg: HTMLImageElement | null,
  highQuality: boolean
): HTMLCanvasElement | null {
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = boxW;
  bgCanvas.height = boxH;
  const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: true });
  if (!bgCtx) return null;

  if (barStyle.bgMode === 'live') {
    renderLiveGradient(bgCtx, barStyle.referenceGradient, 23063, {
      width: boxW,
      height: boxH,
      fieldRes: highQuality ? 260 : 140,
    });
  } else if (barStyle.bgMode === 'photo' && barBgPhotoImg && barBgPhotoImg.naturalWidth > 0) {
    const nw = barBgPhotoImg.naturalWidth;
    const nh = barBgPhotoImg.naturalHeight;
    const cover = Math.max(boxW / nw, boxH / nh);
    const zoom = clamp(barStyle.bgPhotoZoom / 100, 1, 3);
    const dw = nw * cover * zoom;
    const dh = nh * cover * zoom;
    const dx = (boxW - dw) / 2 + (barStyle.bgPhotoX / 100) * (boxW * 0.4);
    const dy = (boxH - dh) / 2 + (barStyle.bgPhotoY / 100) * (boxH * 0.45);

    bgCtx.save();
    bgCtx.imageSmoothingEnabled = true;
    bgCtx.imageSmoothingQuality = 'high';
    const filters: string[] = [];
    if (barStyle.bgPhotoBlur > 0) {
      filters.push(`blur(${barStyle.bgPhotoBlur.toFixed(1)}px)`);
    }
    if (barStyle.bgPhotoBrightness !== 100) {
      filters.push(`brightness(${barStyle.bgPhotoBrightness}%)`);
    }
    if (filters.length && 'filter' in bgCtx) bgCtx.filter = filters.join(' ');
    bgCtx.drawImage(barBgPhotoImg, dx, dy, dw, dh);
    bgCtx.restore();
  } else if (barStyle.bgMode === 'solid') {
    if (barStyle.solidDepth) {
      const g = bgCtx.createLinearGradient(0, 0, 0, boxH);
      g.addColorStop(0, adjustHexColor(barStyle.solidColor, 16));
      g.addColorStop(0.45, barStyle.solidColor);
      g.addColorStop(1, adjustHexColor(barStyle.solidColor, -14));
      bgCtx.fillStyle = g;
    } else {
      bgCtx.fillStyle = barStyle.solidColor;
    }
    bgCtx.fillRect(0, 0, boxW, boxH);
  }

  if (barStyle.showLiquidGlass) {
    applyLiquidGlassRefraction(
      bgCtx,
      boxW,
      boxH,
      barStyle.capsuleRadius,
      barStyle.capsuleRadius > 0,
      barStyle.glassEdge,
      barStyle.glassWave
    );
  }

  return bgCanvas;
}

function drawDockRimGloss(
  ctx: CanvasRenderingContext2D,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  radius: number,
  rimGloss: number
): void {
  if (rimGloss <= 0) return;
  const glossNorm = clamp(rimGloss / 100, 0, 1);

  const topGlow = ctx.createRadialGradient(
    boxX + boxW * 0.5,
    boxY - boxH * 0.2,
    boxH * 0.08,
    boxX + boxW * 0.5,
    boxY + boxH * 0.14,
    boxW * 0.55
  );
  topGlow.addColorStop(0, `rgba(255, 255, 255, ${(0.18 * glossNorm).toFixed(3)})`);
  topGlow.addColorStop(0.55, `rgba(255, 255, 255, ${(0.04 * glossNorm).toFixed(3)})`);
  topGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(boxX, boxY, boxW, boxH);

  const rimGrad = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
  rimGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.44 * glossNorm).toFixed(3)})`);
  rimGrad.addColorStop(0.28, `rgba(255, 255, 255, ${(0.12 * glossNorm).toFixed(3)})`);
  rimGrad.addColorStop(0.76, `rgba(255, 255, 255, ${(0.03 * glossNorm).toFixed(3)})`);
  rimGrad.addColorStop(1, `rgba(0, 0, 0, ${(0.28 * glossNorm).toFixed(3)})`);

  ctx.save();
  traceDockRoundRectPath(ctx, boxX, boxY, boxW, boxH, radius);
  ctx.lineWidth = Math.max(2, boxH * 0.022);
  ctx.strokeStyle = rimGrad;
  ctx.stroke();
  ctx.restore();
}

function createTintedPanelCanvas(
  panelImg: HTMLImageElement,
  tintHex: string
): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = DOCK_CANVAS_W;
  canvas.height = DOCK_CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(panelImg, 0, 0, DOCK_CANVAS_W, DOCK_CANVAS_H);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = 0.52;
  ctx.fillStyle = tintHex;
  ctx.fillRect(0, 0, DOCK_CANVAS_W, DOCK_CANVAS_H);
  return canvas;
}

export function renderDockBarCanvas(params: {
  ctx: CanvasRenderingContext2D;
  settings: DockSettings;
  panelImg?: HTMLImageElement | null;
  barBgPhotoImg?: HTMLImageElement | null;
  highQuality?: boolean;
}): void {
  const { ctx, settings, panelImg = null, barBgPhotoImg = null, highQuality = true } = params;
  const barStyle = settings.barStyle ?? DEFAULT_DOCK_BAR_STYLE;
  // Keep the dock's inner reflections softer than the standalone icon so both
  // elements have a balanced, consistent glow in the preview and export.
  const hi = clamp(settings.highlight / 100, 0, 1) * 0.72;
  const rimWidth = clamp(
    Number.isFinite(settings.borderWidth) ? settings.borderWidth : DEFAULT_DOCK_SETTINGS.borderWidth,
    0,
    8
  );

  ctx.save();
  ctx.clearRect(0, 0, DOCK_CANVAS_W, DOCK_CANVAS_H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (barStyle.bgMode === 'panel') {
    const boxX = DOCK_CAPSULE_X, boxY = DOCK_CAPSULE_Y;
    const boxW = DOCK_CAPSULE_W, boxH = DOCK_CAPSULE_H;
    const radius = clamp(barStyle.capsuleRadius, 0, Math.min(boxW, boxH) / 2);
    const palettes: Record<string, [string,string,string]> = {
      crystal: ['rgba(220,238,255,.22)','rgba(255,255,255,.72)','rgba(110,170,230,.58)'],
      silverRim: ['rgba(110,125,145,.34)','rgba(255,255,255,.88)','rgba(95,110,130,.85)'],
      smokyAcrylic: ['rgba(20,25,36,.82)','rgba(210,225,245,.34)','rgba(4,8,16,.92)'],
      midnight: ['rgba(8,12,22,.94)','rgba(130,150,185,.48)','rgba(0,0,0,.98)'],
      pearl: ['rgba(255,248,238,.78)','rgba(255,255,255,.98)','rgba(185,195,210,.62)'],
      neon: ['rgba(34,12,60,.88)','rgba(255,255,255,.82)','rgba(190,70,255,.94)'],
      aurora: ['rgba(35,70,130,.58)','rgba(120,245,245,.78)','rgba(150,90,220,.76)'],
      titanium: ['rgba(65,78,95,.9)','rgba(245,250,255,.9)','rgba(25,35,50,.96)'],
    };
    const palette = palettes[barStyle.panelId] ?? palettes.crystal;
    ctx.save();
    traceDockRoundRectPath(ctx, boxX, boxY, boxW, boxH, radius); ctx.clip();
    const op = clamp(barStyle.panelOpacity, 30, 150) / 100;
    const fill = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    fill.addColorStop(0, barStyle.panelTintEnabled ? barStyle.panelTintColor : palette[0]);
    fill.addColorStop(.48, palette[1]); fill.addColorStop(1, palette[2]);
    ctx.globalAlpha = op; ctx.fillStyle = fill; ctx.fillRect(boxX, boxY, boxW, boxH);
    const shine = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH*.7);
    shine.addColorStop(0,'rgba(255,255,255,.55)'); shine.addColorStop(.28,'rgba(255,255,255,.12)'); shine.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle = shine; ctx.fillRect(boxX,boxY,boxW,boxH*.7);
    const lower = ctx.createLinearGradient(boxX,boxY+boxH*.65,boxX,boxY+boxH);
    lower.addColorStop(0,'rgba(0,0,0,0)'); lower.addColorStop(1,'rgba(0,0,0,.38)');
    ctx.fillStyle=lower; ctx.fillRect(boxX,boxY+boxH*.65,boxW,boxH*.35);
    ctx.restore();
    ctx.save();
    traceDockRoundRectPath(ctx, boxX+1.5,boxY+1.5,boxW-3,boxH-3,Math.max(0,radius-1.5));
    ctx.lineWidth=Math.max(1.5,rimWidth); ctx.globalAlpha=op*.9;
    const edge=ctx.createLinearGradient(boxX,boxY,boxX+boxW,boxY+boxH);
    edge.addColorStop(0,palette[1]); edge.addColorStop(.5,'rgba(255,255,255,.18)'); edge.addColorStop(1,palette[2]);
    ctx.strokeStyle=edge; ctx.stroke();
    if (barStyle.panelId === 'neon') { ctx.shadowColor='#c084fc'; ctx.shadowBlur=18; ctx.strokeStyle='#e879f9'; ctx.stroke(); }
    ctx.restore();
    ctx.restore();
    return;
  }

  const boxX = DOCK_CAPSULE_X;
  const boxY = DOCK_CAPSULE_Y;
  const boxW = DOCK_CAPSULE_W;
  const boxH = DOCK_CAPSULE_H;
  const radius = clamp(barStyle.capsuleRadius, 0, 112);

  // Clip strictly to capsule silhouette so edges & rounded corners stay sharp with zero outer shadow artifacts
  ctx.save();
  traceDockRoundRectPath(ctx, boxX, boxY, boxW, boxH, radius);
  ctx.clip();

  if (barStyle.bgMode === 'glass') {
    const t = clamp(settings.density / 100, 0, 1);
    const rgb = hexToRgb(settings.colorHex);
    const bgAlpha = 0.04 + Math.pow(t, 1.2) * 0.81;

    ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${bgAlpha.toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
  } else {
    const bgCanvas = createDockBackdropCanvas(boxW, boxH, barStyle, barBgPhotoImg, highQuality);
    if (bgCanvas) {
      ctx.drawImage(bgCanvas, boxX, boxY, boxW, boxH);
    }
  }

  if (hi > 0 && barStyle.bgMode === 'glass') {
    const gradTop = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.55);
    gradTop.addColorStop(0, `rgba(255, 255, 255, ${(hi * 0.56).toFixed(3)})`);
    gradTop.addColorStop(0.35, `rgba(255, 255, 255, ${(hi * 0.12).toFixed(3)})`);
    gradTop.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = gradTop;
    ctx.fillRect(boxX, boxY, boxW, boxH * 0.55);

    const gradBot = ctx.createLinearGradient(boxX, boxY + boxH, boxX, boxY + boxH * 0.72);
    gradBot.addColorStop(0, `rgba(255, 255, 255, ${(hi * 0.3).toFixed(3)})`);
    gradBot.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = gradBot;
    ctx.fillRect(boxX, boxY + boxH * 0.72, boxW, boxH * 0.28);
  }

  drawDockRimGloss(ctx, boxX, boxY, boxW, boxH, radius, barStyle.rimGloss);

  strokeInnerGlassBorder(
    ctx,
    boxX,
    boxY,
    boxW,
    boxH,
    rimWidth,
    hi,
    (x, y, w, h) => traceDockRoundRectPath(ctx, x, y, w, h, Math.max(1, radius - rimWidth / 2))
  );

  ctx.restore();
  ctx.restore();
}

export function renderDockOrIconCanvas(
  type: 'dock' | 'icon',
  settings: DockSettings,
  bgPhotoImg: HTMLImageElement | null = null,
  overlayImg: HTMLImageElement | null = null,
  panelImg: HTMLImageElement | null = null,
  barBgPhotoImg: HTMLImageElement | null = null
): HTMLCanvasElement {
  const iconSize = clampIconSize(settings.iconSize ?? DOCK_ICON_SIZE);
  const canvas = document.createElement('canvas');
  canvas.width = type === 'dock' ? DOCK_CANVAS_W : iconSize;
  canvas.height = type === 'dock' ? DOCK_CANVAS_H : iconSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  if (type === 'icon') {
    renderDockIconCanvas({
      ctx,
      size: iconSize,
      settings,
      bgPhotoImg,
      overlayImg,
      highQuality: true,
      previewScale: 1,
      glassBackdropRenderedByCss: false,
    });
    return canvas;
  }

  renderDockBarCanvas({
    ctx,
    settings,
    panelImg,
    barBgPhotoImg,
    highQuality: true,
  });
  return canvas;
}

export function exportDockOrIconPng(
  type: 'dock' | 'icon',
  settings: DockSettings,
  bgPhotoImg: HTMLImageElement | null = null,
  overlayImg: HTMLImageElement | null = null,
  panelImg: HTMLImageElement | null = null,
  barBgPhotoImg: HTMLImageElement | null = null
): Promise<Blob | null> {
  const canvas = renderDockOrIconCanvas(type, settings, bgPhotoImg, overlayImg, panelImg, barBgPhotoImg);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function exportDockOrIconDataUrl(
  type: 'dock' | 'icon',
  settings: DockSettings,
  bgPhotoImg: HTMLImageElement | null = null,
  overlayImg: HTMLImageElement | null = null,
  panelImg: HTMLImageElement | null = null,
  barBgPhotoImg: HTMLImageElement | null = null
): string {
  return renderDockOrIconCanvas(type, settings, bgPhotoImg, overlayImg, panelImg, barBgPhotoImg).toDataURL(
    'image/png'
  );
}


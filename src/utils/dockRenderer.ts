import type {
  DockBarStyleSettings,
  DockBgPresetId,
  DockGlassMode,
  DockIconStyleSettings,
  DockPanelGroupId,
  DockPanelPresetId,
  DockSettings,
  IconOverlayBlend,
  IconOverlayFit,
  IconOverlayStyle,
  IconPlatePresetId,
  IconShape,
  LiveGradientStyleId,
} from '../types/studio';
import { adjustHexColor, clamp, hexToRgb, renderLiveGradient } from './color';
import { applyLiquidGlassRefraction } from './coverRenderer';
import {
  DEFAULT_ICON_SETTINGS,
  ICON_BLEND_OPTIONS,
  ICON_STYLE_OPTIONS,
  MAX_ICON_SIZE,
  MIN_ICON_SIZE,
  clampIconSize,
  createIconBackdropCanvas,
  drawIconOverlayLayer,
  drawIconPlateLayer,
  traceIconShapePath,
} from './iconRenderer';
import { LIVE_GRADIENT_PRESETS } from './presets';

export const DOCK_ICON_SHAPE_OPTIONS: { id: IconShape; label: string; sub: string }[] = [
  { id: 'squircle', label: 'Сквиркл', sub: 'One UI' },
  { id: 'ios', label: 'iOS', sub: 'Apple' },
  { id: 'circle', label: 'Круг', sub: 'Pixel' },
  { id: 'square', label: 'Квадрат', sub: 'Ровный' },
];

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
  shape: 'squircle',
  padding: 0,
  bgMode: 'glass',
  iconOpacity: 100,
  backgroundOpacity: 100,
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
  materialTintEnabled: false,
  materialTintColor: '#ffffff',
  materialExtraBorder: false,
  showLiquidGlass: true,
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

export interface DockStyleHarmony {
  capsuleRadius: number;
  blur: number;
  density: number;
  highlight: number;
  borderWidth: number;
  colorHex: string;
  mode: DockGlassMode;
  icon: {
    shape: IconShape;
    bgMode: 'glass' | 'solid';
    solidColor: string;
    solidDepth: boolean;
    rimGloss: number;
    backgroundOpacity: number;
    showLiquidGlass: boolean;
  };
}

export interface DockPanelPreset {
  id: DockPanelPresetId;
  group: DockPanelGroupId;
  label: string;
  sub: string;
  src: string;
  box: { x: number; y: number; w: number; h: number; r: number };
  harmony: DockStyleHarmony;
}

export const DOCK_PANEL_GROUPS: { id: DockPanelGroupId; label: string }[] = [
  { id: 'ios', label: 'iOS' },
];

const DEFAULT_PANEL_BOX = {
  x: DOCK_CAPSULE_X,
  y: DOCK_CAPSULE_Y,
  w: DOCK_CAPSULE_W,
  h: DOCK_CAPSULE_H,
  r: DOCK_CAPSULE_RADIUS,
};

export const DOCK_PANEL_PRESETS: DockPanelPreset[] = [
  {
    id: 'crystal',
    group: 'ios',
    label: 'Liquid Glass',
    sub: 'Чистое полупрозрачное стекло',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 84,
      blur: 2,
      density: 18,
      highlight: 82,
      borderWidth: 2,
      colorHex: '#eef6ff',
      mode: 'liquid',
      icon: {
        shape: 'ios',
        bgMode: 'glass',
        solidColor: '#eef6ff',
        solidDepth: false,
        rimGloss: 72,
        backgroundOpacity: 100,
        showLiquidGlass: true,
      },
    },
  },
];

export function buildHarmonizedDockSettings(
  prev: DockSettings,
  presetId: DockPanelPresetId,
  syncIcon = true
): DockSettings {
  const preset = DOCK_PANEL_PRESETS.find((p) => p.id === presetId) ?? DOCK_PANEL_PRESETS[0];
  const h = preset.harmony;
  const prevBar = prev.barStyle ?? DEFAULT_DOCK_BAR_STYLE;
  const prevIcon = prev.iconStyle ?? DEFAULT_DOCK_ICON_STYLE;

  const next: DockSettings = {
    ...prev,
    mode: h.mode,
    blur: h.blur,
    density: h.density,
    highlight: h.highlight,
    borderWidth: h.borderWidth,
    colorHex: h.colorHex,
    barStyle: {
      ...prevBar,
      bgMode: 'panel',
      panelId: 'crystal',
    },
    iconStyle: syncIcon
      ? {
          ...prevIcon,
          bgMode: prevIcon.bgMode === 'photo' ? 'photo' : 'glass',
          backgroundOpacity: prevBar.panelOpacity,
          rimGloss: prevBar.rimGloss,
          materialTintEnabled: prevBar.panelTintEnabled,
          materialTintColor: prevBar.panelTintColor,
          materialExtraBorder: prevBar.panelExtraBorder,
          showLiquidGlass: true,
        }
      : prevIcon,
  };

  return next;
}

function cloneReferenceGradient(
  cfg: DockBarStyleSettings['referenceGradient']
): DockBarStyleSettings['referenceGradient'] {
  return {
    ...cfg,
    colors: [...cfg.colors] as [string, string, string],
  };
}

/**
 * Maps a Dock Bar capsule corner radius (0..112) to the matching standalone IconShape.
 */
export function capsuleRadiusToIconShape(radius: number): IconShape {
  const r = Number.isFinite(radius) ? radius : 78;
  if (r <= 10) return 'square';
  if (r <= 60) return 'ios';
  if (r <= 95) return 'squircle';
  return 'circle';
}

/**
 * Maps a standalone IconShape back to the matching Dock Bar capsule corner radius preset.
 */
export function iconShapeToCapsuleRadius(shape: IconShape): number {
  switch (shape) {
    case 'square':
      return 0;
    case 'ios':
      return 44;
    case 'circle':
      return 112;
    case 'squircle':
    default:
      return 78;
  }
}

/**
 * Pure one-pass reducer: applies a partial Dock Bar style patch and automatically
 * harmonizes only the corresponding paired visual parameters of the Dock Icon.
 * Never mutates user photos, overlays (`overlay*`), `iconSize`, `bgPreset`, `padding`,
 * `plate*` geometry/preset, or export dimensions.
 */
export function syncBarPatchToDockSettings(
  prev: DockSettings,
  patch: Partial<DockBarStyleSettings>
): DockSettings {
  const prevBar = prev.barStyle ?? DEFAULT_DOCK_BAR_STYLE;
  const prevIcon = prev.iconStyle ?? DEFAULT_DOCK_ICON_STYLE;
  const nextBar: DockBarStyleSettings = {
    ...prevBar,
    ...patch,
    bgMode: 'panel',
    panelId: 'crystal',
    referenceGradient: patch.referenceGradient
      ? cloneReferenceGradient(patch.referenceGradient)
      : prevBar.referenceGradient,
  };

  let iconChanged = false;
  const nextIcon: DockIconStyleSettings = {
    ...prevIcon,
    bgMode: prevIcon.bgMode === 'photo' ? 'photo' : 'glass',
  };
  if (nextIcon.bgMode !== prevIcon.bgMode) iconChanged = true;
  if (patch.panelOpacity !== undefined && Number.isFinite(patch.panelOpacity)) {
    nextIcon.backgroundOpacity = clamp(Math.round(patch.panelOpacity), 30, 200);
    iconChanged = true;
  }
  if (patch.rimGloss !== undefined && Number.isFinite(patch.rimGloss)) {
    nextIcon.rimGloss = clamp(Math.round(patch.rimGloss), 0, 100);
    iconChanged = true;
  }
  if (patch.panelTintEnabled !== undefined) {
    nextIcon.materialTintEnabled = patch.panelTintEnabled;
    iconChanged = true;
  }
  if (patch.panelTintColor !== undefined) {
    nextIcon.materialTintColor = patch.panelTintColor;
    iconChanged = true;
  }
  if (patch.panelExtraBorder !== undefined) {
    nextIcon.materialExtraBorder = patch.panelExtraBorder;
    iconChanged = true;
  }
  return {
    ...prev,
    barStyle: nextBar,
    iconStyle: iconChanged ? nextIcon : prevIcon,
  };
}

/**
 * Pure one-pass reducer: applies a partial Dock Icon style patch and harmonizes paired
 * visual parameters without allowing Icon settings to change the Dock Bar material.
 * The Dock Bar always remains the single Liquid Glass (`panel/crystal`) surface.
 * User photos, overlays (`overlay*`), `iconSize`, `bgPreset`, and export dimensions stay independent.
 */
export function syncIconPatchToDockSettings(
  prev: DockSettings,
  patch: Partial<DockIconStyleSettings>
): DockSettings {
  const prevBar = prev.barStyle ?? DEFAULT_DOCK_BAR_STYLE;
  const prevIcon = prev.iconStyle ?? DEFAULT_DOCK_ICON_STYLE;
  const nextIcon: DockIconStyleSettings = {
    ...prevIcon,
    ...patch,
    bgMode:
      patch.bgMode !== undefined
        ? patch.bgMode === 'photo' ? 'photo' : 'glass'
        : prevIcon.bgMode === 'photo' ? 'photo' : 'glass',
    referenceGradient: patch.referenceGradient
      ? cloneReferenceGradient(patch.referenceGradient)
      : prevIcon.referenceGradient,
  };
  let barChanged = false;
  const nextBar: DockBarStyleSettings = {
    ...prevBar,
    bgMode: 'panel',
    panelId: 'crystal',
  };
  if (patch.backgroundOpacity !== undefined && Number.isFinite(patch.backgroundOpacity)) {
    nextBar.panelOpacity = clamp(Math.round(patch.backgroundOpacity), 30, 200);
    barChanged = true;
  }
  if (patch.rimGloss !== undefined && Number.isFinite(patch.rimGloss)) {
    nextBar.rimGloss = clamp(Math.round(patch.rimGloss), 0, 100);
    barChanged = true;
  }
  if (patch.materialTintEnabled !== undefined) {
    nextBar.panelTintEnabled = patch.materialTintEnabled;
    barChanged = true;
  }
  if (patch.materialTintColor !== undefined) {
    nextBar.panelTintColor = patch.materialTintColor;
    barChanged = true;
  }
  if (patch.materialExtraBorder !== undefined) {
    nextBar.panelExtraBorder = patch.materialExtraBorder;
    barChanged = true;
  }
  // Icon shape and padding are intentionally independent of the Dock Bar capsule geometry.
  return {
    ...prev,
    barStyle:
      barChanged || prevBar.bgMode !== 'panel' || prevBar.panelId !== 'crystal'
        ? nextBar
        : prevBar,
    iconStyle: nextIcon,
  };
}

export const DOCK_CAPSULE_RADIUS_PRESETS: { radius: number; label: string }[] = [
  { radius: 78, label: 'Капсула' },
  { radius: 112, label: 'Таблетка' },
  { radius: 44, label: 'Мягкий' },
  { radius: 20, label: 'Строгий' },
  { radius: 0, label: 'Квадрат' },
];

export const DEFAULT_DOCK_BAR_STYLE: DockBarStyleSettings = {
  bgMode: 'panel',
  barOpacity: 100,
  panelId: 'crystal',
  panelOpacity: 100,
  panelTintEnabled: false,
  panelTintColor: '#ffffff',
  panelTintMode: 'tint',
  panelExtraBorder: false,
  capsuleRadius: DOCK_CAPSULE_RADIUS,
  rimGloss: 0,
  reflectionStrength: 62,
  glowIntensity: 0,
  shadowDepth: 42,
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
  borderWidth: 0,
  iconSize: DOCK_ICON_SIZE,
  bgPreset: 'auto',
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
    id: 'auto',
    label: 'Авто',
    backgroundCss: [
      'radial-gradient(ellipse 75% 56% at 17% 9%, #f89ba9 0%, #f27b93 40%, #d96985 57%, transparent 64%)',
      'radial-gradient(ellipse 82% 72% at 9% -14%, rgba(35, 23, 38, 0.96) 0%, rgba(65, 34, 54, 0.65) 32%, transparent 62%)',
      'radial-gradient(ellipse 12% 25% at 76% 32%, rgba(255, 195, 129, 0.92) 0%, rgba(255, 185, 116, 0.34) 42%, transparent 76%)',
      'radial-gradient(ellipse 29% 44% at 97% 24%, #075b38 0%, #19884e 38%, #39b77e 53%, #a9dec9 64%, transparent 72%)',
      'radial-gradient(ellipse 60% 57% at 86% 108%, #075b3f 0%, #0c8b59 36%, #38ad85 52%, #91d2bd 63%, transparent 70%)',
      'radial-gradient(ellipse 55% 52% at 52% 55%, rgba(70, 127, 224, 0.48) 0%, transparent 75%)',
      'linear-gradient(150deg, #1949b9 0%, #2866d7 44%, #4382e4 63%, #1748b8 100%)',
    ].join(', '),
  },
  {
    id: 'black',
    label: 'Чёрный',
    backgroundCss: '#000000',
  },
  {
    id: 'white',
    label: 'Белый',
    backgroundCss: '#ffffff',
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
const VALID_SHAPES = new Set<IconShape>(DOCK_ICON_SHAPE_OPTIONS.map((o) => o.id));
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
        : obj.shape === 'magicos'
          ? 'squircle'
          : DEFAULT_DOCK_ICON_STYLE.shape,
    padding: clampInt(obj.padding, 0, 16, DEFAULT_DOCK_ICON_STYLE.padding),
    bgMode: obj.bgMode === 'photo' ? 'photo' : 'glass',
    iconOpacity: clampInt(obj.iconOpacity, 0, 100, DEFAULT_DOCK_ICON_STYLE.iconOpacity),
    backgroundOpacity: clampInt(obj.backgroundOpacity, 30, 200, DEFAULT_DOCK_ICON_STYLE.backgroundOpacity),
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
    materialTintEnabled:
      typeof obj.materialTintEnabled === 'boolean'
        ? obj.materialTintEnabled
        : DEFAULT_DOCK_ICON_STYLE.materialTintEnabled,
    materialTintColor:
      typeof obj.materialTintColor === 'string' && HEX_COLOR_RE.test(obj.materialTintColor)
        ? obj.materialTintColor
        : DEFAULT_DOCK_ICON_STYLE.materialTintColor,
    materialExtraBorder:
      typeof obj.materialExtraBorder === 'boolean'
        ? obj.materialExtraBorder
        : DEFAULT_DOCK_ICON_STYLE.materialExtraBorder,
    showLiquidGlass: true,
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
    bgMode: 'panel',
    barOpacity: clampInt(obj.barOpacity, 0, 100, DEFAULT_DOCK_BAR_STYLE.barOpacity),
    panelId: 'crystal',
    panelOpacity: clampInt(obj.panelOpacity, 30, 200, DEFAULT_DOCK_BAR_STYLE.panelOpacity),
    panelTintEnabled:
      typeof obj.panelTintEnabled === 'boolean'
        ? obj.panelTintEnabled
        : DEFAULT_DOCK_BAR_STYLE.panelTintEnabled,
    panelTintColor:
      typeof obj.panelTintColor === 'string' && HEX_COLOR_RE.test(obj.panelTintColor)
        ? obj.panelTintColor
        : DEFAULT_DOCK_BAR_STYLE.panelTintColor,
    panelTintMode: obj.panelTintMode === 'replace' ? 'replace' : 'tint',
    panelExtraBorder:
      typeof obj.panelExtraBorder === 'boolean'
        ? obj.panelExtraBorder
        : DEFAULT_DOCK_BAR_STYLE.panelExtraBorder,
    capsuleRadius: clampInt(obj.capsuleRadius, 0, 112, DEFAULT_DOCK_BAR_STYLE.capsuleRadius),
    rimGloss: clampInt(obj.rimGloss, 0, 100, DEFAULT_DOCK_BAR_STYLE.rimGloss),
    reflectionStrength: clampInt(obj.reflectionStrength, 0, 100, DEFAULT_DOCK_BAR_STYLE.reflectionStrength),
    glowIntensity: clampInt(obj.glowIntensity, 0, 100, DEFAULT_DOCK_BAR_STYLE.glowIntensity),
    shadowDepth: clampInt(obj.shadowDepth, 0, 100, DEFAULT_DOCK_BAR_STYLE.shadowDepth),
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
  const allowedBgs: DockBgPresetId[] = ['auto', 'black', 'white', 'custom'];
  const legacyBgPreset = typeof obj.bgPreset === 'string' ? obj.bgPreset : '';
  const bgPreset: DockBgPresetId =
    legacyBgPreset === 'checker'
      ? 'auto'
      : allowedBgs.includes(legacyBgPreset as DockBgPresetId)
        ? (legacyBgPreset as DockBgPresetId)
        : DEFAULT_DOCK_SETTINGS.bgPreset;

  const iconSizeRaw = Number(obj.iconSize);
  const iconSize = Number.isFinite(iconSizeRaw)
    ? clamp(Math.round(iconSizeRaw), MIN_ICON_SIZE, MAX_ICON_SIZE)
    : DEFAULT_DOCK_SETTINGS.iconSize;

  const borderRaw = Number(obj.borderWidth);
  const borderWidth = Number.isFinite(borderRaw)
    ? clamp(Math.round(borderRaw * 2) / 2, 0, 8)
    : DEFAULT_DOCK_SETTINGS.borderWidth;

  const initialBarStyle = sanitizeDockBarStyle(obj.barStyle);
  const initialIconStyle = sanitizeDockIconStyle(obj.iconStyle);

  // One-time compatibility migration: if the Dock Bar still has its former
  // default material value but the old standalone icon had a custom value,
  // keep that user adjustment and promote it to the shared material.
  const sharedPanelOpacity =
    initialBarStyle.panelOpacity === DEFAULT_DOCK_BAR_STYLE.panelOpacity &&
    initialIconStyle.backgroundOpacity !== DEFAULT_DOCK_ICON_STYLE.backgroundOpacity
      ? initialIconStyle.backgroundOpacity
      : initialBarStyle.panelOpacity;
  const sharedRimGloss =
    initialBarStyle.rimGloss === DEFAULT_DOCK_BAR_STYLE.rimGloss &&
    initialIconStyle.rimGloss !== DEFAULT_DOCK_ICON_STYLE.rimGloss
      ? initialIconStyle.rimGloss
      : initialBarStyle.rimGloss;

  const barStyle: DockBarStyleSettings = {
    ...initialBarStyle,
    panelOpacity: sharedPanelOpacity,
    rimGloss: sharedRimGloss,
  };
  const synchronizedIconStyle: DockIconStyleSettings = {
    ...initialIconStyle,
    bgMode: initialIconStyle.bgMode === 'photo' ? 'photo' : 'glass',
    backgroundOpacity: sharedPanelOpacity,
    rimGloss: sharedRimGloss,
    materialTintEnabled: barStyle.panelTintEnabled,
    materialTintColor: barStyle.panelTintColor,
    materialExtraBorder: barStyle.panelExtraBorder,
    showLiquidGlass: true,
  };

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
    barStyle,
    iconStyle: synchronizedIconStyle,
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
    ctx, size, settings, bgPhotoImg = null, overlayImg = null,
    highQuality = true, previewScale = 1,
  } = params;
  const fullSize = clampIconSize(size);
  const iconStyle = settings.iconStyle ?? DEFAULT_DOCK_ICON_STYLE;
  const barStyle = settings.barStyle ?? DEFAULT_DOCK_BAR_STYLE;
  const iconAlpha = clamp(iconStyle.iconOpacity, 0, 100) / 100;
  const padPx = Math.round((fullSize * iconStyle.padding) / 100);
  const innerSize = Math.max(20, fullSize - padPx * 2);
  const safeScale = Math.max(0.2, previewScale);
  const rimWidth = clamp(settings.borderWidth, 0, 8) * (innerSize / DOCK_CAPSULE_H) / safeScale;
  const traceShape: LiquidGlassTracePath = (target, x, y, w, h) =>
    traceIconShapePath(target, iconStyle.shape, x, y, w, h);

  ctx.save();
  ctx.clearRect(0, 0, fullSize, fullSize);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (iconAlpha > 0) {
    ctx.save();
    ctx.globalAlpha *= iconAlpha;
    drawLiquidGlassAmbientEffects({
      ctx, x: padPx, y: padPx, w: innerSize, h: innerSize,
      shadowDepth: barStyle.shadowDepth,
      glowIntensity: barStyle.glowIntensity,
      glowColor: barStyle.panelTintEnabled ? barStyle.panelTintColor : '#9bdcff',
      tracePath: traceShape,
    });

    ctx.save();
    traceShape(ctx, padPx, padPx, innerSize, innerSize);
    ctx.clip();
    // A user photo remains an optional base image; the Liquid Glass material is always applied on top.
    if (iconStyle.bgMode === 'photo' && bgPhotoImg) {
      const bgCanvas = createIconBackdropCanvas(innerSize, iconStyle, bgPhotoImg, highQuality);
      if (bgCanvas) {
        ctx.drawImage(bgCanvas, padPx, padPx, innerSize, innerSize);
        bgCanvas.width = 0;
        bgCanvas.height = 0;
      }
    }
    renderLiquidGlassSurface({
      ctx, x: padPx, y: padPx, w: innerSize, h: innerSize,
      opacityPct: barStyle.panelOpacity,
      rimWidth,
      rimGloss: barStyle.rimGloss,
      highlight: settings.highlight,
      tintEnabled: barStyle.panelTintEnabled,
      tintColor: barStyle.panelTintColor,
      tintMode: barStyle.panelTintMode,
      extraBorder: barStyle.panelExtraBorder,
      tracePath: traceShape,
    });
    ctx.restore();
    ctx.restore();
  }

  if (iconStyle.plateEnabled && iconStyle.plateMode === 'frame') {
    ctx.save();
    ctx.translate(padPx, padPx);
    drawIconPlateLayer(ctx, innerSize, iconStyle);
    ctx.restore();
  }
  if (iconStyle.clipOverlayToMask) {
    drawIconOverlayLayer(ctx, fullSize, innerSize, iconStyle, overlayImg, highQuality);
  }

  ctx.restore();

  if (!iconStyle.clipOverlayToMask) {
    drawIconOverlayLayer(ctx, fullSize, innerSize, iconStyle, overlayImg, highQuality);
  }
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
  const needsPixelReadback =
    barStyle.showLiquidGlass &&
    (barStyle.glassEdge > 0 || barStyle.glassWave > 0);
  const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: needsPixelReadback });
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

/**
 * Single-material Dock Bar renderer: clean Liquid Glass only.
 * Preview and PNG export both use this exact Canvas path.
 */
type LiquidGlassTracePath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) => void;

function renderLiquidGlassSurface(params: {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  w: number;
  h: number;
  opacityPct: number;
  rimWidth: number;
  rimGloss: number;
  highlight: number;
  tintEnabled: boolean;
  tintColor: string;
  tintMode?: 'tint' | 'replace';
  extraBorder: boolean;
  tracePath: LiquidGlassTracePath;
}): void {
  const {
    ctx, x, y, w, h, opacityPct, rimWidth, rimGloss, highlight,
    tintEnabled, tintColor, tintMode = 'tint', extraBorder, tracePath,
  } = params;
  const opacity = clamp(opacityPct, 30, 200) / 100;
  const boost = Math.max(0, Math.min(0.24, opacity - 1));
  const strength = clamp(highlight / 100, 0, 1);
  const gloss = clamp(rimGloss / 100, 0, 1);
  const lineWidth = Math.max(0.9, rimWidth);
  const radiusScale = Math.min(w, h);

  ctx.save();
  const inheritedAlpha = ctx.globalAlpha;
  tracePath(ctx, x, y, w, h);
  ctx.clip();
  ctx.globalAlpha = inheritedAlpha * Math.min(1, opacity);

  const body = ctx.createLinearGradient(x, y, x, y + h);
  body.addColorStop(0, `rgba(242,248,255,${(0.38 + boost).toFixed(3)})`);
  body.addColorStop(0.28, `rgba(224,236,250,${(0.30 + boost * 0.7).toFixed(3)})`);
  body.addColorStop(0.52, `rgba(220,233,248,${(0.31 + boost * 0.7).toFixed(3)})`);
  body.addColorStop(0.78, `rgba(229,239,251,${(0.34 + boost * 0.7).toFixed(3)})`);
  body.addColorStop(1, `rgba(246,250,255,${(0.42 + boost).toFixed(3)})`);
  ctx.fillStyle = body;
  ctx.fillRect(x, y, w, h);

  // Recolor RGB from the original luminance while keeping each pixel's alpha intact.
  // This preserves glass texture and transparency without making the surface opaque.
  if (tintEnabled && tintColor && tintMode === 'replace') {
    const tint = hexToRgb(tintColor);
    const left = Math.max(0, Math.floor(x));
    const top = Math.max(0, Math.floor(y));
    const right = Math.min(ctx.canvas.width, Math.ceil(x + w));
    const bottom = Math.min(ctx.canvas.height, Math.ceil(y + h));
    if (right > left && bottom > top) {
      try {
        const image = ctx.getImageData(left, top, right - left, bottom - top);
        const pixels = image.data;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] === 0) continue;
          const luminance = (
            pixels[i] * 0.2126 +
            pixels[i + 1] * 0.7152 +
            pixels[i + 2] * 0.0722
          ) / 255;
          pixels[i] = Math.round(tint.r * luminance);
          pixels[i + 1] = Math.round(tint.g * luminance);
          pixels[i + 2] = Math.round(tint.b * luminance);
          // pixels[i + 3] deliberately remains unchanged.
        }
        ctx.putImageData(image, left, top);
      } catch {
        // If pixel readback is unavailable, keep the original glass render intact.
      }
    }
  }

  const topReflection = ctx.createRadialGradient(
    x + w * 0.5, y + h * 0.02, h * 0.02,
    x + w * 0.5, y + h * 0.05, w * 0.62
  );
  topReflection.addColorStop(0, `rgba(255,255,255,${(0.46 * strength).toFixed(3)})`);
  topReflection.addColorStop(0.42, `rgba(255,255,255,${(0.16 * strength).toFixed(3)})`);
  topReflection.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = topReflection;
  ctx.fillRect(x, y, w, h);

  const lowerBounce = ctx.createLinearGradient(x, y + h * 0.68, x, y + h);
  lowerBounce.addColorStop(0, 'rgba(255,255,255,0)');
  lowerBounce.addColorStop(0.62, `rgba(232,242,255,${(0.06 * strength).toFixed(3)})`);
  lowerBounce.addColorStop(1, `rgba(255,255,255,${(0.22 * strength).toFixed(3)})`);
  ctx.fillStyle = lowerBounce;
  ctx.fillRect(x, y + h * 0.68, w, h * 0.32);

  // The original gentle overlay tint remains unchanged as a separate mode.
  if (tintEnabled && tintColor && tintMode === 'tint') {
    const tint = hexToRgb(tintColor);
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(${tint.r},${tint.g},${tint.b},0.28)`;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  if (gloss > 0) {
    const rimLight = ctx.createLinearGradient(x, y, x, y + h);
    rimLight.addColorStop(0, `rgba(255,255,255,${(0.72 * gloss).toFixed(3)})`);
    rimLight.addColorStop(0.32, `rgba(255,255,255,${(0.18 * gloss).toFixed(3)})`);
    rimLight.addColorStop(0.76, `rgba(255,255,255,${(0.10 * gloss).toFixed(3)})`);
    rimLight.addColorStop(1, `rgba(255,255,255,${(0.52 * gloss).toFixed(3)})`);
    ctx.save();
    tracePath(ctx, x, y, w, h);
    ctx.lineWidth = Math.max(2, radiusScale * 0.02);
    ctx.strokeStyle = rimLight;
    ctx.stroke();
    ctx.restore();
  }

  const edge = ctx.createLinearGradient(x, y, x, y + h);
  edge.addColorStop(0, 'rgba(255,255,255,0.92)');
  edge.addColorStop(0.5, 'rgba(235,245,255,0.28)');
  edge.addColorStop(1, 'rgba(255,255,255,0.76)');
  ctx.save();
  const half = lineWidth / 2;
  tracePath(ctx, x + half, y + half, w - lineWidth, h - lineWidth);
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.restore();

  if (extraBorder) {
    ctx.save();
    const inset = lineWidth + Math.max(1.5, radiusScale * 0.005);
    tracePath(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2);
    ctx.lineWidth = Math.max(0.75, lineWidth * 0.7);
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawLiquidGlassAmbientEffects(params: {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  w: number;
  h: number;
  shadowDepth: number;
  glowIntensity: number;
  glowColor: string;
  tracePath: LiquidGlassTracePath;
}): void {
  const { ctx, x, y, w, h, shadowDepth, glowIntensity, glowColor, tracePath } = params;
  const scale = Math.min(w, h) / DOCK_CAPSULE_H;
  const shadow = clamp(shadowDepth, 0, 100) / 100;
  const glow = clamp(glowIntensity, 0, 100) / 100;
  if (shadow > 0) {
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${(0.12 + shadow * 0.38).toFixed(3)})`;
    ctx.shadowBlur = (4 + shadow * 25) * scale;
    ctx.shadowOffsetY = (2 + shadow * 8) * scale;
    ctx.fillStyle = 'rgba(0,0,0,0.015)';
    tracePath(ctx, x, y, w, h);
    ctx.fill();
    ctx.restore();
  }
  if (glow > 0) {
    const tint = hexToRgb(glowColor);
    ctx.save();
    ctx.shadowColor = `rgba(${tint.r},${tint.g},${tint.b},${(glow * 0.72).toFixed(3)})`;
    ctx.shadowBlur = (5 + glow * 30) * scale;
    ctx.fillStyle = `rgba(${tint.r},${tint.g},${tint.b},${(0.015 + glow * 0.045).toFixed(3)})`;
    tracePath(ctx, x, y, w, h);
    ctx.fill();
    ctx.restore();
  }
}

/** Dock Bar and icon share one Liquid Glass surface renderer. */
export function renderProceduralDockPanel(params: {
  ctx: CanvasRenderingContext2D;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  radius: number;
  panelId?: DockPanelPresetId;
  opacityPct: number;
  rimWidth: number;
  rimGloss?: number;
  highlight?: number;
  tintEnabled?: boolean;
  tintColor?: string;
  tintMode?: 'tint' | 'replace';
  extraBorder?: boolean;
  highQuality?: boolean;
}): void {
  const {
    ctx, boxX, boxY, boxW, boxH, radius, opacityPct, rimWidth,
    rimGloss = 0, highlight = 78, tintEnabled = false,
    tintColor = '#ffffff', tintMode = 'tint', extraBorder = false,
  } = params;
  renderLiquidGlassSurface({
    ctx, x: boxX, y: boxY, w: boxW, h: boxH,
    opacityPct, rimWidth, rimGloss, highlight,
    tintEnabled, tintColor, tintMode, extraBorder,
    tracePath: (target, x, y, w, h) =>
      traceDockRoundRectPath(target, x, y, w, h, Math.max(0, Math.min(radius, Math.min(w, h) / 2))),
  });
}

function drawDockAmbientEffects(ctx: CanvasRenderingContext2D, barStyle: DockBarStyleSettings): void {
  drawLiquidGlassAmbientEffects({
    ctx, x: DOCK_CAPSULE_X, y: DOCK_CAPSULE_Y, w: DOCK_CAPSULE_W, h: DOCK_CAPSULE_H,
    shadowDepth: barStyle.shadowDepth,
    glowIntensity: barStyle.glowIntensity,
    glowColor: barStyle.panelTintEnabled ? barStyle.panelTintColor : '#9bdcff',
    tracePath: (target, x, y, w, h) =>
      traceDockRoundRectPath(target, x, y, w, h, clamp(barStyle.capsuleRadius, 0, Math.min(w, h) / 2)),
  });
}

export function renderDockBarCanvas(params: {
  ctx: CanvasRenderingContext2D;
  settings: DockSettings;
  panelImg?: HTMLImageElement | null;
  barBgPhotoImg?: HTMLImageElement | null;
  highQuality?: boolean;
}): void {
  const { ctx, settings, barBgPhotoImg = null, highQuality = true } = params;
  const barStyle = settings.barStyle ?? DEFAULT_DOCK_BAR_STYLE;
  const barAlpha = clamp(
    Number.isFinite(barStyle.barOpacity) ? barStyle.barOpacity : DEFAULT_DOCK_BAR_STYLE.barOpacity,
    0,
    100
  ) / 100;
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
  if (barAlpha <= 0) {
    ctx.restore();
    return;
  }

  let workCanvas: HTMLCanvasElement | null = null;
  let drawCtx: CanvasRenderingContext2D = ctx;
  if (barAlpha < 1 && typeof document !== 'undefined') {
    const candidate = document.createElement('canvas');
    candidate.width = DOCK_CANVAS_W;
    candidate.height = DOCK_CANVAS_H;
    const candidateCtx = candidate.getContext('2d');
    if (candidateCtx) {
      workCanvas = candidate;
      drawCtx = candidateCtx;
    } else {
      ctx.globalAlpha = barAlpha;
    }
  }

  drawCtx.save();
  drawCtx.imageSmoothingEnabled = true;
  drawCtx.imageSmoothingQuality = 'high';
  drawDockAmbientEffects(drawCtx, barStyle);

  if (barStyle.bgMode === 'panel') {
    renderProceduralDockPanel({
      ctx: drawCtx,
      boxX: DOCK_CAPSULE_X,
      boxY: DOCK_CAPSULE_Y,
      boxW: DOCK_CAPSULE_W,
      boxH: DOCK_CAPSULE_H,
      radius: barStyle.capsuleRadius,
      panelId: barStyle.panelId,
      opacityPct: barStyle.panelOpacity,
      rimWidth: Math.max(1.2, rimWidth),
      rimGloss: barStyle.rimGloss,
      highlight: settings.highlight,
      tintEnabled: barStyle.panelTintEnabled,
      tintColor: barStyle.panelTintColor,
      tintMode: barStyle.panelTintMode,
      extraBorder: barStyle.panelExtraBorder,
      highQuality,
    });
    drawCtx.restore();
  } else {
    const boxX = DOCK_CAPSULE_X;
    const boxY = DOCK_CAPSULE_Y;
    const boxW = DOCK_CAPSULE_W;
    const boxH = DOCK_CAPSULE_H;
    const radius = clamp(barStyle.capsuleRadius, 0, 112);

    // Clip strictly to capsule silhouette so edges & rounded corners stay sharp with zero outer shadow artifacts
    drawCtx.save();
    traceDockRoundRectPath(drawCtx, boxX, boxY, boxW, boxH, radius);
    drawCtx.clip();

    if (barStyle.bgMode === 'glass') {
      const t = clamp(settings.density / 100, 0, 1);
      const rgb = hexToRgb(settings.colorHex);
      const bgAlpha = 0.04 + Math.pow(t, 1.2) * 0.81;

      drawCtx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${bgAlpha.toFixed(3)})`;
      drawCtx.fillRect(boxX, boxY, boxW, boxH);
    } else {
      const bgCanvas = createDockBackdropCanvas(boxW, boxH, barStyle, barBgPhotoImg, highQuality);
      if (bgCanvas) {
        try {
          drawCtx.drawImage(bgCanvas, boxX, boxY, boxW, boxH);
        } finally {
          bgCanvas.width = 0;
          bgCanvas.height = 0;
        }
      }
    }

    if (hi > 0 && barStyle.bgMode === 'glass') {
      const gradTop = drawCtx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.55);
      gradTop.addColorStop(0, `rgba(255, 255, 255, ${(hi * 0.56).toFixed(3)})`);
      gradTop.addColorStop(0.35, `rgba(255, 255, 255, ${(hi * 0.12).toFixed(3)})`);
      gradTop.addColorStop(1, 'rgba(255, 255, 255, 0)');
      drawCtx.fillStyle = gradTop;
      drawCtx.fillRect(boxX, boxY, boxW, boxH * 0.55);

      const gradBot = drawCtx.createLinearGradient(boxX, boxY + boxH, boxX, boxY + boxH * 0.72);
      gradBot.addColorStop(0, `rgba(255, 255, 255, ${(hi * 0.3).toFixed(3)})`);
      gradBot.addColorStop(1, 'rgba(255, 255, 255, 0)');
      drawCtx.fillStyle = gradBot;
      drawCtx.fillRect(boxX, boxY + boxH * 0.72, boxW, boxH * 0.28);
    }

    drawDockRimGloss(drawCtx, boxX, boxY, boxW, boxH, radius, Math.max(barStyle.rimGloss, barStyle.reflectionStrength));

    strokeInnerGlassBorder(
      drawCtx,
      boxX,
      boxY,
      boxW,
      boxH,
      rimWidth,
      hi,
      (x, y, w, h) => traceDockRoundRectPath(drawCtx, x, y, w, h, Math.max(1, radius - rimWidth / 2))
    );

    drawCtx.restore();
    drawCtx.restore();
  }

  if (workCanvas) {
    try {
      ctx.globalAlpha = barAlpha;
      ctx.drawImage(workCanvas, 0, 0, DOCK_CANVAS_W, DOCK_CANVAS_H);
    } finally {
      workCanvas.width = 0;
      workCanvas.height = 0;
    }
  }

  ctx.restore();
}

/**
 * Removes visible 8-bit quantization steps from translucent Liquid Glass PNGs.
 *
 * The previous export pass only dithered RGB. That left the alpha gradient
 * quantized, so the horizontal bands remained visible when the transparent
 * PNG was composited over a wallpaper. Dither alpha as well as RGB; keep fully
 * transparent pixels and antialiased silhouette edges untouched.
 */
function applyLiquidGlassExportDither(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width === 0 || canvas.height === 0) return;
  try {
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = image.data;
    const width = image.width;
    const height = image.height;
    const noiseAt = (x: number, y: number, seed: number): number => {
      let value = Math.imul(x + seed * 0x9e3779b1, 0x85ebca6b) ^
        Math.imul(y + seed * 0xc2b2ae35, 0x27d4eb2f);
      value ^= value >>> 16;
      value = Math.imul(value, 0x7feb352d);
      value ^= value >>> 15;
      value = Math.imul(value, 0x846ca68b);
      value ^= value >>> 16;
      const sample = value & 7;
      return sample < 4 ? sample - 3 : sample - 4;
    };
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const alpha = data[i + 3];
        if (alpha < 24 || alpha > 248) continue;

        data[i] = Math.max(0, Math.min(255, data[i] + noiseAt(x, y, 1)));
        data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noiseAt(x, y, 7)));
        data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noiseAt(x, y, 13)));

        // Alpha is the missing channel: its quantization survives RGB-only noise
        // and appears as horizontal bands on different wallpaper backgrounds.
        data[i + 3] = Math.max(0, Math.min(255, alpha + Math.sign(noiseAt(x, y, 19))));
      }
    }
    ctx.putImageData(image, 0, 0);
  } catch {
    // Preserve the original render if pixel readback is unavailable.
  }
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
    if ((settings.barStyle ?? DEFAULT_DOCK_BAR_STYLE).panelTintEnabled) {
      applyLiquidGlassExportDither(canvas);
    }
    return canvas;
  }

  renderDockBarCanvas({
    ctx,
    settings,
    panelImg,
    barBgPhotoImg,
    highQuality: true,
  });
  if ((settings.barStyle ?? DEFAULT_DOCK_BAR_STYLE).panelTintEnabled) {
    applyLiquidGlassExportDither(canvas);
  }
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
    try {
      canvas.toBlob((blob) => {
        canvas.width = 0;
        canvas.height = 0;
        resolve(blob);
      }, 'image/png');
    } catch {
      canvas.width = 0;
      canvas.height = 0;
      resolve(null);
    }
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
  const canvas = renderDockOrIconCanvas(type, settings, bgPhotoImg, overlayImg, panelImg, barBgPhotoImg);
  try {
    return canvas.toDataURL('image/png');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}


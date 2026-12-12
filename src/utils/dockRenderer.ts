import type {
  DockBarBgMode,
  DockBarStyleSettings,
  DockBgPresetId,
  DockGlassMode,
  DockIconBgMode,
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
  drawIconRimGloss,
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
  shape: 'ios',
  padding: 0,
  bgMode: 'solid',
  iconOpacity: 100,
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
  { id: 'oneui', label: 'One UI' },
  { id: 'xiaomi', label: 'Xiaomi' },
  { id: 'author', label: 'Авторские' },
];

const DEFAULT_PANEL_BOX = {
  x: DOCK_CAPSULE_X,
  y: DOCK_CAPSULE_Y,
  w: DOCK_CAPSULE_W,
  h: DOCK_CAPSULE_H,
  r: DOCK_CAPSULE_RADIUS,
};

export const DOCK_PANEL_PRESETS: DockPanelPreset[] = [
  // --- iOS ---
  {
    id: 'crystal',
    group: 'ios',
    label: 'Кристальное стекло',
    sub: 'Линза, мениск и каустика',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 84,
      blur: 8,
      density: 16,
      highlight: 92,
      borderWidth: 2,
      colorHex: '#eef6ff',
      mode: 'liquid',
      icon: {
        shape: 'ios',
        bgMode: 'glass',
        solidColor: '#eef6ff',
        solidDepth: false,
        rimGloss: 78,
        backgroundOpacity: 100,
        showLiquidGlass: true,
      },
    },
  },
  {
    id: 'iosFrost',
    group: 'ios',
    label: 'Матовый иней',
    sub: 'Молочное рассеянное стекло',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 78,
      blur: 28,
      density: 42,
      highlight: 48,
      borderWidth: 1.5,
      colorHex: '#f1f5fb',
      mode: 'blur',
      icon: {
        shape: 'ios',
        bgMode: 'glass',
        solidColor: '#edf1f7',
        solidDepth: false,
        rimGloss: 45,
        backgroundOpacity: 100,
        showLiquidGlass: false,
      },
    },
  },
  {
    id: 'iosDarkGlass',
    group: 'ios',
    label: 'Тёмное стекло',
    sub: 'Тонированная оптика и блик',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 80,
      blur: 18,
      density: 58,
      highlight: 64,
      borderWidth: 1.8,
      colorHex: '#181c24',
      mode: 'liquid',
      icon: {
        shape: 'ios',
        bgMode: 'solid',
        solidColor: '#1b1f29',
        solidDepth: true,
        rimGloss: 68,
        backgroundOpacity: 88,
        showLiquidGlass: false,
      },
    },
  },

  // --- One UI ---
  {
    id: 'oneUiClean',
    group: 'oneui',
    label: 'Чистый свет',
    sub: 'Спокойный светлый сатин',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 62,
      blur: 24,
      density: 52,
      highlight: 22,
      borderWidth: 1.2,
      colorHex: '#f5f6f8',
      mode: 'blur',
      icon: {
        shape: 'squircle',
        bgMode: 'solid',
        solidColor: '#f4f6f9',
        solidDepth: false,
        rimGloss: 18,
        backgroundOpacity: 92,
        showLiquidGlass: false,
      },
    },
  },
  {
    id: 'pearl',
    group: 'oneui',
    label: 'Жемчужный мат',
    sub: 'Тёплый шёлковый перламутр',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 66,
      blur: 20,
      density: 48,
      highlight: 30,
      borderWidth: 1.4,
      colorHex: '#f6f1ea',
      mode: 'blur',
      icon: {
        shape: 'squircle',
        bgMode: 'solid',
        solidColor: '#f3ede5',
        solidDepth: false,
        rimGloss: 24,
        backgroundOpacity: 94,
        showLiquidGlass: false,
      },
    },
  },
  {
    id: 'oneUiDark',
    group: 'oneui',
    label: 'Спокойный сланец',
    sub: 'Сдержанный графитовый мат',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 62,
      blur: 22,
      density: 68,
      highlight: 18,
      borderWidth: 1.2,
      colorHex: '#23262e',
      mode: 'blur',
      icon: {
        shape: 'squircle',
        bgMode: 'solid',
        solidColor: '#252932',
        solidDepth: true,
        rimGloss: 22,
        backgroundOpacity: 95,
        showLiquidGlass: false,
      },
    },
  },

  // --- Xiaomi ---
  {
    id: 'xiaomiCrystal',
    group: 'xiaomi',
    label: 'Кристалл глубины',
    sub: 'Двойная полка и скольжение света',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 72,
      blur: 14,
      density: 28,
      highlight: 76,
      borderWidth: 2,
      colorHex: '#dceaff',
      mode: 'liquid',
      icon: {
        shape: 'squircle',
        bgMode: 'glass',
        solidColor: '#d9e8ff',
        solidDepth: false,
        rimGloss: 62,
        backgroundOpacity: 100,
        showLiquidGlass: true,
      },
    },
  },
  {
    id: 'smokyAcrylic',
    group: 'xiaomi',
    label: 'Дымчатый акрил',
    sub: 'Глубокий графит и диагональ',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 70,
      blur: 16,
      density: 62,
      highlight: 56,
      borderWidth: 1.8,
      colorHex: '#1c2331',
      mode: 'liquid',
      icon: {
        shape: 'squircle',
        bgMode: 'solid',
        solidColor: '#1d2433',
        solidDepth: true,
        rimGloss: 58,
        backgroundOpacity: 90,
        showLiquidGlass: false,
      },
    },
  },
  {
    id: 'aurora',
    group: 'xiaomi',
    label: 'Призма Авроры',
    sub: 'Хроматическое преломление',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 76,
      blur: 12,
      density: 32,
      highlight: 82,
      borderWidth: 2,
      colorHex: '#d8f3ff',
      mode: 'liquid',
      icon: {
        shape: 'squircle',
        bgMode: 'glass',
        solidColor: '#2b3e68',
        solidDepth: false,
        rimGloss: 72,
        backgroundOpacity: 100,
        showLiquidGlass: true,
      },
    },
  },

  // --- Авторские ---
  {
    id: 'silverRim',
    group: 'author',
    label: 'Шлифованный алюминий',
    sub: 'Микрошлифовка и двойной борт',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 56,
      blur: 4,
      density: 54,
      highlight: 72,
      borderWidth: 2.2,
      colorHex: '#d6dde6',
      mode: 'blur',
      icon: {
        shape: 'squircle',
        bgMode: 'solid',
        solidColor: '#cfd6df',
        solidDepth: true,
        rimGloss: 80,
        backgroundOpacity: 96,
        showLiquidGlass: false,
      },
    },
  },
  {
    id: 'titanium',
    group: 'author',
    label: 'Матовый титан',
    sub: 'Холодный металл с фаской',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 48,
      blur: 4,
      density: 74,
      highlight: 52,
      borderWidth: 2,
      colorHex: '#3c4654',
      mode: 'blur',
      icon: {
        shape: 'squircle',
        bgMode: 'solid',
        solidColor: '#37414f',
        solidDepth: true,
        rimGloss: 60,
        backgroundOpacity: 98,
        showLiquidGlass: false,
      },
    },
  },
  {
    id: 'midnight',
    group: 'author',
    label: 'Обсидиан глянец',
    sub: 'Чёрный лак и зеркальный срез',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 78,
      blur: 6,
      density: 86,
      highlight: 74,
      borderWidth: 1.8,
      colorHex: '#0c0f16',
      mode: 'liquid',
      icon: {
        shape: 'squircle',
        bgMode: 'solid',
        solidColor: '#12151d',
        solidDepth: true,
        rimGloss: 82,
        backgroundOpacity: 98,
        showLiquidGlass: false,
      },
    },
  },
  {
    id: 'neon',
    group: 'author',
    label: 'Неоновый контур',
    sub: 'Двойной световой кант',
    src: '',
    box: { ...DEFAULT_PANEL_BOX },
    harmony: {
      capsuleRadius: 78,
      blur: 10,
      density: 72,
      highlight: 84,
      borderWidth: 2.2,
      colorHex: '#201133',
      mode: 'liquid',
      icon: {
        shape: 'squircle',
        bgMode: 'solid',
        solidColor: '#1b112c',
        solidDepth: true,
        rimGloss: 88,
        backgroundOpacity: 94,
        showLiquidGlass: false,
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
      panelId: preset.id,
      capsuleRadius: h.capsuleRadius,
    },
    iconStyle: syncIcon
      ? {
          ...prevIcon,
          shape: h.icon.shape,
          bgMode: h.icon.bgMode,
          solidColor: h.icon.solidColor,
          solidDepth: h.icon.solidDepth,
          rimGloss: h.icon.rimGloss,
          backgroundOpacity: h.icon.backgroundOpacity,
          showLiquidGlass: h.icon.showLiquidGlass,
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
    referenceGradient: patch.referenceGradient
      ? cloneReferenceGradient(patch.referenceGradient)
      : prevBar.referenceGradient,
  };

  let iconChanged = false;
  const nextIcon: DockIconStyleSettings = { ...prevIcon };

  // When switching to procedural panel mode or changing panelId, harmonize icon with that preset
  if (
    (patch.bgMode === 'panel' || (patch.panelId !== undefined && nextBar.bgMode === 'panel')) &&
    patch.bgMode !== 'photo'
  ) {
    const preset =
      DOCK_PANEL_PRESETS.find((p) => p.id === nextBar.panelId) ?? DOCK_PANEL_PRESETS[0];
    const hIcon = preset.harmony.icon;
    nextIcon.shape = hIcon.shape;
    nextIcon.bgMode = hIcon.bgMode;
    nextIcon.solidColor = hIcon.solidColor;
    nextIcon.solidDepth = hIcon.solidDepth;
    nextIcon.rimGloss = hIcon.rimGloss;
    nextIcon.backgroundOpacity = hIcon.backgroundOpacity;
    nextIcon.showLiquidGlass = hIcon.showLiquidGlass;
    iconChanged = true;
  } else if (
    patch.bgMode === 'glass' ||
    patch.bgMode === 'solid' ||
    patch.bgMode === 'live'
  ) {
    nextIcon.bgMode = patch.bgMode;
    iconChanged = true;
  }
  // Note: patch.bgMode === 'photo' is intentionally NOT mirrored to iconStyle.bgMode
  // so uploading a dock bar photo never breaks or switches the icon's background.

  if (patch.capsuleRadius !== undefined && Number.isFinite(patch.capsuleRadius)) {
    nextIcon.shape = capsuleRadiusToIconShape(patch.capsuleRadius);
    iconChanged = true;
  }
  if (patch.solidColor !== undefined) {
    nextIcon.solidColor = patch.solidColor;
    iconChanged = true;
  }
  if (patch.solidDepth !== undefined) {
    nextIcon.solidDepth = patch.solidDepth;
    iconChanged = true;
  }
  if (patch.rimGloss !== undefined && Number.isFinite(patch.rimGloss)) {
    nextIcon.rimGloss = clamp(Math.round(patch.rimGloss), 0, 100);
    iconChanged = true;
  }
  if (patch.referenceGradient !== undefined) {
    nextIcon.referenceGradient = cloneReferenceGradient(patch.referenceGradient);
    iconChanged = true;
  }
  if (patch.panelOpacity !== undefined && Number.isFinite(patch.panelOpacity)) {
    nextIcon.backgroundOpacity = clamp(Math.round(patch.panelOpacity), 0, 100);
    iconChanged = true;
  }
  if (patch.showLiquidGlass !== undefined) {
    nextIcon.showLiquidGlass = patch.showLiquidGlass;
    iconChanged = true;
  }
  if (patch.glassEdge !== undefined && Number.isFinite(patch.glassEdge)) {
    nextIcon.glassEdge = clamp(Math.round(patch.glassEdge), 0, 100);
    iconChanged = true;
  }
  if (patch.glassWave !== undefined && Number.isFinite(patch.glassWave)) {
    nextIcon.glassWave = clamp(Math.round(patch.glassWave), 0, 100);
    iconChanged = true;
  }
  if (patch.panelTintEnabled !== undefined) {
    nextIcon.plateTintEnabled = patch.panelTintEnabled;
    iconChanged = true;
  }
  if (patch.panelTintColor !== undefined) {
    nextIcon.plateTintColor = patch.panelTintColor;
    iconChanged = true;
  }

  return {
    ...prev,
    barStyle: nextBar,
    iconStyle: iconChanged ? nextIcon : prevIcon,
  };
}

/**
 * Pure one-pass reducer: applies a partial Dock Icon style patch and automatically
 * harmonizes only the corresponding paired visual parameters of the Dock Bar.
 * Never mutates user photos, overlays (`overlay*`), `iconSize`, `bgPreset`,
 * `barStyle.panelId`, `barStyle.panelExtraBorder`, `barStyle.bgPhoto*`, or export dimensions.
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
    referenceGradient: patch.referenceGradient
      ? cloneReferenceGradient(patch.referenceGradient)
      : prevIcon.referenceGradient,
  };

  let barChanged = false;
  const nextBar: DockBarStyleSettings = { ...prevBar };

  if (
    patch.bgMode === 'glass' ||
    patch.bgMode === 'solid' ||
    patch.bgMode === 'live'
  ) {
    nextBar.bgMode = patch.bgMode;
    barChanged = true;
  }
  // Note: patch.bgMode === 'photo' is intentionally NOT mirrored to barStyle.bgMode
  // so uploading an icon photo never breaks or switches the dock bar's background.

  if (patch.shape !== undefined) {
    nextBar.capsuleRadius = iconShapeToCapsuleRadius(patch.shape);
    barChanged = true;
  }
  if (patch.solidColor !== undefined) {
    nextBar.solidColor = patch.solidColor;
    barChanged = true;
  }
  if (patch.solidDepth !== undefined) {
    nextBar.solidDepth = patch.solidDepth;
    barChanged = true;
  }
  if (patch.rimGloss !== undefined && Number.isFinite(patch.rimGloss)) {
    nextBar.rimGloss = clamp(Math.round(patch.rimGloss), 0, 100);
    barChanged = true;
  }
  if (patch.referenceGradient !== undefined) {
    nextBar.referenceGradient = cloneReferenceGradient(patch.referenceGradient);
    barChanged = true;
  }
  if (patch.backgroundOpacity !== undefined && Number.isFinite(patch.backgroundOpacity)) {
    nextBar.panelOpacity = clamp(Math.round(patch.backgroundOpacity), 0, 200);
    barChanged = true;
  }
  if (patch.showLiquidGlass !== undefined) {
    nextBar.showLiquidGlass = patch.showLiquidGlass;
    barChanged = true;
  }
  if (patch.glassEdge !== undefined && Number.isFinite(patch.glassEdge)) {
    nextBar.glassEdge = clamp(Math.round(patch.glassEdge), 0, 100);
    barChanged = true;
  }
  if (patch.glassWave !== undefined && Number.isFinite(patch.glassWave)) {
    nextBar.glassWave = clamp(Math.round(patch.glassWave), 0, 100);
    barChanged = true;
  }
  if (patch.plateTintEnabled !== undefined) {
    nextBar.panelTintEnabled = patch.plateTintEnabled;
    barChanged = true;
  }
  if (patch.plateTintColor !== undefined) {
    nextBar.panelTintColor = patch.plateTintColor;
    barChanged = true;
  }

  return {
    ...prev,
    barStyle: barChanged ? nextBar : prevBar,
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
  bgMode: 'solid',
  barOpacity: 100,
  panelId: 'crystal',
  panelOpacity: 100,
  panelTintEnabled: false,
  panelTintColor: '#ffffff',
  panelExtraBorder: false,
  capsuleRadius: DOCK_CAPSULE_RADIUS,
  rimGloss: 0,
  reflectionStrength: 62,
  reflectionAngle: 318,
  reflectionWidth: 42,
  surfaceRoughness: 18,
  glowIntensity: 0,
  glowColor: '#9bdcff',
  shadowDepth: 42,
  shadowSoftness: 68,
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
    backgroundCss: 'linear-gradient(90deg, #eef0f3 0 50%, #171a20 50% 100%)',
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
        : obj.shape === 'magicos'
          ? 'squircle'
          : DEFAULT_DOCK_ICON_STYLE.shape,
    padding: clampInt(obj.padding, 0, 16, DEFAULT_DOCK_ICON_STYLE.padding),
    bgMode:
      typeof obj.bgMode === 'string' && VALID_BG_MODES.has(obj.bgMode as DockIconBgMode)
        ? (obj.bgMode as DockIconBgMode)
        : DEFAULT_DOCK_ICON_STYLE.bgMode,
    iconOpacity: clampInt(obj.iconOpacity, 0, 100, DEFAULT_DOCK_ICON_STYLE.iconOpacity),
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
    barOpacity: clampInt(obj.barOpacity, 0, 100, DEFAULT_DOCK_BAR_STYLE.barOpacity),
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
    reflectionStrength: clampInt(obj.reflectionStrength, 0, 100, DEFAULT_DOCK_BAR_STYLE.reflectionStrength),
    reflectionAngle: clampInt(obj.reflectionAngle, 0, 360, DEFAULT_DOCK_BAR_STYLE.reflectionAngle),
    reflectionWidth: clampInt(obj.reflectionWidth, 10, 100, DEFAULT_DOCK_BAR_STYLE.reflectionWidth),
    surfaceRoughness: clampInt(obj.surfaceRoughness, 0, 100, DEFAULT_DOCK_BAR_STYLE.surfaceRoughness),
    glowIntensity: clampInt(obj.glowIntensity, 0, 100, DEFAULT_DOCK_BAR_STYLE.glowIntensity),
    glowColor: typeof obj.glowColor === 'string' && HEX_COLOR_RE.test(obj.glowColor) ? obj.glowColor : DEFAULT_DOCK_BAR_STYLE.glowColor,
    shadowDepth: clampInt(obj.shadowDepth, 0, 100, DEFAULT_DOCK_BAR_STYLE.shadowDepth),
    shadowSoftness: clampInt(obj.shadowSoftness, 0, 100, DEFAULT_DOCK_BAR_STYLE.shadowSoftness),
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
  const iconAlpha = clamp(
    Number.isFinite(iconStyle.iconOpacity) ? iconStyle.iconOpacity : DEFAULT_DOCK_ICON_STYLE.iconOpacity,
    0,
    100
  ) / 100;

  ctx.save();
  ctx.clearRect(0, 0, fullSize, fullSize);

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

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  traceIconShapePath(ctx, iconStyle.shape, padPx, padPx, innerSize, innerSize);
  ctx.clip();

  if (iconAlpha > 0) {
    let bgWorkCanvas: HTMLCanvasElement | null = null;
    let bgCtx: CanvasRenderingContext2D = ctx;
    if (iconAlpha < 1 && typeof document !== 'undefined') {
      const candidate = document.createElement('canvas');
      candidate.width = fullSize;
      candidate.height = fullSize;
      const candidateCtx = candidate.getContext('2d');
      if (candidateCtx) {
        bgWorkCanvas = candidate;
        bgCtx = candidateCtx;
        bgCtx.imageSmoothingEnabled = true;
        bgCtx.imageSmoothingQuality = 'high';
        bgCtx.save();
        traceIconShapePath(bgCtx, iconStyle.shape, padPx, padPx, innerSize, innerSize);
        bgCtx.clip();
      } else {
        ctx.save();
        ctx.globalAlpha = iconAlpha;
      }
    }

    if (iconStyle.bgMode === 'glass') {
      if (!glassBackdropRenderedByCss) {
        const t = clamp(settings.density / 100, 0, 1);
        const rgb = hexToRgb(settings.colorHex);
        const bgAlpha = 0.04 + Math.pow(t, 1.2) * 0.81;
        bgCtx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${bgAlpha.toFixed(3)})`;
        bgCtx.fillRect(padPx, padPx, innerSize, innerSize);
      }

      if (hi > 0) {
        const gradTop = bgCtx.createLinearGradient(padPx, padPx, padPx, padPx + innerSize * 0.55);
        gradTop.addColorStop(0, `rgba(255, 255, 255, ${(hi * 0.56).toFixed(3)})`);
        gradTop.addColorStop(0.35, `rgba(255, 255, 255, ${(hi * 0.12).toFixed(3)})`);
        gradTop.addColorStop(1, 'rgba(255, 255, 255, 0)');
        bgCtx.fillStyle = gradTop;
        bgCtx.fillRect(padPx, padPx, innerSize, innerSize * 0.55);

        const gradBot = bgCtx.createLinearGradient(padPx, padPx + innerSize, padPx, padPx + innerSize * 0.72);
        gradBot.addColorStop(0, `rgba(255, 255, 255, ${(hi * 0.3).toFixed(3)})`);
        gradBot.addColorStop(1, 'rgba(255, 255, 255, 0)');
        bgCtx.fillStyle = gradBot;
        bgCtx.fillRect(padPx, padPx + innerSize * 0.72, innerSize, innerSize * 0.28);
      }
    } else {
      const bgCanvas = createIconBackdropCanvas(innerSize, iconStyle, bgPhotoImg, highQuality);
      if (bgCanvas) {
        bgCtx.globalAlpha = clamp(iconStyle.backgroundOpacity ?? 100, 0, 100) / 100;
        bgCtx.drawImage(bgCanvas, padPx, padPx, innerSize, innerSize);
        bgCtx.globalAlpha = 1;
      }
    }

    drawIconRimGloss(bgCtx, fullSize, padPx, innerSize, iconStyle.shape, iconStyle.rimGloss);

    strokeInnerGlassBorder(
      bgCtx,
      padPx,
      padPx,
      innerSize,
      innerSize,
      rimWidth,
      hi,
      (x, y, w, h) => traceIconShapePath(bgCtx, iconStyle.shape, x, y, w, h)
    );

    if (bgWorkCanvas) {
      bgCtx.restore();
      try {
        ctx.save();
        ctx.globalAlpha = iconAlpha;
        ctx.drawImage(bgWorkCanvas, 0, 0, fullSize, fullSize);
        ctx.restore();
      } finally {
        bgWorkCanvas.width = 0;
        bgWorkCanvas.height = 0;
      }
    } else if (iconAlpha < 1) {
      ctx.restore();
    }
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

  ctx.restore();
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

function drawDeterministicFrostTexture(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  alpha: number,
  step: number
): void {
  ctx.save();
  for (let py = y; py < y + h; py += step) {
    const rowPhase = Math.sin(py * 0.37) * 0.5 + 0.5;
    for (let px = x; px < x + w; px += step) {
      const n = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
      const frac = n - Math.floor(n);
      if (frac > 0.62) {
        const bright = frac > 0.82 ? 255 : 225;
        ctx.fillStyle = `rgba(${bright},${bright},${bright},${(alpha * (0.4 + rowPhase * 0.6)).toFixed(4)})`;
        ctx.fillRect(px, py, step, step);
      }
    }
  }
  ctx.restore();
}

function drawBrushedMetalStreaks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  brightAlpha: number,
  darkAlpha: number,
  step: number
): void {
  ctx.save();
  for (let row = 0; row < h; row += step) {
    const wave = Math.sin(row * 0.63) + Math.cos(row * 1.91) * 0.6 + Math.sin(row * 3.7) * 0.35;
    if (wave > 0.25) {
      ctx.fillStyle = `rgba(255,255,255,${(brightAlpha * Math.min(1, wave * 0.6)).toFixed(4)})`;
      ctx.fillRect(x, y + row, w, step);
    } else if (wave < -0.3) {
      ctx.fillStyle = `rgba(10,16,28,${(darkAlpha * Math.min(1, Math.abs(wave) * 0.6)).toFixed(4)})`;
      ctx.fillRect(x, y + row, w, step);
    }
  }
  ctx.restore();
}

/**
 * Multi-layered procedural Dock Bar surface renderer.
 * Strictly clips and strokes within the exact capsule rect (boxX, boxY, boxW, boxH).
 */
export function renderProceduralDockPanel(params: {
  ctx: CanvasRenderingContext2D;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  radius: number;
  panelId: DockPanelPresetId;
  opacityPct: number;
  rimWidth: number;
  rimGloss?: number;
  tintEnabled?: boolean;
  tintColor?: string;
  extraBorder?: boolean;
  reflectionStrength?: number;
  reflectionAngle?: number;
  reflectionWidth?: number;
  surfaceRoughness?: number;
  density?: number;
  highQuality?: boolean;
}): void {
  const {
    ctx,
    boxX,
    boxY,
    boxW,
    boxH,
    panelId,
    opacityPct,
    rimWidth,
    rimGloss = 0,
    tintEnabled = false,
    tintColor = '#ffffff',
    extraBorder = false,
    reflectionStrength = 0,
    reflectionAngle = 318,
    reflectionWidth = 42,
    surfaceRoughness = 18,
    density = 60,
    highQuality = true,
  } = params;
  const r = clamp(params.radius, 0, Math.min(boxW, boxH) / 2);
  const scale = boxW / DOCK_CAPSULE_W;
  const op = clamp(opacityPct, 30, 200) / 100;
  const baseAlpha = Math.min(1, op) * (0.55 + clamp(density, 0, 100) / 100 * 0.45);
  const boost = op > 1 ? Math.min(0.45, (op - 1) * 0.45) : 0;
  const lw = Math.max(0.9, rimWidth * scale);

  ctx.save();
  traceDockRoundRectPath(ctx, boxX, boxY, boxW, boxH, r);
  ctx.clip();
  ctx.globalAlpha = baseAlpha;

  if (panelId === 'crystal') {
    // iOS Liquid Crystal: airy translucent optical lens with bright top meniscus & soft bottom caustic
    const base = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    base.addColorStop(0, `rgba(240,248,255,${(0.38 + boost).toFixed(3)})`);
    base.addColorStop(0.28, `rgba(225,238,255,${(0.16 + boost * 0.6).toFixed(3)})`);
    base.addColorStop(0.72, `rgba(210,228,250,${(0.14 + boost * 0.6).toFixed(3)})`);
    base.addColorStop(1, `rgba(245,250,255,${(0.32 + boost).toFixed(3)})`);
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    // Top optical meniscus highlight
    const meniscus = ctx.createRadialGradient(
      boxX + boxW * 0.5,
      boxY - boxH * 0.35,
      boxH * 0.15,
      boxX + boxW * 0.5,
      boxY + boxH * 0.05,
      boxW * 0.56
    );
    meniscus.addColorStop(0, 'rgba(255,255,255,0.68)');
    meniscus.addColorStop(0.42, 'rgba(255,255,255,0.18)');
    meniscus.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = meniscus;
    ctx.fillRect(boxX, boxY, boxW, boxH * 0.55);

    // Subtle left-to-right lens refraction caustic band
    const band = ctx.createLinearGradient(boxX, boxY + boxH * 0.72, boxX, boxY + boxH);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.55, 'rgba(195,228,255,0.22)');
    band.addColorStop(1, 'rgba(255,255,255,0.48)');
    ctx.fillStyle = band;
    ctx.fillRect(boxX, boxY + boxH * 0.72, boxW, boxH * 0.28);

    // Side prism bloom
    const leftGlow = ctx.createRadialGradient(boxX, boxY + boxH * 0.5, 0, boxX, boxY + boxH * 0.5, boxH * 0.9);
    leftGlow.addColorStop(0, 'rgba(255,255,255,0.34)');
    leftGlow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = leftGlow;
    ctx.fillRect(boxX, boxY, boxH, boxH);
  } else if (panelId === 'iosFrost') {
    // iOS Frosted Ice: milky diffused frosted glass with delicate crystalline micro-grain
    const base = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    base.addColorStop(0, `rgba(248,250,255,${(0.64 + boost * 0.5).toFixed(3)})`);
    base.addColorStop(0.5, `rgba(235,241,249,${(0.52 + boost * 0.5).toFixed(3)})`);
    base.addColorStop(1, `rgba(222,231,243,${(0.62 + boost * 0.5).toFixed(3)})`);
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    drawDeterministicFrostTexture(ctx, boxX, boxY, boxW, boxH, 0.08, highQuality ? 4 : 8);

    const topVeil = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.36);
    topVeil.addColorStop(0, 'rgba(255,255,255,0.42)');
    topVeil.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topVeil;
    ctx.fillRect(boxX, boxY, boxW, boxH * 0.36);
  } else if (panelId === 'iosDarkGlass') {
    // iOS Dark Glass: deep smoked optical lens with crisp specular rim
    const base = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    base.addColorStop(0, `rgba(38,44,58,${(0.68 + boost * 0.4).toFixed(3)})`);
    base.addColorStop(0.45, `rgba(18,22,30,${(0.58 + boost * 0.4).toFixed(3)})`);
    base.addColorStop(1, `rgba(12,15,22,${(0.74 + boost * 0.4).toFixed(3)})`);
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const sheen = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.42);
    sheen.addColorStop(0, 'rgba(230,242,255,0.28)');
    sheen.addColorStop(0.25, 'rgba(220,235,255,0.08)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(boxX, boxY, boxW, boxH * 0.42);

    const bounce = ctx.createLinearGradient(boxX, boxY + boxH * 0.78, boxX, boxY + boxH);
    bounce.addColorStop(0, 'rgba(180,210,255,0)');
    bounce.addColorStop(1, 'rgba(180,210,255,0.16)');
    ctx.fillStyle = bounce;
    ctx.fillRect(boxX, boxY + boxH * 0.78, boxW, boxH * 0.22);
  } else if (panelId === 'oneUiClean') {
    // One UI Clean Light: restrained calm matte satin surface, minimal glare
    const base = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    base.addColorStop(0, `rgba(247,248,251,${(0.84 + boost * 0.25).toFixed(3)})`);
    base.addColorStop(1, `rgba(234,237,243,${(0.88 + boost * 0.2).toFixed(3)})`);
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const softShade = ctx.createLinearGradient(boxX, boxY + boxH * 0.84, boxX, boxY + boxH);
    softShade.addColorStop(0, 'rgba(15,23,42,0)');
    softShade.addColorStop(1, 'rgba(15,23,42,0.06)');
    ctx.fillStyle = softShade;
    ctx.fillRect(boxX, boxY + boxH * 0.84, boxW, boxH * 0.16);
  } else if (panelId === 'pearl') {
    // One UI Pearl Matte: warm silk pearlescent matte finish
    const base = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    base.addColorStop(0, `rgba(252,247,240,${(0.82 + boost * 0.25).toFixed(3)})`);
    base.addColorStop(0.5, `rgba(246,243,248,${(0.78 + boost * 0.25).toFixed(3)})`);
    base.addColorStop(1, `rgba(235,238,244,${(0.84 + boost * 0.25).toFixed(3)})`);
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const silk = ctx.createRadialGradient(
      boxX + boxW * 0.3,
      boxY + boxH * 0.15,
      0,
      boxX + boxW * 0.3,
      boxY + boxH * 0.15,
      boxW * 0.65
    );
    silk.addColorStop(0, 'rgba(255,252,245,0.38)');
    silk.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = silk;
    ctx.fillRect(boxX, boxY, boxW, boxH);
  } else if (panelId === 'oneUiDark') {
    // One UI Calm Slate: uniform soft charcoal matte, clean geometry
    const base = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    base.addColorStop(0, `rgba(45,49,58,${(0.86 + boost * 0.2).toFixed(3)})`);
    base.addColorStop(1, `rgba(31,34,42,${(0.90 + boost * 0.18).toFixed(3)})`);
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const softLift = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.22);
    softLift.addColorStop(0, 'rgba(255,255,255,0.07)');
    softLift.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = softLift;
    ctx.fillRect(boxX, boxY, boxW, boxH * 0.22);
  } else if (panelId === 'xiaomiCrystal') {
    // Xiaomi / HyperOS Depth Crystal: expressive layered translucency + inner recessed shelf + diagonal sweep
    const base = ctx.createLinearGradient(boxX, boxY, boxX + boxW * 0.85, boxY + boxH);
    base.addColorStop(0, `rgba(210,234,255,${(0.40 + boost * 0.6).toFixed(3)})`);
    base.addColorStop(0.5, `rgba(235,244,255,${(0.24 + boost * 0.5).toFixed(3)})`);
    base.addColorStop(1, `rgba(182,216,255,${(0.42 + boost * 0.6).toFixed(3)})`);
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    // Diagonal light sweep
    const sweep = ctx.createLinearGradient(boxX + boxW * 0.12, boxY, boxX + boxW * 0.58, boxY + boxH);
    sweep.addColorStop(0, 'rgba(255,255,255,0)');
    sweep.addColorStop(0.45, 'rgba(255,255,255,0.32)');
    sweep.addColorStop(0.55, 'rgba(255,255,255,0.12)');
    sweep.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sweep;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    // Inner recessed glass shelf
    const inset = Math.max(2, 10 * scale);
    ctx.save();
    traceDockRoundRectPath(ctx, boxX + inset, boxY + inset, boxW - inset * 2, boxH - inset * 2, Math.max(2, r - inset));
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = Math.max(0.75, 1.5 * scale);
    ctx.stroke();
    ctx.restore();
  } else if (panelId === 'smokyAcrylic') {
    // Xiaomi Smoky Acrylic: deep translucent graphite with crisp diagonal highlight
    const base = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    base.addColorStop(0, `rgba(34,42,58,${(0.74 + boost * 0.35).toFixed(3)})`);
    base.addColorStop(0.52, `rgba(20,26,38,${(0.68 + boost * 0.35).toFixed(3)})`);
    base.addColorStop(1, `rgba(10,14,22,${(0.84 + boost * 0.25).toFixed(3)})`);
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const diag = ctx.createLinearGradient(boxX, boxY, boxX + boxW * 0.72, boxY + boxH * 0.9);
    diag.addColorStop(0, 'rgba(186,220,255,0.22)');
    diag.addColorStop(0.38, 'rgba(255,255,255,0.06)');
    diag.addColorStop(0.42, 'rgba(255,255,255,0)');
    diag.addColorStop(1, 'rgba(110,165,255,0.14)');
    ctx.fillStyle = diag;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const inset = Math.max(2, 8 * scale);
    ctx.save();
    traceDockRoundRectPath(ctx, boxX + inset, boxY + inset, boxW - inset * 2, boxH - inset * 2, Math.max(2, r - inset));
    ctx.strokeStyle = 'rgba(195,220,255,0.18)';
    ctx.lineWidth = Math.max(0.75, 1.2 * scale);
    ctx.stroke();
    ctx.restore();
  } else if (panelId === 'aurora') {
    // Xiaomi Aurora Prism: iridescent chromatic glass refraction
    const base = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    base.addColorStop(0, `rgba(56,189,248,${(0.46 + boost * 0.4).toFixed(3)})`);
    base.addColorStop(0.35, `rgba(129,140,248,${(0.38 + boost * 0.4).toFixed(3)})`);
    base.addColorStop(0.68, `rgba(192,132,252,${(0.42 + boost * 0.4).toFixed(3)})`);
    base.addColorStop(1, `rgba(45,212,191,${(0.48 + boost * 0.4).toFixed(3)})`);
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const prismL = ctx.createRadialGradient(boxX + boxW * 0.16, boxY + boxH * 0.12, 0, boxX + boxW * 0.16, boxY + boxH * 0.12, boxW * 0.42);
    prismL.addColorStop(0, 'rgba(165,243,252,0.52)');
    prismL.addColorStop(1, 'rgba(165,243,252,0)');
    ctx.fillStyle = prismL;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const prismR = ctx.createRadialGradient(boxX + boxW * 0.84, boxY + boxH * 0.88, 0, boxX + boxW * 0.84, boxY + boxH * 0.88, boxW * 0.42);
    prismR.addColorStop(0, 'rgba(244,114,182,0.42)');
    prismR.addColorStop(1, 'rgba(244,114,182,0)');
    ctx.fillStyle = prismR;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const glassTop = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.44);
    glassTop.addColorStop(0, 'rgba(255,255,255,0.44)');
    glassTop.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glassTop;
    ctx.fillRect(boxX, boxY, boxW, boxH * 0.44);
  } else if (panelId === 'silverRim') {
    // Author: Brushed Aluminum with procedural metallic streaks and machined double bezel
    const metal = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    metal.addColorStop(0, 'rgba(218,225,234,0.92)');
    metal.addColorStop(0.28, 'rgba(242,246,251,0.94)');
    metal.addColorStop(0.54, 'rgba(176,187,202,0.90)');
    metal.addColorStop(0.78, 'rgba(232,238,245,0.94)');
    metal.addColorStop(1, 'rgba(155,168,184,0.92)');
    ctx.fillStyle = metal;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    drawBrushedMetalStreaks(ctx, boxX, boxY, boxW, boxH, 0.16, 0.08, highQuality ? 2 : 3);

    const inset = Math.max(2, 9 * scale);
    ctx.save();
    traceDockRoundRectPath(ctx, boxX + inset, boxY + inset, boxW - inset * 2, boxH - inset * 2, Math.max(2, r - inset));
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = Math.max(0.8, 1.8 * scale);
    ctx.stroke();
    ctx.restore();
  } else if (panelId === 'titanium') {
    // Author: Matte Titanium with cold satin volume & recessed chamfer groove
    const base = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    base.addColorStop(0, 'rgba(92,104,122,0.94)');
    base.addColorStop(0.42, 'rgba(62,72,88,0.95)');
    base.addColorStop(1, 'rgba(34,42,54,0.97)');
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    drawBrushedMetalStreaks(ctx, boxX, boxY, boxW, boxH, 0.08, 0.14, highQuality ? 2 : 4);

    // Anodized sheen highlight across center
    const sheen = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.32, 'rgba(220,235,255,0.16)');
    sheen.addColorStop(0.68, 'rgba(255,255,255,0.03)');
    sheen.addColorStop(1, 'rgba(220,235,255,0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    // Recessed chamfer groove
    const inset = Math.max(2, 11 * scale);
    ctx.save();
    traceDockRoundRectPath(ctx, boxX + inset, boxY + inset, boxW - inset * 2, boxH - inset * 2, Math.max(2, r - inset));
    ctx.strokeStyle = 'rgba(10,14,22,0.52)';
    ctx.lineWidth = Math.max(1, 2.2 * scale);
    ctx.stroke();
    traceDockRoundRectPath(
      ctx,
      boxX + inset + 1.5 * scale,
      boxY + inset + 1.5 * scale,
      boxW - (inset + 1.5 * scale) * 2,
      boxH - (inset + 1.5 * scale) * 2,
      Math.max(1, r - inset - 1.5 * scale)
    );
    ctx.strokeStyle = 'rgba(215,228,245,0.28)';
    ctx.lineWidth = Math.max(0.6, 1 * scale);
    ctx.stroke();
    ctx.restore();
  } else if (panelId === 'midnight') {
    // Author: Obsidian Gloss with sharp piano-black mirror cut
    const base = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    base.addColorStop(0, 'rgba(22,26,36,0.96)');
    base.addColorStop(0.49, 'rgba(10,12,18,0.97)');
    base.addColorStop(0.51, 'rgba(3,4,8,0.99)');
    base.addColorStop(1, 'rgba(12,15,24,0.98)');
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    // Crisp upper lacquer reflection
    const mirror = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.48);
    mirror.addColorStop(0, 'rgba(255,255,255,0.26)');
    mirror.addColorStop(0.65, 'rgba(200,220,255,0.06)');
    mirror.addColorStop(1, 'rgba(255,255,255,0.11)');
    ctx.fillStyle = mirror;
    ctx.fillRect(boxX, boxY, boxW, boxH * 0.48);

    // Subtle cool lower reflection
    const foot = ctx.createLinearGradient(boxX, boxY + boxH * 0.85, boxX, boxY + boxH);
    foot.addColorStop(0, 'rgba(148,163,184,0)');
    foot.addColorStop(1, 'rgba(148,163,184,0.16)');
    ctx.fillStyle = foot;
    ctx.fillRect(boxX, boxY + boxH * 0.85, boxW, boxH * 0.15);
  } else {
    // Author: Neon Contour — deep dark violet glass with dual cyan-magenta inner glow
    const base = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    base.addColorStop(0, 'rgba(24,14,48,0.88)');
    base.addColorStop(0.5, 'rgba(15,16,38,0.86)');
    base.addColorStop(1, 'rgba(14,28,50,0.88)');
    ctx.fillStyle = base;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const glowL = ctx.createRadialGradient(boxX + boxW * 0.12, boxY + boxH * 0.5, 0, boxX + boxW * 0.12, boxY + boxH * 0.5, boxW * 0.35);
    glowL.addColorStop(0, 'rgba(232,121,249,0.28)');
    glowL.addColorStop(1, 'rgba(232,121,249,0)');
    ctx.fillStyle = glowL;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const glowR = ctx.createRadialGradient(boxX + boxW * 0.88, boxY + boxH * 0.5, 0, boxX + boxW * 0.88, boxY + boxH * 0.5, boxW * 0.35);
    glowR.addColorStop(0, 'rgba(34,211,238,0.26)');
    glowR.addColorStop(1, 'rgba(34,211,238,0)');
    ctx.fillStyle = glowR;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const topGlow = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.35);
    topGlow.addColorStop(0, 'rgba(255,255,255,0.18)');
    topGlow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(boxX, boxY, boxW, boxH * 0.35);
  }

  // Optional user color tint (applied gently inside clipped capsule)
  if (tintEnabled && tintColor) {
    const rgb = hexToRgb(tintColor);
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.34)`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.restore();
  }

  // Tunable optical reflection sweep, clipped to the panel silhouette.
  if (reflectionStrength > 0) {
    const reflect = clamp(reflectionStrength / 100, 0, 1);
    const angle = (reflectionAngle * Math.PI) / 180;
    const span = Math.hypot(boxW, boxH) * 0.62;
    const cx = boxX + boxW * 0.5;
    const cy = boxY + boxH * 0.5;
    const dx = Math.cos(angle) * span;
    const dy = Math.sin(angle) * span;
    const sweep = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    const half = clamp(reflectionWidth / 100, 0.1, 1) * 0.22;
    sweep.addColorStop(0, 'rgba(255,255,255,0)');
    sweep.addColorStop(Math.max(0.05, 0.5 - half), 'rgba(255,255,255,0)');
    sweep.addColorStop(0.5, `rgba(255,255,255,${(0.34 * reflect).toFixed(3)})`);
    sweep.addColorStop(Math.min(0.95, 0.5 + half), 'rgba(255,255,255,0)');
    sweep.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sweep;
    ctx.fillRect(boxX, boxY, boxW, boxH);
  }

  // Material microstructure: a restrained deterministic grain gives frosted
  // glass a tactile surface without random flicker between preview frames.
  if (surfaceRoughness > 0) {
    const grainAlpha = (clamp(surfaceRoughness, 0, 100) / 100) * 0.075;
    drawDeterministicFrostTexture(ctx, boxX, boxY, boxW, boxH, grainAlpha, highQuality ? 5 : 10);
  }

  // Optional user rim gloss slider
  if (rimGloss > 0) {
    drawDockRimGloss(ctx, boxX, boxY, boxW, boxH, r, rimGloss);
  }

  // Signature style edge border strictly inside the capsule
  ctx.save();
  const half = lw / 2;
  traceDockRoundRectPath(ctx, boxX + half, boxY + half, boxW - lw, boxH - lw, Math.max(0.5, r - half));
  ctx.lineWidth = lw;
  if (panelId === 'neon') {
    const neonEdge = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    neonEdge.addColorStop(0, 'rgba(232,121,249,0.96)');
    neonEdge.addColorStop(0.5, 'rgba(167,139,250,0.88)');
    neonEdge.addColorStop(1, 'rgba(34,211,238,0.96)');
    ctx.shadowColor = 'rgba(192,132,252,0.85)';
    ctx.shadowBlur = Math.max(4, 16 * scale);
    ctx.strokeStyle = neonEdge;
    ctx.stroke();
  } else if (panelId === 'aurora') {
    const edge = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    edge.addColorStop(0, 'rgba(186,230,253,0.92)');
    edge.addColorStop(0.5, 'rgba(255,255,255,0.68)');
    edge.addColorStop(1, 'rgba(249,168,212,0.90)');
    ctx.strokeStyle = edge;
    ctx.stroke();
  } else if (panelId === 'oneUiClean' || panelId === 'pearl') {
    const edge = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    edge.addColorStop(0, 'rgba(255,255,255,0.85)');
    edge.addColorStop(1, 'rgba(15,23,42,0.12)');
    ctx.strokeStyle = edge;
    ctx.stroke();
  } else if (panelId === 'oneUiDark') {
    const edge = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    edge.addColorStop(0, 'rgba(255,255,255,0.18)');
    edge.addColorStop(1, 'rgba(255,255,255,0.05)');
    ctx.strokeStyle = edge;
    ctx.stroke();
  } else if (panelId === 'silverRim') {
    const edge = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    edge.addColorStop(0, 'rgba(255,255,255,0.95)');
    edge.addColorStop(0.5, 'rgba(148,163,184,0.65)');
    edge.addColorStop(1, 'rgba(255,255,255,0.88)');
    ctx.strokeStyle = edge;
    ctx.stroke();
  } else if (panelId === 'titanium') {
    const edge = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    edge.addColorStop(0, 'rgba(226,232,240,0.58)');
    edge.addColorStop(0.5, 'rgba(100,116,139,0.28)');
    edge.addColorStop(1, 'rgba(15,23,42,0.72)');
    ctx.strokeStyle = edge;
    ctx.stroke();
  } else {
    const edge = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    edge.addColorStop(0, 'rgba(255,255,255,0.88)');
    edge.addColorStop(0.48, 'rgba(255,255,255,0.24)');
    edge.addColorStop(1, 'rgba(255,255,255,0.68)');
    ctx.strokeStyle = edge;
    ctx.stroke();
  }
  ctx.restore();

  if (extraBorder) {
    ctx.save();
    const extraOffset = lw + Math.max(1.2, 2.5 * scale);
    traceDockRoundRectPath(
      ctx,
      boxX + extraOffset,
      boxY + extraOffset,
      boxW - extraOffset * 2,
      boxH - extraOffset * 2,
      Math.max(0.5, r - extraOffset)
    );
    ctx.lineWidth = Math.max(0.75, 1.4 * scale);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawDockAmbientEffects(ctx: CanvasRenderingContext2D, barStyle: DockBarStyleSettings, phase: 'shadow' | 'glow'): void {
  const x = DOCK_CAPSULE_X;
  const y = DOCK_CAPSULE_Y;
  const w = DOCK_CAPSULE_W;
  const h = DOCK_CAPSULE_H;
  const radius = clamp(barStyle.capsuleRadius, 0, 112);
  const shadow = clamp(barStyle.shadowDepth, 0, 100) / 100;
  const glow = clamp(barStyle.glowIntensity, 0, 100) / 100;
  if (phase === 'shadow' && shadow > 0) {
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${(0.12 + shadow * 0.38).toFixed(3)})`;
    ctx.shadowBlur = 2 + (clamp(barStyle.shadowSoftness, 0, 100) / 100) * 34;
    ctx.shadowOffsetY = 2 + shadow * 8;
    ctx.fillStyle = 'rgba(0,0,0,0.018)';
    traceDockRoundRectPath(ctx, x, y, w, h, radius);
    ctx.fill();
    ctx.restore();
  }
  if (phase === 'glow' && glow > 0) {
    const tint = hexToRgb(barStyle.glowColor || (barStyle.panelTintEnabled ? barStyle.panelTintColor : '#9bdcff'));
    ctx.save();
    ctx.shadowColor = `rgba(${tint.r},${tint.g},${tint.b},${(glow * 0.78).toFixed(3)})`;
    ctx.shadowBlur = 4 + glow * 34;
    ctx.fillStyle = `rgba(${tint.r},${tint.g},${tint.b},${(0.02 + glow * 0.055).toFixed(3)})`;
    traceDockRoundRectPath(ctx, x, y, w, h, radius);
    ctx.fill();
    ctx.restore();
  }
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
  drawDockAmbientEffects(drawCtx, barStyle, 'shadow');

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
      tintEnabled: barStyle.panelTintEnabled,
      tintColor: barStyle.panelTintColor,
      extraBorder: barStyle.panelExtraBorder,
      reflectionStrength: barStyle.reflectionStrength,
      reflectionAngle: barStyle.reflectionAngle,
      reflectionWidth: barStyle.reflectionWidth,
      surfaceRoughness: barStyle.surfaceRoughness,
      density: settings.density,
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

  drawDockAmbientEffects(drawCtx, barStyle, 'glow');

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


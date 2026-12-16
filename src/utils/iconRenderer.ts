import type { IconDocument, IconLayer } from '../types/iconStudio';
import type {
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
} from '../types/studio';
import { adjustHexColor, clamp, renderLiveGradient } from './color';
import { applyLiquidGlassRefraction } from './coverRenderer';
import {
  ICON_SHAPE_SAFE_RATIOS,
  MAGICOS_INSET_RATIO,
  MAGICOS_LAUNCHER_MASK_EXP,
  MAGICOS_REF_CANVAS_PX,
  MAGICOS_REF_MARGIN_PX,
  MAGICOS_REF_SURFACE_PX,
  MAGICOS_SAFE_GLYPH_RATIO,
  MAGICOS_SUPERELLIPSE_EXP,
  MAGICOS_SURFACE_RATIO,
  computeOpticalSurfaceBounds,
  evaluateIconShapeRadialNorm,
  sampleIconGeometryContour,
  traceUnifiedPlatePath,
  traceUnifiedRoundedRectPath,
  traceUnifiedShapePath,
} from './iconGeometry';
import { sanitizeFilename } from './zip';

export const MIN_ICON_SIZE = 192;
export const MAX_ICON_SIZE = 500;
export const ICON_EXPORT_SIZES = [192, 256, 384, 500];
export const ICON_PREVIEW_SIZES = [72, 56, 40, 28];

export {
  ICON_SHAPE_SAFE_RATIOS,
  MAGICOS_INSET_RATIO,
  MAGICOS_LAUNCHER_MASK_EXP,
  MAGICOS_REF_CANVAS_PX,
  MAGICOS_REF_MARGIN_PX,
  MAGICOS_REF_SURFACE_PX,
  MAGICOS_SAFE_GLYPH_RATIO,
  MAGICOS_SUPERELLIPSE_EXP,
  MAGICOS_SURFACE_RATIO,
};

export const ICON_PLATE_BORDER_ALT_SRC = '';
export const ICON_PLATE_BORDER_SRC = '';

export const ICON_PLATE_SHAPE_OPTIONS: { id: IconPlateShape; label: string }[] = [
  { id: 'match', label: 'Как иконка' },
  { id: 'squircle', label: 'Сквиркл' },
  { id: 'rounded', label: 'Скругл.' },
  { id: 'circle', label: 'Круг' },
  { id: 'square', label: 'Квадрат' },
];

export const ICON_PLATE_MATERIAL_OPTIONS: {
  id: IconPlateMaterial;
  label: string;
  sub: string;
}[] = [
  { id: 'matte', label: 'Матовый', sub: 'Ровная мягкая поверхность' },
  { id: 'glossy', label: 'Глянец', sub: 'Верхний блик и чёткий край' },
  { id: 'volume', label: 'Рельеф', sub: 'Глубокая фаска и рельеф' },
  { id: 'glass', label: 'Стекло', sub: 'Прозрачная линза и кант' },
  { id: 'metallic', label: 'Металл', sub: 'Сатиновый отлив и кромка' },
  { id: 'neon', label: 'Неон', sub: 'Светящийся контурный ореол' },
];

export const ICON_PLATE_COLOR_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Фарфор', hex: '#eef2f6' },
  { name: 'Графит', hex: '#1e2430' },
  { name: 'Кобальт', hex: '#2563eb' },
  { name: 'Изумруд', hex: '#059669' },
  { name: 'Рубин', hex: '#e11d48' },
  { name: 'Янтарь', hex: '#d97706' },
  { name: 'Индиго', hex: '#6d28d9' },
  { name: 'Кварц', hex: '#e2d9f3' },
];

export const ICON_PLATE_GRADIENT_PRESETS: {
  id: string;
  label: string;
  from: string;
  to: string;
  angle: number;
}[] = [
  { id: 'ocean', label: 'Океан', from: '#38bdf8', to: '#1d4ed8', angle: 145 },
  { id: 'sunset', label: 'Закат', from: '#fb7185', to: '#f59e0b', angle: 135 },
  { id: 'mint', label: 'Мята', from: '#34d399', to: '#0f766e', angle: 150 },
  { id: 'violet', label: 'Ультра', from: '#a855f7', to: '#312e81', angle: 140 },
  { id: 'pearl', label: 'Перламутр', from: '#ffffff', to: '#cbd5e1', angle: 165 },
  { id: 'graphite', label: 'Сланец', from: '#475569', to: '#0f172a', angle: 160 },
];

export interface IconPlatePresetDefinition {
  id: IconPlatePresetId;
  label: string;
  sub: string;
  src?: string;
  badge?: string;
}

export const ICON_PLATE_PRESETS: IconPlatePresetDefinition[] = [
  { id: 'borderAlt', label: 'Акриловая', sub: 'Мягкий матовый акрил' },
  { id: 'border', label: 'Световой бортик', sub: 'Тонкая стеклянная кромка' },
  { id: 'both', label: 'Кристалл', sub: 'Объёмное стекло и двойной кант' },
  { id: 'dark', label: 'Тёмный акрил', sub: 'Глубокий графит' },
  { id: 'glass', label: 'Жидкое стекло', sub: 'Прозрачная линза' },
  { id: 'pearl', label: 'Жемчуг', sub: 'Светлый перламутр' },
  { id: 'neon', label: 'Неон', sub: 'Яркий цветной ореол' },
  { id: 'ceramic', label: 'Керамика', sub: 'Мягкая матовая поверхность' },
  { id: 'aurora', label: 'Аврора', sub: 'Переливчатый градиент' },
  { id: 'titanium', label: 'Титан', sub: 'Металлическая окантовка' },
];

export const DEFAULT_ICON_SETTINGS: IconSettings = {
  name: 'app-icon',
  size: 500,
  shape: 'oneuiClassic',
  padding: 0,
  bgMode: 'solid',
  backgroundOpacity: 100,
  solidColor: '#1b1c1f',
  solidDepth: false,
  referenceGradient: {
    style: 'bluePulse',
    colors: ['#74beff', '#2a41cc', '#070a1d'],
    softness: 72,
    intensity: 100,
  },
  bgPhotoZoom: 100,
  bgPhotoX: 0,
  bgPhotoY: 0,
  bgPhotoBlur: 0,
  bgPhotoBrightness: 100,
  plateEnabled: false,
  platePreset: 'borderAlt',
  plateMode: 'background',
  plateShape: 'match',
  plateRadius: 28,
  plateFillMode: 'gradient',
  plateColor: '#2563eb',
  plateGradientFrom: '#38bdf8',
  plateGradientTo: '#1d4ed8',
  plateGradientAngle: 145,
  plateGradientType: 'linear',
  plateMaterial: 'volume',
  plateOpacity: 100,
  plateScale: 100,
  plateBlur: 0,
  plateMatchShape: true,
  plateTintEnabled: false,
  plateTintColor: '#ffffff',
  customPlateUrl: null,
  rimGloss: 0,
  outlineWidth: 0,
  showLiquidGlass: false,
  glassEdge: 42,
  glassWave: 18,
  overlayScale: 62,
  overlayX: 0,
  overlayY: 0,
  overlayRotation: 0,
  overlayOpacity: 100,
  overlayShadow: 28,
  overlayTintEnabled: false,
  overlayTintColor: '#ffffff',
  overlayBlend: 'source-over',
  overlayFit: 'auto',
  overlayStyle: 'none',
  overlayStyleDepth: 68,
  overlayStyleGloss: 78,
  overlayStyleLight: 315,
  clipOverlayToMask: true,
  stageBackdrop: 'checker',
};

export const ICON_SOLID_SWATCHES = [
  { name: 'Графит', hex: '#1b1c1f' },
  { name: 'Обсидиан', hex: '#0d0e11' },
  { name: 'Снег', hex: '#f4f5f8' },
  { name: 'Индиго', hex: '#2e38d6' },
  { name: 'Кобальт', hex: '#1d4ed8' },
  { name: 'Изумруд', hex: '#0f766e' },
  { name: 'Рубин', hex: '#be123c' },
  { name: 'Янтарь', hex: '#d97706' },
];

export const ICON_SHAPE_OPTIONS: { id: IconShape; label: string; sub: string }[] = [
  { id: 'squircle', label: 'Сквиркл', sub: 'One UI' },
  { id: 'ios', label: 'iOS', sub: 'Apple' },
  { id: 'ios27', label: 'iOS 27', sub: 'Apple' },
  { id: 'circle', label: 'Круг', sub: 'Pixel' },
  { id: 'square', label: 'Квадрат', sub: 'Ровный' },
  { id: 'samsung', label: 'Самсунг', sub: 'One UI · n = 2.9' },
  { id: 'oneuiClassic', label: 'One UI Classic', sub: 'Оригинальный сквиркл' },
];

// Only the Icon Editor's Form tab hides these two choices; shared geometry options remain available to Dock Bar.
export const ICON_EDITOR_SHAPE_OPTIONS = ICON_SHAPE_OPTIONS.filter(
  (option) => option.id !== 'squircle' && option.id !== 'samsung'
);

export interface IconSurfaceRect {
  fullSize: number;
  padPx: number;
  innerSize: number;
  safeInsetPx: number;
  safeGlyphSize: number;
}

export function computeRenderSurfaceRect(
  pixelSize: number,
  shape: IconShape,
  paddingPct: number
): IconSurfaceRect {
  const { fullSize, padPx, innerSize } = computeOpticalSurfaceBounds(pixelSize, shape, paddingPct);
  const safeRatio = ICON_SHAPE_SAFE_RATIOS[shape] ?? MAGICOS_SAFE_GLYPH_RATIO;
  const safeGlyphSize = Math.round(innerSize * safeRatio);
  const safeInsetPx = Math.round((fullSize - safeGlyphSize) / 2);
  return { fullSize, padPx, innerSize, safeInsetPx, safeGlyphSize };
}

/**
 * Computes the active icon surface bounds inside an exported square PNG (192..500 px).
 */
export function computeIconSurfaceRect(
  size: number,
  shape: IconShape,
  paddingPct: number
): IconSurfaceRect {
  return computeRenderSurfaceRect(clampIconSize(size), shape, paddingPct);
}

export const ICON_BLEND_OPTIONS = [
  { id: 'source-over', label: 'Обычный' },
  { id: 'screen', label: 'Экран (свечение)' },
  { id: 'multiply', label: 'Умножение' },
  { id: 'overlay', label: 'Перекрытие' },
];

export const ICON_FIT_OPTIONS: { id: Exclude<IconOverlayFit, 'manual'>; label: string; hint: string }[] = [
  { id: 'auto', label: 'Авто', hint: 'Баланс под форму' },
  { id: 'contain', label: 'Вписать', hint: 'Максимум без обрезки' },
  { id: 'compact', label: 'Компактно', hint: 'С широкими полями' },
  { id: 'cover', label: 'Заполнить', hint: 'От края до края' },
  { id: 'stretch', label: 'Растянуть', hint: 'По всей маске' },
];

export const ICON_STYLE_OPTIONS: { id: IconOverlayStyle; label: string; hint: string }[] = [
  { id: 'none', label: 'Оригинал', hint: 'Без обработки' },
  { id: 'bevel', label: 'Рельеф', hint: 'Мягкий глянцевый рельеф и блик по краям' },
  { id: 'enamel', label: 'Эмаль', hint: 'Насыщенный влажный глянец и чёткий блик' },
  { id: 'clay', label: 'Глина', hint: 'Мягкий матовый объём' },
  { id: 'glass', label: 'Стекло', hint: 'Полупрозрачный хрустальный блик' },
  { id: 'neon', label: 'Неон', hint: 'Светящийся контур по краю' },
  { id: 'acrylic', label: 'Акрил', hint: 'Вдавленный цветной акрил: тёмная внутренняя кромка, светящийся контур и мягкий ореол' },
  { id: 'acrylicGlass', label: 'Акрил · Liquid Glass', hint: 'Акриловый рельеф с прозрачными стеклянными бликами, преломлением и цветными переливами' },
  { id: 'lens', label: 'Линза 3D', hint: 'Выпуклая фаска, верхний глянцевый блик и мягкая нижняя тень по контуру объекта' },
  { id: 'liquidGlass', label: 'Жидкое стекло', hint: 'Объёмная стеклянная фаска, отражения и цветные переливы по контуру вырезанного объекта' },
  { id: 'sticker', label: 'Объёмный стикер', hint: 'Светлая внешняя окантовка, приподнятый рельеф и мягкая падающая тень' },
];

export const ICON_EDITOR_STYLE_OPTIONS: { id: IconOverlayStyle; label: string; hint: string }[] = [
  { id: 'none', label: 'Оригинал', hint: 'Без обработки' },
  { id: 'lens', label: 'Линза 3D', hint: 'Выпуклая фаска, верхний глянцевый блик и мягкая нижняя тень по контуру объекта' },
  { id: 'acrylic', label: 'Акрил', hint: 'Вдавленный цветной акрил: тёмная внутренняя кромка, светящийся контур и мягкий ореол' },
  { id: 'acrylicGlass', label: 'Акрил 2', hint: 'Акриловый рельеф с прозрачными стеклянными бликами, преломлением и цветными переливами' },
  { id: 'clay', label: 'Глина', hint: 'Мягкий матовый объём' },
  { id: 'bevel', label: 'Рельеф', hint: 'Мягкий глянцевый рельеф и блик по краям' },
  { id: 'liquidGlass', label: 'Жидкое стекло', hint: 'Прозрачная глубина, отражения и стеклянная фаска' },
  { id: 'gel', label: 'Мягкий гель', hint: 'Мягкая выпуклая поверхность, молочный блик и светящийся край' },
  { id: 'chrome', label: 'Хром', hint: 'Зеркальные серебристые полосы, тёмные отражения и полированная фаска' },
  { id: 'sticker', label: 'Объёмный стикер', hint: 'Настраиваемая внешняя окантовка, рельеф и мягкая падающая тень' },
];

export function clampIconSize(size: number): number {
  return Number.isFinite(size) ? clamp(Math.round(size), MIN_ICON_SIZE, MAX_ICON_SIZE) : MAX_ICON_SIZE;
}

export function formatIconFilename(name: string, size: number): string {
  const safe = sanitizeFilename(name || 'app-icon', 'app-icon');
  return `${safe}_${clampIconSize(size)}x${clampIconSize(size)}.png`;
}

export function fallbackIconFitScale(w: number, h: number, shape: IconShape, fit: IconOverlayFit): number {
  const nw = Math.max(1, w || 1);
  const nh = Math.max(1, h || 1);
  const maxDim = Math.max(nw, nh);
  const minDim = Math.min(nw, nh);
  if (fit === 'stretch') return 100;
  if (fit === 'cover') return clamp(Math.round((maxDim / minDim) * 100), 100, 250);
  const ix = nw / maxDim;
  const iy = nh / maxDim;
  const radialNorm = evaluateIconShapeRadialNorm(ix, iy, shape);
  const bound = radialNorm > 1e-6 ? Math.min(1, 1 / radialNorm) : 1;
  const targetRatio =
    fit === 'contain' ? 0.93 : fit === 'compact' ? 0.58 : shape === 'magicos' ? MAGICOS_SAFE_GLYPH_RATIO : 0.78;
  return clamp(Math.round(bound * targetRatio * 100), 15, 180);
}

const ALPHA_FIT_THRESHOLD = 24;
const FIT_SAMPLE_DIM = 192;

function superellipseNorm(x: number, y: number, shape: IconShape): number {
  return evaluateIconShapeRadialNorm(x, y, shape);
}

export function computeIconFit(
  alpha: Uint8ClampedArray,
  w: number,
  h: number,
  shape: IconShape,
  fit: IconOverlayFit
): { overlayScale: number; overlayX: number; overlayY: number } {
  const rw = Math.max(1, Math.round(w));
  const rh = Math.max(1, Math.round(h));
  if (alpha.length < rw * rh) {
    return { overlayScale: fallbackIconFitScale(rw, rh, shape, fit), overlayX: 0, overlayY: 0 };
  }

  let minX = rw;
  let maxX = -1;
  let minY = rh;
  let maxY = -1;
  let mass = 0;
  let massX = 0;
  let massY = 0;

  for (let y = 0; y < rh; y++) {
    const row = y * rw;
    for (let x = 0; x < rw; x++) {
      const a = alpha[row + x];
      if (a >= ALPHA_FIT_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        mass += a;
        massX += (x + 0.5) * a;
        massY += (y + 0.5) * a;
      }
    }
  }

  if (maxX < minX || maxY < minY || mass === 0) {
    return { overlayScale: fallbackIconFitScale(rw, rh, shape, fit), overlayX: 0, overlayY: 0 };
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const cxBox = (minX + maxX + 1) * 0.5;
  const cyBox = (minY + maxY + 1) * 0.5;
  const cxMass = massX / mass;
  const cyMass = massY / mass;
  const maxDim = Math.max(rw, rh);
  const halfMax = maxDim * 0.5;
  const clampOffset = (v: number) => clamp(Math.round(v), -100, 100);

  if (fit === 'stretch') {
    const rx = cxBox / rw;
    const ry = cyBox / rh;
    const scale = clamp(Math.round(Math.max(rw / bw, rh / bh) * 100), 100, 250);
    const k = scale / 100;
    return {
      overlayScale: scale,
      overlayX: clampOffset((0.5 - rx) * k * 200),
      overlayY: clampOffset((0.5 - ry) * k * 200),
    };
  }

  if (fit === 'cover') {
    const scale = clamp(Math.round((maxDim / Math.min(bw, bh)) * 100), 100, 250);
    const k = scale / 100;
    return {
      overlayScale: scale,
      overlayX: clampOffset((0.5 - cxBox / rw) * k * (rw / maxDim) * 200),
      overlayY: clampOffset((0.5 - cyBox / rh) * k * (rh / maxDim) * 200),
    };
  }

  const anchorX = cxBox * 0.68 + cxMass * 0.32;
  const anchorY = cyBox * 0.68 + cyMass * 0.32;
  let maxNorm = 0;

  for (let y = minY; y <= maxY; y++) {
    const row = y * rw;
    const ny = (y + 0.5 - anchorY) / halfMax;
    for (let x = minX; x <= maxX; x++) {
      if (alpha[row + x] >= ALPHA_FIT_THRESHOLD) {
        const nx = (x + 0.5 - anchorX) / halfMax;
        const d = superellipseNorm(nx, ny, shape);
        if (d > maxNorm) maxNorm = d;
      }
    }
  }

  if (maxNorm < 1e-4) {
    return { overlayScale: fallbackIconFitScale(rw, rh, shape, fit), overlayX: 0, overlayY: 0 };
  }

  const fillTarget = fit === 'contain' ? 0.91 : fit === 'compact' ? 0.56 : 0.76;
  const scale = clamp(Math.round((fillTarget / maxNorm) * 100), 15, 250);
  const k = scale / 100;
  return {
    overlayScale: scale,
    overlayX: clampOffset((0.5 - anchorX / rw) * k * (rw / maxDim) * 200),
    overlayY: clampOffset((0.5 - anchorY / rh) * k * (rh / maxDim) * 200),
  };
}

const fitSampleCache = new WeakMap<HTMLImageElement, { w: number; h: number; alpha: Uint8ClampedArray }>();
let fitCanvas: HTMLCanvasElement | null = null;
let fitCtx: CanvasRenderingContext2D | null = null;

export function computeIconFitFromImage(
  img: HTMLImageElement,
  shape: IconShape,
  fit: IconOverlayFit
): { overlayScale: number; overlayX: number; overlayY: number } {
  const nw = img.naturalWidth || 0;
  const nh = img.naturalHeight || 0;
  if (nw === 0 || nh === 0) return { overlayScale: 62, overlayX: 0, overlayY: 0 };

  let cached = fitSampleCache.get(img);
  if (!cached) {
    const ratio = Math.min(1, FIT_SAMPLE_DIM / Math.max(nw, nh));
    const sw = Math.max(1, Math.round(nw * ratio));
    const sh = Math.max(1, Math.round(nh * ratio));
    try {
      if (!fitCanvas) {
        fitCanvas = document.createElement('canvas');
        fitCtx = fitCanvas.getContext('2d', { willReadFrequently: true });
      }
      if (!fitCanvas || !fitCtx) {
        return { overlayScale: fallbackIconFitScale(nw, nh, shape, fit), overlayX: 0, overlayY: 0 };
      }
      if (fitCanvas.width !== sw || fitCanvas.height !== sh) {
        fitCanvas.width = sw;
        fitCanvas.height = sh;
      }
      fitCtx.clearRect(0, 0, sw, sh);
      fitCtx.drawImage(img, 0, 0, sw, sh);
      const imgData = fitCtx.getImageData(0, 0, sw, sh).data;
      const alpha = new Uint8ClampedArray(sw * sh);
      for (let i = 0; i < alpha.length; i++) alpha[i] = imgData[i * 4 + 3];
      cached = { w: sw, h: sh, alpha };
      fitSampleCache.set(img, cached);
    } catch {
      return { overlayScale: fallbackIconFitScale(nw, nh, shape, fit), overlayX: 0, overlayY: 0 };
    }
  }

  return computeIconFit(cached.alpha, cached.w, cached.h, shape, fit);
}

function edt1D(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -1e12;
  z[1] = 1e12;
  for (let q = 1; q < n; q++) {
    const fq = f[q];
    let s = (fq + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (fq + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e12;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const diff = q - v[k];
    d[q] = diff * diff + f[v[k]];
  }
}

function computeDistanceField(rgba: Uint8ClampedArray, w: number, h: number, threshold = 128): Float32Array {
  const pw = w + 2;
  const ph = h + 2;
  const maxDim = Math.max(pw, ph);
  const grid = new Float32Array(pw * ph);
  for (let y = 0; y < ph; y++) {
    const row = y * pw;
    for (let x = 0; x < pw; x++) {
      if (x === 0 || y === 0 || x === pw - 1 || y === ph - 1) {
        grid[row + x] = 0;
      } else {
        const a = rgba[((y - 1) * w + (x - 1)) * 4 + 3];
        grid[row + x] = a >= threshold ? 1e12 : 0;
      }
    }
  }

  const f = new Float32Array(maxDim);
  const d = new Float32Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float32Array(maxDim + 1);

  for (let x = 0; x < pw; x++) {
    for (let y = 0; y < ph; y++) f[y] = grid[y * pw + x];
    edt1D(f, ph, d, v, z);
    for (let y = 0; y < ph; y++) grid[y * pw + x] = d[y];
  }
  for (let y = 0; y < ph; y++) {
    const row = y * pw;
    for (let x = 0; x < pw; x++) f[x] = grid[row + x];
    edt1D(f, pw, d, v, z);
    for (let x = 0; x < pw; x++) grid[row + x] = d[x];
  }

  const dist = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const pRow = (y + 1) * pw + 1;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const a = rgba[(row + x) * 4 + 3];
      if (a === 0) {
        dist[row + x] = 0;
      } else {
        const rawDist = Math.sqrt(grid[pRow + x]);
        const frac = a < 255 ? Math.max(0, (a / 255) * 0.85) : 0;
        dist[row + x] = rawDist > 0 ? Math.max(0, rawDist - 0.35 + (a < 255 ? frac * 0.4 : 0)) : frac * 0.5;
      }
    }
  }
  return dist;
}

function blurScalarField(buf: Float32Array, tmp: Float32Array, w: number, h: number, passes = 1): void {
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      tmp[row] = (buf[row] * 3 + buf[row + Math.min(1, w - 1)]) * 0.25;
      for (let x = 1; x < w - 1; x++) {
        tmp[row + x] = (buf[row + x - 1] + buf[row + x] * 2 + buf[row + x + 1]) * 0.25;
      }
      if (w > 1) tmp[row + w - 1] = (buf[row + w - 2] + buf[row + w - 1] * 3) * 0.25;
    }
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const up = Math.max(0, y - 1) * w;
      const dn = Math.min(h - 1, y + 1) * w;
      for (let x = 0; x < w; x++) {
        buf[row + x] = (tmp[up + x] + tmp[row + x] * 2 + tmp[dn + x]) * 0.25;
      }
    }
  }
}

function byteClamp(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

export function applyOverlayRelief(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  options: { style: IconOverlayStyle; depth: number; gloss: number; lightAngle: number }
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (options.style === 'none' || w < 2 || h < 2) return out;

  const total = w * h;
  const depth = clamp(options.depth / 100, 0.1, 1);
  const gloss = clamp(options.gloss / 100, 0, 1);
  const dist = computeDistanceField(rgba, w, h, 118);

  let maxDist = 0;
  let topY = h;
  let botY = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const d = dist[row + x];
      if (d > maxDist) maxDist = d;
      if (rgba[(row + x) * 4 + 3] >= 24) {
        if (y < topY) topY = y;
        if (y > botY) botY = y;
      }
    }
  }
  if (maxDist < 0.5) return out;

  const minDim = Math.min(w, h);
  const spanY = Math.max(1, botY - topY);
  const radiusFactor =
    options.style === 'clay'
      ? 0.115
      : options.style === 'glass'
        ? 0.085
        : options.style === 'neon'
          ? 0.068
          : options.style === 'enamel'
            ? 0.052
            : options.style === 'lens'
              ? 0.074
              : options.style === 'chrome'
                ? 0.085
                : options.style === 'gel'
                  ? 0.095
                  : options.style === 'liquidGlass'
                    ? 0.09
                : options.style === 'sticker'
                  ? 0.082
                  : 0.058;
  const bevelWidth = Math.max(2.5, Math.min(maxDist * 0.88, minDim * (radiusFactor * (0.42 + depth * 0.88))));

  const height = new Float32Array(total);
  const lumFine = new Float32Array(total);
  const lumCoarse = new Float32Array(total);
  const tmp = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (rgba[p + 3] > 0) {
      const t = Math.min(1, dist[i] / bevelWidth);
      const inv = 1 - t;
      const dome = Math.sqrt(Math.max(0, 1 - inv * inv));
      const smooth = t * t * (3 - 2 * t);
      height[i] = options.style === 'clay' ? dome * 0.65 + smooth * 0.35 : dome * 0.84 + smooth * 0.16;
      const lum = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) / 255;
      lumFine[i] = lum;
      lumCoarse[i] = lum;
    }
  }

  blurScalarField(height, tmp, w, h, clamp(Math.round(bevelWidth * 0.16), 1, 3));
  blurScalarField(lumFine, tmp, w, h, 2);
  blurScalarField(lumCoarse, tmp, w, h, clamp(Math.round(bevelWidth * 0.55), 5, 12));

  const angleRad = ((options.lightAngle - 90) * Math.PI) / 180;
  const lxRaw = Math.cos(angleRad);
  const lyRaw = Math.sin(angleRad);
  const lzRaw = options.style === 'clay' ? 0.68 : 0.42;
  const lLen = Math.hypot(lxRaw, lyRaw, lzRaw);
  const lx = lxRaw / lLen;
  const ly = lyRaw / lLen;
  const lz = lzRaw / lLen;

  const hLen = Math.hypot(lx, ly, lz + 1);
  const hx = lx / hLen;
  const hy = ly / hLen;
  const hz = (lz + 1) / hLen;

  const rxRaw = -lx * 0.92;
  const ryRaw = -ly * 0.92;
  const rzRaw = 0.42;
  const rLen = Math.hypot(rxRaw, ryRaw, rzRaw);
  const rlx = rxRaw / rLen;
  const rly = ryRaw / rLen;
  const rlz = rzRaw / rLen;

  const rhLen = Math.hypot(rlx, rly, rlz + 1);
  const rhx = rlx / rhLen;
  const rhy = rly / rhLen;
  const rhz = (rlz + 1) / rhLen;

  const slopeScale = bevelWidth * (0.52 + depth * 0.72);
  const detailAmp =
    options.style === 'bevel' || options.style === 'enamel'
      ? 0.95 * depth
      : options.style === 'clay'
        ? 0.55 * depth
        : 0.45 * depth;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    const up = Math.max(0, y - 1) * w;
    const dn = Math.min(h - 1, y + 1) * w;
    const yNorm = (y - topY) / spanY;

    for (let x = 0; x < w; x++) {
      const idx = row + x;
      const p = idx * 4;
      const alpha = rgba[p + 3];
      if (alpha === 0) continue;

      const left = Math.max(0, x - 1);
      const right = Math.min(w - 1, x + 1);
      const gxH = (height[up + right] + 2 * height[row + right] + height[dn + right] - (height[up + left] + 2 * height[row + left] + height[dn + left])) * 0.25;
      const gyH = (height[dn + left] + 2 * height[dn + x] + height[dn + right] - (height[up + left] + 2 * height[up + x] + height[up + right])) * 0.25;

      const d = dist[idx];
      let gxL = 0;
      let gyL = 0;
      let embossUp = 0;
      let embossDn = 0;

      if (d > 2.5) {
        const innerFade = Math.min(1, (d - 2.5) / 3.5);
        const gxF = (lumFine[up + right] + 2 * lumFine[row + right] + lumFine[dn + right] - (lumFine[up + left] + 2 * lumFine[row + left] + lumFine[dn + left])) * 0.25;
        const gyF = (lumFine[dn + left] + 2 * lumFine[dn + x] + lumFine[dn + right] - (lumFine[up + left] + 2 * lumFine[up + x] + lumFine[up + right])) * 0.25;
        const gxC = (lumCoarse[up + right] + 2 * lumCoarse[row + right] + lumCoarse[dn + right] - (lumCoarse[up + left] + 2 * lumCoarse[row + left] + lumCoarse[dn + left])) * 0.25;
        const gyC = (lumCoarse[dn + left] + 2 * lumCoarse[dn + x] + lumCoarse[dn + right] - (lumCoarse[up + left] + 2 * lumCoarse[up + x] + lumCoarse[up + right])) * 0.25;
        gxL = (gxF * 0.65 + gxC * 1.45) * detailAmp * innerFade;
        gyL = (gyF * 0.65 + gyC * 1.45) * detailAmp * innerFade;
        const diff = lumFine[idx] - lumCoarse[idx];
        if (diff > 0.025) embossUp = Math.min(1, diff * 2.4) * innerFade;
        else if (diff < -0.025) embossDn = Math.min(1, -diff * 2.1) * innerFade;
      }

      const sx = -(gxH * slopeScale + gxL * 5.2);
      const sy = -(gyH * slopeScale + gyL * 5.2);
      const nLen = Math.hypot(sx, sy, 1);
      const nx = sx / nLen;
      const ny = sy / nLen;
      const nz = 1 / nLen;

      let r = rgba[p] / 255;
      let g = rgba[p + 1] / 255;
      let b = rgba[p + 2] / 255;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      const t = Math.min(1, d / bevelWidth);
      const invT = 1 - t;
      const rimWidth = Math.max(1.3, bevelWidth * 0.18);
      const rimMask = d < rimWidth ? 1 - d / rimWidth : 0;
      const edgeBand = (t - 0.29) / 0.21;
      const ringProfile = Math.exp(-edgeBand * edgeBand * 1.9);

      const nDotL = nx * lx + ny * ly + nz * lz;
      const specA = Math.max(0, nx * hx + ny * hy + nz * hz);
      const specB = Math.max(0, nx * rhx + ny * rhy + nz * rhz);
      const fresnel = Math.pow(Math.max(0, 1 - nz), 1.4);
      const crease = Math.min(1, Math.hypot(gxL, gyL) * 5.5);

      if (options.style === 'bevel' || options.style === 'enamel') {
        const enamel = options.style === 'enamel';
        const topGrad = (0.48 - yNorm) * (enamel ? 0.14 : 0.11);
        const satBoost = enamel ? 1.14 : 1.07;
        r = clamp(lum + (r - lum) * satBoost, 0, 1);
        g = clamp(lum + (g - lum) * satBoost, 0, 1);
        b = clamp(lum + (b - lum) * satBoost, 0, 1);

        const diffTerm = (nDotL - 0.58) * (enamel ? 0.28 : 0.22) * (0.45 + depth * 0.55);
        const whiteWeight = Math.max(0, (lum - 0.7) / 0.3);
        const shade = Math.max(0, -diffTerm) + rimMask * (enamel ? 0.28 : 0.22) * (0.45 + depth * 0.55) + embossDn * 0.18 * depth;

        r = r * (1 - shade * (0.68 + whiteWeight * 0.14)) + Math.max(0, diffTerm) * 0.2 + topGrad * 0.5;
        g = g * (1 - shade * (0.6 + whiteWeight * 0.06)) + Math.max(0, diffTerm) * 0.2 + topGrad * 0.5;
        b = b * (1 - shade * (0.48 - whiteWeight * 0.06)) + Math.max(0, diffTerm) * 0.2 + topGrad * 0.5;

        const sp1 = Math.pow(specA, enamel ? 20 : 13) * (0.28 + ringProfile * 1.05) * (enamel ? 1.1 : 0.9);
        const sp2 = Math.max(0, nx * lx + ny * ly) * ringProfile * (enamel ? 0.65 : 0.56);
        const sp3 = (Math.pow(specB, enamel ? 14 : 9) * 0.44 + Math.max(0, nx * rlx + ny * rly) * ringProfile * 0.4) * (enamel ? 0.98 : 0.86);
        const sp4 = fresnel * ringProfile * (enamel ? 0.2 : 0.14);
        const sp5 = crease * Math.max(0, nDotL) * 0.35;
        const specAmt = Math.min(1, (sp1 + sp2 + sp3 + sp4 + sp5) * gloss * (0.55 + depth * 0.55));

        r += (0.74 + r * 0.26 - r) * specAmt;
        g += (0.74 + g * 0.26 - g) * specAmt;
        b += (0.74 + b * 0.26 - b) * specAmt;

        const peak = Math.pow(Math.max(0, sp1 * gloss), 2.3) * (enamel ? 0.68 : 0.46);
        r += (1 - r) * peak;
        g += (1 - g) * peak;
        b += (1 - b) * peak;

        if (whiteWeight > 0.15) {
          const ao = whiteWeight * (rimMask * 0.18 + Math.max(0, -nDotL) * invT * 0.16 + embossUp * (0.14 + Math.max(0, yNorm - 0.32) * 0.24)) * depth;
          r -= ao * 0.92;
          g -= ao * 0.32;
          b += ao * 0.04;
        }
        out[p] = byteClamp(r * 255);
        out[p + 1] = byteClamp(g * 255);
        out[p + 2] = byteClamp(b * 255);
        out[p + 3] = alpha;
      } else if (options.style === 'clay') {
        const diffTerm = (nDotL - 0.5) * 0.44 * (0.45 + depth * 0.65);
        const whiteWeight = Math.max(0, (lum - 0.7) / 0.3);
        const shade = Math.max(0, -diffTerm) + rimMask * 0.18 * depth + (yNorm - 0.45) * 0.09;
        const hi = Math.max(0, diffTerm) * (0.45 + gloss * 0.55) + Math.pow(specA, 4.5) * 0.18 * gloss * invT;
        r = r * (1 - Math.max(0, shade) * (0.58 + whiteWeight * 0.18)) + (1 - r) * hi;
        g = g * (1 - Math.max(0, shade) * (0.56 + whiteWeight * 0.12)) + (1 - g) * hi;
        b = b * (1 - Math.max(0, shade) * (0.5 + whiteWeight * 0.04)) + (1 - b) * hi;
        out[p] = byteClamp(r * 255);
        out[p + 1] = byteClamp(g * 255);
        out[p + 2] = byteClamp(b * 255);
        out[p + 3] = alpha;
      } else if (options.style === 'glass') {
        const rimGlow = Math.pow(Math.max(0, 1 - nz), 1.15) * (0.55 + ringProfile * 0.65);
        const sp = Math.pow(specA, 16) * 0.95;
        const sp2 = Math.pow(specB, 10) * 0.48;
        const topSheen = Math.max(0, 1 - yNorm * 1.9) * 0.22 * gloss;
        const mixAmt = Math.min(1, (rimGlow * 0.72 + sp + sp2 + topSheen) * (0.35 + gloss * 0.75));
        r = r * 0.88 + 0.06 + (1 - r) * mixAmt;
        g = g * 0.9 + 0.08 + (1 - g) * mixAmt;
        b = b * 0.94 + 0.11 + (1 - b) * mixAmt;
        const nextAlpha = Math.min(1, 0.58 + invT * 0.34 + mixAmt * 0.38);
        out[p] = byteClamp(r * 255);
        out[p + 1] = byteClamp(g * 255);
        out[p + 2] = byteClamp(b * 255);
        out[p + 3] = byteClamp(alpha * nextAlpha);
      } else if (options.style === 'neon') {
        const bandGlow = Math.exp(-Math.pow((t - 0.18) / 0.26, 2) * 2.2);
        const coreLine = Math.exp(-Math.pow((t - 0.14) / 0.12, 2) * 2.8);
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const nr = chroma > 0.12 ? Math.min(1, r * 1.25) : 0.38;
        const ng = chroma > 0.12 ? Math.min(1, g * 1.25) : 0.85;
        const nb = chroma > 0.12 ? Math.min(1, b * 1.25) : 1;
        const glowAmt = bandGlow * (0.45 + gloss * 0.65);
        const coreAmt = coreLine * (0.35 + gloss * 0.6) * (0.5 + depth * 0.5);
        const baseDim = 0.62 + 0.38 * (1 - depth * 0.5);
        r = r * baseDim + (nr - r * baseDim) * glowAmt + (1 - nr) * coreAmt;
        g = g * baseDim + (ng - g * baseDim) * glowAmt + (1 - ng) * coreAmt;
        b = b * baseDim + (nb - b * baseDim) * glowAmt + (1 - nb) * coreAmt;
        out[p] = byteClamp(r * 255);
        out[p + 1] = byteClamp(g * 255);
        out[p + 2] = byteClamp(b * 255);
        out[p + 3] = alpha;
      } else if (options.style === 'lens') {
        // Semi-skeuomorphic lens: a directional upper bevel, a restrained
        // lower inner shadow and a glossy highlight, all clipped to SourceAlpha.
        const upperSheen = Math.pow(Math.max(0, 1 - yNorm * 1.7), 1.55) * gloss * (0.16 + depth * 0.18);
        const lowerShade = Math.pow(Math.max(0, (yNorm - 0.5) / 0.5), 1.35) * depth * 0.2;
        const bevelBand = Math.exp(-Math.pow((t - 0.2) / 0.17, 2));
        const topFacing = Math.max(0, nDotL);
        const lowerFacing = Math.max(0, -nDotL);
        const bevelHighlight = bevelBand * (Math.pow(specA, 12) * 0.32 + topFacing * 0.16 + fresnel * 0.12) * gloss;
        const lowerInnerEdge = rimMask * (0.12 + depth * 0.12) + bevelBand * lowerFacing * depth * 0.1;
        const ambientOcclusion = lowerShade + lowerInnerEdge;

        r *= 1 - ambientOcclusion;
        g *= 1 - ambientOcclusion;
        b *= 1 - ambientOcclusion;
        r += (1 - r) * Math.min(0.48, upperSheen + bevelHighlight);
        g += (1 - g) * Math.min(0.48, upperSheen + bevelHighlight);
        b += (1 - b) * Math.min(0.48, upperSheen + bevelHighlight);

        // A subtle neutral specular line follows the object's own upper contour.
        const contourSpec = Math.pow(specB, 18) * gloss * 0.16 * bevelBand;
        r += (1 - r) * contourSpec;
        g += (1 - g) * contourSpec;
        b += (1 - b) * contourSpec;

        out[p] = byteClamp(r * 255);
        out[p + 1] = byteClamp(g * 255);
        out[p + 2] = byteClamp(b * 255);
        out[p + 3] = alpha;
      } else if (options.style === 'liquidGlass') {
        // Refined glass: distinct contact shade, Fresnel edge and restrained specular reflections.
        const edgeCore = Math.exp(-d / Math.max(1.5, minDim * 0.045));
        const bevelBand = Math.exp(-Math.pow((t - 0.19) / 0.145, 2));
        const fresnelRim = Math.pow(Math.max(0, 1 - nz), 1.65);
        const specular = Math.pow(specA, 30) * 0.52 + Math.pow(specB, 19) * 0.24;
        const broadSpecular = Math.pow(specA, 5) * 0.09 * bevelBand;
        const topReflection = Math.pow(Math.max(0, 1 - yNorm * 1.85), 2.2) * gloss * 0.12;
        const lowerReflection = Math.pow(Math.max(0, (yNorm - 0.52) / 0.48), 1.7) * gloss * 0.075;
        const contactShade = (rimMask * 0.17 + Math.max(0, -nDotL) * bevelBand * 0.13) * depth;
        const edgeShade = edgeCore * (0.055 + Math.max(0, -nDotL) * 0.09) * depth;
        const reflection = Math.min(0.42, (specular + broadSpecular + fresnelRim * 0.17) * (0.28 + gloss * 0.82));
        const coolRim = fresnelRim * bevelBand * gloss * 0.11;
        r *= 1 - contactShade - edgeShade;
        g *= 1 - contactShade * 0.94 - edgeShade * 0.88;
        b *= 1 - contactShade * 0.82 - edgeShade * 0.72;
        r += (1 - r) * Math.min(0.52, reflection + topReflection * 0.9 + lowerReflection * 0.55);
        g += (1 - g) * Math.min(0.54, reflection + topReflection + lowerReflection * 0.85);
        b += (1 - b) * Math.min(0.58, reflection + topReflection * 1.04 + lowerReflection);
        r += coolRim * 0.10;
        g += coolRim * 0.34;
        b += coolRim * 0.58;
        const upperRim = bevelBand * (Math.pow(specA, 15) * 0.32 + Math.max(0, nDotL) * 0.13) * gloss;
        const lowerRim = edgeCore * Math.max(0, -nDotL) * gloss * 0.055;
        const highlight = Math.min(0.48, upperRim + lowerRim);
        r += (1 - r) * highlight;
        g += (1 - g) * highlight;
        b += (1 - b) * highlight;
        out[p] = byteClamp(clamp(r, 0, 1) * 255);
        out[p + 1] = byteClamp(clamp(g, 0, 1) * 255);
        out[p + 2] = byteClamp(clamp(b, 0, 1) * 255);
        out[p + 3] = alpha;
      } else if (options.style === 'sticker') {
        // Soft-embossed face. The external white rim and drop shadow are
        // composited from the original alpha silhouette in resolveProcessedOverlay.
        const bevelBand = Math.exp(-Math.pow((t - 0.22) / 0.19, 2));
        const topFacing = Math.max(0, nDotL);
        const lowerFacing = Math.max(0, -nDotL);
        const edgeContact = rimMask * (0.13 + depth * 0.13);
        const lowerShade = lowerFacing * bevelBand * depth * 0.18;
        const broadLight = topFacing * (0.08 + gloss * 0.12);
        const specular = Math.pow(specA, 18) * gloss * 0.26 * bevelBand;
        const topSheen = Math.pow(Math.max(0, 1 - yNorm * 1.8), 1.8) * gloss * 0.075;
        r *= 1 - edgeContact - lowerShade;
        g *= 1 - edgeContact - lowerShade;
        b *= 1 - edgeContact - lowerShade;
        r += (1 - r) * Math.min(0.36, broadLight + specular + topSheen);
        g += (1 - g) * Math.min(0.36, broadLight + specular + topSheen);
        b += (1 - b) * Math.min(0.36, broadLight + specular + topSheen);
        const rimHighlight = bevelBand * topFacing * gloss * 0.16;
        r += (1 - r) * rimHighlight;
        g += (1 - g) * rimHighlight;
        b += (1 - b) * rimHighlight;
        out[p] = byteClamp(clamp(r, 0, 1) * 255);
        out[p + 1] = byteClamp(clamp(g, 0, 1) * 255);
        out[p + 2] = byteClamp(clamp(b, 0, 1) * 255);
        out[p + 3] = alpha;
      } else if (options.style === 'chrome') {
        // Polished chrome: alternating environment bands, dark valleys and narrow directional highlights.
        const angle = options.lightAngle * Math.PI / 180;
        const verticalBand = 0.5 + 0.5 * Math.cos(yNorm * Math.PI * 4.2 + angle * 0.72);
        const horizontalBand = 0.5 + 0.5 * Math.cos((x / Math.max(1, w - 1) - 0.5) * Math.PI * 1.35 - angle);
        const environment = clamp(verticalBand * 0.78 + horizontalBand * 0.22, 0, 1);
        const metalBase = 0.12 + environment * 0.76;
        const metalSpec = Math.pow(specA, 34) * 0.52 + Math.pow(specB, 18) * 0.24;
        const edgeDark = rimMask * 0.2 + Math.max(0, -nDotL) * (0.08 + depth * 0.12);
        const broad = Math.pow(specA, 4) * gloss * 0.13;
        const metal = clamp(metalBase + metalSpec * gloss + broad, 0.035, 1);
        const chromeMix = 0.84 + gloss * 0.12;
        const silverR = clamp(metal * 0.99, 0, 1);
        const silverG = clamp(metal * 1.005, 0, 1);
        const silverB = clamp(metal * 1.025, 0, 1);
        r = (r * (1 - chromeMix) + silverR * chromeMix) * (1 - edgeDark);
        g = (g * (1 - chromeMix) + silverG * chromeMix) * (1 - edgeDark * 0.94);
        b = (b * (1 - chromeMix) + silverB * chromeMix) * (1 - edgeDark * 0.86);
        const hardLine = Math.min(0.58, metalSpec * gloss * 0.9 + Math.pow(specB, 26) * gloss * 0.18);
        r += (1 - r) * hardLine;
        g += (1 - g) * hardLine;
        b += (1 - b) * hardLine;
        out[p] = byteClamp(clamp(r, 0, 1) * 255);
        out[p + 1] = byteClamp(clamp(g, 0, 1) * 255);
        out[p + 2] = byteClamp(clamp(b, 0, 1) * 255);
        out[p + 3] = alpha;
      } else if (options.style === 'gel') {
        // Soft luminous gel: rounded highlight dome, cool contact edge, broad milky shine and a crisp catch-light.
        const upper = Math.pow(Math.max(0, 1 - yNorm * 1.78), 1.75);
        const lower = Math.pow(Math.max(0, (yNorm - 0.58) / 0.42), 1.55);
        const domeBand = Math.exp(-Math.pow((t - 0.3) / 0.28, 2));
        const topFacing = Math.max(0, nDotL);
        const lowerFacing = Math.max(0, -nDotL);
        const contact = (rimMask * 0.1 + lowerFacing * domeBand * 0.13) * depth;
        const diffuse = upper * gloss * 0.18 + topFacing * domeBand * gloss * 0.14;
        const broadHighlight = Math.pow(specA, 7) * gloss * 0.22;
        const crispHighlight = Math.pow(specA, 30) * gloss * 0.24;
        const lowerBounce = lower * gloss * 0.075;
        r *= 1 - contact;
        g *= 1 - contact * 0.95;
        b *= 1 - contact * 0.88;
        r += (1 - r) * Math.min(0.42, diffuse + broadHighlight + lowerBounce * 0.85);
        g += (1 - g) * Math.min(0.44, diffuse + broadHighlight + lowerBounce);
        b += (1 - b) * Math.min(0.46, diffuse + broadHighlight + lowerBounce * 1.08);
        r += (1 - r) * Math.min(0.32, crispHighlight);
        g += (1 - g) * Math.min(0.32, crispHighlight);
        b += (1 - b) * Math.min(0.34, crispHighlight);
        const rimGlow = Math.pow(Math.max(0, 1 - nz), 1.5) * gloss * 0.12;
        r += rimGlow * 0.62;
        g += rimGlow * 0.86;
        b += rimGlow;
        out[p] = byteClamp(clamp(r, 0, 1) * 255);
        out[p + 1] = byteClamp(clamp(g, 0, 1) * 255);
        out[p + 2] = byteClamp(clamp(b, 0, 1) * 255);
        out[p + 3] = alpha;
      } else if (options.style === 'acrylic' || options.style === 'acrylicGlass') {
        const liquidGlass = options.style === 'acrylicGlass';
        // Recessed luminous acrylic: preserve source hue and alpha while shaping
        // only a narrow band derived from the object's own alpha silhouette.
        const sat = 1.16;
        r = clamp(lum + (r - lum) * sat, 0, 1);
        g = clamp(lum + (g - lum) * sat, 0, 1);
        b = clamp(lum + (b - lum) * sat, 0, 1);
        r = clamp((r - 0.5) * 1.045 + 0.5, 0, 1);
        g = clamp((g - 0.5) * 1.045 + 0.5, 0, 1);
        b = clamp((b - 0.5) * 1.045 + 0.5, 0, 1);

        const edgeWidth = Math.max(1.2, minDim * 0.022);
        const edge = Math.max(0, 1 - d / edgeWidth);
        const edgeSoft = Math.exp(-Math.pow(d / Math.max(1, minDim * 0.018), 2));
        const glowBand = Math.exp(-Math.pow((t - 0.16) / 0.17, 2));
        const directionalShade = Math.max(0, -nDotL) * (0.16 + depth * 0.18);
        const insetShade = edge * (0.22 + depth * 0.18 + directionalShade);
        const innerGlow = glowBand * gloss * (0.22 + depth * 0.24);
        const edgeLight = edgeSoft * gloss * 0.12;

        r *= 1 - insetShade;
        g *= 1 - insetShade;
        b *= 1 - insetShade;
        r += (1 - r) * Math.min(0.52, innerGlow + edgeLight);
        g += (1 - g) * Math.min(0.52, innerGlow + edgeLight);
        b += (1 - b) * Math.min(0.52, innerGlow + edgeLight);

        // Slight color-preserving lift at the acrylic rim; never alter alpha.
        const warmSpec = Math.max(0, nDotL) * glowBand * gloss * 0.12;
        r += (1 - r) * warmSpec;
        g += (1 - g) * warmSpec;
        b += (1 - b) * warmSpec;

        if (liquidGlass) {
          // A restrained Liquid Glass layer: Fresnel rim, two crisp reflected
          // highlights and a subtle angle-driven cyan/violet dispersion. The
          // source silhouette and alpha channel remain completely untouched.
          const glassFresnel = Math.pow(Math.max(0, 1 - nz), 1.35);
          const glassSpec = Math.pow(specA, 22) * 0.34 + Math.pow(specB, 15) * 0.2;
          const glassRim = Math.max(0, 1 - d / Math.max(1.5, minDim * 0.055));
          const reflection = Math.min(0.42, (glassFresnel * 0.22 + glassSpec + glassRim * gloss * 0.11) * (0.35 + gloss * 0.75));
          const dispersion = glassFresnel * gloss * 0.075;
          const spectrum = 0.5 + 0.5 * Math.sin((options.lightAngle * Math.PI / 180) + yNorm * 5.2 + x / Math.max(1, minDim) * 2.4);
          const cyan = dispersion * spectrum;
          const violet = dispersion * (1 - spectrum);
          r += (1 - r) * reflection * 0.92 + violet * 0.24;
          g += (1 - g) * reflection + cyan * 0.32;
          b += (1 - b) * reflection * 1.04 + cyan * 0.42 + violet * 0.22;
          const topReflection = Math.pow(Math.max(0, 1 - yNorm * 2.15), 2) * gloss * 0.12;
          r += (1 - r) * topReflection;
          g += (1 - g) * topReflection;
          b += (1 - b) * topReflection;
        }

        out[p] = byteClamp(r * 255);
        out[p + 1] = byteClamp(g * 255);
        out[p + 2] = byteClamp(b * 255);
        out[p + 3] = alpha;
      }
    }
  }

  return out;
}

export function traceIconShapePath(
  ctx: CanvasRenderingContext2D,
  shape: IconShape,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  traceUnifiedShapePath(ctx, shape, x, y, w, h);
}

export function traceRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radiusPx: number
): void {
  traceUnifiedRoundedRectPath(ctx, x, y, w, h, radiusPx);
}

export function traceProceduralPlatePath(
  ctx: CanvasRenderingContext2D,
  plateShape: IconPlateShape | IconShape,
  iconShape: IconShape,
  radiusPct: number,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  traceUnifiedPlatePath(ctx, plateShape, iconShape, radiusPct, x, y, w, h);
}

export interface IconGuideLayout {
  fullSize: number;
  outerRect: { x: number; y: number; size: number };
  safeRect: { x: number; y: number; size: number };
  safeShape: IconPlateShape | IconShape;
  safeRadiusPct: number;
  showMaskContour: boolean;
  maskRect: { x: number; y: number; size: number };
  maskShape: IconPlateShape;
  maskRadiusPct: number;
}

export type IconGuideSettings = Pick<
  IconSettings,
  'shape' | 'padding' | 'plateEnabled' | 'plateShape' | 'plateRadius' | 'plateScale' | 'plateMatchShape'
>;

function computeMaskSafeRatio(
  plateShape: IconPlateShape,
  iconShape: IconShape,
  radiusPct: number
): number {
  if (plateShape === 'match') return ICON_SHAPE_SAFE_RATIOS[iconShape] ?? 0.72;
  if (plateShape === 'rounded') {
    const rNorm = clamp(radiusPct, 0, 50) / 50;
    return 0.8 - rNorm * 0.1;
  }
  return ICON_SHAPE_SAFE_RATIOS[plateShape] ?? 0.72;
}

/**
 * Computes adaptive visual guide bounds from the real selected icon shape, padding,
 * and active mask/plate geometry (preview-only helper, never included in exports).
 */
export function computeIconGuideLayout(
  fullSize: number,
  settings: IconGuideSettings
): IconGuideLayout {
  const { fullSize: canvasSize, padPx, innerSize } = computeRenderSurfaceRect(
    fullSize,
    settings.shape,
    settings.padding
  );
  const baseSafeRatio = ICON_SHAPE_SAFE_RATIOS[settings.shape] ?? 0.72;
  const plateEnabled = Boolean(settings.plateEnabled);
  const plateShape: IconPlateShape = settings.plateShape ?? 'match';
  const plateRadius = clamp(settings.plateRadius ?? 28, 0, 50);
  const scaleNorm = clamp(settings.plateScale ?? 100, 80, 115) / 100;
  const inset = (innerSize * (1 - scaleNorm)) / 2;
  const maskX = padPx + inset;
  const maskY = padPx + inset;
  const maskSize = Math.max(8, innerSize - inset * 2);

  const hasMaskDifference =
    plateEnabled && (plateShape !== 'match' || Math.abs(scaleNorm - 1) > 0.005);

  let effectiveSize = innerSize;
  let effectiveShape: IconPlateShape | IconShape = settings.shape;
  let effectiveRatio = baseSafeRatio;

  if (plateEnabled) {
    const maskRatio = computeMaskSafeRatio(plateShape, settings.shape, plateRadius);
    if (scaleNorm < 1) {
      effectiveSize = maskSize;
      effectiveShape = plateShape === 'match' ? settings.shape : plateShape;
      effectiveRatio = maskRatio;
    } else if (plateShape !== 'match') {
      effectiveShape = plateShape;
      effectiveRatio = Math.min(baseSafeRatio, maskRatio);
    }
  }

  const safeSize = Math.max(12, Math.round(effectiveSize * effectiveRatio));
  const safeInset = (canvasSize - safeSize) / 2;

  return {
    fullSize: canvasSize,
    outerRect: { x: padPx, y: padPx, size: innerSize },
    safeRect: { x: safeInset, y: safeInset, size: safeSize },
    safeShape: effectiveShape,
    safeRadiusPct: plateRadius,
    showMaskContour: hasMaskDifference,
    maskRect: { x: maskX, y: maskY, size: maskSize },
    maskShape: plateShape,
    maskRadiusPct: plateRadius,
  };
}

/**
 * Draws a non-exported adaptive visual guide overlay matching the real selected
 * icon shape, padding, and active mask/plate geometry.
 */
export function drawIconGuideOverlay(
  ctx: CanvasRenderingContext2D,
  fullSize: number,
  settings: IconGuideSettings
): void {
  const layout = computeIconGuideLayout(fullSize, settings);
  const lineW = Math.max(1, layout.fullSize / 260);

  const strokeWithHalo = (
    dash: number[],
    width: number,
    color: string,
    haloColor = 'rgba(0, 0, 0, 0.32)'
  ) => {
    ctx.setLineDash(dash);
    ctx.lineWidth = width + lineW * 1.1;
    ctx.strokeStyle = haloColor;
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  };

  ctx.save();
  // 1. Outer selected shape contour
  traceIconShapePath(
    ctx,
    settings.shape,
    layout.outerRect.x,
    layout.outerRect.y,
    layout.outerRect.size,
    layout.outerRect.size
  );
  strokeWithHalo([lineW * 5, lineW * 4], lineW * 1.4, 'rgba(59, 130, 246, 0.94)');

  // 2. Active mask / plate contour when distinct from outer shape
  if (layout.showMaskContour) {
    traceProceduralPlatePath(
      ctx,
      layout.maskShape,
      settings.shape,
      layout.maskRadiusPct,
      layout.maskRect.x,
      layout.maskRect.y,
      layout.maskRect.size,
      layout.maskRect.size
    );
    strokeWithHalo([lineW * 4, lineW * 3], lineW * 1.25, 'rgba(245, 158, 11, 0.94)');
  }

  // 3. Inner safe glyph zone adapted to the active shape & mask
  traceProceduralPlatePath(
    ctx,
    layout.safeShape,
    settings.shape,
    layout.safeRadiusPct,
    layout.safeRect.x,
    layout.safeRect.y,
    layout.safeRect.size,
    layout.safeRect.size
  );
  strokeWithHalo([lineW * 3, lineW * 3.5], lineW * 1.1, 'rgba(16, 185, 129, 0.92)');

  // 4. Center crosshair
  const mid = layout.fullSize / 2;
  const arm = layout.fullSize * 0.04;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(mid - arm, mid);
  ctx.lineTo(mid + arm, mid);
  ctx.moveTo(mid, mid - arm);
  ctx.lineTo(mid, mid + arm);
  ctx.lineWidth = lineW * 2;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.stroke();
  ctx.lineWidth = lineW;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke();
  ctx.restore();
}

export function getIconShapeClipPath(shape: IconShape): string {
  if (shape === 'square') return 'inset(0)';
  if (shape === 'circle') return 'circle(50% at 50% 50%)';
  const pts = sampleIconGeometryContour(shape, {
    samplesPerCurve: shape === 'ios' ? 16 : 32,
    scale: 100,
    useOpticalBox: shape === 'magicos',
  });
  return `polygon(${pts.map(([px, py]) => `${px.toFixed(2)}% ${py.toFixed(2)}%`).join(', ')})`;
}

let tintCanvas: HTMLCanvasElement | null = null;
let tintCtx: CanvasRenderingContext2D | null = null;

function applyOverlayTint(
  targetCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: IconLayerStyleConfig
): void {
  targetCtx.globalCompositeOperation = 'source-in';
  if (settings.overlayTintMode === 'gradient') {
    const angle = (((settings.overlayGradientAngle ?? 90) - 90) * Math.PI) / 180;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const span = Math.hypot(width, height) * 0.55;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const fill = targetCtx.createLinearGradient(
      cx - dx * span,
      cy - dy * span,
      cx + dx * span,
      cy + dy * span
    );
    fill.addColorStop(0, settings.overlayGradientFrom ?? '#ff6177');
    fill.addColorStop(0.5, settings.overlayGradientMid ?? '#9b73e8');
    fill.addColorStop(1, settings.overlayGradientTo ?? '#318cff');
    targetCtx.fillStyle = fill;
  } else {
    targetCtx.fillStyle = settings.overlayTintColor;
  }
  targetCtx.fillRect(0, 0, width, height);
}

function tintOverlayImage(
  img: HTMLImageElement,
  settings: IconLayerStyleConfig,
  w: number,
  h: number
): HTMLCanvasElement | null {
  const tw = clamp(Math.ceil(w), 1, 1024);
  const th = clamp(Math.ceil(h), 1, 1024);
  if (!tintCanvas) {
    tintCanvas = document.createElement('canvas');
    tintCtx = tintCanvas.getContext('2d');
  }
  if (!tintCanvas || !tintCtx) return null;
  if (tintCanvas.width !== tw || tintCanvas.height !== th) {
    tintCanvas.width = tw;
    tintCanvas.height = th;
  }
  tintCtx.save();
  tintCtx.clearRect(0, 0, tw, th);
  tintCtx.imageSmoothingEnabled = true;
  tintCtx.imageSmoothingQuality = 'high';
  tintCtx.drawImage(img, 0, 0, tw, th);
  applyOverlayTint(tintCtx, tw, th, settings);
  tintCtx.restore();
  return tintCanvas;
}

const reliefCache = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();

function hexToRgbaString(hex: string, alpha: number): string {
  const clean = /^#?[0-9a-f]{6}$/i.test(hex) ? hex.replace('#', '') : '28354b';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

interface OverlayRasterSize {
  width: number;
  height: number;
}

function resolveOverlayRasterSize(
  naturalWidth: number,
  naturalHeight: number,
  targetW: number,
  targetH: number,
  highQuality: boolean
): OverlayRasterSize {
  const maxCacheDim = highQuality ? 896 : 448;
  const desired = Math.max(targetW, targetH) * (highQuality ? 1.35 : 1.15);
  const bucket = Math.min(maxCacheDim, Math.max(160, Math.ceil(desired / 64) * 64));
  const scale = Math.min(1, bucket / Math.max(naturalWidth, naturalHeight, 1));
  return {
    width: Math.max(2, Math.round(naturalWidth * scale)),
    height: Math.max(2, Math.round(naturalHeight * scale)),
  };
}

function createDilatedSilhouette(
  sourceMask: HTMLCanvasElement,
  width: number,
  height: number,
  radius: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const sourceCtx = sourceMask.getContext('2d', { willReadFrequently: true });
  const targetCtx = canvas.getContext('2d', { willReadFrequently: true });
  if (!sourceCtx || !targetCtx) return canvas;

  const image = sourceCtx.getImageData(0, 0, width, height);
  const total = width * height;
  const grid = new Float32Array(total);
  const alpha = image.data;

  // Exact Euclidean distance transform on the alpha silhouette. Unlike
  // drawing many offset copies, this gives a smooth circular dilation without
  // scallops around tight curves or corners.
  for (let i = 0; i < total; i++) {
    grid[i] = alpha[i * 4 + 3] >= 128 ? 0 : 1e12;
  }

  const maxDim = Math.max(width, height);
  const f = new Float32Array(maxDim);
  const d = new Float32Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float32Array(maxDim + 1);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) f[x] = grid[row + x];
    edt1D(f, width, d, v, z);
    for (let x = 0; x < width; x++) grid[row + x] = d[x];
  }
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) f[y] = grid[y * width + x];
    edt1D(f, height, d, v, z);
    for (let y = 0; y < height; y++) grid[y * width + x] = d[y];
  }

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const original = alpha[p + 3] / 255;
    const distance = Math.sqrt(grid[i]);
    const coverage = clamp(radius + 0.5 - distance, 0, 1);
    const smoothCoverage = coverage * coverage * (3 - 2 * coverage);
    const expandedAlpha = Math.max(original, smoothCoverage);
    alpha[p] = 255;
    alpha[p + 1] = 255;
    alpha[p + 2] = 255;
    alpha[p + 3] = byteClamp(expandedAlpha * 255);
  }
  targetCtx.putImageData(image, 0, 0);
  return canvas;
}

function createGradientRingBand(
  outerMask: HTMLCanvasElement,
  subtractMask: HTMLCanvasElement,
  width: number,
  height: number,
  lightAngle: number,
  stops: Array<[number, string]>
): HTMLCanvasElement {
  const band = document.createElement('canvas');
  band.width = width;
  band.height = height;
  const ctx = band.getContext('2d');
  if (!ctx) return band;

  ctx.drawImage(outerMask, 0, 0);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(subtractMask, 0, 0);
  ctx.globalCompositeOperation = 'source-in';

  const angle = ((lightAngle - 90) * Math.PI) / 180;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const span = Math.hypot(width, height) * 0.55;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const gradient = ctx.createLinearGradient(
    cx - dx * span, cy - dy * span,
    cx + dx * span, cy + dy * span
  );
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  return band;
}

function resolveProcessedOverlay(
  img: HTMLImageElement,
  settings: IconLayerStyleConfig,
  targetW: number,
  targetH: number,
  highQuality: boolean
): HTMLImageElement | HTMLCanvasElement {
  if (!settings.overlayStyle || settings.overlayStyle === 'none') {
    if (settings.overlayTintEnabled) {
      return tintOverlayImage(img, settings, targetW * 1.5, targetH * 1.5) || img;
    }
    return img;
  }

  const nw = img.naturalWidth || 1;
  const nh = img.naturalHeight || 1;
  const raster = resolveOverlayRasterSize(nw, nh, targetW, targetH, highQuality);
  const rw = raster.width;
  const rh = raster.height;
  const isSticker = settings.overlayStyle === 'sticker';
  const shadowNorm = clamp(settings.overlayShadow / 100, 0, 1);
  const rimWidthNorm = clamp((settings.overlayRimWidth ?? 58) / 100, 0.1, 1);
  const outerRadius = isSticker ? Math.max(2, Math.min(rw, rh) * (0.008 + rimWidthNorm * 0.064)) : 0;
  const shadowBlur = isSticker ? Math.max(1.2, Math.min(rw, rh) * (0.006 + shadowNorm * 0.018)) : 0;
  const shadowOffsetY = isSticker ? Math.max(0.8, Math.min(rw, rh) * (0.004 + shadowNorm * 0.014)) : 0;
  const rimPad = isSticker ? Math.max(6, Math.ceil(outerRadius + shadowBlur * 3.25 + shadowOffsetY + 2)) : 0;

  const key = [
    settings.overlayStyle,
    settings.overlayStyleDepth,
    settings.overlayStyleGloss,
    settings.overlayStyleLight,
    settings.overlayShadow,
    settings.overlayShadowColor ?? '#28354b',
    settings.overlayRimColor ?? '#ffffff',
    settings.overlayRimWidth ?? 58,
    settings.overlayTintEnabled ? settings.overlayTintColor : 'orig',
    settings.overlayTintMode,
    settings.overlayGradientFrom,
    settings.overlayGradientMid,
    settings.overlayGradientTo,
    settings.overlayGradientAngle ?? 90,
    rw,
    rh,
    rimPad,
  ].join('|');

  let byKey = reliefCache.get(img);
  if (!byKey) {
    byKey = new Map();
    reliefCache.set(img, byKey);
  }
  const hit = byKey.get(key);
  if (hit) return hit;

  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = rw;
  sourceCanvas.height = rh;
  const sourceCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!sourceCtx) return img;
  sourceCtx.imageSmoothingEnabled = true;
  sourceCtx.imageSmoothingQuality = 'high';
  sourceCtx.drawImage(img, 0, 0, rw, rh);
  if (settings.overlayTintEnabled) applyOverlayTint(sourceCtx, rw, rh, settings);

  const pixels = sourceCtx.getImageData(0, 0, rw, rh);
  const shaded = applyOverlayRelief(pixels.data, rw, rh, {
    style: settings.overlayStyle,
    depth: settings.overlayStyleDepth,
    gloss: settings.overlayStyleGloss,
    lightAngle: settings.overlayStyleLight,
  });
  sourceCtx.putImageData(new ImageData(new Uint8ClampedArray(shaded), rw, rh), 0, 0);

  let resultCanvas: HTMLCanvasElement = sourceCanvas;
  if (isSticker) {
    const outW = rw + rimPad * 2;
    const outH = rh + rimPad * 2;
    resultCanvas = document.createElement('canvas');
    resultCanvas.width = outW;
    resultCanvas.height = outH;
    const resultCtx = resultCanvas.getContext('2d');
    if (!resultCtx) return sourceCanvas;

    // Alpha-only silhouette for clean rim construction and shadow extraction.
    const alphaMask = document.createElement('canvas');
    alphaMask.width = outW;
    alphaMask.height = outH;
    const alphaCtx = alphaMask.getContext('2d');
    if (!alphaCtx) return sourceCanvas;
    alphaCtx.drawImage(sourceCanvas, rimPad, rimPad);
    alphaCtx.globalCompositeOperation = 'source-in';
    alphaCtx.fillStyle = '#ffffff';
    alphaCtx.fillRect(0, 0, outW, outH);

    // Keep only the displaced shadow: subtract the original silhouette after
    // drawing it with a shadow, so the object is never painted twice.
    const shadowLayer = document.createElement('canvas');
    shadowLayer.width = outW;
    shadowLayer.height = outH;
    const shadowCtx = shadowLayer.getContext('2d');
    if (shadowCtx && settings.overlayShadow > 0) {
      // Use a binary source for shadow extraction. Removing the exact same
      // source leaves only the external blur, including at antialiased edges.
      const shadowMask = document.createElement('canvas');
      shadowMask.width = outW;
      shadowMask.height = outH;
      const shadowMaskCtx = shadowMask.getContext('2d', { willReadFrequently: true });
      if (shadowMaskCtx) {
        shadowMaskCtx.drawImage(alphaMask, 0, 0);
        const shadowPixels = shadowMaskCtx.getImageData(0, 0, outW, outH);
        for (let i = 0; i < shadowPixels.data.length; i += 4) {
          const covered = shadowPixels.data[i + 3] >= 128 ? 255 : 0;
          shadowPixels.data[i] = 255;
          shadowPixels.data[i + 1] = 255;
          shadowPixels.data[i + 2] = 255;
          shadowPixels.data[i + 3] = covered;
        }
        shadowMaskCtx.putImageData(shadowPixels, 0, 0);
        shadowCtx.shadowColor = hexToRgbaString(settings.overlayShadowColor ?? '#28354b', 0.08 + shadowNorm * 0.28);
        shadowCtx.shadowBlur = shadowBlur;
        shadowCtx.shadowOffsetX = 0;
        shadowCtx.shadowOffsetY = shadowOffsetY;
        shadowCtx.drawImage(shadowMask, 0, 0);
        shadowCtx.shadowColor = 'rgba(0,0,0,0)';
        shadowCtx.shadowBlur = 0;
        shadowCtx.shadowOffsetX = 0;
        shadowCtx.shadowOffsetY = 0;
        shadowCtx.globalCompositeOperation = 'destination-out';
        shadowCtx.drawImage(shadowMask, 0, 0);
        resultCtx.drawImage(shadowLayer, 0, 0);
      }
    }

    // Nested dilations produce a two-part sticker bevel: cool-grey outer rim
    // and a wider white face. The source antialiasing is retained at the core.
    const outerMask = createDilatedSilhouette(alphaMask, outW, outH, outerRadius);
    const innerRadius = outerRadius * 0.52;
    const innerMask = createDilatedSilhouette(alphaMask, outW, outH, innerRadius);
    const outerBand = createGradientRingBand(
      outerMask, innerMask, outW, outH, settings.overlayStyleLight,
      [[0, adjustHexColor(settings.overlayRimColor ?? '#ffffff', 12)], [0.35, adjustHexColor(settings.overlayRimColor ?? '#ffffff', -28)], [0.62, adjustHexColor(settings.overlayRimColor ?? '#ffffff', 7)], [1, adjustHexColor(settings.overlayRimColor ?? '#ffffff', -20)]]
    );
    const innerBand = createGradientRingBand(
      innerMask, alphaMask, outW, outH, settings.overlayStyleLight,
      [[0, adjustHexColor(settings.overlayRimColor ?? '#ffffff', 15)], [0.42, settings.overlayRimColor ?? '#ffffff'], [0.78, adjustHexColor(settings.overlayRimColor ?? '#ffffff', -8)], [1, adjustHexColor(settings.overlayRimColor ?? '#ffffff', -18)]]
    );

    resultCtx.drawImage(outerBand, 0, 0);
    resultCtx.drawImage(innerBand, 0, 0);
    resultCtx.drawImage(sourceCanvas, rimPad, rimPad);
  }

  if (byKey.size >= 4) {
    const oldest = byKey.keys().next().value;
    if (oldest !== undefined) {
      const old = byKey.get(oldest);
      byKey.delete(oldest);
      if (old) {
        old.width = 0;
        old.height = 0;
      }
    }
  }
  byKey.set(key, resultCanvas);
  return resultCanvas;
}

export interface IconPlateLayerConfig {
  shape: IconShape;
  platePreset: IconPlatePresetId;
  plateMode?: IconPlateMode;
  plateShape?: IconPlateShape;
  plateRadius?: number;
  plateFillMode?: IconPlateFillMode;
  plateColor?: string;
  plateGradientFrom?: string;
  plateGradientTo?: string;
  plateGradientAngle?: number;
  plateGradientType?: IconPlateGradientType;
  plateMaterial?: IconPlateMaterial;
  plateOpacity: number;
  plateScale: number;
  plateBlur: number;
  plateMatchShape: boolean;
  plateTintEnabled: boolean;
  plateTintColor: string;
  customPlateUrl?: string | null;
}

interface ResolvedProceduralPlate {
  plateShape: IconPlateShape;
  radiusPct: number;
  fillMode: IconPlateFillMode;
  color: string;
  gradFrom: string;
  gradTo: string;
  gradAngle: number;
  gradType: IconPlateGradientType;
  material: IconPlateMaterial;
  mode: IconPlateMode;
}

const LEGACY_PRESET_MAP: Record<
  string,
  { fillMode: IconPlateFillMode; color: string; from: string; to: string; angle: number; material: IconPlateMaterial }
> = {
  borderAlt: { fillMode: 'gradient', color: '#334155', from: '#475569', to: '#1e293b', angle: 150, material: 'matte' },
  border: { fillMode: 'gradient', color: '#38bdf8', from: '#dbeafe', to: '#3b82f6', angle: 135, material: 'glass' },
  both: { fillMode: 'gradient', color: '#60a5fa', from: '#bae6fd', to: '#1d4ed8', angle: 140, material: 'volume' },
  dark: { fillMode: 'solid', color: '#141821', from: '#272f3d', to: '#0b0e14', angle: 165, material: 'matte' },
  glass: { fillMode: 'gradient', color: '#e0f2fe', from: '#f0f9ff', to: '#7dd3fc', angle: 135, material: 'glass' },
  pearl: { fillMode: 'gradient', color: '#f8fafc', from: '#fffdf9', to: '#cbd5e1', angle: 160, material: 'glossy' },
  neon: { fillMode: 'gradient', color: '#d946ef', from: '#d946ef', to: '#06b6d4', angle: 135, material: 'neon' },
  ceramic: { fillMode: 'solid', color: '#e5e7eb', from: '#f3f4f6', to: '#d1d5db', angle: 165, material: 'matte' },
  aurora: { fillMode: 'gradient', color: '#6366f1', from: '#22d3ee', to: '#9333ea', angle: 135, material: 'glossy' },
  titanium: { fillMode: 'gradient', color: '#64748b', from: '#94a3b8', to: '#1e293b', angle: 145, material: 'metallic' },
};

export function resolveProceduralPlate(settings: IconPlateLayerConfig): ResolvedProceduralPlate {
  const legacy = LEGACY_PRESET_MAP[settings.platePreset] ?? LEGACY_PRESET_MAP.borderAlt;
  const tint = settings.plateTintEnabled ? settings.plateTintColor : null;
  return {
    plateShape: settings.plateShape ?? 'match',
    radiusPct: clamp(settings.plateRadius ?? 28, 0, 50),
    fillMode: settings.plateFillMode ?? legacy.fillMode,
    color: tint ?? settings.plateColor ?? legacy.color,
    gradFrom: tint ?? settings.plateGradientFrom ?? legacy.from,
    gradTo: tint ? adjustHexColor(tint, -36) : settings.plateGradientTo ?? legacy.to,
    gradAngle: ((settings.plateGradientAngle ?? legacy.angle) % 360 + 360) % 360,
    gradType: settings.plateGradientType ?? 'linear',
    material: settings.plateMaterial ?? legacy.material,
    mode: settings.plateMode ?? 'background',
  };
}

function buildPlateFillStyle(
  ctx: CanvasRenderingContext2D,
  resolved: ResolvedProceduralPlate,
  x: number,
  y: number,
  w: number,
  h: number
): string | CanvasGradient {
  if (resolved.fillMode === 'solid') {
    return resolved.color;
  }
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (resolved.gradType === 'radial') {
    const g = ctx.createRadialGradient(
      cx - w * 0.16,
      cy - h * 0.2,
      w * 0.04,
      cx,
      cy,
      Math.max(w, h) * 0.72
    );
    g.addColorStop(0, resolved.gradFrom);
    g.addColorStop(1, resolved.gradTo);
    return g;
  }
  const rad = ((resolved.gradAngle - 90) * Math.PI) / 180;
  const dx = Math.cos(rad) * (w * 0.55);
  const dy = Math.sin(rad) * (h * 0.55);
  const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  g.addColorStop(0, resolved.gradFrom);
  g.addColorStop(1, resolved.gradTo);
  return g;
}

export function drawIconPlateLayer(
  ctx: CanvasRenderingContext2D,
  targetSize: number,
  settings: IconPlateLayerConfig,
  _customPlateImg?: HTMLImageElement | null,
  skipOuterShapeClip = false
): void {
  const size = targetSize;
  const scale = clamp(settings.plateScale ?? 100, 80, 115) / 100;
  const inset = (size * (1 - scale)) / 2;
  const x = inset;
  const y = inset;
  const w = size - inset * 2;
  const h = size - inset * 2;
  const opacity = clamp(settings.plateOpacity ?? 100, 0, 150) / 100;
  const alpha = Math.min(1, opacity);
  const blur = (Math.max(0, settings.plateBlur ?? 0) * size) / 500;
  const resolved = resolveProceduralPlate(settings);
  const accentFrom = resolved.fillMode === 'solid' ? resolved.color : resolved.gradFrom;
  const accentTo =
    resolved.fillMode === 'solid' ? adjustHexColor(resolved.color, -32) : resolved.gradTo;

  const traceAt = (pad: number) => {
    traceProceduralPlatePath(
      ctx,
      resolved.plateShape,
      settings.shape,
      resolved.radiusPct,
      x + pad,
      y + pad,
      Math.max(4, w - pad * 2),
      Math.max(4, h - pad * 2)
    );
  };

  // Frame mode draws a crisp, hollow procedural bezel so the underlying icon background stays visible.
  if (resolved.mode === 'frame') {
    ctx.save();
    if (settings.plateMatchShape && !skipOuterShapeClip) {
      traceIconShapePath(ctx, settings.shape, 0, 0, size, size);
      ctx.clip();
    }
    if (blur > 0 && 'filter' in ctx) ctx.filter = `blur(${blur.toFixed(2)}px)`;
    const frameW = Math.max(2, size * (resolved.material === 'volume' ? 0.048 : resolved.material === 'neon' ? 0.032 : 0.036));
    traceAt(frameW * 0.55);
    ctx.globalAlpha = alpha * (resolved.material === 'glass' ? 0.75 : 0.96);
    ctx.lineWidth = frameW;
    ctx.strokeStyle = buildPlateFillStyle(ctx, resolved, x, y, w, h);
    if (resolved.material === 'neon') {
      ctx.shadowColor = accentFrom;
      ctx.shadowBlur = size * 0.065;
    }
    ctx.stroke();

    // Inner specular lip for glossy / volume / glass / metallic
    if (resolved.material !== 'matte') {
      ctx.shadowBlur = 0;
      traceAt(frameW * 1.05);
      const lip = ctx.createLinearGradient(x, y, x, y + h);
      lip.addColorStop(0, 'rgba(255,255,255,0.85)');
      lip.addColorStop(0.5, 'rgba(255,255,255,0.18)');
      lip.addColorStop(1, 'rgba(0,0,0,0.4)');
      ctx.globalAlpha = alpha * (resolved.material === 'glass' ? 0.9 : 0.65);
      ctx.lineWidth = Math.max(1, size * 0.009);
      ctx.strokeStyle = lip;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Background surface mode — fully procedural geometry + distinct material shading
  ctx.save();
  if (settings.plateMatchShape && !skipOuterShapeClip) {
    traceIconShapePath(ctx, settings.shape, 0, 0, size, size);
    ctx.clip();
  }
  const plateMatchesOuter =
    skipOuterShapeClip &&
    (resolved.plateShape === 'match' || resolved.plateShape === settings.shape) &&
    Math.abs(scale - 1) <= 0.005;
  if (!plateMatchesOuter) {
    traceAt(0);
    ctx.clip();
  }
  if (blur > 0 && 'filter' in ctx) ctx.filter = `blur(${blur.toFixed(2)}px)`;

  if (resolved.material === 'neon') {
    // Deep dark core so the neon contour pops unmistakably
    const core = ctx.createRadialGradient(
      x + w * 0.5,
      y + h * 0.45,
      w * 0.08,
      x + w * 0.5,
      y + h * 0.5,
      w * 0.72
    );
    core.addColorStop(0, adjustHexColor(accentTo, -68));
    core.addColorStop(1, '#090b12');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = core;
    ctx.fillRect(x, y, w, h);

    // Subtle colored inner ambient halo
    const halo = ctx.createLinearGradient(x, y, x + w, y + h);
    halo.addColorStop(0, accentFrom);
    halo.addColorStop(1, accentTo);
    ctx.globalAlpha = alpha * 0.22;
    ctx.fillStyle = halo;
    ctx.fillRect(x, y, w, h);
  } else if (resolved.material === 'glass') {
    // Semi-transparent crystalline lens
    ctx.globalAlpha = alpha * 0.36;
    ctx.fillStyle = buildPlateFillStyle(ctx, resolved, x, y, w, h);
    ctx.fillRect(x, y, w, h);

    const sheen = ctx.createLinearGradient(x, y, x + w * 0.85, y + h * 0.85);
    sheen.addColorStop(0, 'rgba(255,255,255,0.62)');
    sheen.addColorStop(0.28, 'rgba(255,255,255,0.12)');
    sheen.addColorStop(0.62, 'rgba(255,255,255,0.02)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.28)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = sheen;
    ctx.fillRect(x, y, w, h);
  } else {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = buildPlateFillStyle(ctx, resolved, x, y, w, h);
    ctx.fillRect(x, y, w, h);

    if (resolved.material === 'matte') {
      // Soft velvety vertical lift, zero hard specular glare
      const soft = ctx.createLinearGradient(x, y, x, y + h);
      soft.addColorStop(0, 'rgba(255,255,255,0.08)');
      soft.addColorStop(0.5, 'rgba(255,255,255,0)');
      soft.addColorStop(1, 'rgba(0,0,0,0.11)');
      ctx.fillStyle = soft;
      ctx.fillRect(x, y, w, h);
    } else if (resolved.material === 'glossy') {
      // Crisp upper curved specular cap
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x + w * 0.5, y + h * 0.08, w * 0.68, h * 0.44, 0, 0, Math.PI * 2);
      const cap = ctx.createLinearGradient(x, y, x, y + h * 0.52);
      cap.addColorStop(0, 'rgba(255,255,255,0.68)');
      cap.addColorStop(0.65, 'rgba(255,255,255,0.16)');
      cap.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = cap;
      ctx.fill();
      ctx.restore();

      const lower = ctx.createLinearGradient(x, y + h * 0.72, x, y + h);
      lower.addColorStop(0, 'rgba(0,0,0,0)');
      lower.addColorStop(1, 'rgba(0,0,0,0.26)');
      ctx.fillStyle = lower;
      ctx.fillRect(x, y + h * 0.72, w, h * 0.28);
    } else if (resolved.material === 'volume') {
      // Sculpted raster pillow bevel (top-left light + bottom-right depth)
      const dome = ctx.createRadialGradient(
        x + w * 0.34,
        y + h * 0.22,
        w * 0.02,
        x + w * 0.5,
        y + h * 0.52,
        w * 0.72
      );
      dome.addColorStop(0, 'rgba(255,255,255,0.44)');
      dome.addColorStop(0.45, 'rgba(255,255,255,0.06)');
      dome.addColorStop(0.82, 'rgba(0,0,0,0.16)');
      dome.addColorStop(1, 'rgba(0,0,0,0.44)');
      ctx.fillStyle = dome;
      ctx.fillRect(x, y, w, h);

      // Inner sculpted shadow lip
      traceAt(size * 0.032);
      ctx.lineWidth = Math.max(2, size * 0.028);
      const bevel = ctx.createLinearGradient(x, y, x, y + h);
      bevel.addColorStop(0, 'rgba(255,255,255,0.45)');
      bevel.addColorStop(0.45, 'rgba(255,255,255,0)');
      bevel.addColorStop(0.65, 'rgba(0,0,0,0)');
      bevel.addColorStop(1, 'rgba(0,0,0,0.48)');
      ctx.strokeStyle = bevel;
      ctx.stroke();
    } else if (resolved.material === 'metallic') {
      // Brushed anisotropic diagonal bands
      const bands = ctx.createLinearGradient(x, y, x + w, y + h);
      bands.addColorStop(0, 'rgba(255,255,255,0.42)');
      bands.addColorStop(0.22, 'rgba(0,0,0,0.18)');
      bands.addColorStop(0.48, 'rgba(255,255,255,0.52)');
      bands.addColorStop(0.72, 'rgba(0,0,0,0.28)');
      bands.addColorStop(1, 'rgba(255,255,255,0.34)');
      ctx.fillStyle = bands;
      ctx.fillRect(x, y, w, h);
    }
  }
  ctx.restore();

  // Crisp outer rim stroke tailored per material
  ctx.save();
  if (settings.plateMatchShape && !skipOuterShapeClip) {
    traceIconShapePath(ctx, settings.shape, 0, 0, size, size);
    ctx.clip();
  }
  const strokePad = Math.max(1, size * (resolved.material === 'neon' ? 0.028 : 0.014));
  traceAt(strokePad);
  if (resolved.material === 'matte') {
    ctx.globalAlpha = alpha * 0.28;
    ctx.lineWidth = Math.max(1, size * 0.008);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.stroke();
  } else if (resolved.material === 'neon') {
    const neonRim = ctx.createLinearGradient(x, y, x + w, y + h);
    neonRim.addColorStop(0, accentFrom);
    neonRim.addColorStop(1, accentTo);
    ctx.shadowColor = accentFrom;
    ctx.shadowBlur = size * 0.065;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(2, size * 0.024);
    ctx.strokeStyle = neonRim;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1, size * 0.008);
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.stroke();
  } else {
    const rim = ctx.createLinearGradient(x, y, x + w * 0.3, y + h);
    rim.addColorStop(0, resolved.material === 'glass' ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.78)');
    rim.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    rim.addColorStop(1, resolved.material === 'metallic' ? 'rgba(255,255,255,0.52)' : 'rgba(0,0,0,0.42)');
    ctx.globalAlpha = alpha * (resolved.material === 'glass' ? 0.92 : 0.8);
    ctx.lineWidth = Math.max(1.5, size * (resolved.material === 'metallic' ? 0.018 : 0.013));
    ctx.strokeStyle = rim;
    ctx.stroke();
  }
  ctx.restore();
}

export type IconLayerStyleConfig = Omit<IconSettings, 'name' | 'size' | 'stageBackdrop' | 'bgMode' | 'outlineWidth'> & {
  bgMode: IconSettings['bgMode'] | 'glass';
  overlayTintMode?: IconLayerTintMode;
  overlayGradientFrom?: string;
  overlayGradientMid?: string;
  overlayGradientTo?: string;
  overlayGradientAngle?: number;
  overlayRimColor?: string;
  overlayRimWidth?: number;
  overlayShadowColor?: string;
};

export function resolveLiquidGlassShapeParams(
  innerSize: number,
  settings: IconLayerStyleConfig
): { cornerR: number; isRounded: boolean } {
  if (settings.bgMode === 'plate' && !settings.plateMatchShape) {
    const resolved = resolveProceduralPlate(settings);
    const plateKind = resolved.plateShape === 'match' ? settings.shape : resolved.plateShape;
    if (plateKind === 'square') return { cornerR: 0, isRounded: false };
    if (plateKind === 'circle') return { cornerR: Math.round(innerSize * 0.5), isRounded: true };
    if (plateKind === 'squircle' || plateKind === 'samsung' || plateKind === 'oneuiClassic') return { cornerR: Math.round(innerSize * 0.36), isRounded: true };
    if (plateKind === 'rounded') {
      return {
        cornerR: Math.round((innerSize * clamp(resolved.radiusPct, 0, 50)) / 100),
        isRounded: resolved.radiusPct > 0,
      };
    }
    return { cornerR: Math.round(innerSize * 0.25), isRounded: true };
  }
  if (settings.shape === 'square') return { cornerR: 0, isRounded: false };
  if (settings.shape === 'circle') return { cornerR: Math.round(innerSize * 0.5), isRounded: true };
  if (settings.shape === 'magicos') return { cornerR: Math.round(innerSize * 0.408), isRounded: true };
  if (settings.shape === 'squircle' || settings.shape === 'samsung' || settings.shape === 'oneuiClassic') return { cornerR: Math.round(innerSize * 0.36), isRounded: true };
  return { cornerR: Math.round(innerSize * 0.25), isRounded: true };
}

function computePlateTargetBounds(
  padPx: number,
  innerSize: number,
  settings: Pick<IconSettings, 'plateScale' | 'plateShape' | 'plateRadius' | 'shape'>
): {
  x: number;
  y: number;
  size: number;
  plateShape: IconPlateShape;
  radiusPct: number;
} {
  const scale = clamp(settings.plateScale ?? 100, 80, 115) / 100;
  const inset = (innerSize * (1 - scale)) / 2;
  return {
    x: padPx + inset,
    y: padPx + inset,
    size: Math.max(4, innerSize - inset * 2),
    plateShape: settings.plateShape ?? 'match',
    radiusPct: clamp(settings.plateRadius ?? 28, 0, 50),
  };
}

function traceIconEffectivePlatePath(
  ctx: CanvasRenderingContext2D,
  padPx: number,
  innerSize: number,
  settings: Pick<IconSettings, 'plateScale' | 'plateShape' | 'plateRadius' | 'shape'>
): void {
  const b = computePlateTargetBounds(padPx, innerSize, settings);
  traceProceduralPlatePath(
    ctx,
    b.plateShape,
    settings.shape,
    b.radiusPct,
    b.x,
    b.y,
    b.size,
    b.size
  );
}

export function createIconSolidFillStyle(
  context: Pick<CanvasRenderingContext2D, 'createLinearGradient'>,
  size: number,
  solidColor: string,
  solidDepth: boolean
): string | CanvasGradient {
  if (!solidDepth) return solidColor;

  const gradient = context.createLinearGradient(0, 0, 0, size);
  gradient.addColorStop(0, adjustHexColor(solidColor, 16));
  gradient.addColorStop(0.42, solidColor);
  gradient.addColorStop(1, adjustHexColor(solidColor, -14));
  return gradient;
}

export function createIconBackdropCanvas(
  innerSize: number,
  settings: IconLayerStyleConfig,
  bgPhotoImg: HTMLImageElement | null,
  highQuality: boolean,
  skipOuterShapeClip = false,
  skipBackgroundPlate = false
): HTMLCanvasElement | null {
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = innerSize;
  bgCanvas.height = innerSize;
  const needsPixelReadback =
    settings.showLiquidGlass &&
    settings.bgMode !== 'glass' &&
    (settings.glassEdge > 0 || settings.glassWave > 0);
  const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: needsPixelReadback });
  if (!bgCtx) return null;

  if (settings.bgMode === 'live') {
    renderLiveGradient(bgCtx, settings.referenceGradient, 23063, {
      width: innerSize,
      height: innerSize,
      fieldRes: highQuality ? 260 : 140,
    });
  } else if (settings.bgMode === 'plate') {
    drawIconPlateLayer(bgCtx, innerSize, settings, undefined, skipOuterShapeClip);
  } else if (settings.bgMode === 'photo' && bgPhotoImg && bgPhotoImg.naturalWidth > 0) {
    const nw = bgPhotoImg.naturalWidth;
    const nh = bgPhotoImg.naturalHeight;
    const cover = Math.max(innerSize / nw, innerSize / nh);
    const zoom = clamp(settings.bgPhotoZoom / 100, 1, 3);
    const dw = nw * cover * zoom;
    const dh = nh * cover * zoom;
    const dx = (innerSize - dw) / 2 + (settings.bgPhotoX / 100) * (innerSize * 0.45);
    const dy = (innerSize - dh) / 2 + (settings.bgPhotoY / 100) * (innerSize * 0.45);

    bgCtx.save();
    bgCtx.imageSmoothingEnabled = true;
    bgCtx.imageSmoothingQuality = 'high';
    const filters: string[] = [];
    if (settings.bgPhotoBlur > 0) {
      filters.push(`blur(${((settings.bgPhotoBlur * innerSize) / 500).toFixed(1)}px)`);
    }
    if (settings.bgPhotoBrightness !== 100) {
      filters.push(`brightness(${settings.bgPhotoBrightness}%)`);
    }
    if (filters.length && 'filter' in bgCtx) bgCtx.filter = filters.join(' ');
    bgCtx.drawImage(bgPhotoImg, dx, dy, dw, dh);
    bgCtx.restore();
  } else if (settings.bgMode === 'solid') {
    bgCtx.fillStyle = createIconSolidFillStyle(
      bgCtx,
      innerSize,
      settings.solidColor,
      settings.solidDepth
    );
    bgCtx.fillRect(0, 0, innerSize, innerSize);
  }

  // If plate is enabled as the background pod layer over solid/gradient/photo
  if (!skipBackgroundPlate && settings.plateEnabled && settings.plateMode === 'background' && settings.bgMode !== 'plate') {
    drawIconPlateLayer(bgCtx, innerSize, settings, undefined, skipOuterShapeClip);
  }

  if (settings.showLiquidGlass && settings.bgMode !== 'glass') {
    const { cornerR, isRounded } = resolveLiquidGlassShapeParams(innerSize, settings);
    const maxGlassDim = highQuality ? 1024 : 520;
    if (innerSize > maxGlassDim) {
      const glassCanvas = document.createElement('canvas');
      glassCanvas.width = maxGlassDim;
      glassCanvas.height = maxGlassDim;
      try {
        const glassCtx = glassCanvas.getContext('2d', { willReadFrequently: true });
        if (glassCtx) {
          glassCtx.imageSmoothingEnabled = true;
          glassCtx.imageSmoothingQuality = 'high';
          glassCtx.drawImage(bgCanvas, 0, 0, maxGlassDim, maxGlassDim);
          const scaledCornerR = Math.round((cornerR * maxGlassDim) / innerSize);
          applyLiquidGlassRefraction(
            glassCtx,
            maxGlassDim,
            maxGlassDim,
            scaledCornerR,
            isRounded,
            settings.glassEdge,
            settings.glassWave
          );
          bgCtx.clearRect(0, 0, innerSize, innerSize);
          bgCtx.imageSmoothingEnabled = true;
          bgCtx.imageSmoothingQuality = 'high';
          bgCtx.drawImage(glassCanvas, 0, 0, innerSize, innerSize);
        }
      } finally {
        glassCanvas.width = 0;
        glassCanvas.height = 0;
      }
    } else {
      applyLiquidGlassRefraction(
        bgCtx,
        innerSize,
        innerSize,
        cornerR,
        isRounded,
        settings.glassEdge,
        settings.glassWave
      );
    }
  }

  return bgCanvas;
}

export function drawIconRimGloss(
  ctx: CanvasRenderingContext2D,
  fullSize: number,
  padPx: number,
  innerSize: number,
  shape: IconShape,
  rimGloss: number,
  traceOverride?: () => void,
  boundsOverride?: { x: number; y: number; size: number }
): void {
  if (rimGloss <= 0) return;
  const bx = boundsOverride ? boundsOverride.x : padPx;
  const by = boundsOverride ? boundsOverride.y : padPx;
  const bs = boundsOverride ? boundsOverride.size : innerSize;
  const glossNorm = clamp(rimGloss / 100, 0, 1);
  const topGlow = ctx.createRadialGradient(
    fullSize * 0.5,
    by - bs * 0.12,
    bs * 0.05,
    fullSize * 0.5,
    by + bs * 0.12,
    bs * 0.65
  );
  topGlow.addColorStop(0, `rgba(255, 255, 255, ${(0.18 * glossNorm).toFixed(3)})`);
  topGlow.addColorStop(0.55, `rgba(255, 255, 255, ${(0.04 * glossNorm).toFixed(3)})`);
  topGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(bx, by, bs, bs);

  const rimGrad = ctx.createLinearGradient(0, by, 0, by + bs);
  rimGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.42 * glossNorm).toFixed(3)})`);
  rimGrad.addColorStop(0.28, `rgba(255, 255, 255, ${(0.12 * glossNorm).toFixed(3)})`);
  rimGrad.addColorStop(0.78, `rgba(255, 255, 255, ${(0.03 * glossNorm).toFixed(3)})`);
  rimGrad.addColorStop(1, `rgba(0, 0, 0, ${(0.28 * glossNorm).toFixed(3)})`);

  ctx.save();
  if (traceOverride) {
    traceOverride();
  } else {
    traceIconShapePath(ctx, shape, padPx, padPx, innerSize, innerSize);
  }
  ctx.lineWidth = Math.max(2, bs * 0.022);
  ctx.strokeStyle = rimGrad;
  ctx.stroke();
  ctx.restore();
}

export function drawIconOverlayLayer(
  ctx: CanvasRenderingContext2D,
  fullSize: number,
  innerSize: number,
  settings: IconLayerStyleConfig,
  overlayImg: HTMLImageElement | null,
  highQuality: boolean
): void {
  if (!overlayImg || overlayImg.naturalWidth === 0 || overlayImg.naturalHeight === 0) return;
  const nw = overlayImg.naturalWidth;
  const nh = overlayImg.naturalHeight;
  const scaleNorm = clamp(settings.overlayScale, 5, 250) / 100;
  let drawW: number;
  let drawH: number;
  if (settings.overlayFit === 'stretch') {
    drawW = innerSize * scaleNorm;
    drawH = innerSize * scaleNorm;
  } else {
    const targetBox = innerSize * scaleNorm;
    const ratio = Math.min(targetBox / nw, targetBox / nh);
    drawW = nw * ratio;
    drawH = nh * ratio;
  }

  const cx = fullSize / 2 + (settings.overlayX / 100) * (innerSize * 0.5);
  const cy = fullSize / 2 + (settings.overlayY / 100) * (innerSize * 0.5);

  ctx.save();
  ctx.globalAlpha = clamp(settings.overlayOpacity / 100, 0.05, 1);
  ctx.globalCompositeOperation = settings.overlayBlend;
  ctx.translate(cx, cy);
  if (settings.overlayRotation !== 0) {
    ctx.rotate((settings.overlayRotation * Math.PI) / 180);
  }
  if (settings.overlayShadow > 0) {
    const sh = settings.overlayShadow / 100;
    ctx.shadowColor = hexToRgbaString(settings.overlayShadowColor ?? '#28354b', 0.52 * sh);
    ctx.shadowBlur = Math.max(2, innerSize * 0.08 * sh);
    ctx.shadowOffsetY = Math.max(1, innerSize * 0.028 * sh);
  }
  if (settings.overlayStyle === 'lens') {
    const lift = clamp(settings.overlayShadow / 100, 0, 1);
    ctx.shadowColor = hexToRgbaString(settings.overlayShadowColor ?? '#28354b', 0.38 * lift);
    ctx.shadowBlur = lift > 0 ? Math.max(2, Math.min(drawW, drawH) * 0.038 * lift) : 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = lift > 0 ? Math.max(2, Math.min(drawW, drawH) * 0.022 * lift) : 0;
  }
  if (settings.overlayStyle === 'liquidGlass') {
    const glassShadow = clamp(settings.overlayShadow / 100, 0, 1);
    ctx.shadowColor = hexToRgbaString(settings.overlayShadowColor ?? '#28354b', 0.24 * glassShadow);
    ctx.shadowBlur = glassShadow > 0 ? Math.max(1, Math.min(drawW, drawH) * (0.03 * glassShadow)) : 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = glassShadow > 0 ? Math.max(0.5, Math.min(drawW, drawH) * (0.012 * glassShadow)) : 0;
  }
  if (settings.overlayStyle === 'acrylic' || settings.overlayStyle === 'acrylicGlass') {
    // The surface shader already creates its inner glow. The outer shadow is
    // a separate control and must use the selected shadow colour and strength.
    const shadowNorm = clamp(settings.overlayShadow / 100, 0, 1);
    const shadowRadius = Math.min(drawW, drawH) * 0.024 * shadowNorm;
    ctx.shadowColor = hexToRgbaString(settings.overlayShadowColor ?? '#28354b', 0.34 * shadowNorm);
    ctx.shadowBlur = shadowNorm > 0 ? Math.max(1, shadowRadius) : 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = shadowNorm > 0 ? Math.max(0.5, Math.min(drawW, drawH) * 0.01 * shadowNorm) : 0;
  }
  const source = resolveProcessedOverlay(
    overlayImg,
    settings,
    drawW,
    drawH,
    highQuality
  );
  const stickerRaster = settings.overlayStyle === 'sticker'
    ? resolveOverlayRasterSize(nw, nh, drawW, drawH, highQuality)
    : null;
  const stickerRimWidth = clamp((settings.overlayRimWidth ?? 58) / 100, 0.1, 1);
  const stickerOuterRadius = stickerRaster
    ? Math.max(2, Math.min(stickerRaster.width, stickerRaster.height) * (0.008 + stickerRimWidth * 0.064))
    : 0;
  const stickerShadowNorm = clamp(settings.overlayShadow / 100, 0, 1);
  const stickerShadowBlur = stickerRaster
    ? Math.max(1.2, Math.min(stickerRaster.width, stickerRaster.height) * (0.006 + stickerShadowNorm * 0.018))
    : 0;
  const stickerShadowOffset = stickerRaster
    ? Math.max(0.8, Math.min(stickerRaster.width, stickerRaster.height) * (0.004 + stickerShadowNorm * 0.014))
    : 0;
  const stickerRimPad = stickerRaster
    ? Math.max(6, Math.ceil(stickerOuterRadius + stickerShadowBlur * 3.25 + stickerShadowOffset + 2))
    : 0;
  const renderedW = stickerRaster
    ? drawW * (stickerRaster.width + stickerRimPad * 2) / stickerRaster.width
    : drawW;
  const renderedH = stickerRaster
    ? drawH * (stickerRaster.height + stickerRimPad * 2) / stickerRaster.height
    : drawH;
  if (settings.overlayStyle === 'sticker') {
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }
  ctx.drawImage(source, -renderedW / 2, -renderedH / 2, renderedW, renderedH);
  ctx.restore();
}

function resolveSupersampleFactor(targetSize: number, highQuality: boolean): number {
  // Live editor previews already render at device-pixel dimensions. Keep a
  // modest 2x edge-quality buffer for small previews, but avoid the 3x/2x
  // supersampling used for exports on every slider-driven preview update.
  if (!highQuality) {
    if (targetSize <= 384) return 2;
    return 1;
  }
  if (targetSize <= 256) return 4;
  if (targetSize <= 384) return 3;
  if (targetSize <= 800) return 2;
  return 1;
}

function applySinglePassShapeMask(
  workCtx: CanvasRenderingContext2D,
  maskCanvas: HTMLCanvasElement,
  maskCtx: CanvasRenderingContext2D,
  fullSize: number,
  padPx: number,
  innerSize: number,
  shape: IconShape,
  traceOverride?: () => void
): void {
  maskCtx.clearRect(0, 0, fullSize, fullSize);
  if (traceOverride) {
    traceOverride();
  } else {
    traceIconShapePath(maskCtx, shape, padPx, padPx, innerSize, innerSize);
  }
  maskCtx.fillStyle = '#000000';
  maskCtx.fill();

  workCtx.save();
  workCtx.globalCompositeOperation = 'destination-in';
  workCtx.imageSmoothingEnabled = true;
  workCtx.imageSmoothingQuality = 'high';
  workCtx.drawImage(maskCanvas, 0, 0, fullSize, fullSize);
  workCtx.restore();
}

function drawIconOutline(ctx: CanvasRenderingContext2D, fullSize: number, padPx: number, innerSize: number, settings: IconSettings): void {
  const amount = Math.max(0, Math.min(100, Number(settings.outlineWidth) || 0));
  if (amount <= 0) return;
  ctx.save();
  traceIconShapePath(ctx, settings.shape, padPx, padPx, innerSize, innerSize);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.5, (innerSize * 0.0008) * amount);
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.stroke();
  ctx.restore();
}

export function renderIconCanvas(params: {
  ctx: CanvasRenderingContext2D;
  size: number;
  settings: IconSettings;
  bgPhotoImg: HTMLImageElement | null;
  overlayImg: HTMLImageElement | null;
  highQuality: boolean;
}): void {
  const { ctx, size, settings, bgPhotoImg, overlayImg, highQuality } = params;
  const baseRect = computeRenderSurfaceRect(size, settings.shape, settings.padding);
  const hasActivePlate = settings.bgMode === 'plate' || Boolean(settings.plateEnabled);
  const clipPlateToOuterShape = !hasActivePlate || settings.plateMatchShape;
  const canSupersample =
    typeof document !== 'undefined' &&
    typeof ctx.fill === 'function' &&
    typeof ctx.rect === 'function';

  if (canSupersample) {
    const ss = resolveSupersampleFactor(baseRect.fullSize, highQuality);
    const ssFull = baseRect.fullSize * ss;
    const ssPad = baseRect.padPx * ss;
    const ssInner = baseRect.innerSize * ss;
    const skipBackdropPlate = !clipPlateToOuterShape && settings.bgMode !== 'plate';

    const bgCanvas = createIconBackdropCanvas(
      ssInner,
      settings,
      bgPhotoImg,
      highQuality,
      true,
      skipBackdropPlate
    );
    if (!bgCanvas) return;

    const workCanvas = document.createElement('canvas');
    workCanvas.width = ssFull;
    workCanvas.height = ssFull;
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = ssFull;
    maskCanvas.height = ssFull;

    ctx.save();
    try {
      const workCtx = workCanvas.getContext('2d');
      const maskCtx = maskCanvas.getContext('2d');
      if (!workCtx || !maskCtx) return;

      workCtx.clearRect(0, 0, ssFull, ssFull);
      workCtx.imageSmoothingEnabled = true;
      workCtx.imageSmoothingQuality = 'high';

      workCtx.globalAlpha = Math.max(0, Math.min(100, settings.backgroundOpacity ?? 100)) / 100;
      workCtx.drawImage(bgCanvas, ssPad, ssPad, ssInner, ssInner);
      workCtx.globalAlpha = 1;

      if (clipPlateToOuterShape) {
        if (settings.plateEnabled && settings.plateMode === 'frame') {
          workCtx.save();
          workCtx.translate(ssPad, ssPad);
          drawIconPlateLayer(workCtx, ssInner, settings, undefined, true);
          workCtx.restore();
        }
        drawIconRimGloss(workCtx, ssFull, ssPad, ssInner, settings.shape, settings.rimGloss);
        if (settings.clipOverlayToMask) {
          drawIconOverlayLayer(workCtx, ssFull, ssInner, settings, overlayImg, highQuality);
        }

        applySinglePassShapeMask(workCtx, maskCanvas, maskCtx, ssFull, ssPad, ssInner, settings.shape);
      } else if (settings.bgMode === 'plate') {
        const plateBounds = computePlateTargetBounds(ssPad, ssInner, settings);
        drawIconRimGloss(
          workCtx,
          ssFull,
          ssPad,
          ssInner,
          settings.shape,
          settings.rimGloss,
          () => traceIconEffectivePlatePath(workCtx, ssPad, ssInner, settings),
          plateBounds
        );
        if (settings.clipOverlayToMask) {
          drawIconOverlayLayer(workCtx, ssFull, ssInner, settings, overlayImg, highQuality);
        }
        applySinglePassShapeMask(
          workCtx,
          maskCanvas,
          maskCtx,
          ssFull,
          ssPad,
          ssInner,
          settings.shape,
          () => traceIconEffectivePlatePath(maskCtx, ssPad, ssInner, settings)
        );
      } else {
        drawIconRimGloss(workCtx, ssFull, ssPad, ssInner, settings.shape, settings.rimGloss);
        applySinglePassShapeMask(workCtx, maskCanvas, maskCtx, ssFull, ssPad, ssInner, settings.shape);

        workCtx.save();
        workCtx.translate(ssPad, ssPad);
        drawIconPlateLayer(workCtx, ssInner, settings, undefined, true);
        workCtx.restore();

        if (settings.clipOverlayToMask) {
          workCtx.save();
          traceIconShapePath(workCtx, settings.shape, ssPad, ssPad, ssInner, ssInner);
          workCtx.clip();
          drawIconOverlayLayer(workCtx, ssFull, ssInner, settings, overlayImg, highQuality);
          workCtx.restore();
        }
      }

      if (!settings.clipOverlayToMask) {
        drawIconOverlayLayer(workCtx, ssFull, ssInner, settings, overlayImg, highQuality);
      }

      drawIconOutline(workCtx, ssFull, ssPad, ssInner, settings);
      ctx.clearRect(0, 0, baseRect.fullSize, baseRect.fullSize);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(workCanvas, 0, 0, baseRect.fullSize, baseRect.fullSize);
    } finally {
      bgCanvas.width = 0;
      bgCanvas.height = 0;
      workCanvas.width = 0;
      workCanvas.height = 0;
      maskCanvas.width = 0;
      maskCanvas.height = 0;
      ctx.restore();
    }
    return;
  }

  const { fullSize, padPx, innerSize } = baseRect;
  const skipBackdropPlate = !clipPlateToOuterShape && settings.bgMode !== 'plate';
  const bgCanvas = createIconBackdropCanvas(
    innerSize,
    settings,
    bgPhotoImg,
    highQuality,
    !clipPlateToOuterShape,
    skipBackdropPlate
  );
  if (!bgCanvas) return;

  ctx.save();
  try {
    ctx.clearRect(0, 0, fullSize, fullSize);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (clipPlateToOuterShape) {
      ctx.save();
      traceIconShapePath(ctx, settings.shape, padPx, padPx, innerSize, innerSize);
      ctx.clip();
      ctx.globalAlpha = Math.max(0, Math.min(100, settings.backgroundOpacity ?? 100)) / 100;
      ctx.drawImage(bgCanvas, padPx, padPx, innerSize, innerSize);
      ctx.globalAlpha = 1;
      if (settings.plateEnabled && settings.plateMode === 'frame') {
        ctx.save();
        ctx.translate(padPx, padPx);
        drawIconPlateLayer(ctx, innerSize, settings);
        ctx.restore();
      }
      drawIconRimGloss(ctx, fullSize, padPx, innerSize, settings.shape, settings.rimGloss);
      if (settings.clipOverlayToMask) {
        drawIconOverlayLayer(ctx, fullSize, innerSize, settings, overlayImg, highQuality);
      }
      ctx.restore();
    } else if (settings.bgMode === 'plate') {
      const plateBounds = computePlateTargetBounds(padPx, innerSize, settings);
      ctx.save();
      traceIconEffectivePlatePath(ctx, padPx, innerSize, settings);
      ctx.clip();
      ctx.globalAlpha = Math.max(0, Math.min(100, settings.backgroundOpacity ?? 100)) / 100;
      ctx.drawImage(bgCanvas, padPx, padPx, innerSize, innerSize);
      ctx.globalAlpha = 1;
      drawIconRimGloss(
        ctx,
        fullSize,
        padPx,
        innerSize,
        settings.shape,
        settings.rimGloss,
        () => traceIconEffectivePlatePath(ctx, padPx, innerSize, settings),
        plateBounds
      );
      if (settings.clipOverlayToMask) {
        drawIconOverlayLayer(ctx, fullSize, innerSize, settings, overlayImg, highQuality);
      }
      ctx.restore();
    } else {
      ctx.save();
      traceIconShapePath(ctx, settings.shape, padPx, padPx, innerSize, innerSize);
      ctx.clip();
      ctx.globalAlpha = Math.max(0, Math.min(100, settings.backgroundOpacity ?? 100)) / 100;
      ctx.drawImage(bgCanvas, padPx, padPx, innerSize, innerSize);
      ctx.globalAlpha = 1;
      drawIconRimGloss(ctx, fullSize, padPx, innerSize, settings.shape, settings.rimGloss);
      ctx.restore();

      ctx.save();
      ctx.translate(padPx, padPx);
      drawIconPlateLayer(ctx, innerSize, settings, undefined, true);
      ctx.restore();

      if (settings.clipOverlayToMask) {
        ctx.save();
        traceIconShapePath(ctx, settings.shape, padPx, padPx, innerSize, innerSize);
        ctx.clip();
        drawIconOverlayLayer(ctx, fullSize, innerSize, settings, overlayImg, highQuality);
        ctx.restore();
      }
    }

    if (!settings.clipOverlayToMask) {
      drawIconOverlayLayer(ctx, fullSize, innerSize, settings, overlayImg, highQuality);
    }
    drawIconOutline(ctx, fullSize, padPx, innerSize, settings);
  } finally {
    bgCanvas.width = 0;
    bgCanvas.height = 0;
    ctx.restore();
  }
}

export function exportIconDataUrl(
  settings: IconSettings,
  targetSize: number | undefined,
  bgPhotoImg: HTMLImageElement | null,
  overlayImg: HTMLImageElement | null
): string {
  const size = clampIconSize(targetSize ?? settings.size);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    renderIconCanvas({
      ctx,
      size,
      settings,
      bgPhotoImg,
      overlayImg,
      highQuality: true,
    });
    return canvas.toDataURL('image/png');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function iconLayerToStyleConfig(base: IconSettings, layer: IconLayer): IconLayerStyleConfig {
  return {
    ...base,
    overlayScale: layer.scale,
    overlayX: layer.x,
    overlayY: layer.y,
    overlayRotation: layer.rotation,
    overlayOpacity: layer.opacity,
    overlayShadow: layer.shadow,
    overlayTintEnabled: layer.tintEnabled,
    overlayTintColor: layer.tintColor,
    overlayTintMode: layer.tintMode,
    overlayGradientFrom: layer.gradientFrom,
    overlayGradientMid: layer.gradientMid,
    overlayGradientTo: layer.gradientTo,
    overlayGradientAngle: layer.gradientAngle,
    overlayRimColor: layer.rimColor,
    overlayRimWidth: layer.rimWidth,
    overlayShadowColor: layer.shadowColor,
    overlayBlend: layer.blend,
    overlayFit: layer.fit,
    overlayStyle: layer.overlayStyle,
    overlayStyleDepth: layer.overlayStyleDepth,
    overlayStyleGloss: layer.overlayStyleGloss,
    overlayStyleLight: layer.overlayStyleLight,
    clipOverlayToMask: layer.clipToMask,
  };
}

export function renderIconDocumentCanvas(params: {
  ctx: CanvasRenderingContext2D;
  size: number;
  document: IconDocument;
  bgPhotoImg: HTMLImageElement | null;
  resolveLayerImage: (layer: IconLayer) => HTMLImageElement | null;
  highQuality: boolean;
}): void {
  const { ctx, size, document: doc, bgPhotoImg, resolveLayerImage, highQuality } = params;
  const settings = doc.base;
  const baseRect = computeRenderSurfaceRect(size, settings.shape, settings.padding);
  const hasActivePlate = settings.bgMode === 'plate' || Boolean(settings.plateEnabled);
  const clipPlateToOuterShape = !hasActivePlate || settings.plateMatchShape;
  const visibleLayers = [...doc.layers]
    .filter((layer) => layer.visible)
    .sort((a, b) => a.order - b.order);

  const canSupersample =
    typeof document !== 'undefined' &&
    typeof ctx.fill === 'function' &&
    typeof ctx.rect === 'function';

  if (canSupersample) {
    const ss = resolveSupersampleFactor(baseRect.fullSize, highQuality);
    const ssFull = baseRect.fullSize * ss;
    const ssPad = baseRect.padPx * ss;
    const ssInner = baseRect.innerSize * ss;
    const skipBackdropPlate = !clipPlateToOuterShape && settings.bgMode !== 'plate';

    const bgCanvas = createIconBackdropCanvas(
      ssInner,
      settings,
      bgPhotoImg,
      highQuality,
      true,
      skipBackdropPlate
    );
    if (!bgCanvas) return;

    const workCanvas = document.createElement('canvas');
    workCanvas.width = ssFull;
    workCanvas.height = ssFull;
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = ssFull;
    maskCanvas.height = ssFull;

    ctx.save();
    try {
      const workCtx = workCanvas.getContext('2d');
      const maskCtx = maskCanvas.getContext('2d');
      if (!workCtx || !maskCtx) return;

      workCtx.clearRect(0, 0, ssFull, ssFull);
      workCtx.imageSmoothingEnabled = true;
      workCtx.imageSmoothingQuality = 'high';

      workCtx.globalAlpha = Math.max(0, Math.min(100, settings.backgroundOpacity ?? 100)) / 100;
      workCtx.drawImage(bgCanvas, ssPad, ssPad, ssInner, ssInner);
      workCtx.globalAlpha = 1;

      const drawClippedLayers = () => {
        for (const layer of visibleLayers) {
          if (!layer.clipToMask) continue;
          const layerImg = resolveLayerImage(layer);
          if (!layerImg) continue;
          drawIconOverlayLayer(
            workCtx,
            ssFull,
            ssInner,
            iconLayerToStyleConfig(settings, layer),
            layerImg,
            highQuality
          );
        }
      };

      if (clipPlateToOuterShape) {
        if (settings.plateEnabled && settings.plateMode === 'frame') {
          workCtx.save();
          workCtx.translate(ssPad, ssPad);
          drawIconPlateLayer(workCtx, ssInner, settings, undefined, true);
          workCtx.restore();
        }
        drawIconRimGloss(workCtx, ssFull, ssPad, ssInner, settings.shape, settings.rimGloss);
        drawClippedLayers();
        applySinglePassShapeMask(workCtx, maskCanvas, maskCtx, ssFull, ssPad, ssInner, settings.shape);
      } else if (settings.bgMode === 'plate') {
        const plateBounds = computePlateTargetBounds(ssPad, ssInner, settings);
        drawIconRimGloss(
          workCtx,
          ssFull,
          ssPad,
          ssInner,
          settings.shape,
          settings.rimGloss,
          () => traceIconEffectivePlatePath(workCtx, ssPad, ssInner, settings),
          plateBounds
        );
        drawClippedLayers();
        applySinglePassShapeMask(
          workCtx,
          maskCanvas,
          maskCtx,
          ssFull,
          ssPad,
          ssInner,
          settings.shape,
          () => traceIconEffectivePlatePath(maskCtx, ssPad, ssInner, settings)
        );
      } else {
        drawIconRimGloss(workCtx, ssFull, ssPad, ssInner, settings.shape, settings.rimGloss);
        applySinglePassShapeMask(workCtx, maskCanvas, maskCtx, ssFull, ssPad, ssInner, settings.shape);

        workCtx.save();
        workCtx.translate(ssPad, ssPad);
        drawIconPlateLayer(workCtx, ssInner, settings, undefined, true);
        workCtx.restore();

        workCtx.save();
        traceIconShapePath(workCtx, settings.shape, ssPad, ssPad, ssInner, ssInner);
        workCtx.clip();
        drawClippedLayers();
        workCtx.restore();
      }

      for (const layer of visibleLayers) {
        if (layer.clipToMask) continue;
        const layerImg = resolveLayerImage(layer);
        if (!layerImg) continue;
        drawIconOverlayLayer(
          workCtx,
          ssFull,
          ssInner,
          iconLayerToStyleConfig(settings, layer),
          layerImg,
          highQuality
        );
      }

      ctx.clearRect(0, 0, baseRect.fullSize, baseRect.fullSize);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      drawIconOutline(workCtx, ssFull, ssPad, ssInner, settings);
      ctx.drawImage(workCanvas, 0, 0, baseRect.fullSize, baseRect.fullSize);
    } finally {
      bgCanvas.width = 0;
      bgCanvas.height = 0;
      workCanvas.width = 0;
      workCanvas.height = 0;
      maskCanvas.width = 0;
      maskCanvas.height = 0;
      ctx.restore();
    }
    return;
  }

  const { fullSize, padPx, innerSize } = baseRect;
  const skipBackdropPlate = !clipPlateToOuterShape && settings.bgMode !== 'plate';
  const bgCanvas = createIconBackdropCanvas(
    innerSize,
    settings,
    bgPhotoImg,
    highQuality,
    !clipPlateToOuterShape,
    skipBackdropPlate
  );
  if (!bgCanvas) return;

  ctx.save();
  try {
    ctx.clearRect(0, 0, fullSize, fullSize);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const drawClippedLayers = () => {
      for (const layer of visibleLayers) {
        if (!layer.clipToMask) continue;
        const layerImg = resolveLayerImage(layer);
        if (!layerImg) continue;
        drawIconOverlayLayer(
          ctx,
          fullSize,
          innerSize,
          iconLayerToStyleConfig(settings, layer),
          layerImg,
          highQuality
        );
      }
    };

    if (clipPlateToOuterShape) {
      ctx.save();
      traceIconShapePath(ctx, settings.shape, padPx, padPx, innerSize, innerSize);
      ctx.clip();
      ctx.globalAlpha = Math.max(0, Math.min(100, settings.backgroundOpacity ?? 100)) / 100;
      ctx.drawImage(bgCanvas, padPx, padPx, innerSize, innerSize);
      ctx.globalAlpha = 1;
      if (settings.plateEnabled && settings.plateMode === 'frame') {
        ctx.save();
        ctx.translate(padPx, padPx);
        drawIconPlateLayer(ctx, innerSize, settings);
        ctx.restore();
      }
      drawIconRimGloss(ctx, fullSize, padPx, innerSize, settings.shape, settings.rimGloss);
      drawClippedLayers();
      ctx.restore();
    } else if (settings.bgMode === 'plate') {
      const plateBounds = computePlateTargetBounds(padPx, innerSize, settings);
      ctx.save();
      traceIconEffectivePlatePath(ctx, padPx, innerSize, settings);
      ctx.clip();
      ctx.globalAlpha = Math.max(0, Math.min(100, settings.backgroundOpacity ?? 100)) / 100;
      ctx.drawImage(bgCanvas, padPx, padPx, innerSize, innerSize);
      ctx.globalAlpha = 1;
      drawIconRimGloss(
        ctx,
        fullSize,
        padPx,
        innerSize,
        settings.shape,
        settings.rimGloss,
        () => traceIconEffectivePlatePath(ctx, padPx, innerSize, settings),
        plateBounds
      );
      drawClippedLayers();
      ctx.restore();
    } else {
      ctx.save();
      traceIconShapePath(ctx, settings.shape, padPx, padPx, innerSize, innerSize);
      ctx.clip();
      ctx.globalAlpha = Math.max(0, Math.min(100, settings.backgroundOpacity ?? 100)) / 100;
      ctx.drawImage(bgCanvas, padPx, padPx, innerSize, innerSize);
      ctx.globalAlpha = 1;
      drawIconRimGloss(ctx, fullSize, padPx, innerSize, settings.shape, settings.rimGloss);
      ctx.restore();

      ctx.save();
      ctx.translate(padPx, padPx);
      drawIconPlateLayer(ctx, innerSize, settings, undefined, true);
      ctx.restore();

      ctx.save();
      traceIconShapePath(ctx, settings.shape, padPx, padPx, innerSize, innerSize);
      ctx.clip();
      drawClippedLayers();
      ctx.restore();
    }

    for (const layer of visibleLayers) {
      if (layer.clipToMask) continue;
      const layerImg = resolveLayerImage(layer);
      if (!layerImg) continue;
      drawIconOverlayLayer(
        ctx,
        fullSize,
        innerSize,
        iconLayerToStyleConfig(settings, layer),
        layerImg,
        highQuality
      );
    }
    drawIconOutline(ctx, fullSize, padPx, innerSize, settings);
  } finally {
    bgCanvas.width = 0;
    bgCanvas.height = 0;
    ctx.restore();
  }
}

export function exportIconDocumentDataUrl(
  doc: IconDocument,
  targetSize: number | undefined,
  bgPhotoImg: HTMLImageElement | null,
  resolveLayerImage: (layer: IconLayer) => HTMLImageElement | null
): string {
  const size = clampIconSize(targetSize ?? doc.base.size);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    renderIconDocumentCanvas({
      ctx,
      size,
      document: doc,
      bgPhotoImg,
      resolveLayerImage,
      highQuality: true,
    });
    return canvas.toDataURL('image/png');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function renderIconDocumentThumbnail(
  doc: IconDocument,
  bgPhotoImg: HTMLImageElement | null,
  resolveLayerImage: (layer: IconLayer) => HTMLImageElement | null,
  thumbSize = 144
): string | null {
  if (typeof document === 'undefined') return null;
  const renderSize = MIN_ICON_SIZE;
  const hiCanvas = document.createElement('canvas');
  hiCanvas.width = renderSize;
  hiCanvas.height = renderSize;
  let thumbCanvas: HTMLCanvasElement | null = null;
  try {
    const hiCtx = hiCanvas.getContext('2d');
    if (!hiCtx) return null;
    renderIconDocumentCanvas({
      ctx: hiCtx,
      size: renderSize,
      document: doc,
      bgPhotoImg,
      resolveLayerImage,
      highQuality: false,
    });
    thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbSize;
    thumbCanvas.height = thumbSize;
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) return null;
    thumbCtx.imageSmoothingEnabled = true;
    thumbCtx.imageSmoothingQuality = 'high';
    thumbCtx.drawImage(hiCanvas, 0, 0, thumbSize, thumbSize);
    return thumbCanvas.toDataURL('image/png');
  } finally {
    hiCanvas.width = 0;
    hiCanvas.height = 0;
    if (thumbCanvas) {
      thumbCanvas.width = 0;
      thumbCanvas.height = 0;
    }
  }
}

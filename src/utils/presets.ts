import type {
  CoverItem,
  CoverOverrides,
  CoverSettings,
  ExportOptions,
  LiveGradientStyleId,
  PhotoAdjustments,
  ReferenceGradientConfig,
} from '../types/studio';

export const STARTER_TITLES = [
  'DreamPop to Shoegaze',
  'Night Jazz Ambient',
  'Cloud to Emo Rap',
  'Dreamcore Jungle',
  'Russian Story',
  'Pulse Trip to Club',
  'Late Drive Tape',
  'Velvet Morning',
  'Analog Drift',
];

export const STARTER_SUBTITLES = [
  '2026 · CURATED MIX',
  'LATE NIGHT · VOL. 02',
  'SOFT STATIC',
  'DEEP FOCUS',
  'WINTER ARCHIVE',
  'CLUB EDIT',
  'SIDE A',
  'INSTRUMENTAL',
  'TAPE 09',
];

export const LIVE_GRADIENT_IDS: LiveGradientStyleId[] = [
  'classic',
  'ember',
  'acidVortex',
  'mintGlow',
  'liquid',
  'violetAura',
  'solarSlash',
  'neonSunset',
  'emeraldHourglass',
  'soft',
  'purpleAbyss',
  'bluePulse',
  'rubyStar',
];

export interface LiveGradientPreset {
  id: Exclude<LiveGradientStyleId, 'classic'>;
  name: string;
  hint: string;
  defaults: [string, string, string];
  variations: [string, string, string][];
}

export const LIVE_GRADIENT_PRESETS: LiveGradientPreset[] = [
  {
    id: 'ember',
    name: 'Жар и глубина',
    hint: 'Красный · янтарь · тень',
    defaults: ['#f22b0c', '#ff7e30', '#120203'],
    variations: [
      ['#f52216', '#ff9436', '#1c0105'],
      ['#ff3814', '#ffa43d', '#240206'],
      ['#e01b0c', '#ff6e24', '#0d0103'],
    ],
  },
  {
    id: 'acidVortex',
    name: 'Кислотный вихрь',
    hint: 'Лайм · индиго · пурпур',
    defaults: ['#d9ff1c', '#5b2eff', '#8747ff'],
    variations: [
      ['#e6ff1f', '#4e24f0', '#964dff'],
      ['#c2f518', '#3c2eff', '#7c2bff'],
      ['#ebff3d', '#682cff', '#b054ff'],
    ],
  },
  {
    id: 'mintGlow',
    name: 'Мятное свечение',
    hint: 'Мята · изумруд · ночь',
    defaults: ['#5ef28e', '#28a856', '#051108'],
    variations: [
      ['#66ff9e', '#1fa65d', '#040e07'],
      ['#4be67d', '#248f48', '#061409'],
      ['#78ffa8', '#2cb872', '#03120c'],
    ],
  },
  {
    id: 'liquid',
    name: 'Жидкий поток',
    hint: 'Голубой · розовый · тень',
    defaults: ['#60ccff', '#e868de', '#04120e'],
    variations: [
      ['#4ad4ff', '#f25cd9', '#03120f'],
      ['#74c8ff', '#dc75f0', '#061018'],
      ['#3de0e6', '#ff62c8', '#02120f'],
    ],
  },
  {
    id: 'violetAura',
    name: 'Сиреневая аура',
    hint: 'Сирень · фиолет · ночь',
    defaults: ['#f28ee8', '#7d30ad', '#0c0212'],
    variations: [
      ['#ff99f0', '#8b35bf', '#100217'],
      ['#e08cff', '#6628a8', '#090212'],
      ['#f7a3d9', '#992e8e', '#140310'],
    ],
  },
  {
    id: 'solarSlash',
    name: 'Огненный луч',
    hint: 'Огонь · небо · ночь',
    defaults: ['#ff3008', '#44b4ff', '#070f18'],
    variations: [
      ['#ff450c', '#35a2ff', '#050b14'],
      ['#f01d1d', '#5cc2ff', '#09101c'],
      ['#ff5e12', '#2ec4e8', '#061014'],
    ],
  },
  {
    id: 'neonSunset',
    name: 'Неоновый закат',
    hint: 'Неон · закат · ночь',
    defaults: ['#ff2ed8', '#ff6926', '#061206'],
    variations: [
      ['#f01fe8', '#ff7524', '#051005'],
      ['#ff3bc2', '#ff591c', '#091408'],
      ['#e029ff', '#ff802b', '#040e06'],
    ],
  },
  {
    id: 'emeraldHourglass',
    name: 'Изумрудный свет',
    hint: 'Салатовый · лайм · ночь',
    defaults: ['#42eb00', '#1c8c00', '#030c02'],
    variations: [
      ['#52ff00', '#188500', '#020a02'],
      ['#2ee014', '#0f7a1c', '#020c05'],
      ['#6eff1a', '#2ca300', '#040d02'],
    ],
  },
  {
    id: 'soft',
    name: 'Мягкое свечение',
    hint: 'Розовый · белый · синий',
    defaults: ['#ff0088', '#ffffff', '#4a5cff'],
    variations: [
      ['#ff1fa0', '#fff8ff', '#3a4eff'],
      ['#ff2e7a', '#f7f4ff', '#5870ff'],
      ['#f016c4', '#ffffff', '#3e54e8'],
    ],
  },
  {
    id: 'purpleAbyss',
    name: 'Фиолетовая бездна',
    hint: 'Неон · сталь · ночь',
    defaults: ['#eb5eff', '#6f7eb8', '#04070c'],
    variations: [
      ['#f56eff', '#7c84c9', '#03050a'],
      ['#d65cff', '#5c73ad', '#05080f'],
      ['#ff6be0', '#837ab5', '#06060b'],
    ],
  },
  {
    id: 'bluePulse',
    name: 'Голубой импульс',
    hint: 'Голубой · индиго · ночь',
    defaults: ['#80caff', '#2b3cc4', '#0a1230'],
    variations: [
      ['#91d6ff', '#2e47de', '#08102b'],
      ['#6ec0ff', '#2532a8', '#070e26'],
      ['#a3e0ff', '#3c4cd6', '#0c1538'],
    ],
  },
  {
    id: 'rubyStar',
    name: 'Рубиновая звезда',
    hint: 'Рубин · роза · ночь',
    defaults: ['#ff1454', '#ff7092', '#0a0304'],
    variations: [
      ['#ff1f66', '#ff85a3', '#0d0205'],
      ['#f00e3c', '#ff5c77', '#0a0202'],
      ['#ff2978', '#ff94b8', '#0f0308'],
    ],
  },
];

export const LIVE_GRADIENT_DEFAULTS = Object.fromEntries(
  LIVE_GRADIENT_PRESETS.map((p) => [p.id, p.defaults])
) as Record<Exclude<LiveGradientStyleId, 'classic'>, [string, string, string]>;

export const COVER_LIVE_GRADIENT_LABELS: Record<Exclude<LiveGradientStyleId, 'classic'>, string> = {
  ember: 'Алый жар',
  acidVortex: 'Кислотный',
  mintGlow: 'Мята',
  liquid: 'Жидкий поток',
  violetAura: 'Сирень',
  solarSlash: 'Луч огня',
  neonSunset: 'Неон закат',
  emeraldHourglass: 'Изумруд',
  soft: 'Мягкий свет',
  purpleAbyss: 'Фиолет',
  bluePulse: 'Голубой',
  rubyStar: 'Рубин',
};

export function getCoverLiveGradientLabel(id: Exclude<LiveGradientStyleId, 'classic'>): string {
  return COVER_LIVE_GRADIENT_LABELS[id];
}

export const CLASSIC_PALETTES: Record<CoverSettings['paletteMood'], [string, string, string][]> = {
  natural: [
    ['#d7c6b1', '#9c8b9b', '#4b5364'],
    ['#b8c5c2', '#7f9a9a', '#354b50'],
    ['#d6b7a8', '#a77d83', '#55465a'],
    ['#c5c0b5', '#8d9690', '#48545a'],
    ['#d8c9a8', '#a88f72', '#5a5550'],
    ['#c5d0c4', '#879b8c', '#485b55'],
  ],
  pastel: [
    ['#e8cfd5', '#c5b8d7', '#a9c5d0'],
    ['#f0d9c8', '#d8c7b5', '#b9c9bd'],
    ['#d9d4eb', '#c5d9e8', '#e8d7df'],
    ['#e8dfc7', '#d7c9dc', '#c4d7d0'],
  ],
  cool: [
    ['#a9b5b5', '#647c83', '#303f4b'],
    ['#b6c4d3', '#788da5', '#414d63'],
    ['#c5d0d8', '#8297a4', '#465b68'],
    ['#a8b8b2', '#637d80', '#354b55'],
  ],
  warm: [
    ['#d0b9a2', '#a17d68', '#514b4c'],
    ['#dfc6a5', '#b78c68', '#72584d'],
    ['#d8c1aa', '#b58c7b', '#6a5551'],
    ['#d6c3a3', '#a78c65', '#5a5348'],
  ],
  dark: [
    ['#766b78', '#494957', '#252b39'],
    ['#6c7776', '#3e5358', '#202c35'],
    ['#7a625d', '#493e48', '#25232d'],
    ['#656d83', '#3d455e', '#202638'],
    ['#725b70', '#463b54', '#222638'],
    ['#586b68', '#354b50', '#1d2931'],
    ['#80685e', '#51434a', '#292630'],
    ['#59617a', '#343d59', '#1c2435'],
  ],
  dreamy: [
    ['#d8c8e8', '#a9a5d0', '#7896b8'],
    ['#e7cbd8', '#c4b5d8', '#9bb8c9'],
    ['#c7d8e8', '#a8b5dc', '#827fae'],
    ['#ead7c8', '#c9b9d8', '#9eabc9'],
    ['#d7c6dc', '#a9a0c4', '#7d91a9'],
    ['#e8d5df', '#c5c6df', '#91b5c5'],
    ['#c9d9d4', '#a6b8c9', '#8c8fb2'],
    ['#e3c9c7', '#c0a9c5', '#879db8'],
  ],
  earth: [
    ['#c9b99d', '#92917b', '#59675b'],
    ['#d8c5a5', '#a88d6f', '#62645b'],
    ['#b8c0a5', '#87947e', '#4f625c'],
    ['#d2bca8', '#9e8170', '#5c5550'],
    ['#c5b99f', '#8d8874', '#56615d'],
    ['#d9c9ad', '#b09a78', '#77705e'],
    ['#b9b8a5', '#898f86', '#59615d'],
    ['#cdb7a1', '#9b8b79', '#626b66'],
  ],
  vibrant: [
    ['#d28e9e', '#9a779d', '#526d91'],
    ['#d7a17e', '#ad7180', '#665b83'],
    ['#8fb8b2', '#668fa0', '#4d5c83'],
    ['#c98e83', '#a16b8c', '#625d88'],
    ['#d4b17f', '#b47c79', '#765d78'],
    ['#8fb2a3', '#648b91', '#53627d'],
    ['#d69aa8', '#a66f91', '#6a668c'],
    ['#b5a2cf', '#8c83b2', '#5b7097'],
  ],
};

export interface MoodPreset {
  id: string;
  name: string;
  hint: string;
  swatch: string;
  mood: CoverSettings['paletteMood'];
  amount: CoverSettings['gradientAmount'];
  blobs: CoverSettings['colorBlobAmount'];
  position: CoverSettings['gradientPosition'];
  glow: number;
  size: CoverSettings['blobSize'];
}

export const MOOD_PRESETS: MoodPreset[] = [
  {
    id: 'dreamy',
    name: 'Мечтательный',
    hint: 'Мягкие переливы',
    swatch:
      'radial-gradient(at 25% 35%,#9e8bc5,transparent 55%),radial-gradient(at 75% 65%,#8bb8c8,transparent 55%),#11131b',
    mood: 'dreamy',
    amount: 'more',
    blobs: 'many',
    position: 'diagonal',
    glow: 92,
    size: 'large',
  },
  {
    id: 'night',
    name: 'Ночной',
    hint: 'Глубокие оттенки',
    swatch:
      'radial-gradient(at 30% 30%,#465078,transparent 55%),radial-gradient(at 75% 70%,#784d69,transparent 50%),#08090e',
    mood: 'dark',
    amount: 'less',
    blobs: 'few',
    position: 'edges',
    glow: 78,
    size: 'large',
  },
  {
    id: 'mist',
    name: 'Туман',
    hint: 'Холодная дымка',
    swatch:
      'radial-gradient(at 30% 30%,#7d9ca8,transparent 55%),radial-gradient(at 75% 65%,#a7a5bb,transparent 55%),#10151a',
    mood: 'cool',
    amount: 'less',
    blobs: 'few',
    position: 'random',
    glow: 88,
    size: 'mixed',
  },
  {
    id: 'earth',
    name: 'Природный',
    hint: 'Мох и песок',
    swatch:
      'radial-gradient(at 30% 30%,#8b8060,transparent 55%),radial-gradient(at 75% 70%,#65735c,transparent 55%),#12130f',
    mood: 'earth',
    amount: 'less',
    blobs: 'few',
    position: 'corners',
    glow: 82,
    size: 'large',
  },
  {
    id: 'warm',
    name: 'Тёплый',
    hint: 'Тёплое свечение',
    swatch:
      'radial-gradient(at 30% 30%,#ba8060,transparent 55%),radial-gradient(at 75% 70%,#9d5e68,transparent 55%),#17100f',
    mood: 'warm',
    amount: 'more',
    blobs: 'many',
    position: 'corners',
    glow: 105,
    size: 'mixed',
  },
  {
    id: 'pastel',
    name: 'Пастельный',
    hint: 'Светлая палитра',
    swatch:
      'radial-gradient(at 30% 30%,#d4a9bd,transparent 55%),radial-gradient(at 75% 70%,#9ebed2,transparent 55%),#34313d',
    mood: 'pastel',
    amount: 'more',
    blobs: 'many',
    position: 'center',
    glow: 90,
    size: 'medium',
  },
];

export const DUOTONE_PRESETS = [
  { name: 'Индиго', dark: '#0f172a', light: '#93c5fd' },
  { name: 'Плёнка', dark: '#1c1917', light: '#f5d0a9' },
  { name: 'Изумруд', dark: '#042f2e', light: '#6ee7b7' },
  { name: 'Неон', dark: '#1e1b4b', light: '#f472b6' },
  { name: 'Кармин', dark: '#2a080f', light: '#fda4af' },
];

export const DEFAULT_PHOTO_ADJUSTMENTS: PhotoAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
  grayscale: false,
  duotone: false,
  duotoneDark: '#0f172a',
  duotoneLight: '#93c5fd',
};

export const DEFAULT_COVER_SETTINGS: CoverSettings = {
  layoutStyle: 'bottom',
  showSideLines: true,
  showDash: true,
  showDot: false,
  showNum: true,
  showSubtitle: true,
  logoMode: 'none',
  waveStyle: 'auto',
  wavePos: 'top-left',
  logoScale: 100,
  logoOpacity: 95,
  showLiquidGlass: false,
  glassEdge: 80,
  glassWave: 100,
  fontChoice: 'jakarta',
  fontScale: 100,
  firstLineScale: 108,
  subtitleScale: 100,
  textAlignChoice: 'left',
  letterSpacing: 0,
  lineSpacing: 100,
  textOffsetX: 0,
  textOffsetY: 0,
  textAlpha: 96,
  textColorMode: 'auto',
  customTextColor: '#ffffff',
  textShadow: 15,
  textStroke: 0,
  shadeMode: 'rounded',
  shadePower: 42,
  grainAmount: 0,
  shapeMode: 'rounded',
  aspectRatio: '1:1',
  textureMode: 'none',
  geometryMode: 'none',
  geometryOpacity: 24,
  geometryGlow: 0,
  paletteMood: 'natural',
  gradientAmount: 'more',
  colorBlobAmount: 'many',
  lockPalette: false,
  gradientPosition: 'random',
  glowIntensity: 100,
  blobSize: 'large',
  lockComposition: false,
  lockVisualStyle: false,
  referenceGradient: {
    style: 'soft',
    colors: ['#ff16ad', '#f7f5ff', '#173cff'],
    softness: 72,
    intensity: 100,
  },
  photo: { ...DEFAULT_PHOTO_ADJUSTMENTS },
};

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  resolution: 1000,
  format: 'png',
  quality: 92,
};

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function pickEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val) ? (val as T) : fallback;
}

export function sanitizeReferenceGradient(raw: unknown): ReferenceGradientConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const style = pickEnum(obj.style, LIVE_GRADIENT_IDS, 'classic');
  const def = style === 'classic' ? LIVE_GRADIENT_DEFAULTS.soft : LIVE_GRADIENT_DEFAULTS[style] || LIVE_GRADIENT_DEFAULTS.soft;
  const arr = Array.isArray(obj.colors) ? obj.colors : [];
  const c0 = typeof arr[0] === 'string' && HEX_COLOR_RE.test(arr[0]) ? arr[0] : def[0];
  const c1 = typeof arr[1] === 'string' && HEX_COLOR_RE.test(arr[1]) ? arr[1] : def[1];
  const c2 = typeof arr[2] === 'string' && HEX_COLOR_RE.test(arr[2]) ? arr[2] : def[2];
  return {
    style,
    colors: [c0, c1, c2],
    softness: clampNum(obj.softness, 20, 100, 72),
    intensity: clampNum(obj.intensity, 50, 150, 100),
  };
}

export function cloneReferenceGradient(raw: ReferenceGradientConfig | null | undefined): ReferenceGradientConfig | null {
  const clean = sanitizeReferenceGradient(raw);
  return clean ? { style: clean.style, colors: [...clean.colors], softness: clean.softness, intensity: clean.intensity } : null;
}

export type PhotoColorMode = 'color' | 'grayscale' | 'duotone';

export function getPhotoColorMode(photo: Pick<PhotoAdjustments, 'grayscale' | 'duotone'>): PhotoColorMode {
  if (photo.duotone) return 'duotone';
  if (photo.grayscale) return 'grayscale';
  return 'color';
}

export function photoColorModePatch(mode: PhotoColorMode): Pick<PhotoAdjustments, 'grayscale' | 'duotone'> {
  if (mode === 'grayscale') return { grayscale: true, duotone: false };
  if (mode === 'duotone') return { grayscale: false, duotone: true };
  return { grayscale: false, duotone: false };
}

export function applyPhotoPatch(
  current: PhotoAdjustments,
  patch: Partial<PhotoAdjustments>
): PhotoAdjustments {
  const next: PhotoAdjustments = { ...current, ...patch };
  if (patch.duotone === true) {
    next.grayscale = false;
    next.duotone = true;
  } else if (patch.grayscale === true) {
    next.grayscale = true;
    next.duotone = false;
  } else if (next.duotone && next.grayscale) {
    // Duotone overrides grayscale visually in renderer; keep state non-conflicting.
    next.grayscale = false;
  }
  return next;
}

export function sanitizePhotoAdjustments(raw: unknown): PhotoAdjustments {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PHOTO_ADJUSTMENTS };
  }
  const obj = raw as Record<string, unknown>;
  const duotone = Boolean(obj.duotone);
  const grayscale = duotone ? false : Boolean(obj.grayscale);
  return {
    brightness: clampNum(obj.brightness, 50, 150, 100),
    contrast: clampNum(obj.contrast, 50, 150, 100),
    saturation: clampNum(obj.saturation, 0, 200, 100),
    blur: clampNum(obj.blur, 0, 24, 0),
    grayscale,
    duotone,
    duotoneDark:
      typeof obj.duotoneDark === 'string' && HEX_COLOR_RE.test(obj.duotoneDark)
        ? obj.duotoneDark
        : DEFAULT_PHOTO_ADJUSTMENTS.duotoneDark,
    duotoneLight:
      typeof obj.duotoneLight === 'string' && HEX_COLOR_RE.test(obj.duotoneLight)
        ? obj.duotoneLight
        : DEFAULT_PHOTO_ADJUSTMENTS.duotoneLight,
  };
}

export function sanitizeSettings(raw: unknown, fallback: CoverSettings = DEFAULT_COVER_SETTINGS): CoverSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...fallback,
      referenceGradient: {
        ...fallback.referenceGradient,
        colors: [...fallback.referenceGradient.colors],
      },
      photo: { ...fallback.photo },
    };
  }
  const t = raw as Record<string, unknown>;
  const fontChoiceRaw = t.fontChoice === 'google' ? 'jakarta' : t.fontChoice;
  const logoModeRaw =
    t.logoMode !== undefined ? t.logoMode : t.showWave === true ? 'wave' : t.showWave === false ? 'none' : fallback.logoMode;
  const textColorRaw =
    t.textColorMode !== undefined
      ? t.textColorMode
      : t.invertText === true
        ? 'black'
        : t.invertText === false
          ? 'white'
          : fallback.textColorMode;
  const refRaw =
    t.referenceGradient && typeof t.referenceGradient === 'object'
      ? t.referenceGradient
      : t.referenceGradientStyle !== undefined
        ? {
            style: t.referenceGradientStyle,
            colors: [t.referenceColor1, t.referenceColor2, t.referenceColor3],
            softness: t.referenceSoftness,
            intensity: t.referenceIntensity,
          }
        : fallback.referenceGradient;

  return {
    layoutStyle: pickEnum(t.layoutStyle, ['bottom', 'center', 'editorial'], fallback.layoutStyle),
    showSideLines: typeof t.showSideLines === 'boolean' ? t.showSideLines : fallback.showSideLines,
    showDash: typeof t.showDash === 'boolean' ? t.showDash : fallback.showDash,
    showDot: typeof t.showDot === 'boolean' ? t.showDot : fallback.showDot,
    showNum: typeof t.showNum === 'boolean' ? t.showNum : fallback.showNum,
    showSubtitle: typeof t.showSubtitle === 'boolean' ? t.showSubtitle : fallback.showSubtitle,
    logoMode: pickEnum(logoModeRaw, ['none', 'wave', 'custom'], fallback.logoMode),
    waveStyle: pickEnum(t.waveStyle, ['white', 'black', 'auto'], fallback.waveStyle),
    wavePos: pickEnum(t.wavePos, ['top-left', 'top-right', 'bottom-left', 'bottom-right'], fallback.wavePos),
    logoScale: clampNum(t.logoScale, 50, 200, fallback.logoScale),
    logoOpacity: clampNum(t.logoOpacity, 20, 100, fallback.logoOpacity),
    showLiquidGlass: typeof t.showLiquidGlass === 'boolean' ? t.showLiquidGlass : fallback.showLiquidGlass,
    glassEdge: clampNum(t.glassEdge, 0, 100, fallback.glassEdge),
    glassWave: clampNum(t.glassWave, 0, 100, fallback.glassWave),
    fontChoice: pickEnum(
      fontChoiceRaw,
      ['jakarta', 'apple', 'helvetica', 'playfair', 'oswald', 'mono', 'custom'],
      fallback.fontChoice
    ),
    fontScale: clampNum(t.fontScale, 60, 140, fallback.fontScale),
    firstLineScale: clampNum(t.firstLineScale, 70, 150, fallback.firstLineScale),
    subtitleScale: clampNum(t.subtitleScale, 60, 140, fallback.subtitleScale),
    textAlignChoice: pickEnum(t.textAlignChoice, ['left', 'center', 'right'], fallback.textAlignChoice),
    letterSpacing: clampNum(t.letterSpacing, -2, 18, fallback.letterSpacing),
    lineSpacing: clampNum(t.lineSpacing, 75, 150, fallback.lineSpacing),
    textOffsetX: clampNum(t.textOffsetX, -220, 220, fallback.textOffsetX),
    textOffsetY: clampNum(t.textOffsetY, -220, 220, fallback.textOffsetY),
    textAlpha: clampNum(t.textAlpha, 40, 100, fallback.textAlpha),
    textColorMode: pickEnum(textColorRaw, ['auto', 'white', 'black', 'custom'], fallback.textColorMode),
    customTextColor:
      typeof t.customTextColor === 'string' && HEX_COLOR_RE.test(t.customTextColor)
        ? t.customTextColor
        : fallback.customTextColor,
    textShadow: clampNum(t.textShadow, 0, 100, fallback.textShadow),
    textStroke: clampNum(t.textStroke, 0, 100, fallback.textStroke),
    shadeMode: pickEnum(t.shadeMode, ['none', 'rounded', 'direct'], fallback.shadeMode),
    shadePower: clampNum(t.shadePower, 10, 90, fallback.shadePower),
    grainAmount: clampNum(t.grainAmount, 0, 60, fallback.grainAmount),
    shapeMode: pickEnum(t.shapeMode, ['rounded', 'square'], fallback.shapeMode),
    aspectRatio: '1:1',
    textureMode: pickEnum(t.textureMode, ['none', 'haze', 'paper', 'dust', 'film'], fallback.textureMode),
    geometryMode: pickEnum(
      t.geometryMode,
      ['none', 'circle', 'rings', 'lines', 'grid', 'cross', 'arcs', 'hex', 'waves', 'diagonal', 'orbit'],
      fallback.geometryMode
    ),
    geometryOpacity: clampNum(t.geometryOpacity, 5, 70, fallback.geometryOpacity),
    geometryGlow: clampNum(t.geometryGlow, 0, 100, fallback.geometryGlow),
    paletteMood: pickEnum(
      t.paletteMood,
      ['natural', 'pastel', 'cool', 'warm', 'dark', 'dreamy', 'earth', 'vibrant'],
      fallback.paletteMood
    ),
    gradientAmount: pickEnum(t.gradientAmount, ['less', 'more'], fallback.gradientAmount),
    colorBlobAmount: pickEnum(t.colorBlobAmount, ['few', 'many'], fallback.colorBlobAmount),
    lockPalette: typeof t.lockPalette === 'boolean' ? t.lockPalette : fallback.lockPalette,
    gradientPosition: pickEnum(
      t.gradientPosition,
      ['random', 'corners', 'diagonal', 'center', 'edges'],
      fallback.gradientPosition
    ),
    glowIntensity: clampNum(t.glowIntensity, 50, 150, fallback.glowIntensity),
    blobSize: pickEnum(t.blobSize, ['small', 'medium', 'large', 'mixed'], fallback.blobSize),
    lockComposition: typeof t.lockComposition === 'boolean' ? t.lockComposition : fallback.lockComposition,
    lockVisualStyle: typeof t.lockVisualStyle === 'boolean' ? t.lockVisualStyle : fallback.lockVisualStyle,
    referenceGradient: sanitizeReferenceGradient(refRaw) || {
      ...fallback.referenceGradient,
      colors: [...fallback.referenceGradient.colors],
    },
    photo: t.photo ? sanitizePhotoAdjustments(t.photo) : { ...fallback.photo },
  };
}

export function mergeSettings(base: CoverSettings, overrides?: CoverOverrides): CoverSettings {
  if (!overrides || Object.keys(overrides).length === 0) return base;
  return {
    ...base,
    ...overrides,
    referenceGradient: overrides.referenceGradient
      ? {
          ...base.referenceGradient,
          ...overrides.referenceGradient,
          colors: [...overrides.referenceGradient.colors],
        }
      : base.referenceGradient,
    photo: overrides.photo ? { ...base.photo, ...overrides.photo } : base.photo,
  };
}

function base64EncodeUtf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64DecodeUtf8(b64: string): string {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodePresetCode(settings: CoverSettings): string {
  return base64EncodeUtf8(JSON.stringify(settings));
}

export function decodePresetCode(code: string): CoverSettings | null {
  try {
    const trimmed = code.trim();
    if (!trimmed) return null;
    const parsed = JSON.parse(base64DecodeUtf8(trimmed));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return sanitizeSettings(parsed);
  } catch {
    return null;
  }
}

export const COVER_BACKGROUND_SETTING_KEYS = [
  'paletteMood',
  'gradientAmount',
  'colorBlobAmount',
  'lockPalette',
  'gradientPosition',
  'glowIntensity',
  'blobSize',
  'lockComposition',
  'lockVisualStyle',
  'referenceGradient',
] as const;

export const FAVORITE_BACKGROUND_SETTING_KEYS = [
  'paletteMood',
  'gradientAmount',
  'colorBlobAmount',
  'gradientPosition',
  'glowIntensity',
  'blobSize',
  'referenceGradient',
] as const;

export function stripOverrideKeys(
  overrides: CoverOverrides | undefined,
  keys: readonly string[]
): CoverOverrides {
  if (!overrides) return {};
  const entries = Object.entries(overrides);
  if (!entries.length || !keys.length) return overrides;
  const drop = new Set(keys);
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [k, v] of entries) {
    if (drop.has(k)) {
      changed = true;
      continue;
    }
    next[k] = v;
  }
  return changed ? (next as CoverOverrides) : overrides;
}

export function stripBackgroundOverrides(overrides: CoverOverrides | undefined): CoverOverrides {
  return stripOverrideKeys(overrides, COVER_BACKGROUND_SETTING_KEYS);
}

export type FavoriteBackgroundPatch = Pick<
  CoverSettings,
  | 'paletteMood'
  | 'gradientAmount'
  | 'colorBlobAmount'
  | 'gradientPosition'
  | 'glowIntensity'
  | 'blobSize'
  | 'referenceGradient'
>;

export function extractFavoriteBackgroundPatch(
  rawSettings: Partial<CoverSettings> | undefined,
  fallback: CoverSettings
): FavoriteBackgroundPatch {
  const sanitized = sanitizeSettings(rawSettings, fallback);
  return {
    paletteMood: sanitized.paletteMood,
    gradientAmount: sanitized.gradientAmount,
    colorBlobAmount: sanitized.colorBlobAmount,
    gradientPosition: sanitized.gradientPosition,
    glowIntensity: sanitized.glowIntensity,
    blobSize: sanitized.blobSize,
    referenceGradient: {
      ...sanitized.referenceGradient,
      colors: [...sanitized.referenceGradient.colors] as [string, string, string],
    },
  };
}

export function applyBackgroundPatchToSettings(
  current: CoverSettings,
  patch: Partial<CoverSettings>
): CoverSettings {
  return {
    ...current,
    ...patch,
    referenceGradient: patch.referenceGradient
      ? {
          ...current.referenceGradient,
          ...patch.referenceGradient,
          colors: [...patch.referenceGradient.colors] as [string, string, string],
        }
      : current.referenceGradient,
    photo: patch.photo ? { ...current.photo, ...patch.photo } : current.photo,
  };
}

export function reconcileClassicReferenceOverride(
  overrides: CoverOverrides | undefined,
  globalSettings: CoverSettings
): CoverOverrides {
  if (globalSettings.referenceGradient.style === 'classic') {
    return stripOverrideKeys(overrides, ['referenceGradient']);
  }
  const sourceRef = overrides?.referenceGradient || globalSettings.referenceGradient;
  return {
    ...(overrides || {}),
    referenceGradient: {
      ...sourceRef,
      style: 'classic',
      colors: [...sourceRef.colors] as [string, string, string],
    },
  };
}

export function resolveInspectorLiveGradient(
  selectedCover: Pick<CoverItem, 'isPhoto' | 'referenceGradient' | 'referenceGradientConfig'> | null,
  inspectorSettings: CoverSettings
): ReferenceGradientConfig {
  if (selectedCover?.referenceGradient && selectedCover.referenceGradientConfig) {
    return selectedCover.referenceGradientConfig;
  }
  if (selectedCover && !selectedCover.isPhoto && !selectedCover.referenceGradient) {
    return {
      ...inspectorSettings.referenceGradient,
      style: 'classic',
      colors: [...inspectorSettings.referenceGradient.colors] as [string, string, string],
    };
  }
  return inspectorSettings.referenceGradient;
}

export function cloneCoverOverrides(overrides: CoverOverrides | undefined): CoverOverrides {
  if (!overrides) return {};
  const next: CoverOverrides = { ...overrides };
  if (overrides.referenceGradient) {
    next.referenceGradient = {
      ...overrides.referenceGradient,
      colors: [...overrides.referenceGradient.colors] as [string, string, string],
    };
  } else {
    delete next.referenceGradient;
  }
  if (overrides.photo) {
    next.photo = { ...overrides.photo };
  } else {
    delete next.photo;
  }
  return next;
}

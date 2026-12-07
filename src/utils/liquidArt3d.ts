export type LiquidShapeCategoryId =
  | 'classic'
  | 'spirals'
  | 'knots'
  | 'organic'
  | 'floral'
  | 'orbits';

export type ClassicShapeId =
  | 'composition'
  | 'sphere'
  | 'torus'
  | 'organic'
  | 'glassCrystal'
  | 'iridescentMetal';

export type ExtendedShapeId =
  // 1. Спирали и пружины (6)
  | 'helixSpring'
  | 'doubleHelix'
  | 'conicalSpiral'
  | 'spiralTorus'
  | 'infinityRibbon'
  | 'waveCoil'
  // 2. Торусы и сложные узлы (5)
  | 'trefoil'
  | 'cinquefoil'
  | 'figureEight'
  | 'mobiusLoop'
  | 'braidRing'
  // 3. Органические жидкие формы (6)
  | 'liquidDrop'
  | 'mercuryWave'
  | 'lavaBlob'
  | 'rippleDisc'
  | 'fluidArch'
  | 'bioCapsule'
  // 4. Декор и формы (3)
  | 'crownRing'
  | 'coralFan'
  | 'pearlShell'
  // 5. Орбиты и многосоставные композиции (6)
  | 'tripleGyro'
  | 'atomOrbits'
  | 'planetCluster'
  | 'ringCascade'
  | 'cubeMatrix'
  | 'orbitalArcs';

export type RemovedLegacyShapeId =
  | 'obelisk'
  | 'stellated'
  | 'lotusFlower'
  | 'roseBloom'
  | 'octahedron'
  | 'dodecahedron'
  | 'prismHex'
  | 'diamond'
  | 'twistedTorus'
  | 'starBurst';

export type LiquidShapeId = ClassicShapeId | ExtendedShapeId;

export type LiquidMaterialId = 'chrome' | 'glass' | 'plastic' | 'pearl' | 'iridescent';

export type LiquidLightPresetId =
  | 'studioNeon'
  | 'aurora'
  | 'sunsetChrome'
  | 'cyberIce'
  | 'obsidianGold';

export type QualityTier = 'mobile' | 'balanced' | 'high';
export type DetailTier = 'low' | 'mid' | 'high';

export interface LiquidShapeCategorySpec {
  id: LiquidShapeCategoryId;
  label: string;
  shortLabel: string;
}

export interface LiquidShapeOption {
  id: LiquidShapeId;
  category: LiquidShapeCategoryId;
  label: string;
  shortLabel: string;
  usesInstancing?: boolean;
  supportsWarp?: boolean;
}

export interface LiquidSceneObject {
  id: string;
  name: string;
  shape: LiquidShapeId;
  visible: boolean;
  posX: number; // -2.8..2.8
  posY: number; // -2.8..2.8
  posZ: number; // -2.8..2.8
  rotX: number; // -180..180 deg
  rotY: number; // -180..180 deg
  rotZ: number; // -180..180 deg
  scale: number; // 0.2..2.2
  organicWarp: number; // 0..100 %
  material: LiquidMaterialId;
  customColor: string | null;
  roughness: number | null; // 0..1
  metalness: number | null; // 0..1
  iridescence: number | null; // 0..1
  order: number;
}

export interface LiquidArtSceneState {
  shape: LiquidShapeId;
  material: LiquidMaterialId;
  lightPreset: LiquidLightPresetId;
  quality: QualityTier;
  rotX: number; // -180..180 deg
  rotY: number; // -180..180 deg
  rotZ: number; // -180..180 deg
  posX: number; // -2.0..2.0
  posY: number; // -2.0..2.0
  posZ: number; // -2.0..2.0
  scale: number; // 0.4..1.8
  organicWarp: number; // 0..100 %
  lightAngle: number; // 0..360 deg
  lightIntensity: number; // 0.2..3.0
  envIntensity: number; // 0.2..3.0
  autoRotate: boolean;
  wireframe: boolean;
}

export interface MaterialSpec {
  id: LiquidMaterialId;
  label: string;
  color: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  iridescence: number;
  iridescenceIOR: number;
  iridescenceRange: [number, number];
  transmission: number;
  ior: number;
  thickness: number;
  attenuationColor: string;
  attenuationDistance: number;
  sheen: number;
  sheenColor: string;
  sheenRoughness: number;
  envMapIntensity: number;
  swOpacityFallback: number;
}

export interface LightPresetSpec {
  id: LiquidLightPresetId;
  label: string;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  keyColor: string;
  keyIntensity: number;
  fillColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  envPanels: Array<{
    color: string;
    intensity: number;
    pos: [number, number, number];
    scale: [number, number];
  }>;
}

export interface QualityConfig {
  id: QualityTier;
  label: string;
  maxDpr: number;
  sphereSegments: number;
  torusTubular: number;
  torusRadial: number;
  organicDetail: number;
  knotTubular: number;
  knotRadial: number;
  shadowMapSize: number;
  enableShadows: boolean;
}

export interface ObjectLimitSpec {
  softWarning: number;
  hardMax: number;
  lodStepDownAt: number;
  lodLowAt: number;
}

export interface PerfSummary {
  samples: number;
  avgMs: number;
  p95Ms: number;
  avgFps: number;
  minFps: number;
  rating: 'excellent' | 'good' | 'fair' | 'heavy';
}

export const SHAPE_CATEGORIES: ReadonlyArray<LiquidShapeCategorySpec> = [
  { id: 'classic', label: 'Классические', shortLabel: 'Классика' },
  { id: 'spirals', label: 'Спирали и пружины', shortLabel: 'Спирали' },
  { id: 'knots', label: 'Торусы и узлы', shortLabel: 'Узлы' },
  { id: 'organic', label: 'Органические формы', shortLabel: 'Органика' },
  { id: 'floral', label: 'Декор и формы', shortLabel: 'Декор' },
  { id: 'orbits', label: 'Орбиты и композиции', shortLabel: 'Орбиты' },
];

export const SHAPE_OPTIONS: ReadonlyArray<LiquidShapeOption> = [
  // Classic (6 original scenes preserved)
  { id: 'composition', category: 'classic', label: 'Композиция (все)', shortLabel: 'Сцена', supportsWarp: true },
  { id: 'sphere', category: 'classic', label: '3D-шар', shortLabel: 'Шар' },
  { id: 'torus', category: 'classic', label: 'Объёмное кольцо', shortLabel: 'Кольцо' },
  { id: 'organic', category: 'classic', label: 'Органическая фигура', shortLabel: 'Органика', supportsWarp: true },
  { id: 'glassCrystal', category: 'classic', label: 'Стеклянный объект', shortLabel: 'Стекло' },
  { id: 'iridescentMetal', category: 'classic', label: 'Иридисцентный металл', shortLabel: 'Хром-перелив' },

  // 1. Спирали и пружины (6)
  { id: 'helixSpring', category: 'spirals', label: 'Пружина-спираль', shortLabel: 'Пружина' },
  { id: 'doubleHelix', category: 'spirals', label: 'Двойная спираль', shortLabel: 'ДНК' },
  { id: 'conicalSpiral', category: 'spirals', label: 'Конический вихрь', shortLabel: 'Вихрь' },
  { id: 'spiralTorus', category: 'spirals', label: 'Спиральное кольцо', shortLabel: 'Обмотка' },
  { id: 'infinityRibbon', category: 'spirals', label: 'Петля бесконечности', shortLabel: 'Бесконечн.' },
  { id: 'waveCoil', category: 'spirals', label: 'Волновая катушка', shortLabel: 'Катушка' },

  // 2. Торусы и сложные узлы (5)
  { id: 'trefoil', category: 'knots', label: 'Узел-трилистник', shortLabel: 'Трилистник' },
  { id: 'cinquefoil', category: 'knots', label: 'Узел-пятилистник', shortLabel: 'Пятилист.' },
  { id: 'figureEight', category: 'knots', label: 'Узел-восьмёрка', shortLabel: 'Восьмёрка' },
  { id: 'mobiusLoop', category: 'knots', label: 'Лента Мёбиуса', shortLabel: 'Мёбиус' },
  { id: 'braidRing', category: 'knots', label: 'Плетёное кольцо', shortLabel: 'Плетение', usesInstancing: true },

  // 3. Органические жидкие формы (6)
  { id: 'liquidDrop', category: 'organic', label: 'Жидкая капля', shortLabel: 'Капля' },
  { id: 'mercuryWave', category: 'organic', label: 'Ртутная волна', shortLabel: 'Волна', supportsWarp: true },
  { id: 'lavaBlob', category: 'organic', label: 'Лава-форма', shortLabel: 'Лава' },
  { id: 'rippleDisc', category: 'organic', label: 'Волновой диск', shortLabel: 'Рябь' },
  { id: 'fluidArch', category: 'organic', label: 'Жидкая арка', shortLabel: 'Арка' },
  { id: 'bioCapsule', category: 'organic', label: 'Био-капсула', shortLabel: 'Капсула' },

  // 4. Декор и формы (3)
  { id: 'crownRing', category: 'floral', label: 'Декоративная корона', shortLabel: 'Корона', usesInstancing: true },
  { id: 'coralFan', category: 'floral', label: 'Коралловый веер', shortLabel: 'Коралл' },
  { id: 'pearlShell', category: 'floral', label: 'Раковина-спираль', shortLabel: 'Раковина' },

  // 5. Орбиты и многосоставные композиции (6)
  { id: 'tripleGyro', category: 'orbits', label: 'Тройной гироскоп', shortLabel: 'Гироскоп' },
  { id: 'atomOrbits', category: 'orbits', label: 'Атомные орбиты', shortLabel: 'Атом', usesInstancing: true },
  { id: 'planetCluster', category: 'orbits', label: 'Кластер сфер', shortLabel: 'Кластер', usesInstancing: true },
  { id: 'ringCascade', category: 'orbits', label: 'Каскад колец', shortLabel: 'Каскад', usesInstancing: true },
  { id: 'cubeMatrix', category: 'orbits', label: 'Кристалл-решётка', shortLabel: 'Решётка', usesInstancing: true },
  { id: 'orbitalArcs', category: 'orbits', label: 'Орбитальные дуги', shortLabel: 'Дуги', usesInstancing: true },
];

export const SHAPE_OPTION_MAP: Readonly<Record<LiquidShapeId, LiquidShapeOption>> =
  Object.fromEntries(SHAPE_OPTIONS.map((opt) => [opt.id, opt])) as Record<
    LiquidShapeId,
    LiquidShapeOption
  >;

export const LEGACY_SHAPE_FALLBACK_MAP: Readonly<Record<RemovedLegacyShapeId, LiquidShapeId>> = {
  obelisk: 'tripleGyro',
  stellated: 'crownRing',
  lotusFlower: 'pearlShell',
  roseBloom: 'spiralTorus',
  octahedron: 'cubeMatrix',
  dodecahedron: 'sphere',
  prismHex: 'tripleGyro',
  diamond: 'crownRing',
  twistedTorus: 'trefoil',
  starBurst: 'crownRing',
};

export function resolveLegacyShapeId(
  raw: unknown,
  fallback: LiquidShapeId = 'composition',
): LiquidShapeId {
  if (typeof raw === 'string') {
    if (raw in SHAPE_OPTION_MAP) {
      return raw as LiquidShapeId;
    }
    if (raw in LEGACY_SHAPE_FALLBACK_MAP) {
      return LEGACY_SHAPE_FALLBACK_MAP[raw as RemovedLegacyShapeId];
    }
  }
  return fallback;
}

export const NEW_SHAPES_COUNT = SHAPE_OPTIONS.filter((o) => o.category !== 'classic').length;

export function getShapeOption(id: LiquidShapeId): LiquidShapeOption {
  return SHAPE_OPTION_MAP[id] ?? SHAPE_OPTIONS[0];
}

export function isOrganicWarpShape(id: LiquidShapeId): boolean {
  return Boolean(SHAPE_OPTION_MAP[id]?.supportsWarp);
}

export const OBJECT_LIMITS_BY_QUALITY: Record<QualityTier, ObjectLimitSpec> = {
  mobile: {
    softWarning: 6,
    hardMax: 10,
    lodStepDownAt: 3,
    lodLowAt: 5,
  },
  balanced: {
    softWarning: 8,
    hardMax: 14,
    lodStepDownAt: 5,
    lodLowAt: 9,
  },
  high: {
    softWarning: 12,
    hardMax: 18,
    lodStepDownAt: 7,
    lodLowAt: 12,
  },
};

export function resolveEffectiveDetailTier(
  quality: QualityTier,
  visibleObjectCount: number,
  isSoftwareGl = false,
): DetailTier {
  const count = Math.max(1, visibleObjectCount);
  if (isSoftwareGl && count >= 4) return 'low';
  const lim = OBJECT_LIMITS_BY_QUALITY[quality];
  if (quality === 'mobile') {
    return count >= lim.lodStepDownAt ? 'low' : 'low';
  }
  if (quality === 'balanced') {
    if (count >= lim.lodLowAt) return 'low';
    if (count >= lim.lodStepDownAt) return 'low';
    return 'mid';
  }
  // high
  if (count >= lim.lodLowAt) return 'low';
  if (count >= lim.lodStepDownAt) return 'mid';
  return 'high';
}

/**
 * Per-object priority LOD: keeps the currently selected object sharp while
 * stepping down background objects smoothly when 7+ layers are visible.
 */
export function resolveObjectDetailTier(
  quality: QualityTier,
  visibleObjectCount: number,
  isSelected: boolean,
  isSoftwareGl = false,
): DetailTier {
  const count = Math.max(1, visibleObjectCount);
  if (isSoftwareGl) {
    if (count >= 6) return 'low';
    if (count >= 4) return isSelected && quality === 'high' ? 'mid' : 'low';
  }
  if (quality === 'mobile') return 'low';
  if (quality === 'balanced') {
    if (count >= 9) return isSelected ? 'mid' : 'low';
    if (count >= 5) return isSelected ? 'mid' : 'low';
    return 'mid';
  }
  // high quality: preserve hero fidelity on active layer even in 10-layer compositions
  if (count >= 12) return isSelected ? 'mid' : 'low';
  if (count >= 9) return isSelected ? 'mid' : 'low';
  if (count >= 6) return isSelected ? 'high' : 'mid';
  return 'high';
}

/**
 * Adaptive pixel ratio for real Android GPUs under heavy multi-layer scenes.
 * Always keeps full quality for 1-7 layers and never lowers PNG export resolution.
 */
export function resolveAdaptiveDpr(
  quality: QualityTier,
  visibleObjectCount: number,
  devicePixelRatio: number,
  isSoftwareGl = false,
): number {
  if (isSoftwareGl) return 1;
  const rawDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const baseMax = QUALITY_CONFIGS[quality].maxDpr;
  let cap = baseMax;
  if (quality === 'high') {
    if (visibleObjectCount >= 12) cap = Math.min(cap, 1.35);
    else if (visibleObjectCount >= 8) cap = Math.min(cap, 1.5);
  } else if (quality === 'balanced') {
    if (visibleObjectCount >= 9) cap = Math.min(cap, 1.25);
    else if (visibleObjectCount >= 6) cap = Math.min(cap, 1.4);
  }
  return Math.round(Math.min(rawDpr, cap) * 100) / 100;
}

/**
 * Dynamic shadow-map budget: eliminates full 2048x2048 shadow render pass
 * when 7+ layers are active, and scales down to 1024 for 4-6 layers on high.
 */
export function resolveShadowBudget(
  quality: QualityTier,
  visibleObjectCount: number,
  isSoftwareGl = false,
): { enabled: boolean; mapSize: number } {
  const cfg = QUALITY_CONFIGS[quality];
  if (isSoftwareGl || !cfg.enableShadows || visibleObjectCount === 0) {
    return { enabled: false, mapSize: cfg.shadowMapSize };
  }
  if (visibleObjectCount >= 7) {
    return { enabled: false, mapSize: 512 };
  }
  if (quality === 'high' && visibleObjectCount >= 4) {
    return { enabled: true, mapSize: 1024 };
  }
  return { enabled: true, mapSize: cfg.shadowMapSize };
}

export const DETAIL_CONFIGS: Record<DetailTier, QualityConfig> = {
  low: {
    id: 'mobile',
    label: 'Эконом (LOD)',
    maxDpr: 1.25,
    sphereSegments: 26,
    torusTubular: 44,
    torusRadial: 16,
    organicDetail: 7,
    knotTubular: 68,
    knotRadial: 14,
    shadowMapSize: 512,
    enableShadows: false,
  },
  mid: {
    id: 'balanced',
    label: 'Баланс (LOD)',
    maxDpr: 1.75,
    sphereSegments: 40,
    torusTubular: 68,
    torusRadial: 24,
    organicDetail: 12,
    knotTubular: 104,
    knotRadial: 20,
    shadowMapSize: 1024,
    enableShadows: true,
  },
  high: {
    id: 'high',
    label: 'Максимум (LOD)',
    maxDpr: 2.0,
    sphereSegments: 58,
    torusTubular: 96,
    torusRadial: 32,
    organicDetail: 16,
    knotTubular: 144,
    knotRadial: 26,
    shadowMapSize: 2048,
    enableShadows: true,
  },
};

export const MATERIAL_PRESETS: Record<LiquidMaterialId, MaterialSpec> = {
  chrome: {
    id: 'chrome',
    label: 'Хром',
    color: '#eef2ff',
    metalness: 1.0,
    roughness: 0.05,
    clearcoat: 0.85,
    clearcoatRoughness: 0.04,
    iridescence: 0.22,
    iridescenceIOR: 1.35,
    iridescenceRange: [140, 420],
    transmission: 0,
    ior: 1.5,
    thickness: 0,
    attenuationColor: '#ffffff',
    attenuationDistance: 2.0,
    sheen: 0,
    sheenColor: '#ffffff',
    sheenRoughness: 0.5,
    envMapIntensity: 1.65,
    swOpacityFallback: 1,
  },
  glass: {
    id: 'glass',
    label: 'Стекло',
    color: '#e8f6ff',
    metalness: 0.0,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    iridescence: 0.45,
    iridescenceIOR: 1.32,
    iridescenceRange: [180, 560],
    transmission: 0.94,
    ior: 1.56,
    thickness: 1.6,
    attenuationColor: '#9ae6ff',
    attenuationDistance: 2.4,
    sheen: 0,
    sheenColor: '#ffffff',
    sheenRoughness: 0.5,
    envMapIntensity: 1.5,
    swOpacityFallback: 0.44,
  },
  plastic: {
    id: 'plastic',
    label: 'Пластик',
    color: '#6b4dff',
    metalness: 0.05,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    iridescence: 0.1,
    iridescenceIOR: 1.3,
    iridescenceRange: [120, 320],
    transmission: 0,
    ior: 1.48,
    thickness: 0,
    attenuationColor: '#ffffff',
    attenuationDistance: 2.0,
    sheen: 0.15,
    sheenColor: '#c4b5fd',
    sheenRoughness: 0.35,
    envMapIntensity: 1.15,
    swOpacityFallback: 1,
  },
  pearl: {
    id: 'pearl',
    label: 'Жемчуг',
    color: '#f5eefc',
    metalness: 0.28,
    roughness: 0.18,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    iridescence: 0.88,
    iridescenceIOR: 1.42,
    iridescenceRange: [200, 620],
    transmission: 0,
    ior: 1.53,
    thickness: 0,
    attenuationColor: '#ffffff',
    attenuationDistance: 2.0,
    sheen: 0.65,
    sheenColor: '#ffd6f4',
    sheenRoughness: 0.28,
    envMapIntensity: 1.3,
    swOpacityFallback: 1,
  },
  iridescent: {
    id: 'iridescent',
    label: 'Переливчатый',
    color: '#dbe6ff',
    metalness: 0.96,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    iridescence: 1.0,
    iridescenceIOR: 1.48,
    iridescenceRange: [120, 740],
    transmission: 0,
    ior: 1.65,
    thickness: 0,
    attenuationColor: '#ffffff',
    attenuationDistance: 2.0,
    sheen: 0,
    sheenColor: '#ffffff',
    sheenRoughness: 0.5,
    envMapIntensity: 1.8,
    swOpacityFallback: 1,
  },
};

export const MATERIAL_QUICK_SWATCHES: ReadonlyArray<string> = [
  '#eef2ff',
  '#38bdf8',
  '#818cf8',
  '#e879f9',
  '#fb7185',
  '#fbbf24',
  '#34d399',
  '#18181b',
];

export const LIGHT_PRESETS: Record<LiquidLightPresetId, LightPresetSpec> = {
  studioNeon: {
    id: 'studioNeon',
    label: 'Неон-студия',
    bgTop: '#0b0a18',
    bgMid: '#181134',
    bgBottom: '#070911',
    keyColor: '#fff4e8',
    keyIntensity: 2.4,
    fillColor: '#38bdf8',
    fillIntensity: 16,
    rimColor: '#e879f9',
    rimIntensity: 22,
    hemiSky: '#a5b4fc',
    hemiGround: '#1e1b4b',
    hemiIntensity: 0.9,
    envPanels: [
      { color: '#ffffff', intensity: 4.5, pos: [6, 7, 5], scale: [7, 4] },
      { color: '#22d3ee', intensity: 4.2, pos: [-7, 2, 4], scale: [6, 8] },
      { color: '#f472b6', intensity: 4.6, pos: [7, -2, -4], scale: [8, 6] },
      { color: '#818cf8', intensity: 3.4, pos: [0, 8, -6], scale: [10, 4] },
      { color: '#3b82f6', intensity: 2.8, pos: [-4, -6, 2], scale: [7, 5] },
    ],
  },
  aurora: {
    id: 'aurora',
    label: 'Аврора',
    bgTop: '#06131c',
    bgMid: '#0d2538',
    bgBottom: '#05080f',
    keyColor: '#e6fffa',
    keyIntensity: 2.2,
    fillColor: '#34d399',
    fillIntensity: 18,
    rimColor: '#818cf8',
    rimIntensity: 20,
    hemiSky: '#67e8f9',
    hemiGround: '#0f172a',
    hemiIntensity: 0.95,
    envPanels: [
      { color: '#ecfeff', intensity: 4.2, pos: [5, 7, 6], scale: [7, 4] },
      { color: '#10b981', intensity: 4.4, pos: [-7, 3, 3], scale: [8, 6] },
      { color: '#a855f7', intensity: 4.0, pos: [6, -1, -5], scale: [8, 6] },
      { color: '#38bdf8', intensity: 3.8, pos: [0, 8, -5], scale: [10, 4] },
    ],
  },
  sunsetChrome: {
    id: 'sunsetChrome',
    label: 'Закатный хром',
    bgTop: '#1c0b16',
    bgMid: '#341328',
    bgBottom: '#0c0710',
    keyColor: '#ffedd5',
    keyIntensity: 2.6,
    fillColor: '#fb7185',
    fillIntensity: 18,
    rimColor: '#f59e0b',
    rimIntensity: 22,
    hemiSky: '#fda4af',
    hemiGround: '#271222',
    hemiIntensity: 0.85,
    envPanels: [
      { color: '#fff7ed', intensity: 4.6, pos: [6, 6, 5], scale: [7, 4] },
      { color: '#f97316', intensity: 4.8, pos: [-7, 2, 4], scale: [7, 6] },
      { color: '#ec4899', intensity: 4.4, pos: [7, -2, -4], scale: [8, 6] },
      { color: '#fde047', intensity: 3.0, pos: [0, 8, -5], scale: [9, 4] },
    ],
  },
  cyberIce: {
    id: 'cyberIce',
    label: 'Ледяной свет',
    bgTop: '#dbeafe',
    bgMid: '#eef2ff',
    bgBottom: '#cbd5e1',
    keyColor: '#ffffff',
    keyIntensity: 2.5,
    fillColor: '#60a5fa',
    fillIntensity: 14,
    rimColor: '#c084fc',
    rimIntensity: 16,
    hemiSky: '#f8fafc',
    hemiGround: '#94a3b8',
    hemiIntensity: 1.2,
    envPanels: [
      { color: '#ffffff', intensity: 5.0, pos: [6, 8, 5], scale: [9, 5] },
      { color: '#38bdf8', intensity: 3.8, pos: [-7, 2, 4], scale: [7, 7] },
      { color: '#e879f9', intensity: 3.4, pos: [7, -1, -4], scale: [7, 6] },
      { color: '#0f172a', intensity: 0.0, pos: [-5, -6, -4], scale: [8, 8] },
    ],
  },
  obsidianGold: {
    id: 'obsidianGold',
    label: 'Обсидиан и золото',
    bgTop: '#0b0907',
    bgMid: '#1c150c',
    bgBottom: '#060504',
    keyColor: '#fef3c7',
    keyIntensity: 2.6,
    fillColor: '#fbbf24',
    fillIntensity: 18,
    rimColor: '#f59e0b',
    rimIntensity: 20,
    hemiSky: '#fde68a',
    hemiGround: '#1c1917',
    hemiIntensity: 0.7,
    envPanels: [
      { color: '#fffbeb', intensity: 4.8, pos: [6, 7, 5], scale: [8, 3.5] },
      { color: '#f59e0b', intensity: 4.6, pos: [-7, 1, 4], scale: [7, 6] },
      { color: '#ea580c', intensity: 3.8, pos: [7, -2, -4], scale: [8, 5] },
      { color: '#fef08a', intensity: 3.2, pos: [0, 8, -6], scale: [10, 3.5] },
    ],
  },
};

export const QUALITY_CONFIGS: Record<QualityTier, QualityConfig> = {
  mobile: {
    id: 'mobile',
    label: 'Эконом (моб.)',
    maxDpr: 1.25,
    sphereSegments: 36,
    torusTubular: 64,
    torusRadial: 24,
    organicDetail: 10,
    knotTubular: 96,
    knotRadial: 20,
    shadowMapSize: 512,
    enableShadows: false,
  },
  balanced: {
    id: 'balanced',
    label: 'Баланс',
    maxDpr: 1.75,
    sphereSegments: 56,
    torusTubular: 96,
    torusRadial: 36,
    organicDetail: 16,
    knotTubular: 144,
    knotRadial: 28,
    shadowMapSize: 1024,
    enableShadows: true,
  },
  high: {
    id: 'high',
    label: 'Максимум',
    maxDpr: 2.0,
    sphereSegments: 80,
    torusTubular: 128,
    torusRadial: 48,
    organicDetail: 24,
    knotTubular: 192,
    knotRadial: 36,
    shadowMapSize: 2048,
    enableShadows: true,
  },
};

export const DEFAULT_LIQUID_ART_STATE: LiquidArtSceneState = {
  shape: 'composition',
  material: 'iridescent',
  lightPreset: 'studioNeon',
  quality: 'balanced',
  rotX: 12,
  rotY: -22,
  rotZ: 0,
  posX: 0,
  posY: 0,
  posZ: 0,
  scale: 1.0,
  organicWarp: 42,
  lightAngle: 35,
  lightIntensity: 1.15,
  envIntensity: 1.25,
  autoRotate: true,
  wireframe: false,
};

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function sanitizeHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  return null;
}

let objIdCounter = 1;
export function generateObjectId(prefix = 'obj'): string {
  objIdCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${objIdCounter.toString(36)}`;
}

export function createSceneObject(
  shape: LiquidShapeId,
  existing: ReadonlyArray<LiquidSceneObject> = [],
  overrides: Partial<LiquidSceneObject> = {},
): LiquidSceneObject {
  const opt = getShapeOption(shape);
  const sameCount = existing.filter((o) => o.shape === shape).length;
  const defaultName = sameCount > 0 ? `${opt.label} ${sameCount + 1}` : opt.label;
  const defaultMat: LiquidMaterialId =
    shape === 'glassCrystal'
      ? 'glass'
      : shape === 'iridescentMetal'
        ? 'iridescent'
        : 'iridescent';

  // Gentle staggered offset when adding additional objects so they don't overlap identically
  const idx = existing.length;
  const autoOffsetX = idx === 0 ? 0 : Math.round(Math.cos(idx * 2.1) * 0.85 * 100) / 100;
  const autoOffsetY = idx === 0 ? 0 : Math.round(Math.sin(idx * 2.1) * 0.55 * 100) / 100;
  const autoScale = idx === 0 ? 1.0 : 0.62;

  return sanitizeSceneObject(
    {
      id: overrides.id ?? generateObjectId(),
      name: overrides.name ?? defaultName,
      shape,
      visible: overrides.visible ?? true,
      posX: overrides.posX ?? autoOffsetX,
      posY: overrides.posY ?? autoOffsetY,
      posZ: overrides.posZ ?? 0,
      rotX: overrides.rotX ?? 0,
      rotY: overrides.rotY ?? 0,
      rotZ: overrides.rotZ ?? 0,
      scale: overrides.scale ?? autoScale,
      organicWarp: overrides.organicWarp ?? 42,
      material: overrides.material ?? defaultMat,
      customColor: overrides.customColor ?? null,
      roughness: overrides.roughness ?? null,
      metalness: overrides.metalness ?? null,
      iridescence: overrides.iridescence ?? null,
      order: overrides.order ?? existing.length,
    },
    existing.length,
  );
}

export function sanitizeSceneObject(
  raw: Partial<LiquidSceneObject> | null | undefined,
  fallbackOrder = 0,
): LiquidSceneObject {
  const o = raw ?? {};
  const shape: LiquidShapeId = resolveLegacyShapeId(o.shape, 'composition');
  const matValid = Boolean(o.material && o.material in MATERIAL_PRESETS);
  const material: LiquidMaterialId = matValid ? (o.material as LiquidMaterialId) : 'iridescent';
  const nameRaw = typeof o.name === 'string' ? o.name.trim() : '';
  const name = (nameRaw || getShapeOption(shape).label).slice(0, 48);

  return {
    id: typeof o.id === 'string' && o.id.trim().length > 0 ? o.id.trim() : generateObjectId(),
    name,
    shape,
    visible: typeof o.visible === 'boolean' ? o.visible : true,
    posX: Math.round(clamp(o.posX ?? 0, -2.8, 2.8) * 100) / 100,
    posY: Math.round(clamp(o.posY ?? 0, -2.8, 2.8) * 100) / 100,
    posZ: Math.round(clamp(o.posZ ?? 0, -2.8, 2.8) * 100) / 100,
    rotX: Math.round(clamp(o.rotX ?? 0, -180, 180)),
    rotY: Math.round(clamp(o.rotY ?? 0, -180, 180)),
    rotZ: Math.round(clamp(o.rotZ ?? 0, -180, 180)),
    scale: Math.round(clamp(o.scale ?? 1, 0.2, 2.2) * 100) / 100,
    organicWarp: Math.round(clamp(o.organicWarp ?? 42, 0, 100)),
    material,
    customColor: sanitizeHexColor(o.customColor),
    roughness:
      typeof o.roughness === 'number' && Number.isFinite(o.roughness)
        ? Math.round(clamp(o.roughness, 0.01, 1) * 100) / 100
        : null,
    metalness:
      typeof o.metalness === 'number' && Number.isFinite(o.metalness)
        ? Math.round(clamp(o.metalness, 0, 1) * 100) / 100
        : null,
    iridescence:
      typeof o.iridescence === 'number' && Number.isFinite(o.iridescence)
        ? Math.round(clamp(o.iridescence, 0, 1) * 100) / 100
        : null,
    order:
      typeof o.order === 'number' && Number.isFinite(o.order)
        ? Math.max(0, Math.round(o.order))
        : fallbackOrder,
  };
}

export function cloneSceneObjects(
  list: ReadonlyArray<LiquidSceneObject>,
): LiquidSceneObject[] {
  return list.map((o, i) => ({ ...o, order: i }));
}

export function duplicateSceneObject(
  source: LiquidSceneObject,
  existing: ReadonlyArray<LiquidSceneObject>,
): LiquidSceneObject {
  const baseName = source.name.replace(/\s*\(копия(?:\s+\d+)?\)$/i, '').trim() || source.name;
  return sanitizeSceneObject(
    {
      ...source,
      id: generateObjectId(),
      name: `${baseName} (копия)`.slice(0, 48),
      posX: clamp(source.posX + 0.35, -2.8, 2.8),
      posY: clamp(source.posY - 0.25, -2.8, 2.8),
      order: existing.length,
    },
    existing.length,
  );
}

export function reorderSceneObjects(
  list: ReadonlyArray<LiquidSceneObject>,
  id: string,
  direction: -1 | 1,
): LiquidSceneObject[] {
  const idx = list.findIndex((o) => o.id === id);
  if (idx < 0) return cloneSceneObjects(list);
  const nextIdx = idx + direction;
  if (nextIdx < 0 || nextIdx >= list.length) return cloneSceneObjects(list);
  const copy = list.map((o) => ({ ...o }));
  const [moved] = copy.splice(idx, 1);
  copy.splice(nextIdx, 0, moved);
  return copy.map((o, i) => ({ ...o, order: i }));
}

export function createInitialSceneObjects(
  state: LiquidArtSceneState = DEFAULT_LIQUID_ART_STATE,
): LiquidSceneObject[] {
  return [
    createSceneObject(state.shape, [], {
      id: 'obj_initial_primary',
      material: state.material,
      posX: state.posX,
      posY: state.posY,
      posZ: state.posZ,
      rotX: state.rotX,
      rotY: state.rotY,
      rotZ: state.rotZ,
      scale: state.scale,
      organicWarp: state.organicWarp,
      order: 0,
    }),
  ];
}

export function buildMaterialCacheKey(
  obj: Pick<
    LiquidSceneObject,
    'material' | 'customColor' | 'roughness' | 'metalness' | 'iridescence'
  >,
  envIntensity: number,
  wireframe: boolean,
  isSoftwareGl: boolean,
): string {
  const spec = MATERIAL_PRESETS[obj.material];
  const color = obj.customColor ?? spec.color;
  const rough = obj.roughness ?? spec.roughness;
  const metal = obj.metalness ?? spec.metalness;
  const irid = obj.iridescence ?? spec.iridescence;
  return [
    obj.material,
    color.toLowerCase(),
    rough.toFixed(2),
    metal.toFixed(2),
    irid.toFixed(2),
    envIntensity.toFixed(2),
    wireframe ? 'w1' : 'w0',
    isSoftwareGl ? 'sw1' : 'sw0',
  ].join('|');
}

export function sanitizeLiquidArtState(
  raw: Partial<LiquidArtSceneState> | null | undefined,
): LiquidArtSceneState {
  const s = raw ?? {};
  const shape = resolveLegacyShapeId(s.shape, DEFAULT_LIQUID_ART_STATE.shape);
  const materialValid = Boolean(s.material && s.material in MATERIAL_PRESETS);
  const lightValid = Boolean(s.lightPreset && s.lightPreset in LIGHT_PRESETS);
  const qualityValid = Boolean(s.quality && s.quality in QUALITY_CONFIGS);

  return {
    shape,
    material: materialValid ? (s.material as LiquidMaterialId) : DEFAULT_LIQUID_ART_STATE.material,
    lightPreset: lightValid
      ? (s.lightPreset as LiquidLightPresetId)
      : DEFAULT_LIQUID_ART_STATE.lightPreset,
    quality: qualityValid ? (s.quality as QualityTier) : DEFAULT_LIQUID_ART_STATE.quality,
    rotX: Math.round(clamp(s.rotX ?? DEFAULT_LIQUID_ART_STATE.rotX, -180, 180)),
    rotY: Math.round(clamp(s.rotY ?? DEFAULT_LIQUID_ART_STATE.rotY, -180, 180)),
    rotZ: Math.round(clamp(s.rotZ ?? DEFAULT_LIQUID_ART_STATE.rotZ, -180, 180)),
    posX: Math.round(clamp(s.posX ?? DEFAULT_LIQUID_ART_STATE.posX, -2, 2) * 100) / 100,
    posY: Math.round(clamp(s.posY ?? DEFAULT_LIQUID_ART_STATE.posY, -2, 2) * 100) / 100,
    posZ: Math.round(clamp(s.posZ ?? DEFAULT_LIQUID_ART_STATE.posZ, -2, 2) * 100) / 100,
    scale: Math.round(clamp(s.scale ?? DEFAULT_LIQUID_ART_STATE.scale, 0.4, 1.8) * 100) / 100,
    organicWarp: Math.round(clamp(s.organicWarp ?? DEFAULT_LIQUID_ART_STATE.organicWarp, 0, 100)),
    lightAngle: Math.round(clamp(s.lightAngle ?? DEFAULT_LIQUID_ART_STATE.lightAngle, 0, 360)),
    lightIntensity:
      Math.round(clamp(s.lightIntensity ?? DEFAULT_LIQUID_ART_STATE.lightIntensity, 0.2, 3.0) * 100) /
      100,
    envIntensity:
      Math.round(clamp(s.envIntensity ?? DEFAULT_LIQUID_ART_STATE.envIntensity, 0.2, 3.0) * 100) /
      100,
    autoRotate:
      typeof s.autoRotate === 'boolean' ? s.autoRotate : DEFAULT_LIQUID_ART_STATE.autoRotate,
    wireframe: typeof s.wireframe === 'boolean' ? s.wireframe : DEFAULT_LIQUID_ART_STATE.wireframe,
  };
}

/**
 * Deterministic smooth 3D fluid-harmonic displacement factor for organic liquid meshes.
 * Returns radius multiplier around 1.0 (always > 0.45 to prevent self-intersection).
 */
export function evaluateOrganicDisplacement(
  nx: number,
  ny: number,
  nz: number,
  warpPercent: number,
  phase = 0,
): number {
  const amp = clamp(warpPercent, 0, 100) / 100;
  if (amp === 0) return 1.0;

  const w1 = Math.sin(nx * 2.7 + phase) * Math.cos(ny * 2.5 - phase * 0.7);
  const w2 = Math.sin(ny * 3.8 + nz * 3.1 + phase * 1.15) * 0.55;
  const w3 = Math.cos(nz * 4.4 - nx * 3.6 - phase * 0.85) * 0.3;
  const ripple = (w1 + w2 + w3) / 1.85;
  return Math.max(0.45, 1.0 + ripple * amp * 0.38);
}

export function clampExportResolution(requested: number, maxTextureSize: number): number {
  const safeMax = Number.isFinite(maxTextureSize) && maxTextureSize >= 512 ? maxTextureSize : 2048;
  return Math.round(clamp(requested, 512, Math.min(4096, safeMax)));
}

export function computePerfSummary(frameTimesMs: ReadonlyArray<number>): PerfSummary {
  const valid = frameTimesMs.filter((t) => Number.isFinite(t) && t > 0);
  if (valid.length === 0) {
    return { samples: 0, avgMs: 0, p95Ms: 0, avgFps: 0, minFps: 0, rating: 'heavy' };
  }
  const sum = valid.reduce((acc, v) => acc + v, 0);
  const avgMs = sum / valid.length;
  const sorted = [...valid].sort((a, b) => a - b);
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  const p95Ms = sorted[p95Idx];
  const maxMs = sorted[sorted.length - 1];
  const avgFps = 1000 / avgMs;
  const minFps = 1000 / maxMs;

  let rating: PerfSummary['rating'] = 'heavy';
  if (avgFps >= 50) rating = 'excellent';
  else if (avgFps >= 30) rating = 'good';
  else if (avgFps >= 18) rating = 'fair';

  return {
    samples: valid.length,
    avgMs: Math.round(avgMs * 10) / 10,
    p95Ms: Math.round(p95Ms * 10) / 10,
    avgFps: Math.round(avgFps * 10) / 10,
    minFps: Math.round(minFps * 10) / 10,
    rating,
  };
}

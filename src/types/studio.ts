export type StudioMode = 'covers' | 'icons' | 'dock';

export type SidebarTabId = 'effects' | 'background' | 'text' | 'export';
export type IconTabId = 'bg' | 'overlay' | 'shape' | 'export';
export type DockTabId = 'optics' | 'lens' | 'icon' | 'export';

export type LiveGradientStyleId =
  | 'classic'
  | 'ember'
  | 'acidVortex'
  | 'mintGlow'
  | 'liquid'
  | 'violetAura'
  | 'solarSlash'
  | 'neonSunset'
  | 'emeraldHourglass'
  | 'soft'
  | 'purpleAbyss'
  | 'bluePulse'
  | 'rubyStar';

export interface ReferenceGradientConfig {
  style: LiveGradientStyleId;
  colors: [string, string, string];
  softness: number;
  intensity: number;
}

export interface PhotoAdjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  grayscale: boolean;
  duotone: boolean;
  duotoneDark: string;
  duotoneLight: string;
}

export interface CoverSettings {
  layoutStyle: 'bottom' | 'center' | 'editorial';
  showSideLines: boolean;
  showDash: boolean;
  showDot: boolean;
  showNum: boolean;
  showSubtitle: boolean;
  logoMode: 'none' | 'wave' | 'custom';
  waveStyle: 'white' | 'black' | 'auto';
  wavePos: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  logoScale: number;
  logoOpacity: number;
  showLiquidGlass: boolean;
  glassEdge: number;
  glassWave: number;
  fontChoice: 'jakarta' | 'apple' | 'helvetica' | 'playfair' | 'oswald' | 'mono' | 'custom';
  fontScale: number;
  firstLineScale: number;
  subtitleScale: number;
  textAlignChoice: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineSpacing: number;
  textOffsetX: number;
  textOffsetY: number;
  textAlpha: number;
  textColorMode: 'auto' | 'white' | 'black' | 'custom';
  customTextColor: string;
  textShadow: number;
  textStroke: number;
  shadeMode: 'none' | 'rounded' | 'direct';
  shadePower: number;
  grainAmount: number;
  shapeMode: 'rounded' | 'square';
  aspectRatio: '1:1' | '9:16';
  textureMode: 'none' | 'haze' | 'paper' | 'dust' | 'film';
  geometryMode: 'none' | 'circle' | 'rings' | 'lines' | 'grid' | 'cross' | 'arcs' | 'hex' | 'waves' | 'diagonal' | 'orbit';
  geometryOpacity: number;
  geometryGlow: number;
  paletteMood: 'natural' | 'pastel' | 'cool' | 'warm' | 'dark' | 'dreamy' | 'earth' | 'vibrant';
  gradientAmount: 'less' | 'more';
  colorBlobAmount: 'few' | 'many';
  lockPalette: boolean;
  gradientPosition: 'random' | 'corners' | 'diagonal' | 'center' | 'edges';
  glowIntensity: number;
  blobSize: 'small' | 'medium' | 'large' | 'mixed';
  lockComposition: boolean;
  lockVisualStyle: boolean;
  referenceGradient: ReferenceGradientConfig;
  photo: PhotoAdjustments;
}

export type CoverOverrides = Partial<Omit<CoverSettings, 'referenceGradient' | 'photo'>> & {
  referenceGradient?: ReferenceGradientConfig;
  photo?: Partial<PhotoAdjustments>;
};

export type LiquidLayerEffectMode = 'inherit' | 'custom' | 'combined';

export interface LiquidLayerInheritedFlags {
  colorMode: boolean;
  texture: boolean;
  grain: boolean;
  shade: boolean;
  liquidGlass: boolean;
}

export interface LiquidLayerEffects {
  mode: LiquidLayerEffectMode;
  inherited: LiquidLayerInheritedFlags;
  intensity: number;
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  opacity: number;
  blur: number;
  glow: number;
  shadow: number;
  ambientMatch: number;
}

export interface CoverLiquidLayer {
  img: HTMLImageElement;
  objectUrl: string | null;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  effects?: LiquidLayerEffects;
}

export interface CoverItem {
  id: string;
  title: string;
  subtitle: string;
  img: HTMLImageElement;
  objectUrl: string | null;
  isPhoto: boolean;
  offsetX: number;
  offsetY: number;
  zoom: number;
  rotation: number;
  extractedPalette: [string, string, string] | null;
  referenceGradient: boolean;
  referenceGradientConfig: ReferenceGradientConfig | null;
  classicSeed: number | null;
  overrides: CoverOverrides;
  liquidLayer?: CoverLiquidLayer | null;
}

export interface ExportOptions {
  resolution: number;
  format: 'png' | 'jpeg' | 'webp';
  quality: number;
}

export interface FavoriteGradient {
  id: string;
  name: string;
  settings: Partial<CoverSettings>;
  seed: number;
  paletteIndex: number | null;
}

export interface CustomFontData {
  name: string;
  family: string;
  dataUrl: string;
}

export interface ToastItem {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export interface HistoryStatus {
  canUndo: boolean;
  canRedo: boolean;
}

export interface HistoryHandler {
  undo: () => void;
  redo: () => void;
}

export type IconShape = 'magicos' | 'squircle' | 'ios' | 'circle' | 'square';
export type IconBgMode = 'live' | 'solid' | 'photo' | 'plate';
export type IconPlatePresetId = 'borderAlt' | 'border' | 'both' | 'dark' | 'glass' | 'pearl' | 'neon' | 'ceramic' | 'aurora' | 'titanium' | 'custom';
export type IconPlateMode = 'background' | 'frame';
export type IconPlateShape = 'match' | 'magicos' | 'squircle' | 'rounded' | 'circle' | 'square';
export type IconPlateFillMode = 'solid' | 'gradient';
export type IconPlateGradientType = 'linear' | 'radial';
export type IconPlateMaterial = 'matte' | 'glossy' | 'volume' | 'glass' | 'metallic' | 'neon';
export type IconOverlayFit = 'auto' | 'contain' | 'compact' | 'cover' | 'stretch' | 'manual';
export type IconOverlayStyle = 'none' | 'bevel' | 'enamel' | 'clay' | 'glass' | 'neon';
export type IconOverlayBlend = 'source-over' | 'screen' | 'multiply' | 'overlay';
export type StageBackdrop = 'checker' | 'dark' | 'light';

export interface IconSettings {
  name: string;
  size: number;
  shape: IconShape;
  padding: number;
  bgMode: IconBgMode;
  backgroundOpacity: number;
  solidColor: string;
  solidDepth: boolean;
  referenceGradient: ReferenceGradientConfig;
  bgPhotoZoom: number;
  bgPhotoX: number;
  bgPhotoY: number;
  bgPhotoBlur: number;
  bgPhotoBrightness: number;
  plateEnabled: boolean;
  platePreset: IconPlatePresetId;
  plateMode: IconPlateMode;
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
  rimGloss: number;
  outlineWidth: number;
  showLiquidGlass: boolean;
  glassEdge: number;
  glassWave: number;
  overlayScale: number;
  overlayX: number;
  overlayY: number;
  overlayRotation: number;
  overlayOpacity: number;
  overlayShadow: number;
  overlayTintEnabled: boolean;
  overlayTintColor: string;
  overlayBlend: IconOverlayBlend;
  overlayFit: IconOverlayFit;
  overlayStyle: IconOverlayStyle;
  overlayStyleDepth: number;
  overlayStyleGloss: number;
  overlayStyleLight: number;
  clipOverlayToMask: boolean;
  stageBackdrop: StageBackdrop;
}

export type DockGlassMode = 'liquid' | 'blur';
export type DockBgPresetId = 'ios26' | 'neon' | 'ocean' | 'black' | 'checker' | 'custom';
export type DockIconBgMode = 'glass' | IconBgMode;
export type DockBarBgMode = 'glass' | 'panel' | 'live' | 'solid' | 'photo';
export type DockPanelGroupId = 'ios' | 'oneui' | 'xiaomi' | 'author';
export type DockPanelPresetId =
  | 'crystal'
  | 'iosFrost'
  | 'iosDarkGlass'
  | 'oneUiClean'
  | 'pearl'
  | 'oneUiDark'
  | 'xiaomiCrystal'
  | 'smokyAcrylic'
  | 'aurora'
  | 'silverRim'
  | 'titanium'
  | 'midnight'
  | 'neon';

export interface DockBarStyleSettings {
  bgMode: DockBarBgMode;
  panelId: DockPanelPresetId;
  panelOpacity: number;
  barOpacity: number;
  panelTintEnabled: boolean;
  panelTintColor: string;
  panelExtraBorder: boolean;
  capsuleRadius: number;
  rimGloss: number;
  solidColor: string;
  solidDepth: boolean;
  referenceGradient: ReferenceGradientConfig;
  bgPhotoZoom: number;
  bgPhotoX: number;
  bgPhotoY: number;
  bgPhotoBlur: number;
  bgPhotoBrightness: number;
  showLiquidGlass: boolean;
  glassEdge: number;
  glassWave: number;
}

export interface DockIconStyleSettings {
  shape: IconShape;
  padding: number;
  bgMode: DockIconBgMode;
  backgroundOpacity: number;
  iconOpacity: number;
  solidColor: string;
  solidDepth: boolean;
  referenceGradient: ReferenceGradientConfig;
  bgPhotoZoom: number;
  bgPhotoX: number;
  bgPhotoY: number;
  bgPhotoBlur: number;
  bgPhotoBrightness: number;
  plateEnabled: boolean;
  platePreset: IconPlatePresetId;
  plateMode: IconPlateMode;
  plateOpacity: number;
  plateScale: number;
  plateBlur: number;
  plateMatchShape: boolean;
  plateTintEnabled: boolean;
  plateTintColor: string;
  customPlateUrl?: string | null;
  rimGloss: number;
  showLiquidGlass: boolean;
  glassEdge: number;
  glassWave: number;
  overlayScale: number;
  overlayX: number;
  overlayY: number;
  overlayRotation: number;
  overlayOpacity: number;
  overlayShadow: number;
  overlayTintEnabled: boolean;
  overlayTintColor: string;
  overlayBlend: IconOverlayBlend;
  overlayFit: IconOverlayFit;
  overlayStyle: IconOverlayStyle;
  overlayStyleDepth: number;
  overlayStyleGloss: number;
  overlayStyleLight: number;
  clipOverlayToMask: boolean;
}

export interface DockSettings {
  mode: DockGlassMode;
  density: number;
  blur: number;
  colorHex: string;
  highlight: number;
  borderWidth: number;
  iconSize: number;
  bgPreset: DockBgPresetId;
  barStyle: DockBarStyleSettings;
  iconStyle: DockIconStyleSettings;
}


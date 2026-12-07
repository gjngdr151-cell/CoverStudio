import type {
  LiquidLayerEffectMode,
  LiquidLayerEffects,
  LiquidLayerInheritedFlags,
  PhotoAdjustments,
} from '../types/studio';
import { clamp } from './color';

export const DEFAULT_LIQUID_INHERITED_FLAGS: LiquidLayerInheritedFlags = {
  colorMode: true,
  texture: true,
  grain: true,
  shade: true,
  liquidGlass: true,
};

export function createDefaultLiquidLayerEffects(): LiquidLayerEffects {
  return {
    mode: 'inherit',
    inherited: { ...DEFAULT_LIQUID_INHERITED_FLAGS },
    intensity: 100,
    brightness: 100,
    contrast: 100,
    saturation: 100,
    hue: 0,
    opacity: 100,
    blur: 0,
    glow: 0,
    shadow: 0,
    ambientMatch: 0,
  };
}

export function cloneLiquidLayerEffects(
  raw?: LiquidLayerEffects | null
): LiquidLayerEffects {
  const base = raw ? sanitizeLiquidLayerEffects(raw) : createDefaultLiquidLayerEffects();
  return {
    ...base,
    inherited: { ...base.inherited },
  };
}

function isValidMode(val: unknown): val is LiquidLayerEffectMode {
  return val === 'inherit' || val === 'custom' || val === 'combined';
}

function numOr(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(clamp(n, min, max)) : fallback;
}

export function sanitizeLiquidLayerEffects(raw: unknown): LiquidLayerEffects {
  const def = createDefaultLiquidLayerEffects();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const obj = raw as Record<string, unknown>;
  const inhRaw =
    obj.inherited && typeof obj.inherited === 'object' && !Array.isArray(obj.inherited)
      ? (obj.inherited as Record<string, unknown>)
      : {};

  return {
    mode: isValidMode(obj.mode) ? obj.mode : def.mode,
    inherited: {
      colorMode: typeof inhRaw.colorMode === 'boolean' ? inhRaw.colorMode : def.inherited.colorMode,
      texture: typeof inhRaw.texture === 'boolean' ? inhRaw.texture : def.inherited.texture,
      grain: typeof inhRaw.grain === 'boolean' ? inhRaw.grain : def.inherited.grain,
      shade: typeof inhRaw.shade === 'boolean' ? inhRaw.shade : def.inherited.shade,
      liquidGlass:
        typeof inhRaw.liquidGlass === 'boolean' ? inhRaw.liquidGlass : def.inherited.liquidGlass,
    },
    intensity: numOr(obj.intensity, def.intensity, 0, 100),
    brightness: numOr(obj.brightness, def.brightness, 50, 160),
    contrast: numOr(obj.contrast, def.contrast, 50, 160),
    saturation: numOr(obj.saturation, def.saturation, 0, 200),
    hue: numOr(obj.hue, def.hue, -180, 180),
    opacity: numOr(obj.opacity, def.opacity, 15, 100),
    blur: numOr(obj.blur, def.blur, 0, 16),
    glow: numOr(obj.glow, def.glow, 0, 100),
    shadow: numOr(obj.shadow, def.shadow, 0, 100),
    ambientMatch: numOr(obj.ambientMatch, def.ambientMatch, 0, 100),
  };
}

export interface ResolvedLiquidEffectFlags {
  effects: LiquidLayerEffects;
  inheritActive: boolean;
  customActive: boolean;
  inheritColor: boolean;
  inheritTexture: boolean;
  inheritGrain: boolean;
  inheritShade: boolean;
  inheritLiquidGlass: boolean;
  strength: number;
}

export function resolveLiquidEffectFlags(raw?: LiquidLayerEffects | null): ResolvedLiquidEffectFlags {
  const effects = sanitizeLiquidLayerEffects(raw);
  const inheritActive = effects.mode === 'inherit' || effects.mode === 'combined';
  const customActive = effects.mode === 'custom' || effects.mode === 'combined';
  return {
    effects,
    inheritActive,
    customActive,
    inheritColor: inheritActive && effects.inherited.colorMode,
    inheritTexture: inheritActive && effects.inherited.texture,
    inheritGrain: inheritActive && effects.inherited.grain,
    inheritShade: inheritActive && effects.inherited.shade,
    inheritLiquidGlass: inheritActive && effects.inherited.liquidGlass,
    strength: customActive ? clamp(effects.intensity / 100, 0, 1) : 0,
  };
}

/**
 * Pure helper computing the deterministic Canvas 2D filter string for the 3D layer.
 * Uses multiplicative blending when both cover color adjustments and custom layer adjustments are active.
 */
export function buildLiquidLayerFilterString(
  resolved: ResolvedLiquidEffectFlags,
  photo: PhotoAdjustments,
  scaleFactor: number
): string {
  const { effects, inheritColor, customActive, strength } = resolved;
  let brightness = 100;
  let contrast = 100;
  let saturation = 100;
  let hue = 0;
  let blurPx = 0;
  const grayscale = inheritColor && Boolean(photo.grayscale);

  if (inheritColor) {
    brightness *= clamp(photo.brightness, 20, 220) / 100;
    contrast *= clamp(photo.contrast, 20, 220) / 100;
    saturation *= clamp(photo.saturation, 0, 250) / 100;
  }

  if (customActive && strength > 0) {
    const cb = 100 + (effects.brightness - 100) * strength;
    const cc = 100 + (effects.contrast - 100) * strength;
    const cs = 100 + (effects.saturation - 100) * strength;
    brightness *= cb / 100;
    contrast *= cc / 100;
    saturation *= cs / 100;
    hue = effects.hue * strength;
    blurPx = effects.blur * strength * Math.max(0.1, scaleFactor);
  }

  const parts: string[] = [];
  if (Math.abs(brightness - 100) >= 0.5) parts.push(`brightness(${Math.round(brightness)}%)`);
  if (Math.abs(contrast - 100) >= 0.5) parts.push(`contrast(${Math.round(contrast)}%)`);
  if (Math.abs(saturation - 100) >= 0.5) parts.push(`saturate(${Math.round(saturation)}%)`);
  if (Math.abs(hue) >= 0.5) parts.push(`hue-rotate(${Math.round(hue)}deg)`);
  if (grayscale) parts.push('grayscale(100%)');
  if (blurPx >= 0.15) parts.push(`blur(${blurPx.toFixed(1)}px)`);
  return parts.join(' ');
}

export function hasCustomLiquidEffectsModified(raw?: LiquidLayerEffects | null): boolean {
  const e = sanitizeLiquidLayerEffects(raw);
  return (
    e.intensity !== 100 ||
    e.brightness !== 100 ||
    e.contrast !== 100 ||
    e.saturation !== 100 ||
    e.hue !== 0 ||
    e.opacity !== 100 ||
    e.blur !== 0 ||
    e.glow !== 0 ||
    e.shadow !== 0 ||
    e.ambientMatch !== 0
  );
}

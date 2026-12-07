import {
  type LiquidArtSceneState,
  type LiquidLightPresetId,
  type LiquidSceneObject,
  LIGHT_PRESETS,
  cloneSceneObjects,
  sanitizeLiquidArtState,
  sanitizeSceneObject,
} from './liquidArt3d';

export const LIQUID3D_PRESETS_STORAGE_KEY = 'coverStudio_liquid3d_presets_v1';
export const MAX_SAVED_LIQUID3D_PRESETS = 32;

export interface Liquid3DUserPreset {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  lightPreset: LiquidLightPresetId;
  lightAngle: number;
  lightIntensity: number;
  envIntensity: number;
  wireframe: boolean;
  objects: LiquidSceneObject[];
}

function makePresetId(): string {
  return `l3p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizePresetName(raw: string, fallback = 'Моя композиция'): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  return (clean || fallback).slice(0, 48);
}

export function sanitizeLiquid3DPreset(raw: unknown): Liquid3DUserPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Liquid3DUserPreset>;
  if (!Array.isArray(r.objects) || r.objects.length === 0) return null;

  const objects = r.objects
    .slice(0, 20)
    .map((o, idx) => sanitizeSceneObject(o, idx));

  const lightPreset: LiquidLightPresetId =
    r.lightPreset && r.lightPreset in LIGHT_PRESETS ? r.lightPreset : 'studioNeon';

  const base = sanitizeLiquidArtState({
    lightPreset,
    lightAngle: r.lightAngle,
    lightIntensity: r.lightIntensity,
    envIntensity: r.envIntensity,
    wireframe: r.wireframe,
  });

  const now = Date.now();
  return {
    id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : makePresetId(),
    name: sanitizePresetName(typeof r.name === 'string' ? r.name : ''),
    createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : now,
    lightPreset: base.lightPreset,
    lightAngle: base.lightAngle,
    lightIntensity: base.lightIntensity,
    envIntensity: base.envIntensity,
    wireframe: base.wireframe,
    objects,
  };
}

export function parseLiquid3DPresetsJson(raw: string | null | undefined): Liquid3DUserPreset[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list: Liquid3DUserPreset[] = [];
    for (const item of parsed) {
      const clean = sanitizeLiquid3DPreset(item);
      if (clean) list.push(clean);
      if (list.length >= MAX_SAVED_LIQUID3D_PRESETS) break;
    }
    return list;
  } catch {
    return [];
  }
}

export function loadLiquid3DPresets(): Liquid3DUserPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    return parseLiquid3DPresetsJson(window.localStorage.getItem(LIQUID3D_PRESETS_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function persistLiquid3DPresets(presets: ReadonlyArray<Liquid3DUserPreset>): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(
      LIQUID3D_PRESETS_STORAGE_KEY,
      JSON.stringify(presets.slice(0, MAX_SAVED_LIQUID3D_PRESETS)),
    );
    return true;
  } catch {
    return false;
  }
}

export function createLiquid3DPreset(
  list: ReadonlyArray<Liquid3DUserPreset>,
  name: string,
  sceneState: LiquidArtSceneState,
  objects: ReadonlyArray<LiquidSceneObject>,
): { presets: Liquid3DUserPreset[]; created: Liquid3DUserPreset } {
  const now = Date.now();
  const created: Liquid3DUserPreset = {
    id: makePresetId(),
    name: sanitizePresetName(name, `Композиция ${list.length + 1}`),
    createdAt: now,
    updatedAt: now,
    lightPreset: sceneState.lightPreset,
    lightAngle: sceneState.lightAngle,
    lightIntensity: sceneState.lightIntensity,
    envIntensity: sceneState.envIntensity,
    wireframe: sceneState.wireframe,
    objects: cloneSceneObjects(objects),
  };
  return {
    created,
    presets: [created, ...list].slice(0, MAX_SAVED_LIQUID3D_PRESETS),
  };
}

export function renameLiquid3DPreset(
  list: ReadonlyArray<Liquid3DUserPreset>,
  id: string,
  nextName: string,
): Liquid3DUserPreset[] {
  const clean = sanitizePresetName(nextName);
  const now = Date.now();
  return list.map((p) => (p.id === id ? { ...p, name: clean, updatedAt: now } : p));
}

export function duplicateLiquid3DPreset(
  list: ReadonlyArray<Liquid3DUserPreset>,
  id: string,
): Liquid3DUserPreset[] {
  const src = list.find((p) => p.id === id);
  if (!src) return [...list];
  const now = Date.now();
  const baseName = src.name.replace(/\s*\(копия(?:\s+\d+)?\)$/i, '').trim() || src.name;
  const copy: Liquid3DUserPreset = {
    ...src,
    id: makePresetId(),
    name: sanitizePresetName(`${baseName} (копия)`),
    createdAt: now,
    updatedAt: now,
    objects: cloneSceneObjects(src.objects),
  };
  const idx = list.findIndex((p) => p.id === id);
  const next = [...list];
  next.splice(idx + 1, 0, copy);
  return next.slice(0, MAX_SAVED_LIQUID3D_PRESETS);
}

export function deleteLiquid3DPreset(
  list: ReadonlyArray<Liquid3DUserPreset>,
  id: string,
): Liquid3DUserPreset[] {
  return list.filter((p) => p.id !== id);
}

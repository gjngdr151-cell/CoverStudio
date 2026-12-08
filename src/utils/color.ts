import { LIVE_GRADIENT_DEFAULTS, CLASSIC_PALETTES } from './presets';
import type { CoverSettings, ReferenceGradientConfig } from '../types/studio';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

export function quintic(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function hexToRgb(hex: string): RgbColor {
  const clean = (hex || '#000000').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.padEnd(6, '0').slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { r: 128, g: 128, b: 128 };
  }
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

export function hexToTuple(hex: string): [number, number, number] {
  const { r, g, b } = hexToRgb(hex);
  return [r, g, b];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function adjustHexColor(hex: string, delta: number): string {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r + delta, g + delta, b + delta);
}

export function relativeLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function chooseTextTone(pixels: Uint8ClampedArray): 'light' | 'dark' {
  if (!pixels.length) return 'light';
  let lumSum = 0;
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 40) continue;
    lumSum += relativeLuminance(pixels[i], pixels[i + 1], pixels[i + 2]);
    count++;
  }
  if (!count) return 'light';
  const avgLum = lumSum / count;
  const whiteContrast = 1.05 / (avgLum + 0.05);
  const darkContrast = (avgLum + 0.05) / 0.05;
  return darkContrast > whiteContrast * 1.12 ? 'dark' : 'light';
}

export function colorEuclideanDistance(a: RgbColor, b: RgbColor): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function rgbSaturation(rgb: RgbColor): number {
  const max = Math.max(rgb.r, rgb.g, rgb.b) / 255;
  const min = Math.min(rgb.r, rgb.g, rgb.b) / 255;
  if (max === min) return 0;
  const l = (max + min) / 2;
  const d = max - min;
  return l > 0.5 ? d / (2 - max - min) : d / (max + min);
}

export function extractPaletteFromPixels(pixels: Uint8ClampedArray): [string, string, string] {
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 120) continue;
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const prev = buckets.get(key);
    if (prev) {
      prev.r += r;
      prev.g += g;
      prev.b += b;
      prev.count++;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  const candidates = Array.from(buckets.values()).map((b) => {
    const rgb = { r: b.r / b.count, g: b.g / b.count, b: b.b / b.count };
    const sat = rgbSaturation(rgb);
    return {
      rgb,
      count: b.count,
      sat,
      lum: relativeLuminance(rgb.r, rgb.g, rgb.b),
      score: b.count * (0.65 + sat * 1.6),
    };
  });

  if (!candidates.length) {
    return ['#6d4aff', '#eef2ff', '#111827'];
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked = [candidates[0]];

  for (const minDist of [95, 60, 32, 0]) {
    for (const c of candidates) {
      if (picked.length >= 3) break;
      if (picked.every((p) => colorEuclideanDistance(p.rgb, c.rgb) >= minDist)) {
        picked.push(c);
      }
    }
    if (picked.length >= 3) break;
  }

  while (picked.length < 3) {
    const base = picked[0].rgb;
    const factor = picked.length === 1 ? 1.25 : 0.35;
    picked.push({
      rgb: {
        r: Math.min(255, base.r * factor),
        g: Math.min(255, base.g * factor),
        b: Math.min(255, base.b * factor),
      },
      count: 1,
      sat: 0.2,
      lum: 0.5,
      score: 0,
    });
  }

  const accent = [...picked].sort((a, b) => b.sat - a.sat)[0];
  const rest = picked.filter((p) => p !== accent).sort((a, b) => b.lum - a.lum);
  const ordered = [accent, rest[0], rest[1]];
  return [
    rgbToHex(ordered[0].rgb.r, ordered[0].rgb.g, ordered[0].rgb.b),
    rgbToHex(ordered[1].rgb.r, ordered[1].rgb.g, ordered[1].rgb.b),
    rgbToHex(ordered[2].rgb.r, ordered[2].rgb.g, ordered[2].rgb.b),
  ];
}

export function extractPaletteFromImage(img: HTMLImageElement): [string, string, string] {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  try {
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return ['#6d4aff', '#eef2ff', '#111827'];
    ctx.drawImage(img, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    return extractPaletteFromPixels(data);
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const fieldBufferCache = new Map<
  number,
  { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; img: ImageData }
>();
const DEFAULT_FIELD_RES = 200;

function getFieldBuffer(res: number) {
  const existing = fieldBufferCache.get(res);
  if (existing) return existing;
  const canvas = document.createElement('canvas');
  canvas.width = res;
  canvas.height = res;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(res, res);
  const entry = { canvas, ctx, img };
  fieldBufferCache.set(res, entry);
  return entry;
}

export function renderLiveGradient(
  ctx: CanvasRenderingContext2D,
  config: ReferenceGradientConfig,
  seed = 23063,
  dims?: { width?: number; height?: number; fieldRes?: number }
): void {
  const style = config.style;
  if (style === 'classic') return;
  const def = LIVE_GRADIENT_DEFAULTS[style] || LIVE_GRADIENT_DEFAULTS.soft;
  const [r1, g1, b1] = hexToTuple(config.colors[0] || def[0]);
  const [r2, g2, b2] = hexToTuple(config.colors[1] || def[1]);
  const [r3, g3, b3] = hexToTuple(config.colors[2] || def[2]);

  const softness = 0.65 + clamp(config.softness / 100, 0.2, 1) * 0.52;
  const intensity = clamp(config.intensity / 100, 0.5, 1.5);
  const w = dims?.width ?? 1000;
  const h = dims?.height ?? 1000;
  const res = dims?.fieldRes ?? DEFAULT_FIELD_RES;
  const buf = getFieldBuffer(res);
  if (!buf) return;

  const data = buf.img.data;
  const rng = createSeededRng(seed);
  const step = 1 / (res - 1);

  for (let py = 0; py < res; py++) {
    const v = py * step;
    const cy = v - 0.5;
    for (let px = 0; px < res; px++) {
      const u = px * step;
      const cx = u - 0.5;
      const edgeDist = Math.min(u, 1 - u, v, 1 - v);
      const rim = Math.pow(clamp01(1 - edgeDist / 0.085), 2.4);
      let r = 0;
      let g = 0;
      let b = 0;

      if (style === 'ember') {
        const t = smoothstep(0.32, 0.98, v);
        r = r1 + (r2 - r1) * t;
        g = g1 + (g2 - g1) * t;
        b = b1 + (b2 - b1) * t;
        const d = Math.hypot((u - 0.5) * 1.15, (v - 0.05) * 1.45);
        const k = clamp01(Math.exp(-Math.pow(d / (0.37 * softness), 2.25)) * intensity);
        r += (r3 - r) * k;
        g += (g3 - g) * k;
        b += (b3 - b) * k;
        const glow = rim * (0.22 + 0.14 * v);
        r += (255 - r) * glow * 0.45;
        g += (210 - g) * glow * 0.45;
        b += (185 - b) * glow * 0.45;
      } else if (style === 'acidVortex') {
        const t = smoothstep(0, 1, u * 0.35 + v * 0.65);
        r = r1 * (1.03 - 0.14 * t);
        g = g1 * (1 - 0.05 * t);
        b = b1 + 10 * t;
        const dx = u - 0.59;
        const dy = v - 0.75;
        const cs = 0.788;
        const sn = 0.615;
        const rx = dx * cs + dy * sn;
        const ry = -dx * sn + dy * cs;
        const taper = 1 + clamp01(-ry * 1.05) * 0.68;
        const dOuter = Math.hypot((rx * taper) / (0.33 * softness), (ry + 0.05) / (0.48 * softness));
        const dInner = Math.hypot((rx * taper) / (0.18 * softness), (ry - 0.01) / (0.31 * softness));
        const mOuter = clamp01(Math.exp(-Math.pow(dOuter, 2.55)) * 0.98 * intensity);
        const mInner = clamp01(Math.exp(-Math.pow(dInner, 2.15)) * 0.98 * intensity);
        const mr2 = r2 * 0.62 + 18;
        const mg2 = g2 * 0.78 + 34;
        const mb2 = b2 * 0.72 + 12;
        r += (mr2 - r) * mOuter;
        g += (mg2 - g) * mOuter;
        b += (mb2 - b) * mOuter;
        r += (r3 - r) * mInner;
        g += (g3 - g) * mInner;
        b += (b3 - b) * mInner;
        r += (245 - r) * rim * 0.25;
        g += (255 - g) * rim * 0.25;
        b += (220 - b) * rim * 0.25;
      } else if (style === 'mintGlow') {
        r = r3;
        g = g3;
        b = b3;
        const ax = Math.abs(u - 0.5) / (0.56 * softness);
        const ay = Math.abs(v - 0.84) / (0.58 * softness);
        const p1 = Math.pow(Math.pow(ax, 2.6) + Math.pow(ay, 2.6), 1 / 2.6);
        const m1 = clamp01(Math.exp(-Math.pow(p1, 2.3)) * intensity);
        r += (r2 - r) * m1;
        g += (g2 - g) * m1;
        b += (b2 - b) * m1;
        const bx = Math.abs(u - 0.5) / (0.29 * softness);
        const by = Math.abs(v - 0.74) / (0.34 * softness);
        const p2 = Math.pow(Math.pow(bx, 2.8) + Math.pow(by, 2.8), 1 / 2.8);
        const m2 = clamp01(Math.exp(-Math.pow(p2, 2.2)) * 0.98 * intensity);
        r += (r1 - r) * m2;
        g += (g1 - g) * m2;
        b += (b1 - b) * m2;
        const topFade = clamp01(1 - smoothstep(0, 0.34, v));
        r += (r3 - r) * topFade * 0.65;
        g += (g3 - g) * topFade * 0.65;
        b += (b3 - b) * topFade * 0.65;
        r += (r1 * 0.7 + 70 - r) * rim * 0.22;
        g += (g1 * 0.9 + 25 - g) * rim * 0.22;
        b += (b1 * 0.7 + 55 - b) * rim * 0.22;
      } else if (style === 'liquid') {
        r = r1;
        g = g1;
        b = b1;
        const dA = Math.hypot((u - 0.27) / (0.28 * softness), (v - 0.3) / (0.29 * softness));
        const dB = Math.hypot((u - 0.74) / (0.28 * softness), (v - 0.7) / (0.29 * softness));
        const blob = clamp01((Math.exp(-dA * dA * 1.65) + Math.exp(-dB * dB * 1.65)) * 0.95 * intensity);
        r += (r2 - r) * blob;
        g += (g2 - g) * blob;
        b += (b2 - b) * blob;
        const diag = Math.abs(cx + cy) * 0.7071;
        const orth = (cx - cy) * 0.7071;
        const band = (0.042 + 0.44 * orth * orth) * (0.85 + 0.15 * softness);
        const bw = 0.08 * softness;
        const ridge = 1 - smoothstep(band - bw * 0.4, band + bw, diag);
        const c1 = Math.exp(-Math.pow(Math.hypot(u - 0.86, v - 0.16) / (0.26 * softness), 2.3));
        const c2 = Math.exp(-Math.pow(Math.hypot(u - 0.14, v - 0.84) / (0.26 * softness), 2.3));
        const mDark = clamp01(Math.max(ridge * 0.94, c1 * 0.96, c2 * 0.96) * intensity);
        const mTint = clamp01((1 - smoothstep(band, band + bw * 2.1, diag)) * (1 - mDark) * 0.82);
        r += (r1 - r) * mTint;
        g += (g1 - g) * mTint;
        b += (b1 - b) * mTint;
        r += (r3 - r) * mDark;
        g += (g3 - g) * mDark;
        b += (b3 - b) * mDark;
        r += (210 - r) * rim * 0.24;
        g += (242 - g) * rim * 0.24;
        b += (255 - b) * rim * 0.24;
      } else if (style === 'violetAura') {
        r = r1;
        g = g1;
        b = b1;
        const yBias = Math.abs(cy) * 0.22;
        r = Math.min(255, r + 24 * yBias);
        g = Math.min(255, g + 26 * yBias);
        b = Math.min(255, b + 16 * yBias);
        const ax = Math.abs(cx) / (0.43 * softness);
        const ay = Math.abs(v - 0.54) / (0.47 * softness);
        const p1 = Math.pow(Math.pow(ax, 2.4) + Math.pow(ay, 2.4), 1 / 2.4);
        const m1 = clamp01(Math.exp(-Math.pow(p1, 2.3)) * intensity);
        r += (r2 - r) * m1;
        g += (g2 - g) * m1;
        b += (b2 - b) * m1;
        const d2 = Math.hypot(cx / (0.22 * softness), (v - 0.56) / (0.3 * softness));
        const m2 = clamp01(Math.exp(-Math.pow(d2, 2.05)) * 0.98 * intensity);
        r += (r3 - r) * m2;
        g += (g3 - g) * m2;
        b += (b3 - b) * m2;
        r += (252 - r) * rim * 0.28;
        g += (208 - g) * rim * 0.28;
        b += (250 - b) * rim * 0.28;
      } else if (style === 'solarSlash') {
        const d = (cx + cy) * 0.7071;
        const ad = Math.abs(d);
        const od = Math.abs((cx - cy) * 0.7071);
        r = r2;
        g = g2;
        b = b2;
        const wRing = Math.exp(-Math.pow(Math.abs(ad - 0.23) / (0.105 * softness), 2.1));
        const outerFade = smoothstep(0.47, 0.68, ad);
        const mDark = clamp01(Math.max(wRing * 0.96, outerFade * 0.96));
        r += (r3 - r) * mDark;
        g += (g3 - g) * mDark;
        b += (b3 - b) * mDark;
        const mid = Math.exp(-Math.pow(Math.abs(ad - 0.37) / (0.095 * softness), 2));
        r += (r2 - r) * mid * 0.95;
        g += (g2 - g) * mid * 0.95;
        b += (b2 - b) * mid * 0.95;
        const core = Math.hypot(od / (0.39 * softness), ad / (0.31 * softness));
        const mCore = clamp01(Math.exp(-Math.pow(core, 2.7)) * 1.06 * intensity);
        r += (r1 - r) * mCore;
        g += (g1 - g) * mCore;
        b += (b1 - b) * mCore;
        const beam1 = Math.exp(-Math.pow(ad / (0.105 * softness), 1.9)) * Math.exp(-Math.pow(od / 0.62, 2.2));
        const beam2 = Math.exp(-Math.pow(ad / (0.044 * softness), 1.8)) * Math.exp(-Math.pow(od / 0.56, 2.2));
        r += (255 - r) * clamp01(beam1 * 0.55);
        g += (178 - g) * clamp01(beam1 * 0.55);
        b += (62 - b) * clamp01(beam1 * 0.36);
        r += (255 - r) * clamp01(beam2 * 0.94);
        g += (245 - g) * clamp01(beam2 * 0.94);
        b += (216 - b) * clamp01(beam2 * 0.85);
        r += (195 - r) * rim * 0.24;
        g += (230 - g) * rim * 0.24;
        b += (255 - b) * rim * 0.24;
      } else if (style === 'neonSunset') {
        const ax = Math.abs(cx);
        const ay = Math.abs(cy);
        const band = 0.08 + 0.145 * Math.exp(-Math.pow(ax / 0.26, 2));
        r = r3;
        g = g3;
        b = b3;
        const peak = band + 0.11;
        const m2 = clamp01(Math.exp(-Math.pow(Math.abs(ay - peak) / (0.115 * softness), 1.9)) * (0.84 + 0.16 * (1 - ax)) * intensity);
        r += (r2 - r) * m2;
        g += (g2 - g) * m2;
        b += (b2 - b) * m2;
        const outer = smoothstep(band + 0.11, 0.44, ay);
        const centerFade = Math.exp(-Math.pow(ax / 0.46, 2.2));
        const m1 = clamp01(outer * (0.52 + 0.48 * centerFade) * intensity);
        r += (r1 - r) * m1;
        g += (g1 - g) * m1;
        b += (b1 - b) * m1;
        const slit = 1 - smoothstep(band - 0.05 * softness, band + 0.065 * softness, ay);
        r += (r3 - r) * slit * 0.98;
        g += (g3 - g) * slit * 0.98;
        b += (b3 - b) * slit * 0.98;
        r += (245 - r) * rim * 0.22;
        g += (200 - g) * rim * 0.22;
        b += (230 - b) * rim * 0.22;
      } else if (style === 'emeraldHourglass') {
        const ay = Math.abs(cy);
        const ax = Math.abs(cx);
        r = r3;
        g = g3;
        b = b3;
        const wCurve = (0.11 + 0.22 * Math.pow(ax / 0.5, 1.55)) * (0.88 + 0.16 * softness);
        const m2 = clamp01(Math.exp(-Math.pow(ay / (wCurve * 1.45), 2.1)) * intensity);
        const m1 = clamp01(Math.exp(-Math.pow(ay / wCurve, 2.05)) * (0.58 + 0.42 * smoothstep(0, 0.42, ax)) * intensity);
        r += (r2 - r) * m2;
        g += (g2 - g) * m2;
        b += (b2 - b) * m2;
        r += (r1 - r) * m1;
        g += (g1 - g) * m1;
        b += (b1 - b) * m1;
        const cTop = Math.exp(-Math.pow(Math.hypot(cx / 0.42, (v - 0.08) / (0.28 * softness)), 2.2));
        const cBot = Math.exp(-Math.pow(Math.hypot(cx / 0.42, (v - 0.92) / (0.28 * softness)), 2.2));
        const mMask = clamp01(Math.max(cTop, cBot) * 0.96);
        r += (r3 - r) * mMask;
        g += (g3 - g) * mMask;
        b += (b3 - b) * mMask;
        r += (185 - r) * rim * 0.24;
        g += (235 - g) * rim * 0.24;
        b += (180 - b) * rim * 0.24;
      } else if (style === 'soft') {
        const ax = Math.abs(cx);
        r = r3;
        g = g3;
        b = b3;
        const sideTint = smoothstep(0.16, 0.5, ax) * 0.28;
        r += (170 - r) * sideTint;
        g += (188 - g) * sideTint;
        b += (255 - b) * sideTint;
        const d = Math.hypot(cx * 0.88, (v - 0.14) * 1.02);
        const ring = clamp01(Math.exp(-Math.pow(Math.abs(d - 0.58) / (0.21 * softness), 2.1)) * 1.08);
        r += (r2 - r) * ring;
        g += (g2 - g) * ring;
        b += (b2 - b) * ring;
        const orb = clamp01(Math.exp(-Math.pow(d / (0.42 * softness), 2.35)) * 1.04 * intensity);
        r += (r1 - r) * orb;
        g += (g1 - g) * orb;
        b += (b1 - b) * orb;
        const topGlow = clamp01((1 - smoothstep(0, 0.22, v)) * Math.exp(-Math.pow(ax / 0.56, 2.2)));
        r += (r1 - r) * topGlow * 0.85;
        g += (g1 - g) * topGlow * 0.85;
        b += (b1 - b) * topGlow * 0.85;
        r += (245 - r) * rim * 0.24;
        g += (242 - g) * rim * 0.24;
        b += (255 - b) * rim * 0.24;
      } else if (style === 'purpleAbyss') {
        const t = smoothstep(0.28, 0.88, v);
        r = r2 + (r3 - r2) * t;
        g = g2 + (g3 - g2) * t;
        b = b2 + (b3 - b2) * t;
        const dBot = Math.hypot((u - 0.5) * 0.96, (v - 0.86) * 1.25);
        const mBot = clamp01(Math.exp(-Math.pow(dBot / (0.5 * softness), 2.15)) * 0.98 * intensity);
        r += (r3 - r) * mBot;
        g += (g3 - g) * mBot;
        b += (b3 - b) * mBot;
        const dTop = Math.hypot((u - 0.5) * 1.05, (v - 0.08) * 1.55);
        const mTop = clamp01(Math.exp(-Math.pow(dTop / (0.4 * softness), 2.05)) * 1.02 * intensity);
        r += (r1 - r) * mTop;
        g += (g1 - g) * mTop;
        b += (b1 - b) * mTop;
        const glow = rim * (0.28 + 0.16 * v);
        r += (232 - r) * glow;
        g += (186 - g) * glow;
        b += (242 - b) * glow;
      } else if (style === 'bluePulse') {
        r = r3;
        g = g3;
        b = b3;
        const dx2 = Math.max(0, Math.abs(cx) - 0.21);
        const d2 = Math.hypot(dx2, cy * 1.08);
        const m2 = clamp01(Math.exp(-Math.pow(d2 / (0.37 * softness), 2.1)) * intensity);
        r += (r2 - r) * m2;
        g += (g2 - g) * m2;
        b += (b2 - b) * m2;
        const dx1 = Math.max(0, Math.abs(cx) - 0.19);
        const d1 = Math.hypot(dx1, cy * 1.22);
        const m1 = clamp01(Math.exp(-Math.pow(d1 / (0.19 * softness), 2.15)) * 1.04 * intensity);
        r += (r1 - r) * m1;
        g += (g1 - g) * m1;
        b += (b1 - b) * m1;
        const mWhite = clamp01(Math.exp(-Math.pow(d1 / (0.105 * softness), 2)) * 0.45);
        r += (220 - r) * mWhite;
        g += (242 - g) * mWhite;
        b += (255 - b) * mWhite;
        r += (175 - r) * rim * 0.26;
        g += (210 - g) * rim * 0.26;
        b += (255 - b) * rim * 0.26;
      } else if (style === 'rubyStar') {
        r = r3;
        g = g3;
        b = b3;
        const ax = Math.abs(cx);
        const ay = Math.abs(cy);
        const star = Math.pow(Math.pow(ax, 1.36) + Math.pow(ay, 1.36), 1 / 1.36);
        const ring1 = clamp01(Math.exp(-Math.pow(Math.abs(star - 0.29) / (0.145 * softness), 2)) * intensity);
        const ring2 = clamp01(Math.exp(-Math.pow(Math.abs(star - 0.29) / (0.068 * softness), 2)) * 0.62 * intensity);
        r += (r1 - r) * ring1;
        g += (g1 - g) * ring1;
        b += (b1 - b) * ring1;
        r += (r2 - r) * ring2;
        g += (g2 - g) * ring2;
        b += (b2 - b) * ring2;
        const core = clamp01(Math.exp(-Math.pow(Math.hypot(cx, cy) / (0.155 * softness), 2.2)) * 0.98);
        r += (r3 - r) * core;
        g += (g3 - g) * core;
        b += (b3 - b) * core;
        r += (235 - r) * rim * 0.28;
        g += (165 - g) * rim * 0.28;
        b += (180 - b) * rim * 0.28;
      }

      const dither = (rng() - 0.5) * 1.4;
      const idx = (py * res + px) * 4;
      data[idx] = r + dither < 0 ? 0 : r + dither > 255 ? 255 : (r + dither) | 0;
      data[idx + 1] = g + dither < 0 ? 0 : g + dither > 255 ? 255 : (g + dither) | 0;
      data[idx + 2] = b + dither < 0 ? 0 : b + dither > 255 ? 255 : (b + dither) | 0;
      data[idx + 3] = 255;
    }
  }

  buf.ctx.putImageData(buf.img, 0, 0);
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(buf.canvas, 0, 0, w, h);
  ctx.restore();
}

export function drawClassicGradient(
  ctx: CanvasRenderingContext2D,
  settings: CoverSettings,
  seed: number,
  paletteIdx?: number | null,
  customPalette?: [string, string, string] | null
): number {
  const rng = createSeededRng(seed);
  const palettes = CLASSIC_PALETTES[settings.paletteMood] || CLASSIC_PALETTES.natural;
  const idx =
    typeof paletteIdx === 'number' && paletteIdx >= 0 && paletteIdx < palettes.length
      ? paletteIdx
      : Math.floor(rng() * palettes.length);
  const pal = customPalette || palettes[idx];

  ctx.save();
  ctx.fillStyle = '#070709';
  ctx.fillRect(0, 0, 1000, 1000);

  const fewBlobs = settings.colorBlobAmount === 'few';
  const moreGrad = settings.gradientAmount !== 'less';
  const count = fewBlobs ? 3 + Math.floor(rng() * 2) : 7 + Math.floor(rng() * 4);

  const posMap: Record<string, [number, number][] | undefined> = {
    corners: [
      [210, 210],
      [790, 210],
      [210, 790],
      [790, 790],
      [350, 350],
      [650, 650],
      [350, 650],
      [650, 350],
      [500, 180],
      [500, 820],
    ],
    diagonal: [
      [180, 180],
      [390, 390],
      [610, 610],
      [820, 820],
      [180, 820],
      [390, 610],
      [610, 390],
      [820, 180],
      [500, 250],
      [500, 750],
    ],
    center: [
      [330, 330],
      [670, 330],
      [330, 670],
      [670, 670],
      [500, 250],
      [500, 750],
      [250, 500],
      [750, 500],
      [500, 500],
      [700, 700],
    ],
    edges: [
      [500, 140],
      [860, 330],
      [860, 670],
      [500, 860],
      [140, 670],
      [140, 330],
      [330, 140],
      [670, 140],
      [330, 860],
      [670, 860],
    ],
  };

  const anchors = posMap[settings.gradientPosition];
  ctx.globalCompositeOperation = 'screen';

  for (let i = 0; i < count; i++) {
    const anchor = anchors ? anchors[i % anchors.length] : null;
    const x = anchor ? anchor[0] + (rng() - 0.5) * 150 : 180 + rng() * 640;
    const y = anchor ? anchor[1] + (rng() - 0.5) * 150 : 180 + rng() * 640;
    const sizeMul =
      settings.blobSize === 'small'
        ? 0.68
        : settings.blobSize === 'medium'
          ? 0.84
          : settings.blobSize === 'mixed'
            ? i % 2
              ? 0.72
              : 1.12
            : 1;
    const radius = (fewBlobs ? 340 + rng() * 320 : moreGrad ? 300 + rng() * 420 : 260 + rng() * 300) * sizeMul;
    const color = pal[i % pal.length];
    const glowMul = clamp(settings.glowIntensity / 100, 0.35, 1.35);
    const alphaHex = Math.min(255, Math.round((moreGrad ? 187 : 136) * glowMul))
      .toString(16)
      .padStart(2, '0');

    const grad = ctx.createRadialGradient(x, y, 10, x, y, radius);
    grad.addColorStop(0, color);
    grad.addColorStop(0.55, color + alphaHex);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return idx;
}

export function generateGradientImage(options: {
  settings: CoverSettings;
  referenceConfig: ReferenceGradientConfig | null;
  seed?: number;
  paletteIndex?: number | null;
  customPalette?: [string, string, string] | null;
}): Promise<{ img: HTMLImageElement; seed: number; paletteIndex: number | null }> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 1000;
    let seed = 0;
    let paletteIndex: number | null = null;
    let dataUrl = '';
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas недоступен'));
        return;
      }

      seed = Number.isFinite(options.seed)
        ? (options.seed as number)
        : Math.floor(Math.random() * 2147483646) + 1;

      paletteIndex = options.paletteIndex ?? null;
      if (options.referenceConfig && options.referenceConfig.style !== 'classic') {
        renderLiveGradient(ctx, options.referenceConfig, seed);
      } else {
        paletteIndex = drawClassicGradient(
          ctx,
          options.settings,
          seed,
          options.paletteIndex,
          options.customPalette
        );
      }

      dataUrl = canvas.toDataURL('image/png');
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Не удалось создать изображение градиента'));
      return;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }

    const img = new Image();
    img.onload = () => resolve({ img, seed, paletteIndex });
    img.onerror = () => reject(new Error('Не удалось создать изображение градиента'));
    img.src = dataUrl;
  });
}

export function resolveFontFamily(fontChoice: CoverSettings['fontChoice'], customFamily: string | null): string {
  switch (fontChoice) {
    case 'jakarta':
      return '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    case 'apple':
      return '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", sans-serif';
    case 'helvetica':
      return '"Helvetica Neue", Helvetica, Arial, sans-serif';
    case 'playfair':
      return '"Playfair Display", Georgia, serif';
    case 'oswald':
      return '"Oswald", "Arial Narrow", sans-serif';
    case 'mono':
      return '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
    case 'custom':
      return customFamily
        ? `"${customFamily}", "Plus Jakarta Sans", sans-serif`
        : '"Plus Jakarta Sans", sans-serif';
    default:
      return '"Plus Jakarta Sans", sans-serif';
  }
}

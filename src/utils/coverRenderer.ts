import type { CoverItem, CoverSettings, ExportOptions } from '../types/studio';
import {
  chooseTextTone,
  clamp,
  hexToRgb,
  quintic,
  resolveFontFamily,
  roundedRectPath,
  smoothstep,
} from './color';
import {
  buildLiquidLayerFilterString,
  resolveLiquidEffectFlags,
} from './liquidLayerEffects';
import { drawCoverStudioWave } from './coverWaveLogo';

export function applyLiquidGlassRefraction(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cornerRadius: number,
  isRounded: boolean,
  edgeStrength: number,
  waveStrength: number
): void {
  if (edgeStrength <= 0 && waveStrength <= 0) return;
  const srcData = ctx.getImageData(0, 0, w, h);
  const dstData = ctx.createImageData(w, h);
  const src = srcData.data;
  const dst = dstData.data;

  const cx = w * 0.5;
  const cy = h * 0.5;
  const minDim = Math.min(w, h);
  const r = isRounded ? cornerRadius : 0;
  const bx = cx - r;
  const by = cy - r;
  const band = minDim * 0.22;
  const edgeNorm = edgeStrength / 100;
  const waveNorm = waveStrength / 100;
  const dispScale = minDim * 0.088 * edgeNorm;
  const chromaScale = minDim * 0.01 * edgeNorm;
  const waveAmp = minDim * 0.014 * waveNorm;
  const waveFreqA = 8.5 / minDim;
  const waveFreqB = 3 / minDim;

  for (let y = 0; y < h; y++) {
    const dy = y - cy;
    const ay = Math.abs(dy) - by;
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const ax = Math.abs(dx) - bx;
      const idx = (y * w + x) * 4;
      const qx = Math.max(ax, 0);
      const qy = Math.max(ay, 0);
      const outDist = Math.sqrt(qx * qx + qy * qy);
      const inDist = Math.min(Math.max(ax, ay), 0);
      const sdf = outDist + inDist - r;

      let nx = 0;
      let ny = 0;
      if (outDist > 0.001) {
        nx = (dx >= 0 ? 1 : -1) * (qx / outDist);
        ny = (dy >= 0 ? 1 : -1) * (qy / outDist);
      } else {
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        nx = dx / len;
        ny = dy / len;
      }

      const depth = Math.max(0, -sdf);
      const t = depth < band ? quintic(1 - depth / band) : 0;

      if (t <= 5e-4) {
        dst[idx] = src[idx];
        dst[idx + 1] = src[idx + 1];
        dst[idx + 2] = src[idx + 2];
        dst[idx + 3] = src[idx + 3];
        continue;
      }

      const disp = t * t * dispScale;
      const chroma = t * chromaScale;
      const wx = Math.sin(y * waveFreqA + x * waveFreqB) * waveAmp * t;
      const wy = Math.cos(x * waveFreqA - y * waveFreqB) * waveAmp * t;

      const sx = x - nx * disp + wx;
      const sy = y - ny * disp + wy;

      const rx = clamp(Math.round(sx - nx * chroma), 0, w - 1);
      const ry = clamp(Math.round(sy - ny * chroma), 0, h - 1);
      const gx = clamp(Math.round(sx), 0, w - 1);
      const gy = clamp(Math.round(sy), 0, h - 1);
      const bxCoord = clamp(Math.round(sx + nx * chroma), 0, w - 1);
      const byCoord = clamp(Math.round(sy + ny * chroma), 0, h - 1);

      const ri = (ry * w + rx) * 4;
      const gi = (gy * w + gx) * 4;
      const bi = (byCoord * w + bxCoord) * 4;
      const sheen = Math.pow(t, 2.4) * 32 * edgeNorm;

      dst[idx] = Math.min(255, src[ri] + sheen);
      dst[idx + 1] = Math.min(255, src[gi + 1] + sheen);
      dst[idx + 2] = Math.min(255, src[bi + 2] + sheen);
      dst[idx + 3] = src[gi + 3];
    }
  }

  ctx.putImageData(dstData, 0, 0);
}

const EFFECT_STRIP_HEIGHT = 256;
export const GRAIN_REF_WIDTH = 640;
export const LIQUID_GLASS_PREVIEW_MAX_WIDTH = 520;
export const LIQUID_GLASS_EXPORT_MAX_PIXELS = 2_250_000;

export function resolveLiquidGlassDims(
  w: number,
  h: number,
  baseWidth: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(w));
  const safeH = Math.max(1, Math.round(h));
  if (baseWidth <= 640) {
    const gw = Math.min(safeW, LIQUID_GLASS_PREVIEW_MAX_WIDTH);
    const gh = gw === safeW ? safeH : Math.max(1, Math.round((gw * safeH) / safeW));
    return { width: gw, height: gh };
  }
  const pixels = safeW * safeH;
  if (pixels <= LIQUID_GLASS_EXPORT_MAX_PIXELS) {
    return { width: safeW, height: safeH };
  }
  const scale = Math.sqrt(LIQUID_GLASS_EXPORT_MAX_PIXELS / pixels);
  let gw = Math.max(1, Math.min(safeW, Math.round(safeW * scale)));
  let gh = Math.max(1, Math.min(safeH, Math.round(safeH * scale)));
  while (gw * gh > LIQUID_GLASS_EXPORT_MAX_PIXELS && (gw > 1 || gh > 1)) {
    if (gw >= gh && gw > 1) gw -= 1;
    else if (gh > 1) gh -= 1;
  }
  return { width: gw, height: gh };
}

export function computeLiquidGlassEdgeMaskAlpha(
  x: number,
  y: number,
  w: number,
  h: number,
  cornerRadius: number,
  isRounded: boolean
): number {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const minDim = Math.min(w, h);
  const r = isRounded ? cornerRadius : 0;
  const bx = cx - r;
  const by = cy - r;
  const band = minDim * 0.22;
  if (band <= 0) return 0;

  const dx = x - cx;
  const dy = y - cy;
  const ax = Math.abs(dx) - bx;
  const ay = Math.abs(dy) - by;
  const qx = Math.max(ax, 0);
  const qy = Math.max(ay, 0);
  const outDist = Math.sqrt(qx * qx + qy * qy);
  const inDist = Math.min(Math.max(ax, ay), 0);
  const sdf = outDist + inDist - r;
  const depth = Math.max(0, -sdf);
  if (depth >= band) return 0;

  const u = (band - depth) / band;
  const uMin = Math.min(0.05, 1 / Math.max(1, band));
  return u <= uMin ? 0 : smoothstep(uMin, 0.22, u);
}

function applyLiquidGlassEdgeAlphaMask(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cornerRadius: number,
  isRounded: boolean
): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const minDim = Math.min(w, h);
  const r = isRounded ? cornerRadius : 0;
  const bx = cx - r;
  const by = cy - r;
  const band = minDim * 0.22;
  const uMin = Math.min(0.05, 1 / Math.max(1, band));

  for (let y0 = 0; y0 < h; y0 += EFFECT_STRIP_HEIGHT) {
    const stripH = Math.min(EFFECT_STRIP_HEIGHT, h - y0);
    const imgData = ctx.getImageData(0, y0, w, stripH);
    const data = imgData.data;
    for (let sy = 0; sy < stripH; sy++) {
      const y = y0 + sy;
      const dy = y - cy;
      const ay = Math.abs(dy) - by;
      const qy = Math.max(ay, 0);
      const qy2 = qy * qy;
      const rowOff = sy * w * 4;
      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const ax = Math.abs(dx) - bx;
        const qx = Math.max(ax, 0);
        const outDist = Math.sqrt(qx * qx + qy2);
        const inDist = Math.min(Math.max(ax, ay), 0);
        const sdf = outDist + inDist - r;
        const depth = Math.max(0, -sdf);
        const idx = rowOff + x * 4 + 3;
        if (depth >= band) {
          data[idx] = 0;
          continue;
        }
        const u = (band - depth) / band;
        if (u <= uMin) {
          data[idx] = 0;
        } else if (u < 0.22) {
          const m = smoothstep(uMin, 0.22, u);
          data[idx] = Math.round(data[idx] * m);
        }
      }
    }
    ctx.putImageData(imgData, 0, y0);
  }
}

export function applyDuotoneToBuffer(
  data: Uint8ClampedArray,
  darkHex: string,
  lightHex: string
): void {
  const dark = hexToRgb(darkHex);
  const light = hexToRgb(lightHex);
  const dr = dark.r;
  const dg = dark.g;
  const db = dark.b;
  const sr = light.r - dr;
  const sg = light.g - dg;
  const sb = light.b - db;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
    data[i] = Math.round(dr + sr * lum);
    data[i + 1] = Math.round(dg + sg * lum);
    data[i + 2] = Math.round(db + sb * lum);
  }
}

function applyDuotone(ctx: CanvasRenderingContext2D, w: number, h: number, darkHex: string, lightHex: string): void {
  for (let y0 = 0; y0 < h; y0 += EFFECT_STRIP_HEIGHT) {
    const stripH = Math.min(EFFECT_STRIP_HEIGHT, h - y0);
    const imgData = ctx.getImageData(0, y0, w, stripH);
    applyDuotoneToBuffer(imgData.data, darkHex, lightHex);
    ctx.putImageData(imgData, 0, y0);
  }
}

function sampleAmbientRgb(ctx: CanvasRenderingContext2D, w: number, h: number): { r: number; g: number; b: number } {
  const sampleSize = 12;
  const tmp = document.createElement('canvas');
  try {
    tmp.width = sampleSize;
    tmp.height = sampleSize;
    const tCtx = tmp.getContext('2d', { willReadFrequently: true });
    if (!tCtx) {
      return { r: 210, g: 220, b: 245 };
    }
    tCtx.drawImage(ctx.canvas, 0, 0, w, h, 0, 0, sampleSize, sampleSize);
    const data = tCtx.getImageData(0, 0, sampleSize, sampleSize).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 32) continue;
      rSum += data[i];
      gSum += data[i + 1];
      bSum += data[i + 2];
      count++;
    }
    if (!count) return { r: 210, g: 220, b: 245 };
    return {
      r: Math.round(rSum / count),
      g: Math.round(gSum / count),
      b: Math.round(bSum / count),
    };
  } finally {
    tmp.width = 0;
    tmp.height = 0;
  }
}

export function grainLatticeSample(gx: number, gy: number, seed: number): number {
  let h =
    (Math.imul(gx | 0, 374761393) +
      Math.imul(gy | 0, 668265263) +
      Math.imul(seed | 0, 1442695041)) |
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296 - 0.5;
}

export function computeGrainRefDims(w: number, h: number): { refW: number; refH: number } {
  const refW = GRAIN_REF_WIDTH;
  const refH = Math.max(1, Math.round((refW * h) / Math.max(1, w)));
  return { refW, refH };
}

export function applyFilmGrainStrip(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  yStart: number,
  stripH: number,
  amount: number
): void {
  if (amount <= 0 || w <= 0 || h <= 0 || stripH <= 0) return;
  const amp = (amount / 100) * 55;
  const seed = (305419896 + amount * 997) | 0;
  const { refW, refH } = computeGrainRefDims(w, h);
  const scaleX = refW / w;
  const scaleY = refH / h;
  const gain = 2 / 3;

  const vFirst = (yStart + 0.5) * scaleY - 0.5;
  const vLast = (yStart + stripH - 0.5) * scaleY - 0.5;
  const gyMin = clamp(Math.floor(vFirst), 0, refH - 1);
  const gyMax = clamp(Math.floor(vLast) + 1, 0, refH - 1);
  const cachedRows = gyMax - gyMin + 1;

  let lattice: Float32Array | null = new Float32Array(cachedRows * refW);
  let xGx0: Int32Array | null = new Int32Array(w);
  let xGx1: Int32Array | null = new Int32Array(w);
  let xFx: Float32Array | null = new Float32Array(w);
  let xW2: Float32Array | null = new Float32Array(w);
  try {
    for (let ry = 0; ry < cachedRows; ry++) {
      const gy = gyMin + ry;
      const rowOff = ry * refW;
      for (let gx = 0; gx < refW; gx++) {
        lattice[rowOff + gx] = grainLatticeSample(gx, gy, seed);
      }
    }
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) * scaleX - 0.5;
      const flX = Math.floor(u);
      const gx0 = clamp(flX, 0, refW - 1);
      const gx1 = clamp(flX + 1, 0, refW - 1);
      const fx = gx0 === gx1 ? 0 : clamp(u - flX, 0, 1);
      const wx0 = 1 - fx;
      xGx0[x] = gx0;
      xGx1[x] = gx1;
      xFx[x] = fx;
      xW2[x] = wx0 * wx0 + fx * fx;
    }

    for (let sy = 0; sy < stripH; sy++) {
      const y = yStart + sy;
      const v = (y + 0.5) * scaleY - 0.5;
      const flY = Math.floor(v);
      const gy0 = clamp(flY, 0, refH - 1);
      const gy1 = clamp(flY + 1, 0, refH - 1);
      const fy = gy0 === gy1 ? 0 : clamp(v - flY, 0, 1);
      const wy0 = 1 - fy;
      const wy2 = wy0 * wy0 + fy * fy;
      const row0 = (gy0 - gyMin) * refW;
      const row1 = (gy1 - gyMin) * refW;
      const pxRowOff = sy * w * 4;

      for (let x = 0; x < w; x++) {
        const gx0 = xGx0[x];
        const gx1 = xGx1[x];
        const fx = xFx[x];
        const wx0 = 1 - fx;
        const n00 = lattice[row0 + gx0];
        const n10 = lattice[row0 + gx1];
        const n01 = lattice[row1 + gx0];
        const n11 = lattice[row1 + gx1];
        const raw = (n00 * wx0 + n10 * fx) * wy0 + (n01 * wx0 + n11 * fx) * fy;
        const wNorm = Math.sqrt(xW2[x] * wy2);
        const delta = clamp((raw / wNorm) * gain, -0.5, 0.5) * amp;
        const i = pxRowOff + x * 4;
        data[i] = clamp(data[i] + delta, 0, 255);
        data[i + 1] = clamp(data[i + 1] + delta, 0, 255);
        data[i + 2] = clamp(data[i + 2] + delta, 0, 255);
      }
    }
  } finally {
    lattice = null;
    xGx0 = null;
    xGx1 = null;
    xFx = null;
    xW2 = null;
  }
}

function applyFilmGrain(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number): void {
  if (amount <= 0) return;
  for (let y0 = 0; y0 < h; y0 += EFFECT_STRIP_HEIGHT) {
    const stripH = Math.min(EFFECT_STRIP_HEIGHT, h - y0);
    const imgData = ctx.getImageData(0, y0, w, stripH);
    applyFilmGrainStrip(imgData.data, w, h, y0, stripH, amount);
    ctx.putImageData(imgData, 0, y0);
  }
}

export interface FilmScratchSpec {
  points: { x: number; y: number }[];
  width: number;
  alpha: number;
  dark: boolean;
  dashed: boolean;
  dashOn: number;
  dashOff: number;
  kind: 'vertical' | 'diagonal';
}

export interface FilmDustSpec {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  alpha: number;
  dark: boolean;
}

export interface FilmFiberSpec {
  x0: number;
  y0: number;
  cx1: number;
  cy1: number;
  cx2: number;
  cy2: number;
  x1: number;
  y1: number;
  width: number;
  alpha: number;
  dark: boolean;
}

export interface FilmScuffSpec {
  x: number;
  y: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  width: number;
  alpha: number;
  dark: boolean;
}

export interface FilmPatchSpec {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  dark: boolean;
}

export interface FilmLeakSpec {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  warm: boolean;
}

export interface AnalogFilmPlan {
  seed: number;
  vignetteOffsetX: number;
  vignetteOffsetY: number;
  vignetteMidAlpha: number;
  vignetteEdgeAlpha: number;
  leaks: FilmLeakSpec[];
  patches: FilmPatchSpec[];
  scuffs: FilmScuffSpec[];
  scratches: FilmScratchSpec[];
  dust: FilmDustSpec[];
  fibers: FilmFiberSpec[];
}

export function resolveFilmTextureSeed(itemId: string | null | undefined, classicSeed?: number | null): number {
  let h = 2166136261 >>> 0;
  const key = typeof itemId === 'string' && itemId.length > 0 ? itemId : '';
  if (key) {
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
  } else if (typeof classicSeed === 'number' && Number.isFinite(classicSeed)) {
    h ^= Math.floor(classicSeed) >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
  } else {
    h = 0x51f15e3d;
  }
  return (h || 0x51f15e3d) >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildAnalogFilmPlan(seed: number): AnalogFilmPlan {
  const rand = createMulberry32(seed);
  const range = (min: number, max: number) => min + rand() * (max - min);

  // 1. Soft vignette parameters
  const vignetteOffsetX = range(-0.025, 0.025);
  const vignetteOffsetY = range(-0.025, 0.025);
  const vignetteMidAlpha = range(0.06, 0.085);
  const vignetteEdgeAlpha = range(0.22, 0.28);

  // 2. Subtle analog edge light leaks (2 soft, low-alpha edge glows)
  const leakAnchors: [number, number][] = [
    [range(-0.06, 0.14), range(0.08, 0.88)],
    [range(0.86, 1.06), range(0.12, 0.92)],
    [range(0.1, 0.9), range(-0.06, 0.12)],
    [range(0.1, 0.9), range(0.88, 1.06)],
  ];
  const primaryIdx = Math.floor(rand() * leakAnchors.length);
  const secondaryIdx = (primaryIdx + 1 + Math.floor(rand() * (leakAnchors.length - 1))) % leakAnchors.length;
  const leaks: FilmLeakSpec[] = [
    {
      x: leakAnchors[primaryIdx][0],
      y: leakAnchors[primaryIdx][1],
      radius: range(0.32, 0.46),
      alpha: range(0.048, 0.072),
      warm: true,
    },
    {
      x: leakAnchors[secondaryIdx][0],
      y: leakAnchors[secondaryIdx][1],
      radius: range(0.24, 0.36),
      alpha: range(0.028, 0.046),
      warm: rand() > 0.45,
    },
  ];

  // 3. Broad faint surface unevenness / aging patches
  const patchCount = 7;
  const patches: FilmPatchSpec[] = [];
  for (let i = 0; i < patchCount; i++) {
    patches.push({
      x: range(0.05, 0.95),
      y: range(0.05, 0.95),
      radius: range(0.1, 0.23),
      alpha: range(0.024, 0.048),
      dark: i % 2 === 1,
    });
  }

  // 4. Small wear marks / scuffs biased slightly toward margins
  const scuffCount = 12;
  const scuffs: FilmScuffSpec[] = [];
  for (let i = 0; i < scuffCount; i++) {
    const nearEdge = rand() < 0.62;
    const x = nearEdge
      ? rand() < 0.5
        ? range(0.02, 0.22)
        : range(0.78, 0.98)
      : range(0.14, 0.86);
    const y = range(0.04, 0.96);
    const angle = range(0, Math.PI * 2);
    const len = range(0.014, 0.046);
    const x1 = x + Math.cos(angle) * len;
    const y1 = y + Math.sin(angle) * len;
    const bend = range(-0.012, 0.012);
    const cx = (x + x1) * 0.5 - Math.sin(angle) * bend;
    const cy = (y + y1) * 0.5 + Math.cos(angle) * bend;
    scuffs.push({
      x,
      y,
      cx,
      cy,
      x1,
      y1,
      width: range(1.1, 2.5),
      alpha: range(0.055, 0.11),
      dark: rand() < 0.32,
    });
  }

  // 5. Fine film scratches: vertical emulsion lines + short diagonal hairlines
  const scratches: FilmScratchSpec[] = [];
  const verticalCount = 6;
  for (let i = 0; i < verticalCount; i++) {
    // Spread softly across frame so scratches don't all pile onto one column
    const baseX = clamp((i + range(0.15, 0.85)) / verticalCount, 0.04, 0.96);
    const startY = range(0.0, 0.42);
    const spanY = range(0.28, 0.88);
    const endY = Math.min(1.0, startY + spanY);
    const segs = 4;
    const tilt = range(-0.016, 0.016);
    const points: { x: number; y: number }[] = [];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const wobble = k === 0 || k === segs ? 0 : range(-0.0028, 0.0028);
      points.push({
        x: baseX + tilt * t + wobble,
        y: startY + (endY - startY) * t,
      });
    }
    const dashed = rand() < 0.55;
    scratches.push({
      points,
      width: range(0.55, 1.35),
      alpha: range(0.09, 0.18),
      dark: rand() < 0.3,
      dashed,
      dashOn: range(26, 78),
      dashOff: range(10, 34),
      kind: 'vertical',
    });
  }

  const diagonalCount = 5;
  for (let i = 0; i < diagonalCount; i++) {
    const x0 = range(0.06, 0.94);
    const y0 = range(0.06, 0.94);
    const sign = rand() < 0.5 ? 1 : -1;
    const angle = Math.PI * 0.5 + sign * range(0.24, 0.78);
    const len = range(0.075, 0.21);
    const x2 = x0 + Math.cos(angle) * len;
    const y2 = y0 + Math.sin(angle) * len;
    const bow = range(-0.009, 0.009);
    const x1 = (x0 + x2) * 0.5 - Math.sin(angle) * bow;
    const y1 = (y0 + y2) * 0.5 + Math.cos(angle) * bow;
    scratches.push({
      points: [
        { x: x0, y: y0 },
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ],
      width: range(0.48, 1.05),
      alpha: range(0.08, 0.155),
      dark: rand() < 0.28,
      dashed: rand() < 0.3,
      dashOn: range(18, 44),
      dashOff: range(8, 22),
      kind: 'diagonal',
    });
  }

  // 6. Sparse uneven analog dust specks (mix of warm off-white & dark)
  const dustCount = 40;
  const clusterCenters = [
    { x: range(0.12, 0.32), y: range(0.14, 0.38) },
    { x: range(0.68, 0.88), y: range(0.58, 0.86) },
    { x: range(0.2, 0.8), y: range(0.08, 0.22) },
  ];
  const dust: FilmDustSpec[] = [];
  for (let i = 0; i < dustCount; i++) {
    let x: number;
    let y: number;
    if (i < 14) {
      const c = clusterCenters[i % clusterCenters.length];
      x = clamp(c.x + range(-0.11, 0.11), 0.02, 0.98);
      y = clamp(c.y + range(-0.11, 0.11), 0.02, 0.98);
    } else {
      x = range(0.02, 0.98);
      y = range(0.02, 0.98);
    }
    const baseR = rand() < 0.18 ? range(1.25, 1.95) : range(0.45, 1.1);
    const aspect = rand() < 0.35 ? range(0.48, 0.78) : 1;
    const dark = rand() < 0.28;
    dust.push({
      x,
      y,
      rx: baseR,
      ry: baseR * aspect,
      angle: range(0, Math.PI),
      alpha: dark ? range(0.09, 0.18) : range(0.11, 0.24),
      dark,
    });
  }

  // 7. Tiny curled lint fibers (4 delicate wisps)
  const fibers: FilmFiberSpec[] = [];
  for (let i = 0; i < 4; i++) {
    const x0 = range(0.08, 0.92);
    const y0 = range(0.08, 0.92);
    const ang = range(0, Math.PI * 2);
    const len = range(0.008, 0.017);
    const x1 = x0 + Math.cos(ang) * len;
    const y1 = y0 + Math.sin(ang) * len;
    const perpX = -Math.sin(ang);
    const perpY = Math.cos(ang);
    const bend1 = range(-0.008, 0.008);
    const bend2 = range(-0.008, 0.008);
    fibers.push({
      x0,
      y0,
      cx1: x0 + (x1 - x0) * 0.33 + perpX * bend1,
      cy1: y0 + (y1 - y0) * 0.33 + perpY * bend1,
      cx2: x0 + (x1 - x0) * 0.67 + perpX * bend2,
      cy2: y0 + (y1 - y0) * 0.67 + perpY * bend2,
      x1,
      y1,
      width: range(0.55, 0.9),
      alpha: range(0.12, 0.2),
      dark: rand() < 0.3,
    });
  }

  return {
    seed,
    vignetteOffsetX,
    vignetteOffsetY,
    vignetteMidAlpha,
    vignetteEdgeAlpha,
    leaks,
    patches,
    scuffs,
    scratches,
    dust,
    fibers,
  };
}

function drawAnalogFilmTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: number,
  seed: number
): void {
  const plan = buildAnalogFilmPlan(seed);
  const maxDim = Math.max(w, h);
  const minDim = Math.min(w, h);

  ctx.save();

  // 1. Broad subtle surface unevenness / aging patches
  for (const p of plan.patches) {
    const px = p.x * w;
    const py = p.y * h;
    const pr = p.radius * maxDim;
    const grad = ctx.createRadialGradient(px, py, 0, px, py, pr);
    const rgb = p.dark ? '16,14,12' : '244,238,228';
    grad.addColorStop(0, `rgba(${rgb},${p.alpha.toFixed(4)})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  // 2. Delicate analog edge light leaks (warm amber-cream / muted silver-blue)
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const leak of plan.leaks) {
    const lx = leak.x * w;
    const ly = leak.y * h;
    const lr = leak.radius * maxDim;
    const grad = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
    const rgb = leak.warm ? '255,220,182' : '214,228,242';
    grad.addColorStop(0, `rgba(${rgb},${leak.alpha.toFixed(4)})`);
    grad.addColorStop(0.55, `rgba(${rgb},${(leak.alpha * 0.35).toFixed(4)})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  // 3. Small wear marks / scuffs
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const sc of plan.scuffs) {
    ctx.strokeStyle = sc.dark ? '#141210' : '#f6f1e8';
    ctx.globalAlpha = sc.alpha;
    ctx.lineWidth = Math.max(0.6, sc.width * s);
    ctx.beginPath();
    ctx.moveTo(sc.x * w, sc.y * h);
    ctx.quadraticCurveTo(sc.cx * w, sc.cy * h, sc.x1 * w, sc.y1 * h);
    ctx.stroke();
  }

  // 4. Fine vertical & diagonal film scratches
  for (const st of plan.scratches) {
    ctx.strokeStyle = st.dark ? '#151311' : '#f7f4ee';
    ctx.globalAlpha = st.alpha;
    ctx.lineWidth = Math.max(0.45, st.width * s);
    ctx.setLineDash(st.dashed ? [st.dashOn * s, st.dashOff * s] : []);
    ctx.beginPath();
    const pts = st.points;
    ctx.moveTo(pts[0].x * w, pts[0].y * h);
    if (pts.length === 3) {
      ctx.quadraticCurveTo(pts[1].x * w, pts[1].y * h, pts[2].x * w, pts[2].y * h);
    } else {
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * w, pts[i].y * h);
      }
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 5. Sparse uneven dust specks (light & dark)
  for (const d of plan.dust) {
    ctx.fillStyle = d.dark ? '#151311' : '#f7f3eb';
    ctx.globalAlpha = d.alpha;
    ctx.beginPath();
    const rx = Math.max(0.4, d.rx * s);
    const ry = Math.max(0.4, d.ry * s);
    if (Math.abs(rx - ry) < 0.05) {
      ctx.arc(d.x * w, d.y * h, rx, 0, Math.PI * 2);
    } else {
      ctx.ellipse(d.x * w, d.y * h, rx, ry, d.angle, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // 6. Tiny curled lint fibers
  for (const f of plan.fibers) {
    ctx.strokeStyle = f.dark ? '#161412' : '#f8f5ef';
    ctx.globalAlpha = f.alpha;
    ctx.lineWidth = Math.max(0.45, f.width * s);
    ctx.beginPath();
    ctx.moveTo(f.x0 * w, f.y0 * h);
    ctx.bezierCurveTo(
      f.cx1 * w,
      f.cy1 * h,
      f.cx2 * w,
      f.cy2 * h,
      f.x1 * w,
      f.y1 * h
    );
    ctx.stroke();
  }

  // 7. Gentle analog edge vignette (keeps center clear and crisp)
  ctx.globalAlpha = 1;
  const vx = (0.5 + plan.vignetteOffsetX) * w;
  const vy = (0.5 + plan.vignetteOffsetY) * h;
  const vGrad = ctx.createRadialGradient(vx, vy, minDim * 0.34, vx, vy, maxDim * 0.76);
  vGrad.addColorStop(0, 'rgba(10,9,8,0)');
  vGrad.addColorStop(0.68, `rgba(10,9,8,${plan.vignetteMidAlpha.toFixed(4)})`);
  vGrad.addColorStop(1, `rgba(10,9,8,${plan.vignetteEdgeAlpha.toFixed(4)})`);
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.restore();
}

function drawWaveLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  drawCoverStudioWave(ctx, x, y, w, h, color);
}

function measureTrackedText(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  if (!text) return 0;
  return ctx.measureText(text).width + Math.max(0, Array.from(text).length - 1) * tracking;
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  align: 'left' | 'center' | 'right',
  strokeWidth: number
): number {
  const width = measureTrackedText(ctx, text, tracking);
  if (!tracking) {
    ctx.textAlign = align;
    if (strokeWidth > 0) ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
    return width;
  }
  let cursor = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  ctx.textAlign = 'left';
  for (const ch of Array.from(text)) {
    if (strokeWidth > 0) ctx.strokeText(ch, cursor, y);
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + tracking;
  }
  return width;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  fontFamily: string,
  fontSize: number,
  layoutStyle: CoverSettings['layoutStyle'],
  tracking: number
): string[] {
  const paragraphs = String(rawText || '').replace(/\r/g, '').split('\n');
  const lines: string[] = [];
  const setFontForLine = (lineIdx: number) => {
    let weight = '600';
    if (layoutStyle === 'editorial') weight = lineIdx === 0 ? '800' : '300';
    if (layoutStyle === 'center') weight = '300';
    ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
  };
  const measure = (s: string) => measureTrackedText(ctx, s, tracking);

  paragraphs.forEach((para, pIdx) => {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      if (pIdx < paragraphs.length - 1) lines.push('');
      return;
    }
    let current = '';
    const breakLongWord = (word: string) => {
      let chunk = '';
      for (const ch of Array.from(word)) {
        const next = chunk + ch;
        if (chunk && measure(next) > maxWidth) {
          lines.push(chunk);
          chunk = ch;
          setFontForLine(lines.length);
        } else {
          chunk = next;
        }
      }
      current = chunk;
    };

    for (const word of words) {
      setFontForLine(lines.length);
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        current = candidate;
      } else if (current) {
        lines.push(current);
        current = '';
        setFontForLine(lines.length);
        if (measure(word) <= maxWidth) {
          current = word;
        } else {
          breakLongWord(word);
        }
      } else {
        breakLongWord(word);
      }
    }
    if (current) lines.push(current);
  });

  return lines;
}

function resolveCanvasDims(targetWidth: number, ratio: CoverSettings['aspectRatio']) {
  return ratio === '9:16'
    ? { width: targetWidth, height: Math.round((targetWidth * 16) / 9) }
    : { width: targetWidth, height: targetWidth };
}

export interface RenderCoverParams {
  canvas: HTMLCanvasElement;
  item: CoverItem;
  index: number;
  settings: CoverSettings;
  customLogoImg: HTMLImageElement | null;
  customFontFamily: string | null;
  fastMode?: boolean;
  targetWidth?: number;
  opaqueBackdrop?: string | null;
  showSnapGuides?: { x: boolean; y: boolean };
}

export function renderCoverCanvas(params: RenderCoverParams): void {
  const {
    canvas,
    item,
    index,
    settings,
    customLogoImg,
    customFontFamily,
    fastMode = false,
    opaqueBackdrop = null,
    showSnapGuides,
  } = params;
  const baseWidth = params.targetWidth || 1000;
  const { width: w, height: h } = resolveCanvasDims(baseWidth, settings.aspectRatio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const s = w / 1000;
  const cornerRadius = Math.round(220 * s);
  const isRounded = settings.shapeMode === 'rounded' && settings.aspectRatio === '1:1';
  const layout = settings.layoutStyle;
  const fontFamily = resolveFontFamily(settings.fontChoice, customFontFamily);

  ctx.clearRect(0, 0, w, h);

  const img = item.img;
  const natW = img.naturalWidth || img.width || 1000;
  const natH = img.naturalHeight || img.height || 1000;
  const coverScale = Math.max(w / natW, h / natH);
  const zoom = clamp(item.zoom || 1, 1, 3);
  const angleRad = ((item.rotation || 0) * Math.PI) / 180;
  const drawW = natW * coverScale * zoom;
  const drawH = natH * coverScale * zoom;

  const photo = settings.photo;
  const filters: string[] = [];
  if (photo.brightness !== 100) filters.push(`brightness(${photo.brightness}%)`);
  if (photo.contrast !== 100) filters.push(`contrast(${photo.contrast}%)`);
  if (photo.saturation !== 100) filters.push(`saturate(${photo.saturation}%)`);
  if (photo.grayscale) filters.push('grayscale(100%)');
  if (photo.blur > 0) filters.push(`blur(${(photo.blur * s).toFixed(1)}px)`);

  ctx.save();
  ctx.fillStyle = '#090a0d';
  ctx.fillRect(0, 0, w, h);
  if (filters.length > 0 && 'filter' in ctx) {
    ctx.filter = filters.join(' ');
  }
  ctx.translate(w / 2 + item.offsetX * s, h / 2 + item.offsetY * s);
  if (angleRad !== 0) ctx.rotate(angleRad);
  const blurPad = photo.blur > 0 ? 1 + photo.blur * 0.012 : 1;
  ctx.drawImage(img, (-drawW * blurPad) / 2, (-drawH * blurPad) / 2, drawW * blurPad, drawH * blurPad);
  ctx.restore();

  if (!fastMode && photo.duotone) {
    applyDuotone(ctx, w, h, photo.duotoneDark, photo.duotoneLight);
  }

  const hasLiquid = Boolean(item.liquidLayer?.img);
  const liquidResolved = hasLiquid ? resolveLiquidEffectFlags(item.liquidLayer?.effects) : null;

  const drawShadeOverlay = () => {
    const shadeMode = settings.shadeMode;
    const shadeAlpha = settings.shadePower / 100;
    if (shadeMode === 'direct' || shadeMode === 'rounded') {
      const direct = shadeMode === 'direct';
      if (layout === 'center') {
        const grad = ctx.createRadialGradient(
          w / 2,
          h / 2,
          (direct ? 40 : 80) * s,
          w / 2,
          h / 2,
          Math.max(w, h) * (direct ? 0.56 : 0.64)
        );
        grad.addColorStop(0, `rgba(0,0,0,${shadeAlpha * (direct ? 1 : 0.85)})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else {
        const topDown = layout === 'editorial';
        const grad = topDown
          ? ctx.createLinearGradient(0, 0, 0, h * (direct ? 0.6 : 0.56))
          : ctx.createLinearGradient(0, h * (direct ? 0.4 : 0.44), 0, h);
        grad.addColorStop(0, topDown ? `rgba(0,0,0,${shadeAlpha})` : 'rgba(0,0,0,0)');
        grad.addColorStop(1, topDown ? 'rgba(0,0,0,0)' : `rgba(0,0,0,${shadeAlpha})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
    }
  };

  const drawLiquidGlassPass = () => {
    if (!fastMode && settings.showLiquidGlass && (settings.glassEdge > 0 || settings.glassWave > 0)) {
      const { width: gw, height: gh } = resolveLiquidGlassDims(w, h, baseWidth);
      if (gw === w && gh === h) {
        applyLiquidGlassRefraction(
          ctx,
          w,
          h,
          cornerRadius,
          isRounded,
          settings.glassEdge,
          settings.glassWave
        );
        return;
      }
      const tmp = document.createElement('canvas');
      try {
        tmp.width = gw;
        tmp.height = gh;
        const tCtx = tmp.getContext('2d', { willReadFrequently: true });
        if (tCtx) {
          const scaledCornerR = Math.round(cornerRadius * (gw / w));
          tCtx.drawImage(canvas, 0, 0, gw, gh);
          applyLiquidGlassRefraction(
            tCtx,
            gw,
            gh,
            scaledCornerR,
            isRounded,
            settings.glassEdge,
            settings.glassWave
          );
          applyLiquidGlassEdgeAlphaMask(tCtx, gw, gh, scaledCornerR, isRounded);
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(tmp, 0, 0, w, h);
          ctx.restore();
        }
      } finally {
        tmp.width = 0;
        tmp.height = 0;
      }
    }
  };

  const drawFilmGrainPass = () => {
    if (!fastMode && settings.grainAmount > 0) {
      applyFilmGrain(ctx, w, h, settings.grainAmount);
    }
  };

  const drawTexturePass = () => {
    if (fastMode) return;
    if (settings.textureMode === 'haze') {
      const grad = ctx.createRadialGradient(w / 2, h / 2, 80 * s, w / 2, h / 2, Math.max(w, h) * 0.68);
      grad.addColorStop(0, 'rgba(210,220,235,0.11)');
      grad.addColorStop(1, 'rgba(210,220,235,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (settings.textureMode === 'paper') {
      ctx.save();
      ctx.globalAlpha = 0.055;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, s);
      for (let y = 8 * s; y < h; y += 13 * s) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y + ((Math.round(y / s) % 5) - 2) * s);
        ctx.stroke();
      }
      ctx.restore();
    } else if (settings.textureMode === 'dust') {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 160; i++) {
        const px = (((i * 7919) % 997) / 1000) * w;
        const py = (((i * 3571) % 991) / 1000) * h;
        const r = ((i % 3) * 0.9 + 0.5) * s;
        ctx.globalAlpha = 0.13;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (settings.textureMode === 'film') {
      drawAnalogFilmTexture(ctx, w, h, s, resolveFilmTextureSeed(item.id, item.classicSeed));
    }
  };

  // Run non-inherited global effects on the background BEFORE compositing the 3D layer
  if (!liquidResolved?.inheritShade) drawShadeOverlay();
  if (!liquidResolved?.inheritLiquidGlass) drawLiquidGlassPass();
  if (!liquidResolved?.inheritGrain) drawFilmGrainPass();
  if (!liquidResolved?.inheritTexture) drawTexturePass();

  if (!fastMode && settings.geometryMode !== 'none') {
    const gAlpha = settings.geometryOpacity / 100;
    const glow = clamp(settings.geometryGlow || 0, 0, 100);
    const cx = w / 2;
    const cy = h / 2;

    const drawGeometryPaths = (includeFills: boolean) => {
      if (settings.geometryMode === 'circle') {
        ctx.beginPath();
        ctx.arc(cx, cy, 330 * s, 0, Math.PI * 2);
        ctx.stroke();
      } else if (settings.geometryMode === 'rings') {
        [210, 330, 450].forEach((rad) => {
          ctx.beginPath();
          ctx.arc(cx, cy, rad * s, 0, Math.PI * 2);
          ctx.stroke();
        });
      } else if (settings.geometryMode === 'lines' || settings.geometryMode === 'grid') {
        const pad = 100 * s;
        for (let i = 1; i < 5; i++) {
          const lx = (w * i) / 5;
          ctx.beginPath();
          ctx.moveTo(lx, pad);
          ctx.lineTo(lx, h - pad);
          ctx.stroke();
        }
        if (settings.geometryMode === 'grid') {
          const rows = settings.aspectRatio === '9:16' ? 8 : 5;
          for (let i = 1; i < rows; i++) {
            const ly = (h * i) / rows;
            ctx.beginPath();
            ctx.moveTo(pad, ly);
            ctx.lineTo(w - pad, ly);
            ctx.stroke();
          }
        }
      } else if (settings.geometryMode === 'cross') {
        ctx.beginPath();
        ctx.moveTo(cx, cy - 110 * s);
        ctx.lineTo(cx, cy + 110 * s);
        ctx.moveTo(cx - 110 * s, cy);
        ctx.lineTo(cx + 110 * s, cy);
        ctx.stroke();
        if (includeFills) {
          ctx.beginPath();
          ctx.arc(cx, cy, 8 * s, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (settings.geometryMode === 'arcs') {
        [0.28, 0.43, 0.58].forEach((ratio, i) => {
          ctx.beginPath();
          ctx.arc(w * (i % 2 ? 0.68 : 0.32), h * (i % 2 ? 0.38 : 0.62), Math.min(w, h) * ratio, -Math.PI * 0.82, Math.PI * 0.22);
          ctx.stroke();
        });
      } else if (settings.geometryMode === 'hex') {
        const size = 42 * s;
        const dx = size * 1.72;
        const dy = size * 1.5;
        for (let row = -2; row < Math.ceil(h / dy) + 2; row++) {
          for (let col = -2; col < Math.ceil(w / dx) + 2; col++) {
            const x = col * dx + (row % 2) * dx / 2;
            const y = row * dy;
            ctx.beginPath();
            for (let k = 0; k < 6; k++) {
              const a = Math.PI / 3 * k;
              const px = x + Math.cos(a) * size;
              const py = y + Math.sin(a) * size;
              if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath(); ctx.stroke();
          }
        }
      } else if (settings.geometryMode === 'waves') {
        for (let line = 0; line < 7; line++) {
          ctx.beginPath();
          const baseY = h * (0.18 + line * 0.11);
          for (let x = 0; x <= w; x += 8 * s) {
            const y = baseY + Math.sin(x / (105 * s) + line * 0.55) * 24 * s;
            if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      } else if (settings.geometryMode === 'diagonal') {
        for (let i = -4; i < 10; i++) {
          ctx.beginPath();
          ctx.moveTo(i * w / 6, 0);
          ctx.lineTo(i * w / 6 + h * 0.72, h);
          ctx.stroke();
        }
      } else if (settings.geometryMode === 'orbit') {
        [0.2, 0.32, 0.44].forEach((ratio, i) => {
          ctx.beginPath();
          ctx.ellipse(cx, cy, Math.min(w, h) * ratio, Math.min(w, h) * ratio * (0.42 + i * 0.12), -0.38, 0, Math.PI * 2);
          ctx.stroke();
        });
        if (includeFills) {
          ctx.beginPath(); ctx.arc(cx + w * 0.2, cy - h * 0.12, 5 * s, 0, Math.PI * 2); ctx.fill();
        }
      }
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (glow > 0) {
      const g = Math.pow(glow / 100, 0.72);
      const boost = clamp(0.32 + gAlpha * 1.15, 0.32, 1);

      // Pass 1: wide soft haze halo around geometry lines
      ctx.strokeStyle = `rgba(215,230,255,${(0.16 * g * boost).toFixed(3)})`;
      ctx.lineWidth = (6 + g * 12) * s;
      ctx.shadowColor = `rgba(210,226,255,${(0.72 * g * boost).toFixed(3)})`;
      ctx.shadowBlur = (10 + g * 24) * s;
      drawGeometryPaths(false);

      // Pass 2: tighter luminous inner bloom visible from 25–30%
      ctx.strokeStyle = `rgba(236,244,255,${(0.34 * g * boost).toFixed(3)})`;
      ctx.lineWidth = (3.5 + g * 4.5) * s;
      ctx.shadowColor = `rgba(225,236,255,${(0.85 * g * boost).toFixed(3)})`;
      ctx.shadowBlur = (4 + g * 10) * s;
      drawGeometryPaths(false);
    }

    // Pass 3: original crisp primary contour on top (no extra glow blur)
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.strokeStyle = `rgba(255,255,255,${gAlpha})`;
    ctx.fillStyle = `rgba(255,255,255,${gAlpha * 0.65})`;
    ctx.lineWidth = 2 * s;
    drawGeometryPaths(true);
    ctx.restore();
  }

  // Alpha-safe, non-destructive 3D liquid layer compositing
  if (item.liquidLayer?.img && liquidResolved) {
    const layer = item.liquidLayer;
    const lImg = layer.img;
    const lw = lImg.naturalWidth || lImg.width || 1000;
    const lh = lImg.naturalHeight || lImg.height || 1000;
    const minDim = Math.min(w, h);
    const layerScale = clamp(layer.scale || 1, 0.25, 2.2);
    const fit = Math.min(minDim / lw, minDim / lh);
    const drawLW = lw * fit * layerScale;
    const drawLH = lh * fit * layerScale;
    const lRot = ((layer.rotation || 0) * Math.PI) / 180;

    const eff = liquidResolved.effects;
    const k = liquidResolved.strength;
    const filterStr = buildLiquidLayerFilterString(liquidResolved, photo, s);
    const needsDuotone = !fastMode && liquidResolved.inheritColor && photo.duotone;
    const ambientAmt = liquidResolved.customActive ? (eff.ambientMatch / 100) * k : 0;
    const glowAmt = liquidResolved.customActive ? (eff.glow / 100) * k : 0;
    const shadowAmt = liquidResolved.customActive ? (eff.shadow / 100) * k : 0;
    const layerAlpha = liquidResolved.customActive ? clamp(eff.opacity / 100, 0.15, 1) : 1;
    const needsOffscreen = Boolean(filterStr) || needsDuotone || ambientAmt > 0.005 || glowAmt > 0.005 || shadowAmt > 0.005;

    if (!needsOffscreen) {
      ctx.save();
      ctx.globalAlpha = layerAlpha;
      ctx.translate(w / 2 + (layer.offsetX || 0) * s, h / 2 + (layer.offsetY || 0) * s);
      if (lRot !== 0) ctx.rotate(lRot);
      ctx.drawImage(lImg, -drawLW / 2, -drawLH / 2, drawLW, drawLH);
      ctx.restore();
    } else {
      const ambientRgb = ambientAmt > 0.005 || glowAmt > 0.005 ? sampleAmbientRgb(ctx, w, h) : null;
      const off = document.createElement('canvas');
      try {
        off.width = w;
        off.height = h;
        const oCtx = off.getContext('2d', { willReadFrequently: needsDuotone });
        if (oCtx) {
          oCtx.clearRect(0, 0, w, h);
          oCtx.save();
          if (filterStr && 'filter' in oCtx) {
            oCtx.filter = filterStr;
          }
          oCtx.translate(w / 2 + (layer.offsetX || 0) * s, h / 2 + (layer.offsetY || 0) * s);
          if (lRot !== 0) oCtx.rotate(lRot);
          oCtx.drawImage(lImg, -drawLW / 2, -drawLH / 2, drawLW, drawLH);
          oCtx.restore();

          // Alpha-safe duotone mapped strictly onto non-transparent 3D pixels (no edge fringe)
          if (needsDuotone) {
            applyDuotone(oCtx, w, h, photo.duotoneDark, photo.duotoneLight);
          }

          // Subtle color-temperature harmony sampled from backdrop (source-atop preserves exact alpha)
          if (ambientAmt > 0.005 && ambientRgb) {
            const tintColor = `rgb(${ambientRgb.r},${ambientRgb.g},${ambientRgb.b})`;
            oCtx.save();
            oCtx.globalCompositeOperation = 'source-atop';
            oCtx.globalAlpha = clamp(ambientAmt * 0.28, 0, 0.32);
            oCtx.fillStyle = tintColor;
            oCtx.fillRect(0, 0, w, h);
            oCtx.restore();

            // Preserve specular metallic highlights & volume by gently blending filtered luminance
            oCtx.save();
            oCtx.globalCompositeOperation = 'soft-light';
            oCtx.globalAlpha = clamp(ambientAmt * 0.22, 0, 0.25);
            oCtx.drawImage(off, 0, 0);
            oCtx.restore();
          }

          // 1. Natural soft drop shadow behind the 3D object (shadow-only pass so opacity < 100% never double-stacks)
          if (shadowAmt > 0.005) {
            const offShift = w * 2 + 128;
            ctx.save();
            ctx.globalAlpha = layerAlpha;
            ctx.shadowColor = `rgba(6,8,14,${(0.56 * shadowAmt).toFixed(3)})`;
            ctx.shadowBlur = (16 + 44 * shadowAmt) * s;
            ctx.shadowOffsetX = offShift;
            ctx.shadowOffsetY = (8 + 20 * shadowAmt) * s;
            ctx.drawImage(off, -offShift, 0);
            ctx.restore();
          }

          // 2. Soft volumetric luminous aura (screen blend, zero hard border)
          if (glowAmt > 0.005) {
            const gr = ambientRgb ? Math.round(ambientRgb.r * 0.45 + 255 * 0.55) : 235;
            const gg = ambientRgb ? Math.round(ambientRgb.g * 0.45 + 255 * 0.55) : 242;
            const gb = ambientRgb ? Math.round(ambientRgb.b * 0.45 + 255 * 0.55) : 255;
            const offShift = w * 2 + 128;
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            ctx.globalAlpha = clamp(layerAlpha * (0.22 + 0.5 * glowAmt), 0, 0.78);
            ctx.shadowColor = `rgba(${gr},${gg},${gb},${(0.85 * glowAmt).toFixed(3)})`;
            ctx.shadowBlur = (18 + 48 * glowAmt) * s;
            ctx.shadowOffsetX = offShift;
            ctx.shadowOffsetY = 0;
            ctx.drawImage(off, -offShift, 0);
            ctx.restore();
          }

          // 3. Crisp primary 3D layer pass (preserves highlights, reflections & exact alpha anti-aliasing)
          ctx.save();
          ctx.globalAlpha = layerAlpha;
          ctx.drawImage(off, 0, 0);
          ctx.restore();
        }
      } finally {
        off.width = 0;
        off.height = 0;
      }
    }

    // Run inherited global effects AFTER compositing so shade, glass, grain & analog film unify seamlessly
    if (liquidResolved.inheritShade) drawShadeOverlay();
    if (liquidResolved.inheritLiquidGlass) drawLiquidGlassPass();
    if (liquidResolved.inheritGrain) drawFilmGrainPass();
    if (liquidResolved.inheritTexture) drawTexturePass();
  }

  let tone: 'light' | 'dark' = 'light';
  if (settings.textColorMode === 'black') {
    tone = 'dark';
  } else if (settings.textColorMode === 'white') {
    tone = 'light';
  } else if (settings.textColorMode === 'auto') {
    const sw = Math.max(16, Math.round(w * 0.56));
    const sh = Math.max(16, Math.round(h * 0.22));
    const sx = Math.round((w - sw) / 2);
    const sy = Math.round(layout === 'editorial' ? h * 0.1 : layout === 'center' ? (h - sh) / 2 : h * 0.72);
    try {
      const sample = ctx.getImageData(sx, sy, sw, sh).data;
      const step = Math.max(1, Math.floor(sample.length / (4 * 400)));
      const compact = new Uint8ClampedArray(Math.ceil(sample.length / (4 * step)) * 4);
      let k = 0;
      for (let i = 0; i < sample.length && k < compact.length; i += 4 * step) {
        compact[k++] = sample[i];
        compact[k++] = sample[i + 1];
        compact[k++] = sample[i + 2];
        compact[k++] = sample[i + 3];
      }
      tone = chooseTextTone(compact);
    } catch {
      tone = 'light';
    }
  }

  const textAlpha = settings.textAlpha / 100;
  let primaryFill: string;
  let secondaryFill: string;
  let strokeColor: string;
  if (settings.textColorMode === 'custom') {
    const rgb = hexToRgb(settings.customTextColor);
    primaryFill = `rgba(${rgb.r},${rgb.g},${rgb.b},${textAlpha})`;
    secondaryFill = `rgba(${rgb.r},${rgb.g},${rgb.b},${textAlpha * 0.72})`;
    strokeColor = rgb.r + rgb.g + rgb.b > 380 ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.65)';
  } else if (tone === 'dark') {
    primaryFill = `rgba(15,15,18,${textAlpha})`;
    secondaryFill = `rgba(15,15,18,${textAlpha * 0.7})`;
    strokeColor = 'rgba(255,255,255,0.72)';
  } else {
    primaryFill = `rgba(255,255,255,${textAlpha})`;
    secondaryFill = `rgba(255,255,255,${textAlpha * 0.74})`;
    strokeColor = 'rgba(0,0,0,0.68)';
  }

  const marginX = (layout === 'editorial' ? 95 : 110) * s;
  const marginY = settings.aspectRatio === '9:16' ? 160 * s : marginX;
  const contentW = w - marginX * 2;
  const fontScale = settings.fontScale / 100;
  const logoScale = settings.logoScale / 100;
  const logoW = 114 * s * logoScale;
  let logoH = 52 * s * logoScale;
  const wavePos = settings.wavePos;
  const hasLogo = settings.logoMode === 'wave' || (settings.logoMode === 'custom' && !!customLogoImg);

  if (hasLogo) {
    if (settings.logoMode === 'custom' && customLogoImg) {
      const aspect = (customLogoImg.naturalHeight || 1) / (customLogoImg.naturalWidth || 1);
      logoH = logoW * aspect;
    }
    let lx = marginX;
    let ly = marginY;
    if (wavePos === 'top-right') {
      lx = w - marginX - logoW;
      ly = marginY;
    } else if (wavePos === 'bottom-left') {
      lx = marginX;
      ly = h - marginY - logoH;
    } else if (wavePos === 'bottom-right') {
      lx = w - marginX - logoW;
      ly = h - marginY - logoH;
    }
    ctx.save();
    ctx.globalAlpha = settings.logoOpacity / 100;
    if (settings.logoMode === 'custom' && customLogoImg) {
      ctx.drawImage(customLogoImg, lx, ly, logoW, logoH);
    } else {
      const useDark = settings.waveStyle === 'black' || (settings.waveStyle === 'auto' && tone === 'dark');
      drawWaveLogo(ctx, lx, ly, logoW, logoH, useDark ? 'rgba(15,15,18,0.95)' : 'rgba(255,255,255,0.96)');
    }
    ctx.restore();
  }

  if (settings.showNum) {
    const numSize = Math.round(48 * fontScale * s);
    ctx.save();
    ctx.font = `500 ${numSize}px ${fontFamily}`;
    ctx.fillStyle = secondaryFill;
    ctx.textBaseline = 'top';
    const numStr = String(index + 1).padStart(2, '0');
    if (layout === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(numStr, w / 2, marginY);
    } else {
      ctx.textAlign = 'right';
      const ny = hasLogo && wavePos === 'top-right' ? marginY + logoH + 22 * s : marginY;
      ctx.fillText(numStr, w - marginX, ny);
    }
    ctx.restore();
  }

  const titleText = item.title;
  const subText = settings.showSubtitle ? item.subtitle.trim() : '';
  const tracking = settings.letterSpacing * fontScale * s;
  const lineSpacing = settings.lineSpacing / 100;
  const offX = settings.textOffsetX * s;
  const offY = settings.textOffsetY * s;
  const align = settings.textAlignChoice;
  const strokeW = settings.textStroke > 0 ? (settings.textStroke / 100) * 6 * s : 0;

  ctx.save();
  if (settings.textShadow > 0) {
    const sh = settings.textShadow / 100;
    ctx.shadowColor = tone === 'dark' ? `rgba(255,255,255,${0.45 * sh})` : `rgba(0,0,0,${0.65 * sh})`;
    ctx.shadowBlur = 24 * sh * s;
    ctx.shadowOffsetY = 6 * sh * s;
  }
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = strokeW;
  ctx.lineJoin = 'round';

  const subSize = Math.round(28 * fontScale * (settings.subtitleScale / 100) * s);
  const subTracking = Math.round(3.5 * fontScale * s);

  if (titleText.trim() || subText) {
    if (layout === 'center') {
      const size = Math.round(82 * fontScale * s);
      const step = Math.round(102 * fontScale * lineSpacing * s);
      const tr = Math.round(6 * fontScale * s + tracking);
      ctx.font = `300 ${size}px ${fontFamily}`;
      const maxW = settings.showSideLines ? 520 * s : contentW;
      const lines = titleText.trim()
        ? wrapTextLines(ctx, titleText.trim().toUpperCase(), maxW, fontFamily, size, 'center', tr)
        : [];
      ctx.textBaseline = 'middle';
      ctx.fillStyle = primaryFill;
      const totalH = Math.max(0, lines.length - 1) * step;
      const centerY = h / 2 + offY;
      const startY = centerY - totalH / 2;
      let maxLineW = 0;
      lines.forEach((ln, li) => {
        const lw = drawTrackedText(ctx, ln, w / 2 + offX, startY + li * step, tr, 'center', strokeW);
        if (lw > maxLineW) maxLineW = lw;
      });
      if (subText) {
        ctx.font = `500 ${subSize}px ${fontFamily}`;
        ctx.fillStyle = secondaryFill;
        const subY = lines.length ? startY + (lines.length - 1) * step + size * 0.78 + 18 * s : centerY;
        drawTrackedText(ctx, subText.toUpperCase(), w / 2 + offX, subY, subTracking, 'center', 0);
      }
      if (settings.showSideLines && lines.length > 0) {
        const outerMargin = 72 * s;
        const gap = 44 * s;
        const leftEnd = w / 2 + offX - maxLineW / 2 - gap;
        const rightStart = w / 2 + offX + maxLineW / 2 + gap;
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = primaryFill;
        ctx.lineWidth = Math.max(1.5, 3.5 * s);
        ctx.beginPath();
        if (leftEnd > outerMargin + 20 * s) {
          ctx.moveTo(outerMargin, centerY);
          ctx.lineTo(leftEnd, centerY);
        }
        if (rightStart < w - outerMargin - 20 * s) {
          ctx.moveTo(rightStart, centerY);
          ctx.lineTo(w - outerMargin, centerY);
        }
        ctx.stroke();
        ctx.restore();
      }
    } else if (layout === 'editorial') {
      let curY = marginY + 8 * s + offY;
      if (hasLogo && wavePos === 'top-left') curY += logoH + 34 * s;
      const anchorX = align === 'center' ? w / 2 + offX : align === 'right' ? w - marginX + offX : marginX + offX;
      if (settings.showDash) {
        ctx.fillStyle = primaryFill;
        const dw = 92 * s;
        const dh = 26 * s;
        const dx = align === 'center' ? anchorX - dw / 2 : align === 'right' ? anchorX - dw : anchorX;
        ctx.fillRect(dx, curY, dw, dh);
        curY += 84 * s;
      }
      const size = Math.round(108 * fontScale * s);
      const step = Math.round(114 * fontScale * lineSpacing * s);
      const lines = titleText.trim()
        ? wrapTextLines(ctx, titleText.trim(), contentW, fontFamily, size, 'editorial', tracking)
        : [];
      ctx.textBaseline = 'top';
      ctx.fillStyle = primaryFill;
      lines.forEach((ln, li) => {
        const weight = li === 0 ? '800' : '300';
        const lineSize = li === 0 ? Math.round(size * (settings.firstLineScale / 100)) : size;
        ctx.font = `${weight} ${lineSize}px ${fontFamily}`;
        drawTrackedText(ctx, ln, anchorX, curY + li * step, tracking, align, strokeW);
      });
      if (subText) {
        ctx.font = `500 ${subSize}px ${fontFamily}`;
        ctx.fillStyle = secondaryFill;
        const sy = lines.length ? curY + lines.length * step + 22 * s : curY;
        drawTrackedText(ctx, subText, anchorX, sy, subTracking * 0.7, align, 0);
      }
    } else {
      const size = Math.round(88 * fontScale * s);
      const step = Math.round(102 * fontScale * lineSpacing * s);
      const dotPrefix = settings.showDot ? '• ' : '';
      const lines = titleText.trim()
        ? wrapTextLines(ctx, dotPrefix + titleText.trim(), contentW, fontFamily, size, 'bottom', tracking)
        : [];
      const anchorX = align === 'center' ? w / 2 + offX : align === 'right' ? w - marginX + offX : marginX + offX;
      const bottomLogoPad = hasLogo && wavePos === 'bottom-left' ? logoH + 34 * s : 0;
      const subPad = subText ? subSize + 24 * s : 0;

      ctx.textBaseline = 'bottom';
      ctx.fillStyle = primaryFill;
      ctx.font = `600 ${size}px ${fontFamily}`;
      lines.forEach((ln, li) => {
        const fromBottom = (lines.length - 1 - li) * step;
        drawTrackedText(ctx, ln, anchorX, h - marginY - bottomLogoPad - subPad - fromBottom + offY, tracking, align, strokeW);
      });
      if (subText) {
        ctx.font = `500 ${subSize}px ${fontFamily}`;
        ctx.fillStyle = secondaryFill;
        drawTrackedText(ctx, subText, anchorX, h - marginY - bottomLogoPad + offY, subTracking * 0.7, align, 0);
      }
    }
  }
  ctx.restore();

  if (showSnapGuides && (showSnapGuides.x || showSnapGuides.y)) {
    ctx.save();
    ctx.strokeStyle = 'rgba(59,130,246,0.85)';
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.setLineDash([10 * s, 8 * s]);
    if (showSnapGuides.x) {
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
    }
    if (showSnapGuides.y) {
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (isRounded) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = '#000';
    roundedRectPath(ctx, 0, 0, w, h, cornerRadius);
    ctx.fill();
    ctx.restore();
  }

  if (opaqueBackdrop) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = opaqueBackdrop;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

export function exportCoverDataUrl(params: {
  item: CoverItem;
  index: number;
  settings: CoverSettings;
  resolution: number;
  format: ExportOptions['format'];
  quality: number;
  customLogoImg: HTMLImageElement | null;
  customFontFamily: string | null;
  isLightTheme: boolean;
}): { dataUrl: string; mime: string; ext: string } {
  const canvas = document.createElement('canvas');
  try {
    const mime =
      params.format === 'jpeg' ? 'image/jpeg' : params.format === 'webp' ? 'image/webp' : 'image/png';
    const ext = params.format === 'jpeg' ? 'jpg' : params.format;

    renderCoverCanvas({
      canvas,
      item: params.item,
      index: params.index,
      settings: params.settings,
      customLogoImg: params.customLogoImg,
      customFontFamily: params.customFontFamily,
      fastMode: false,
      targetWidth: params.resolution,
      opaqueBackdrop: params.format === 'jpeg' ? (params.isLightTheme ? '#f4f5f8' : '#0b0c10') : null,
    });

    const q = clamp(params.quality / 100, 0.6, 1);
    return {
      dataUrl: params.format === 'png' ? canvas.toDataURL(mime) : canvas.toDataURL(mime, q),
      mime,
      ext,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function renderGridPreviewCanvas(params: {
  canvas: HTMLCanvasElement;
  items: CoverItem[];
  getEffectiveSettings: (item: CoverItem) => CoverSettings;
  customLogoImg: HTMLImageElement | null;
  customFontFamily: string | null;
  isLightTheme: boolean;
}): void {
  const { canvas, items, getEffectiveSettings, customLogoImg, customFontFamily, isLightTheme } = params;
  const size = 2160;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = isLightTheme ? '#eef1f6' : '#0d0e12';
  ctx.fillRect(0, 0, size, size);

  const gap = 60;
  const pad = 60;
  const cell = (size - pad * 2 - gap * 2) / 3;
  const cellCanvas = document.createElement('canvas');

  try {
    for (let i = 0; i < 9; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = pad + col * (cell + gap);
      const y = pad + row * (cell + gap);
      if (items[i]) {
        const effective: CoverSettings = { ...getEffectiveSettings(items[i]), aspectRatio: '1:1' };
        renderCoverCanvas({
          canvas: cellCanvas,
          item: items[i],
          index: i,
          settings: effective,
          customLogoImg,
          customFontFamily,
          fastMode: false,
          targetWidth: 640,
        });
        ctx.drawImage(cellCanvas, x, y, cell, cell);
      } else {
        ctx.fillStyle = isLightTheme ? '#dfe4ed' : '#181a21';
        roundedRectPath(ctx, x, y, cell, cell, 120);
        ctx.fill();
      }
    }
  } finally {
    cellCanvas.width = 0;
    cellCanvas.height = 0;
  }
}

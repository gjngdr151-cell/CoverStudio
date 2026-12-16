import { clamp } from './color';

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function colorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const rMean = (r1 + r2) * 0.5;
  const wr = 2 + rMean / 256;
  const wg = 4;
  const wb = 2 + (255 - rMean) / 256;
  return Math.sqrt(wr * dr * dr + wg * dg * dg + wb * db * db) / 3;
}

export function detectEdgePalette(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  maxColors = 4
): RgbaColor[] {
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  const samplePixel = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    if (rgba[idx + 3] < 200) return;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const prev = buckets.get(key);
    if (prev) {
      prev.count += 1;
      prev.r += r;
      prev.g += g;
      prev.b += b;
    } else {
      buckets.set(key, { count: 1, r, g, b });
    }
  };

  const stepX = Math.max(1, Math.floor(w / 56));
  const stepY = Math.max(1, Math.floor(h / 56));
  const depthX = Math.max(1, Math.floor(w * 0.3));
  const depthY = Math.max(1, Math.floor(h * 0.3));

  for (let x = 0; x < w; x += stepX) {
    for (let y = 0; y < depthY; y++) {
      if (rgba[(y * w + x) * 4 + 3] >= 200) {
        samplePixel(x, Math.min(h - 1, y + 1));
        break;
      }
    }
    for (let y = h - 1; y >= h - depthY; y--) {
      if (rgba[(y * w + x) * 4 + 3] >= 200) {
        samplePixel(x, Math.max(0, y - 1));
        break;
      }
    }
  }

  for (let y = 0; y < h; y += stepY) {
    for (let x = 0; x < depthX; x++) {
      if (rgba[(y * w + x) * 4 + 3] >= 200) {
        samplePixel(Math.min(w - 1, x + 1), y);
        break;
      }
    }
    for (let x = w - 1; x >= w - depthX; x--) {
      if (rgba[(y * w + x) * 4 + 3] >= 200) {
        samplePixel(Math.max(0, x - 1), y);
        break;
      }
    }
  }

  const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
  if (sorted.length === 0) {
    return [{ r: rgba[0] || 0, g: rgba[1] || 0, b: rgba[2] || 0, a: rgba[3] || 255 }];
  }

  const totalCount = sorted.reduce((acc, s) => acc + s.count, 0);
  const result: RgbaColor[] = [];
  for (const s of sorted) {
    if (result.length > 0 && s.count < totalCount * 0.08) continue;
    const candidate: RgbaColor = {
      r: Math.round(s.r / s.count),
      g: Math.round(s.g / s.count),
      b: Math.round(s.b / s.count),
      a: 255,
    };
    if (!result.some((c) => colorDistance(c.r, c.g, c.b, candidate.r, candidate.g, candidate.b) < 12)) {
      result.push(candidate);
      if (result.length >= maxColors) break;
    }
  }

  return result.length
    ? result
    : [
        {
          r: Math.round(sorted[0].r / sorted[0].count),
          g: Math.round(sorted[0].g / sorted[0].count),
          b: Math.round(sorted[0].b / sorted[0].count),
          a: 255,
        },
      ];
}

function minPaletteDistance(r: number, g: number, b: number, targets: { r: number; g: number; b: number }[]): number {
  let minD = Infinity;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const d = colorDistance(r, g, b, t.r, t.g, t.b);
    if (d < minD) minD = d;
  }
  return minD;
}

export interface CutoutOptions {
  tolerance: number;
  feather: number;
  globalMode: boolean;
  gradientStep?: number;
  removeSpecks?: boolean;
}

export function floodOrGlobalCutout(
  rgba: Uint8ClampedArray,
  alphaMask: Uint8ClampedArray,
  w: number,
  h: number,
  seeds: [number, number][],
  targetColor: { r: number; g: number; b: number } | { r: number; g: number; b: number }[],
  options: CutoutOptions
): Uint8ClampedArray {
  const targets = Array.isArray(targetColor) ? targetColor : [targetColor];
  const total = w * h;
  const out = new Uint8ClampedArray(alphaMask);
  const tol = clamp(options.tolerance, 1, 200);
  const feather = clamp(options.feather, 0, 60);
  const maxDist = tol + feather;
  const gradStep = options.gradientStep ?? 0;

  if (options.globalMode) {
    for (let i = 0; i < total; i++) {
      if (out[i] === 0) continue;
      const p = i * 4;
      if (rgba[p + 3] === 0) {
        out[i] = 0;
        continue;
      }
      const d = minPaletteDistance(rgba[p], rgba[p + 1], rgba[p + 2], targets);
      if (d <= tol) {
        out[i] = 0;
      } else if (feather > 0 && d < maxDist) {
        const factor = (d - tol) / feather;
        const nextAlpha = Math.round(out[i] * factor);
        if (nextAlpha < out[i]) out[i] = nextAlpha;
      }
    }
    return out;
  }

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const enqueueRemoved = (idx: number) => {
    if (visited[idx] !== 2) {
      visited[idx] = 2;
      out[idx] = 0;
      queue[tail++] = idx;
    }
  };

  for (const [sx, sy] of seeds) {
    const cx = clamp(Math.round(sx), 0, w - 1);
    const cy = clamp(Math.round(sy), 0, h - 1);
    const idx = cy * w + cx;
    const p = idx * 4;
    const a = rgba[p + 3];
    if (
      a < 24 ||
      minPaletteDistance(rgba[p], rgba[p + 1], rgba[p + 2], targets) <= tol ||
      (a < 210 && minPaletteDistance(rgba[p], rgba[p + 1], rgba[p + 2], targets) <= maxDist * 1.75)
    ) {
      enqueueRemoved(idx);
    }
  }

  while (head < tail) {
    const cur = queue[head++];
    const p = cur * 4;
    const cr = rgba[p];
    const cg = rgba[p + 1];
    const cb = rgba[p + 2];
    const ca = rgba[p + 3];
    const x = cur % w;
    const y = (cur - x) / w;

    const visitNeighbor = (nIdx: number) => {
      if (visited[nIdx] === 2) return;
      const np = nIdx * 4;
      const na = rgba[np + 3];
      if (na < 24) {
        enqueueRemoved(nIdx);
        return;
      }
      const nr = rgba[np];
      const ng = rgba[np + 1];
      const nb = rgba[np + 2];
      const dist = minPaletteDistance(nr, ng, nb, targets);
      if (dist <= tol) {
        enqueueRemoved(nIdx);
      } else if (na < 215 && dist <= maxDist * 1.85) {
        enqueueRemoved(nIdx);
      } else if (
        gradStep > 0 &&
        ca >= 24 &&
        dist <= tol * 2.15 &&
        colorDistance(cr, cg, cb, nr, ng, nb) <= gradStep
      ) {
        enqueueRemoved(nIdx);
      } else if (feather > 0 && dist < maxDist && visited[nIdx] === 0) {
        const factor = (dist - tol) / feather;
        const nextAlpha = Math.round(out[nIdx] * factor);
        if (nextAlpha < out[nIdx]) out[nIdx] = nextAlpha;
        visited[nIdx] = 1;
      }
    };

    if (x > 0) visitNeighbor(cur - 1);
    if (x < w - 1) visitNeighbor(cur + 1);
    if (y > 0) visitNeighbor(cur - w);
    if (y < h - 1) visitNeighbor(cur + w);
  }

  return out;
}

export function removeSmallSpecks(
  mask: Uint8ClampedArray,
  w: number,
  h: number,
  minAreaRatio = 0.0018,
  alphaThreshold = 20
): Uint8ClampedArray {
  const total = w * h;
  const out = new Uint8ClampedArray(mask);
  const seen = new Uint8Array(total);
  // One flat queue stores every component's pixels. The previous version
  // copied a new Int32Array for each component, creating avoidable allocations.
  const pixelQueue = new Int32Array(total);
  const components: {
    start: number;
    end: number;
    count: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }[] = [];
  let queueTail = 0;
  let maxCount = 0;

  for (let i = 0; i < total; i++) {
    if (seen[i] || out[i] <= alphaThreshold) continue;
    const start = queueTail;
    let head = start;
    seen[i] = 1;
    pixelQueue[queueTail++] = i;
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;

    while (head < queueTail) {
      const cur = pixelQueue[head++];
      const x = cur % w;
      const y = (cur - x) / w;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > 0 && !seen[cur - 1] && out[cur - 1] > alphaThreshold) {
        seen[cur - 1] = 1;
        pixelQueue[queueTail++] = cur - 1;
      }
      if (x < w - 1 && !seen[cur + 1] && out[cur + 1] > alphaThreshold) {
        seen[cur + 1] = 1;
        pixelQueue[queueTail++] = cur + 1;
      }
      if (y > 0 && !seen[cur - w] && out[cur - w] > alphaThreshold) {
        seen[cur - w] = 1;
        pixelQueue[queueTail++] = cur - w;
      }
      if (y < h - 1 && !seen[cur + w] && out[cur + w] > alphaThreshold) {
        seen[cur + w] = 1;
        pixelQueue[queueTail++] = cur + w;
      }
    }

    const count = queueTail - start;
    if (count > maxCount) maxCount = count;
    components.push({
      start,
      end: queueTail,
      count,
      minX,
      maxX,
      minY,
      maxY,
    });
  }

  if (components.length <= 1 || maxCount === 0) return out;
  const minArea = Math.max(4, Math.round(total * minAreaRatio));
  const thinLimit = Math.max(2, Math.round(Math.min(w, h) * 0.012));

  for (const comp of components) {
    if (comp.count === maxCount) continue;
    const bw = comp.maxX - comp.minX + 1;
    const bh = comp.maxY - comp.minY + 1;
    const tiny = comp.count < minArea && comp.count < maxCount * 0.04;
    const sliver = (bh <= thinLimit && bw > bh * 10) || (bw <= thinLimit && bh > bw * 10);
    if (tiny || sliver) {
      for (let j = comp.start; j < comp.end; j++) {
        out[pixelQueue[j]] = 0;
      }
    }
  }

  return out;
}

export function autoCutout(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  options: CutoutOptions
): { mask: Uint8ClampedArray; detectedColor: RgbaColor; palette: RgbaColor[] } {
  const total = w * h;
  const baseMask = new Uint8ClampedArray(total);
  for (let i = 0; i < total; i++) baseMask[i] = rgba[i * 4 + 3];

  const palette = detectEdgePalette(rgba, w, h, 4);
  const detectedColor = palette[0];
  const seeds: [number, number][] = [];
  for (let x = 0; x < w; x++) seeds.push([x, 0], [x, h - 1]);
  for (let y = 1; y < h - 1; y++) seeds.push([0, y], [w - 1, y]);

  let mask = floodOrGlobalCutout(rgba, baseMask, w, h, seeds, palette, {
    ...options,
    gradientStep: options.gradientStep ?? Math.min(26, Math.max(8, Math.round(options.tolerance * 0.35))),
  });
  if (options.removeSpecks !== false && w >= 32 && h >= 32) {
    mask = removeSmallSpecks(mask, w, h);
  }
  return { mask, detectedColor, palette };
}

export function manualBgCutout(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  preset: 'white' | 'black',
  tolerance: number,
  feather: number,
  globalMode: boolean
): Uint8ClampedArray {
  const total = w * h;
  const baseMask = new Uint8ClampedArray(total);
  for (let i = 0; i < total; i++) baseMask[i] = rgba[i * 4 + 3];
  const color = preset === 'white' ? { r: 255, g: 255, b: 255 } : { r: 0, g: 0, b: 0 };
  const seeds: [number, number][] = [];
  for (let x = 0; x < w; x++) seeds.push([x, 0], [x, h - 1]);
  for (let y = 1; y < h - 1; y++) seeds.push([0, y], [w - 1, y]);

  let mask = floodOrGlobalCutout(rgba, baseMask, w, h, seeds, color, {
    tolerance,
    feather,
    globalMode,
    gradientStep: Math.min(18, Math.round(tolerance * 0.25)),
  });
  if (w >= 32 && h >= 32) {
    mask = removeSmallSpecks(mask, w, h);
  }
  return mask;
}

function erodeAlphaEdges(mask: Uint8ClampedArray, w: number, h: number, strength: number): Uint8ClampedArray {
  if (strength <= 0) return new Uint8ClampedArray(mask);
  const out = new Uint8ClampedArray(mask);
  const s = clamp(strength, 0, 1);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const a = mask[idx];
      if (a === 0) continue;
      if (Math.min(mask[idx - 1], mask[idx + 1], mask[idx - w], mask[idx + w]) < 40 && a > 0) {
        const avg = (mask[idx - 1] + mask[idx + 1] + mask[idx - w] + mask[idx + w] + a * 2) / 6;
        out[idx] = Math.round(a * (1 - s) + avg * s);
      }
    }
  }
  return out;
}

export function defringeEdges(
  rgba: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  w: number,
  h: number,
  amount01: number,
  outBuf?: Uint8ClampedArray
): Uint8ClampedArray {
  const total = w * h;
  const amount = clamp(amount01, 0, 1);
  const out = outBuf && outBuf.length === total * 4 ? outBuf : new Uint8ClampedArray(total * 4);
  const cleanMask = amount > 0 ? erodeAlphaEdges(mask, w, h, amount * 0.85) : mask;

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    out[p] = rgba[p];
    out[p + 1] = rgba[p + 1];
    out[p + 2] = rgba[p + 2];
    out[p + 3] = cleanMask[i];
  }

  if (amount <= 0.05) return out;

  const offsets = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const a = cleanMask[idx];
      if (a === 0 || a >= 235) continue;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      for (let k = 0; k < 8; k++) {
        const nIdx = idx + offsets[k];
        if (mask[nIdx] >= 240) {
          const np = nIdx * 4;
          sr += rgba[np];
          sg += rgba[np + 1];
          sb += rgba[np + 2];
          count++;
        }
      }
      if (count > 0) {
        const blend = amount * (1 - a / 255) * 0.9;
        const p = idx * 4;
        out[p] = Math.round(rgba[p] * (1 - blend) + (sr / count) * blend);
        out[p + 1] = Math.round(rgba[p + 1] * (1 - blend) + (sg / count) * blend);
        out[p + 2] = Math.round(rgba[p + 2] * (1 - blend) + (sb / count) * blend);
      }
    }
  }

  return out;
}

export function invertMask(rgba: Uint8ClampedArray, mask: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(mask.length);
  for (let i = 0; i < mask.length; i++) {
    const origAlpha = rgba[i * 4 + 3];
    out[i] = origAlpha < 10 ? 0 : Math.min(origAlpha, 255 - mask[i]);
  }
  return out;
}

/**
 * Convert the brush diameter shown in the UI into a radius in working-image
 * pixels. The cutout canvas is capped at 2048 px, so this remains predictable
 * on both small and large source images.
 */
export function getCutoutBrushRadius(sizePx: number): number {
  return Math.max(1, clamp(sizePx, 1, 256) / 2);
}

export function applyBrushStroke(
  rgba: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  mode: 'erase' | 'restore',
  hardness = 0.72
): void {
  const r = Math.max(1, radius);
  const rSq = r * r;
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / Math.max(1, r * 0.28)));
  const hardR = r * clamp(hardness, 0.1, 0.98);

  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;
    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(w - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(h - 1, Math.ceil(cy + r));

    for (let py = minY; py <= maxY; py++) {
      const dy = py - cy;
      const row = py * w;
      for (let px = minX; px <= maxX; px++) {
        const dx = px - cx;
        const dSq = dx * dx + dy * dy;
        if (dSq > rSq) continue;
        const d = Math.sqrt(dSq);
        const weight = d <= hardR ? 1 : 1 - (d - hardR) / Math.max(1e-4, r - hardR);
        const idx = row + px;
        if (mode === 'erase') {
          const next = Math.round(mask[idx] * (1 - weight));
          if (next < mask[idx]) mask[idx] = next;
        } else {
          const origA = rgba[idx * 4 + 3];
          const next = Math.round(mask[idx] + (origA - mask[idx]) * weight);
          if (next > mask[idx]) mask[idx] = next;
        }
      }
    }
  }
}

export function findAlphaBounds(
  mask: Uint8ClampedArray,
  w: number,
  h: number,
  alphaThreshold = 12,
  pad = 2
): { x: number; y: number; width: number; height: number } {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (mask[row + x] > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, width: w, height: h };
  }
  const x = Math.max(0, minX - pad);
  const y = Math.max(0, minY - pad);
  const right = Math.min(w - 1, maxX + pad);
  const bottom = Math.min(h - 1, maxY + pad);
  return { x, y, width: right - x + 1, height: bottom - y + 1 };
}


/**
 * Gently smooth only partially-transparent pixels along a cutout boundary.
 * RGB channels remain untouched, so the object's original colors and details
 * are preserved. The input/output buffer can be the same array.
 */
export function smoothCutoutAlphaEdges(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  strength01: number,
  outBuf?: Uint8ClampedArray
): Uint8ClampedArray {
  const total = w * h;
  const out =
    outBuf && outBuf.length === total * 4
      ? outBuf
      : new Uint8ClampedArray(rgba);
  if (out !== rgba) out.set(rgba);
  const strength = clamp(strength01, 0, 1);
  if (strength <= 0 || w < 3 || h < 3) return out;

  const sourceAlpha = new Uint8ClampedArray(total);
  for (let i = 0; i < total; i++) sourceAlpha[i] = rgba[i * 4 + 3];

  // A compact Gaussian 3x3 kernel softens stair-stepped alpha transitions
  // without blurring the object's RGB detail or touching fully opaque areas.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const alpha = sourceAlpha[idx];
      // Only soften pixels belonging to the object. Including fully opaque
      // boundary pixels removes stair-steps even when the mask has no feather;
      // leaving zero-alpha pixels untouched avoids revealing RGB from the old
      // background outside the silhouette.
      if (alpha === 0) continue;

      let weighted = 0;
      let weightTotal = 0;
      let minNeighbor = 255;
      let maxNeighbor = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const neighbor = sourceAlpha[idx + oy * w + ox];
          const weight = ox === 0 && oy === 0 ? 4 : ox === 0 || oy === 0 ? 2 : 1;
          weighted += neighbor * weight;
          weightTotal += weight;
          if (neighbor < minNeighbor) minNeighbor = neighbor;
          if (neighbor > maxNeighbor) maxNeighbor = neighbor;
        }
      }
      // Skip flat opaque regions; process both partially transparent pixels
      // and opaque pixels that border transparent/partially transparent areas.
      if (minNeighbor === maxNeighbor) continue;
      const softened = weighted / weightTotal;
      out[idx * 4 + 3] = Math.round(alpha * (1 - strength) + softened * strength);
    }
  }
  return out;
}

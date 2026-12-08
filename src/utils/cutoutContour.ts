import { clamp } from './color';

export interface Point2D {
  x: number;
  y: number;
}

export interface CutoutContourPart {
  id: string;
  outer: Point2D[];
  holes: Point2D[][];
  area: number;
  maxSdf: number;
}

export interface CutoutSdfField {
  width: number;
  height: number;
  scaleToWorld: number;
  offsetX: number;
  offsetY: number;
  values: Float32Array;
  maxSdf: number;
  sample: (wx: number, wy: number) => number;
}

export interface CutoutContourExtractionResult {
  parts: CutoutContourPart[];
  sdf: CutoutSdfField | null;
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  analysisWidth: number;
  analysisHeight: number;
  error?: string;
}

export interface CutoutContourOptions {
  maxDim?: number;
  alphaThreshold?: number;
  minLoopAreaPx?: number;
  simplifyEpsilonWorld?: number;
  smoothPasses?: number;
}

// =============================================================================
// Fast O(N) 2D Euclidean Distance Transform (Felzenszwalb & Huttenlocher)
// =============================================================================

function edt1D(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -1e12;
  z[1] = 1e12;
  for (let q = 1; q < n; q++) {
    const fq = f[q];
    let s = (fq + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k] && k > 0) {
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

function edt2D(binaryMask: Uint8Array, w: number, h: number, targetValue: 0 | 1): Float32Array {
  const INF = 1e10;
  const distSq = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    distSq[i] = binaryMask[i] === targetValue ? 0 : INF;
  }

  const maxDim = Math.max(w, h);
  const f = new Float32Array(maxDim);
  const d = new Float32Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float32Array(maxDim + 1);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) f[x] = distSq[row + x];
    edt1D(f, w, d, v, z);
    for (let x = 0; x < w; x++) distSq[row + x] = d[x];
  }

  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = distSq[y * w + x];
    edt1D(f, h, d, v, z);
    for (let y = 0; y < h; y++) distSq[y * w + x] = Math.sqrt(Math.max(0, d[y]));
  }

  return distSq;
}

// =============================================================================
// 2D Geometry Helpers (Area, Point-in-Polygon, Self-Intersection, Simplification)
// =============================================================================

export function polygonSignedArea(pts: readonly Point2D[]): number {
  let sum = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function isPointInRing(px: number, py: number, ring: readonly Point2D[]): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function segmentsProperlyIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const cross = (p: Point2D, q: Point2D, r: Point2D) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);

  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);

  if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) &&
      ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) {
    return true;
  }
  return false;
}

export function hasSelfIntersection(ring: readonly Point2D[]): boolean {
  const n = ring.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = ring[j];
      const d = ring[(j + 1) % n];
      if (segmentsProperlyIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

function pointSegmentDistance(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

function rdpOpen(pts: readonly Point2D[], eps: number): Point2D[] {
  if (pts.length <= 2) return pts.map((p) => ({ ...p }));
  const first = pts[0];
  const last = pts[pts.length - 1];
  let maxDist = -1;
  let maxIdx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointSegmentDistance(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > eps) {
    const left = rdpOpen(pts.slice(0, maxIdx + 1), eps);
    const right = rdpOpen(pts.slice(maxIdx), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [{ ...first }, { ...last }];
}

function simplifyClosedLoop(rawPts: readonly Point2D[], epsilon: number): Point2D[] {
  if (rawPts.length <= 4) return rawPts.map((p) => ({ ...p }));
  // Split at two farthest points from centroid/opposite extremes to preserve closed loop symmetry
  let minIdx = 0;
  let maxIdx = 0;
  for (let i = 1; i < rawPts.length; i++) {
    if (rawPts[i].x < rawPts[minIdx].x || (rawPts[i].x === rawPts[minIdx].x && rawPts[i].y < rawPts[minIdx].y)) {
      minIdx = i;
    }
    if (rawPts[i].x > rawPts[maxIdx].x || (rawPts[i].x === rawPts[maxIdx].x && rawPts[i].y > rawPts[maxIdx].y)) {
      maxIdx = i;
    }
  }
  if (minIdx === maxIdx) {
    maxIdx = (minIdx + Math.floor(rawPts.length / 2)) % rawPts.length;
  }

  const ordered: Point2D[] = [];
  for (let k = 0; k < rawPts.length; k++) {
    ordered.push(rawPts[(minIdx + k) % rawPts.length]);
  }
  const splitIdx = (maxIdx - minIdx + rawPts.length) % rawPts.length;
  if (splitIdx <= 1 || splitIdx >= ordered.length - 1) {
    return rawPts.map((p) => ({ ...p }));
  }

  const partA = rdpOpen(ordered.slice(0, splitIdx + 1), epsilon);
  const partB = rdpOpen([...ordered.slice(splitIdx), ordered[0]], epsilon);
  const merged = [...partA.slice(0, -1), ...partB.slice(0, -1)];

  // Remove near-collinear & near-duplicate vertices
  const cleaned: Point2D[] = [];
  for (let i = 0; i < merged.length; i++) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(merged[i].x - prev.x, merged[i].y - prev.y) > 1e-5) {
      cleaned.push(merged[i]);
    }
  }
  if (cleaned.length >= 3) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 1e-5) cleaned.pop();
  }
  return cleaned;
}

function taubinSmoothClosedLoop(pts: readonly Point2D[], passes: number): Point2D[] {
  if (pts.length < 5 || passes <= 0) return pts.map((p) => ({ ...p }));
  let curr = pts.map((p) => ({ ...p }));
  const lambda = 0.45;
  const mu = -0.47;

  const step = (arr: Point2D[], factor: number): Point2D[] => {
    const n = arr.length;
    return arr.map((p, i) => {
      const prev = arr[(i - 1 + n) % n];
      const next = arr[(i + 1) % n];
      const avgX = (prev.x + next.x) * 0.5;
      const avgY = (prev.y + next.y) * 0.5;
      return {
        x: p.x + factor * (avgX - p.x),
        y: p.y + factor * (avgY - p.y),
      };
    });
  };

  for (let p = 0; p < passes; p++) {
    curr = step(curr, lambda);
    curr = step(curr, mu);
  }
  return curr;
}

// =============================================================================
// Alpha Grid Cleaning + Marching Squares Extraction
// =============================================================================

function removeTinyIsolatedComponents(
  binary: Uint8Array,
  w: number,
  h: number,
  minPixels: number,
): Uint8Array {
  const total = w * h;
  const out = new Uint8Array(binary);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const comps: { pixels: Int32Array; count: number }[] = [];
  let maxCount = 0;

  for (let i = 0; i < total; i++) {
    if (visited[i] || out[i] === 0) continue;
    let head = 0;
    let tail = 0;
    visited[i] = 1;
    queue[tail++] = i;
    while (head < tail) {
      const cur = queue[head++];
      const x = cur % w;
      const y = (cur - x) / w;
      if (x > 0 && !visited[cur - 1] && out[cur - 1]) {
        visited[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (x < w - 1 && !visited[cur + 1] && out[cur + 1]) {
        visited[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (y > 0 && !visited[cur - w] && out[cur - w]) {
        visited[cur - w] = 1;
        queue[tail++] = cur - w;
      }
      if (y < h - 1 && !visited[cur + w] && out[cur + w]) {
        visited[cur + w] = 1;
        queue[tail++] = cur + w;
      }
    }
    if (tail > maxCount) maxCount = tail;
    comps.push({ pixels: queue.slice(0, tail), count: tail });
  }

  for (const c of comps) {
    if (c.count === maxCount) continue;
    if (c.count < minPixels) {
      for (let j = 0; j < c.pixels.length; j++) out[c.pixels[j]] = 0;
    }
  }
  return out;
}

function buildWorldSdfField(
  binary: Uint8Array,
  pw: number,
  ph: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): CutoutSdfField {
  const distIn = edt2D(binary, pw, ph, 0);
  const distOut = edt2D(binary, pw, ph, 1);

  const bw = Math.max(1, maxX - minX + 1);
  const bh = Math.max(1, maxY - minY + 1);
  const maxSpan = Math.max(bw, bh);
  const scaleToWorld = 2.0 / maxSpan;
  const centerX = (minX + maxX + 1) * 0.5;
  const centerY = (minY + maxY + 1) * 0.5;

  const sdfValues = new Float32Array(pw * ph);
  let maxSdf = 0;
  for (let i = 0; i < pw * ph; i++) {
    // Shift by 0.5 px at interface so boundary sits cleanly at SDF = 0
    const pxSigned = binary[i] === 1 ? Math.max(0, distIn[i] - 0.5) : -Math.max(0, distOut[i] - 0.5);
    const worldVal = pxSigned * scaleToWorld;
    sdfValues[i] = worldVal;
    if (worldVal > maxSdf) maxSdf = worldVal;
  }

  const sample = (wx: number, wy: number): number => {
    const gx = wx / scaleToWorld + centerX - 0.5;
    const gy = centerY - wy / scaleToWorld - 0.5;
    const x0 = clamp(Math.floor(gx), 0, pw - 2);
    const y0 = clamp(Math.floor(gy), 0, ph - 2);
    const tx = clamp(gx - x0, 0, 1);
    const ty = clamp(gy - y0, 0, 1);
    const row0 = y0 * pw;
    const row1 = (y0 + 1) * pw;
    const v00 = sdfValues[row0 + x0];
    const v10 = sdfValues[row0 + x0 + 1];
    const v01 = sdfValues[row1 + x0];
    const v11 = sdfValues[row1 + x0 + 1];
    const top = v00 + (v10 - v00) * tx;
    const bot = v01 + (v11 - v01) * tx;
    return top + (bot - top) * ty;
  };

  return {
    width: pw,
    height: ph,
    scaleToWorld,
    offsetX: centerX,
    offsetY: centerY,
    values: sdfValues,
    maxSdf,
    sample,
  };
}

function traceMarchingSquaresLoops(
  scalarField: Float32Array,
  pw: number,
  ph: number,
): Point2D[][] {
  const edgeVertexMap = new Map<string, number>();
  const vertices: Point2D[] = [];
  const adjacency = new Map<number, number[]>();

  const getEdgeVertex = (type: 'h' | 'v', gx: number, gy: number): number => {
    const key = `${type}:${gx},${gy}`;
    const existing = edgeVertexMap.get(key);
    if (existing !== undefined) return existing;

    let vx = gx;
    let vy = gy;
    if (type === 'h') {
      const v0 = scalarField[gy * pw + gx];
      const v1 = scalarField[gy * pw + gx + 1];
      const denom = v1 - v0;
      const t = Math.abs(denom) > 1e-6 ? clamp((0.5 - v0) / denom, 0.14, 0.86) : 0.5;
      vx = gx + t + 0.5;
      vy = gy + 0.5;
    } else {
      const v0 = scalarField[gy * pw + gx];
      const v1 = scalarField[(gy + 1) * pw + gx];
      const denom = v1 - v0;
      const t = Math.abs(denom) > 1e-6 ? clamp((0.5 - v0) / denom, 0.14, 0.86) : 0.5;
      vx = gx + 0.5;
      vy = gy + t + 0.5;
    }

    const idx = vertices.length;
    vertices.push({ x: vx, y: vy });
    edgeVertexMap.set(key, idx);
    return idx;
  };

  const connect = (u: number, v: number) => {
    let listU = adjacency.get(u);
    if (!listU) {
      listU = [];
      adjacency.set(u, listU);
    }
    listU.push(v);

    let listV = adjacency.get(v);
    if (!listV) {
      listV = [];
      adjacency.set(v, listV);
    }
    listV.push(u);
  };

  type Side = 'N' | 'E' | 'S' | 'W';
  const sideToVertex = (side: Side, x: number, y: number): number => {
    switch (side) {
      case 'N':
        return getEdgeVertex('h', x, y);
      case 'S':
        return getEdgeVertex('h', x, y + 1);
      case 'W':
        return getEdgeVertex('v', x, y);
      case 'E':
        return getEdgeVertex('v', x + 1, y);
    }
  };

  for (let y = 0; y < ph - 1; y++) {
    const r0 = y * pw;
    const r1 = (y + 1) * pw;
    for (let x = 0; x < pw - 1; x++) {
      const tl = scalarField[r0 + x];
      const tr = scalarField[r0 + x + 1];
      const br = scalarField[r1 + x + 1];
      const bl = scalarField[r1 + x];

      const code =
        (tl >= 0.5 ? 8 : 0) |
        (tr >= 0.5 ? 4 : 0) |
        (br >= 0.5 ? 2 : 0) |
        (bl >= 0.5 ? 1 : 0);

      if (code === 0 || code === 15) continue;

      let pairs: [Side, Side][] = [];
      switch (code) {
        case 1:
        case 14:
          pairs = [['W', 'S']];
          break;
        case 2:
        case 13:
          pairs = [['S', 'E']];
          break;
        case 3:
        case 12:
          pairs = [['W', 'E']];
          break;
        case 4:
        case 11:
          pairs = [['N', 'E']];
          break;
        case 5: {
          const center = 0.25 * (tl + tr + br + bl);
          pairs =
            center >= 0.5
              ? [
                  ['W', 'N'],
                  ['S', 'E'],
                ]
              : [
                  ['W', 'S'],
                  ['N', 'E'],
                ];
          break;
        }
        case 6:
        case 9:
          pairs = [['N', 'S']];
          break;
        case 7:
        case 8:
          pairs = [['W', 'N']];
          break;
        case 10: {
          const center = 0.25 * (tl + tr + br + bl);
          pairs =
            center >= 0.5
              ? [
                  ['N', 'E'],
                  ['W', 'S'],
                ]
              : [
                  ['W', 'N'],
                  ['S', 'E'],
                ];
          break;
        }
      }

      for (const [sa, sb] of pairs) {
        connect(sideToVertex(sa, x, y), sideToVertex(sb, x, y));
      }
    }
  }

  const visitedVerts = new Uint8Array(vertices.length);
  const loops: Point2D[][] = [];

  for (let start = 0; start < vertices.length; start++) {
    if (visitedVerts[start]) continue;
    const neighbors = adjacency.get(start);
    if (!neighbors || neighbors.length === 0) continue;

    const loop: Point2D[] = [];
    let prev = -1;
    let curr = start;

    while (curr !== -1 && !visitedVerts[curr]) {
      visitedVerts[curr] = 1;
      loop.push(vertices[curr]);
      const nextList = adjacency.get(curr) || [];
      let next = -1;
      for (const cand of nextList) {
        if (cand !== prev && !visitedVerts[cand]) {
          next = cand;
          break;
        }
      }
      prev = curr;
      curr = next;
    }

    if (loop.length >= 3) {
      loops.push(loop);
    }
  }

  return loops;
}

// =============================================================================
// Public Extraction Pipeline
// =============================================================================

export function extractContoursFromAlphaMask(
  alphaMask: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options?: CutoutContourOptions,
): CutoutContourExtractionResult {
  const w = Math.max(0, Math.round(width));
  const h = Math.max(0, Math.round(height));
  if (w < 2 || h < 2 || alphaMask.length < w * h) {
    return {
      parts: [],
      sdf: null,
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      analysisWidth: w,
      analysisHeight: h,
      error: 'Недостаточный размер изображения для построения 3D-геометрии.',
    };
  }

  const threshold = clamp(options?.alphaThreshold ?? 128, 16, 240);
  const pad = 3;
  const pw = w + pad * 2;
  const ph = h + pad * 2;

  const rawBinary = new Uint8Array(pw * ph);
  let fgCount = 0;
  for (let y = 0; y < h; y++) {
    const srcRow = y * w;
    const dstRow = (y + pad) * pw + pad;
    for (let x = 0; x < w; x++) {
      if (alphaMask[srcRow + x] >= threshold) {
        rawBinary[dstRow + x] = 1;
        fgCount++;
      }
    }
  }

  if (fgCount < 4) {
    return {
      parts: [],
      sdf: null,
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      analysisWidth: w,
      analysisHeight: h,
      error: 'На изображении нет непрозрачного объекта для 3D-преобразования.',
    };
  }

  const minComponentPx = Math.max(4, Math.round(w * h * 0.0006));
  const cleanedBinary = removeTinyIsolatedComponents(rawBinary, pw, ph, minComponentPx);

  let minX = pw;
  let minY = ph;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < ph; y++) {
    const row = y * pw;
    for (let x = 0; x < pw; x++) {
      if (cleanedBinary[row + x] === 1) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      parts: [],
      sdf: null,
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      analysisWidth: w,
      analysisHeight: h,
      error: 'После очистки мелкого шума не осталось контура для построения 3D-объекта.',
    };
  }

  // Smooth scalar alpha slightly while keeping solid interior intact for anti-aliased Marching Squares
  const scalarField = new Float32Array(pw * ph);
  for (let y = 1; y < ph - 1; y++) {
    const r = y * pw;
    for (let x = 1; x < pw - 1; x++) {
      const center = cleanedBinary[r + x];
      const nSum =
        cleanedBinary[r + x - 1] +
        cleanedBinary[r + x + 1] +
        cleanedBinary[r - pw + x] +
        cleanedBinary[r + pw + x];
      // Preserve single-pixel thin bridges (if center===1, stay >= 0.56 even on thin 1px stems)
      const val = center === 1 ? 0.56 + 0.11 * nSum : 0.1 * nSum;
      scalarField[r + x] = val;
    }
  }

  const sdf = buildWorldSdfField(cleanedBinary, pw, ph, minX, minY, maxX, maxY);
  const pxLoops = traceMarchingSquaresLoops(scalarField, pw, ph);

  const minLoopAreaPx = options?.minLoopAreaPx ?? 3.5;
  const simplifyEps = options?.simplifyEpsilonWorld ?? 0.011;
  const smoothPasses = options?.smoothPasses ?? 1;

  interface LoopCandidate {
    pts: Point2D[];
    absArea: number;
    parentIdx: number;
    depth: number;
  }

  const candidates: LoopCandidate[] = [];
  for (const pxLoop of pxLoops) {
    const pxArea = Math.abs(polygonSignedArea(pxLoop));
    if (pxArea < minLoopAreaPx) continue;

    // Map pixel-grid coordinates -> centered 3D XY world coordinates (+Y up)
    const worldPts = pxLoop.map((p) => ({
      x: (p.x - sdf.offsetX) * sdf.scaleToWorld,
      y: (sdf.offsetY - p.y) * sdf.scaleToWorld,
    }));

    // Simplify while strictly preventing self-intersections
    let processed = simplifyClosedLoop(worldPts, simplifyEps);
    if (processed.length < 3 || hasSelfIntersection(processed)) {
      processed = simplifyClosedLoop(worldPts, simplifyEps * 0.4);
    }
    if (processed.length < 3 || hasSelfIntersection(processed)) {
      processed = worldPts;
    }

    if (smoothPasses > 0 && processed.length >= 6) {
      const smoothed = taubinSmoothClosedLoop(processed, smoothPasses);
      if (!hasSelfIntersection(smoothed) && Math.abs(polygonSignedArea(smoothed)) > 1e-6) {
        processed = smoothed;
      }
    }

    const absArea = Math.abs(polygonSignedArea(processed));
    if (processed.length >= 3 && absArea > 1e-6) {
      candidates.push({ pts: processed, absArea, parentIdx: -1, depth: 0 });
    }
  }

  if (candidates.length === 0) {
    return {
      parts: [],
      sdf,
      bounds: { minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
      analysisWidth: w,
      analysisHeight: h,
      error: 'Контур объекта слишком мал или распадается — не удалось сформировать замкнутую 3D-форму.',
    };
  }

  // Largest loop first so nesting always matches smallest enclosing ancestor cleanly
  candidates.sort((a, b) => b.absArea - a.absArea);

  for (let i = 0; i < candidates.length; i++) {
    const testPt = candidates[i].pts[0];
    let bestParent = -1;
    let depth = 0;
    for (let j = 0; j < i; j++) {
      if (isPointInRing(testPt.x, testPt.y, candidates[j].pts)) {
        bestParent = j;
        depth = candidates[j].depth + 1;
      }
    }
    candidates[i].parentIdx = bestParent;
    candidates[i].depth = depth;
  }

  const parts: CutoutContourPart[] = [];
  const outerMap = new Map<number, CutoutContourPart>();

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (cand.depth % 2 === 0) {
      // Even nesting depth -> Outer shell (ensure CCW orientation: area > 0)
      const area = polygonSignedArea(cand.pts);
      const outer = area >= 0 ? cand.pts : [...cand.pts].reverse();
      const part: CutoutContourPart = {
        id: `part_${parts.length}`,
        outer,
        holes: [],
        area: Math.abs(area),
        maxSdf: sdf.maxSdf,
      };
      parts.push(part);
      outerMap.set(i, part);
    } else if (cand.parentIdx !== -1) {
      // Odd nesting depth -> Hole belonging to its immediate outer ancestor (ensure CW orientation: area < 0)
      const parentPart = outerMap.get(cand.parentIdx);
      if (parentPart) {
        const area = polygonSignedArea(cand.pts);
        const hole = area <= 0 ? cand.pts : [...cand.pts].reverse();
        parentPart.holes.push(hole);
        parentPart.area = Math.max(0, parentPart.area - Math.abs(area));
      }
    }
  }

  // Sort parts largest-first
  parts.sort((a, b) => b.area - a.area);

  return {
    parts,
    sdf,
    bounds: {
      minX: Math.max(0, minX - pad),
      minY: Math.max(0, minY - pad),
      maxX: Math.min(w - 1, maxX - pad),
      maxY: Math.min(h - 1, maxY - pad),
      width: maxX - minX + 1,
      height: maxY - minY + 1,
    },
    analysisWidth: w,
    analysisHeight: h,
  };
}

export function extractContoursFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: CutoutContourOptions,
): CutoutContourExtractionResult {
  const total = width * height;
  if (rgba.length < total * 4) {
    return {
      parts: [],
      sdf: null,
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      analysisWidth: width,
      analysisHeight: height,
      error: 'Некорректные пиксельные данные изображения.',
    };
  }
  const alpha = new Uint8ClampedArray(total);
  for (let i = 0; i < total; i++) {
    alpha[i] = rgba[i * 4 + 3];
  }
  return extractContoursFromAlphaMask(alpha, width, height, options);
}

export function extractContoursFromImageElement(
  img: HTMLImageElement,
  options?: CutoutContourOptions,
): CutoutContourExtractionResult {
  if (typeof document === 'undefined') {
    return {
      parts: [],
      sdf: null,
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      analysisWidth: 0,
      analysisHeight: 0,
      error: 'HTML Canvas недоступен в текущей среде.',
    };
  }
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (!nw || !nh) {
    return {
      parts: [],
      sdf: null,
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      analysisWidth: 0,
      analysisHeight: 0,
      error: 'Изображение ещё не загружено.',
    };
  }

  const maxDim = clamp(options?.maxDim ?? 192, 48, 320);
  const ratio = Math.min(1, maxDim / Math.max(nw, nh));
  const aw = Math.max(8, Math.round(nw * ratio));
  const ah = Math.max(8, Math.round(nh * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = aw;
  canvas.height = ah;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return {
        parts: [],
        sdf: null,
        bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
        analysisWidth: aw,
        analysisHeight: ah,
        error: 'Не удалось создать 2D-контекст анализа изображения.',
      };
    }

    ctx.clearRect(0, 0, aw, ah);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, aw, ah);
    const imgData = ctx.getImageData(0, 0, aw, ah);
    return extractContoursFromRgba(imgData.data, aw, ah, options);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

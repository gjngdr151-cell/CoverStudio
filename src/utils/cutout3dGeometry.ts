import * as THREE from 'three';
import { clamp } from './color';
import {
  type CutoutContourExtractionResult,
  type CutoutContourPart,
  type CutoutSdfField,
  type Point2D,
  isPointInRing,
  polygonSignedArea,
} from './cutoutContour';

export type Cutout3DMaterialId = 'liquidGlass' | 'chrome' | 'metal' | 'plastic';
export type Cutout3DQualityId = 'fast' | 'balanced' | 'high';

export interface Cutout3DParams {
  material: Cutout3DMaterialId;
  color: string;
  depth: number;          // 0.08 .. 0.70 (total depth factor)
  bevelRadius: number;    // 0.01 .. 0.28 (world SDF bevel width)
  bevelStrength: number;  // 0 .. 1
  reliefHeight: number;   // 0 .. 1 (smoothstep dome height factor)
  roughness: number;      // 0.02 .. 0.92
  envIntensity: number;   // 0.4 .. 3.0
  glassOpacity: number;   // 0.12 .. 0.92
  quality: Cutout3DQualityId;
  rotX: number;           // deg -65 .. 65
  rotY: number;           // deg -65 .. 65
  rotZ: number;           // deg -180 .. 180
  zoom: number;           // 0.55 .. 1.9
}

export const DEFAULT_CUTOUT3D_PARAMS: Cutout3DParams = {
  material: 'liquidGlass',
  color: '#dceeff',
  depth: 0.28,
  bevelRadius: 0.11,
  bevelStrength: 0.82,
  reliefHeight: 0.46,
  roughness: 0.08,
  envIntensity: 1.75,
  glassOpacity: 0.34,
  quality: 'balanced',
  rotX: 16,
  rotY: -22,
  rotZ: 0,
  zoom: 1.0,
};

export interface Cutout3DMaterialPresetMeta {
  id: Cutout3DMaterialId;
  label: string;
  sub: string;
  defaultColor: string;
  defaultRoughness: number;
  defaultEnvIntensity: number;
}

export const CUTOUT3D_MATERIAL_OPTIONS: Cutout3DMaterialPresetMeta[] = [
  {
    id: 'liquidGlass',
    label: 'Жидкое стекло',
    sub: 'Прозрачное объёмное стекло (Liquid Glass)',
    defaultColor: '#dceeff',
    defaultRoughness: 0.08,
    defaultEnvIntensity: 1.85,
  },
  {
    id: 'chrome',
    label: 'Хром',
    sub: 'Зеркальный чистый глянец',
    defaultColor: '#eef3fa',
    defaultRoughness: 0.04,
    defaultEnvIntensity: 2.15,
  },
  {
    id: 'metal',
    label: 'Металл',
    sub: 'Шлифованный титан / золото',
    defaultColor: '#d0d7e2',
    defaultRoughness: 0.28,
    defaultEnvIntensity: 1.55,
  },
  {
    id: 'plastic',
    label: 'Пластик',
    sub: 'Плотный глянцевый полимер',
    defaultColor: '#3b82f6',
    defaultRoughness: 0.22,
    defaultEnvIntensity: 1.25,
  },
];

const VALID_MATERIALS = new Set<Cutout3DMaterialId>(['liquidGlass', 'chrome', 'metal', 'plastic']);
const VALID_QUALITY = new Set<Cutout3DQualityId>(['fast', 'balanced', 'high']);
const HEX_RE = /^#[0-9a-f]{6}$/i;

export function sanitizeCutout3DParams(raw: unknown): Cutout3DParams {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_CUTOUT3D_PARAMS;
  const num = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    material: VALID_MATERIALS.has(obj.material as Cutout3DMaterialId)
      ? (obj.material as Cutout3DMaterialId)
      : d.material,
    color: typeof obj.color === 'string' && HEX_RE.test(obj.color.trim()) ? obj.color.trim().toLowerCase() : d.color,
    depth: num(obj.depth, 0.08, 0.72, d.depth),
    bevelRadius: num(obj.bevelRadius, 0.01, 0.28, d.bevelRadius),
    bevelStrength: num(obj.bevelStrength, 0, 1, d.bevelStrength),
    reliefHeight: num(obj.reliefHeight, 0, 1, d.reliefHeight),
    roughness: num(obj.roughness, 0.02, 0.92, d.roughness),
    envIntensity: num(obj.envIntensity, 0.4, 3.0, d.envIntensity),
    glassOpacity: num(obj.glassOpacity, 0.12, 0.92, d.glassOpacity),
    quality: VALID_QUALITY.has(obj.quality as Cutout3DQualityId)
      ? (obj.quality as Cutout3DQualityId)
      : d.quality,
    rotX: num(obj.rotX, -65, 65, d.rotX),
    rotY: num(obj.rotY, -65, 65, d.rotY),
    rotZ: num(obj.rotZ, -180, 180, d.rotZ),
    zoom: num(obj.zoom, 0.55, 1.9, d.zoom),
  };
}

export interface MeshValidationStats {
  watertight: boolean;
  openEdges: number;
  nonManifoldEdges: number;
  vertexCount: number;
  triangleCount: number;
  hasFiniteAttributes: boolean;
  signedVolume: number;
}

export interface Cutout3DMeshBuildResult {
  geometry: THREE.BufferGeometry | null;
  partCount: number;
  holeCount: number;
  steinerCount: number;
  stats: MeshValidationStats | null;
  error?: string;
}

// =============================================================================
// Planar 2D Geometry Utilities
// =============================================================================

function orient2D(a: Point2D, b: Point2D, c: Point2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function pointInTriangleInclusive(p: Point2D, a: Point2D, b: Point2D, c: Point2D, eps = 1e-8): boolean {
  const o1 = orient2D(a, b, p);
  const o2 = orient2D(b, c, p);
  const o3 = orient2D(c, a, p);
  return o1 >= -eps && o2 >= -eps && o3 >= -eps;
}

function segmentsIntersectOpen(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const d1 = orient2D(c, d, a);
  const d2 = orient2D(c, d, b);
  const d3 = orient2D(a, b, c);
  const d4 = orient2D(a, b, d);
  return (
    ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) &&
    ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))
  );
}

function distPointSegment(px: number, py: number, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(px - a.x, py - a.y);
  const t = clamp(((px - a.x) * dx + (py - a.y) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}

function minDistanceToBoundary(px: number, py: number, loops: readonly (readonly Point2D[])[]): number {
  let minD = Infinity;
  for (const loop of loops) {
    const n = loop.length;
    for (let i = 0; i < n; i++) {
      const d = distPointSegment(px, py, loop[i], loop[(i + 1) % n]);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

function isInsidePart(px: number, py: number, part: CutoutContourPart): boolean {
  if (!isPointInRing(px, py, part.outer)) return false;
  for (const hole of part.holes) {
    if (isPointInRing(px, py, hole)) return false;
  }
  return true;
}

function cleanLoopForTriangulation(loop: readonly Point2D[]): Point2D[] {
  const out: Point2D[] = [];
  for (const pt of loop) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 1e-5) {
      out.push({ x: pt.x, y: pt.y });
    }
  }
  while (out.length >= 3) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 1e-5) out.pop();
    else break;
  }
  return out;
}

// =============================================================================
// Constrained Triangulation: Hole Bridging + Ear Clipping + Steiner + Lawson
// =============================================================================

interface PlanarTriangulation {
  points: Point2D[];
  boundaryLoops: number[][];
  boundaryCount: number;
  triangles: [number, number, number][];
}

function canonicalEdgeKey(u: number, v: number): string {
  return u < v ? `${u}:${v}` : `${v}:${u}`;
}

function directedEdgeKey(u: number, v: number): string {
  return `${u}>${v}`;
}

function inCircumcircleCCW(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const ax = a.x - d.x;
  const ay = a.y - d.y;
  const bx = b.x - d.x;
  const by = b.y - d.y;
  const cx = c.x - d.x;
  const cy = c.y - d.y;

  const aSq = ax * ax + ay * ay;
  const bSq = bx * bx + by * by;
  const cSq = cx * cx + cy * cy;

  const det =
    ax * (by * cSq - bSq * cy) -
    ay * (bx * cSq - bSq * cx) +
    aSq * (bx * cy - by * cx);
  return det > 1e-10;
}

function bridgeHolesAndEarClip(
  outerRaw: readonly Point2D[],
  holesRaw: readonly (readonly Point2D[])[],
): {
  points: Point2D[];
  boundaryLoops: number[][];
  triangles: [number, number, number][];
} | null {
  const outer = cleanLoopForTriangulation(outerRaw);
  if (outer.length < 3 || Math.abs(polygonSignedArea(outer)) <= 1e-8) return null;
  if (polygonSignedArea(outer) < 0) outer.reverse();

  const holes = holesRaw
    .map((h) => {
      const cleaned = cleanLoopForTriangulation(h);
      if (cleaned.length < 3 || Math.abs(polygonSignedArea(cleaned)) <= 1e-8) return null;
      if (polygonSignedArea(cleaned) > 0) cleaned.reverse();
      return cleaned;
    })
    .filter((h): h is Point2D[] => h !== null);

  // Build master boundary vertex array (unique index per boundary vertex)
  const points: Point2D[] = [];
  const boundaryLoops: number[][] = [];

  const outerLoopIndices: number[] = [];
  for (const p of outer) {
    outerLoopIndices.push(points.length);
    points.push({ x: p.x, y: p.y });
  }
  boundaryLoops.push(outerLoopIndices);

  const holeEntries: { indices: number[]; maxX: number; rightmostSlot: number }[] = [];
  for (const hole of holes) {
    const indices: number[] = [];
    let maxX = -Infinity;
    let rightmostSlot = 0;
    for (let i = 0; i < hole.length; i++) {
      const idx = points.length;
      points.push({ x: hole[i].x, y: hole[i].y });
      indices.push(idx);
      if (hole[i].x > maxX) {
        maxX = hole[i].x;
        rightmostSlot = i;
      }
    }
    boundaryLoops.push(indices);
    holeEntries.push({ indices, maxX, rightmostSlot });
  }

  // Sort holes rightmost-first (standard Eberly hole-bridging order)
  holeEntries.sort((a, b) => b.maxX - a.maxX);

  // `polygon` stores canonical vertex indices in CCW order. Duplicated bridge endpoints keep
  // their identical canonical vertex index and are naturally deduplicated after ear clipping.
  let polygon: number[] = [...outerLoopIndices];

  const allSegmentsFromLoops = (): [number, number][] => {
    const segs: [number, number][] = [];
    for (let i = 0; i < polygon.length; i++) {
      segs.push([polygon[i], polygon[(i + 1) % polygon.length]]);
    }
    return segs;
  };

  for (const hole of holeEntries) {
    const hLen = hole.indices.length;
    let bridgeFound = false;

    // Try starting from rightmost vertex, falling back to other hole vertices if needed
    for (let offset = 0; offset < hLen && !bridgeFound; offset++) {
      const holeSlot = (hole.rightmostSlot + offset) % hLen;
      const holeIdx = hole.indices[holeSlot];
      const holePt = points[holeIdx];
      const existingSegs = allSegmentsFromLoops();

      // Collect visible candidate vertices on current outer polygon, sorted closest first
      const candidates: { polySlot: number; idx: number; dist: number; rayBias: number }[] = [];
      for (let i = 0; i < polygon.length; i++) {
        const candIdx = polygon[i];
        const candPt = points[candIdx];
        const dx = candPt.x - holePt.x;
        const dy = candPt.y - holePt.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-7) continue;

        // Check ray/segment against existing polygon edges
        let blocked = false;
        for (const [sa, sb] of existingSegs) {
          if (sa === candIdx || sb === candIdx) continue;
          if (segmentsIntersectOpen(holePt, candPt, points[sa], points[sb])) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        // Also check against remaining hole edges
        for (let hi = 0; hi < hLen; hi++) {
          const ha = hole.indices[hi];
          const hb = hole.indices[(hi + 1) % hLen];
          if (ha === holeIdx || hb === holeIdx) continue;
          if (segmentsIntersectOpen(holePt, candPt, points[ha], points[hb])) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        // Midpoint of bridge must strictly lie inside outer & outside holes
        const midX = (holePt.x + candPt.x) * 0.5;
        const midY = (holePt.y + candPt.y) * 0.5;
        const polyPts = polygon.map((id) => points[id]);
        if (!isPointInRing(midX, midY, polyPts)) continue;
        const holePts = hole.indices.map((id) => points[id]);
        if (isPointInRing(midX, midY, holePts)) continue;

        const rayBias = dx > 0 ? Math.abs(dy) / (dx + 1e-6) : 10 + dist;
        candidates.push({ polySlot: i, idx: candIdx, dist, rayBias });
      }

      candidates.sort((a, b) => a.dist - b.dist || a.rayBias - b.rayBias);
      if (candidates.length > 0) {
        const chosen = candidates[0];
        const rotatedHole: number[] = [];
        for (let k = 0; k < hLen; k++) {
          rotatedHole.push(hole.indices[(holeSlot + k) % hLen]);
        }
        // Splice: ... -> chosen -> rotatedHole... -> holeIdx -> chosen -> ...
        polygon = [
          ...polygon.slice(0, chosen.polySlot + 1),
          ...rotatedHole,
          holeIdx,
          chosen.idx,
          ...polygon.slice(chosen.polySlot + 1),
        ];
        bridgeFound = true;
      }
    }

    if (!bridgeFound) {
      return null;
    }
  }

  // Ear clipping on `polygon` slots (indices inside `polygon` array track canonical vertex ids)
  interface ClipNode {
    vIdx: number;
    prev: number;
    next: number;
    alive: boolean;
  }

  const m = polygon.length;
  const nodes: ClipNode[] = polygon.map((vIdx, i) => ({
    vIdx,
    prev: (i - 1 + m) % m,
    next: (i + 1) % m,
    alive: true,
  }));

  const triangles: [number, number, number][] = [];
  let remaining = m;
  let curr = 0;
  let guard = 0;
  const maxSteps = m * m * 2 + 64;

  const isEar = (nodeIdx: number): boolean => {
    const n = nodes[nodeIdx];
    const pNode = nodes[n.prev];
    const qNode = nodes[n.next];
    const aIdx = pNode.vIdx;
    const bIdx = n.vIdx;
    const cIdx = qNode.vIdx;
    if (aIdx === bIdx || bIdx === cIdx || aIdx === cIdx) return true;

    const a = points[aIdx];
    const b = points[bIdx];
    const c = points[cIdx];
    const area = orient2D(a, b, c);
    if (area <= 1e-11) return false;

    // Ensure no other alive reflex vertex falls inside triangle (a, b, c)
    let walker = qNode.next;
    while (walker !== n.prev) {
      const wIdx = nodes[walker].vIdx;
      if (wIdx !== aIdx && wIdx !== bIdx && wIdx !== cIdx) {
        const wp = points[wIdx];
        if (pointInTriangleInclusive(wp, a, b, c, 1e-9)) {
          return false;
        }
      }
      walker = nodes[walker].next;
    }
    return true;
  };

  while (remaining > 2 && guard < maxSteps) {
    guard++;
    if (!nodes[curr].alive) {
      curr = nodes[curr].next;
      continue;
    }

    if (isEar(curr)) {
      const prevSlot = nodes[curr].prev;
      const nextSlot = nodes[curr].next;
      const a = nodes[prevSlot].vIdx;
      const b = nodes[curr].vIdx;
      const c = nodes[nextSlot].vIdx;

      if (a !== b && b !== c && a !== c) {
        const triArea = orient2D(points[a], points[b], points[c]);
        if (triArea > 1e-11) {
          triangles.push([a, b, c]);
        }
      }

      nodes[curr].alive = false;
      nodes[prevSlot].next = nextSlot;
      nodes[nextSlot].prev = prevSlot;
      remaining--;
      curr = nextSlot;
    } else {
      curr = nodes[curr].next;
    }
  }

  if (triangles.length === 0) return null;

  return {
    points,
    boundaryLoops,
    triangles,
  };
}

function generateSteinerPointsForPart(
  part: CutoutContourPart,
  sdf: CutoutSdfField | null,
  maxPoints: number,
  bevelRadius: number,
): Point2D[] {
  if (maxPoints <= 0) return [];
  const allLoops = [part.outer, ...part.holes];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of part.outer) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const span = Math.max(0.05, maxX - minX, maxY - minY);
  const gridStep = clamp(Math.sqrt(Math.max(1e-4, part.area) / Math.max(16, maxPoints * 0.72)), 0.032, 0.14);
  const minBoundaryDist = clamp(gridStep * 0.42, 0.014, 0.048);
  const minSteinerSpacing = gridStep * 0.68;

  const accepted: Point2D[] = [];

  const canAccept = (x: number, y: number, customSpacing: number, customBoundaryMin: number): boolean => {
    if (!isInsidePart(x, y, part)) return false;
    if (minDistanceToBoundary(x, y, allLoops) < customBoundaryMin) return false;
    const minSq = customSpacing * customSpacing;
    for (let i = 0; i < accepted.length; i++) {
      const dx = accepted[i].x - x;
      const dy = accepted[i].y - y;
      if (dx * dx + dy * dy < minSq) return false;
    }
    return true;
  };

  // 1. Bevel-following interior rings along inward boundary & hole normals
  const bevelRings = [
    clamp(bevelRadius * 0.38, 0.016, 0.09),
    clamp(bevelRadius * 0.78, 0.034, 0.17),
    clamp(bevelRadius * 1.18, 0.055, 0.24),
  ];

  const bevelBudget = Math.floor(maxPoints * 0.56);
  for (const offsetDist of bevelRings) {
    if (accepted.length >= bevelBudget) break;
    const minRingSpace = clamp(offsetDist * 0.85, minSteinerSpacing * 0.65, 0.12);
    const minWallGap = Math.max(0.012, offsetDist * 0.42);
    for (let li = 0; li < allLoops.length && accepted.length < bevelBudget; li++) {
      const loop = allLoops[li];
      const isOuter = li === 0;
      const n = loop.length;
      for (let i = 0; i < n && accepted.length < bevelBudget; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % n];
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const len = Math.hypot(ex, ey);
        if (len < 1e-5) continue;

        // Outer is CCW -> inward left normal (-ey, ex); Hole is CW -> inward to solid is left normal (-ey, ex) too!
        const nx = (isOuter ? -ey : -ey) / len;
        const ny = (isOuter ? ex : ex) / len;
        const subCount = Math.max(1, Math.floor(len / Math.max(0.035, minRingSpace)));
        for (let s = 0; s < subCount && accepted.length < bevelBudget; s++) {
          const t = (s + 0.5) / subCount;
          const px = a.x + ex * t + nx * offsetDist;
          const py = a.y + ey * t + ny * offsetDist;
          if (sdf && sdf.sample(px, py) < offsetDist * 0.35) continue;
          if (canAccept(px, py, minRingSpace, minWallGap)) {
            accepted.push({ x: px, y: py });
          }
        }
      }
    }
  }

  // 2. Hexagonal interior dome grid
  const rowStep = gridStep * 0.8660254;
  let rowIdx = 0;
  for (let y = minY + gridStep * 0.35; y <= maxY - gridStep * 0.35 && accepted.length < maxPoints; y += rowStep) {
    const xOffset = rowIdx % 2 === 1 ? gridStep * 0.5 : 0;
    for (let x = minX + xOffset + gridStep * 0.35; x <= maxX - gridStep * 0.35 && accepted.length < maxPoints; x += gridStep) {
      if (sdf && sdf.sample(x, y) < minBoundaryDist * 0.6) continue;
      if (canAccept(x, y, minSteinerSpacing, minBoundaryDist)) {
        accepted.push({ x, y });
      }
    }
    rowIdx++;
  }

  void span;
  return accepted;
}

function buildConstrainedDelaunayForPart(
  part: CutoutContourPart,
  sdf: CutoutSdfField | null,
  maxSteiner: number,
  bevelRadius: number,
): PlanarTriangulation | null {
  const initial = bridgeHolesAndEarClip(part.outer, part.holes);
  if (!initial) return null;

  const points = initial.points;
  const boundaryCount = points.length;
  const boundaryLoops = initial.boundaryLoops;
  const constrainedEdges = new Set<string>();
  for (const loop of boundaryLoops) {
    for (let i = 0; i < loop.length; i++) {
      constrainedEdges.add(canonicalEdgeKey(loop[i], loop[(i + 1) % loop.length]));
    }
  }

  const triangles: [number, number, number][] = initial.triangles.map((t) => [...t] as [number, number, number]);

  // Insert interior Steiner points into containing triangles
  const steinerPts = generateSteinerPointsForPart(part, sdf, maxSteiner, bevelRadius);
  for (const sp of steinerPts) {
    let foundIdx = -1;
    let edgeHit: [number, number] | null = null;

    for (let ti = 0; ti < triangles.length; ti++) {
      const [a, b, c] = triangles[ti];
      const pa = points[a];
      const pb = points[b];
      const pc = points[c];
      const o0 = orient2D(pa, pb, sp);
      const o1 = orient2D(pb, pc, sp);
      const o2 = orient2D(pc, pa, sp);
      if (o0 < -1e-8 || o1 < -1e-8 || o2 < -1e-8) continue;

      const area = orient2D(pa, pb, pc);
      if (area <= 1e-10) continue;

      // Reject if too close to any vertex or constrained boundary edge
      if (
        Math.hypot(sp.x - pa.x, sp.y - pa.y) < 1e-4 ||
        Math.hypot(sp.x - pb.x, sp.y - pb.y) < 1e-4 ||
        Math.hypot(sp.x - pc.x, sp.y - pc.y) < 1e-4
      ) {
        foundIdx = -1;
        break;
      }

      const d0 = distPointSegment(sp.x, sp.y, pa, pb);
      const d1 = distPointSegment(sp.x, sp.y, pb, pc);
      const d2 = distPointSegment(sp.x, sp.y, pc, pa);
      const epsEdge = 1e-5;

      if (d0 < epsEdge) {
        if (constrainedEdges.has(canonicalEdgeKey(a, b))) break;
        edgeHit = [a, b];
      } else if (d1 < epsEdge) {
        if (constrainedEdges.has(canonicalEdgeKey(b, c))) break;
        edgeHit = [b, c];
      } else if (d2 < epsEdge) {
        if (constrainedEdges.has(canonicalEdgeKey(c, a))) break;
        edgeHit = [c, a];
      }

      foundIdx = ti;
      break;
    }

    if (foundIdx === -1) continue;

    const pIdx = points.length;
    points.push(sp);

    if (edgeHit) {
      const [eu, ev] = edgeHit;
      // Find twin triangle sharing (ev, eu)
      let twinIdx = -1;
      for (let ti = 0; ti < triangles.length; ti++) {
        if (ti === foundIdx) continue;
        const t = triangles[ti];
        if (
          (t[0] === ev && t[1] === eu) ||
          (t[1] === ev && t[2] === eu) ||
          (t[2] === ev && t[0] === eu)
        ) {
          twinIdx = ti;
          break;
        }
      }
      if (twinIdx === -1) {
        points.pop();
        continue;
      }

      const getOpp = (tri: [number, number, number], u: number, v: number) =>
        tri[0] !== u && tri[0] !== v ? tri[0] : tri[1] !== u && tri[1] !== v ? tri[1] : tri[2];

      const opp1 = getOpp(triangles[foundIdx], eu, ev);
      const opp2 = getOpp(triangles[twinIdx], ev, eu);
      triangles[foundIdx] = [eu, pIdx, opp1];
      triangles[twinIdx] = [pIdx, ev, opp1];
      triangles.push([ev, pIdx, opp2], [pIdx, eu, opp2]);
    } else {
      const [a, b, c] = triangles[foundIdx];
      triangles[foundIdx] = [a, b, pIdx];
      triangles.push([b, c, pIdx], [c, a, pIdx]);
    }
  }

  // Interior Steiner XY relaxation (fixes all boundary & hole vertices strictly in place)
  const adjacency = new Map<number, Set<number>>();
  const rebuildAdj = () => {
    adjacency.clear();
    for (const [a, b, c] of triangles) {
      const add = (u: number, v: number) => {
        let s = adjacency.get(u);
        if (!s) {
          s = new Set<number>();
          adjacency.set(u, s);
        }
        s.add(v);
      };
      add(a, b);
      add(b, a);
      add(b, c);
      add(c, b);
      add(c, a);
      add(a, c);
    }
  };

  rebuildAdj();
  for (let relaxPass = 0; relaxPass < 2; relaxPass++) {
    for (let vi = boundaryCount; vi < points.length; vi++) {
      const nbrs = adjacency.get(vi);
      if (!nbrs || nbrs.size < 3) continue;
      let sx = 0;
      let sy = 0;
      for (const n of nbrs) {
        sx += points[n].x;
        sy += points[n].y;
      }
      const nx = points[vi].x * 0.55 + (sx / nbrs.size) * 0.45;
      const ny = points[vi].y * 0.55 + (sy / nbrs.size) * 0.45;
      if (isInsidePart(nx, ny, part)) {
        // Verify all incident triangles remain strictly CCW before accepting move
        let ok = true;
        for (const [a, b, c] of triangles) {
          if (a !== vi && b !== vi && c !== vi) continue;
          const pa = a === vi ? { x: nx, y: ny } : points[a];
          const pb = b === vi ? { x: nx, y: ny } : points[b];
          const pc = c === vi ? { x: nx, y: ny } : points[c];
          if (orient2D(pa, pb, pc) <= 1e-10) {
            ok = false;
            break;
          }
        }
        if (ok) {
          points[vi].x = nx;
          points[vi].y = ny;
        }
      }
    }
  }

  // Constrained Lawson Edge Flipping: improve aspect ratios while strictly preserving boundary/hole edges
  const buildHalfEdgeMap = () => {
    const map = new Map<string, { triIdx: number; opp: number }>();
    for (let ti = 0; ti < triangles.length; ti++) {
      const [a, b, c] = triangles[ti];
      map.set(directedEdgeKey(a, b), { triIdx: ti, opp: c });
      map.set(directedEdgeKey(b, c), { triIdx: ti, opp: a });
      map.set(directedEdgeKey(c, a), { triIdx: ti, opp: b });
    }
    return map;
  };

  let halfEdges = buildHalfEdgeMap();
  const maxFlipPasses = 24;
  for (let pass = 0; pass < maxFlipPasses; pass++) {
    let flippedCount = 0;
    for (let ti = 0; ti < triangles.length; ti++) {
      for (let edgeSlot = 0; edgeSlot < 3; edgeSlot++) {
        const tri = triangles[ti];
        const u = tri[edgeSlot];
        const v = tri[(edgeSlot + 1) % 3];
        const a = tri[(edgeSlot + 2) % 3];

        if (constrainedEdges.has(canonicalEdgeKey(u, v))) continue;
        const twin = halfEdges.get(directedEdgeKey(v, u));
        if (!twin || twin.triIdx <= ti) continue;

        const b = twin.opp;
        if (b === a) continue;

        const pu = points[u];
        const pv = points[v];
        const pa = points[a];
        const pb = points[b];

        // Quad (u -> b -> v -> a) must be strictly convex before flipping (u,v) -> (a,b)
        if (orient2D(pa, pu, pb) <= 1e-10 || orient2D(pb, pv, pa) <= 1e-10) continue;

        if (inCircumcircleCCW(pu, pv, pa, pb)) {
          triangles[ti] = [a, u, b];
          triangles[twin.triIdx] = [b, v, a];
          halfEdges.delete(directedEdgeKey(u, v));
          halfEdges.delete(directedEdgeKey(v, u));
          halfEdges.delete(directedEdgeKey(v, a));
          halfEdges.delete(directedEdgeKey(a, u));
          halfEdges.delete(directedEdgeKey(u, b));
          halfEdges.delete(directedEdgeKey(b, v));

          halfEdges.set(directedEdgeKey(a, u), { triIdx: ti, opp: b });
          halfEdges.set(directedEdgeKey(u, b), { triIdx: ti, opp: a });
          halfEdges.set(directedEdgeKey(b, a), { triIdx: ti, opp: u });

          halfEdges.set(directedEdgeKey(b, v), { triIdx: twin.triIdx, opp: a });
          halfEdges.set(directedEdgeKey(v, a), { triIdx: twin.triIdx, opp: b });
          halfEdges.set(directedEdgeKey(a, b), { triIdx: twin.triIdx, opp: v });

          flippedCount++;
        }
      }
    }
    if (flippedCount === 0) break;
    halfEdges = buildHalfEdgeMap();
  }

  return {
    points,
    boundaryLoops,
    boundaryCount,
    triangles,
  };
}

// =============================================================================
// 3D Watertight Extrusion + Local-SDF Smoothstep Bevel & Dome Surface
// =============================================================================

function smoothstep01(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

const QUALITY_STEINER_BUDGET: Record<Cutout3DQualityId, number> = {
  fast: 240,
  balanced: 480,
  high: 820,
};

export function validateWatertightMesh(geometry: THREE.BufferGeometry): MeshValidationStats {
  const posAttr = geometry.getAttribute('position');
  const normAttr = geometry.getAttribute('normal');
  const indexAttr = geometry.getIndex();

  if (!posAttr || !indexAttr) {
    return {
      watertight: false,
      openEdges: -1,
      nonManifoldEdges: 0,
      vertexCount: posAttr?.count ?? 0,
      triangleCount: 0,
      hasFiniteAttributes: false,
      signedVolume: 0,
    };
  }

  let hasFiniteAttributes = true;
  const posArr = posAttr.array;
  for (let i = 0; i < posArr.length; i++) {
    if (!Number.isFinite(posArr[i])) {
      hasFiniteAttributes = false;
      break;
    }
  }
  if (hasFiniteAttributes && normAttr) {
    const nArr = normAttr.array;
    for (let i = 0; i < nArr.length; i++) {
      if (!Number.isFinite(nArr[i])) {
        hasFiniteAttributes = false;
        break;
      }
    }
  }

  const directedCounts = new Map<string, number>();
  const idx = indexAttr.array;
  const triCount = Math.floor(idx.length / 3);
  let volume6 = 0;

  for (let t = 0; t < triCount; t++) {
    const a = idx[t * 3];
    const b = idx[t * 3 + 1];
    const c = idx[t * 3 + 2];

    const addDirected = (u: number, v: number) => {
      const k = `${u}>${v}`;
      directedCounts.set(k, (directedCounts.get(k) ?? 0) + 1);
    };
    addDirected(a, b);
    addDirected(b, c);
    addDirected(c, a);

    const ax = posAttr.getX(a);
    const ay = posAttr.getY(a);
    const az = posAttr.getZ(a);
    const bx = posAttr.getX(b);
    const by = posAttr.getY(b);
    const bz = posAttr.getZ(b);
    const cx = posAttr.getX(c);
    const cy = posAttr.getY(c);
    const cz = posAttr.getZ(c);

    volume6 +=
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx);
  }

  let openEdges = 0;
  let nonManifoldEdges = 0;
  for (const [key, count] of directedCounts.entries()) {
    if (count > 1) nonManifoldEdges += count - 1;
    const sep = key.indexOf('>');
    const twinKey = `${key.slice(sep + 1)}>${key.slice(0, sep)}`;
    const twinCount = directedCounts.get(twinKey) ?? 0;
    if (twinCount !== count) {
      openEdges++;
    }
  }

  return {
    watertight: openEdges === 0 && nonManifoldEdges === 0 && hasFiniteAttributes && triCount > 0,
    openEdges,
    nonManifoldEdges,
    vertexCount: posAttr.count,
    triangleCount: triCount,
    hasFiniteAttributes,
    signedVolume: volume6 / 6,
  };
}

export function buildCutout3DGeometry(
  contour: CutoutContourExtractionResult,
  rawParams: Partial<Cutout3DParams> | Cutout3DParams,
): Cutout3DMeshBuildResult {
  if (contour.error || contour.parts.length === 0) {
    return {
      geometry: null,
      partCount: 0,
      holeCount: 0,
      steinerCount: 0,
      stats: null,
      error: contour.error || 'Не удалось извлечь замкнутый контур объекта для 3D-построения.',
    };
  }

  const params = sanitizeCutout3DParams(rawParams);
  const totalBudget = QUALITY_STEINER_BUDGET[params.quality];
  const totalArea = contour.parts.reduce((s, p) => s + Math.max(1e-4, p.area), 0);
  const globalMaxSdf = Math.max(
    0.08,
    contour.sdf?.maxSdf ?? 0.28,
    ...contour.parts.map((p) => p.maxSdf || 0),
  );

  // Depth composition: crisp minimum rim + local SDF bevel + center smoothstep dome
  const halfEdge = Math.max(0.008, params.depth * 0.5 * (1 - params.bevelStrength * 0.62));
  const bevelGain = params.depth * 0.42 * params.bevelStrength;
  const domeGain = params.depth * 0.52 * params.reliefHeight;
  const bevelSpan = Math.max(0.014, params.bevelRadius);
  const domeStart = bevelSpan * 0.6;
  const domeSpan = Math.max(0.06, globalMaxSdf - domeStart);
  const waistOutset = Math.min(0.006, params.bevelRadius * 0.08 * params.bevelStrength);

  const evalHalfZ = (x: number, y: number, isBoundary: boolean): number => {
    if (isBoundary || !contour.sdf) return halfEdge;
    const tap = Math.max(0.008, contour.sdf.scaleToWorld * 1.15);
    const sdfVal = Math.max(
      0,
      contour.sdf.sample(x, y) * 0.52 +
        (contour.sdf.sample(x + tap, y) +
          contour.sdf.sample(x - tap, y) +
          contour.sdf.sample(x, y + tap) +
          contour.sdf.sample(x, y - tap)) *
          0.12,
    );
    // Local SDF naturally clamps bevel in thin regions -> zero self-intersection
    const bevelT = smoothstep01(sdfVal / bevelSpan);
    const domeT = smoothstep01((sdfVal - domeStart) / domeSpan);
    return halfEdge + bevelGain * bevelT + domeGain * domeT;
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let holeCount = 0;
  let steinerCount = 0;
  let builtParts = 0;

  for (const part of contour.parts) {
    const partBudget = Math.max(
      12,
      Math.round((Math.max(1e-4, part.area) / totalArea) * totalBudget),
    );
    const tri = buildConstrainedDelaunayForPart(part, contour.sdf, partBudget, params.bevelRadius);
    if (!tri) continue;

    builtParts++;
    holeCount += part.holes.length;
    const n2d = tri.points.length;
    const bCount = tri.boundaryCount;
    const interiorCount = Math.max(0, n2d - bCount);
    steinerCount += interiorCount;

    const pushVertex = (x: number, y: number, z: number): number => {
      const idx = positions.length / 3;
      positions.push(x, y, z);
      uvs.push(x * 0.5 + 0.5, y * 0.5 + 0.5);
      return idx;
    };

    // Layout per part guarantees watertight boundary sharing:
    // - frontVerts[0..n2d-1]: front cap (0..bCount-1 on boundary at +halfEdge, bCount..n2d-1 interior)
    // - waistVerts[0..bCount-1]: mid-waist rim loop at z = 0 (with tiny smooth outward pillowing)
    // - backRimVerts[0..bCount-1]: back rim loop at -halfEdge
    // - backIntVerts[0..interiorCount-1]: mirrored back interior vertices at -halfZ(x, y)

    const frontBase = positions.length / 3;
    for (let i = 0; i < n2d; i++) {
      const p = tri.points[i];
      const hz = evalHalfZ(p.x, p.y, i < bCount);
      pushVertex(p.x, p.y, hz);
    }

    // Compute per-boundary outward XY normals for smooth optional waist rounding
    const outwardNormalsX = new Float32Array(bCount);
    const outwardNormalsY = new Float32Array(bCount);
    if (waistOutset > 0) {
      for (const loop of tri.boundaryLoops) {
        const len = loop.length;
        for (let i = 0; i < len; i++) {
          const u = loop[i];
          const v = loop[(i + 1) % len];
          const dx = tri.points[v].x - tri.points[u].x;
          const dy = tri.points[v].y - tri.points[u].y;
          const segLen = Math.hypot(dx, dy) || 1;
          // Both CCW outer and CW hole have interior on LEFT, so exterior normal is RIGHT: (dy, -dx)
          const nx = dy / segLen;
          const ny = -dx / segLen;
          outwardNormalsX[u] += nx;
          outwardNormalsY[u] += ny;
          outwardNormalsX[v] += nx;
          outwardNormalsY[v] += ny;
        }
      }
    }

    const waistBase = positions.length / 3;
    for (let i = 0; i < bCount; i++) {
      const p = tri.points[i];
      const nx = outwardNormalsX[i];
      const ny = outwardNormalsY[i];
      const nLen = Math.hypot(nx, ny);
      const ox = nLen > 1e-6 ? (nx / nLen) * waistOutset : 0;
      const oy = nLen > 1e-6 ? (ny / nLen) * waistOutset : 0;
      pushVertex(p.x + ox, p.y + oy, 0);
    }

    const backRimBase = positions.length / 3;
    for (let i = 0; i < bCount; i++) {
      const p = tri.points[i];
      pushVertex(p.x, p.y, -halfEdge);
    }

    const backIntBase = positions.length / 3;
    for (let i = bCount; i < n2d; i++) {
      const p = tri.points[i];
      const hz = evalHalfZ(p.x, p.y, false);
      pushVertex(p.x, p.y, -hz);
    }

    const mapBackIdx = (idx2d: number): number =>
      idx2d < bCount ? backRimBase + idx2d : backIntBase + (idx2d - bCount);

    // 1. Front cap (+Z, CCW)
    for (const [a, b, c] of tri.triangles) {
      indices.push(frontBase + a, frontBase + b, frontBase + c);
    }

    // 2. Back cap (-Z, reversed winding so normals point -Z and edges cancel backRimLoop)
    for (const [a, b, c] of tri.triangles) {
      indices.push(mapBackIdx(c), mapBackIdx(b), mapBackIdx(a));
    }

    // 3. Watertight 2-tier side wall along every outer and hole loop
    for (const loop of tri.boundaryLoops) {
      const len = loop.length;
      for (let i = 0; i < len; i++) {
        const u = loop[i];
        const v = loop[(i + 1) % len];

        const uf = frontBase + u;
        const vf = frontBase + v;
        const um = waistBase + u;
        const vm = waistBase + v;
        const ub = backRimBase + u;
        const vb = backRimBase + v;

        // Upper bevel strip (edge vf -> uf cancels front cap uf -> vf)
        indices.push(vf, uf, um);
        indices.push(vf, um, vm);

        // Lower bevel strip (edge vm -> um cancels upper um -> vm; ub -> vb cancels back vb -> ub)
        indices.push(vm, um, ub);
        indices.push(vm, ub, vb);
      }
    }
  }

  if (builtParts === 0 || indices.length === 0) {
    return {
      geometry: null,
      partCount: 0,
      holeCount: 0,
      steinerCount: 0,
      stats: null,
      error: 'Выбранный контур содержит самопересечения или слишком тонок — не удалось построить замкнутую 3D-сетку.',
    };
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const stats = validateWatertightMesh(geometry);
  return {
    geometry,
    partCount: builtParts,
    holeCount,
    steinerCount,
    stats,
  };
}

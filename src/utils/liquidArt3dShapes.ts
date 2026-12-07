import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  DETAIL_CONFIGS,
  type DetailTier,
  type LiquidMaterialId,
  type LiquidShapeId,
  evaluateOrganicDisplacement,
} from './liquidArt3d';

export interface OrganicMeshRecord {
  geometry: THREE.BufferGeometry;
  baseDirections: Float32Array;
  baseRadius: number;
  warpScale: number;
  waveMode: 'classic' | 'mercury';
}

export interface BuiltShapeHandle {
  group: THREE.Group;
  primaryMeshes: Array<THREE.Mesh | THREE.InstancedMesh>;
  geoKeys: string[];
  ownedGeos: THREE.BufferGeometry[];
  extraMatKeys: string[];
  organicRecords: OrganicMeshRecord[];
  orbitRingMesh: THREE.Object3D | null;
  glassSatMesh: THREE.Object3D | null;
  pearlSatMesh: THREE.Object3D | null;
}

export interface ShapeBuildContext {
  detail: DetailTier;
  castShadow: boolean;
  primaryMat: THREE.MeshPhysicalMaterial;
  primaryMaterialId: LiquidMaterialId;
  organicWarp: number;
  phase: number;
  acquireGeo: (key: string, factory: () => THREE.BufferGeometry) => THREE.BufferGeometry;
  acquirePresetMat: (id: LiquidMaterialId) => { key: string; mat: THREE.MeshPhysicalMaterial };
}

class ParametricCurve3 extends THREE.Curve<THREE.Vector3> {
  private readonly fn: (t: number, target: THREE.Vector3) => void;
  constructor(fn: (t: number, target: THREE.Vector3) => void) {
    super();
    this.fn = fn;
  }
  getPoint(t: number, optionalTarget = new THREE.Vector3()): THREE.Vector3 {
    this.fn(t, optionalTarget);
    return optionalTarget;
  }
}

// =============================================================================
// Shared Geometry Helpers (outward winding, chamfering, capped variable tubes)
// =============================================================================

const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _triN = new THREE.Vector3();
const _triMid = new THREE.Vector3();

function buildGeoWithNormals(
  positions: number[],
  normals: number[],
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/**
 * Emits a triangle with guaranteed outward CCW winding AND custom per-vertex normals.
 */
function pushSmoothTri(
  posOut: number[],
  normOut: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  na: THREE.Vector3,
  nb: THREE.Vector3,
  nc: THREE.Vector3,
  outwardRef?: THREE.Vector3,
): void {
  _e1.subVectors(b, a);
  _e2.subVectors(c, a);
  _triN.crossVectors(_e1, _e2);
  if (_triN.lengthSq() < 1e-12) return;
  const ref = outwardRef ?? _triMid.copy(a).add(b).add(c);
  if (_triN.dot(ref) < 0) {
    posOut.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    normOut.push(na.x, na.y, na.z, nc.x, nc.y, nc.z, nb.x, nb.y, nb.z);
  } else {
    posOut.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    normOut.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
  }
}

function pushSmoothQuad(
  posOut: number[],
  normOut: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  na: THREE.Vector3,
  nb: THREE.Vector3,
  nc: THREE.Vector3,
  nd: THREE.Vector3,
  outwardRef?: THREE.Vector3,
): void {
  pushSmoothTri(posOut, normOut, a, b, c, na, nb, nc, outwardRef);
  pushSmoothTri(posOut, normOut, a, c, d, na, nc, nd, outwardRef);
}

/**
 * Subtle jewelry-grade normal for a flat crystal table: 92% true planar normal +
 * 8% outward radial direction so studio HDR reflections sweep smoothly across
 * each facet instead of turning into a dead-flat monochrome slab.
 */
function facetSheenNormal(
  vertex: THREE.Vector3,
  planeNormal: THREE.Vector3,
  sheen = 0.085,
): THREE.Vector3 {
  const rad = vertex.clone().normalize();
  return planeNormal.clone().multiplyScalar(1 - sheen).addScaledVector(rad, sheen).normalize();
}

function makeFaceted(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (nonIdx !== geo) geo.dispose();
  nonIdx.deleteAttribute('uv');
  nonIdx.computeVertexNormals();
  return nonIdx;
}

/**
 * Builds a luxury high-jewelry beveled convex polyhedron with:
 * - Crisp flat planar polygon tables (with subtle optical gradient sheen normals)
 * - Optional raised double-step inner jewel table for extra light play
 * - Smooth 3-segment arched edge fillets with continuous analytical normals
 *   (catches silky liquid specular highlights along EVERY crystal edge!)
 * - Smooth domed corner caps seamlessly connecting adjacent edge fillets
 */
function makeSculptedChamferedPolyhedron(
  baseGeo: THREE.BufferGeometry,
  insetFrac: number,
  options?: {
    filletSteps?: number;
    filletBulge?: number;
    innerStepInset?: number;
    innerStepLift?: number;
    faceSheen?: number;
  },
): THREE.BufferGeometry {
  const filletSteps = options?.filletSteps ?? 3;
  const filletBulge = options?.filletBulge ?? 0.022;
  const innerStepInset = options?.innerStepInset ?? 0;
  const innerStepLift = options?.innerStepLift ?? 0;
  const faceSheen = options?.faceSheen ?? 0.075;

  const nonIdx = baseGeo.index ? baseGeo.toNonIndexed() : baseGeo;
  const pos = nonIdx.attributes.position as THREE.BufferAttribute;

  const uniqueVerts: THREE.Vector3[] = [];
  const vertMap = new Map<string, number>();
  const getVertIdx = (x: number, y: number, z: number): number => {
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    const found = vertMap.get(key);
    if (found !== undefined) return found;
    const idx = uniqueVerts.length;
    uniqueVerts.push(new THREE.Vector3(x, y, z));
    vertMap.set(key, idx);
    return idx;
  };

  interface PlaneGroup {
    normal: THREE.Vector3;
    d: number;
    vertIds: Set<number>;
  }
  const planes: PlaneGroup[] = [];
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 3) {
    const ia = getVertIdx(pos.getX(i), pos.getY(i), pos.getZ(i));
    const ib = getVertIdx(pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1));
    const ic = getVertIdx(pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
    va.copy(uniqueVerts[ia]);
    vb.copy(uniqueVerts[ib]);
    vc.copy(uniqueVerts[ic]);

    const n = new THREE.Vector3().subVectors(vb, va).cross(new THREE.Vector3().subVectors(vc, va));
    if (n.lengthSq() < 1e-10) continue;
    n.normalize();
    const mid = new THREE.Vector3().copy(va).add(vb).add(vc).divideScalar(3);
    if (n.dot(mid) < 0) n.negate();
    const d = n.dot(va);

    let group = planes.find((p) => p.normal.dot(n) > 0.996 && Math.abs(p.d - d) < 1e-3);
    if (!group) {
      group = { normal: n, d, vertIds: new Set<number>() };
      planes.push(group);
    }
    group.vertIds.add(ia);
    group.vertIds.add(ib);
    group.vertIds.add(ic);
  }

  if (nonIdx !== baseGeo) nonIdx.dispose();
  baseGeo.dispose();

  interface PolyFace {
    normal: THREE.Vector3;
    centroid: THREE.Vector3;
    orderedIds: number[];
    insetByVert: Map<number, THREE.Vector3>;
  }

  const faces: PolyFace[] = [];
  const edgeToFaces = new Map<string, Array<{ faceIdx: number; u: number; w: number }>>();
  const vertToEntries = new Map<number, Array<{ pt: THREE.Vector3; faceNormal: THREE.Vector3 }>>();

  for (let fi = 0; fi < planes.length; fi++) {
    const p = planes[fi];
    const ids = Array.from(p.vertIds);
    const centroid = new THREE.Vector3();
    for (const id of ids) centroid.add(uniqueVerts[id]);
    centroid.divideScalar(ids.length);

    const refAxis =
      Math.abs(p.normal.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tx = new THREE.Vector3().crossVectors(refAxis, p.normal).normalize();
    const ty = new THREE.Vector3().crossVectors(p.normal, tx).normalize();

    ids.sort((aId, bId) => {
      const da = new THREE.Vector3().subVectors(uniqueVerts[aId], centroid);
      const db = new THREE.Vector3().subVectors(uniqueVerts[bId], centroid);
      return Math.atan2(da.dot(ty), da.dot(tx)) - Math.atan2(db.dot(ty), db.dot(tx));
    });

    const insetByVert = new Map<number, THREE.Vector3>();
    for (const id of ids) {
      const iv = new THREE.Vector3().lerpVectors(uniqueVerts[id], centroid, insetFrac);
      insetByVert.set(id, iv);
      let list = vertToEntries.get(id);
      if (!list) {
        list = [];
        vertToEntries.set(id, list);
      }
      list.push({ pt: iv, faceNormal: p.normal });
    }

    for (let k = 0; k < ids.length; k++) {
      const u = ids[k];
      const w = ids[(k + 1) % ids.length];
      const eKey = u < w ? `${u}_${w}` : `${w}_${u}`;
      let list = edgeToFaces.get(eKey);
      if (!list) {
        list = [];
        edgeToFaces.set(eKey, list);
      }
      list.push({ faceIdx: fi, u, w });
    }

    faces.push({ normal: p.normal, centroid, orderedIds: ids, insetByVert });
  }

  const posOut: number[] = [];
  const normOut: number[] = [];

  // 1. Crisp crystal polygon faces (with optional subtle stepped inner jewel table)
  for (const f of faces) {
    const n = f.orderedIds.length;
    const outerPts = f.orderedIds.map((id) => f.insetByVert.get(id)!);

    if (innerStepInset > 0 && innerStepLift !== 0) {
      const raisedCenter = f.centroid.clone().addScaledVector(f.normal, innerStepLift);
      const innerPts = outerPts.map((pt) =>
        new THREE.Vector3().lerpVectors(pt, f.centroid, innerStepInset).addScaledVector(f.normal, innerStepLift),
      );
      // Sloped framing collar around inner jewel table
      for (let k = 0; k < n; k++) {
        const next = (k + 1) % n;
        const pA = outerPts[k];
        const pB = outerPts[next];
        const iB = innerPts[next];
        const iA = innerPts[k];
        const collarN = new THREE.Vector3()
          .subVectors(pB, pA)
          .cross(new THREE.Vector3().subVectors(iA, pA))
          .normalize();
        if (collarN.dot(f.normal) < 0) collarN.negate();
        const na = facetSheenNormal(pA, collarN, 0.06);
        const nb = facetSheenNormal(pB, collarN, 0.06);
        const nc = facetSheenNormal(iB, collarN, 0.06);
        const nd = facetSheenNormal(iA, collarN, 0.06);
        pushSmoothQuad(posOut, normOut, pA, pB, iB, iA, na, nb, nc, nd, f.normal);
      }
      // Polished inner flat jewel table
      const nc0 = facetSheenNormal(raisedCenter, f.normal, faceSheen);
      for (let k = 0; k < n; k++) {
        const next = (k + 1) % n;
        pushSmoothTri(
          posOut,
          normOut,
          raisedCenter,
          innerPts[k],
          innerPts[next],
          nc0,
          facetSheenNormal(innerPts[k], f.normal, faceSheen),
          facetSheenNormal(innerPts[next], f.normal, faceSheen),
          f.normal,
        );
      }
    } else {
      const nc0 = facetSheenNormal(f.centroid, f.normal, faceSheen);
      for (let k = 0; k < n; k++) {
        const next = (k + 1) % n;
        pushSmoothTri(
          posOut,
          normOut,
          f.centroid,
          outerPts[k],
          outerPts[next],
          nc0,
          facetSheenNormal(outerPts[k], f.normal, faceSheen),
          facetSheenNormal(outerPts[next], f.normal, faceSheen),
          f.normal,
        );
      }
    }
  }

  // 2. Smooth multi-segment arched edge fillets with continuous analytical normals
  for (const pair of edgeToFaces.values()) {
    if (pair.length !== 2) continue;
    const [eA, eB] = pair;
    const fA = faces[eA.faceIdx];
    const fB = faces[eB.faceIdx];
    const aU = fA.insetByVert.get(eA.u)!;
    const aW = fA.insetByVert.get(eA.w)!;
    const bU = fB.insetByVert.get(eA.u)!;
    const bW = fB.insetByVert.get(eA.w)!;
    const midN = new THREE.Vector3().addVectors(fA.normal, fB.normal).normalize();
    const edgeSpan = aU.distanceTo(bU);
    const bulgeDist = edgeSpan * (0.22 + filletBulge);

    const rowU: THREE.Vector3[] = [];
    const rowW: THREE.Vector3[] = [];
    const rowN: THREE.Vector3[] = [];

    for (let s = 0; s <= filletSteps; s++) {
      const t = s / filletSteps;
      const arch = Math.sin(t * Math.PI) * bulgeDist;
      const pu = new THREE.Vector3().lerpVectors(aU, bU, t).addScaledVector(midN, arch);
      const pw = new THREE.Vector3().lerpVectors(aW, bW, t).addScaledVector(midN, arch);
      const pn = new THREE.Vector3().lerpVectors(fA.normal, fB.normal, t).normalize();
      rowU.push(pu);
      rowW.push(pw);
      rowN.push(pn);
    }

    for (let s = 0; s < filletSteps; s++) {
      pushSmoothQuad(
        posOut,
        normOut,
        rowU[s],
        rowU[s + 1],
        rowW[s + 1],
        rowW[s],
        rowN[s],
        rowN[s + 1],
        rowN[s + 1],
        rowN[s],
        midN,
      );
    }
  }

  // 3. Smooth domed vertex corner caps matching adjacent arched edge fillets
  for (const [vid, entries] of vertToEntries.entries()) {
    if (entries.length < 3) continue;
    const origin = uniqueVerts[vid];
    const axis = origin.clone().normalize();
    const cornerAvg = new THREE.Vector3();
    for (const e of entries) cornerAvg.add(e.pt);
    cornerAvg.divideScalar(entries.length);

    const refAxis = Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tx = new THREE.Vector3().crossVectors(refAxis, axis).normalize();
    const ty = new THREE.Vector3().crossVectors(axis, tx).normalize();

    const sorted = [...entries].sort((ea, eb) => {
      const da = new THREE.Vector3().subVectors(ea.pt, cornerAvg);
      const db = new THREE.Vector3().subVectors(eb.pt, cornerAvg);
      return Math.atan2(da.dot(ty), da.dot(tx)) - Math.atan2(db.dot(ty), db.dot(tx));
    });

    const avgSpan = sorted[0].pt.distanceTo(sorted[1].pt);
    const domeApex = cornerAvg.clone().addScaledVector(axis, avgSpan * (0.28 + filletBulge));

    for (let k = 0; k < sorted.length; k++) {
      const e0 = sorted[k];
      const e1 = sorted[(k + 1) % sorted.length];
      const midN = new THREE.Vector3().addVectors(e0.faceNormal, e1.faceNormal).normalize();
      const span = e0.pt.distanceTo(e1.pt);
      const bulgeDist = span * (0.22 + filletBulge);

      // Stitch smoothly along the exact same filletSteps arc between e0 and e1
      for (let s = 0; s < filletSteps; s++) {
        const t0 = s / filletSteps;
        const t1 = (s + 1) / filletSteps;
        const p0 = new THREE.Vector3()
          .lerpVectors(e0.pt, e1.pt, t0)
          .addScaledVector(midN, Math.sin(t0 * Math.PI) * bulgeDist);
        const p1 = new THREE.Vector3()
          .lerpVectors(e0.pt, e1.pt, t1)
          .addScaledVector(midN, Math.sin(t1 * Math.PI) * bulgeDist);
        const n0 = new THREE.Vector3().lerpVectors(e0.faceNormal, e1.faceNormal, t0).normalize();
        const n1 = new THREE.Vector3().lerpVectors(e0.faceNormal, e1.faceNormal, t1).normalize();
        pushSmoothTri(posOut, normOut, domeApex, p0, p1, axis, n0, n1, axis);
      }
    }
  }

  return buildGeoWithNormals(posOut, normOut);
}

/**
 * Helper: emit a single crisp crystal facet with delicate optical gradient sheen
 * so every gemstone facet reflects luminous studio light gradients instead of
 * flat low-poly monotone color blocks.
 */
function pushGemFacetTri(
  posOut: number[],
  normOut: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  sheen = 0.09,
  outwardRef?: THREE.Vector3,
): void {
  const n = new THREE.Vector3()
    .subVectors(b, a)
    .cross(new THREE.Vector3().subVectors(c, a));
  if (n.lengthSq() < 1e-12) return;
  n.normalize();
  const ref = outwardRef ?? new THREE.Vector3().copy(a).add(b).add(c);
  if (n.dot(ref) < 0) n.negate();
  pushSmoothTri(
    posOut,
    normOut,
    a,
    b,
    c,
    facetSheenNormal(a, n, sheen),
    facetSheenNormal(b, n, sheen),
    facetSheenNormal(c, n, sheen),
    ref,
  );
}

function pushGemFacetQuad(
  posOut: number[],
  normOut: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  sheen = 0.09,
  outwardRef?: THREE.Vector3,
): void {
  const n = new THREE.Vector3()
    .subVectors(c, a)
    .cross(new THREE.Vector3().subVectors(d, b));
  if (n.lengthSq() < 1e-12) return;
  n.normalize();
  const ref = outwardRef ?? new THREE.Vector3().copy(a).add(b).add(c).add(d);
  if (n.dot(ref) < 0) n.negate();
  const na = facetSheenNormal(a, n, sheen);
  const nb = facetSheenNormal(b, n, sheen);
  const nc = facetSheenNormal(c, n, sheen);
  const nd = facetSheenNormal(d, n, sheen);
  pushSmoothQuad(posOut, normOut, a, b, c, d, na, nb, nc, nd, ref);
}

/**
 * High-jewelry Tolkowsky Round Brilliant Cut diamond (12-fold main symmetry / 24 girdle facets):
 * - Ideal jewelry proportions: 56% table, 16.5% crown, crisp gleaming micro-beveled girdle, 44% pavilion
 * - Smooth arched highlight rim around the crown table & girdle band
 * - Luminous micro-gradient optical normals on all 100+ precision facets (fire & depth without noise)
 */
function makeRoundBrilliantDiamond(): THREE.BufferGeometry {
  const N = 12; // 12 main kite bezels -> 24 girdle facets for silky round silhouette!
  const posOut: number[] = [];
  const normOut: number[] = [];

  const ring = (count: number, r: number, y: number, phaseOffset = 0): THREE.Vector3[] => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + phaseOffset;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    return pts;
  };

  const halfStep = Math.PI / N;
  const R = 1.28;
  const tableCenter = new THREE.Vector3(0, 0.56, 0);
  const tableInner = ring(N, R * 0.535, 0.56, 0);
  const tableRimMid = ring(N, R * 0.568, 0.546, 0);
  const tableRimOut = ring(N, R * 0.59, 0.522, 0);
  const starMid = ring(N, R * 0.79, 0.355, halfStep);
  const girdleTop = ring(N * 2, R * 0.992, 0.162, 0);
  const girdleMid = ring(N * 2, R, 0.132, 0);
  const girdleBot = ring(N * 2, R * 0.992, 0.102, 0);
  const pavUpper = ring(N, R * 0.625, -0.34, halfStep);
  const pavLower = ring(N, R * 0.24, -0.78, halfStep);
  const culetRing = ring(N, R * 0.032, -0.99, 0);
  const culetCenter = new THREE.Vector3(0, -1.005, 0);

  const up = new THREE.Vector3(0, 1, 0);
  const down = new THREE.Vector3(0, -1, 0);

  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    const prev = (i + N - 1) % N;
    const g0 = i * 2;
    const g1 = i * 2 + 1;
    const g2 = (i * 2 + 2) % (N * 2);

    // Flat luminous table top
    pushGemFacetTri(posOut, normOut, tableCenter, tableInner[i], tableInner[next], 0.06, up);

    // Smooth 2-step arched table rim highlight
    const nIn0 = up;
    const nIn1 = up;
    const nRimMid0 = new THREE.Vector3(tableRimMid[i].x, 1.35, tableRimMid[i].z).normalize();
    const nRimMid1 = new THREE.Vector3(tableRimMid[next].x, 1.35, tableRimMid[next].z).normalize();
    const nRimOut0 = new THREE.Vector3(tableRimOut[i].x, 0.75, tableRimOut[i].z).normalize();
    const nRimOut1 = new THREE.Vector3(tableRimOut[next].x, 0.75, tableRimOut[next].z).normalize();
    pushSmoothQuad(
      posOut,
      normOut,
      tableInner[i],
      tableInner[next],
      tableRimMid[next],
      tableRimMid[i],
      nIn0,
      nIn1,
      nRimMid1,
      nRimMid0,
      up,
    );
    pushSmoothQuad(
      posOut,
      normOut,
      tableRimMid[i],
      tableRimMid[next],
      tableRimOut[next],
      tableRimOut[i],
      nRimMid0,
      nRimMid1,
      nRimOut1,
      nRimOut0,
      up,
    );

    // Star facet (crisp triangle catching upper studio glow)
    pushGemFacetTri(posOut, normOut, tableRimOut[i], tableRimOut[next], starMid[i], 0.07);

    // Main crown kite bezel facet
    pushGemFacetQuad(
      posOut,
      normOut,
      tableRimOut[i],
      starMid[i],
      girdleTop[g0],
      starMid[prev],
      0.085,
    );

    // Paired upper girdle facets
    pushGemFacetTri(posOut, normOut, starMid[i], girdleTop[g1], girdleTop[g0], 0.075);
    pushGemFacetTri(posOut, normOut, starMid[i], girdleTop[g2], girdleTop[g1], 0.075);

    // Smooth gleaming 2-strip arched girdle band (catches continuous liquid rim highlight!)
    for (const [ga, gb] of [
      [g0, g1],
      [g1, g2],
    ] as const) {
      const ntA = new THREE.Vector3(girdleTop[ga].x, 0.42, girdleTop[ga].z).normalize();
      const ntB = new THREE.Vector3(girdleTop[gb].x, 0.42, girdleTop[gb].z).normalize();
      const nmA = new THREE.Vector3(girdleMid[ga].x, 0, girdleMid[ga].z).normalize();
      const nmB = new THREE.Vector3(girdleMid[gb].x, 0, girdleMid[gb].z).normalize();
      const nbA = new THREE.Vector3(girdleBot[ga].x, -0.45, girdleBot[ga].z).normalize();
      const nbB = new THREE.Vector3(girdleBot[gb].x, -0.45, girdleBot[gb].z).normalize();
      pushSmoothQuad(
        posOut,
        normOut,
        girdleTop[ga],
        girdleTop[gb],
        girdleMid[gb],
        girdleMid[ga],
        ntA,
        ntB,
        nmB,
        nmA,
      );
      pushSmoothQuad(
        posOut,
        normOut,
        girdleMid[ga],
        girdleMid[gb],
        girdleBot[gb],
        girdleBot[ga],
        nmA,
        nmB,
        nbB,
        nbA,
      );
    }

    // Paired lower girdle facets
    pushGemFacetTri(posOut, normOut, girdleBot[g0], girdleBot[g1], pavUpper[i], 0.08);
    pushGemFacetTri(posOut, normOut, girdleBot[g1], girdleBot[g2], pavUpper[i], 0.08);

    // Main pavilion kite facet
    pushGemFacetQuad(
      posOut,
      normOut,
      girdleBot[g0],
      pavUpper[i],
      culetRing[i],
      pavUpper[prev],
      0.095,
    );

    // Secondary pavilion fire facets (adds dramatic multi-angle sparkle toward the tip!)
    pushGemFacetTri(posOut, normOut, pavUpper[i], pavLower[i], culetRing[i], 0.08);
    pushGemFacetTri(posOut, normOut, pavUpper[i], culetRing[next], pavLower[i], 0.08);
    pushGemFacetTri(posOut, normOut, pavLower[i], culetRing[next], culetRing[i], 0.07);

    // Tiny faceted culet
    pushGemFacetTri(posOut, normOut, culetCenter, culetRing[next], culetRing[i], 0.04, down);
  }

  return buildGeoWithNormals(posOut, normOut);
}

/**
 * Generates an 18-vertex hexagonal ring with smooth 2-strip vertical edge bevels:
 * each of the 6 corners has 3 vertices (bevelStart, raisedMidRidge, bevelEnd).
 */
function makeSmoothBevelHexRing(
  radius: number,
  y: number,
  bevelAngle: number,
  ridgeBulge = 1.012,
): Array<{ pt: THREE.Vector3; isRidge: boolean; cornerIdx: number; sub: 0 | 1 | 2 }> {
  const out: Array<{ pt: THREE.Vector3; isRidge: boolean; cornerIdx: number; sub: 0 | 1 | 2 }> = [];
  for (let i = 0; i < 6; i++) {
    const base = (i / 6) * Math.PI * 2;
    const a0 = base - bevelAngle;
    const a1 = base;
    const a2 = base + bevelAngle;
    out.push({
      pt: new THREE.Vector3(Math.cos(a0) * radius, y, Math.sin(a0) * radius),
      isRidge: false,
      cornerIdx: i,
      sub: 0,
    });
    out.push({
      pt: new THREE.Vector3(
        Math.cos(a1) * radius * ridgeBulge,
        y,
        Math.sin(a1) * radius * ridgeBulge,
      ),
      isRidge: true,
      cornerIdx: i,
      sub: 1,
    });
    out.push({
      pt: new THREE.Vector3(Math.cos(a2) * radius, y, Math.sin(a2) * radius),
      isRidge: false,
      cornerIdx: i,
      sub: 2,
    });
  }
  return out;
}

/**
 * Emits a vertical/sloped band between two smooth-bevel 18-vertex hex rings:
 * - Broad hexagonal crystal faces get crisp planar+sheen normals
 * - 2-strip vertical corner bevels get silky continuous arched normals!
 */
function emitSmoothHexBand(
  posOut: number[],
  normOut: number[],
  rBot: ReturnType<typeof makeSmoothBevelHexRing>,
  rTop: ReturnType<typeof makeSmoothBevelHexRing>,
  sheen = 0.08,
): void {
  const faceNormals: THREE.Vector3[] = [];
  for (let f = 0; f < 6; f++) {
    const i0 = f * 3 + 2; // end of corner f
    const i1 = ((f + 1) % 6) * 3; // start of corner f+1
    const a = rBot[i0].pt;
    const b = rBot[i1].pt;
    const c = rTop[i1].pt;
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.lengthSq() < 1e-12) {
      const midA = ((f + 0.5) / 6) * Math.PI * 2;
      n.set(Math.cos(midA), 0, Math.sin(midA));
    } else {
      n.normalize();
      const mid = new THREE.Vector3().copy(a).add(b).add(c);
      mid.y = 0;
      if (n.dot(mid) < 0) n.negate();
    }
    faceNormals.push(n);
  }

  for (let f = 0; f < 6; f++) {
    const prevF = (f + 5) % 6;
    const fnPrev = faceNormals[prevF];
    const fnCurr = faceNormals[f];
    const fnRidge = new THREE.Vector3().addVectors(fnPrev, fnCurr).normalize();

    // Smooth 2-strip arched bevel around corner f
    const c0 = f * 3;
    const c1 = f * 3 + 1;
    const c2 = f * 3 + 2;
    pushSmoothQuad(
      posOut,
      normOut,
      rBot[c0].pt,
      rBot[c1].pt,
      rTop[c1].pt,
      rTop[c0].pt,
      fnPrev,
      fnRidge,
      fnRidge,
      fnPrev,
    );
    pushSmoothQuad(
      posOut,
      normOut,
      rBot[c1].pt,
      rBot[c2].pt,
      rTop[c2].pt,
      rTop[c1].pt,
      fnRidge,
      fnCurr,
      fnCurr,
      fnRidge,
    );

    // Broad polished hexagonal face f (subtle luminous gradient sheen)
    const next0 = ((f + 1) % 6) * 3;
    pushSmoothQuad(
      posOut,
      normOut,
      rBot[c2].pt,
      rBot[next0].pt,
      rTop[next0].pt,
      rTop[c2].pt,
      facetSheenNormal(rBot[c2].pt, fnCurr, sheen),
      facetSheenNormal(rBot[next0].pt, fnCurr, sheen),
      facetSheenNormal(rTop[next0].pt, fnCurr, sheen),
      facetSheenNormal(rTop[c2].pt, fnCurr, sheen),
    );
  }
}

/**
 * Single slender museum-grade hexagonal quartz point with smooth arched
 * vertical ridge bevels, shoulder micro-chamfer, natural asymmetric r/z
 * rhombohedral termination facets, and gently rounded apex.
 */
function buildSingleQuartz(
  rBot: number,
  rTop: number,
  yBotShoulder: number,
  yTopShoulder: number,
  yBotTip: number,
  yTopTip: number,
  bevelAngle = 0.09,
): THREE.BufferGeometry {
  const posOut: number[] = [];
  const normOut: number[] = [];

  const rB = makeSmoothBevelHexRing(rBot, yBotShoulder, bevelAngle);
  const rMid = makeSmoothBevelHexRing((rBot + rTop) * 0.51, (yBotShoulder + yTopShoulder) * 0.5, bevelAngle);
  const rT = makeSmoothBevelHexRing(rTop, yTopShoulder, bevelAngle);
  const rTSoft = makeSmoothBevelHexRing(rTop * 0.96, yTopShoulder + 0.06, bevelAngle * 1.05);
  const rTCrown = makeSmoothBevelHexRing(
    rTop * 0.42,
    THREE.MathUtils.lerp(yTopShoulder, yTopTip, 0.58),
    bevelAngle * 1.12,
  );
  const rTApex = makeSmoothBevelHexRing(rTop * 0.045, yTopTip - 0.025, bevelAngle * 1.15);
  const topTip = new THREE.Vector3(0, yTopTip, 0);

  // Authentic natural r/z quartz rhombohedral asymmetry
  for (let i = 0; i < 6; i++) {
    const lift = i % 2 === 0 ? 0.06 : -0.032;
    rTCrown[i * 3].pt.y += lift;
    rTCrown[i * 3 + 1].pt.y += lift;
    rTCrown[i * 3 + 2].pt.y += lift;
  }

  const rBSoft = makeSmoothBevelHexRing(rBot * 0.96, yBotShoulder - 0.05, bevelAngle * 1.05);
  const rBCrown = makeSmoothBevelHexRing(
    rBot * 0.44,
    THREE.MathUtils.lerp(yBotShoulder, yBotTip, 0.58),
    bevelAngle * 1.12,
  );
  const rBApex = makeSmoothBevelHexRing(rBot * 0.045, yBotTip + 0.025, bevelAngle * 1.15);
  const botTip = new THREE.Vector3(0, yBotTip, 0);

  emitSmoothHexBand(posOut, normOut, rB, rMid, 0.085);
  emitSmoothHexBand(posOut, normOut, rMid, rT, 0.085);
  emitSmoothHexBand(posOut, normOut, rT, rTSoft, 0.14);
  emitSmoothHexBand(posOut, normOut, rTSoft, rTCrown, 0.09);
  emitSmoothHexBand(posOut, normOut, rTCrown, rTApex, 0.1);

  emitSmoothHexBand(posOut, normOut, rBSoft, rB, 0.14);
  emitSmoothHexBand(posOut, normOut, rBCrown, rBSoft, 0.09);
  emitSmoothHexBand(posOut, normOut, rBApex, rBCrown, 0.1);

  const up = new THREE.Vector3(0, 1, 0);
  const down = new THREE.Vector3(0, -1, 0);
  for (let i = 0; i < 18; i++) {
    const next = (i + 1) % 18;
    const nt0 = new THREE.Vector3(rTApex[i].pt.x, 0.08, rTApex[i].pt.z).normalize();
    const nt1 = new THREE.Vector3(rTApex[next].pt.x, 0.08, rTApex[next].pt.z).normalize();
    pushSmoothTri(posOut, normOut, topTip, rTApex[i].pt, rTApex[next].pt, up, nt0, nt1, up);

    const nb0 = new THREE.Vector3(rBApex[i].pt.x, -0.08, rBApex[i].pt.z).normalize();
    const nb1 = new THREE.Vector3(rBApex[next].pt.x, -0.08, rBApex[next].pt.z).normalize();
    pushSmoothTri(posOut, normOut, botTip, rBApex[next].pt, rBApex[i].pt, down, nb1, nb0, down);
  }

  return buildGeoWithNormals(posOut, normOut);
}

/**
 * High-jewelry 5-point asymmetric aura-quartz crystal cluster merged into 1 draw call:
 * slender tall hero crystal + 2 graceful flanking twins + 2 delicate basal shards.
 */
function makeQuartzClusterGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Tall slender hero double-terminated crystal
  const hero = buildSingleQuartz(0.39, 0.43, -0.78, 0.72, -1.5, 1.62, 0.092);
  hero.rotateZ(-0.045);
  hero.rotateY(0.18);
  parts.push(hero);

  // 2. Graceful mid-right twin
  const twinR = buildSingleQuartz(0.24, 0.26, -0.68, 0.34, -1.04, 0.96, 0.098);
  twinR.rotateZ(-0.44);
  twinR.rotateX(0.12);
  twinR.rotateY(0.45);
  twinR.translate(0.42, -0.24, 0.14);
  parts.push(twinR);

  // 3. Graceful mid-left twin
  const twinL = buildSingleQuartz(0.21, 0.23, -0.6, 0.22, -0.94, 0.78, 0.098);
  twinL.rotateZ(0.5);
  twinL.rotateX(-0.14);
  twinL.rotateY(-0.55);
  twinL.translate(-0.38, -0.34, -0.1);
  parts.push(twinL);

  // 4. Forward accent shard
  const shardF = buildSingleQuartz(0.15, 0.165, -0.45, 0.12, -0.72, 0.54, 0.1);
  shardF.rotateX(0.52);
  shardF.rotateZ(-0.2);
  shardF.translate(0.12, -0.52, 0.32);
  parts.push(shardF);

  // 5. Rear-left counter-balance shard
  const shardB = buildSingleQuartz(0.14, 0.155, -0.42, 0.08, -0.68, 0.46, 0.1);
  shardB.rotateX(-0.46);
  shardB.rotateZ(0.36);
  shardB.translate(-0.2, -0.54, -0.28);
  parts.push(shardB);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return buildSingleQuartz(0.42, 0.46, -0.78, 0.72, -1.5, 1.62, 0.092);
  merged.center();
  return merged;
}

/**
 * Sleek architectural chamfered hexagonal prism with smooth 2-strip arched vertical
 * edge fillets, 3-tier sculpted crown & base collars, subtle waist micro-groove,
 * and polished luminous hexagonal end-tables.
 */
function makeChamferedHexPrismGeo(): THREE.BufferGeometry {
  const posOut: number[] = [];
  const normOut: number[] = [];
  const bev = 0.105;

  const levels: Array<[number, number, number]> = [
    [0.52, -1.16, 0.06], // bottom table
    [0.64, -1.12, 0.12], // bottom arched collar 1
    [0.73, -1.03, 0.12], // bottom arched collar 2
    [0.78, -0.9, 0.1],   // lower shaft shoulder
    [0.78, -0.12, 0.075], // subtle architectural waist band start
    [0.745, -0.05, 0.12], // subtle recessed waist groove
    [0.745, 0.05, 0.12],
    [0.78, 0.12, 0.075],  // subtle architectural waist band end
    [0.78, 0.9, 0.1],     // upper shaft shoulder
    [0.73, 1.03, 0.12],   // top arched collar 2
    [0.64, 1.12, 0.12],   // top arched collar 1
    [0.52, 1.16, 0.06],   // top table
  ];

  const rings = levels.map(([r, y]) => makeSmoothBevelHexRing(r, y, bev, 1.014));
  for (let l = 0; l < rings.length - 1; l++) {
    emitSmoothHexBand(posOut, normOut, rings[l], rings[l + 1], levels[l][2]);
  }

  const botCenter = new THREE.Vector3(0, -1.16, 0);
  const topCenter = new THREE.Vector3(0, 1.16, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const down = new THREE.Vector3(0, -1, 0);
  const rBot = rings[0];
  const rTop = rings[rings.length - 1];
  for (let i = 0; i < 18; i++) {
    const next = (i + 1) % 18;
    pushSmoothTri(
      posOut,
      normOut,
      botCenter,
      rBot[next].pt,
      rBot[i].pt,
      down,
      facetSheenNormal(rBot[next].pt, down, 0.06),
      facetSheenNormal(rBot[i].pt, down, 0.06),
      down,
    );
    pushSmoothTri(
      posOut,
      normOut,
      topCenter,
      rTop[i].pt,
      rTop[next].pt,
      up,
      facetSheenNormal(rTop[i].pt, up, 0.06),
      facetSheenNormal(rTop[next].pt, up, 0.06),
      up,
    );
  }

  return buildGeoWithNormals(posOut, normOut);
}

/**
 * Sculpted jewel stellated polyhedron: each icosahedron face steps through a
 * recessed bevel collar into a slender, gently concave-tapered crystalline star
 * spike with smooth beveled ridges and a micro-domed gleaming tip.
 */
function makeStellatedGeo(radius: number): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(radius * 0.68, 0);
  const nonIdx = base.index ? base.toNonIndexed() : base;
  if (nonIdx !== base) base.dispose();
  const src = nonIdx.attributes.position as THREE.BufferAttribute;
  const posOut: number[] = [];
  const normOut: number[] = [];

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const center = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i < src.count; i += 3) {
    a.fromBufferAttribute(src, i);
    b.fromBufferAttribute(src, i + 1);
    c.fromBufferAttribute(src, i + 2);
    center.copy(a).add(b).add(c).divideScalar(3);
    normal.copy(center).normalize();

    const makeTriRing = (inset: number, lift: number) => [
      new THREE.Vector3().lerpVectors(a, center, inset).addScaledVector(normal, lift),
      new THREE.Vector3().lerpVectors(b, center, inset).addScaledVector(normal, lift),
      new THREE.Vector3().lerpVectors(c, center, inset).addScaledVector(normal, lift),
    ];

    const r0 = [a.clone(), b.clone(), c.clone()];
    const rCollar = makeTriRing(0.2, 0.075);
    const rWaist = makeTriRing(0.54, radius * 0.34); // slender concave elegance!
    const rTip = makeTriRing(0.91, radius * 0.72);
    const apex = center.clone().addScaledVector(normal, radius * 0.755);

    const tiers = [r0, rCollar, rWaist, rTip];
    for (let t = 0; t < tiers.length - 1; t++) {
      const low = tiers[t];
      const high = tiers[t + 1];
      const fNorms: THREE.Vector3[] = [];
      for (let k = 0; k < 3; k++) {
        const kn = (k + 1) % 3;
        const n = new THREE.Vector3()
          .subVectors(low[kn], low[k])
          .cross(new THREE.Vector3().subVectors(high[k], low[k]))
          .normalize();
        const mid = new THREE.Vector3().copy(low[k]).add(low[kn]).add(high[k]);
        if (n.dot(mid) < 0) n.negate();
        fNorms.push(n);
      }

      for (let k = 0; k < 3; k++) {
        const kn = (k + 1) % 3;
        const nFace = fNorms[k];
        const nPrev = fNorms[(k + 2) % 3];
        const nNext = fNorms[kn];
        // Blend ridge normals subtly so every star ridge catches a smooth satin highlight
        const ridgeBlend = t === 0 ? 0.14 : 0.24;
        const nL = nFace.clone().lerp(nPrev, ridgeBlend).normalize();
        const nR = nFace.clone().lerp(nNext, ridgeBlend).normalize();
        pushSmoothQuad(posOut, normOut, low[k], low[kn], high[kn], high[k], nL, nR, nR, nL);
      }
    }

    // Smooth micro-domed tip cap
    for (let k = 0; k < 3; k++) {
      const kn = (k + 1) % 3;
      const n0 = rTip[k].clone().sub(center).normalize().lerp(normal, 0.6).normalize();
      const n1 = rTip[kn].clone().sub(center).normalize().lerp(normal, 0.6).normalize();
      pushSmoothTri(posOut, normOut, apex, rTip[k], rTip[kn], normal, n0, n1, normal);
    }
  }
  nonIdx.dispose();
  return buildGeoWithNormals(posOut, normOut);
}

/**
 * Smooth open-curve tube with optional variable radius profile AND rounded
 * hemispherical end-caps (zero hollow pipe cut-offs).
 */
function makeCappedTubeGeo(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs: number,
  baseRadius: number,
  radialSegs: number,
  radiusFn?: (t: number) => number,
  capRings = 4,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const indices: number[] = [];
  const stride = radialSegs + 1;

  const pushRing = (
    center: THREE.Vector3,
    N: THREE.Vector3,
    B: THREE.Vector3,
    radius: number,
  ) => {
    const r = Math.max(0.0008, radius);
    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const cos = -Math.cos(v);
      const sin = Math.sin(v);
      positions.push(
        center.x + r * (cos * N.x + sin * B.x),
        center.y + r * (cos * N.y + sin * B.y),
        center.z + r * (cos * N.z + sin * B.z),
      );
    }
  };

  const pStart = curve.getPointAt(0);
  const rStart = baseRadius * (radiusFn ? radiusFn(0) : 1);
  const capPt = new THREE.Vector3();

  // Start hemisphere cap (pole -> ring 0)
  for (let c = capRings; c >= 1; c--) {
    const phi = (c / capRings) * (Math.PI * 0.5);
    const offset = -Math.sin(phi) * rStart;
    const rad = Math.cos(phi) * rStart;
    capPt.copy(pStart).addScaledVector(frames.tangents[0], offset);
    pushRing(capPt, frames.normals[0], frames.binormals[0], rad);
  }

  // Main swept body
  const pt = new THREE.Vector3();
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    const r = baseRadius * (radiusFn ? radiusFn(t) : 1);
    pushRing(pt, frames.normals[i], frames.binormals[i], r);
  }

  // End hemisphere cap (last ring -> pole)
  const pEnd = curve.getPointAt(1);
  const rEnd = baseRadius * (radiusFn ? radiusFn(1) : 1);
  const tEnd = frames.tangents[tubularSegs];
  const nEnd = frames.normals[tubularSegs];
  const bEnd = frames.binormals[tubularSegs];
  for (let c = 1; c <= capRings; c++) {
    const phi = (c / capRings) * (Math.PI * 0.5);
    const offset = Math.sin(phi) * rEnd;
    const rad = Math.cos(phi) * rEnd;
    capPt.copy(pEnd).addScaledVector(tEnd, offset);
    pushRing(capPt, nEnd, bEnd, rad);
  }

  const totalRings = capRings + (tubularSegs + 1) + capRings;
  for (let i = 0; i < totalRings - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Closed elliptical twisted ribbon tube (gives infinityRibbon a sleek sculptural profile).
 */
function makeEllipticalClosedTube(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs: number,
  rx: number,
  ry: number,
  radialSegs: number,
  twistTurns = 1,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, true);
  const positions: number[] = [];
  const indices: number[] = [];
  const stride = radialSegs + 1;
  const pt = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = (i % tubularSegs) / tubularSegs;
    curve.getPointAt(t, pt);
    const N = frames.normals[i % tubularSegs];
    const B = frames.binormals[i % tubularSegs];
    const twist = t * Math.PI * 2 * twistTurns;
    const ct = Math.cos(twist);
    const st = Math.sin(twist);

    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const lx = -Math.cos(v) * rx;
      const ly = Math.sin(v) * ry;
      const nx = lx * ct - ly * st;
      const ny = lx * st + ly * ct;
      positions.push(
        pt.x + nx * N.x + ny * B.x,
        pt.y + nx * N.y + ny * B.y,
        pt.z + nx * N.z + ny * B.z,
      );
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  raw.setIndex(indices);
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

// =============================================================================
// Organic & Specialty Parametric Builders
// =============================================================================

function makeOrganicRecord(
  radius: number,
  detail: number,
  waveMode: 'classic' | 'mercury' = 'classic',
): OrganicMeshRecord {
  const raw = new THREE.IcosahedronGeometry(radius, detail);
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const geometry = mergeVertices(raw, 1e-4);
  raw.dispose();
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const baseDirections = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    baseDirections[i * 3] = x / len;
    baseDirections[i * 3 + 1] = y / len;
    baseDirections[i * 3 + 2] = z / len;
  }
  return {
    geometry,
    baseDirections,
    baseRadius: radius,
    warpScale: waveMode === 'mercury' ? 1.15 : 1.0,
    waveMode,
  };
}

export function applyOrganicWarpRecord(
  rec: OrganicMeshRecord,
  warpPercent: number,
  phase: number,
): void {
  const pos = rec.geometry.attributes.position as THREE.BufferAttribute;
  const dirs = rec.baseDirections;
  const r0 = rec.baseRadius;
  if (rec.waveMode === 'mercury') {
    const amp = Math.max(0.18, Math.min(1, warpPercent / 100));
    for (let i = 0; i < pos.count; i++) {
      const nx = dirs[i * 3];
      const ny = dirs[i * 3 + 1];
      const nz = dirs[i * 3 + 2];
      const ridge =
        Math.sin((nx * 3.6 + nz * 2.2) * 1.4 + phase) * 0.24 +
        Math.cos(ny * 5.2 - phase * 0.8) * 0.18 +
        Math.sin((nx - ny + nz) * 4.0 + phase * 0.5) * 0.12;
      const sx = 1.24;
      const sy = 0.68;
      const sz = 1.12;
      const r = r0 * Math.max(0.45, 1 + ridge * amp);
      pos.setXYZ(i, nx * r * sx, ny * r * sy, nz * r * sz);
    }
  } else {
    for (let i = 0; i < pos.count; i++) {
      const nx = dirs[i * 3];
      const ny = dirs[i * 3 + 1];
      const nz = dirs[i * 3 + 2];
      const mult = evaluateOrganicDisplacement(nx, ny, nz, warpPercent, phase);
      const r = r0 * mult;
      pos.setXYZ(i, nx * r, ny * r, nz * r);
    }
  }
  pos.needsUpdate = true;
  rec.geometry.computeVertexNormals();
}

function makePetalGeo(detail: DetailTier): THREE.BufferGeometry {
  const segs = detail === 'low' ? 10 : detail === 'mid' ? 14 : 18;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.27, 0.2, 0.36, 0.74, 0.04, 1.13);
  shape.quadraticCurveTo(0, 1.18, -0.04, 1.13);
  shape.bezierCurveTo(-0.36, 0.74, -0.27, 0.2, 0, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.048,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.024,
    bevelSegments: detail === 'low' ? 2 : 3,
    curveSegments: segs,
  });
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const yn = Math.max(0, Math.min(1, y / 1.18));
    // Smooth botanical cupping + delicate outward tip recurve
    const cup = x * x * 0.5 - Math.sin(yn * Math.PI) * 0.14 + Math.pow(yn, 3) * 0.09;
    pos.setZ(i, z + cup - 0.024);
  }
  pos.needsUpdate = true;
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  return geo;
}

function makeMobiusGeo(detail: DetailTier): THREE.BufferGeometry {
  const uSeg = detail === 'low' ? 60 : detail === 'mid' ? 88 : 116;
  const vSeg = detail === 'low' ? 12 : detail === 'mid' ? 16 : 20;
  const R = 1.04;
  const halfW = 0.34;
  const thickness = 0.1;

  const positions: number[] = [];
  const indices: number[] = [];
  const ringVerts = (vSeg + 1) * 2;

  for (let iu = 0; iu <= uSeg; iu++) {
    const u = (iu / uSeg) * Math.PI * 2;
    const halfU = u * 0.5;
    const cosU = Math.cos(u);
    const sinU = Math.sin(u);
    const cosH = Math.cos(halfU);
    const sinH = Math.sin(halfU);

    const nx = -sinH * cosU;
    const ny = -sinH * sinU;
    const nz = cosH;

    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? 1 : -1;
      for (let iv = 0; iv <= vSeg; iv++) {
        const t = iv / vSeg;
        const vNorm = t * 2 - 1;
        const v = vNorm * halfW;
        // Smooth super-elliptical pillowed cross-section (zero sharp edge step)
        const taper = Math.pow(Math.max(0, 1 - vNorm * vNorm), 0.38);
        const r = R + v * cosH;
        const x = r * cosU + nx * thickness * 0.5 * sign * taper;
        const y = r * sinU + ny * thickness * 0.5 * sign * taper;
        const z = v * sinH + nz * thickness * 0.5 * sign * taper;
        positions.push(x, z, y);
      }
    }
  }

  for (let iu = 0; iu < uSeg; iu++) {
    const base = iu * ringVerts;
    const next = (iu + 1) * ringVerts;
    for (let iv = 0; iv < vSeg; iv++) {
      const a = base + iv;
      const b = next + iv;
      const c = next + iv + 1;
      const d = base + iv + 1;
      indices.push(a, b, c, a, c, d);
    }
    const off = vSeg + 1;
    for (let iv = 0; iv < vSeg; iv++) {
      const a = base + off + iv;
      const b = next + off + iv;
      const c = next + off + iv + 1;
      const d = base + off + iv + 1;
      indices.push(a, c, b, a, d, c);
    }
  }

  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  raw.setIndex(indices);
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

function makeTwistedTorusGeo(detail: DetailTier): THREE.BufferGeometry {
  const uSeg = detail === 'low' ? 60 : detail === 'mid' ? 88 : 116;
  const vSeg = detail === 'low' ? 20 : detail === 'mid' ? 28 : 36;
  const raw = new THREE.TorusGeometry(1.06, 0.35, vSeg, uSeg);
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const pos = raw.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const u = Math.atan2(y, x);
    const ringR = Math.hypot(x, y);
    const dx = ringR - 1.06;
    const dy = z;
    const v = Math.atan2(dy, dx);
    // 6 smooth periodic helical flutes (integer multiples ensure seamless wrap)
    const flute = 1 + 0.19 * Math.cos(v * 6 + u * 4);
    const newR = 1.06 + dx * flute;
    const newZ = dy * flute;
    pos.setXYZ(i, Math.cos(u) * newR, Math.sin(u) * newR, newZ);
  }
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

function makeRippleDiscGeo(detail: DetailTier): THREE.BufferGeometry {
  const rSeg = detail === 'low' ? 26 : detail === 'mid' ? 38 : 48;
  const thetaSeg = detail === 'low' ? 40 : detail === 'mid' ? 56 : 72;
  const halfThick = 0.095;
  const maxR = 1.32;
  const waveY = (t: number) => Math.cos(t * Math.PI * 5.0) * (0.21 * (1 - t * 0.48));
  const pts: THREE.Vector2[] = [];

  // Top surface (center -> outer rim)
  for (let i = 0; i <= rSeg; i++) {
    const t = i / rSeg;
    pts.push(new THREE.Vector2(Math.max(0.002, t * maxR), waveY(t) + halfThick));
  }
  // Rounded bullnose outer rim (catches clean continuous specular highlight)
  const rimY = waveY(1);
  const rimSteps = 5;
  for (let k = 1; k < rimSteps; k++) {
    const a = (k / rimSteps) * Math.PI; // 0 = top, PI = bottom
    pts.push(new THREE.Vector2(maxR + Math.sin(a) * halfThick * 0.9, rimY + Math.cos(a) * halfThick));
  }
  // Bottom surface (outer rim -> center)
  for (let i = rSeg; i >= 0; i--) {
    const t = i / rSeg;
    pts.push(new THREE.Vector2(Math.max(0.002, t * maxR), waveY(t) - halfThick));
  }

  const geo = new THREE.LatheGeometry(pts, thetaSeg);
  geo.rotateX(Math.PI * 0.28);
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  return geo;
}

function makePearlShellGeo(detail: DetailTier): THREE.BufferGeometry {
  const uSeg = detail === 'low' ? 52 : detail === 'mid' ? 78 : 104;
  const vSeg = detail === 'low' ? 14 : detail === 'mid' ? 20 : 26;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iu = 0; iu <= uSeg; iu++) {
    const t = iu / uSeg;
    const theta = t * Math.PI * 4.8;
    const growth = Math.pow(0.14 + t * 0.86, 1.45);
    const spiralR = 0.96 * growth;
    // Gently flare & roll aperture lip at the very end (t -> 1)
    const lipFlare = t > 0.92 ? 1 + Math.sin(((t - 0.92) / 0.08) * Math.PI) * 0.14 : 1;
    const tubeR = 0.34 * growth * (1 + 0.06 * Math.sin(theta * 5)) * lipFlare;
    const cx = Math.cos(theta) * spiralR;
    const cy = Math.sin(theta) * spiralR;
    const cz = (t - 0.55) * 0.56;

    const radX = Math.cos(theta);
    const radY = Math.sin(theta);
    for (let iv = 0; iv <= vSeg; iv++) {
      const phi = (iv / vSeg) * Math.PI * 2;
      const rib = 1 + 0.055 * Math.cos(phi * 10);
      const r = tubeR * rib;
      positions.push(
        cx + radX * Math.cos(phi) * r,
        cy + radY * Math.cos(phi) * r,
        cz + Math.sin(phi) * r,
      );
    }
  }

  // Smooth rounded cap closing the outer aperture so it isn't a hollow paper cut
  const endTheta = Math.PI * 4.8;
  const endCx = Math.cos(endTheta) * 0.96;
  const endCy = Math.sin(endTheta) * 0.96;
  const endCz = 0.45 * 0.56;
  const endRadX = Math.cos(endTheta);
  const endRadY = Math.sin(endTheta);
  const capRings = 3;
  const stride = vSeg + 1;

  for (let c = 1; c <= capRings; c++) {
    const f = 1 - c / capRings;
    const inset = Math.sin((c / capRings) * Math.PI * 0.5) * 0.12;
    const tanX = -Math.sin(endTheta);
    const tanY = Math.cos(endTheta);
    for (let iv = 0; iv <= vSeg; iv++) {
      const phi = (iv / vSeg) * Math.PI * 2;
      const r = Math.max(0.004, 0.34 * f);
      positions.push(
        endCx - tanX * inset + endRadX * Math.cos(phi) * r,
        endCy - tanY * inset + endRadY * Math.cos(phi) * r,
        endCz + Math.sin(phi) * r,
      );
    }
  }

  const totalRings = uSeg + capRings;
  for (let iu = 0; iu < totalRings; iu++) {
    for (let iv = 0; iv < vSeg; iv++) {
      const a = iu * stride + iv;
      const b = (iu + 1) * stride + iv;
      const c = (iu + 1) * stride + iv + 1;
      const d = iu * stride + iv + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth-filleted 6-sided crystal ray for starBurst with analytical arched edge normals.
 */
function makeCrystalRayGeo(): THREE.BufferGeometry {
  const posOut: number[] = [];
  const normOut: number[] = [];
  const bev = 0.14;
  const rBase = makeSmoothBevelHexRing(0.17, 0.14, bev, 1.012);
  const rMid = makeSmoothBevelHexRing(0.235, 0.42, bev, 1.014);
  const rUpper = makeSmoothBevelHexRing(0.105, 1.18, bev * 1.05, 1.012);
  const rTip = makeSmoothBevelHexRing(0.022, 1.44, bev * 1.15, 1.01);
  const tip = new THREE.Vector3(0, 1.49, 0);
  const up = new THREE.Vector3(0, 1, 0);

  emitSmoothHexBand(posOut, normOut, rBase, rMid, 0.09);
  emitSmoothHexBand(posOut, normOut, rMid, rUpper, 0.085);
  emitSmoothHexBand(posOut, normOut, rUpper, rTip, 0.11);

  for (let i = 0; i < 18; i++) {
    const next = (i + 1) % 18;
    const pA = rTip[i].pt;
    const pB = rTip[next].pt;
    const lenA = Math.hypot(pA.x, pA.z) || 1;
    const lenB = Math.hypot(pB.x, pB.z) || 1;
    const nA = new THREE.Vector3((pA.x / lenA) * 0.48, 0.88, (pA.z / lenA) * 0.48).normalize();
    const nB = new THREE.Vector3((pB.x / lenB) * 0.48, 0.88, (pB.z / lenB) * 0.48).normalize();
    pushSmoothTri(posOut, normOut, tip, pA, pB, up, nA, nB, up);
  }
  return buildGeoWithNormals(posOut, normOut);
}

/**
 * Sculpted teardrop-tipped royal spire for crownRing (replaces raw cones).
 */
function makeCrownSpireGeo(detail: DetailTier): THREE.BufferGeometry {
  const segs = detail === 'low' ? 12 : detail === 'mid' ? 16 : 22;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.002, 0.0),
    new THREE.Vector2(0.19, 0.02),
    new THREE.Vector2(0.21, 0.09),
    new THREE.Vector2(0.14, 0.34),
    new THREE.Vector2(0.065, 0.68),
    new THREE.Vector2(0.048, 0.78),
    // Delicate pearl finial at tip of each spire
    new THREE.Vector2(0.095, 0.87),
    new THREE.Vector2(0.088, 0.94),
    new THREE.Vector2(0.045, 0.99),
    new THREE.Vector2(0.002, 1.01),
  ];
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  return geo;
}

function createInstanced(
  geo: THREE.BufferGeometry,
  mat: THREE.MeshPhysicalMaterial,
  matrices: THREE.Matrix4[],
  castShadow: boolean,
): THREE.InstancedMesh {
  const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
  for (let i = 0; i < matrices.length; i++) {
    inst.setMatrixAt(i, matrices[i]);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = castShadow;
  inst.receiveShadow = castShadow;
  return inst;
}

// =============================================================================
// Master Shape Factory (all 42 shapes: 6 classic + 36 extended)
// =============================================================================

export function buildShapeObject(
  shape: LiquidShapeId,
  ctx: ShapeBuildContext,
): BuiltShapeHandle {
  const q = DETAIL_CONFIGS[ctx.detail];
  const group = new THREE.Group();
  const primaryMeshes: Array<THREE.Mesh | THREE.InstancedMesh> = [];
  const geoKeys: string[] = [];
  const ownedGeos: THREE.BufferGeometry[] = [];
  const extraMatKeys: string[] = [];
  const organicRecords: OrganicMeshRecord[] = [];
  let orbitRingMesh: THREE.Object3D | null = null;
  let glassSatMesh: THREE.Object3D | null = null;
  let pearlSatMesh: THREE.Object3D | null = null;

  const getGeo = (subKey: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry => {
    const fullKey = `${shape}:${subKey}:${ctx.detail}`;
    geoKeys.push(fullKey);
    return ctx.acquireGeo(fullKey, factory);
  };

  const getPresetMat = (id: LiquidMaterialId): THREE.MeshPhysicalMaterial => {
    const got = ctx.acquirePresetMat(id);
    extraMatKeys.push(got.key);
    return got.mat;
  };

  const addPrimary = (geo: THREE.BufferGeometry, cast = ctx.castShadow): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, ctx.primaryMat);
    mesh.castShadow = cast;
    mesh.receiveShadow = cast;
    if (ctx.primaryMaterialId === 'glass') mesh.renderOrder = 2;
    group.add(mesh);
    primaryMeshes.push(mesh);
    return mesh;
  };

  const addPrimaryInstanced = (
    geo: THREE.BufferGeometry,
    matrices: THREE.Matrix4[],
  ): THREE.InstancedMesh => {
    const inst = createInstanced(geo, ctx.primaryMat, matrices, ctx.castShadow);
    if (ctx.primaryMaterialId === 'glass') inst.renderOrder = 2;
    group.add(inst);
    primaryMeshes.push(inst);
    return inst;
  };

  const tubeSeg = ctx.detail === 'low' ? 60 : ctx.detail === 'mid' ? 92 : 128;
  const tubeRad = ctx.detail === 'low' ? 12 : ctx.detail === 'mid' ? 16 : 22;

  switch (shape) {
    // =========================================================================
    // CLASSIC (6 original scenes preserved with E5.6 clean inner fixes)
    // =========================================================================
    case 'composition': {
      const blobRec = makeOrganicRecord(1.02, q.organicDetail, 'classic');
      ownedGeos.push(blobRec.geometry);
      applyOrganicWarpRecord(blobRec, ctx.organicWarp, ctx.phase);
      organicRecords.push(blobRec);
      addPrimary(blobRec.geometry);

      const chromeMat = getPresetMat('chrome');
      const ringGeo = getGeo('ring', () =>
        new THREE.TorusGeometry(1.56, 0.155, q.torusRadial, q.torusTubular),
      );
      const ringMesh = new THREE.Mesh(ringGeo, chromeMat);
      ringMesh.rotation.set(Math.PI * 0.34, Math.PI * 0.16, 0);
      ringMesh.castShadow = ctx.castShadow;
      orbitRingMesh = ringMesh;
      group.add(ringMesh);

      // E5.6: Pure optical glass satellite sphere (no glowing inner core)
      const glassMat = getPresetMat('glass');
      const glassGeo = getGeo('glassSat', () =>
        new THREE.SphereGeometry(0.42, q.sphereSegments, q.sphereSegments),
      );
      const glassMesh = new THREE.Mesh(glassGeo, glassMat);
      glassMesh.renderOrder = 2;
      glassMesh.position.set(1.24, 0.96, 0.78);
      glassSatMesh = glassMesh;
      group.add(glassMesh);

      const pearlMat = getPresetMat('pearl');
      const pearlGeo = getGeo('pearlSat', () =>
        new THREE.SphereGeometry(0.32, q.sphereSegments, q.sphereSegments),
      );
      const pearlMesh = new THREE.Mesh(pearlGeo, pearlMat);
      pearlMesh.position.set(-1.34, -0.78, 0.65);
      pearlMesh.castShadow = ctx.castShadow;
      pearlSatMesh = pearlMesh;
      group.add(pearlMesh);

      const dropGeo = getGeo('drop', () => new THREE.SphereGeometry(0.11, 18, 18));
      const drop1 = new THREE.Mesh(dropGeo, chromeMat);
      drop1.position.set(-1.12, 1.08, -0.35);
      const drop2 = new THREE.Mesh(dropGeo, ctx.primaryMat);
      drop2.position.set(1.08, -1.04, -0.25);
      drop2.scale.setScalar(1.3);
      primaryMeshes.push(drop2);
      group.add(drop1, drop2);
      break;
    }

    case 'sphere': {
      const mainGeo = getGeo('main', () =>
        new THREE.SphereGeometry(1.32, q.sphereSegments, q.sphereSegments),
      );
      addPrimary(mainGeo);

      const accentMat = getPresetMat(ctx.primaryMaterialId === 'chrome' ? 'pearl' : 'chrome');
      const haloGeo = getGeo('halo', () =>
        new THREE.TorusGeometry(1.66, 0.045, 16, q.torusTubular),
      );
      const haloMesh = new THREE.Mesh(haloGeo, accentMat);
      haloMesh.rotation.set(Math.PI * 0.42, -0.25, 0.15);
      orbitRingMesh = haloMesh;
      group.add(haloMesh);
      break;
    }

    case 'torus': {
      // E5.6: Clean volume ring without inner floating center ball
      const torusGeo = getGeo('main', () =>
        new THREE.TorusGeometry(1.18, 0.46, q.torusRadial, q.torusTubular),
      );
      addPrimary(torusGeo);
      break;
    }

    case 'organic': {
      const rec = makeOrganicRecord(1.32, q.organicDetail, 'classic');
      ownedGeos.push(rec.geometry);
      applyOrganicWarpRecord(rec, ctx.organicWarp, ctx.phase);
      organicRecords.push(rec);
      addPrimary(rec.geometry);
      break;
    }

    case 'glassCrystal': {
      // E5.6: Clean refracting glass torus knot without inner sphere
      const knotGeo = getGeo('main', () =>
        new THREE.TorusKnotGeometry(0.95, 0.34, q.knotTubular, q.knotRadial, 2, 3),
      );
      addPrimary(knotGeo, false);
      break;
    }

    case 'iridescentMetal': {
      const knotGeo = getGeo('main', () =>
        new THREE.TorusKnotGeometry(0.98, 0.36, q.knotTubular, q.knotRadial, 3, 4),
      );
      addPrimary(knotGeo);
      break;
    }

    // =========================================================================
    // 2. СПИРАЛИ И ПРУЖИНЫ (capped rounded ends + variable sculpted profiles)
    // =========================================================================
    case 'helixSpring': {
      const geo = getGeo('main', () => {
        const curve = new ParametricCurve3((t, out) => {
          const a = t * Math.PI * 7.5;
          out.set(Math.cos(a) * 0.84, (t - 0.5) * 2.28, Math.sin(a) * 0.84);
        });
        return makeCappedTubeGeo(
          curve,
          tubeSeg + 20,
          0.155,
          tubeRad,
          (t) => 0.86 + 0.18 * Math.sin(t * Math.PI),
        );
      });
      addPrimary(geo);
      break;
    }

    case 'doubleHelix': {
      // E5.7.3: Graceful open 1.4-turn DNA double helix with explicit p1->p2
      // quaternion-aligned sculpted hourglass bridges (replaces dense 2.75-turn
      // compressed spring whose 9 thin rods read as radial center spokes from above).
      const turnsAngle = Math.PI * 2.8;
      const helixR = 0.66;
      const helixH = 2.58;
      const strandR = 0.132;
      const evalStrand = (t: number, phase: number, out: THREE.Vector3) => {
        const a = t * turnsAngle + phase;
        out.set(Math.cos(a) * helixR, (t - 0.5) * helixH, Math.sin(a) * helixR);
      };

      const strand1Geo = getGeo('strand1', () => {
        const curve = new ParametricCurve3((t, out) => evalStrand(t, 0, out));
        return makeCappedTubeGeo(curve, tubeSeg, strandR, tubeRad);
      });
      const strand2Geo = getGeo('strand2', () => {
        const curve = new ParametricCurve3((t, out) => evalStrand(t, Math.PI, out));
        return makeCappedTubeGeo(curve, tubeSeg, strandR, tubeRad);
      });
      addPrimary(strand1Geo);
      addPrimary(strand2Geo);

      // Watertight flared hourglass connectors embedded cleanly into both strands (1 draw call)
      const bridgeLen = helixR * 2 - strandR * 0.2;
      const rungGeo = getGeo('rung', () => {
        const pts: THREE.Vector2[] = [];
        const steps = 14;
        const half = bridgeLen * 0.5;
        pts.push(new THREE.Vector2(0.001, -half));
        for (let i = 0; i <= steps; i++) {
          const u = i / steps; // 0..1 along local Y axis
          const s = u * 2 - 1; // -1..1
          const y = s * half;
          // Flared collar (0.072) merging seamlessly into strands, slender waist (0.044)
          const r = 0.044 + 0.028 * Math.pow(Math.abs(s), 1.85);
          pts.push(new THREE.Vector2(r, y));
        }
        pts.push(new THREE.Vector2(0.001, half));
        const segs = ctx.detail === 'low' ? 10 : ctx.detail === 'mid' ? 14 : 18;
        const g = new THREE.LatheGeometry(pts, segs);
        g.deleteAttribute('uv');
        g.computeVertexNormals();
        return g;
      });

      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();
      const yAxis = new THREE.Vector3(0, 1, 0);
      const p1 = new THREE.Vector3();
      const p2 = new THREE.Vector3();
      const mid = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const rungs = 6;
      for (let i = 0; i < rungs; i++) {
        const t = 0.1 + (i / (rungs - 1)) * 0.8;
        evalStrand(t, 0, p1);
        evalStrand(t, Math.PI, p2);
        mid.addVectors(p1, p2).multiplyScalar(0.5);
        dir.subVectors(p2, p1).normalize();
        dummy.position.copy(mid);
        dummy.quaternion.setFromUnitVectors(yAxis, dir);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
      addPrimaryInstanced(rungGeo, matrices);
      break;
    }

    case 'conicalSpiral': {
      const geo = getGeo('main', () => {
        const curve = new ParametricCurve3((t, out) => {
          const a = t * Math.PI * 9.5;
          const r = 0.09 + Math.pow(t, 1.08) * 1.15;
          out.set(Math.cos(a) * r, (0.5 - t) * 2.24, Math.sin(a) * r);
        });
        // Graceful progressive taper: fine top tip -> fuller bottom coil
        return makeCappedTubeGeo(curve, tubeSeg + 24, 0.125, tubeRad, (t) => 0.42 + t * 0.78);
      });
      addPrimary(geo);
      break;
    }

    case 'spiralTorus': {
      const geo = getGeo('main', () => {
        const curve = new ParametricCurve3((t, out) => {
          const u = t * Math.PI * 2;
          const v = u * 9;
          const R = 1.05;
          const r = 0.37;
          out.set(
            (R + r * Math.cos(v)) * Math.cos(u),
            r * Math.sin(v),
            (R + r * Math.cos(v)) * Math.sin(u),
          );
        });
        return new THREE.TubeGeometry(curve, tubeSeg + 48, 0.1, Math.max(10, tubeRad - 2), true);
      });
      addPrimary(geo);
      break;
    }

    case 'infinityRibbon': {
      const geo = getGeo('main', () => {
        const curve = new ParametricCurve3((t, out) => {
          const a = t * Math.PI * 2;
          const denom = 1 + Math.sin(a) * Math.sin(a);
          const x = (1.42 * Math.cos(a)) / denom;
          const y = (1.42 * Math.sin(a) * Math.cos(a)) / denom;
          const z = 0.4 * Math.sin(a);
          out.set(x, y * 1.16, z);
        });
        return makeEllipticalClosedTube(curve, tubeSeg, 0.25, 0.115, tubeRad, 1);
      });
      addPrimary(geo);
      break;
    }

    case 'waveCoil': {
      const geo = getGeo('main', () => {
        const curve = new ParametricCurve3((t, out) => {
          const a = t * Math.PI * 2;
          const r = 1.08 + 0.27 * Math.sin(a * 6);
          const y = 0.34 * Math.cos(a * 6);
          out.set(Math.cos(a) * r, y, Math.sin(a) * r);
        });
        return new THREE.TubeGeometry(curve, tubeSeg + 20, 0.155, tubeRad, true);
      });
      addPrimary(geo);
      break;
    }

    // =========================================================================
    // 3. ТОРУСЫ И СЛОЖНЫЕ УЗЛЫ (seamless normals + instanced braidRing)
    // =========================================================================
    case 'trefoil': {
      const geo = getGeo('main', () => {
        const curve = new ParametricCurve3((t, out) => {
          const a = t * Math.PI * 2;
          const x = Math.sin(a) + 2 * Math.sin(2 * a);
          const y = Math.cos(a) - 2 * Math.cos(2 * a);
          const z = -Math.sin(3 * a);
          out.set(x * 0.42, y * 0.42, z * 0.48);
        });
        return new THREE.TubeGeometry(curve, tubeSeg + 16, 0.24, tubeRad, true);
      });
      addPrimary(geo);
      break;
    }

    case 'cinquefoil': {
      const geo = getGeo('main', () =>
        new THREE.TorusKnotGeometry(0.96, 0.255, q.knotTubular, q.knotRadial, 2, 5),
      );
      addPrimary(geo);
      break;
    }

    case 'figureEight': {
      const geo = getGeo('main', () => {
        const curve = new ParametricCurve3((t, out) => {
          const a = t * Math.PI * 2;
          const r = 2 + Math.cos(2 * a);
          out.set(
            r * Math.cos(3 * a) * 0.42,
            r * Math.sin(3 * a) * 0.42,
            Math.sin(4 * a) * 0.62,
          );
        });
        return new THREE.TubeGeometry(curve, tubeSeg + 28, 0.195, tubeRad, true);
      });
      addPrimary(geo);
      break;
    }

    case 'mobiusLoop': {
      const geo = getGeo('main', () => makeMobiusGeo(ctx.detail));
      addPrimary(geo);
      break;
    }

    case 'braidRing': {
      const strandGeo = getGeo('strand', () => {
        const curve = new ParametricCurve3((t, out) => {
          const u = t * Math.PI * 2;
          const R = 1.08;
          const r = 0.24;
          const v = u * 4;
          out.set(
            (R + r * Math.cos(v)) * Math.cos(u),
            r * Math.sin(v),
            (R + r * Math.cos(v)) * Math.sin(u),
          );
        });
        return new THREE.TubeGeometry(curve, tubeSeg + 12, 0.145, Math.max(10, tubeRad - 2), true);
      });
      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();
      for (let k = 0; k < 3; k++) {
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(0, (k * Math.PI * 2) / 3, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
      addPrimaryInstanced(strandGeo, matrices);
      break;
    }

    // =========================================================================
    // 5. ДЕКОР И ФОРМЫ (InstancedMesh & merged 1-draw-call coral)
    // =========================================================================
    case 'liquidDrop': {
      const geo = getGeo('main', () => {
        const pts: THREE.Vector2[] = [];
        const steps = 40;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps; // 0 = plush base, 1 = silky domed apex
          const theta = t * Math.PI;
          const y = -Math.cos(theta) * 1.24 + 0.08;
          // Smooth sine-dome tangent at BOTH poles prevents top-down shading pinch
          const baseFullness = Math.pow(1 - t * 0.78, 0.68);
          const r = Math.max(0.0001, Math.sin(theta) * baseFullness * 1.38);
          pts.push(new THREE.Vector2(r, y));
        }
        const g = new THREE.LatheGeometry(pts, q.sphereSegments);
        g.deleteAttribute('uv');
        g.computeVertexNormals();
        return g;
      });
      addPrimary(geo);
      break;
    }

    case 'mercuryWave': {
      const rec = makeOrganicRecord(1.18, q.organicDetail, 'mercury');
      ownedGeos.push(rec.geometry);
      applyOrganicWarpRecord(rec, ctx.organicWarp, ctx.phase);
      organicRecords.push(rec);
      addPrimary(rec.geometry);
      break;
    }

    case 'lavaBlob': {
      const geo = getGeo('main', () => {
        const pts: THREE.Vector2[] = [];
        const steps = 40;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const theta = t * Math.PI;
          const y = -Math.cos(theta) * 1.28;
          const env = Math.sin(theta);
          const pinch = 0.76 + 0.3 * Math.cos((t - 0.46) * Math.PI * 2.6);
          const r = Math.max(0.0001, env * pinch * 0.94);
          pts.push(new THREE.Vector2(r, y));
        }
        const g = new THREE.LatheGeometry(pts, q.sphereSegments);
        // Smooth organic S-curve sway attenuated near poles to prevent top-down crease
        const pos = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const yn = Math.max(-1, Math.min(1, y / 1.28));
          const poleFade = 1 - yn * yn * 0.45;
          const swayX = Math.sin(y * 1.55) * 0.16 * poleFade;
          const swayZ = Math.cos(y * 1.2) * 0.09 * poleFade;
          const oval = 1 + 0.09 * Math.sin(y * 2.1) * poleFade;
          pos.setXYZ(i, x * oval + swayX, y, (z / oval) + swayZ);
        }
        pos.needsUpdate = true;
        g.deleteAttribute('uv');
        g.computeVertexNormals();
        return g;
      });
      addPrimary(geo);
      break;
    }

    case 'rippleDisc': {
      const geo = getGeo('main', () => makeRippleDiscGeo(ctx.detail));
      addPrimary(geo);
      break;
    }

    case 'fluidArch': {
      const geo = getGeo('main', () => {
        const curve = new ParametricCurve3((t, out) => {
          const a = (t - 0.5) * Math.PI * 1.18;
          out.set(
            Math.sin(a) * 1.22,
            Math.cos(a) * 1.16 - 0.34,
            Math.sin(a * 2) * 0.22,
          );
        });
        // Smooth rounded bulb ends via makeCappedTubeGeo
        return makeCappedTubeGeo(
          curve,
          tubeSeg,
          0.34,
          tubeRad,
          (t) => 0.48 + 0.68 * Math.sin(t * Math.PI),
          5,
        );
      });
      addPrimary(geo);
      break;
    }

    case 'bioCapsule': {
      const geo = getGeo('main', () => {
        const g = new THREE.CapsuleGeometry(
          0.66,
          1.28,
          Math.max(8, q.torusRadial >> 1),
          q.sphereSegments,
        );
        const pos = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const bend = Math.sin(y * 1.35) * 0.16;
          const twist = y * 0.32;
          const ct = Math.cos(twist);
          const st = Math.sin(twist);
          const bulge = 1 + 0.16 * Math.cos(y * 2.1);
          const rx = (x * ct - z * st) * bulge + bend;
          const rz = (x * st + z * ct) * bulge * 0.92;
          pos.setXYZ(i, rx, y, rz);
        }
        pos.needsUpdate = true;
        g.deleteAttribute('uv');
        g.computeVertexNormals();
        return g;
      });
      addPrimary(geo);
      break;
    }

    // =========================================================================
    // 5. ДЕКОР И ФОРМЫ (InstancedMesh & merged 1-draw-call coral)
    // =========================================================================

    case 'crownRing': {
      const baseGeo = getGeo('base', () => {
        // Sculpted 14-point rounded jewelry molding profile
        const pts: THREE.Vector2[] = [
          new THREE.Vector2(0.86, -0.145),
          new THREE.Vector2(0.96, -0.155),
          new THREE.Vector2(1.055, -0.142),
          new THREE.Vector2(1.105, -0.102),
          new THREE.Vector2(1.125, -0.045),
          new THREE.Vector2(1.115, 0.0),
          new THREE.Vector2(1.125, 0.045),
          new THREE.Vector2(1.105, 0.102),
          new THREE.Vector2(1.055, 0.142),
          new THREE.Vector2(0.96, 0.155),
          new THREE.Vector2(0.86, 0.145),
          new THREE.Vector2(0.818, 0.098),
          new THREE.Vector2(0.805, 0.0),
          new THREE.Vector2(0.818, -0.098),
          new THREE.Vector2(0.86, -0.145),
        ];
        const g = new THREE.LatheGeometry(pts, q.torusTubular);
        g.deleteAttribute('uv');
        g.computeVertexNormals();
        return g;
      });
      const baseMesh = addPrimary(baseGeo);
      baseMesh.position.y = -0.36;

      const spireGeo = getGeo('spire', () => makeCrownSpireGeo(ctx.detail));
      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();
      const count = 8;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * 0.96, -0.3, Math.sin(a) * 0.96);
        dummy.rotation.set(0, -a, 0);
        dummy.rotateZ(-0.19);
        dummy.scale.set(1, i % 2 === 0 ? 1.16 : 0.84, 1);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
      addPrimaryInstanced(spireGeo, matrices);
      break;
    }

    case 'coralFan': {
      // Tapered rounded-tip branches merged into 1 single draw call (was 5 draw calls!)
      const geo = getGeo('merged', () => {
        const branches = 5;
        const parts: THREE.BufferGeometry[] = [];
        const bSeg = Math.max(20, tubeSeg >> 1);
        const bRad = Math.max(8, tubeRad >> 1);
        for (let b = 0; b < branches; b++) {
          const az = (b / branches) * Math.PI * 2 + 0.3;
          const radialSpan = 0.72 + (b % 2) * 0.16;
          const heightSpan = 2.18 + (b % 2 === 0 ? 0.22 : -0.14);
          const curve = new ParametricCurve3((t, out) => {
            const flare = Math.pow(t, 1.32) * radialSpan;
            const twist = az + Math.sin(t * Math.PI * 1.25) * 0.42;
            const x = Math.cos(twist) * flare;
            const z = Math.sin(twist) * flare;
            const y = -1.12 + t * heightSpan;
            out.set(x, y, z);
          });
          parts.push(
            makeCappedTubeGeo(
              curve,
              bSeg,
              0.15,
              bRad,
              (t) => 1.04 - t * 0.46,
              4,
            ),
          );
        }
        const merged = mergeGeometries(parts, false);
        for (const p of parts) p.dispose();
        if (!merged) return makeFaceted(new THREE.SphereGeometry(0.8, 12, 12));
        merged.center();
        merged.computeVertexNormals();
        return merged;
      });
      addPrimary(geo);
      break;
    }

    case 'pearlShell': {
      const geo = getGeo('main', () => makePearlShellGeo(ctx.detail));
      addPrimary(geo);
      break;
    }

    // =========================================================================
    // 6. ОРБИТЫ И МНОГОСОСТАВНЫЕ КОМПОЗИЦИИ (InstancedMesh & beveled cubes)
    // =========================================================================
    case 'tripleGyro': {
      const r1 = getGeo('r1', () =>
        new THREE.TorusGeometry(1.36, 0.095, q.torusRadial, q.torusTubular),
      );
      const r2 = getGeo('r2', () =>
        new THREE.TorusGeometry(1.04, 0.082, q.torusRadial, q.torusTubular),
      );
      const r3 = getGeo('r3', () =>
        new THREE.TorusGeometry(0.72, 0.07, q.torusRadial, q.torusTubular),
      );
      const m1 = addPrimary(r1);
      m1.rotation.set(0.35, 0.2, 0);
      const m2 = addPrimary(r2);
      m2.rotation.set(Math.PI * 0.45, -0.5, 0.4);
      const m3 = addPrimary(r3);
      m3.rotation.set(-0.6, Math.PI * 0.38, 0.8);
      orbitRingMesh = m2;
      break;
    }

    case 'atomOrbits': {
      // 3 orbital rings combined into 1 InstancedMesh draw call (was 3!)
      const ringGeo = getGeo('ring', () =>
        new THREE.TorusGeometry(1.32, 0.062, 16, q.torusTubular),
      );
      const tilts: Array<[number, number, number]> = [
        [Math.PI * 0.32, 0, 0],
        [Math.PI * 0.32, (Math.PI * 2) / 3, 0],
        [Math.PI * 0.32, (Math.PI * 4) / 3, 0],
      ];
      const dummy = new THREE.Object3D();
      const ringMatrices: THREE.Matrix4[] = [];
      for (const [rx, ry, rz] of tilts) {
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(rx, ry, rz);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        ringMatrices.push(dummy.matrix.clone());
      }
      addPrimaryInstanced(ringGeo, ringMatrices);

      // External orbiting satellite pearls (1 InstancedMesh, zero enclosed glass core)
      const satGeo = getGeo('sat', () => new THREE.SphereGeometry(0.165, 20, 20));
      const satMatrices: THREE.Matrix4[] = [];
      for (let i = 0; i < 3; i++) {
        const [rx, ry, rz] = tilts[i];
        const e = new THREE.Euler(rx, ry, rz);
        const angle = i * 2.1 + 0.6;
        const p = new THREE.Vector3(Math.cos(angle) * 1.32, Math.sin(angle) * 1.32, 0).applyEuler(e);
        dummy.position.copy(p);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        satMatrices.push(dummy.matrix.clone());
      }
      addPrimaryInstanced(satGeo, satMatrices);
      break;
    }

    case 'planetCluster': {
      const sphGeo = getGeo('sph', () =>
        new THREE.SphereGeometry(
          0.46,
          Math.max(18, q.sphereSegments - 10),
          Math.max(18, q.sphereSegments - 10),
        ),
      );
      const specs: Array<[number, number, number, number]> = [
        [0.0, 0.0, 0.0, 1.25],
        [0.86, 0.58, 0.36, 0.78],
        [-0.84, 0.42, -0.35, 0.72],
        [0.52, -0.82, -0.28, 0.66],
        [-0.62, -0.64, 0.55, 0.58],
        [0.08, 0.96, -0.42, 0.48],
        [0.98, -0.24, 0.48, 0.42],
        [-0.96, -0.14, -0.56, 0.38],
      ];
      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();
      for (const [x, y, z, s] of specs) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
      addPrimaryInstanced(sphGeo, matrices);
      break;
    }

    case 'ringCascade': {
      const unitRing = getGeo('ring', () =>
        new THREE.TorusGeometry(1.0, 0.082, 16, q.torusTubular),
      );
      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();
      const count = 5;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const s = 0.58 + Math.sin(t * Math.PI) * 0.68;
        dummy.position.set(0, (t - 0.5) * 1.65, 0);
        dummy.rotation.set(Math.PI * 0.42 + (t - 0.5) * 0.35, (t - 0.5) * 0.4, 0);
        dummy.scale.set(s, s, 1);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
      addPrimaryInstanced(unitRing, matrices);
      break;
    }

    case 'cubeMatrix': {
      // Sculpted smooth-fillet jewel cubes via InstancedMesh
      const boxGeo = getGeo('box', () =>
        makeSculptedChamferedPolyhedron(new THREE.BoxGeometry(0.56, 0.56, 0.56), 0.16, {
          filletSteps: 3,
        }),
      );
      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();
      const d = 0.58;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          for (const sz of [-1, 1]) {
            dummy.position.set(sx * d, sy * d, sz * d);
            dummy.rotation.set(sx * 0.25, sy * 0.35, sz * 0.2);
            dummy.scale.setScalar(1);
            dummy.updateMatrix();
            matrices.push(dummy.matrix.clone());
          }
        }
      }
      addPrimaryInstanced(boxGeo, matrices);
      break;
    }

    case 'orbitalArcs': {
      // Smooth capped arcs (zero hollow cut-off tube ends) via 1 InstancedMesh draw call
      const arcGeo = getGeo('arc', () => {
        const arcSpan = Math.PI * 0.82;
        const curve = new ParametricCurve3((t, out) => {
          const a = (t - 0.5) * arcSpan;
          out.set(Math.cos(a) * 1.18, Math.sin(a) * 1.18, 0);
        });
        return makeCappedTubeGeo(curve, Math.max(24, q.torusTubular >> 1), 0.105, Math.max(12, tubeRad - 2));
      });
      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();
      const configs: Array<[number, number, number, number]> = [
        [0.4, 0.0, 0.2, 1.12],
        [-0.5, Math.PI * 0.55, 0.8, 0.94],
        [0.9, Math.PI * 1.1, -0.4, 0.78],
        [-0.8, Math.PI * 1.62, 1.1, 1.02],
      ];
      for (const [rx, ry, rz, s] of configs) {
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(rx, ry, rz);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
      addPrimaryInstanced(arcGeo, matrices);
      break;
    }
  }

  return {
    group,
    primaryMeshes,
    geoKeys,
    ownedGeos,
    extraMatKeys,
    organicRecords,
    orbitRingMesh,
    glassSatMesh,
    pearlSatMesh,
  };
}

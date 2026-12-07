import assert from 'node:assert/strict';
import test from 'node:test';
import { extractContoursFromAlphaMask } from './cutoutContour';
import { createCutout3DMaterial, buildCutout3DMaterialSpec } from './cutout3dEngine';
import {
  CUTOUT3D_MATERIAL_OPTIONS,
  DEFAULT_CUTOUT3D_PARAMS,
  buildCutout3DGeometry,
  sanitizeCutout3DParams,
  validateWatertightMesh,
} from './cutout3dGeometry';
import {
  addCutout3DLayer,
  addIconLayer,
  buildIconProjectExportPayload,
  collectDocumentAssetIds,
  createDefaultIconDocument,
  createInitialIconHistory,
  pushIconHistorySnapshot,
  stepIconHistoryRedo,
  stepIconHistoryUndo,
  validateIconProjectImportJson,
} from './iconProjects';
import type { IconCutout3DLayer } from '../types/iconStudio';

function makeAlphaMask(w: number, h: number, fillFn: (x: number, y: number) => boolean): Uint8ClampedArray {
  const mask = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      mask[y * w + x] = fillFn(x, y) ? 255 : 0;
    }
  }
  return mask;
}

test('Simple outer contour builds closed watertight 3D mesh with interior Steiner points', () => {
  const w = 96;
  const h = 96;
  const mask = makeAlphaMask(w, h, (x, y) => {
    const dx = x - 48;
    const dy = y - 48;
    return Math.hypot(dx, dy) <= 32;
  });

  const contour = extractContoursFromAlphaMask(mask, w, h);
  assert.equal(contour.error, undefined);
  assert.equal(contour.parts.length, 1);
  assert.equal(contour.parts[0].holes.length, 0);

  const built = buildCutout3DGeometry(contour, DEFAULT_CUTOUT3D_PARAMS);
  assert.equal(built.error, undefined);
  assert.ok(built.geometry);
  assert.equal(built.partCount, 1);
  assert.ok(built.steinerCount > 15, `expected interior Steiner points, got ${built.steinerCount}`);

  const stats = validateWatertightMesh(built.geometry!);
  assert.equal(stats.watertight, true);
  assert.equal(stats.openEdges, 0);
  assert.equal(stats.nonManifoldEdges, 0);
  assert.equal(stats.hasFiniteAttributes, true);
  assert.ok(stats.signedVolume > 0.05, `expected positive 3D volume, got ${stats.signedVolume}`);
  built.geometry!.dispose();
});

test('Contour with interior hole builds watertight ring without filling the hole', () => {
  const w = 112;
  const h = 112;
  const mask = makeAlphaMask(w, h, (x, y) => {
    const r = Math.hypot(x - 56, y - 56);
    return r <= 42 && r >= 18;
  });

  const contour = extractContoursFromAlphaMask(mask, w, h);
  assert.equal(contour.error, undefined);
  assert.equal(contour.parts.length, 1);
  assert.equal(contour.parts[0].holes.length, 1);

  const built = buildCutout3DGeometry(contour, {
    ...DEFAULT_CUTOUT3D_PARAMS,
    bevelRadius: 0.12,
    reliefHeight: 0.5,
  });
  assert.equal(built.error, undefined);
  assert.ok(built.geometry);
  assert.equal(built.holeCount, 1);
  assert.ok(built.stats?.watertight);
  assert.equal(built.stats?.openEdges, 0);
  assert.equal(built.stats?.nonManifoldEdges, 0);

  // Confirm no vertex lies inside the center hole radius (~0.32 in normalized [-1, 1] world coords)
  const pos = built.geometry!.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    assert.ok(Math.hypot(x, y) > 0.2, `unexpected vertex near hole center at (${x}, ${y})`);
  }
  built.geometry!.dispose();
});

test('Multiple disconnected parts merge into watertight combined mesh', () => {
  const w = 128;
  const h = 96;
  const mask = makeAlphaMask(w, h, (x, y) => {
    const leftCircle = Math.hypot(x - 32, y - 48) <= 20;
    const rightSquare = x >= 76 && x <= 112 && y >= 26 && y <= 70;
    return leftCircle || rightSquare;
  });

  const contour = extractContoursFromAlphaMask(mask, w, h);
  assert.equal(contour.error, undefined);
  assert.equal(contour.parts.length, 2);

  const built = buildCutout3DGeometry(contour, DEFAULT_CUTOUT3D_PARAMS);
  assert.equal(built.error, undefined);
  assert.ok(built.geometry);
  assert.equal(built.partCount, 2);
  assert.equal(built.stats?.watertight, true);
  assert.equal(built.stats?.openEdges, 0);
  assert.equal(built.stats?.nonManifoldEdges, 0);
  assert.ok((built.stats?.signedVolume ?? 0) > 0.05);
  built.geometry!.dispose();
});

test('Thin concave L-shape clamps bevel safely via local SDF without self-intersection', () => {
  const w = 112;
  const h = 112;
  const mask = makeAlphaMask(w, h, (x, y) => {
    const verticalArm = x >= 20 && x <= 32 && y >= 18 && y <= 94;
    const horizontalArm = x >= 20 && x <= 94 && y >= 80 && y <= 94;
    return verticalArm || horizontalArm;
  });

  const contour = extractContoursFromAlphaMask(mask, w, h);
  assert.equal(contour.error, undefined);
  assert.equal(contour.parts.length, 1);

  // Deliberately request large bevelRadius wider than the 12px thin arm
  const built = buildCutout3DGeometry(contour, {
    ...DEFAULT_CUTOUT3D_PARAMS,
    bevelRadius: 0.28,
    bevelStrength: 1.0,
    depth: 0.45,
    quality: 'high',
  });
  assert.equal(built.error, undefined);
  assert.ok(built.geometry);
  assert.equal(built.stats?.watertight, true);
  assert.equal(built.stats?.openEdges, 0);
  assert.equal(built.stats?.nonManifoldEdges, 0);
  assert.equal(built.stats?.hasFiniteAttributes, true);
  built.geometry!.dispose();
});

test('Blank or degenerate alpha mask fails gracefully with clear Russian message', () => {
  const emptyMask = new Uint8ClampedArray(64 * 64);
  const contour = extractContoursFromAlphaMask(emptyMask, 64, 64);
  assert.ok(contour.error && contour.error.length > 10);
  assert.equal(contour.parts.length, 0);

  const built = buildCutout3DGeometry(contour, DEFAULT_CUTOUT3D_PARAMS);
  assert.equal(built.geometry, null);
  assert.ok(built.error && built.error.length > 10);
});

test('All 4 materials and Liquid Glass transparent PNG mode preserve alpha without transmission blackouts', () => {
  assert.equal(CUTOUT3D_MATERIAL_OPTIONS.length, 4);

  for (const meta of CUTOUT3D_MATERIAL_OPTIONS) {
    const params = sanitizeCutout3DParams({
      material: meta.id,
      color: meta.defaultColor,
      roughness: meta.defaultRoughness,
      envIntensity: meta.defaultEnvIntensity,
      glassOpacity: 0.36,
    });

    const specPreview = buildCutout3DMaterialSpec(params, { transparentExport: false, isSoftwareGl: false });
    const specExport = buildCutout3DMaterialSpec(params, { transparentExport: true, isSoftwareGl: false });
    const specSoftware = buildCutout3DMaterialSpec(params, { transparentExport: true, isSoftwareGl: true });

    const { material, textures } = createCutout3DMaterial(params, {
      transparentExport: true,
      isSoftwareGl: false,
    });

    assert.equal(material.transmission, 0);
    if (meta.id === 'liquidGlass') {
      assert.equal(specExport.transmission, 0);
      assert.equal(specSoftware.transmission, 0);
      assert.equal(specExport.transparent, true);
      assert.equal(specExport.depthWrite, false);
      assert.equal(specExport.fresnelShader, true);
      assert.ok(specPreview.opacity < 1);
      assert.equal(material.transparent, true);
      assert.equal(typeof material.onBeforeCompile, 'function');
    } else {
      assert.equal(specExport.transparent, false);
      assert.equal(material.transparent, false);
    }

    material.dispose();
    for (const tex of textures) tex.dispose();
  }
});

test('E5.8.2 integration: Cutout3D layer preserves source raster layer, supports Undo/Redo and JSON round-trip', () => {
  let doc = createDefaultIconDocument(undefined, '3D Icon Test');
  doc = addIconLayer(doc, {
    name: 'Вырезка лого',
    assetId: 'asset_cutout_2d',
    sourceName: 'logo_cutout.png',
    scale: 60,
  });

  let history = createInitialIconHistory(doc);
  assert.equal(doc.layers.length, 1);

  const params3d = sanitizeCutout3DParams({
    material: 'liquidGlass',
    depth: 0.42,
    bevelRadius: 0.14,
    bevelStrength: 0.9,
    reliefHeight: 0.65,
  });

  const docWith3D = addCutout3DLayer(doc, {
    name: 'Вырезка лого 3D',
    assetId: 'asset_baked_3d',
    sourceAssetId: 'asset_cutout_2d',
    sourceName: 'logo_cutout_3d.png',
    params3d: { ...params3d },
  });

  history = pushIconHistorySnapshot(history, docWith3D);
  assert.equal(docWith3D.layers.length, 2);
  assert.equal(docWith3D.layers[0].kind, 'raster');
  assert.equal(docWith3D.layers[0].assetId, 'asset_cutout_2d');

  const layer3d = docWith3D.layers[1] as IconCutout3DLayer;
  assert.equal(layer3d.kind, 'cutout3d');
  assert.equal(layer3d.assetId, 'asset_baked_3d');
  assert.equal(layer3d.sourceAssetId, 'asset_cutout_2d');
  assert.equal(layer3d.params3d.material, 'liquidGlass');
  assert.equal(layer3d.params3d.depth, 0.42);
  assert.deepEqual(collectDocumentAssetIds(docWith3D).sort(), ['asset_baked_3d', 'asset_cutout_2d']);

  // Undo removes 3D layer while keeping original raster layer intact
  const undoRes = stepIconHistoryUndo(history);
  assert.ok(undoRes.snapshot);
  assert.equal(undoRes.snapshot!.document.layers.length, 1);
  assert.equal(undoRes.snapshot!.document.layers[0].assetId, 'asset_cutout_2d');

  // Redo restores 3D layer and params3d cleanly
  const redoRes = stepIconHistoryRedo(undoRes.nextState);
  assert.ok(redoRes.snapshot);
  assert.equal(redoRes.snapshot!.document.layers.length, 2);
  assert.equal((redoRes.snapshot!.document.layers[1] as IconCutout3DLayer).sourceAssetId, 'asset_cutout_2d');

  // JSON export & validate round-trip preserves cutout3d metadata and sourceAssetId
  const payload = buildIconProjectExportPayload(
    {
      id: docWith3D.id,
      name: docWith3D.name,
      document: docWith3D,
      thumbnailDataUrl: null,
      layerCount: docWith3D.layers.length,
      createdAt: docWith3D.createdAt,
      updatedAt: docWith3D.updatedAt,
    },
    {
      asset_cutout_2d: {
        id: 'asset_cutout_2d',
        name: 'logo_cutout.png',
        mimeType: 'image/png',
        width: 128,
        height: 128,
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      },
      asset_baked_3d: {
        id: 'asset_baked_3d',
        name: 'logo_cutout_3d.png',
        mimeType: 'image/png',
        width: 512,
        height: 512,
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      },
    },
  );

  const reimported = validateIconProjectImportJson(JSON.stringify(payload));
  assert.equal(reimported.document.layers.length, 2);
  const reimported3d = reimported.document.layers[1] as IconCutout3DLayer;
  assert.equal(reimported3d.kind, 'cutout3d');
  assert.equal(reimported3d.sourceAssetId, 'asset_cutout_2d');
  assert.equal(reimported3d.params3d.material, 'liquidGlass');
  assert.equal(reimported3d.params3d.reliefHeight, 0.65);
});

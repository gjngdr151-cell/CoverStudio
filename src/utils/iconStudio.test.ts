import assert from 'node:assert/strict';
import test from 'node:test';
import type { IconDocument, IconProjectRecord } from '../types/iconStudio';
import {
  ICON_DOCUMENT_SCHEMA_VERSION,
  IconAssetRegistry,
  MAX_ICON_HISTORY,
  MAX_ICON_LAYERS,
  addIconLayer,
  buildIconProjectExportPayload,
  collectDocumentAssetIds,
  createDefaultIconDocument,
  createDefaultRasterLayer,
  createInitialIconHistory,
  duplicateIconLayer,
  getActiveIconLayer,
  hydrateDocumentAssets,
  iconSettingsToDocument,
  importIconProjectFromJson,
  pushIconHistorySnapshot,
  removeIconLayer,
  reorderIconLayer,
  sanitizeIconDocument,
  sanitizeIconSettings,
  selectIconLayer,
  serializeIconProjectToJson,
  stepIconHistoryRedo,
  stepIconHistoryUndo,
  syncActiveLayerToBaseSettings,
  toggleIconLayerLock,
  toggleIconLayerVisibility,
  updateIconLayer,
  validateIconProjectImportJson,
} from './iconProjects';
import {
  ICON_SHAPE_OPTICAL_INSET,
  buildIconGeometrySvgPath,
  buildIconPlateGeometrySvgPath,
  evaluateIconShapeRadialNorm,
  getNormalizedIconCommands,
  sampleIconGeometryContour,
  traceUnifiedPlatePath,
} from './iconGeometry';
import {
  DEFAULT_ICON_SETTINGS,
  ICON_PLATE_BORDER_ALT_SRC,
  ICON_PLATE_BORDER_SRC,
  ICON_PLATE_SHAPE_OPTIONS,
  ICON_SHAPE_OPTIONS,
  ICON_EDITOR_SHAPE_OPTIONS,
  ICON_EDITOR_STYLE_OPTIONS,
  computeIconGuideLayout,
  computeIconSurfaceRect,
  drawIconGuideOverlay,
  drawIconOverlayLayer,
  exportIconDataUrl,
  exportIconDocumentDataUrl,
  renderIconCanvas,
  renderIconDocumentCanvas,
  resolveLiquidGlassShapeParams,
  createIconSolidFillStyle,
  resolveProceduralPlate,
  applyOverlayRelief,
} from './iconRenderer';
import {
  DOCK_ASSETS_STORE_NAME,
  ICON_ASSETS_STORE_NAME,
  ICON_PROJECTS_STORE_NAME,
  ICON_STYLES_STORE_NAME,
  STUDIO_DB_NAME,
  STUDIO_DB_VERSION,
  type StudioDbLike,
  type StudioDbStoreLike,
  WORKSPACE_STORE_NAME,
  applyStudioDbUpgrade,
} from './storage';

test('Icon Editor hides Samsung, square and squircle masks while shared geometry stays compatible', () => {
  const hiddenShapes = new Set(['samsung', 'square', 'squircle']);
  assert.deepEqual(
    ICON_EDITOR_SHAPE_OPTIONS.map(({ id }) => id),
    ['ios', 'ios27', 'circle', 'oneuiClassic']
  );
  for (const id of hiddenShapes) {
    assert.ok(ICON_SHAPE_OPTIONS.some((option) => option.id === id), `shared geometry must retain ${id} for Dock Bar compatibility`);
    assert.ok(!ICON_EDITOR_SHAPE_OPTIONS.some((option) => option.id === id), `Icon Editor must hide ${id}`);
  }
});

test('Icon object style selector includes the dedicated liquid-glass material', () => {
  assert.deepEqual(
    ICON_EDITOR_STYLE_OPTIONS.map(({ id, label }) => ({ id, label })),
    [
      { id: 'none', label: 'Оригинал' },
      { id: 'lens', label: 'Линза 3D' },
      { id: 'acrylic', label: 'Акрил' },
      { id: 'acrylicGlass', label: 'Акрил 2' },
      { id: 'clay', label: 'Глина' },
      { id: 'bevel', label: 'Рельеф' },
      { id: 'liquidGlass', label: 'Жидкое стекло' },
      { id: 'gel', label: 'Мягкий гель' },
      { id: 'chrome', label: 'Хром' },
      { id: 'sticker', label: 'Объёмный стикер' },
    ]
  );
});

test('Original object style supports three-stop gradient tint and respects zero opacity', () => {
  const origDoc = globalThis.document;
  const gradientStops: Array<[number, string]> = [];
  let compositingAtFill = '';
  let fillStyleAtFill: unknown = null;
  const gradient = {
    addColorStop: (offset: number, color: string) => gradientStops.push([offset, color]),
  } as unknown as CanvasGradient;
  const tintCtx = {
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    globalCompositeOperation: 'source-over',
    fillStyle: '#000000' as string | CanvasGradient,
    save: () => {},
    restore: () => {},
    clearRect: () => {},
    drawImage: () => {},
    createLinearGradient: () => gradient,
    fillRect: () => {
      compositingAtFill = String(tintCtx.globalCompositeOperation);
      fillStyleAtFill = tintCtx.fillStyle;
    },
  } as unknown as CanvasRenderingContext2D;
  const tintCanvas = {
    width: 0,
    height: 0,
    getContext: () => tintCtx,
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => tintCanvas,
  };

  try {
    const sourceImage = { naturalWidth: 48, naturalHeight: 32 } as HTMLImageElement;
    const drawnAlphas: number[] = [];
    const mainCtx = {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
      drawImage: () => drawnAlphas.push(mainCtx.globalAlpha),
    } as unknown as CanvasRenderingContext2D;

    drawIconOverlayLayer(
      mainCtx,
      128,
      100,
      {
        ...DEFAULT_ICON_SETTINGS,
        overlayStyle: 'none',
        overlayTintEnabled: true,
        overlayTintMode: 'gradient',
        overlayGradientFrom: '#ff0000',
        overlayGradientMid: '#00ff00',
        overlayGradientTo: '#0000ff',
        overlayGradientAngle: 90,
        overlayShadow: 0,
        overlayOpacity: 100,
      },
      sourceImage,
      false
    );

    assert.equal(compositingAtFill, 'source-in');
    assert.equal(fillStyleAtFill, gradient, 'original material must use a gradient fill style');
    assert.deepEqual(gradientStops, [[0, '#ff0000'], [0.5, '#00ff00'], [1, '#0000ff']]);

    drawIconOverlayLayer(
      mainCtx,
      128,
      100,
      {
        ...DEFAULT_ICON_SETTINGS,
        overlayStyle: 'none',
        overlayTintEnabled: false,
        overlayOpacity: 0,
        overlayShadow: 0,
      },
      sourceImage,
      false
    );
    assert.equal(drawnAlphas.at(-1), 0, 'zero opacity must hide the object completely');
  } finally {
    globalThis.document = origDoc;
  }
});

test('Liquid Glass object material adds reflections without changing the cutout alpha silhouette', () => {
  const width = 32;
  const height = 28;
  const source = new Uint8ClampedArray(width * height * 4);
  for (let y = 4; y < 24; y++) {
    for (let x = 5; x < 27; x++) {
      const p = (y * width + x) * 4;
      source[p] = 36;
      source[p + 1] = 118;
      source[p + 2] = 224;
      source[p + 3] = (x === 5 || x === 26 || y === 4 || y === 23) ? 160 : 255;
    }
  }
  const result = applyOverlayRelief(source, width, height, {
    style: 'liquidGlass',
    depth: 82,
    gloss: 88,
    lightAngle: 315,
  });
  assert.equal(result.length, source.length);
  let colorChanged = false;
  for (let i = 0; i < source.length; i += 4) {
    assert.equal(result[i + 3], source[i + 3], 'Liquid Glass must preserve every source alpha value');
    if (result[i] !== source[i] || result[i + 1] !== source[i + 1] || result[i + 2] !== source[i + 2]) colorChanged = true;
  }
  assert.equal(colorChanged, true, 'Liquid Glass must add visible material shading and reflections');
});

test('Sticker relief preserves cutout alpha while adding a raised surface treatment', () => {
  const width = 36, height = 30;
  const source = new Uint8ClampedArray(width * height * 4);
  for (let y = 3; y < 27; y++) for (let x = 7; x < 29; x++) {
    const p = (y * width + x) * 4;
    source[p] = 224; source[p + 1] = 28; source[p + 2] = 32; source[p + 3] = 255;
  }
  const result = applyOverlayRelief(source, width, height, { style: 'sticker', depth: 78, gloss: 72, lightAngle: 315 });
  assert.equal(result.length, source.length);
  let changed = false;
  for (let i = 0; i < source.length; i += 4) {
    assert.equal(result[i + 3], source[i + 3]);
    if (result[i] !== source[i] || result[i + 1] !== source[i + 1] || result[i + 2] !== source[i + 2]) changed = true;
  }
  assert.equal(changed, true);
});

test('Liquid Glass keeps source alpha unchanged and preserves valid channel values', () => {
  const width = 48;
  const height = 40;
  const source = new Uint8ClampedArray(width * height * 4);
  for (let y = 5; y < 35; y++) {
    for (let x = 8; x < 40; x++) {
      const p = (y * width + x) * 4;
      source[p] = 18;
      source[p + 1] = 36;
      source[p + 2] = 68;
      source[p + 3] = x === 8 || x === 39 || y === 5 || y === 34 ? 128 : 255;
    }
  }
  const result = applyOverlayRelief(source, width, height, {
    style: 'liquidGlass',
    depth: 76,
    gloss: 64,
    lightAngle: 315,
  });
  for (let i = 0; i < source.length; i += 4) {
    assert.equal(result[i + 3], source[i + 3]);
    assert.ok(result[i] <= 255 && result[i + 1] <= 255 && result[i + 2] <= 255);
  }
});

test('Chrome and Gel object materials preserve the source alpha silhouette', () => {
  const width = 40;
  const height = 36;
  const source = new Uint8ClampedArray(width * height * 4);
  for (let y = 4; y < 32; y++) {
    for (let x = 6; x < 34; x++) {
      const p = (y * width + x) * 4;
      source[p] = 45;
      source[p + 1] = 124;
      source[p + 2] = 226;
      source[p + 3] = (x === 6 || x === 33 || y === 4 || y === 31) ? 128 : 255;
    }
  }
  for (const style of ['chrome', 'gel'] as const) {
    const result = applyOverlayRelief(source, width, height, {
      style,
      depth: 76,
      gloss: 82,
      lightAngle: 315,
    });
    for (let i = 0; i < source.length; i += 4) {
      assert.equal(result[i + 3], source[i + 3], `${style} must retain exact alpha`);
      assert.ok(result[i] <= 255 && result[i + 1] <= 255 && result[i + 2] <= 255);
    }
  }
});

test('Icon solid fill color and depth use the same path for Samsung as for every mask', () => {
  const stops: Array<[number, string]> = [];
  let gradientArgs: number[] = [];
  const context = {
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => {
      gradientArgs = [x0, y0, x1, y1];
      return {
        addColorStop: (offset: number, color: string) => stops.push([offset, color]),
      } as unknown as CanvasGradient;
    },
  } as unknown as Pick<CanvasRenderingContext2D, 'createLinearGradient'>;

  // The selected solid color is passed through unchanged, including the default graphite swatch.
  assert.equal(createIconSolidFillStyle(context, 500, '#e11d48', false), '#e11d48');
  assert.equal(createIconSolidFillStyle(context, 500, '#1b1c1f', false), '#1b1c1f');

  const depthFill = createIconSolidFillStyle(context, 500, '#e11d48', true) as CanvasGradient;
  assert.ok(depthFill);
  assert.deepEqual(gradientArgs, [0, 0, 0, 500]);
  assert.deepEqual(stops, [
    [0, '#f12d58'],
    [0.42, '#e11d48'],
    [1, '#d30f3a'],
  ]);

  const samsungGlass = resolveLiquidGlassShapeParams(500, {
    ...DEFAULT_ICON_SETTINGS,
    shape: 'samsung',
  });
  const squircleGlass = resolveLiquidGlassShapeParams(500, {
    ...DEFAULT_ICON_SETTINGS,
    shape: 'squircle',
  });
  const samsungPlateMatchGlass = resolveLiquidGlassShapeParams(500, {
    ...DEFAULT_ICON_SETTINGS,
    shape: 'samsung',
    bgMode: 'plate',
    plateMatchShape: false,
    plateShape: 'match',
  });
  assert.deepEqual(samsungGlass, squircleGlass);
  assert.deepEqual(samsungPlateMatchGlass, squircleGlass);
  assert.deepEqual(samsungGlass, { cornerR: 180, isRounded: true });
});

test('IndexedDB schema constants and additive v1->v2->v3 migration preserve existing stores', () => {
  assert.equal(STUDIO_DB_NAME, 'cover-generator-projects');
  assert.equal(STUDIO_DB_VERSION, 3);
  assert.equal(WORKSPACE_STORE_NAME, 'workspace');
  assert.equal(ICON_PROJECTS_STORE_NAME, 'icon_projects');
  assert.equal(ICON_STYLES_STORE_NAME, 'icon_styles');
  assert.equal(ICON_ASSETS_STORE_NAME, 'icon_assets');
  assert.equal(DOCK_ASSETS_STORE_NAME, 'dock_assets');

  // Simulate an existing v1 database that already has 'workspace' with saved cover data
  const stores = new Map<string, { keyPath?: unknown; indexes: { name: string; keyPath: string }[] }>();
  stores.set(WORKSPACE_STORE_NAME, { keyPath: undefined, indexes: [] });

  const mockDb: StudioDbLike = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore: (name: string, options?: IDBObjectStoreParameters): StudioDbStoreLike => {
      if (stores.has(name)) {
        throw new Error(`Must not overwrite existing object store ${name}`);
      }
      const entry = { keyPath: options?.keyPath, indexes: [] as { name: string; keyPath: string }[] };
      stores.set(name, entry);
      return {
        createIndex: (idxName: string, keyPath: string) => {
          entry.indexes.push({ name: idxName, keyPath });
          return idxName;
        },
      };
    },
  };

  applyStudioDbUpgrade(mockDb);

  assert.ok(stores.has(WORKSPACE_STORE_NAME));
  assert.ok(stores.has(ICON_PROJECTS_STORE_NAME));
  assert.ok(stores.has(ICON_STYLES_STORE_NAME));
  assert.ok(stores.has(ICON_ASSETS_STORE_NAME));
  assert.ok(stores.has(DOCK_ASSETS_STORE_NAME));
  assert.equal(stores.get(ICON_PROJECTS_STORE_NAME)?.keyPath, 'id');
  assert.equal(stores.get(ICON_STYLES_STORE_NAME)?.keyPath, 'id');
  assert.equal(stores.get(ICON_ASSETS_STORE_NAME)?.keyPath, 'id');
  assert.equal(stores.get(DOCK_ASSETS_STORE_NAME)?.keyPath, 'key');
  assert.deepEqual(stores.get(ICON_PROJECTS_STORE_NAME)?.indexes, [
    { name: 'by_updatedAt', keyPath: 'updatedAt' },
  ]);
  assert.deepEqual(stores.get(ICON_STYLES_STORE_NAME)?.indexes, [
    { name: 'by_updatedAt', keyPath: 'updatedAt' },
  ]);

  // Idempotent on subsequent upgrade checks (including v2 -> v3 where icon_* already exist)
  assert.doesNotThrow(() => applyStudioDbUpgrade(mockDb));
});

test('IconDocument sanitation normalizes legacy layers and preserves baked images', () => {
  const emptyDoc = createDefaultIconDocument({ solidColor: '#112233', shape: 'ios' }, 'Тест-проект');
  assert.equal(emptyDoc.schemaVersion, ICON_DOCUMENT_SCHEMA_VERSION);
  assert.equal(emptyDoc.name, 'Тест-проект');
  assert.equal(emptyDoc.base.solidColor, '#112233');
  assert.equal(emptyDoc.base.shape, 'ios');
  assert.equal(emptyDoc.layers.length, 0);
  assert.equal(emptyDoc.activeLayerId, null);

  // Convert legacy IconSettings with an active overlay image asset
  const legacyConverted = iconSettingsToDocument(
    {
      ...DEFAULT_ICON_SETTINGS,
      name: 'Legacy Icon',
      overlayScale: 78,
      overlayX: 12,
      overlayY: -8,
      overlayStyle: 'bevel',
      clipOverlayToMask: false,
    },
    {
      overlayAssetId: 'asset_legacy_1',
      overlayName: 'logo.png',
    }
  );
  assert.equal(legacyConverted.layers.length, 1);
  assert.equal(legacyConverted.layers[0].assetId, 'asset_legacy_1');
  assert.equal(legacyConverted.layers[0].scale, 78);
  assert.equal(legacyConverted.layers[0].x, 12);
  assert.equal(legacyConverted.layers[0].y, -8);
  assert.equal(legacyConverted.layers[0].overlayStyle, 'bevel');
  assert.equal(legacyConverted.layers[0].clipToMask, false);
  assert.equal(legacyConverted.activeLayerId, legacyConverted.layers[0].id);

  // Older rendered output is an ordinary PNG; ignore obsolete geometry metadata.
  const restored = sanitizeIconDocument({
    id: 'proj_dirty',
    name: '  Восстановленный  ',
    base: { shape: 'invalid', padding: 99, solidColor: 'bad' },
    bgPhotoAssetId: 'bg_1',
    customPlateAssetId: 'plate_1',
    layers: [
      {
        id: 'l2',
        name: 'Второй',
        order: 5,
        kind: 'legacy-cutout',
        assetId: 'baked_1',
        scale: 500,
      },
      {
        id: 'l1',
        name: 'Первый',
        order: 1,
        kind: 'raster',
        assetId: 'img_1',
        x: -250,
      },
    ],
    activeLayerId: 'l1',
  });

  assert.equal(restored.base.shape, DEFAULT_ICON_SETTINGS.shape);
  assert.equal(restored.base.padding, 16);
  assert.equal(restored.base.solidColor, DEFAULT_ICON_SETTINGS.solidColor);
  assert.equal(restored.layers.length, 2);
  assert.equal(restored.layers[0].id, 'l1');
  assert.equal(restored.layers[0].order, 0);
  assert.equal(restored.layers[0].x, -100);
  assert.equal(restored.layers[1].id, 'l2');
  assert.equal(restored.layers[1].kind, 'raster');
  assert.equal(restored.layers[1].order, 1);
  assert.equal(restored.layers[1].scale, 250);
  assert.deepEqual(collectDocumentAssetIds(restored).sort(), [
    'baked_1',
    'bg_1',
    'img_1',
    'plate_1',
  ]);
});

test('Icon layers preserve a fully transparent opacity value', () => {
  const layer = createDefaultRasterLayer({ opacity: 0 });
  assert.equal(layer.opacity, 0);
});

test('Layer add, duplicate, reorder, remove, visibility, lock protection, and base sync', () => {
  let doc = createDefaultIconDocument(undefined, 'Слои');
  doc = addIconLayer(doc, { id: 'layer_a', name: 'Фоновый значок', assetId: 'asset_a', scale: 55 });
  doc = addIconLayer(doc, { id: 'layer_b', name: 'Блик сверху', assetId: 'asset_b', scale: 72 });

  assert.equal(doc.layers.length, 2);
  assert.equal(doc.activeLayerId, 'layer_b');
  assert.equal(doc.base.overlayScale, 72);

  // Reorder down moves layer_b from index 1 to index 0
  doc = reorderIconLayer(doc, 'layer_b', 'down');
  assert.deepEqual(
    doc.layers.map((l) => [l.id, l.order]),
    [
      ['layer_b', 0],
      ['layer_a', 1],
    ]
  );

  // Boundary no-ops preserve order
  const unchangedDown = reorderIconLayer(doc, 'layer_b', 'down');
  assert.equal(unchangedDown, doc);
  doc = reorderIconLayer(doc, 'layer_b', 'up');
  assert.deepEqual(
    doc.layers.map((l) => l.id),
    ['layer_a', 'layer_b']
  );

  // Visibility toggle
  doc = toggleIconLayerVisibility(doc, 'layer_a');
  assert.equal(doc.layers[0].visible, false);

  // Lock prevents transform/asset mutations and deletion, while still allowing visibility or unlock
  doc = toggleIconLayerLock(doc, 'layer_a');
  assert.equal(doc.layers[0].locked, true);

  const blockedEdit = updateIconLayer(doc, 'layer_a', { x: 45, scale: 120 });
  assert.equal(blockedEdit, doc);

  const blockedDelete = removeIconLayer(doc, 'layer_a');
  assert.equal(blockedDelete, doc);

  // Visibility toggle and unlock are allowed on locked layers
  doc = updateIconLayer(doc, 'layer_a', { visible: true });
  assert.equal(doc.layers[0].visible, true);
  doc = toggleIconLayerLock(doc, 'layer_a');
  assert.equal(doc.layers[0].locked, false);

  // Duplicate & select
  doc = duplicateIconLayer(doc, 'layer_a');
  assert.equal(doc.layers.length, 3);
  const dup = getActiveIconLayer(doc);
  assert.ok(dup && dup.id !== 'layer_a' && dup.name.includes('копия'));
  doc = selectIconLayer(doc, 'layer_a');
  const synced = syncActiveLayerToBaseSettings(doc);
  assert.equal(synced.base.overlayScale, 55);

  // Remove unlocked layer
  doc = removeIconLayer(doc, dup!.id);
  assert.equal(doc.layers.length, 2);

  // Enforce MAX_ICON_LAYERS cap
  for (let i = doc.layers.length; i < MAX_ICON_LAYERS + 3; i++) {
    doc = addIconLayer(doc, { name: `Extra ${i}`, assetId: `asset_${i}` });
  }
  assert.equal(doc.layers.length, MAX_ICON_LAYERS);
});

test('Undo/Redo supports up to 40 steps, isolates mutations, and trims redo branch', () => {
  const initial = createDefaultIconDocument(undefined, 'История');
  let history = createInitialIconHistory(initial);

  let current = initial;
  for (let i = 1; i <= MAX_ICON_HISTORY + 5; i++) {
    current = addIconLayer(createDefaultIconDocument(undefined, `Шаг ${i}`), {
      name: `Слой ${i}`,
      assetId: `asset_${i}`,
      x: Math.min(100, i),
    });
    history = pushIconHistorySnapshot(history, current, MAX_ICON_HISTORY);
  }

  assert.equal(history.snapshots.length, MAX_ICON_HISTORY);
  assert.equal(history.index, MAX_ICON_HISTORY - 1);
  assert.equal(history.snapshots[0].document.name, 'Шаг 6');

  // Undo 5 steps
  let undoneDoc: IconDocument | null = null;
  for (let s = 0; s < 5; s++) {
    const res = stepIconHistoryUndo(history);
    history = res.nextState;
    undoneDoc = res.snapshot?.document ?? null;
  }
  assert.equal(history.index, MAX_ICON_HISTORY - 6);
  assert.equal(undoneDoc?.name, `Шаг ${MAX_ICON_HISTORY}`);

  // Mutating returned snapshot doesn't corrupt stored history snapshot
  undoneDoc!.name = 'MUTATED';
  assert.equal(history.snapshots[history.index].document.name, `Шаг ${MAX_ICON_HISTORY}`);

  // Redo back 2 steps
  const redo1 = stepIconHistoryRedo(history);
  history = redo1.nextState;
  const redo2 = stepIconHistoryRedo(history);
  history = redo2.nextState;
  assert.equal(redo2.snapshot?.document.name, `Шаг ${MAX_ICON_HISTORY + 2}`);

  // Pushing new snapshot truncates forward redo branch
  const branched = pushIconHistorySnapshot(
    history,
    createDefaultIconDocument(undefined, 'Новая ветка'),
    MAX_ICON_HISTORY
  );
  assert.equal(branched.index, branched.snapshots.length - 1);
  assert.equal(stepIconHistoryRedo(branched).snapshot, null);
});

test('IconAssetRegistry protects referenced blobs across history & layers via ref-counting', async () => {
  let seq = 0;
  const createdUrls: string[] = [];
  const revokedUrls: string[] = [];

  const registry = new IconAssetRegistry({
    adapter: {
      createObjectURL: () => {
        const u = `blob:mock/${++seq}`;
        createdUrls.push(u);
        return u;
      },
      revokeObjectURL: (u) => {
        revokedUrls.push(u);
      },
      decodeImage: async (_src) => ({
        img: { naturalWidth: 64, naturalHeight: 64 } as HTMLImageElement,
        width: 64,
        height: 64,
      }),
    },
  });

  const rec = await registry.registerBlob(new Blob(['pngdata'], { type: 'image/png' }), {
    id: 'asset_shared',
    name: 'badge.png',
  });
  assert.equal(rec.id, 'asset_shared');
  assert.equal(createdUrls.length, 1);

  // Active document + 2 history steps reference the asset
  registry.setOwnerAssets('active-document', ['asset_shared']);
  registry.setOwnerAssets('history:0', ['asset_shared']);
  registry.setOwnerAssets('history:1', ['asset_shared']);
  assert.equal(registry.getRefCount('asset_shared'), 3);

  // Deleting the layer in active document does NOT revoke ObjectURL while history holds it
  registry.setOwnerAssets('active-document', []);
  assert.equal(registry.getRefCount('asset_shared'), 2);
  assert.equal(revokedUrls.length, 0);
  assert.equal(registry.hasAsset('asset_shared'), true);

  // Dropping one history owner still retains it
  registry.removeOwner('history:0');
  assert.equal(registry.getRefCount('asset_shared'), 1);
  assert.equal(revokedUrls.length, 0);

  // Dropping the final reference revokes the ObjectURL cleanly
  registry.removeOwner('history:1');
  assert.equal(registry.getRefCount('asset_shared'), 0);
  assert.deepEqual(revokedUrls, ['blob:mock/1']);
  assert.equal(registry.hasAsset('asset_shared'), false);
});

test('hydrateDocumentAssets skips decoding the legacy non-rendered custom plate but preserves its asset reference', async () => {
  let urlIndex = 0;
  const decodedUrls: string[] = [];
  const registry = new IconAssetRegistry({
    adapter: {
      createObjectURL: () => `blob:mock/${++urlIndex}`,
      revokeObjectURL: () => {},
      decodeImage: async (src) => {
        decodedUrls.push(src);
        return {
          img: { naturalWidth: 64, naturalHeight: 64 } as HTMLImageElement,
          width: 64,
          height: 64,
        };
      },
    },
    dbLoader: async (id) => ({
      id,
      blob: new Blob(['image-data'], { type: 'image/png' }),
      mimeType: 'image/png',
      width: 64,
      height: 64,
      name: `${id}.png`,
      createdAt: 1,
      byteSize: 10,
    }),
  });

  const doc = createDefaultIconDocument();
  doc.bgPhotoAssetId = 'background-image';
  doc.customPlateAssetId = 'legacy-custom-plate';
  doc.layers = [createDefaultRasterLayer({ id: 'layer-1', assetId: 'foreground-layer' })];

  await hydrateDocumentAssets(doc, registry);

  assert.equal(decodedUrls.length, 2);
  assert.equal(registry.hasAsset('background-image'), true);
  assert.equal(registry.hasAsset('foreground-layer'), true);
  assert.equal(registry.hasAsset('legacy-custom-plate'), false);
  assert.deepEqual(collectDocumentAssetIds(doc).sort(), [
    'background-image',
    'foreground-layer',
    'legacy-custom-plate',
  ]);
});

test('JSON project export embeds all referenced assets and import validates strictly with fresh IDs', async () => {
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
  const registry = new IconAssetRegistry({
    adapter: {
      createObjectURL: () => 'blob:test/1',
      revokeObjectURL: () => {},
    },
  });

  const layerAsset = await registry.registerBlob(new Blob([pngBytes], { type: 'image/png' }), {
    id: 'asset_layer_orig',
    name: 'star.png',
    width: 128,
    height: 128,
  });
  const bgAsset = await registry.registerBlob(new Blob([pngBytes], { type: 'image/png' }), {
    id: 'asset_bg_orig',
    name: 'sky.png',
    width: 256,
    height: 256,
  });

  let doc = createDefaultIconDocument({ bgMode: 'photo', shape: 'circle' }, 'Космос');
  doc.bgPhotoAssetId = bgAsset.id;
  doc.bgPhotoName = 'sky.png';
  doc = addIconLayer(doc, { name: 'Звезда', assetId: layerAsset.id, sourceName: 'star.png' });

  const project: IconProjectRecord = {
    id: doc.id,
    name: doc.name,
    document: doc,
    thumbnailDataUrl: null,
    layerCount: doc.layers.length,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };

  // Missing asset in export map must fail instead of emitting dangling assetIds
  assert.throws(
    () =>
      buildIconProjectExportPayload(project, {
        [layerAsset.id]: {
          id: layerAsset.id,
          name: 'star.png',
          mimeType: 'image/png',
          width: 128,
          height: 128,
          dataUrl: 'data:image/png;base64,iVBORw==',
        },
      }),
    /Отсутствуют данные изображения/
  );

  // Polyfill minimal FileReader for Node test environment if absent
  const origFileReader = globalThis.FileReader;
  if (typeof FileReader === 'undefined') {
    (globalThis as unknown as { FileReader: unknown }).FileReader = class {
      public result: string | null = null;
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public error: Error | null = null;
      readAsDataURL(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            const b64 = Buffer.from(buf).toString('base64');
            this.result = `data:${blob.type || 'image/png'};base64,${b64}`;
            this.onload?.();
          })
          .catch((e) => {
            this.error = e;
            this.onerror?.();
          });
      }
    };
  }

  try {
    const json = await serializeIconProjectToJson(project, registry);
    const validated = validateIconProjectImportJson(json);
    assert.equal(validated.name, 'Космос');
    assert.equal(validated.document.layers.length, 1);
    assert.ok(validated.assets[layerAsset.id]);
    assert.ok(validated.assets[bgAsset.id]);

    const imported = await importIconProjectFromJson(json, registry);
    assert.notEqual(imported.id, project.id);
    assert.notEqual(imported.document.bgPhotoAssetId, bgAsset.id);
    assert.notEqual(imported.document.layers[0].assetId, layerAsset.id);
    assert.ok(registry.hasAsset(imported.document.bgPhotoAssetId!));
    assert.ok(registry.hasAsset(imported.document.layers[0].assetId!));

    // Reject malformed inputs, wrong format/version, missing embedded asset, oversized dimensions
    assert.throws(() => validateIconProjectImportJson(''), /пуст/);
    assert.throws(() => validateIconProjectImportJson('{bad json'), /Повреждённый JSON/);
    assert.throws(
      () => validateIconProjectImportJson(JSON.stringify({ format: 'other', schemaVersion: 1 })),
      /не является проектом иконок/
    );
    assert.throws(
      () =>
        validateIconProjectImportJson(
          JSON.stringify({ format: 'cover-studio-icon-project', schemaVersion: 99 })
        ),
      /Неподдерживаемая версия/
    );

    const parsedMissingAsset = JSON.parse(json);
    delete parsedMissingAsset.assets[layerAsset.id];
    assert.throws(
      () => validateIconProjectImportJson(JSON.stringify(parsedMissingAsset)),
      /отсутствует изображение для слоя/
    );

    const parsedBadDims = JSON.parse(json);
    parsedBadDims.assets[layerAsset.id].width = 99999;
    assert.throws(
      () => validateIconProjectImportJson(JSON.stringify(parsedBadDims)),
      /Недопустимые размеры/
    );
  } finally {
    globalThis.FileReader = origFileReader;
  }
});

test('Multi-layer renderIconDocumentCanvas renders visible layers in z-order with clip isolation and preserves legacy API', () => {
  assert.equal(typeof renderIconCanvas, 'function');
  assert.equal(typeof exportIconDataUrl, 'function');

  const drawLog: { type: string; detail: string }[] = [];
  const makeFakeCtx = (tag: string) => {
    const grad = { addColorStop: () => {} };
    return {
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetY: 0,
      save: () => drawLog.push({ type: tag, detail: 'save' }),
      restore: () => drawLog.push({ type: tag, detail: 'restore' }),
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      clip: () => drawLog.push({ type: tag, detail: 'clip' }),
      clearRect: () => {},
      fillRect: () => {},
      stroke: () => {},
      translate: () => {},
      rotate: () => {},
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      drawImage: (img: unknown) => {
        const label =
          img && typeof img === 'object' && 'id' in img
            ? String((img as { id: string }).id)
            : 'backdrop';
        drawLog.push({ type: tag, detail: `draw:${label}` });
      },
    } as unknown as CanvasRenderingContext2D;
  };

  const origDoc = globalThis.document;
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => makeFakeCtx('bg'),
    }),
  };

  try {
    let doc = createDefaultIconDocument({ rimGloss: 0, bgMode: 'solid' }, 'Рендер');
    doc = addIconLayer(doc, {
      id: 'l_bottom_clipped',
      assetId: 'a_bottom_clipped',
      clipToMask: true,
      visible: true,
    });
    doc = addIconLayer(doc, {
      id: 'l_middle_free',
      assetId: 'a_middle_free',
      clipToMask: false,
      visible: true,
    });
    doc = addIconLayer(doc, {
      id: 'l_hidden',
      assetId: 'a_hidden',
      clipToMask: true,
      visible: false,
    });
    doc = addIconLayer(doc, {
      id: 'l_top_clipped',
      assetId: 'a_top_clipped',
      clipToMask: true,
      visible: true,
    });
    doc = addIconLayer(doc, {
      id: 'l_top_free',
      assetId: 'a_top_free',
      clipToMask: false,
      visible: true,
    });

    const imgs: Record<string, HTMLImageElement> = {
      a_bottom_clipped: { id: 'bottom_clipped_img', naturalWidth: 64, naturalHeight: 64 } as unknown as HTMLImageElement,
      a_middle_free: { id: 'middle_free_img', naturalWidth: 64, naturalHeight: 64 } as unknown as HTMLImageElement,
      a_hidden: { id: 'hidden_img', naturalWidth: 64, naturalHeight: 64 } as unknown as HTMLImageElement,
      a_top_clipped: { id: 'top_clipped_img', naturalWidth: 64, naturalHeight: 64 } as unknown as HTMLImageElement,
      a_top_free: { id: 'top_free_img', naturalWidth: 64, naturalHeight: 64 } as unknown as HTMLImageElement,
    };

    const mainCtx = makeFakeCtx('main');
    renderIconDocumentCanvas({
      ctx: mainCtx,
      size: 256,
      document: doc,
      bgPhotoImg: null,
      resolveLayerImage: (l) => (l.assetId ? imgs[l.assetId] ?? null : null),
      highQuality: false,
    });

    const mainDraws = drawLog.filter((e) => e.type === 'main').map((e) => e.detail);
    assert.ok(mainDraws.includes('draw:bottom_clipped_img'));
    assert.ok(!mainDraws.includes('draw:hidden_img'));
    assert.ok(mainDraws.includes('draw:middle_free_img'));
    assert.ok(mainDraws.includes('draw:top_clipped_img'));
    assert.ok(mainDraws.includes('draw:top_free_img'));

    const drawOrder = mainDraws.filter((entry) => entry.startsWith('draw:') && entry !== 'draw:backdrop');
    assert.deepEqual(
      drawOrder,
      ['draw:bottom_clipped_img', 'draw:middle_free_img', 'draw:top_clipped_img', 'draw:top_free_img'],
      'clipped and unclipped objects must preserve their shared layer order'
    );
    const bottomIdx = mainDraws.indexOf('draw:bottom_clipped_img');
    const middleIdx = mainDraws.indexOf('draw:middle_free_img');
    const topClippedIdx = mainDraws.indexOf('draw:top_clipped_img');
    const topFreeIdx = mainDraws.indexOf('draw:top_free_img');
    assert.ok(mainDraws.indexOf('clip') < bottomIdx, 'clipped layer should draw after its mask clip');
    assert.ok(bottomIdx < middleIdx && middleIdx < topClippedIdx && topClippedIdx < topFreeIdx);
  } finally {
    globalThis.document = origDoc;
  }
});

test('Stage 1: MagicOS 8 removed from Icon Studio options and legacy values normalize safely', () => {
  assert.equal(DEFAULT_ICON_SETTINGS.shape, 'oneuiClassic');
  assert.ok(!ICON_SHAPE_OPTIONS.some((o) => o.id === 'magicos' || /MagicOS|Honor|184\/192/i.test(`${o.label} ${o.sub}`)));
  assert.deepEqual(
    ICON_SHAPE_OPTIONS.map((o) => o.id),
    ['squircle', 'ios', 'ios27', 'circle', 'square', 'samsung', 'oneuiClassic']
  );

  assert.deepEqual(ICON_EDITOR_SHAPE_OPTIONS.map((o) => o.id), ['squircle', 'ios', 'ios27', 'circle', 'square', 'samsung', 'oneuiClassic']);

  assert.ok(!ICON_PLATE_SHAPE_OPTIONS.some((o) => o.id === 'magicos' || /MagicOS/i.test(o.label)));
  assert.deepEqual(
    ICON_PLATE_SHAPE_OPTIONS.map((o) => o.id),
    ['match', 'squircle', 'rounded', 'circle', 'square']
  );

  // Active icon surface bounds keep optical breathing margins (>= 2% per side) when padding is 0 and scale cleanly with padding
  const sq500 = computeIconSurfaceRect(500, 'squircle', 0);
  assert.equal(sq500.fullSize, 500);
  assert.equal(sq500.padPx, Math.round(500 * ICON_SHAPE_OPTICAL_INSET.squircle));
  assert.equal(sq500.innerSize, 500 - sq500.padPx * 2);
  assert.ok(sq500.padPx >= 10, 'squircle must leave safe optical perimeter margin for AA & guide');

  const sqPadded = computeIconSurfaceRect(256, 'ios', 10);
  assert.equal(sqPadded.fullSize, 256);
  assert.equal(sqPadded.padPx, Math.round(256 * (ICON_SHAPE_OPTICAL_INSET.ios + 0.1)));
  assert.equal(sqPadded.innerSize, 256 - sqPadded.padPx * 2);

  // Legacy saved projects with shape/plateShape='magicos' migrate safely to the default icon shape/match
  const migrated = sanitizeIconSettings({ shape: 'magicos', plateShape: 'magicos' });
  assert.equal(migrated.shape, 'oneuiClassic');
  assert.equal(migrated.plateShape, 'match');
});

test('Stage 1: procedural backdrop disables bundled PNG templates, maps legacy presets, and sanitizes inputs', () => {
  assert.equal(ICON_PLATE_BORDER_SRC, '');
  assert.equal(ICON_PLATE_BORDER_ALT_SRC, '');

  // Legacy preset fallbacks work cleanly for older projects and Dock Bar
  const neonLegacy = resolveProceduralPlate({ ...DEFAULT_ICON_SETTINGS, platePreset: 'neon', plateMaterial: undefined, plateFillMode: undefined, plateColor: undefined, plateGradientFrom: undefined, plateGradientTo: undefined, plateGradientAngle: undefined });
  assert.equal(neonLegacy.material, 'neon');
  assert.equal(neonLegacy.fillMode, 'gradient');

  const titaniumLegacy = resolveProceduralPlate({ ...DEFAULT_ICON_SETTINGS, platePreset: 'titanium', plateMaterial: undefined });
  assert.equal(titaniumLegacy.material, 'metallic');

  const ceramicLegacy = resolveProceduralPlate({ ...DEFAULT_ICON_SETTINGS, platePreset: 'ceramic', plateMaterial: undefined, plateFillMode: undefined });
  assert.equal(ceramicLegacy.material, 'matte');
  assert.equal(ceramicLegacy.fillMode, 'solid');

  // Explicit procedural settings override legacy presets
  const custom = resolveProceduralPlate({
    ...DEFAULT_ICON_SETTINGS,
    plateShape: 'rounded',
    plateRadius: 72, // clamps to 50
    plateFillMode: 'gradient',
    plateGradientType: 'radial',
    plateGradientFrom: '#ff0088',
    plateGradientTo: '#00ccff',
    plateGradientAngle: 405, // wraps to 45
    plateMaterial: 'glass',
    plateMode: 'frame',
    plateTintEnabled: false,
  });
  assert.equal(custom.plateShape, 'rounded');
  assert.equal(custom.radiusPct, 50);
  assert.equal(custom.gradType, 'radial');
  assert.equal(custom.gradAngle, 45);
  assert.equal(custom.material, 'glass');
  assert.equal(custom.mode, 'frame');

  // sanitizeIconSettings accepts valid shapes + procedural params and safely clamps bad input
  const sanitized = sanitizeIconSettings({
    shape: 'ios',
    plateShape: 'rounded',
    plateRadius: -20,
    plateFillMode: 'solid',
    plateColor: '#123456',
    plateGradientType: 'invalid_type',
    plateGradientAngle: 999,
    plateMaterial: 'volume',
  });
  assert.equal(sanitized.shape, 'ios');

  // Samsung must survive every settings update (e.g. selecting a solid color).
  const samsungColorUpdate = sanitizeIconSettings({ shape: 'samsung', solidColor: '#e11d48' });
  assert.equal(samsungColorUpdate.shape, 'samsung');
  assert.equal(samsungColorUpdate.solidColor, '#e11d48');
  assert.equal(sanitized.plateShape, 'rounded');
  assert.equal(sanitized.plateRadius, 0);
  assert.equal(sanitized.plateFillMode, 'solid');
  assert.equal(sanitized.plateColor, '#123456');
  assert.equal(sanitized.plateGradientType, DEFAULT_ICON_SETTINGS.plateGradientType);
  assert.equal(sanitized.plateGradientAngle, 360);
  assert.equal(sanitized.plateMaterial, 'volume');

  const badMaterial = sanitizeIconSettings({
    plateShape: 'unknown_shape',
    plateMaterial: 'plastic',
    plateFillMode: 'pattern',
  });
  assert.equal(badMaterial.plateShape, DEFAULT_ICON_SETTINGS.plateShape);
  assert.equal(badMaterial.plateMaterial, DEFAULT_ICON_SETTINGS.plateMaterial);
  assert.equal(badMaterial.plateFillMode, DEFAULT_ICON_SETTINGS.plateFillMode);
});

test('Adaptive icon guide follows selected shape, padding, and mask geometry and stays preview-only', () => {
  const squircleGuide = computeIconGuideLayout(500, {
    shape: 'squircle',
    padding: 0,
    plateEnabled: false,
    plateShape: 'match',
    plateRadius: 28,
    plateScale: 100,
    plateMatchShape: true,
  });
  const circleGuide = computeIconGuideLayout(500, {
    shape: 'circle',
    padding: 0,
    plateEnabled: false,
    plateShape: 'match',
    plateRadius: 28,
    plateScale: 100,
    plateMatchShape: true,
  });
  const squareGuide = computeIconGuideLayout(500, {
    shape: 'square',
    padding: 0,
    plateEnabled: false,
    plateShape: 'match',
    plateRadius: 28,
    plateScale: 100,
    plateMatchShape: true,
  });
  const paddedGuide = computeIconGuideLayout(500, {
    shape: 'ios',
    padding: 10,
    plateEnabled: false,
    plateShape: 'match',
    plateRadius: 28,
    plateScale: 100,
    plateMatchShape: true,
  });

  // Safe zone scales per real shape geometry (circle < squircle < square)
  assert.ok(circleGuide.safeRect.size < squircleGuide.safeRect.size);
  assert.ok(squircleGuide.safeRect.size < squareGuide.safeRect.size);
  assert.equal(squircleGuide.showMaskContour, false);
  assert.equal(circleGuide.safeShape, 'circle');
  assert.equal(squareGuide.safeShape, 'square');

  // Padding contracts outer & safe zone bounds equally
  assert.equal(paddedGuide.outerRect.x, Math.round(500 * (ICON_SHAPE_OPTICAL_INSET.ios + 0.1)));
  assert.equal(paddedGuide.outerRect.size, 500 - paddedGuide.outerRect.x * 2);
  assert.ok(paddedGuide.safeRect.size < squareGuide.safeRect.size);

  // Enabling a distinct mask/plate updates mask contour and safe contour
  const maskedGuide = computeIconGuideLayout(500, {
    shape: 'square',
    padding: 0,
    plateEnabled: true,
    plateShape: 'rounded',
    plateRadius: 40,
    plateScale: 86,
    plateMatchShape: false,
  });
  assert.equal(maskedGuide.showMaskContour, true);
  assert.equal(maskedGuide.maskShape, 'rounded');
  assert.equal(maskedGuide.maskRadiusPct, 40);
  assert.ok(Math.abs(maskedGuide.maskRect.size - squareGuide.outerRect.size * 0.86) < 1e-6);
  assert.equal(maskedGuide.safeShape, 'rounded');
  assert.ok(maskedGuide.safeRect.size < squareGuide.safeRect.size);

  // drawIconGuideOverlay traces 3 contours (outer + mask + safe) via unified cubic Bezier / polygon commands
  const traceCalls: { lines: number; beziers: number; dashes: number[][] } = {
    lines: 0,
    beziers: 0,
    dashes: [],
  };
  const guideCtx = {
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => { traceCalls.lines += 1; },
    bezierCurveTo: () => { traceCalls.beziers += 1; },
    setLineDash: (d: number[]) => { traceCalls.dashes.push(d); },
    stroke: () => {},
    lineWidth: 1,
    strokeStyle: '#000',
  } as unknown as CanvasRenderingContext2D;

  drawIconGuideOverlay(guideCtx, 500, {
    shape: 'square',
    padding: 0,
    plateEnabled: true,
    plateShape: 'rounded',
    plateRadius: 30,
    plateScale: 90,
    plateMatchShape: true,
  });
  assert.ok(traceCalls.lines >= 3, 'square contour + rounded straight edges trace clean line segments');
  assert.equal(traceCalls.beziers, 8, 'rounded mask + rounded safe zone trace 4 exact cubic Bezier corners each');

  // Exports must never invoke setLineDash (guide overlay)
  const createdCanvases: { setLineDashCalls: number }[] = [];
  const origDoc = globalThis.document;
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => {
      const state = { setLineDashCalls: 0 };
      createdCanvases.push(state);
      const grad = { addColorStop: () => {} };
      return {
        width: 0,
        height: 0,
        toDataURL: () => 'data:image/png;base64,AA==',
        getContext: () => ({
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
          globalAlpha: 1,
          globalCompositeOperation: 'source-over',
          fillStyle: '#000',
          strokeStyle: '#000',
          lineWidth: 1,
          save: () => {},
          restore: () => {},
          beginPath: () => {},
          moveTo: () => {},
          lineTo: () => {},
          closePath: () => {},
          rect: () => {},
          ellipse: () => {},
          roundRect: () => {},
          fill: () => {},
          clip: () => {},
          clearRect: () => {},
          fillRect: () => {},
          stroke: () => {},
          translate: () => {},
          rotate: () => {},
          setLineDash: () => { state.setLineDashCalls += 1; },
          createLinearGradient: () => grad,
          createRadialGradient: () => grad,
          drawImage: () => {},
        }),
      };
    },
  };
  try {
    const doc = createDefaultIconDocument({ shape: 'ios', bgMode: 'solid', plateEnabled: true, plateShape: 'circle' });
    const exportedDoc = exportIconDocumentDataUrl(doc, 256, null, () => null);
    const exportedLegacy = exportIconDataUrl(doc.base, 256, null, null);
    assert.ok(exportedDoc.startsWith('data:image/png'));
    assert.ok(exportedLegacy.startsWith('data:image/png'));
    assert.equal(
      createdCanvases.reduce((acc, c) => acc + c.setLineDashCalls, 0),
      0,
      'export pipeline must never draw guide overlay dashes'
    );
  } finally {
    globalThis.document = origDoc;
  }
});

test('Icon exports keep high-quality supersampling while live previews use a lighter render scale', () => {
  const sizesSeen: { w: number; h: number; composites: string[]; fills: number }[] = [];
  const origDoc = globalThis.document;
  const makeFullCtx = (rec: { w: number; h: number; composites: string[]; fills: number }) => {
    const grad = { addColorStop: () => {} };
    return {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      rect: () => {},
      ellipse: () => {},
      roundRect: () => {},
      fill: () => { rec.fills += 1; },
      clip: () => {},
      clearRect: () => {},
      fillRect: () => {},
      stroke: () => {},
      translate: () => {},
      rotate: () => {},
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      drawImage: function (this: { globalCompositeOperation: string }) {
        rec.composites.push(this.globalCompositeOperation);
      },
    } as unknown as CanvasRenderingContext2D;
  };

  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => {
      const rec = { w: 0, h: 0, composites: [] as string[], fills: 0 };
      sizesSeen.push(rec);
      return {
        get width() { return rec.w; },
        set width(v: number) { if (v > 0) rec.w = v; },
        get height() { return rec.h; },
        set height(v: number) { if (v > 0) rec.h = v; },
        getContext: () => makeFullCtx(rec),
      };
    },
  };

  try {
    const doc = createDefaultIconDocument({ shape: 'squircle', bgMode: 'solid' });
    const out192Rec = { w: 192, h: 192, composites: [] as string[], fills: 0 };
    renderIconDocumentCanvas({
      ctx: makeFullCtx(out192Rec),
      size: 192,
      document: doc,
      bgPhotoImg: null,
      resolveLayerImage: () => null,
      highQuality: true,
    });
    assert.ok(sizesSeen.some((s) => s.w === 768 && s.h === 768), '192px render must supersample 4x to 768px');
    assert.ok(
      sizesSeen.some((s) => s.composites.includes('destination-in')),
      'workCanvas must apply unified destination-in shape mask'
    );

    sizesSeen.length = 0;
    const out500ExportRec = { w: 500, h: 500, composites: [] as string[], fills: 0 };
    renderIconCanvas({
      ctx: makeFullCtx(out500ExportRec),
      size: 500,
      settings: doc.base,
      bgPhotoImg: null,
      overlayImg: null,
      highQuality: true,
    });
    assert.ok(sizesSeen.some((s) => s.w === 1000 && s.h === 1000), '500px high-quality export must supersample 2x to 1000px');

    sizesSeen.length = 0;
    const out500PreviewRec = { w: 500, h: 500, composites: [] as string[], fills: 0 };
    renderIconCanvas({
      ctx: makeFullCtx(out500PreviewRec),
      size: 500,
      settings: doc.base,
      bgPhotoImg: null,
      overlayImg: null,
      highQuality: false,
    });
    assert.ok(sizesSeen.some((s) => s.w === 500 && s.h === 500), '500px live preview must render at its target size without export supersampling');
  } finally {
    globalThis.document = origDoc;
  }
});

test('Unified vector geometry satisfies 8-fold symmetry, G1/G2 continuity, silhouette individuality, and Canvas/SVG parity', () => {
  const shapes = ['squircle', 'ios', 'circle', 'square', 'samsung', 'oneuiClassic'] as const;

  for (const kind of [...shapes, 'rounded'] as const) {
    const pts = sampleIconGeometryContour(kind, {
      samplesPerCurve: 20,
      radiusPct: 28,
      scale: 1,
      useOpticalBox: false,
    });
    assert.ok(pts.length >= 4);

    // Every sample point stays strictly within [0, 1]^2 and symmetric across center (0.5, 0.5)
    for (const [px, py] of pts) {
      assert.ok(px >= -1e-6 && px <= 1 + 1e-6, `${kind} x=${px} out of [0, 1]`);
      assert.ok(py >= -1e-6 && py <= 1 + 1e-6, `${kind} y=${py} out of [0, 1]`);

      // Verify mirrored point (1 - px, py) and swapped (py, px) exist on the contour (8-fold symmetry)
      const nearestMirrorX = Math.min(...pts.map(([qx, qy]) => Math.hypot(qx - (1 - px), qy - py)));
      const nearestMirrorY = Math.min(...pts.map(([qx, qy]) => Math.hypot(qx - px, qy - (1 - py))));
      const nearestDiag = Math.min(...pts.map(([qx, qy]) => Math.hypot(qx - py, qy - px)));
      assert.ok(nearestMirrorX < 1e-4, `${kind} failed X symmetry at (${px}, ${py})`);
      assert.ok(nearestMirrorY < 1e-4, `${kind} failed Y symmetry at (${px}, ${py})`);
      assert.ok(nearestDiag < 1e-4, `${kind} failed diagonal symmetry at (${px}, ${py})`);
    }
  }

  const oneUiClassic = getNormalizedIconCommands('oneuiClassic');
  assert.deepEqual(oneUiClassic, [
    { type: 'M', x: 0.5, y: 0 },
    { type: 'C', cp1x: 0.1, cp1y: 0, cp2x: 0, cp2y: 0.1, x: 0, y: 0.5 },
    { type: 'C', cp1x: 0, cp1y: 0.9, cp2x: 0.1, cp2y: 1, x: 0.5, y: 1 },
    { type: 'C', cp1x: 0.9, cp1y: 1, cp2x: 1, cp2y: 0.9, x: 1, y: 0.5 },
    { type: 'C', cp1x: 1, cp1y: 0.1, cp2x: 0.9, cp2y: 0, x: 0.5, y: 0 },
    { type: 'Z' },
  ]);
  assert.equal(ICON_SHAPE_OPTICAL_INSET.oneuiClassic, 0);

  const samsungCommands = getNormalizedIconCommands('samsung');
  assert.equal(samsungCommands.filter((command) => command.type === 'L').length, 360);
  const samsungStart = samsungCommands[0];
  assert.equal(samsungStart.type, 'M');
  if (samsungStart.type === 'M') {
    const expectedInset = 1 / 192;
    assert.ok(Math.abs(samsungStart.x - (1 - expectedInset)) < 1e-12);
    assert.ok(Math.abs(samsungStart.y - 0.5) < 1e-12);
  }

  // Verify tangent continuity (G1) at every Bezier junction for squircle, ios, circle, rounded
  for (const kind of ['squircle', 'ios', 'circle', 'rounded', 'oneuiClassic'] as const) {
    const cmds = getNormalizedIconCommands(kind, 28);
    type Seg = { p0: [number, number]; p1: [number, number]; p2: [number, number]; p3: [number, number] };
    const segs: Seg[] = [];
    let cur: [number, number] = [0, 0];
    let start: [number, number] = [0, 0];
    for (const c of cmds) {
      if (c.type === 'M') {
        cur = [c.x, c.y];
        start = [c.x, c.y];
      } else if (c.type === 'L') {
        const end: [number, number] = [c.x, c.y];
        segs.push({
          p0: cur,
          p1: [cur[0] + (end[0] - cur[0]) / 3, cur[1] + (end[1] - cur[1]) / 3],
          p2: [cur[0] + ((end[0] - cur[0]) * 2) / 3, cur[1] + ((end[1] - cur[1]) * 2) / 3],
          p3: end,
        });
        cur = end;
      } else if (c.type === 'C') {
        segs.push({ p0: cur, p1: [c.cp1x, c.cp1y], p2: [c.cp2x, c.cp2y], p3: [c.x, c.y] });
        cur = [c.x, c.y];
      } else if (c.type === 'Z' && Math.hypot(cur[0] - start[0], cur[1] - start[1]) > 1e-6) {
        segs.push({
          p0: cur,
          p1: [cur[0] + (start[0] - cur[0]) / 3, cur[1] + (start[1] - cur[1]) / 3],
          p2: [cur[0] + ((start[0] - cur[0]) * 2) / 3, cur[1] + ((start[1] - cur[1]) * 2) / 3],
          p3: start,
        });
      }
    }
    for (let i = 0; i < segs.length; i++) {
      const a = segs[i];
      const b = segs[(i + 1) % segs.length];
      assert.ok(Math.hypot(a.p3[0] - b.p0[0], a.p3[1] - b.p0[1]) < 1e-7, `${kind} C0 gap at seg ${i}`);
      const outA = [a.p3[0] - a.p2[0], a.p3[1] - a.p2[1]];
      const inB = [b.p1[0] - b.p0[0], b.p1[1] - b.p0[1]];
      const lenA = Math.hypot(outA[0], outA[1]);
      const lenB = Math.hypot(inB[0], inB[1]);
      const dot = (outA[0] / lenA) * (inB[0] / lenB) + (outA[1] / lenA) * (inB[1] / lenB);
      assert.ok(dot > 0.9999, `${kind} tangent kink at seg ${i} dot=${dot}`);
    }
  }

  // Distinct silhouette radial reach at 45° diagonal (circle < squircle < ios < square)
  const diagCircle = 1 / evaluateIconShapeRadialNorm(Math.SQRT1_2, Math.SQRT1_2, 'circle');
  const diagSquircle = 1 / evaluateIconShapeRadialNorm(Math.SQRT1_2, Math.SQRT1_2, 'squircle');
  const diagIos = 1 / evaluateIconShapeRadialNorm(Math.SQRT1_2, Math.SQRT1_2, 'ios');
  const diagSquare = 1 / evaluateIconShapeRadialNorm(Math.SQRT1_2, Math.SQRT1_2, 'square');
  assert.ok(diagCircle < diagSquircle - 0.05);
  assert.ok(diagSquircle < diagIos - 0.04);
  assert.ok(diagIos < diagSquare - 0.08);

  // Canvas path tracing & SVG thumbnail path generation produce identical coordinates on 100x100 optical grid
  for (const shape of shapes) {
    const svg = buildIconGeometrySvgPath(shape, { viewBoxSize: 100, useOpticalBox: false });
    const canvasTokens: string[] = [];
    const recCtx = {
      beginPath: () => {},
      moveTo: (x: number, y: number) => {
        canvasTokens.push(`M${Number(x.toFixed(3))} ${Number(y.toFixed(3))}`);
      },
      lineTo: (x: number, y: number) => {
        canvasTokens.push(`L${Number(x.toFixed(3))} ${Number(y.toFixed(3))}`);
      },
      bezierCurveTo: (cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number) => {
        canvasTokens.push(
          `C${Number(cp1x.toFixed(3))} ${Number(cp1y.toFixed(3))} ${Number(cp2x.toFixed(3))} ${Number(cp2y.toFixed(3))} ${Number(x.toFixed(3))} ${Number(y.toFixed(3))}`
        );
      },
      closePath: () => {
        canvasTokens.push('Z');
      },
    } as unknown as CanvasRenderingContext2D;
    traceUnifiedPlatePath(recCtx, shape, shape, 28, 0, 0, 100, 100);
    assert.equal(canvasTokens.join(' '), svg, `${shape} Canvas & SVG vector output must be identical`);
  }

  // 'match' plate SVG reflects active shape dynamically and 'rounded' reflects radiusPct
  const matchIosSvg = buildIconPlateGeometrySvgPath('match', 'ios', 28, 100, true);
  const iosSvg = buildIconGeometrySvgPath('ios', { viewBoxSize: 100, useOpticalBox: true });
  assert.equal(matchIosSvg, iosSvg);

  const roundedSharp = buildIconPlateGeometrySvgPath('rounded', 'squircle', 0, 100, true);
  const roundedSoft = buildIconPlateGeometrySvgPath('rounded', 'squircle', 35, 100, true);
  assert.notEqual(roundedSharp, roundedSoft);
});

test('plateMatchShape=false frees plate contour from outer shape mask while plateMatchShape=true clips to outer shape', () => {
  const origDoc = globalThis.document;
  type RecordedCanvas = { w: number; h: number; paths: string[]; composites: string[] };
  let recorded: RecordedCanvas[] = [];

  const makeRecordingCtx = (rec: RecordedCanvas) => {
    const grad = { addColorStop: () => {} };
    let curPath: string[] = [];
    return {
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      save: () => {},
      restore: () => {},
      beginPath: () => { curPath = []; },
      moveTo: (x: number, y: number) => { curPath.push(`M${Math.round(x)},${Math.round(y)}`); },
      lineTo: (x: number, y: number) => { curPath.push(`L${Math.round(x)},${Math.round(y)}`); },
      bezierCurveTo: () => { curPath.push('C'); },
      closePath: () => {
        curPath.push('Z');
        rec.paths.push(curPath.join(' '));
      },
      rect: () => {},
      ellipse: () => {},
      roundRect: () => {},
      fill: () => {},
      clip: () => {},
      clearRect: () => {},
      fillRect: () => {},
      stroke: () => {},
      translate: () => {},
      rotate: () => {},
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      drawImage: function (this: { globalCompositeOperation: string }) {
        rec.composites.push(this.globalCompositeOperation);
      },
    } as unknown as CanvasRenderingContext2D;
  };

  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => {
      const rec: RecordedCanvas = { w: 0, h: 0, paths: [], composites: [] };
      recorded.push(rec);
      return {
        get width() { return rec.w; },
        set width(v: number) { if (v > 0) rec.w = v; },
        get height() { return rec.h; },
        set height(v: number) { if (v > 0) rec.h = v; },
        getContext: () => makeRecordingCtx(rec),
      };
    },
  };

  try {
    // 1. bgMode='plate', shape='circle', plateShape='square': plateMatchShape=true masks with circle ('C'), false masks with square ('L')
    const basePlateCfg = {
      shape: 'circle' as const,
      bgMode: 'plate' as const,
      plateEnabled: true,
      plateShape: 'square' as const,
      plateMode: 'background' as const,
      plateScale: 100,
    };

    recorded = [];
    renderIconDocumentCanvas({
      ctx: makeRecordingCtx({ w: 500, h: 500, paths: [], composites: [] }),
      size: 500,
      document: createDefaultIconDocument({ ...basePlateCfg, plateMatchShape: true }),
      bgPhotoImg: null,
      resolveLayerImage: () => null,
      highQuality: false,
    });
    const maskOn = recorded[2];
    assert.ok(maskOn.paths.some((p) => p.includes('C')), 'plateMatchShape=true must mask with circle Bezier contour');

    recorded = [];
    renderIconDocumentCanvas({
      ctx: makeRecordingCtx({ w: 500, h: 500, paths: [], composites: [] }),
      size: 500,
      document: createDefaultIconDocument({ ...basePlateCfg, plateMatchShape: false }),
      bgPhotoImg: null,
      resolveLayerImage: () => null,
      highQuality: false,
    });
    const maskOff = recorded[2];
    assert.ok(
      maskOff.paths.some((p) => !p.includes('C') && p.includes('L')),
      'plateMatchShape=false must mask with square plate contour instead of circle'
    );

    // 2. bgMode='solid' + plateEnabled + frame + plateMatchShape=false: base canvas is masked BEFORE frame draws on workCanvas
    recorded = [];
    renderIconCanvas({
      ctx: makeRecordingCtx({ w: 500, h: 500, paths: [], composites: [] }),
      size: 500,
      settings: {
        ...DEFAULT_ICON_SETTINGS,
        shape: 'circle',
        bgMode: 'solid',
        plateEnabled: true,
        plateMode: 'frame',
        plateShape: 'square',
        plateMatchShape: false,
      },
      bgPhotoImg: null,
      overlayImg: null,
      highQuality: false,
    });
    const workOff = recorded[1];
    const destInIdx = workOff.composites.indexOf('destination-in');
    assert.ok(destInIdx >= 0, 'base solid backdrop still gets circle destination-in mask');
    assert.ok(
      workOff.paths.some((p) => !p.includes('C') && p.includes('L')),
      'unclipped square frame plate traces square path directly onto workCanvas after circle mask'
    );
  } finally {
    globalThis.document = origDoc;
  }
});





test('acrylic Liquid Glass style adds glass reflections and color dispersion while preserving source alpha', () => {
  const w = 40;
  const h = 40;
  const source = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - 19.5;
      const dy = y - 19.5;
      const inside = dx * dx + dy * dy <= 17 * 17;
      const p = (y * w + x) * 4;
      source[p] = 48;
      source[p + 1] = 126;
      source[p + 2] = 190;
      source[p + 3] = inside ? 255 : 0;
    }
  }
  const result = applyOverlayRelief(source, w, h, {
    style: 'acrylicGlass',
    depth: 72,
    gloss: 88,
    lightAngle: 35,
  });
  for (let i = 0; i < w * h; i++) {
    assert.equal(result[i * 4 + 3], source[i * 4 + 3], 'Liquid Glass must preserve the acrylic alpha silhouette');
  }
  assert.notDeepEqual(Array.from(result.slice((19 * w + 19) * 4, (19 * w + 19) * 4 + 3)), Array.from(source.slice((19 * w + 19) * 4, (19 * w + 19) * 4 + 3)));
});

test('recessed luminous acrylic style enhances color and edge while preserving source alpha', () => {
  const w = 32;
  const h = 32;
  const source = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - 15.5;
      const dy = y - 15.5;
      const inside = dx * dx + dy * dy <= 13 * 13;
      const p = (y * w + x) * 4;
      source[p] = 45;
      source[p + 1] = 135;
      source[p + 2] = 205;
      source[p + 3] = inside ? 255 : 0;
    }
  }
  const result = applyOverlayRelief(source, w, h, {
    style: 'acrylic',
    depth: 72,
    gloss: 78,
    lightAngle: 35,
  });
  for (let i = 0; i < w * h; i++) {
    assert.equal(result[i * 4 + 3], source[i * 4 + 3], 'alpha silhouette must remain unchanged');
  }
  const center = (15 * w + 15) * 4;
  const edge = (15 * w + 3) * 4;
  assert.notDeepEqual(
    Array.from(result.slice(center, center + 3)),
    Array.from(source.slice(center, center + 3)),
    'the original color should receive a subtle vibrancy adjustment'
  );
  assert.notDeepEqual(
    Array.from(result.slice(edge, edge + 3)),
    Array.from(source.slice(edge, edge + 3)),
    'the silhouette edge should receive the inset/glow treatment'
  );
});


test('semi-skeuomorphic lens adds an upper highlight and lower shading while preserving source alpha', () => {
  const w = 48;
  const h = 48;
  const source = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - 23.5;
      const dy = y - 23.5;
      const inside = dx * dx + dy * dy <= 20 * 20;
      const p = (y * w + x) * 4;
      source[p] = 92;
      source[p + 1] = 142;
      source[p + 2] = 188;
      source[p + 3] = inside ? 255 : 0;
    }
  }
  const result = applyOverlayRelief(source, w, h, {
    style: 'lens',
    depth: 78,
    gloss: 88,
    lightAngle: 0,
  });
  for (let i = 0; i < w * h; i++) {
    assert.equal(result[i * 4 + 3], source[i * 4 + 3], 'lens treatment must preserve the exact source alpha');
  }
  const top = (12 * w + 23) * 4;
  const center = (23 * w + 23) * 4;
  const bottom = (35 * w + 23) * 4;
  assert.notDeepEqual(Array.from(result.slice(top, top + 3)), Array.from(source.slice(top, top + 3)), 'upper contour must receive a highlight');
  assert.notDeepEqual(Array.from(result.slice(bottom, bottom + 3)), Array.from(source.slice(bottom, bottom + 3)), 'lower contour must receive inner shading');
  assert.notDeepEqual(Array.from(result.slice(center, center + 3)), Array.from(source.slice(center, center + 3)), 'surface lighting must affect the object body subtly');
});


test('iOS 27 is a distinct first-class icon mask and persists in icon projects', () => {
  const legacyIos = getNormalizedIconCommands('ios');
  const ios27 = getNormalizedIconCommands('ios27');
  assert.notEqual(ios27, legacyIos);
  assert.notDeepEqual(ios27, legacyIos);
  // Regression anchors from the official 1024x1024 Apple Illustrator vector layer.
  assert.equal(ios27.length, 45);
  assert.equal(ios27.filter((command) => command.type === 'C').length, 40);
  assert.deepEqual(ios27[0], { type: 'M', x: 0.999999902, y: 0.63574209 });
  assert.deepEqual(ios27[11], { type: 'L', x: 0.364257715, y: 0.999999902 });
  assert.deepEqual(ios27[22], { type: 'L', x: -9.8e-8, y: 0.364257715 });
  assert.deepEqual(ios27[33], { type: 'L', x: 0.63574209, y: -9.8e-8 });
  assert.equal(ios27.at(-1)?.type, 'Z');
  assert.equal(ICON_SHAPE_OPTICAL_INSET.ios27, 0.04);
  assert.ok(ICON_SHAPE_OPTIONS.some((option) => option.id === 'ios27' && option.label === 'iOS 27'));
  assert.ok(ICON_EDITOR_SHAPE_OPTIONS.some((option) => option.id === 'ios27'));

  const doc = createDefaultIconDocument({ ...DEFAULT_ICON_SETTINGS, shape: 'ios27' }, 'iOS 27');
  assert.equal(doc.base.shape, 'ios27');
  const restored = sanitizeIconDocument(doc);
  assert.equal(restored.base.shape, 'ios27');
});

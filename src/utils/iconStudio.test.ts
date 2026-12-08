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
  createInitialIconHistory,
  duplicateIconLayer,
  getActiveIconLayer,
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
  DEFAULT_ICON_SETTINGS,
  ICON_PLATE_BORDER_ALT_SRC,
  ICON_PLATE_BORDER_SRC,
  MAGICOS_REF_CANVAS_PX,
  MAGICOS_REF_MARGIN_PX,
  MAGICOS_REF_SURFACE_PX,
  MAGICOS_SUPERELLIPSE_EXP,
  computeIconSurfaceRect,
  exportIconDataUrl,
  renderIconCanvas,
  renderIconDocumentCanvas,
  resolveProceduralPlate,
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

test('IconDocument creation, sanitation, cutout3d reservation, and legacy IconSettings compatibility', () => {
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

  // Dirty document + reserved E5.8.3 cutout3d layer type restore safely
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
        kind: 'cutout3d',
        assetId: 'baked_1',
        sourceAssetId: 'src_1',
        params3d: { depth: 40 },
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
  assert.equal(restored.layers[1].kind, 'cutout3d');
  assert.equal(restored.layers[1].order, 1);
  assert.equal(restored.layers[1].scale, 250);
  assert.deepEqual(collectDocumentAssetIds(restored).sort(), [
    'baked_1',
    'bg_1',
    'img_1',
    'plate_1',
    'src_1',
  ]);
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
      id: 'l_bottom',
      assetId: 'a_bottom',
      clipToMask: true,
      visible: true,
    });
    doc = addIconLayer(doc, {
      id: 'l_hidden',
      assetId: 'a_hidden',
      clipToMask: true,
      visible: false,
    });
    doc = addIconLayer(doc, {
      id: 'l_top_unclipped',
      assetId: 'a_top',
      clipToMask: false,
      visible: true,
    });

    const imgs: Record<string, HTMLImageElement> = {
      a_bottom: { id: 'bottom_img', naturalWidth: 64, naturalHeight: 64 } as unknown as HTMLImageElement,
      a_hidden: { id: 'hidden_img', naturalWidth: 64, naturalHeight: 64 } as unknown as HTMLImageElement,
      a_top: { id: 'top_img', naturalWidth: 64, naturalHeight: 64 } as unknown as HTMLImageElement,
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
    assert.ok(mainDraws.includes('draw:bottom_img'));
    assert.ok(!mainDraws.includes('draw:hidden_img'));
    assert.ok(mainDraws.includes('draw:top_img'));

    const clipIdx = mainDraws.indexOf('clip');
    const bottomIdx = mainDraws.indexOf('draw:bottom_img');
    const topIdx = mainDraws.indexOf('draw:top_img');
    assert.ok(clipIdx < bottomIdx, 'clipped layer should draw after mask clip');
    assert.ok(bottomIdx < topIdx, 'top layer should draw after bottom layer');
    // Unclipped top layer draws after restoring the mask clip
    const restoreBetween = mainDraws.slice(bottomIdx + 1, topIdx).filter((x) => x === 'restore');
    assert.ok(restoreBetween.length >= 2, 'mask clip must be restored before drawing unclipped layer');
  } finally {
    globalThis.document = origDoc;
  }
});

test('Stage 1: MagicOS 8 icon surface geometry preserves 184/192 safe margin and exact export dimensions', () => {
  assert.equal(DEFAULT_ICON_SETTINGS.shape, 'magicos');
  assert.equal(MAGICOS_REF_CANVAS_PX, 192);
  assert.equal(MAGICOS_REF_SURFACE_PX, 184);
  assert.equal(MAGICOS_REF_MARGIN_PX, 4);
  assert.equal(MAGICOS_SUPERELLIPSE_EXP, 2.58);

  const r192 = computeIconSurfaceRect(192, 'magicos', 0);
  assert.equal(r192.fullSize, 192);
  assert.equal(r192.padPx, 4);
  assert.equal(r192.innerSize, 184);

  const r384 = computeIconSurfaceRect(384, 'magicos', 0);
  assert.equal(r384.fullSize, 384);
  assert.equal(r384.padPx, 8);
  assert.equal(r384.innerSize, 368);

  const r500 = computeIconSurfaceRect(500, 'magicos', 0);
  assert.equal(r500.fullSize, 500);
  assert.equal(r500.padPx, 10);
  assert.equal(r500.innerSize, 480);

  // Additional user padding adds on top of calibrated MagicOS margin
  const r192Padded = computeIconSurfaceRect(192, 'magicos', 10);
  assert.ok(r192Padded.padPx > r192.padPx);
  assert.equal(r192Padded.innerSize, 192 - r192Padded.padPx * 2);

  // Legacy shapes keep 0 base inset when user padding is 0
  const legacySquircle = computeIconSurfaceRect(500, 'squircle', 0);
  assert.equal(legacySquircle.padPx, 0);
  assert.equal(legacySquircle.innerSize, 500);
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

  // sanitizeIconSettings accepts magicos + valid procedural params and safely clamps bad input
  const sanitized = sanitizeIconSettings({
    shape: 'magicos',
    plateShape: 'rounded',
    plateRadius: -20,
    plateFillMode: 'solid',
    plateColor: '#123456',
    plateGradientType: 'invalid_type',
    plateGradientAngle: 999,
    plateMaterial: 'volume',
  });
  assert.equal(sanitized.shape, 'magicos');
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

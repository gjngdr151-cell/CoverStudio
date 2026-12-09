import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DEFAULT_LIQUID_ART_STATE,
  LEGACY_SHAPE_FALLBACK_MAP,
  NEW_SHAPES_COUNT,
  SHAPE_CATEGORIES,
  SHAPE_OPTIONS,
  buildMaterialCacheKey,
  createInitialSceneObjects,
  createSceneObject,
  duplicateSceneObject,
  reorderSceneObjects,
  resolveAdaptiveDpr,
  resolveEffectiveDetailTier,
  resolveLegacyShapeId,
  resolveObjectDetailTier,
  resolveShadowBudget,
  sanitizeLiquidArtState,
  sanitizeSceneObject,
} from './liquidArt3d';
import {
  createLiquid3DPreset,
  deleteLiquid3DPreset,
  duplicateLiquid3DPreset,
  parseLiquid3DPresetsJson,
  renameLiquid3DPreset,
} from './liquidArt3dPresets';
import { buildShapeObject } from './liquidArt3dShapes';

test('shape library provides curated unique shapes across all 6 active categories', () => {
  assert.equal(NEW_SHAPES_COUNT, 26);
  assert.equal(SHAPE_OPTIONS.length, 32);

  // Zero duplicate IDs or duplicate labels
  const ids = new Set(SHAPE_OPTIONS.map((o) => o.id));
  const labels = new Set(SHAPE_OPTIONS.map((o) => o.label.toLowerCase()));
  assert.equal(ids.size, SHAPE_OPTIONS.length);
  assert.equal(labels.size, SHAPE_OPTIONS.length);

  // Every required category is non-empty and matches curated counts
  const expectedCounts: Record<string, number> = {
    classic: 6,
    spirals: 6,
    knots: 5,
    organic: 6,
    floral: 3,
    orbits: 6,
  };
  for (const cat of SHAPE_CATEGORIES) {
    const count = SHAPE_OPTIONS.filter((o) => o.category === cat.id).length;
    assert.equal(count, expectedCounts[cat.id], `category ${cat.id} should have ${expectedCounts[cat.id]} shapes, got ${count}`);
  }
});

test('multi-object helpers create, isolate, duplicate, reorder, and clamp cleanly', () => {
  const initial = createInitialSceneObjects(DEFAULT_LIQUID_ART_STATE);
  assert.equal(initial.length, 1);

  const lotus = createSceneObject('pearlShell', initial, { material: 'pearl' });
  const list = [...initial, lotus];
  assert.equal(list.length, 2);
  assert.notEqual(list[0].id, list[1].id);

  // Editing object 2 does not mutate object 1
  const edited = list.map((o) =>
    o.id === lotus.id ? { ...o, posX: 1.5, customColor: '#ff00aa' } : o,
  );
  assert.equal(edited[0].posX, DEFAULT_LIQUID_ART_STATE.posX);
  assert.equal(edited[0].customColor, null);
  assert.equal(edited[1].posX, 1.5);
  assert.equal(edited[1].customColor, '#ff00aa');

  // Duplication shifts position and assigns unique id
  const dup = duplicateSceneObject(edited[1], edited);
  assert.notEqual(dup.id, edited[1].id);
  assert.match(dup.name, /копия/i);
  assert.ok(dup.posX > edited[1].posX);

  // Reordering updates sequential order indices
  const withDup = [...edited, dup];
  const movedUp = reorderSceneObjects(withDup, dup.id, -1);
  assert.equal(movedUp[1].id, dup.id);
  assert.deepEqual(
    movedUp.map((o) => o.order),
    [0, 1, 2],
  );

  // Clamping invalid values
  const clamped = sanitizeSceneObject({
    shape: 'unknown_shape' as never,
    material: 'invalid_mat' as never,
    posX: 99,
    rotY: -500,
    scale: 10,
    customColor: 'not-a-hex',
    roughness: -2,
    metalness: 5,
  });
  assert.equal(clamped.shape, 'composition');
  assert.equal(clamped.material, 'iridescent');
  assert.equal(clamped.posX, 2.8);
  assert.equal(clamped.rotY, -180);
  assert.equal(clamped.scale, 2.2);
  assert.equal(clamped.customColor, null);
  assert.equal(clamped.roughness, 0.01);
  assert.equal(clamped.metalness, 1);
});

test('adaptive LOD tier steps down cleanly as visible object count grows', () => {
  assert.equal(resolveEffectiveDetailTier('mobile', 1, false), 'low');
  assert.equal(resolveEffectiveDetailTier('balanced', 2, false), 'mid');
  assert.equal(resolveEffectiveDetailTier('balanced', 6, false), 'low');
  assert.equal(resolveEffectiveDetailTier('high', 2, false), 'high');
  assert.equal(resolveEffectiveDetailTier('high', 8, false), 'mid');
  assert.equal(resolveEffectiveDetailTier('high', 13, false), 'low');
  assert.equal(resolveEffectiveDetailTier('high', 5, true), 'low');
});

test('material cache key distinguishes custom overrides and shares identical specs', () => {
  const a = createSceneObject('helixSpring', [], { material: 'chrome' });
  const b = createSceneObject('cubeMatrix', [], { material: 'chrome' });
  assert.equal(
    buildMaterialCacheKey(a, 1.25, false, false),
    buildMaterialCacheKey(b, 1.25, false, false),
  );
  const c = { ...b, customColor: '#38bdf8' };
  assert.notEqual(
    buildMaterialCacheKey(a, 1.25, false, false),
    buildMaterialCacheKey(c, 1.25, false, false),
  );
});

test('personal presets CRUD saves, renames, duplicates, deletes, and handles corrupt JSON', () => {
  const objs = [
    createSceneObject('helixSpring', []),
    createSceneObject('cubeMatrix', [createSceneObject('helixSpring', [])], { material: 'glass' }),
  ];

  const { presets: saved, created } = createLiquid3DPreset(
    [],
    '  Неоновый кристалл  ',
    DEFAULT_LIQUID_ART_STATE,
    objs,
  );
  assert.equal(saved.length, 1);
  assert.equal(created.name, 'Неоновый кристалл');
  assert.equal(created.objects.length, 2);

  // Round-trip JSON
  const restored = parseLiquid3DPresetsJson(JSON.stringify(saved));
  assert.equal(restored.length, 1);
  assert.equal(restored[0].objects[0].shape, 'helixSpring');
  assert.equal(restored[0].objects[1].shape, 'cubeMatrix');

  // Rename
  const renamed = renameLiquid3DPreset(restored, created.id, 'Кристалл v2');
  assert.equal(renamed[0].name, 'Кристалл v2');

  // Duplicate
  const duplicated = duplicateLiquid3DPreset(renamed, created.id);
  assert.equal(duplicated.length, 2);
  assert.notEqual(duplicated[0].id, duplicated[1].id);
  assert.match(duplicated[1].name, /копия/i);

  // Delete
  const deleted = deleteLiquid3DPreset(duplicated, created.id);
  assert.equal(deleted.length, 1);

  // Corrupt JSON safety
  assert.deepEqual(parseLiquid3DPresetsJson('{bad json'), []);
  assert.deepEqual(parseLiquid3DPresetsJson(JSON.stringify([{ bad: true }])), []);
});

test('E5.7.1 priority LOD, adaptive DPR, and shadow budget optimize 10-layer high scenes', () => {
  // Active object keeps sharper LOD than background objects at 10 layers
  assert.equal(resolveObjectDetailTier('high', 10, true, false), 'mid');
  assert.equal(resolveObjectDetailTier('high', 10, false, false), 'low');
  assert.equal(resolveObjectDetailTier('high', 6, true, false), 'high');
  assert.equal(resolveObjectDetailTier('high', 6, false, false), 'mid');

  // Adaptive DPR preserves full 2.0 on hero scenes and scales smoothly for 8-12+ layers
  assert.equal(resolveAdaptiveDpr('high', 3, 3.0, false), 2.0);
  assert.equal(resolveAdaptiveDpr('high', 10, 3.0, false), 1.5);
  assert.equal(resolveAdaptiveDpr('high', 14, 3.0, false), 1.35);
  assert.equal(resolveAdaptiveDpr('high', 1, 3.0, true), 1);

  // Dynamic shadow budget keeps 2048 for hero, 1024 for 4-6 layers, disables pass at 7+
  assert.deepEqual(resolveShadowBudget('high', 2, false), { enabled: true, mapSize: 2048 });
  assert.deepEqual(resolveShadowBudget('high', 5, false), { enabled: true, mapSize: 1024 });
  assert.equal(resolveShadowBudget('high', 10, false).enabled, false);
  assert.equal(resolveShadowBudget('mobile', 1, false).enabled, false);
});

test('all 32 active shapes build valid finite Three.js geometry with clean normals', () => {
  const mat = new THREE.MeshPhysicalMaterial();
  const geoPool = new Map<string, THREE.BufferGeometry>();

  const triCounts: Record<string, number> = {};
  for (const opt of SHAPE_OPTIONS) {
    const handle = buildShapeObject(opt.id, {
      detail: 'mid',
      castShadow: false,
      primaryMat: mat,
      primaryMaterialId: 'iridescent',
      organicWarp: 42,
      phase: 0,
      acquireGeo: (key, factory) => {
        const hit = geoPool.get(key);
        if (hit) return hit;
        const g = factory();
        geoPool.set(key, g);
        return g;
      },
      acquirePresetMat: (id) => ({ key: id, mat }),
    });

    assert.ok(handle.primaryMeshes.length >= 1, `${opt.id} should create at least 1 primary mesh`);
    let shapeTris = 0;

    handle.group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const g = child.geometry as THREE.BufferGeometry;
        const pos = g.attributes.position as THREE.BufferAttribute | undefined;
        const norm = g.attributes.normal as THREE.BufferAttribute | undefined;
        assert.ok(pos && pos.count >= 12, `${opt.id} has valid vertex positions`);
        assert.ok(norm && norm.count === pos.count, `${opt.id} has matching vertex normals`);
        for (let i = 0; i < pos.count; i++) {
          assert.ok(
            Number.isFinite(pos.getX(i)) &&
              Number.isFinite(pos.getY(i)) &&
              Number.isFinite(pos.getZ(i)),
            `${opt.id} has non-finite position at vertex ${i}`,
          );
          assert.ok(
            Number.isFinite(norm.getX(i)) &&
              Number.isFinite(norm.getY(i)) &&
              Number.isFinite(norm.getZ(i)),
            `${opt.id} has non-finite normal at vertex ${i}`,
          );
        }
        const rawTris = g.index ? g.index.count / 3 : pos.count / 3;
        const instances = child instanceof THREE.InstancedMesh ? child.count : 1;
        shapeTris += rawTris * instances;
      }
    });

    triCounts[opt.id] = Math.round(shapeTris);
    for (const owned of handle.ownedGeos) owned.dispose();
  }

  for (const g of geoPool.values()) g.dispose();
  mat.dispose();

  // Verify E5.7.4 curated active shapes build valid finite geometry
  assert.ok(triCounts.cubeMatrix >= 200 && triCounts.cubeMatrix <= 3500, `cubeMatrix tris=${triCounts.cubeMatrix}`);
  assert.ok(triCounts.crownRing >= 400 && triCounts.crownRing <= 6000, `crownRing tris=${triCounts.crownRing}`);
  assert.ok(triCounts.helixSpring >= 150 && triCounts.helixSpring <= 4200, `helixSpring tris=${triCounts.helixSpring}`);
});

test('legacy saved presets containing retired shapes migrate seamlessly without errors', () => {
  for (const [oldId, expectedNewId] of Object.entries(LEGACY_SHAPE_FALLBACK_MAP)) {
    assert.equal(resolveLegacyShapeId(oldId), expectedNewId);
    const sanitizedObj = sanitizeSceneObject({ shape: oldId as never, name: 'Старый слой' }, 0);
    assert.equal(sanitizedObj.shape, expectedNewId);
    assert.equal(sanitizedObj.name, 'Старый слой');
    const sanitizedState = sanitizeLiquidArtState({ shape: oldId as never });
    assert.equal(sanitizedState.shape, expectedNewId);
  }
  assert.equal(resolveLegacyShapeId('nonexistent_xyz', 'torus'), 'torus');

  const legacyPresetJson = JSON.stringify([
    {
      id: 'preset_legacy_1',
      name: 'Старая композиция',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
      scene: { ...DEFAULT_LIQUID_ART_STATE, shape: 'lotusFlower' },
      objects: [
        { id: 'l1', name: 'Лотос', shape: 'lotusFlower', material: 'pearl' },
        { id: 'l2', name: 'Роза', shape: 'roseBloom', material: 'glass' },
        { id: 'l3', name: 'Кварц', shape: 'obelisk', material: 'iridescent' },
        { id: 'l4', name: 'Полиэдр', shape: 'stellated', material: 'chrome' },
      ],
    },
  ]);
  const parsed = parseLiquid3DPresetsJson(legacyPresetJson);
  assert.equal(parsed.length, 1);
  assert.deepEqual(
    parsed[0].objects.map((o) => o.shape),
    ['pearlShell', 'spiralTorus', 'tripleGyro', 'crownRing'],
  );
});

test('doubleHelix connects opposing strand endpoints with cleanly aligned instanced bridges', () => {
  const mat = new THREE.MeshPhysicalMaterial();
  const pool = new Map<string, THREE.BufferGeometry>();
  const handle = buildShapeObject('doubleHelix', {
    detail: 'mid',
    primaryMat: mat,
    primaryMaterialId: 'iridescent',
    organicWarp: 0,
    phase: 0,
    castShadow: false,
    acquireGeo: (k, fn) => {
      const g = pool.get(k) ?? fn();
      pool.set(k, g);
      return g;
    },
    acquirePresetMat: () => ({ key: 'test', mat }),
  });

  const inst = handle.group.children.find((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);
  assert.ok(inst, 'doubleHelix should use InstancedMesh for cross-bridges');
  assert.equal(inst.count, 6);

  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const turnsAngle = Math.PI * 2.8;
  const helixH = 2.58;

  for (let i = 0; i < inst.count; i++) {
    inst.getMatrixAt(i, m);
    m.decompose(pos, quat, scale);
    const t = 0.1 + (i / (inst.count - 1)) * 0.8;
    const expectedY = (t - 0.5) * helixH;
    const a = t * turnsAngle;
    const expectedDir = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)).normalize();
    const actualDir = yAxis.clone().applyQuaternion(quat).normalize();
    assert.ok(Math.abs(pos.x) < 1e-5 && Math.abs(pos.z) < 1e-5, `bridge ${i} centered between opposite strands`);
    assert.ok(Math.abs(pos.y - expectedY) < 1e-4, `bridge ${i} matches strand height`);
    assert.ok(Math.abs(actualDir.y) < 1e-4, `bridge ${i} is horizontal`);
    assert.ok(Math.abs(Math.abs(actualDir.dot(expectedDir)) - 1) < 1e-4, `bridge ${i} aligns with opposing strand points`);
  }

  for (const g of handle.ownedGeos) g.dispose();
  for (const g of pool.values()) g.dispose();
  mat.dispose();
});

test('COV-09: LiquidArt3DEngine.dispose detaches environment, disposes envRenderTarget and keyLight.shadow.map before renderer.dispose, and is idempotent', async () => {
  const { LiquidArt3DEngine } = await import('./liquidArt3dEngine');

  const events: string[] = [];
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  globalThis.document = {
    removeEventListener: () => events.push('doc:remove'),
  } as unknown as Document;
  globalThis.window = {
    clearTimeout: () => {},
  } as unknown as Window & typeof globalThis;
  globalThis.cancelAnimationFrame = () => {};

  try {
    const fakeEnvTexture = { id: 'env-tex' };
    const scene = { environment: fakeEnvTexture as unknown };
    const envRenderTarget = {
      texture: fakeEnvTexture,
      dispose: () => {
        assert.equal(scene.environment, null, 'scene.environment must be cleared before envRenderTarget.dispose()');
        events.push('envRT:dispose');
      },
    };
    const shadowMap = {
      dispose: () => events.push('shadowMap:dispose'),
    };
    const keyLight = {
      shadow: {
        map: shadowMap as typeof shadowMap | null,
      },
    };
    const fakeEngine: Record<string, unknown> = {
      disposed: false,
      frameId: 0,
      renderBusy: false,
      handleVisibilityChange: () => {},
      handleContextLost: () => {},
      cancelScheduled: LiquidArt3DEngine.prototype['cancelScheduled'],
      resizeObserver: { disconnect: () => events.push('ro:disconnect') },
      controls: { dispose: () => events.push('controls:dispose') },
      liveNodes: new Map(),
      geoCache: new Map(),
      matCache: new Map(),
      contactShadow: {
        geometry: { dispose: () => events.push('csGeo:dispose') },
        material: { dispose: () => events.push('csMat:dispose') },
      },
      contactShadowTex: { dispose: () => events.push('csTex:dispose') },
      scene,
      envRenderTarget,
      bgTexture: { dispose: () => events.push('bgTex:dispose') },
      keyLight,
      renderer: {
        domElement: { removeEventListener: () => events.push('canvas:remove') },
        dispose: () => events.push('renderer:dispose'),
        forceContextLoss: () => {
          throw new Error('forceContextLoss must NOT be called');
        },
      },
      container: { innerHTML: '<canvas></canvas>' },
    };

    LiquidArt3DEngine.prototype.dispose.call(fakeEngine);

    assert.equal(fakeEngine.disposed, true);
    assert.equal(fakeEngine.envRenderTarget, null);
    assert.equal(keyLight.shadow.map, null);
    assert.equal(scene.environment, null);
    assert.equal((fakeEngine.container as { innerHTML: string }).innerHTML, '');

    const envIdx = events.indexOf('envRT:dispose');
    const shadowIdx = events.indexOf('shadowMap:dispose');
    const rendererIdx = events.indexOf('renderer:dispose');
    assert.ok(envIdx !== -1, 'envRenderTarget.dispose() called');
    assert.ok(shadowIdx !== -1, 'keyLight.shadow.map.dispose() called');
    assert.ok(rendererIdx !== -1, 'renderer.dispose() called');
    assert.ok(envIdx < rendererIdx, 'envRenderTarget disposed before renderer');
    assert.ok(shadowIdx < rendererIdx, 'keyLight.shadow.map disposed before renderer');

    const countAfterFirst = events.length;
    // Second dispose() must be a safe no-op
    LiquidArt3DEngine.prototype.dispose.call(fakeEngine);
    assert.equal(events.length, countAfterFirst, 'repeat dispose() must not double-dispose');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});


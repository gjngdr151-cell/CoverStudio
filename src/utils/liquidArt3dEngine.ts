import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  type DetailTier,
  LIGHT_PRESETS,
  type LightPresetSpec,
  type LiquidArtSceneState,
  type LiquidMaterialId,
  type LiquidSceneObject,
  MATERIAL_PRESETS,
  type PerfSummary,
  buildMaterialCacheKey,
  clampExportResolution,
  computePerfSummary,
  createInitialSceneObjects,
  resolveAdaptiveDpr,
  resolveEffectiveDetailTier,
  resolveObjectDetailTier,
  resolveShadowBudget,
} from './liquidArt3d';
import {
  type BuiltShapeHandle,
  applyOrganicWarpRecord,
  buildShapeObject,
} from './liquidArt3dShapes';

export interface WebGLCapabilitiesReport {
  supported: boolean;
  version: 'WebGL2' | 'WebGL1' | 'none';
  rendererName: string;
  isSoftwareGl: boolean;
  maxTextureSize: number;
}

export interface LiquidArtEngineStats {
  triangles: number;
  drawCalls: number;
  geometries: number;
  textures: number;
  liveFps: number;
  frameMs: number;
  dpr: number;
  objectCount: number;
  visibleCount: number;
  cachedGeos: number;
  cachedMats: number;
  effectiveLod: DetailTier;
}

export function detectWebGLSupport(): WebGLCapabilitiesReport {
  try {
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2');
    const gl = gl2 || canvas.getContext('webgl');
    if (!gl) {
      return {
        supported: false,
        version: 'none',
        rendererName: 'Недоступен',
        isSoftwareGl: true,
        maxTextureSize: 1024,
      };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererName = String(gl.getParameter(param) || 'WebGL GPU');
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return {
      supported: true,
      version: gl2 ? 'WebGL2' : 'WebGL1',
      rendererName,
      isSoftwareGl,
      maxTextureSize,
    };
  } catch {
    return {
      supported: false,
      version: 'none',
      rendererName: 'Ошибка инициализации',
      isSoftwareGl: true,
      maxTextureSize: 1024,
    };
  }
}

function buildBackdropTexture(preset: LightPresetSpec): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, preset.bgTop);
  grad.addColorStop(0.52, preset.bgMid);
  grad.addColorStop(1, preset.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const glow1 = ctx.createRadialGradient(165, 165, 12, 165, 165, 290);
  glow1.addColorStop(0, `${preset.fillColor}38`);
  glow1.addColorStop(1, 'transparent');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, 512, 512);

  const glow2 = ctx.createRadialGradient(360, 345, 12, 360, 345, 280);
  glow2.addColorStop(0, `${preset.rimColor}36`);
  glow2.addColorStop(1, 'transparent');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.48, 'rgba(0, 0, 0, 0.20)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// =============================================================================
// E5.6 Seamless HDR Spherical Gaussian Studio Dome (zero RoomEnvironment boxes)
// =============================================================================
const MAX_ENV_LOBES = 6;

const ENV_DOME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ENV_DOME_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uLobeDir[${MAX_ENV_LOBES}];
  uniform vec3 uLobeColor[${MAX_ENV_LOBES}];
  uniform float uLobeSpread[${MAX_ENV_LOBES}];
  uniform int uLobeCount;
  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = dir.y;

    float upper = smoothstep(-0.12, 0.85, y);
    float lower = smoothstep(-0.85, -0.05, y);
    vec3 col = mix(uGroundColor, uHorizonColor, lower);
    col = mix(col, uSkyColor, upper);

    float horizonBand = exp(-pow((y + 0.14) * 3.8, 2.0));
    col *= (1.0 - 0.34 * horizonBand);

    for (int i = 0; i < ${MAX_ENV_LOBES}; i++) {
      if (i >= uLobeCount) break;
      float d = max(dot(dir, uLobeDir[i]), 0.0);
      float wideWrap = pow(d, 2.8) * 0.32;
      float softHighlight = pow(d, uLobeSpread[i]) * 0.92;
      col += uLobeColor[i] * (wideWrap + softHighlight);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildStudioEnvMap(
  renderer: THREE.WebGLRenderer,
  preset: LightPresetSpec,
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  const lobeDirs: THREE.Vector3[] = [];
  const lobeColors: THREE.Vector3[] = [];
  const lobeSpreads: number[] = [];

  for (const panel of preset.envPanels) {
    if (panel.intensity <= 0 || lobeDirs.length >= MAX_ENV_LOBES) continue;
    const dir = new THREE.Vector3(panel.pos[0], panel.pos[1], panel.pos[2]).normalize();
    const c = new THREE.Color(panel.color).multiplyScalar(panel.intensity * 0.62);
    const area = Math.max(8, panel.scale[0] * panel.scale[1]);
    const spread = THREE.MathUtils.clamp(16.5 - (area - 20) * 0.16, 7.5, 16.5);
    lobeDirs.push(dir);
    lobeColors.push(new THREE.Vector3(c.r, c.g, c.b));
    lobeSpreads.push(spread);
  }

  const lobeCount = lobeDirs.length;
  while (lobeDirs.length < MAX_ENV_LOBES) {
    lobeDirs.push(new THREE.Vector3(0, 1, 0));
    lobeColors.push(new THREE.Vector3(0, 0, 0));
    lobeSpreads.push(12.0);
  }

  const isBrightPreset = preset.id === 'cyberIce';
  const skyColor = new THREE.Color(preset.hemiSky).multiplyScalar(isBrightPreset ? 1.15 : 0.72);
  const horizonColor = new THREE.Color(preset.bgMid)
    .lerp(new THREE.Color(preset.hemiSky), isBrightPreset ? 0.55 : 0.24)
    .multiplyScalar(isBrightPreset ? 0.92 : 0.55);
  const groundColor = new THREE.Color(preset.hemiGround).multiplyScalar(
    isBrightPreset ? 0.58 : 0.28,
  );

  const domeGeo = new THREE.SphereGeometry(20, 48, 32);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uSkyColor: { value: skyColor },
      uHorizonColor: { value: horizonColor },
      uGroundColor: { value: groundColor },
      uLobeDir: { value: lobeDirs },
      uLobeColor: { value: lobeColors },
      uLobeSpread: { value: lobeSpreads },
      uLobeCount: { value: lobeCount },
    },
    vertexShader: ENV_DOME_VERTEX_SHADER,
    fragmentShader: ENV_DOME_FRAGMENT_SHADER,
  });

  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  const rt = pmrem.fromScene(envScene, 0.04);
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return rt;
}

function createPhysicalMaterial(
  obj: Pick<
    LiquidSceneObject,
    'material' | 'customColor' | 'roughness' | 'metalness' | 'iridescence'
  >,
  envIntensity: number,
  wireframe: boolean,
  isSoftwareGl: boolean,
): THREE.MeshPhysicalMaterial {
  const spec = MATERIAL_PRESETS[obj.material];
  const useTransmission = spec.transmission > 0 && !isSoftwareGl;
  const isSwGlass = spec.transmission > 0 && isSoftwareGl;
  const colorHex = obj.customColor ?? spec.color;
  const roughness = obj.roughness ?? spec.roughness;
  const metalness = obj.metalness ?? (isSwGlass ? 0.14 : spec.metalness);
  const iridescence = obj.iridescence ?? (isSwGlass ? 0.78 : spec.iridescence);

  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    metalness,
    roughness,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: spec.clearcoatRoughness,
    iridescence,
    iridescenceIOR: spec.iridescenceIOR,
    iridescenceThicknessMinimum: spec.iridescenceRange[0],
    iridescenceThicknessMaximum: spec.iridescenceRange[1],
    transmission: useTransmission ? spec.transmission : 0,
    transparent: isSwGlass,
    opacity: isSwGlass ? 0.56 : 1,
    depthWrite: !isSwGlass,
    ior: spec.ior,
    thickness: spec.thickness,
    attenuationColor: new THREE.Color(obj.customColor ?? spec.attenuationColor),
    attenuationDistance: spec.attenuationDistance,
    sheen: spec.sheen,
    sheenColor: new THREE.Color(spec.sheenColor),
    sheenRoughness: spec.sheenRoughness,
    envMapIntensity: (isSwGlass ? 2.2 : spec.envMapIntensity) * envIntensity,
    wireframe,
  });
}

interface RefEntry<T> {
  value: T;
  refs: number;
}

interface LiveObjectNode {
  id: string;
  shape: LiquidSceneObject['shape'];
  detail: DetailTier;
  primaryMatKey: string;
  primaryMaterialId: LiquidMaterialId;
  organicWarp: number;
  handle: BuiltShapeHandle;
  data: LiquidSceneObject;
}

export class LiquidArt3DEngine {
  private readonly container: HTMLElement;
  private readonly caps: WebGLCapabilitiesReport;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly subjectRoot: THREE.Group;
  private readonly lightRig: THREE.Group;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.PointLight;
  private readonly rimLight: THREE.PointLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly contactShadow: THREE.Mesh;
  private readonly contactShadowTex: THREE.CanvasTexture;
  private readonly resizeObserver: ResizeObserver;
  private readonly onStats?: (stats: LiquidArtEngineStats) => void;
  private readonly onContextLost?: () => void;

  // Ref-counted shared GPU resource caches
  private readonly geoCache = new Map<string, RefEntry<THREE.BufferGeometry>>();
  private readonly matCache = new Map<string, RefEntry<THREE.MeshPhysicalMaterial>>();
  private readonly liveNodes = new Map<string, LiveObjectNode>();

  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private bgTexture: THREE.CanvasTexture | null = null;
  private state: LiquidArtSceneState;
  private objects: LiquidSceneObject[];
  private selectedObjectId: string | null = null;
  private effectiveLod: DetailTier;
  private activeShadowEnabled = false;
  private activeShadowMapSize = 0;
  private activeDpr = 1;
  private frameCounter = 0;

  private disposed = false;
  private hiddenPaused = false;
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private lastTickTime = performance.now();
  private phase = 0;
  private autoSpinY = 0;
  private statsAccumMs = 0;
  private statsFrames = 0;
  private lastFrameMs = 16.6;
  private lastStatsPush = 0;

  constructor(
    container: HTMLElement,
    initialState: LiquidArtSceneState,
    caps: WebGLCapabilitiesReport,
    callbacks?: {
      onStats?: (stats: LiquidArtEngineStats) => void;
      onContextLost?: () => void;
    },
    initialObjects?: LiquidSceneObject[],
  ) {
    this.container = container;
    this.state = { ...initialState };
    this.objects =
      initialObjects && initialObjects.length > 0
        ? initialObjects.map((o) => ({ ...o }))
        : createInitialSceneObjects(initialState);
    this.caps = caps;
    this.onStats = callbacks?.onStats;
    this.onContextLost = callbacks?.onContextLost;

    const isSw = caps.isSoftwareGl;
    const initVisible = this.objects.filter((o) => o.visible).length;
    this.selectedObjectId = this.objects[0]?.id ?? null;
    this.effectiveLod = resolveEffectiveDetailTier(initialState.quality, initVisible, isSw);
    const initDpr = resolveAdaptiveDpr(
      initialState.quality,
      initVisible,
      window.devicePixelRatio || 1,
      isSw,
    );
    const initShadow = resolveShadowBudget(initialState.quality, initVisible, isSw);
    this.activeDpr = initDpr;
    this.activeShadowEnabled = initShadow.enabled;
    this.activeShadowMapSize = initShadow.mapSize;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !isSw,
      powerPreference: 'high-performance',
      alpha: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(initDpr);
    this.renderer.shadowMap.enabled = initShadow.enabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.container.innerHTML = '';
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    this.camera.position.set(0, 0.35, 6.2);
    this.renderer.setSize(width, height, false);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 14;
    this.controls.enableDamping = !isSw;
    this.controls.dampingFactor = 0.06;
    this.controls.addEventListener('change', () => {
      if (!this.state.autoRotate) this.requestRender();
    });

    // Studio lighting rig
    this.lightRig = new THREE.Group();
    this.scene.add(this.lightRig);

    this.hemiLight = new THREE.HemisphereLight('#a5b4fc', '#1e1b4b', 0.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff4e8', 2.4);
    this.keyLight.position.set(4.5, 6.0, 5.2);
    this.keyLight.castShadow = initShadow.enabled;
    this.keyLight.shadow.mapSize.set(initShadow.mapSize, initShadow.mapSize);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 20;
    const d = 4.2;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.lightRig.add(this.keyLight);

    this.fillLight = new THREE.PointLight('#38bdf8', 16, 24, 1.6);
    this.fillLight.position.set(-4.8, 1.8, 3.6);
    this.lightRig.add(this.fillLight);

    this.rimLight = new THREE.PointLight('#e879f9', 22, 24, 1.6);
    this.rimLight.position.set(4.2, -1.6, -4.4);
    this.lightRig.add(this.rimLight);

    // Subtle grounding contact shadow (preview only, hidden in alpha PNG export)
    this.contactShadowTex = buildContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(4.8, 4.8);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.4,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = -1.98;
    this.scene.add(this.contactShadow);

    this.subjectRoot = new THREE.Group();
    this.scene.add(this.subjectRoot);

    this.applyLightPreset(initialState.lightPreset, true);
    this.reconcileObjects(this.objects, true);

    if (!isSw) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.lastTickTime = performance.now();
    this.startOrRender();
  }

  // ---------------------------------------------------------------------------
  // Ref-counted GPU caches
  // ---------------------------------------------------------------------------
  private acquireGeo = (
    key: string,
    factory: () => THREE.BufferGeometry,
  ): THREE.BufferGeometry => {
    const existing = this.geoCache.get(key);
    if (existing) {
      existing.refs += 1;
      return existing.value;
    }
    const geo = factory();
    this.geoCache.set(key, { value: geo, refs: 1 });
    return geo;
  };

  private releaseGeo(key: string): void {
    const entry = this.geoCache.get(key);
    if (!entry) return;
    entry.refs -= 1;
    if (entry.refs <= 0) {
      entry.value.dispose();
      this.geoCache.delete(key);
    }
  }

  private acquireMat(
    obj: Pick<
      LiquidSceneObject,
      'material' | 'customColor' | 'roughness' | 'metalness' | 'iridescence'
    >,
  ): { key: string; mat: THREE.MeshPhysicalMaterial } {
    const key = buildMaterialCacheKey(
      obj,
      this.state.envIntensity,
      this.state.wireframe,
      this.caps.isSoftwareGl,
    );
    const existing = this.matCache.get(key);
    if (existing) {
      existing.refs += 1;
      return { key, mat: existing.value };
    }
    const mat = createPhysicalMaterial(
      obj,
      this.state.envIntensity,
      this.state.wireframe,
      this.caps.isSoftwareGl,
    );
    this.matCache.set(key, { value: mat, refs: 1 });
    return { key, mat };
  }

  private releaseMat(key: string): void {
    const entry = this.matCache.get(key);
    if (!entry) return;
    entry.refs -= 1;
    if (entry.refs <= 0) {
      entry.value.dispose();
      this.matCache.delete(key);
    }
  }

  private disposeNode(node: LiveObjectNode): void {
    this.subjectRoot.remove(node.handle.group);
    for (const key of node.handle.geoKeys) this.releaseGeo(key);
    for (const owned of node.handle.ownedGeos) owned.dispose();
    this.releaseMat(node.primaryMatKey);
    for (const key of node.handle.extraMatKeys) this.releaseMat(key);
    node.handle.group.clear();
  }

  private applyNodeTransform(
    node: LiveObjectNode,
    obj: LiquidSceneObject,
    force = false,
  ): void {
    const prev = node.data;
    const g = node.handle.group;
    if (force || prev.visible !== obj.visible) {
      g.visible = obj.visible;
    }
    if (force || prev.posX !== obj.posX || prev.posY !== obj.posY || prev.posZ !== obj.posZ) {
      g.position.set(obj.posX, obj.posY, obj.posZ);
    }
    if (force || prev.rotX !== obj.rotX || prev.rotY !== obj.rotY || prev.rotZ !== obj.rotZ) {
      g.rotation.set(
        THREE.MathUtils.degToRad(obj.rotX),
        THREE.MathUtils.degToRad(obj.rotY),
        THREE.MathUtils.degToRad(obj.rotZ),
      );
    }
    if (force || prev.scale !== obj.scale) {
      g.scale.setScalar(obj.scale);
    }
    if (force || prev.order !== obj.order || prev.material !== obj.material) {
      const baseOrder = obj.order * 4;
      const glassOffset = obj.material === 'glass' ? 2 : 0;
      for (const m of node.handle.primaryMeshes) {
        m.renderOrder = baseOrder + glassOffset;
      }
    }
    node.data = { ...obj };
  }

  private applyDynamicBudgets(visibleCount: number): boolean {
    const isSw = this.caps.isSoftwareGl;
    const targetDpr = resolveAdaptiveDpr(
      this.state.quality,
      visibleCount,
      window.devicePixelRatio || 1,
      isSw,
    );
    if (targetDpr !== this.activeDpr) {
      this.activeDpr = targetDpr;
      this.renderer.setPixelRatio(targetDpr);
    }

    const shadow = resolveShadowBudget(this.state.quality, visibleCount, isSw);
    const shadowToggleChanged = shadow.enabled !== this.activeShadowEnabled;
    if (shadowToggleChanged) {
      this.activeShadowEnabled = shadow.enabled;
      this.renderer.shadowMap.enabled = shadow.enabled;
      this.keyLight.castShadow = shadow.enabled;
      if (!shadow.enabled && this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }
    if (shadow.enabled && shadow.mapSize !== this.activeShadowMapSize) {
      this.activeShadowMapSize = shadow.mapSize;
      this.keyLight.shadow.mapSize.set(shadow.mapSize, shadow.mapSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }
    return shadowToggleChanged;
  }

  /**
   * Differential per-object scene reconciliation:
   * - Removes only deleted objects and frees their GPU refs
   * - Applies per-object priority LOD (keeps selected object sharp under 7-18 layers)
   * - Dynamically toggles shadow-map pass & adaptive DPR based on visible layer count
   * - Swaps only modified materials without rebuilding geometry (even for envIntensity/wireframe)
   * - Skips untouched layer transforms in O(1)
   */
  private reconcileObjects(
    nextObjects: ReadonlyArray<LiquidSceneObject>,
    forceRebuild = false,
    globalMatChanged = false,
  ): void {
    const isSw = this.caps.isSoftwareGl;
    let visibleCount = 0;
    for (let i = 0; i < nextObjects.length; i++) {
      if (nextObjects[i].visible) visibleCount += 1;
    }

    this.effectiveLod = resolveEffectiveDetailTier(this.state.quality, visibleCount, isSw);
    const shadowToggleChanged = this.applyDynamicBudgets(visibleCount);
    const castShadow = this.activeShadowEnabled;

    const nextIds = new Set<string>();
    for (let i = 0; i < nextObjects.length; i++) nextIds.add(nextObjects[i].id);

    for (const [id, node] of this.liveNodes.entries()) {
      if (!nextIds.has(id)) {
        this.disposeNode(node);
        this.liveNodes.delete(id);
      }
    }

    for (let i = 0; i < nextObjects.length; i++) {
      const obj = nextObjects[i];
      const existing = this.liveNodes.get(obj.id);
      const isSelected = obj.id === this.selectedObjectId;
      const objLod = resolveObjectDetailTier(this.state.quality, visibleCount, isSelected, isSw);

      const desiredMatKey = buildMaterialCacheKey(
        obj,
        this.state.envIntensity,
        this.state.wireframe,
        isSw,
      );

      const needsFullRebuild =
        forceRebuild ||
        !existing ||
        existing.shape !== obj.shape ||
        existing.detail !== objLod ||
        // Sphere accent ring swaps between pearl/chrome when primary toggles chrome
        (existing.shape === 'sphere' &&
          (existing.primaryMaterialId === 'chrome') !== (obj.material === 'chrome')) ||
        // Composition/sphere have secondary preset mats when global wireframe/envIntensity change
        (globalMatChanged && (existing.shape === 'composition' || existing.shape === 'sphere'));

      if (needsFullRebuild) {
        if (existing) {
          this.disposeNode(existing);
          this.liveNodes.delete(obj.id);
        }
        const { key: primaryMatKey, mat: primaryMat } = this.acquireMat(obj);
        const handle = buildShapeObject(obj.shape, {
          detail: objLod,
          castShadow,
          primaryMat,
          primaryMaterialId: obj.material,
          organicWarp: obj.organicWarp,
          phase: this.phase,
          acquireGeo: this.acquireGeo,
          acquirePresetMat: (presetId) =>
            this.acquireMat({
              material: presetId,
              customColor: null,
              roughness: null,
              metalness: null,
              iridescence: null,
            }),
        });
        this.subjectRoot.add(handle.group);
        const node: LiveObjectNode = {
          id: obj.id,
          shape: obj.shape,
          detail: objLod,
          primaryMatKey,
          primaryMaterialId: obj.material,
          organicWarp: obj.organicWarp,
          handle,
          data: { ...obj },
        };
        this.applyNodeTransform(node, obj, true);
        this.liveNodes.set(obj.id, node);
      } else {
        // Material-only swap (zero geometry allocation!)
        if (existing.primaryMatKey !== desiredMatKey) {
          const { key: nextKey, mat: nextMat } = this.acquireMat(obj);
          for (const m of existing.handle.primaryMeshes) {
            m.material = nextMat;
          }
          this.releaseMat(existing.primaryMatKey);
          existing.primaryMatKey = nextKey;
          existing.primaryMaterialId = obj.material;
        }
        // Shadow flag toggle in place (zero geometry rebuild!)
        if (shadowToggleChanged) {
          const allowCast = castShadow && existing.shape !== 'glassCrystal';
          for (const m of existing.handle.primaryMeshes) {
            m.castShadow = allowCast;
            m.receiveShadow = allowCast;
          }
          if (existing.handle.orbitRingMesh instanceof THREE.Mesh) {
            existing.handle.orbitRingMesh.castShadow = castShadow;
          }
          if (existing.handle.pearlSatMesh instanceof THREE.Mesh) {
            existing.handle.pearlSatMesh.castShadow = castShadow;
          }
        }
        // Organic warp update in place
        if (existing.organicWarp !== obj.organicWarp && existing.handle.organicRecords.length > 0) {
          existing.organicWarp = obj.organicWarp;
          for (const rec of existing.handle.organicRecords) {
            applyOrganicWarpRecord(rec, obj.organicWarp, this.phase);
          }
        }
        // Dirty-checked transform / visibility / order update in place
        this.applyNodeTransform(existing, obj, false);
      }
    }

    this.contactShadow.visible = visibleCount > 0;
    this.objects = nextObjects.map((o) => ({ ...o }));
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.cancelScheduled();
    this.onContextLost?.();
  };

  private handleVisibilityChange = () => {
    if (this.disposed) return;
    if (document.visibilityState === 'hidden') {
      this.hiddenPaused = true;
      this.cancelScheduled();
    } else if (this.hiddenPaused) {
      this.hiddenPaused = false;
      this.lastTickTime = performance.now();
      this.startOrRender();
    }
  };

  private cancelScheduled(): void {
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.frameId = 0;
    this.renderBusy = false;
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.requestRender();
  }

  private applyLightPreset(id: LiquidArtSceneState['lightPreset'], rebuildEnv: boolean): void {
    const preset = LIGHT_PRESETS[id];
    const mult = this.state.lightIntensity;

    this.keyLight.color.set(preset.keyColor);
    this.keyLight.intensity = preset.keyIntensity * mult;
    this.fillLight.color.set(preset.fillColor);
    this.fillLight.intensity = preset.fillIntensity * mult;
    this.rimLight.color.set(preset.rimColor);
    this.rimLight.intensity = preset.rimIntensity * mult;
    this.hemiLight.color.set(preset.hemiSky);
    this.hemiLight.groundColor.set(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity * (0.65 + mult * 0.35);

    this.lightRig.rotation.y = THREE.MathUtils.degToRad(this.state.lightAngle);

    if (rebuildEnv) {
      const prevEnvTarget = this.envRenderTarget;
      const nextEnvTarget = buildStudioEnvMap(this.renderer, preset);
      this.envRenderTarget = nextEnvTarget;
      this.scene.environment = nextEnvTarget.texture;
      if (prevEnvTarget) {
        prevEnvTarget.dispose();
      }

      if (this.bgTexture) this.bgTexture.dispose();
      this.bgTexture = buildBackdropTexture(preset);
      this.scene.background = this.bgTexture;
    }
  }

  /**
   * Synchronize global scene settings and full multi-object array differentially.
   */
  public syncScene(
    nextState: LiquidArtSceneState,
    nextObjects: ReadonlyArray<LiquidSceneObject>,
    selectedId?: string | null,
  ): void {
    if (this.disposed) return;
    const prev = this.state;
    this.state = { ...nextState };
    if (selectedId !== undefined) {
      this.selectedObjectId = selectedId;
    }

    const lightPresetChanged = prev.lightPreset !== nextState.lightPreset;
    const lightParamChanged =
      prev.lightAngle !== nextState.lightAngle || prev.lightIntensity !== nextState.lightIntensity;
    const globalMatChanged =
      prev.wireframe !== nextState.wireframe || prev.envIntensity !== nextState.envIntensity;
    const autoChanged = prev.autoRotate !== nextState.autoRotate;

    if (lightPresetChanged) {
      this.applyLightPreset(nextState.lightPreset, true);
    } else if (lightParamChanged) {
      this.applyLightPreset(nextState.lightPreset, false);
    }

    // Never force full geometry rebuild on envIntensity/wireframe/quality alone:
    // reconcileObjects compares each node's per-object LOD & material key differentially!
    this.reconcileObjects(nextObjects, false, globalMatChanged);

    if (autoChanged) {
      this.cancelScheduled();
      this.lastTickTime = performance.now();
      this.startOrRender();
    } else if (!nextState.autoRotate) {
      this.requestRender();
    }
  }

  /**
   * Backward-compatible single-state update wrapper.
   */
  public updateState(next: LiquidArtSceneState): void {
    const primary = this.objects[0] ?? createInitialSceneObjects(next)[0];
    const updatedPrimary: LiquidSceneObject = {
      ...primary,
      shape: next.shape,
      material: next.material,
      posX: next.posX,
      posY: next.posY,
      posZ: next.posZ,
      rotX: next.rotX,
      rotY: next.rotY,
      rotZ: next.rotZ,
      scale: next.scale,
      organicWarp: next.organicWarp,
    };
    const rest = this.objects.slice(1);
    this.syncScene(next, [updatedPrimary, ...rest]);
  }

  public resetCamera(): void {
    this.camera.position.set(0, 0.35, 6.2);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.autoSpinY = 0;
    this.subjectRoot.rotation.set(0, 0, 0);
    this.requestRender();
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed || this.hiddenPaused) return;
    const gl = this.renderer.getContext();
    if ('fenceSync' in gl && typeof gl.fenceSync === 'function') {
      const gl2 = gl as WebGL2RenderingContext;
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
      const poll = () => {
        if (this.disposed || this.hiddenPaused) {
          if (sync) gl2.deleteSync(sync);
          return;
        }
        const status = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
        if (status === gl2.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl2.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private pushStatsIfDue(now: number, frameIntervalMs: number): void {
    this.lastFrameMs = frameIntervalMs;
    this.statsAccumMs += frameIntervalMs;
    this.statsFrames += 1;
    if (!this.onStats || now - this.lastStatsPush < 450) return;
    const avgMs = this.statsAccumMs / Math.max(1, this.statsFrames);
    this.lastStatsPush = now;
    this.statsAccumMs = 0;
    this.statsFrames = 0;
    const visibleCount = this.objects.filter((o) => o.visible).length;
    this.onStats({
      triangles: this.renderer.info.render.triangles,
      drawCalls: this.renderer.info.render.calls,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      liveFps: Math.min(120, Math.round((1000 / Math.max(1, avgMs)) * 10) / 10),
      frameMs: Math.round(avgMs * 10) / 10,
      dpr: Math.round(this.renderer.getPixelRatio() * 100) / 100,
      objectCount: this.objects.length,
      visibleCount,
      cachedGeos: this.geoCache.size,
      cachedMats: this.matCache.size,
      effectiveLod: this.effectiveLod,
    });
  }

  private renderFrame(dtSec: number): number {
    const t0 = performance.now();
    this.frameCounter += 1;
    if (this.state.autoRotate && dtSec > 0) {
      this.autoSpinY += dtSec * 0.38;
      this.phase += dtSec * 0.85;
      this.subjectRoot.rotation.y = this.autoSpinY;

      let organicCount = 0;
      for (const node of this.liveNodes.values()) {
        if (node.data.visible && node.handle.organicRecords.length > 0 && node.organicWarp > 0) {
          organicCount += 1;
        }
      }
      const staggerOrganic = organicCount >= 3;
      let organicIdx = 0;

      for (const node of this.liveNodes.values()) {
        if (!node.data.visible) continue;
        if (node.handle.organicRecords.length > 0 && node.organicWarp > 0) {
          const shouldUpdate = !staggerOrganic || (organicIdx + this.frameCounter) % 2 === 0;
          organicIdx += 1;
          if (shouldUpdate) {
            for (const rec of node.handle.organicRecords) {
              applyOrganicWarpRecord(rec, node.organicWarp, this.phase);
            }
          }
        }
        if (node.handle.orbitRingMesh) {
          node.handle.orbitRingMesh.rotation.z += dtSec * 0.28;
        }
        if (node.handle.glassSatMesh) {
          node.handle.glassSatMesh.position.y = 0.92 + Math.sin(this.phase * 1.1) * 0.14;
        }
        if (node.handle.pearlSatMesh) {
          node.handle.pearlSatMesh.position.y = -0.78 + Math.cos(this.phase * 0.95) * 0.12;
        }
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    return Math.max(0.1, performance.now() - t0);
  }

  private startOrRender(): void {
    if (this.disposed || this.hiddenPaused) return;
    if (this.state.autoRotate && !this.caps.isSoftwareGl) {
      const tick = () => {
        if (this.disposed || this.hiddenPaused || !this.state.autoRotate) return;
        const now = performance.now();
        const dt = Math.min(0.05, (now - this.lastTickTime) / 1000);
        this.lastTickTime = now;
        const frameSpan = Math.max(1, dt * 1000);
        this.renderFrame(dt);
        this.pushStatsIfDue(now, frameSpan);
        this.frameId = requestAnimationFrame(tick);
      };
      this.frameId = requestAnimationFrame(tick);
    } else if (this.state.autoRotate && this.caps.isSoftwareGl) {
      const tickSw = () => {
        if (this.disposed || this.hiddenPaused || !this.state.autoRotate) return;
        const now = performance.now();
        const dt = Math.min(0.1, (now - this.lastTickTime) / 1000);
        this.lastTickTime = now;
        this.renderFrame(dt);
        this.pushStatsIfDue(now, Math.max(1, dt * 1000));
        this.afterDraw(tickSw);
      };
      this.frameId = requestAnimationFrame(tickSw);
    } else {
      // Smart idle: zero background rAF loop when autoRotate is off
      this.requestRender();
    }
  }

  public requestRender(): void {
    if (this.disposed || this.hiddenPaused) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed || this.hiddenPaused) {
        this.renderBusy = false;
        return;
      }
      this.renderDirty = false;
      const ms = this.renderFrame(0);
      this.pushStatsIfDue(performance.now(), ms);
      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty) this.requestRender();
      };
      if (this.caps.isSoftwareGl) this.afterDraw(done);
      else done();
    });
  }

  /**
   * Renders a square high-resolution PNG data URL with a TRUE transparent alpha channel.
   */
  public exportPngDataUrl(requestedSize: number): { dataUrl: string; size: number } {
    const size = clampExportResolution(requestedSize, this.caps.maxTextureSize);
    const prevWidth = Math.max(1, this.container.clientWidth);
    const prevHeight = Math.max(1, this.container.clientHeight);
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevAspect = this.camera.aspect;
    const prevBackground = this.scene.background;
    const prevShadowVisible = this.contactShadow.visible;
    const prevClearColor = new THREE.Color();
    this.renderer.getClearColor(prevClearColor);
    const prevClearAlpha = this.renderer.getClearAlpha();

    let dataUrl = '';
    try {
      this.scene.background = null;
      this.contactShadow.visible = false;
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(size, size, false);
      this.camera.aspect = 1;
      this.camera.updateProjectionMatrix();
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, this.camera);
      dataUrl = this.renderer.domElement.toDataURL('image/png');
    } finally {
      this.scene.background = prevBackground;
      this.contactShadow.visible = prevShadowVisible;
      this.renderer.setClearColor(prevClearColor, prevClearAlpha);
      this.renderer.setPixelRatio(prevPixelRatio);
      this.renderer.setSize(prevWidth, prevHeight, false);
      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);
    }

    return { dataUrl, size };
  }

  public async runBenchmark(frames?: number): Promise<PerfSummary> {
    const count = frames ?? (this.caps.isSoftwareGl ? 16 : 60);
    const wasAuto = this.state.autoRotate;
    this.cancelScheduled();
    const times: number[] = [];

    let prevTs = performance.now();
    for (let i = 0; i < count; i++) {
      if (this.disposed) break;
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          if (this.disposed) {
            resolve();
            return;
          }
          const now = performance.now();
          if (i > 0) {
            times.push(Math.max(1, now - prevTs));
          }
          prevTs = now;
          this.autoSpinY += 0.04;
          this.phase += 0.06;
          this.subjectRoot.rotation.y = this.autoSpinY;
          for (const node of this.liveNodes.values()) {
            if (!node.data.visible) continue;
            if (node.handle.organicRecords.length > 0 && node.organicWarp > 0) {
              for (const rec of node.handle.organicRecords) {
                applyOrganicWarpRecord(rec, node.organicWarp, this.phase);
              }
            }
          }
          this.controls.update();
          this.renderer.render(this.scene, this.camera);
          resolve();
        });
      });
    }

    this.state.autoRotate = wasAuto;
    this.lastTickTime = performance.now();
    if (!this.disposed) this.startOrRender();
    return computePerfSummary(times);
  }

  public getLastFrameMs(): number {
    return this.lastFrameMs;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelScheduled();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.controls.dispose();

    for (const node of this.liveNodes.values()) {
      this.disposeNode(node);
    }
    this.liveNodes.clear();

    // Defensive sweep of any remaining cached resources
    for (const entry of this.geoCache.values()) entry.value.dispose();
    this.geoCache.clear();
    for (const entry of this.matCache.values()) entry.value.dispose();
    this.matCache.clear();

    this.contactShadow.geometry.dispose();
    (this.contactShadow.material as THREE.Material).dispose();
    this.contactShadowTex.dispose();
    this.scene.environment = null;
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    if (this.bgTexture) this.bgTexture.dispose();
    if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }
    this.renderer.dispose();
    this.container.innerHTML = '';
  }
}

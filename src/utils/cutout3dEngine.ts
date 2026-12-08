import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { clamp } from './color';
import type { CutoutContourExtractionResult } from './cutoutContour';
import {
  type Cutout3DMaterialId,
  type Cutout3DParams,
  type MeshValidationStats,
  buildCutout3DGeometry,
  sanitizeCutout3DParams,
} from './cutout3dGeometry';
import { type WebGLCapabilitiesReport, detectWebGLSupport } from './liquidArt3dEngine';

export type { WebGLCapabilitiesReport };
export { detectWebGLSupport };

export interface Cutout3DMaterialSpec {
  id: Cutout3DMaterialId;
  color: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  ior: number;
  reflectivity: number;
  envMapIntensity: number;
  transparent: boolean;
  opacity: number;
  transmission: number;
  depthWrite: boolean;
  fresnelShader: boolean;
}

export interface Cutout3DEngineStats {
  triangles: number;
  vertices: number;
  drawCalls: number;
  geometries: number;
  textures: number;
  partCount: number;
  holeCount: number;
  steinerCount: number;
  watertight: boolean;
  openEdges: number;
  isSoftwareGl: boolean;
  dpr: number;
}

export function buildCutout3DMaterialSpec(
  rawParams: Partial<Cutout3DParams> | Cutout3DParams,
  options?: { transparentExport?: boolean; isSoftwareGl?: boolean },
): Cutout3DMaterialSpec {
  const params = sanitizeCutout3DParams(rawParams);
  const transparentExport = Boolean(options?.transparentExport);
  const isSoftwareGl = Boolean(options?.isSoftwareGl);

  switch (params.material) {
    case 'liquidGlass': {
      // Never use Three.js transmission FBO during transparent PNG export or software GL,
      // because transmission renders an opaque black internal buffer that destroys PNG alpha.
      void transparentExport;
      void isSoftwareGl;
      return {
        id: 'liquidGlass',
        color: params.color,
        metalness: 0.04,
        roughness: clamp(params.roughness, 0.02, 0.36),
        clearcoat: 1.0,
        clearcoatRoughness: clamp(params.roughness * 0.55, 0.02, 0.22),
        ior: 1.52,
        reflectivity: 1.0,
        envMapIntensity: clamp(params.envIntensity * 1.38, 0.6, 3.8),
        transparent: true,
        opacity: clamp(params.glassOpacity, 0.12, 0.92),
        transmission: 0,
        depthWrite: false,
        fresnelShader: true,
      };
    }

    case 'chrome':
      return {
        id: 'chrome',
        color: params.color,
        metalness: 0.99,
        roughness: clamp(params.roughness, 0.02, 0.22),
        clearcoat: 0.55,
        clearcoatRoughness: 0.04,
        ior: 1.5,
        reflectivity: 1.0,
        envMapIntensity: clamp(params.envIntensity * 1.3, 0.6, 3.6),
        transparent: false,
        opacity: 1,
        transmission: 0,
        depthWrite: true,
        fresnelShader: false,
      };

    case 'metal':
      return {
        id: 'metal',
        color: params.color,
        metalness: 0.88,
        roughness: clamp(params.roughness, 0.1, 0.72),
        clearcoat: 0.22,
        clearcoatRoughness: 0.18,
        ior: 1.48,
        reflectivity: 0.9,
        envMapIntensity: clamp(params.envIntensity * 1.12, 0.5, 3.2),
        transparent: false,
        opacity: 1,
        transmission: 0,
        depthWrite: true,
        fresnelShader: false,
      };

    case 'plastic':
    default:
      return {
        id: 'plastic',
        color: params.color,
        metalness: 0.04,
        roughness: clamp(params.roughness, 0.06, 0.78),
        clearcoat: 0.92,
        clearcoatRoughness: clamp(params.roughness * 0.45, 0.04, 0.28),
        ior: 1.49,
        reflectivity: 0.85,
        envMapIntensity: clamp(params.envIntensity, 0.45, 2.8),
        transparent: false,
        opacity: 1,
        transmission: 0,
        depthWrite: true,
        fresnelShader: false,
      };
  }
}

function buildBrushedMetalTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#c8c8c8';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed streaks (100% deterministic, zero randomness drift)
  for (let y = 0; y < size; y++) {
    const wave = Math.sin(y * 0.47) * 14 + Math.cos(y * 1.73) * 10 + Math.sin(y * 3.11) * 7;
    const lum = clamp(Math.round(196 + wave), 145, 245);
    ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
    ctx.fillRect(0, y, size, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

export function createCutout3DMaterial(
  rawParams: Partial<Cutout3DParams> | Cutout3DParams,
  options?: { transparentExport?: boolean; isSoftwareGl?: boolean },
): { material: THREE.MeshPhysicalMaterial; textures: THREE.Texture[]; spec: Cutout3DMaterialSpec } {
  const spec = buildCutout3DMaterialSpec(rawParams, options);
  const textures: THREE.Texture[] = [];

  const matColor =
    spec.id === 'liquidGlass'
      ? new THREE.Color(spec.color).multiplyScalar(0.32)
      : new THREE.Color(spec.color);

  const mat = new THREE.MeshPhysicalMaterial({
    color: matColor,
    metalness: spec.metalness,
    roughness: spec.roughness,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: spec.clearcoatRoughness,
    ior: spec.ior,
    reflectivity: spec.reflectivity,
    envMapIntensity: spec.envMapIntensity,
    transparent: spec.transparent,
    opacity: spec.opacity,
    transmission: spec.transmission,
    depthWrite: spec.depthWrite,
    side: spec.id === 'liquidGlass' ? THREE.FrontSide : THREE.FrontSide,
  });

  if (spec.id === 'metal') {
    const brushed = buildBrushedMetalTexture();
    if (brushed) {
      mat.roughnessMap = brushed;
      mat.bumpMap = brushed;
      mat.bumpScale = 0.008;
      textures.push(brushed);
    }
  }

  if (spec.fresnelShader) {
    const tintCol = new THREE.Color(spec.color);
    mat.customProgramCacheKey = () => 'cutout3d-liquid-glass-fresnel-v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uGlassTint = { value: tintCol };
      shader.fragmentShader =
        `uniform vec3 uGlassTint;\n` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          #include <opaque_fragment>
          float _vDotN = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
          float _fresnel = pow(1.0 - _vDotN, 2.35);
          float _specPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
          float _glossHighlight = smoothstep(0.62, 1.55, _specPeak);
          float _centerAlpha = diffuseColor.a * 0.62;
          float _glassAlpha = clamp(_centerAlpha + _fresnel * (0.52 + diffuseColor.a * 0.28) + _glossHighlight * 0.44, 0.08, 0.96);
          vec3 _glassRgb = outgoingLight * (0.72 + _glossHighlight * 0.55) + uGlassTint * (_fresnel * 0.48 + 0.14);
          gl_FragColor = vec4(_glassRgb, _glassAlpha);
          `,
        );
    };
    mat.needsUpdate = true;
  }

  return { material: mat, textures, spec };
}

// =============================================================================
// Offline Spherical Gaussian Studio Dome Environment (PMREM, zero external URLs)
// =============================================================================

const ENV_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ENV_FRAG = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;

    // Bright studio wrap so Liquid Glass and Chrome never show pitch-black patches
    vec3 ground = vec3(0.42, 0.47, 0.56);
    vec3 horizon = vec3(0.68, 0.74, 0.84);
    vec3 sky = vec3(0.86, 0.91, 0.99);

    vec3 col = mix(ground, horizon, smoothstep(-0.75, 0.05, y));
    col = mix(col, sky, smoothstep(-0.05, 0.82, y));

    // Subtle crisp horizon studio band for clean chrome/glass horizon reflection
    float band = exp(-pow((y + 0.08) * 5.2, 2.0));
    col *= (1.0 - 0.16 * band);

    // Three bright studio softboxes
    vec3 keyDir = normalize(vec3(0.58, 0.66, 0.48));
    vec3 fillDir = normalize(vec3(-0.72, 0.38, 0.58));
    vec3 rimDir = normalize(vec3(0.15, 0.72, -0.68));
    vec3 lowBounce = normalize(vec3(0.0, -0.82, 0.56));

    float k = max(dot(d, keyDir), 0.0);
    float f = max(dot(d, fillDir), 0.0);
    float r = max(dot(d, rimDir), 0.0);
    float b = max(dot(d, lowBounce), 0.0);

    col += vec3(1.0, 0.99, 0.96) * (pow(k, 14.0) * 1.45 + pow(k, 3.2) * 0.35);
    col += vec3(0.76, 0.88, 1.0) * (pow(f, 10.0) * 0.95 + pow(f, 2.8) * 0.28);
    col += vec3(0.92, 0.96, 1.0) * (pow(r, 12.0) * 1.05);
    col += vec3(0.84, 0.90, 0.98) * (pow(b, 5.0) * 0.42);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildCutoutStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(20, 48, 32);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    vertexShader: ENV_VERT,
    fragmentShader: ENV_FRAG,
  });

  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  const rt = pmrem.fromScene(envScene, 0.04);
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return rt.texture;
}

// =============================================================================
// Single-Context Cutout3DEngine
// =============================================================================

export class Cutout3DEngine {
  public readonly capabilities: WebGLCapabilitiesReport;
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly envTexture: THREE.Texture;
  private readonly objectGroup: THREE.Group;

  private mesh: THREE.Mesh | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private material: THREE.MeshPhysicalMaterial | null = null;
  private materialTextures: THREE.Texture[] = [];

  private currentParams: Cutout3DParams;
  private lastStats: MeshValidationStats | null = null;
  private lastPartCount = 0;
  private lastHoleCount = 0;
  private lastSteinerCount = 0;

  private resizeObserver: ResizeObserver | null = null;
  private rafId: number | null = null;
  private renderPending = false;
  private disposed = false;
  private syncingView = false;
  private width = 360;
  private height = 360;
  private dpr = 1;

  private onViewChanged?: (rotX: number, rotY: number, zoom: number) => void;
  private onContextLostCb?: () => void;

  constructor(
    container: HTMLElement,
    initialParams: Cutout3DParams,
    callbacks?: {
      onViewChanged?: (rotX: number, rotY: number, zoom: number) => void;
      onContextLost?: () => void;
    },
  ) {
    this.container = container;
    this.currentParams = sanitizeCutout3DParams(initialParams);
    this.onViewChanged = callbacks?.onViewChanged;
    this.onContextLostCb = callbacks?.onContextLost;

    this.capabilities = detectWebGLSupport();
    if (!this.capabilities.supported) {
      throw new Error('WebGL недоступен на этом устройстве');
    }

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !this.capabilities.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      premultipliedAlpha: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setClearColor(0x000000, 0);

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('data-testid', 'cutout3d-webgl-canvas');
    this.container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();
    this.scene.background = null;

    this.envTexture = buildCutoutStudioEnvMap(this.renderer);
    this.scene.environment = this.envTexture;

    // 3-Point Studio Lighting matching Cover Studio tone
    const hemi = new THREE.HemisphereLight(0xf3f7ff, 0x8ea0b8, 0.85);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffaf2, 1.85);
    key.position.set(3.2, 4.1, 4.4);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xcbe2ff, 1.05);
    fill.position.set(-4.0, 1.5, 3.0);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 1.25);
    rim.position.set(0.4, 3.5, -4.2);
    this.scene.add(rim);

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    this.objectGroup = new THREE.Group();
    this.scene.add(this.objectGroup);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = !this.capabilities.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 7.2;
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(22);
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(158);
    this.controls.addEventListener('change', this.handleControlsChange);

    this.applyCameraAndRoll(this.currentParams);
    this.handleResize();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLostCb?.();
  };

  private handleContextRestored = () => {
    if (this.disposed) return;
    this.requestRender();
  };

  private handleControlsChange = () => {
    if (this.disposed) return;
    this.requestRender();
    if (this.syncingView || !this.onViewChanged) return;

    const pos = this.camera.position;
    const dist = pos.length();
    if (dist < 1e-4) return;
    const rotY = THREE.MathUtils.radToDeg(Math.atan2(pos.x, pos.z));
    const rotX = THREE.MathUtils.radToDeg(Math.asin(clamp(pos.y / dist, -0.95, 0.95)));
    const zoom = clamp(3.9 / dist, 0.55, 1.9);
    this.currentParams.rotX = Math.round(clamp(rotX, -65, 65));
    this.currentParams.rotY = Math.round(clamp(rotY, -65, 65));
    this.currentParams.zoom = Math.round(zoom * 100) / 100;
    this.onViewChanged(this.currentParams.rotX, this.currentParams.rotY, this.currentParams.zoom);
  };

  private handleResize() {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width || 360));
    const h = Math.max(120, Math.round(rect.height || 360));
    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const dpr = this.capabilities.isSoftwareGl ? 1 : Math.min(deviceDpr, 2);

    this.width = w;
    this.height = h;
    this.dpr = dpr;

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  public applyCameraAndRoll(params: Cutout3DParams): void {
    const clean = sanitizeCutout3DParams(params);
    this.syncingView = true;
    const dist = 3.9 / clean.zoom;
    const rx = THREE.MathUtils.degToRad(clean.rotX);
    const ry = THREE.MathUtils.degToRad(clean.rotY);

    const cosX = Math.cos(rx);
    this.camera.position.set(
      dist * cosX * Math.sin(ry),
      dist * Math.sin(rx),
      dist * cosX * Math.cos(ry),
    );
    this.camera.lookAt(0, 0, 0);
    this.controls.target.set(0, 0, 0);
    this.controls.update();

    this.objectGroup.rotation.set(0, 0, THREE.MathUtils.degToRad(-clean.rotZ));
    this.syncingView = false;
    this.requestRender();
  }

  public setMeshAndParams(
    contour: CutoutContourExtractionResult,
    rawParams: Cutout3DParams,
    options?: { rebuildGeometry?: boolean; syncView?: boolean },
  ): { ok: boolean; error?: string; stats: Cutout3DEngineStats } {
    const params = sanitizeCutout3DParams(rawParams);
    this.currentParams = params;

    const needsGeo = options?.rebuildGeometry !== false || !this.geometry;
    let buildError: string | undefined;

    if (needsGeo) {
      const built = buildCutout3DGeometry(contour, params);
      if (!built.geometry || built.error) {
        buildError = built.error || 'Не удалось построить 3D-сетку.';
        return { ok: false, error: buildError, stats: this.getStats() };
      }

      if (this.geometry) {
        this.geometry.dispose();
        this.geometry = null;
      }
      this.geometry = built.geometry;
      this.lastStats = built.stats;
      this.lastPartCount = built.partCount;
      this.lastHoleCount = built.holeCount;
      this.lastSteinerCount = built.steinerCount;

      if (!this.mesh) {
        this.ensureMaterial(params);
        this.mesh = new THREE.Mesh(this.geometry, this.material!);
        this.objectGroup.add(this.mesh);
      } else {
        this.mesh.geometry = this.geometry;
      }
    }

    this.ensureMaterial(params);
    if (options?.syncView) {
      this.applyCameraAndRoll(params);
    } else {
      this.objectGroup.rotation.set(0, 0, THREE.MathUtils.degToRad(-params.rotZ));
      this.requestRender();
    }

    return { ok: true, stats: this.getStats() };
  }

  private ensureMaterial(params: Cutout3DParams): void {
    this.disposeMaterial();
    const created = createCutout3DMaterial(params, {
      transparentExport: false,
      isSoftwareGl: this.capabilities.isSoftwareGl,
    });
    this.material = created.material;
    this.materialTextures = created.textures;
    if (this.mesh) {
      this.mesh.material = this.material;
    }
  }

  private disposeMaterial(): void {
    if (this.material) {
      this.material.dispose();
      this.material = null;
    }
    for (const tex of this.materialTextures) {
      tex.dispose();
    }
    this.materialTextures = [];
  }

  public requestRender(): void {
    if (this.disposed || this.renderPending) return;
    this.renderPending = true;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.renderPending = false;
      if (this.disposed) return;
      if (this.controls.enableDamping) {
        const moved = this.controls.update();
        if (moved) this.requestRender();
      }
      this.renderNow();
    });
  }

  private renderNow(): void {
    if (this.disposed) return;
    this.scene.background = null;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Reuses the EXACT SAME single WebGLRenderer to render a high-resolution transparent PNG.
   * For Liquid Glass, forces transparentExport Fresnel shader (transmission === 0) so
   * background alpha stays 0 and interior glass never turns black.
   */
  public exportTransparentPng(targetSize = 512): {
    dataUrl: string;
    width: number;
    height: number;
    stats: Cutout3DEngineStats;
  } {
    if (this.disposed || !this.mesh || !this.geometry) {
      throw new Error('3D-модель не готова для экспорта');
    }

    const outSize = clamp(Math.round(targetSize), 128, 1024);
    const maxAllowed = Math.min(1024, this.capabilities.maxTextureSize || 1024);
    const renderSize = this.capabilities.isSoftwareGl
      ? Math.min(maxAllowed, outSize)
      : Math.min(maxAllowed, outSize * 2);

    const prevW = this.width;
    const prevH = this.height;
    const prevDpr = this.dpr;
    const prevAspect = this.camera.aspect;
    const prevMat = this.mesh.material;

    const exportBundle = createCutout3DMaterial(this.currentParams, {
      transparentExport: true,
      isSoftwareGl: this.capabilities.isSoftwareGl,
    });

    try {
      this.mesh.material = exportBundle.material;
      this.camera.aspect = 1;
      this.camera.updateProjectionMatrix();

      this.renderer.setPixelRatio(1);
      this.renderer.setSize(renderSize, renderSize, false);
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, this.camera);

      const canvas2d = document.createElement('canvas');
      canvas2d.width = outSize;
      canvas2d.height = outSize;
      let dataUrl = '';
      try {
        const ctx = canvas2d.getContext('2d');
        if (!ctx) throw new Error('2D Canvas недоступен для экспорта PNG');

        ctx.clearRect(0, 0, outSize, outSize);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(this.renderer.domElement, 0, 0, outSize, outSize);

        dataUrl = canvas2d.toDataURL('image/png');
      } finally {
        canvas2d.width = 0;
        canvas2d.height = 0;
      }
      return {
        dataUrl,
        width: outSize,
        height: outSize,
        stats: this.getStats(),
      };
    } finally {
      this.mesh.material = prevMat;
      exportBundle.material.dispose();
      for (const tex of exportBundle.textures) tex.dispose();

      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(prevDpr);
      this.renderer.setSize(prevW, prevH, false);
      this.renderNow();
    }
  }

  public getStats(): Cutout3DEngineStats {
    const info = this.renderer.info;
    return {
      triangles: this.lastStats?.triangleCount ?? info.render.triangles,
      vertices: this.lastStats?.vertexCount ?? 0,
      drawCalls: info.render.calls,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      partCount: this.lastPartCount,
      holeCount: this.lastHoleCount,
      steinerCount: this.lastSteinerCount,
      watertight: this.lastStats?.watertight ?? false,
      openEdges: this.lastStats?.openEdges ?? 0,
      isSoftwareGl: this.capabilities.isSoftwareGl,
      dpr: this.dpr,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.removeEventListener('change', this.handleControlsChange);
    this.controls.dispose();

    if (this.mesh) {
      this.objectGroup.remove(this.mesh);
      this.mesh = null;
    }
    if (this.geometry) {
      this.geometry.dispose();
      this.geometry = null;
    }
    this.disposeMaterial();
    this.scene.environment = null;
    this.envTexture.dispose();

    try {
      this.renderer.dispose();
      const gl = this.renderer.getContext();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // ignore teardown errors
    }
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}

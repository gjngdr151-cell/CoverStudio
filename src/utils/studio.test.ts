import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adjustHexColor,
  chooseTextTone,
  clamp,
  extractPaletteFromPixels,
  hexToRgb,
  rgbToHex,
} from './color';
import {
  applyDuotoneToBuffer,
  applyFilmGrainStrip,
  buildAnalogFilmPlan,
  computeGrainRefDims,
  computeLiquidGlassEdgeMaskAlpha,
  GRAIN_REF_WIDTH,
  LIQUID_GLASS_EXPORT_MAX_PIXELS,
  LIQUID_GLASS_PREVIEW_MAX_WIDTH,
  resolveFilmTextureSeed,
  resolveLiquidGlassDims,
} from './coverRenderer';
import {
  COVER_STUDIO_WAVE_SVG_PATH,
  COVER_STUDIO_WAVE_VIEWBOX,
  drawCoverStudioWave,
} from './coverWaveLogo';
import {
  applyBrushStroke,
  autoCutout,
  findAlphaBounds,
  floodOrGlobalCutout,
  invertMask,
  manualBgCutout,
  removeSmallSpecks,
  smoothCutoutAlphaEdges,
  getCutoutBrushRadius,
} from './cutout';
import { runCutoutTask } from './cutoutWorker';
import {
  DEFAULT_DOCK_BAR_STYLE,
  DEFAULT_DOCK_ICON_STYLE,
  DEFAULT_DOCK_SETTINGS,
  DOCK_BLUR_PRESET,
  DOCK_CANVAS_H,
  DOCK_CANVAS_W,
  DOCK_ICON_SHAPE_OPTIONS,
  DOCK_ICON_SIZE,
  DOCK_LIQUID_PRESET,
  DOCK_PANEL_GROUPS,
  DOCK_PANEL_PRESETS,
  DOCK_WALLPAPER_PRESETS,
  buildHarmonizedDockSettings,
  renderDockIconCanvas,
  capsuleRadiusToIconShape,
  computeDockGlassVars,
  getDockExportFilename,
  getDockIconRadius,
  iconShapeToCapsuleRadius,
  sanitizeDockSettings,
  syncBarPatchToDockSettings,
  syncIconPatchToDockSettings,
} from './dockRenderer';
import {
  DEFAULT_ICON_SETTINGS,
  ICON_PLATE_PRESETS,
  ICON_SHAPE_OPTIONS,
  applyOverlayRelief,
  clampIconSize,
  computeIconFit,
  formatIconFilename,
  getIconShapeClipPath,
} from './iconRenderer';
import { buildIconGeometrySvgPath } from './iconGeometry';
import {
  DEFAULT_COVER_SETTINGS,
  DEFAULT_PHOTO_ADJUSTMENTS,
  LIVE_GRADIENT_PRESETS,
  applyBackgroundPatchToSettings,
  applyPhotoPatch,
  cloneCoverOverrides,
  decodePresetCode,
  encodePresetCode,
  extractFavoriteBackgroundPatch,
  getCoverLiveGradientLabel,
  getPhotoColorMode,
  mergeSettings,
  photoColorModePatch,
  reconcileClassicReferenceOverride,
  resolveInspectorLiveGradient,
  sanitizePhotoAdjustments,
  sanitizeSettings,
  stripBackgroundOverrides,
  stripOverrideKeys,
} from './presets';
import {
  DOCK_ASSETS_STORE_NAME,
  ICON_ASSETS_STORE_NAME,
  ICON_PROJECTS_STORE_NAME,
  ICON_STYLES_STORE_NAME,
  MAX_COVERS,
  STUDIO_DB_VERSION,
  WORKSPACE_STORE_NAME,
  applyStudioDbUpgrade,
  canAddCover,
  createCoalescedSaveRunner,
  getRemainingCoverSlots,
  hydrateProjectPayload,
  loadWorkspaceFromIndexedDb,
  isQuotaExceededError,
  planCoverPhotoAddition,
  selectDownscaleMime,
} from './storage';
import {
  getCachedLiveThumb,
  MOBILE_NAV_BAR,
  MODAL_OVERLAY,
  SIDEBAR_ASIDE,
} from './uiConstants';
import {
  buildZipBytes,
  crc32,
  createZipBlob,
  dataUrlToBytes,
  sanitizeFilename,
  triggerBlobDownload,
  triggerDataUrlDownload,
} from './zip';
import {
  CANVAS_GESTURE_DEADZONE_PX,
  type CanvasGestureSnapshot,
  TOUCH_SCROLL_DELTA_TOLERANCE_PX,
  TOUCH_TAP_MAX_DIST_PX,
  TOUCH_TAP_MAX_DURATION_MS,
  collectRevocableBlobUrls,
  exceedsDragDeadzone,
  exceedsPinchDeadzone,
  hasCanvasGestureChanged,
  hasScrollOffsetsMoved,
  hasUncommittedCoverText,
  isDeliberateTouchTap,
  isTouchOrPenPointerType,
  shouldSuppressCardClickAfterScroll,
  shouldTreatCanvasTouchAsScrollBrowse,
} from './coverHistoryHelpers';

test('color helpers clamp, parse, adjust, and pick contrast tone', () => {
  assert.equal(clamp(150, 0, 100), 100);
  assert.equal(clamp(-5, 0, 100), 0);
  assert.deepEqual(hexToRgb('#ff8000'), { r: 255, g: 128, b: 0 });
  assert.equal(rgbToHex(255, 128, 0), '#ff8000');
  assert.equal(adjustHexColor('#000000', 20), '#141414');
  assert.equal(chooseTextTone(new Uint8ClampedArray([250, 250, 250])), 'dark');
  assert.equal(chooseTextTone(new Uint8ClampedArray([15, 18, 22])), 'light');

  const pixels = new Uint8ClampedArray([
    240, 40, 60, 255,
    235, 45, 65, 255,
    30, 80, 220, 255,
    25, 200, 120, 255,
  ]);
  const pal = extractPaletteFromPixels(pixels);
  assert.equal(pal.length, 3);
  assert.ok(pal.every((hex) => /^#[0-9a-f]{6}$/i.test(hex)));
});

test('presets encode/decode round-trip and sanitize bounds', () => {
  const dirty = {
    fontScale: 999,
    textOffsetX: -500,
    shapeMode: 'invalid',
    referenceGradient: { style: 'ember', colors: ['#112233', 'bad', '#445566'], softness: 10 },
  };
  const clean = sanitizeSettings(dirty);
  assert.equal(clean.fontScale, 140);
  assert.equal(clean.textOffsetX, -220);
  assert.equal(clean.shapeMode, DEFAULT_COVER_SETTINGS.shapeMode);
  assert.equal(clean.referenceGradient.style, 'ember');
  assert.equal(clean.referenceGradient.softness, 20);
  assert.equal(clean.referenceGradient.colors[0], '#112233');

  const code = encodePresetCode(clean);
  const decoded = decodePresetCode(code);
  assert.ok(decoded);
  assert.equal(decoded?.fontScale, 140);
  assert.equal(decodePresetCode('not-valid-base64!!!'), null);

  const merged = mergeSettings(clean, { textAlpha: 77 });
  assert.equal(merged.textAlpha, 77);
  assert.equal(merged.fontScale, 140);
});

test('photo color modes are mutually exclusive and normalize legacy presets', () => {
  assert.equal(getPhotoColorMode({ grayscale: false, duotone: false }), 'color');
  assert.equal(getPhotoColorMode({ grayscale: true, duotone: false }), 'grayscale');
  assert.equal(getPhotoColorMode({ grayscale: false, duotone: true }), 'duotone');
  assert.equal(getPhotoColorMode({ grayscale: true, duotone: true }), 'duotone');

  assert.deepEqual(photoColorModePatch('color'), { grayscale: false, duotone: false });
  assert.deepEqual(photoColorModePatch('grayscale'), { grayscale: true, duotone: false });
  assert.deepEqual(photoColorModePatch('duotone'), { grayscale: false, duotone: true });

  const bw = applyPhotoPatch(DEFAULT_PHOTO_ADJUSTMENTS, { grayscale: true });
  assert.equal(bw.grayscale, true);
  assert.equal(bw.duotone, false);

  const duo = applyPhotoPatch(bw, { duotone: true });
  assert.equal(duo.grayscale, false);
  assert.equal(duo.duotone, true);

  const backToBw = applyPhotoPatch(duo, { grayscale: true });
  assert.equal(backToBw.grayscale, true);
  assert.equal(backToBw.duotone, false);

  // Legacy saved project/preset with both grayscale and duotone enabled
  const legacyPhoto = sanitizePhotoAdjustments({ grayscale: true, duotone: true, saturation: 135 });
  assert.equal(legacyPhoto.grayscale, false);
  assert.equal(legacyPhoto.duotone, true);
  assert.equal(legacyPhoto.saturation, 135);

  const legacySettings = sanitizeSettings({ photo: { grayscale: true, duotone: true } });
  assert.equal(legacySettings.photo.grayscale, false);
  assert.equal(legacySettings.photo.duotone, true);

  const roundTrip = decodePresetCode(encodePresetCode(legacySettings));
  assert.ok(roundTrip);
  assert.equal(roundTrip?.photo.grayscale, false);
  assert.equal(roundTrip?.photo.duotone, true);
});

test('analog film texture plan is deterministic, subtle, and preserves film preset compatibility', () => {
  const s1 = resolveFilmTextureSeed('cover-abc', 12345);
  const s2 = resolveFilmTextureSeed('cover-abc', 99999);
  const s3 = resolveFilmTextureSeed('cover-xyz', 12345);
  const sFallback = resolveFilmTextureSeed('', 424242);
  assert.equal(s1, s2); // stable per cover id regardless of classicSeed changes
  assert.notEqual(s1, s3); // distinct covers get distinct film frames
  assert.ok(sFallback > 0);

  const planA = buildAnalogFilmPlan(s1);
  const planB = buildAnalogFilmPlan(s1);
  const planC = buildAnalogFilmPlan(s3);
  assert.deepEqual(planA, planB);
  assert.notDeepEqual(planA.scratches, planC.scratches);

  const verts = planA.scratches.filter((x) => x.kind === 'vertical');
  const diags = planA.scratches.filter((x) => x.kind === 'diagonal');
  assert.ok(verts.length >= 4 && diags.length >= 3);
  assert.ok(planA.scratches.every((x) => x.alpha > 0 && x.alpha <= 0.22));
  assert.ok(planA.dust.length >= 30 && planA.dust.length <= 55); // sparse vs dust's 160
  assert.ok(planA.dust.some((d) => !d.dark) && planA.dust.some((d) => d.dark));
  assert.ok(planA.scuffs.length >= 8 && planA.patches.length >= 5);
  assert.ok(planA.fibers.length >= 3);
  assert.ok(planA.leaks.every((l) => l.alpha <= 0.08));
  assert.ok(planA.vignetteEdgeAlpha >= 0.2 && planA.vignetteEdgeAlpha <= 0.3);

  // Legacy preset/project with textureMode: 'film' remains valid
  const sanitized = sanitizeSettings({ textureMode: 'film', grainAmount: 18 });
  assert.equal(sanitized.textureMode, 'film');
  assert.equal(sanitized.grainAmount, 18);
  const decoded = decodePresetCode(encodePresetCode(sanitized));
  assert.equal(decoded?.textureMode, 'film');
});

test('zip builder writes valid UTF-8 headers, DOS timestamp, and handles Cyrillic filenames cleanly', () => {
  const fixedDate = new Date(2026, 11, 7, 14, 30, 22); // 2026-12-07 14:30:22
  const cyrillicName = '01_Мой_Альбом_2026_Трек_№1.png';
  const sampleData = new TextEncoder().encode('PNG_MOCK_DATA');

  const bytes = buildZipBytes(
    [
      { name: cyrillicName, data: sampleData },
      { name: '02_Cover_DreamPop.jpg', data: new Uint8Array([1, 2, 3, 4]) },
    ],
    fixedDate
  );

  // Local header signature PK\x03\x04
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  const lv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Flags at byte 6: bit 11 (2048 / 0x0800) for UTF-8
  const flags = lv.getUint16(6, true);
  assert.equal(flags & 2048, 2048);

  // Compression at byte 8: 0 (store)
  assert.equal(lv.getUint16(8, true), 0);

  // DOS time and date at bytes 10 and 12 must be non-zero and match 2026-12-07
  const timeVal = lv.getUint16(10, true);
  const dateVal = lv.getUint16(12, true);
  assert.ok(timeVal > 0);
  assert.ok(dateVal > 0);
  const year = ((dateVal >> 9) & 0x7f) + 1980;
  const month = (dateVal >> 5) & 0x0f;
  const day = dateVal & 0x1f;
  assert.equal(year, 2026);
  assert.equal(month, 12);
  assert.equal(day, 7);

  // Filename length at byte 26
  const nameLen = lv.getUint16(26, true);
  const extractedName = new TextDecoder().decode(bytes.subarray(30, 30 + nameLen));
  assert.equal(extractedName, cyrillicName);

  // End of central directory PK\x05\x06 near end
  const eocdOffset = bytes.length - 22;
  assert.equal(bytes[eocdOffset], 0x50);
  assert.equal(bytes[eocdOffset + 1], 0x4b);
  assert.equal(bytes[eocdOffset + 2], 0x05);
  assert.equal(bytes[eocdOffset + 3], 0x06);

  // Verify central directory entry attributes & counts
  const totalEntries = lv.getUint16(eocdOffset + 8, true);
  assert.equal(totalEntries, 2);
});

test('sanitizeFilename preserves Cyrillic letters, numbers, and cleans dangerous characters', () => {
  // Russian text with spaces, punctuation and numbers
  assert.equal(
    sanitizeFilename('Мой новый альбом 2026: часть 1 / трек №1'),
    'Мой_новый_альбом_2026_часть_1_трек_№1'
  );
  assert.equal(
    sanitizeFilename('Cover Studio — «Золотая коллекция»'),
    'Cover_Studio_—_«Золотая_коллекция»'
  );

  // Control characters and forbidden filesystem symbols
  assert.equal(sanitizeFilename('Bad*Name?With:Forbidden<Chars>|And/Slashes\\'), 'Bad_Name_With_Forbidden_Chars_And_Slashes');
  assert.equal(sanitizeFilename('Ctrl\x00Chars\x1fTest'), 'Ctrl_Chars_Test');

  // Trimming leading/trailing dots and underscores
  assert.equal(sanitizeFilename('___...Cover_Name...___'), 'Cover_Name');

  // Blank / empty input falls back to default
  assert.equal(sanitizeFilename('   '), 'cover');
  assert.equal(sanitizeFilename(''), 'cover');
  assert.equal(sanitizeFilename('   ', 'my_fallback'), 'my_fallback');

  // Max length clipping at 70 characters without corruption
  const longName = 'Очень_длинное_название_обложки_которое_должно_быть_аккуратно_обрезано_до_лимита_символов';
  const sanitizedLong = sanitizeFilename(longName);
  assert.ok(sanitizedLong.length <= 70);
  assert.ok(/[А-Яа-яЁё]/.test(sanitizedLong));
});

test('cutout auto-removal, invert, brush, and alpha bounds work cleanly', () => {
  // 8x8 image: white background ring, dark red 4x4 center square
  const w = 8;
  const h = 8;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const inside = x >= 2 && x <= 5 && y >= 2 && y <= 5;
      rgba[p] = inside ? 160 : 255;
      rgba[p + 1] = inside ? 20 : 255;
      rgba[p + 2] = inside ? 30 : 255;
      rgba[p + 3] = 255;
    }
  }
  const { mask } = autoCutout(rgba, w, h, {
    tolerance: 25,
    feather: 0,
    globalMode: false,
    removeSpecks: false,
  });
  assert.equal(mask[0], 0); // top-left corner removed
  assert.equal(mask[3 * w + 3], 255); // center object kept

  const bounds = findAlphaBounds(mask, w, h, 10, 0);
  assert.deepEqual(bounds, { x: 2, y: 2, width: 4, height: 4 });

  const inverted = invertMask(rgba, mask);
  assert.equal(inverted[0], 255);
  assert.equal(inverted[3 * w + 3], 0);

  applyBrushStroke(rgba, mask, w, h, 3, 3, 3, 3, 1, 'erase');
  assert.equal(mask[3 * w + 3], 0);
});


test('cutout speck cleanup removes tiny islands and thin slivers without mutating its input', () => {
  const w = 64;
  const h = 64;
  const mask = new Uint8ClampedArray(w * h);

  // Main subject.
  for (let y = 2; y < 22; y++) {
    for (let x = 2; x < 22; x++) mask[y * w + x] = 255;
  }
  // A meaningful secondary component remains intact.
  for (let y = 30; y < 33; y++) {
    for (let x = 30; x < 33; x++) mask[y * w + x] = 255;
  }
  // A tiny detached island and a one-pixel-wide detached line are removed.
  for (let y = 40; y < 42; y++) {
    for (let x = 40; x < 42; x++) mask[y * w + x] = 255;
  }
  for (let x = 4; x < 26; x++) mask[54 * w + x] = 255;

  const cleaned = removeSmallSpecks(mask, w, h);
  assert.equal(cleaned[10 * w + 10], 255);
  assert.equal(cleaned[31 * w + 31], 255);
  assert.equal(cleaned[40 * w + 40], 0);
  assert.equal(cleaned[54 * w + 10], 0);
  assert.equal(mask[40 * w + 40], 255);
});

test('cutout worker client matches synchronous mask output and preserves source buffers', async () => {
  const w = 12;
  const h = 12;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = i % w < 6 ? 255 : 24;
    rgba[i * 4 + 1] = i % w < 6 ? 255 : 32;
    rgba[i * 4 + 2] = i % w < 6 ? 255 : 48;
    rgba[i * 4 + 3] = 255;
  }
  const originalRgba = new Uint8ClampedArray(rgba);
  const alpha = new Uint8ClampedArray(w * h).fill(255);
  const options = { tolerance: 32, feather: 8, globalMode: true, removeSpecks: true };

  const autoExpected = autoCutout(rgba, w, h, options);
  const autoActual = await runCutoutTask({ type: 'auto', rgba, w, h, options });
  assert.deepEqual(autoActual.mask, autoExpected.mask);
  assert.deepEqual(autoActual.palette, autoExpected.palette);

  const manualExpected = manualBgCutout(rgba, w, h, 'white', 32, 8, true);
  const manualActual = await runCutoutTask({
    type: 'manual', rgba, w, h, preset: 'white', tolerance: 32, feather: 8, globalMode: true,
  });
  assert.deepEqual(manualActual.mask, manualExpected);

  const floodOptions = { tolerance: 32, feather: 8, globalMode: false, gradientStep: 8 };
  const floodExpected = floodOrGlobalCutout(
    rgba, alpha, w, h, [[0, 0]], { r: 255, g: 255, b: 255 }, floodOptions
  );
  const floodActual = await runCutoutTask({
    type: 'flood', rgba, mask: alpha, w, h, seeds: [[0, 0]],
    targetColor: { r: 255, g: 255, b: 255 }, options: floodOptions,
  });
  assert.deepEqual(floodActual.mask, floodExpected);
  assert.deepEqual(rgba, originalRgba);
  assert.equal(alpha.length, w * h);
});

test('cutout edge smoothing softens only partial alpha and preserves RGB', () => {
  const w = 5;
  const h = 5;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 120;
    rgba[i * 4 + 1] = 80;
    rgba[i * 4 + 2] = 40;
    rgba[i * 4 + 3] = 255;
  }
  rgba[(2 * w + 2) * 4 + 3] = 128;

  const result = smoothCutoutAlphaEdges(rgba, w, h, 0.5);
  const center = (2 * w + 2) * 4;
  assert.ok(result[center + 3] > 128);
  assert.ok(result[center + 3] < 255);
  assert.equal(result[center], 120);
  assert.equal(result[center + 1], 80);
  assert.equal(result[center + 2], 40);
  assert.equal(result[3], 255);
  assert.equal(smoothCutoutAlphaEdges(rgba, w, h, 0)[center + 3], 128);
});

test('cutout brush size is a true working-image diameter in pixels', () => {
  assert.equal(getCutoutBrushRadius(4), 2);
  assert.equal(getCutoutBrushRadius(22), 11);
  assert.equal(getCutoutBrushRadius(64), 32);
  assert.equal(getCutoutBrushRadius(0), 1);
});

test('cutout edge smoothing antialiases hard opaque boundaries without adding alpha outside the object', () => {
  const w = 5;
  const h = 5;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      rgba[p] = 90;
      rgba[p + 1] = 140;
      rgba[p + 2] = 210;
      rgba[p + 3] = x < 2 ? 255 : 0;
    }
  }

  const result = smoothCutoutAlphaEdges(rgba, w, h, 1);
  const boundary = (2 * w + 1) * 4;
  const outside = (2 * w + 2) * 4;
  const interior = (2 * w) * 4;

  assert.ok(result[boundary + 3] > 0 && result[boundary + 3] < 255, 'hard opaque edge pixel should become antialiased');
  assert.equal(result[outside + 3], 0, 'transparent exterior must remain transparent');
  assert.equal(result[interior + 3], 255, 'flat opaque interior must remain fully opaque');
  assert.equal(result[boundary], 90, 'RGB detail must remain untouched');
  assert.equal(result[boundary + 1], 140);
  assert.equal(result[boundary + 2], 210);
});

test('iconRenderer clamps sizes, fits bounds, and applies relief safely', () => {
  assert.equal(clampIconSize(100), 192);
  assert.equal(clampIconSize(999), 500);
  assert.equal(formatIconFilename('My Icon!', 256), 'My_Icon!_256x256.png');

  const w = 16;
  const h = 16;
  const alpha = new Uint8ClampedArray(w * h);
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 4; y < 12; y++) {
    for (let x = 4; x < 12; x++) {
      alpha[y * w + x] = 255;
      const p = (y * w + x) * 4;
      rgba[p] = 80;
      rgba[p + 1] = 150;
      rgba[p + 2] = 240;
      rgba[p + 3] = 255;
    }
  }
  const fit = computeIconFit(alpha, w, h, 'squircle', 'auto');
  assert.ok(fit.overlayScale > 15 && fit.overlayScale <= 250);
  assert.equal(fit.overlayX, 0);
  assert.equal(fit.overlayY, 0);

  const shaded = applyOverlayRelief(rgba, w, h, {
    style: 'bevel',
    depth: 70,
    gloss: 80,
    lightAngle: 315,
  });
  assert.equal(shaded.length, rgba.length);
  assert.equal(shaded[0], 0); // transparent pixel untouched
  assert.equal(shaded[(6 * w + 6) * 4 + 3], 255); // opaque pixel remains opaque
});

test('dockRenderer sanitizes settings, computes CSS optical vars, and export names', () => {
  const sanitized = sanitizeDockSettings({
    mode: 'blur',
    density: 250,
    blur: -10,
    colorHex: 'not-hex',
    highlight: 50,
    bgPreset: 'unknown',
  });
  assert.equal(sanitized.mode, 'blur');
  assert.equal(sanitized.density, 100);
  assert.equal(sanitized.blur, 0);
  assert.equal(sanitized.colorHex, DEFAULT_DOCK_SETTINGS.colorHex);
  assert.equal(sanitized.bgPreset, DEFAULT_DOCK_SETTINGS.bgPreset);

  const liquidVars = computeDockGlassVars({ ...DEFAULT_DOCK_SETTINGS, ...DOCK_LIQUID_PRESET });
  assert.equal(liquidVars['--glass-saturate'], '185%');
  assert.equal(liquidVars['--glass-blur'], '2px');

  const blurVars = computeDockGlassVars({ ...DEFAULT_DOCK_SETTINGS, ...DOCK_BLUR_PRESET });
  assert.equal(blurVars['--glass-saturate'], '140%');
  assert.equal('--chroma-alpha' in blurVars, false);

  assert.equal(sanitized.iconSize, DOCK_ICON_SIZE);
  assert.equal(sanitized.borderWidth, DEFAULT_DOCK_SETTINGS.borderWidth);
  assert.equal(DOCK_LIQUID_PRESET.borderWidth, 2);
  assert.equal(DOCK_BLUR_PRESET.borderWidth, 1.5);

  assert.equal(sanitizeDockSettings({ iconSize: 100 }).iconSize, 192);
  assert.equal(sanitizeDockSettings({ iconSize: 888 }).iconSize, 500);
  assert.equal(sanitizeDockSettings({ iconSize: 384 }).iconSize, 384);
  assert.equal(sanitizeDockSettings({ borderWidth: -3 }).borderWidth, 0);
  assert.equal(sanitizeDockSettings({ borderWidth: 25 }).borderWidth, 8);
  assert.equal(sanitizeDockSettings({ borderWidth: 3.3 }).borderWidth, 3.5);
  assert.equal(getDockIconRadius(192), 47);
  assert.equal(getDockIconRadius(500), 122);

  assert.equal(DEFAULT_DOCK_SETTINGS.bgPreset, 'auto');
  assert.deepEqual(
    DOCK_WALLPAPER_PRESETS.map((preset) => preset.id),
    ['auto', 'black', 'white']
  );
  assert.equal(DOCK_WALLPAPER_PRESETS[0].label, 'Авто');
  assert.match(DOCK_WALLPAPER_PRESETS[0].backgroundCss, /linear-gradient/);
  assert.equal(DOCK_WALLPAPER_PRESETS[1].label, 'Чёрный');
  assert.equal(DOCK_WALLPAPER_PRESETS[2].label, 'Белый');
  assert.equal(DOCK_WALLPAPER_PRESETS[2].backgroundCss, '#ffffff');

  for (const id of ['auto', 'black', 'white', 'custom'] as const) {
    assert.equal(sanitizeDockSettings({ bgPreset: id }).bgPreset, id);
  }
  // The removed checker selection and obsolete preset IDs migrate to theme-aware auto.
  assert.equal(sanitizeDockSettings({ bgPreset: 'checker' }).bgPreset, 'auto');
  for (const id of ['ios26', 'neon', 'ocean']) {
    assert.equal(sanitizeDockSettings({ bgPreset: id }).bgPreset, 'auto');
  }
  assert.equal(DEFAULT_DOCK_BAR_STYLE.bgMode, 'panel');
  assert.equal(DEFAULT_DOCK_BAR_STYLE.barOpacity, 100);
  assert.equal(DEFAULT_DOCK_ICON_STYLE.bgMode, 'glass');
  assert.equal(DEFAULT_DOCK_ICON_STYLE.iconOpacity, 100);

  const dockName = getDockExportFilename('dock', DEFAULT_DOCK_SETTINGS);
  const iconName = getDockExportFilename('icon', DEFAULT_DOCK_SETTINGS);
  const bigIconName = getDockExportFilename('icon', { ...DEFAULT_DOCK_SETTINGS, iconSize: 500 });
  const glassDockName = getDockExportFilename('dock', {
    ...DEFAULT_DOCK_SETTINGS,
    barStyle: { ...DEFAULT_DOCK_BAR_STYLE, bgMode: 'glass' },
  });
  const glassIconName = getDockExportFilename('icon', {
    ...DEFAULT_DOCK_SETTINGS,
    iconStyle: { ...DEFAULT_DOCK_ICON_STYLE, bgMode: 'glass' },
  });
  const styledIconName = getDockExportFilename('icon', {
    ...DEFAULT_DOCK_SETTINGS,
    iconSize: 256,
    iconStyle: { ...DEFAULT_DOCK_ICON_STYLE, bgMode: 'live', shape: 'squircle' },
  });
  assert.equal(dockName, `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-panel-crystal.png`);
  assert.equal(iconName, `icon-${DOCK_ICON_SIZE}x${DOCK_ICON_SIZE}-liquid-18p-3b.png`);
  assert.equal(bigIconName, 'icon-500x500-liquid-18p-3b.png');
  assert.equal(glassDockName, `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-liquid-18p-3b.png`);
  assert.equal(glassIconName, `icon-${DOCK_ICON_SIZE}x${DOCK_ICON_SIZE}-liquid-18p-3b.png`);
  assert.equal(styledIconName, 'icon-256x256-live-squircle.png');

  // Independent barOpacity & iconOpacity sanitization and non-coupling
  const opacitySanitized = sanitizeDockSettings({
    barStyle: { barOpacity: -15 },
    iconStyle: { iconOpacity: 145 },
  });
  assert.equal(opacitySanitized.barStyle.barOpacity, 0);
  assert.equal(opacitySanitized.iconStyle.iconOpacity, 100);

  const legacyOpacity = sanitizeDockSettings({
    bgPreset: 'ocean',
    barStyle: { solidColor: '#223344', solidDepth: true },
    iconStyle: { solidColor: '#445566', rimGloss: 20 },
  });
  assert.equal(legacyOpacity.bgPreset, 'auto');
  assert.equal(legacyOpacity.barStyle.barOpacity, 100);
  assert.equal(legacyOpacity.iconStyle.iconOpacity, 100);
  assert.equal(legacyOpacity.barStyle.solidDepth, true);

  const barOnly = syncBarPatchToDockSettings(DEFAULT_DOCK_SETTINGS, { barOpacity: 50 });
  assert.equal(barOnly.barStyle.barOpacity, 50);
  assert.equal(barOnly.iconStyle.iconOpacity, 100);

  const legacyMaterialPatch = syncBarPatchToDockSettings(DEFAULT_DOCK_SETTINGS, {
    bgMode: 'solid',
    panelId: 'midnight',
  });
  assert.equal(legacyMaterialPatch.barStyle.bgMode, 'panel');
  assert.equal(legacyMaterialPatch.barStyle.panelId, 'crystal');
  assert.equal((legacyMaterialPatch.barStyle as unknown as Record<string, unknown>).centerBandEnabled, undefined);

  const iconOnly = syncIconPatchToDockSettings(barOnly, { iconOpacity: 0 });
  assert.equal(iconOnly.iconStyle.iconOpacity, 0);
  assert.equal(iconOnly.barStyle.barOpacity, 50);

  const restoredRoundTrip = sanitizeDockSettings(JSON.parse(JSON.stringify(iconOnly)));
  assert.equal(restoredRoundTrip.barStyle.barOpacity, 50);
  assert.equal(restoredRoundTrip.iconStyle.iconOpacity, 0);

  assert.equal(getIconShapeClipPath('square'), 'inset(0)');
  assert.equal(getIconShapeClipPath('circle'), 'circle(50% at 50% 50%)');
  assert.ok(getIconShapeClipPath('squircle').startsWith('polygon('));
  assert.ok(getIconShapeClipPath('ios').startsWith('polygon('));

  const styledSanitized = sanitizeDockSettings({
    iconStyle: {
      shape: 'circle',
      bgMode: 'solid',
      padding: 40,
      solidColor: '#123456',
      rimGloss: 150,
      overlayStyle: 'neon',
      overlayStyleLight: 420,
      referenceGradient: {
        style: 'ember',
        colors: ['#aa1122', 'bad', '#334455'],
        softness: 5,
        intensity: 300,
      },
    },
  });
  assert.equal(styledSanitized.iconStyle.shape, 'circle');
  assert.equal(styledSanitized.iconStyle.bgMode, 'glass');
  assert.equal(styledSanitized.iconStyle.backgroundOpacity, DEFAULT_DOCK_BAR_STYLE.panelOpacity);
  assert.equal(styledSanitized.iconStyle.padding, 16);
  assert.equal(styledSanitized.iconStyle.solidColor, '#123456');
  assert.equal(styledSanitized.iconStyle.rimGloss, 100);
  assert.equal(styledSanitized.iconStyle.overlayStyle, 'neon');
  assert.equal(styledSanitized.iconStyle.overlayStyleLight, 360);
  assert.equal(styledSanitized.iconStyle.referenceGradient.style, 'ember');
  assert.equal(styledSanitized.iconStyle.referenceGradient.colors[0], '#aa1122');
  assert.equal(styledSanitized.iconStyle.referenceGradient.softness, 20);
  assert.equal(styledSanitized.iconStyle.referenceGradient.intensity, 150);

  assert.equal(DOCK_PANEL_PRESETS.length, 1);
  assert.equal(DOCK_PANEL_PRESETS[0].label, 'Liquid Glass');
  assert.ok(DOCK_PANEL_PRESETS.every((p) => p.box.w > 0));

  const panelDockName = getDockExportFilename('dock', {
    ...DEFAULT_DOCK_SETTINGS,
    barStyle: { ...DEFAULT_DOCK_BAR_STYLE, bgMode: 'panel', panelId: 'crystal' },
  });
  const liveDockName = getDockExportFilename('dock', {
    ...DEFAULT_DOCK_SETTINGS,
    barStyle: { ...DEFAULT_DOCK_BAR_STYLE, bgMode: 'live', capsuleRadius: 44 },
  });
  assert.equal(panelDockName, `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-panel-crystal.png`);
  assert.equal(liveDockName, `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-live-r44.png`);

  const barSanitized = sanitizeDockSettings({
    barStyle: {
      bgMode: 'solid',
      panelId: 'smokyAcrylic',
      panelOpacity: 999,
      capsuleRadius: 200,
      rimGloss: -20,
      solidColor: '#223344',
      referenceGradient: {
        style: 'solarSlash',
        colors: ['#ff0011', 'nope', '#112233'],
        softness: 999,
        intensity: 10,
      },
    },
  });
  assert.equal(barSanitized.barStyle.bgMode, 'panel');
  assert.equal(barSanitized.barStyle.panelId, 'crystal');
  assert.equal((barSanitized.barStyle as unknown as Record<string, unknown>).centerBandEnabled, undefined);

  // A previously selected Obsidian material migrates to the clean single Liquid Glass surface.
  const legacyMidnight = sanitizeDockSettings({
    barStyle: { bgMode: 'panel', panelId: 'midnight' },
  });
  assert.equal(legacyMidnight.barStyle.bgMode, 'panel');
  assert.equal(legacyMidnight.barStyle.panelId, 'crystal');
  assert.equal(legacyMidnight.iconStyle.bgMode, 'glass');
  assert.equal(barSanitized.barStyle.panelOpacity, 200);
  assert.equal(barSanitized.barStyle.capsuleRadius, 112);
  assert.equal(barSanitized.barStyle.rimGloss, 0);
  assert.equal(barSanitized.barStyle.solidColor, '#223344');
  assert.equal(barSanitized.barStyle.referenceGradient.style, 'solarSlash');
  assert.equal(barSanitized.barStyle.referenceGradient.colors[0], '#ff0011');
  assert.equal(barSanitized.barStyle.referenceGradient.softness, 100);
  assert.equal(barSanitized.barStyle.referenceGradient.intensity, 50);

  // Icon plate presets & defaults validation
  assert.equal(ICON_PLATE_PRESETS.length, 10);
  assert.ok(ICON_PLATE_PRESETS.some((p) => p.id === 'borderAlt'));
  assert.ok(ICON_PLATE_PRESETS.some((p) => p.id === 'border'));
  assert.ok(ICON_PLATE_PRESETS.some((p) => p.id === 'aurora'));
  assert.ok(ICON_PLATE_PRESETS.some((p) => p.id === 'both'));
  assert.equal(DEFAULT_ICON_SETTINGS.plateEnabled, false);
  assert.equal(DEFAULT_ICON_SETTINGS.platePreset, 'borderAlt');
  assert.equal(DEFAULT_ICON_SETTINGS.plateScale, 100);
  assert.equal(DEFAULT_ICON_SETTINGS.plateOpacity, 100);

  const plateSanitized = sanitizeDockSettings({
    iconStyle: {
      plateEnabled: true,
      platePreset: 'border',
      plateMode: 'frame',
      plateOpacity: 300,
      plateScale: 50,
      plateBlur: 99,
      plateMatchShape: false,
      plateTintEnabled: true,
      plateTintColor: '#ff00aa',
    },
  });
  assert.equal(plateSanitized.iconStyle.plateEnabled, true);
  assert.equal(plateSanitized.iconStyle.platePreset, 'border');
  assert.equal(plateSanitized.iconStyle.plateMode, 'frame');
  assert.equal(plateSanitized.iconStyle.plateOpacity, 150);
  assert.equal(plateSanitized.iconStyle.plateScale, 80);
  assert.equal(plateSanitized.iconStyle.plateBlur, 20);
  assert.equal(plateSanitized.iconStyle.plateMatchShape, false);
  assert.equal(plateSanitized.iconStyle.plateTintEnabled, true);
  assert.equal(plateSanitized.iconStyle.plateTintColor, '#ff00aa');
});

test('Cover Studio wave logo uses original smooth geometry distinct from legacy wave and draws cleanly', () => {
  assert.equal(COVER_STUDIO_WAVE_VIEWBOX.width, 114);
  assert.equal(COVER_STUDIO_WAVE_VIEWBOX.height, 52);
  assert.ok(COVER_STUDIO_WAVE_SVG_PATH.startsWith('M2 27.5'));
  assert.ok(COVER_STUDIO_WAVE_SVG_PATH.includes('C'));
  assert.ok(!COVER_STUDIO_WAVE_SVG_PATH.includes(' L'));
  assert.ok(COVER_STUDIO_WAVE_SVG_PATH.includes('A1.35 1.35'));

  const calls: string[] = [];
  const mockCtx = {
    fillStyle: '',
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    translate: (x: number, y: number) => calls.push(`translate:${x},${y}`),
    scale: (sx: number, sy: number) => calls.push(`scale:${sx.toFixed(2)},${sy.toFixed(2)}`),
    beginPath: () => calls.push('beginPath'),
    moveTo: () => calls.push('moveTo'),
    lineTo: () => calls.push('lineTo'),
    bezierCurveTo: () => calls.push('bezierCurveTo'),
    quadraticCurveTo: () => calls.push('quadraticCurveTo'),
    closePath: () => calls.push('closePath'),
    fill: () => calls.push('fill'),
  } as unknown as CanvasRenderingContext2D;

  drawCoverStudioWave(mockCtx, 20, 30, 114, 52, '#ffffff');
  assert.equal(mockCtx.fillStyle, '#ffffff');
  assert.equal(calls.filter((c) => c === 'fill').length, 2);
  assert.ok(calls.filter((c) => c === 'bezierCurveTo').length >= 18);
  assert.equal(calls[0], 'save');
  assert.equal(calls[calls.length - 1], 'restore');
});

test('cover live gradient button labels are short, unique, Cyrillic, and without ellipses', () => {
  const labels = LIVE_GRADIENT_PRESETS.map((p) => getCoverLiveGradientLabel(p.id));
  assert.equal(labels.length, 12);
  assert.equal(new Set(labels).size, 12);
  for (const label of labels) {
    assert.ok(label.length >= 3 && label.length <= 12, `unexpected length for "${label}"`);
    assert.ok(/[А-Яа-яЁё]/.test(label), `expected Russian label for "${label}"`);
    assert.ok(!label.includes('...') && !label.includes('…'), `label must not truncate: "${label}"`);
  }
});

test('scope background helpers isolate selected overrides, clean global overrides, and extract only background favorite fields', () => {
  const customOverrides = {
    paletteMood: 'warm' as const,
    glowIntensity: 130,
    referenceGradient: {
      style: 'ember' as const,
      colors: ['#ff0000', '#00ff00', '#0000ff'] as [string, string, string],
      softness: 60,
      intensity: 110,
    },
    fontChoice: 'playfair' as const,
    textColorMode: 'black' as const,
    fontScale: 120,
  };

  // Stripping only changed keys preserves unrelated overrides
  const afterPaletteStrip = stripOverrideKeys(customOverrides, ['paletteMood', 'referenceGradient']);
  assert.equal(afterPaletteStrip.paletteMood, undefined);
  assert.equal(afterPaletteStrip.referenceGradient, undefined);
  assert.equal(afterPaletteStrip.glowIntensity, 130);
  assert.equal(afterPaletteStrip.fontChoice, 'playfair');
  assert.equal(afterPaletteStrip.textColorMode, 'black');
  assert.equal(afterPaletteStrip.fontScale, 120);

  // Stripping all background keys preserves typography/layout/effects overrides
  const afterBgStrip = stripBackgroundOverrides(customOverrides);
  assert.deepEqual(afterBgStrip, {
    fontChoice: 'playfair',
    textColorMode: 'black',
    fontScale: 120,
  });

  // No-op strip preserves object identity
  assert.equal(stripOverrideKeys(afterBgStrip, ['paletteMood']), afterBgStrip);

  // Favorite extraction never leaks typography/layout/effects into cover or global settings
  const dirtyFav = {
    paletteMood: 'dark',
    glowIntensity: 85,
    fontChoice: 'mono',
    layoutStyle: 'editorial',
    showLiquidGlass: true,
    referenceGradient: {
      style: 'mintGlow',
      colors: ['#5ef28e', '#28a856', '#051108'],
      softness: 75,
      intensity: 105,
    },
  } as Partial<typeof DEFAULT_COVER_SETTINGS>;

  const favPatch = extractFavoriteBackgroundPatch(dirtyFav, DEFAULT_COVER_SETTINGS);
  assert.equal(favPatch.paletteMood, 'dark');
  assert.equal(favPatch.glowIntensity, 85);
  assert.equal(favPatch.referenceGradient.style, 'mintGlow');
  assert.equal('fontChoice' in favPatch, false);
  assert.equal('layoutStyle' in favPatch, false);
  assert.equal('showLiquidGlass' in favPatch, false);

  const mergedGlobal = applyBackgroundPatchToSettings(DEFAULT_COVER_SETTINGS, favPatch);
  assert.equal(mergedGlobal.fontChoice, DEFAULT_COVER_SETTINGS.fontChoice);
  assert.equal(mergedGlobal.layoutStyle, DEFAULT_COVER_SETTINGS.layoutStyle);
  assert.equal(mergedGlobal.showLiquidGlass, DEFAULT_COVER_SETTINGS.showLiquidGlass);
  assert.equal(mergedGlobal.paletteMood, 'dark');
  assert.equal(mergedGlobal.referenceGradient.style, 'mintGlow');

  // Reconcile classic reference override keeps classic state distinct only when global is live
  const classicGlobal = applyBackgroundPatchToSettings(DEFAULT_COVER_SETTINGS, {
    referenceGradient: { ...DEFAULT_COVER_SETTINGS.referenceGradient, style: 'classic' },
  });
  const reconciledWhenGlobalClassic = reconcileClassicReferenceOverride(customOverrides, classicGlobal);
  assert.equal(reconciledWhenGlobalClassic.referenceGradient, undefined);
  assert.equal(reconciledWhenGlobalClassic.fontChoice, 'playfair');

  const reconciledWhenGlobalLive = reconcileClassicReferenceOverride(
    { fontChoice: 'oswald' },
    DEFAULT_COVER_SETTINGS
  );
  assert.equal(reconciledWhenGlobalLive.referenceGradient?.style, 'classic');
  assert.equal(reconciledWhenGlobalLive.fontChoice, 'oswald');

  // Inspector live gradient resolves classic covers as 'classic' instead of leaking global live style
  const resolvedClassic = resolveInspectorLiveGradient(
    { isPhoto: false, referenceGradient: false, referenceGradientConfig: null },
    DEFAULT_COVER_SETTINGS
  );
  assert.equal(resolvedClassic.style, 'classic');

  const resolvedLive = resolveInspectorLiveGradient(
    {
      isPhoto: false,
      referenceGradient: true,
      referenceGradientConfig: {
        style: 'ember',
        colors: ['#f22b0c', '#ff7e30', '#120203'],
        softness: 70,
        intensity: 100,
      },
    },
    DEFAULT_COVER_SETTINGS
  );
  assert.equal(resolvedLive.style, 'ember');

  // Cloning overrides must never inject undefined photo/referenceGradient keys
  assert.deepEqual(Object.keys(cloneCoverOverrides({})), []);
  assert.deepEqual(Object.keys(cloneCoverOverrides({ fontChoice: 'playfair' })), ['fontChoice']);
  const clonedWithNested = cloneCoverOverrides({
    photo: { brightness: 110 },
    referenceGradient: resolvedLive,
  });
  assert.deepEqual(Object.keys(clonedWithNested).sort(), ['photo', 'referenceGradient']);
  assert.notEqual(clonedWithNested.referenceGradient?.colors, resolvedLive.colors);
});

test('loadWorkspaceFromIndexedDb propagates storage access failures instead of reporting an empty workspace', async () => {
  await assert.rejects(loadWorkspaceFromIndexedDb(), /IndexedDB недоступен/);
});

test('isQuotaExceededError detects DOMException names, legacy codes, and quota messages safely', () => {
  assert.equal(isQuotaExceededError({ name: 'QuotaExceededError' }), true);
  assert.equal(isQuotaExceededError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' }), true);
  assert.equal(isQuotaExceededError({ code: 22 }), true);
  assert.equal(isQuotaExceededError({ code: 1014 }), true);
  assert.equal(isQuotaExceededError(new Error('Storage quota exceeded for origin')), true);

  assert.equal(isQuotaExceededError(new Error('Database blocked')), false);
  assert.equal(isQuotaExceededError(null), false);
  assert.equal(isQuotaExceededError(undefined), false);
});

test('createCoalescedSaveRunner skips unchanged state, coalesces concurrent edits, and preserves dirty state on failure', async () => {
  let saveCalls = 0;
  let successCalls = 0;
  let errors: unknown[] = [];
  let releaseFirst!: () => void;
  let blockFirst = true;
  let shouldFail = false;

  const runner = createCoalescedSaveRunner({
    save: async () => {
      saveCalls += 1;
      if (shouldFail) {
        throw { name: 'QuotaExceededError' };
      }
      if (blockFirst) {
        blockFirst = false;
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
    },
    onSuccess: () => {
      successCalls += 1;
    },
    onError: (err) => {
      errors.push(err);
    },
  });

  // Unchanged initial state triggers zero writes
  assert.equal(runner.hasPending(), false);
  assert.equal(await runner.flush(), true);
  assert.equal(saveCalls, 0);

  // Restored state marked synced triggers zero writes
  runner.markDirty();
  runner.markSynced();
  assert.equal(runner.hasPending(), false);
  assert.equal(await runner.flush(), true);
  assert.equal(saveCalls, 0);

  // Concurrent mutations during an in-flight save coalesce into one follow-up save
  runner.markDirty();
  const p1 = runner.flush();
  assert.equal(runner.isInFlight(), true);

  runner.markDirty();
  runner.markDirty();
  runner.markDirty();
  const p2 = runner.flush();
  assert.equal(p1, p2);

  releaseFirst();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1, true);
  assert.equal(r2, true);
  assert.equal(saveCalls, 2);
  assert.equal(successCalls, 1);
  assert.equal(runner.hasPending(), false);

  // Save failure keeps pending dirty state for a clean subsequent retry
  shouldFail = true;
  runner.markDirty();
  const failed = await runner.flush();
  assert.equal(failed, false);
  assert.equal(errors.length, 1);
  assert.equal(isQuotaExceededError(errors[0]), true);
  assert.equal(runner.hasPending(), true);

  shouldFail = false;
  const recovered = await runner.flush();
  assert.equal(recovered, true);
  assert.equal(runner.hasPending(), false);
  assert.equal(successCalls, 2);
});

test('Stage 2: cover limit helpers enforce max 9 strictly without overwriting legacy >9 projects', () => {
  assert.equal(MAX_COVERS, 9);

  assert.equal(getRemainingCoverSlots(0), 9);
  assert.equal(getRemainingCoverSlots(5), 4);
  assert.equal(getRemainingCoverSlots(9), 0);
  assert.equal(getRemainingCoverSlots(12), 0);
  assert.equal(getRemainingCoverSlots(-3), 9);

  assert.equal(canAddCover(0, 1), true);
  assert.equal(canAddCover(8, 1), true);
  assert.equal(canAddCover(9, 1), false);
  assert.equal(canAddCover(12, 1), false);
  assert.equal(canAddCover(7, 2), true);
  assert.equal(canAddCover(7, 3), false);
  assert.equal(canAddCover(5, 0), false);

  // Fresh project selecting 12 photos takes first 9
  assert.deepEqual(planCoverPhotoAddition(0, 12), {
    allowedCount: 9,
    skippedCount: 3,
    blocked: false,
  });

  // Project with 7 covers selecting 5 photos appends only 2 remaining slots
  assert.deepEqual(planCoverPhotoAddition(7, 5), {
    allowedCount: 2,
    skippedCount: 3,
    blocked: false,
  });

  // Full project (9 covers) blocks adding more
  assert.deepEqual(planCoverPhotoAddition(9, 1), {
    allowedCount: 0,
    skippedCount: 1,
    blocked: true,
  });

  // Legacy project with 12 covers blocks adding more without deleting existing items
  assert.deepEqual(planCoverPhotoAddition(12, 4), {
    allowedCount: 0,
    skippedCount: 4,
    blocked: true,
  });
});

test('Stage 2: hydrateProjectPayload preserves existing projects with more than 9 covers without truncation', async () => {
  const origImage = globalThis.Image;
  (globalThis as unknown as { Image: unknown }).Image = class MockImage {
    public naturalWidth = 100;
    public naturalHeight = 100;
    public onload: (() => void) | null = null;
    public onerror: (() => void) | null = null;
    set src(_val: string) {
      queueMicrotask(() => this.onload?.());
    }
  };

  try {
    const legacyItems = Array.from({ length: 12 }, (_, idx) => ({
      id: `legacy_${idx + 1}`,
      title: `Обложка ${idx + 1}`,
      subtitle: '',
      image: 'data:image/png;base64,iVBORw0KGgo=',
      isPhoto: false,
    }));

    const hydrated = await hydrateProjectPayload({
      version: 4,
      settings: {},
      items: legacyItems,
    });

    assert.equal(hydrated.items.length, 12);
    assert.equal(hydrated.items[0].id, 'legacy_1');
    assert.equal(hydrated.items[11].id, 'legacy_12');
    assert.equal(canAddCover(hydrated.items.length, 1), false);
    assert.equal(canAddCover(hydrated.items.length - 4, 1), true);
  } finally {
    globalThis.Image = origImage;
  }
});

test('Stage 3 (M6): LUT crc32 matches IEEE 802.3 vector and chunked createZipBlob matches buildZipBytes byte-for-byte', async () => {
  assert.equal(crc32(new Uint8Array(0)), 0x00000000);
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);

  const fixedDate = new Date(2026, 11, 7, 15, 20, 10);
  const entries = [
    { name: '01_Ночной_Город.png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]) },
    { name: '02_Синтвейв_2026.webp', data: new TextEncoder().encode('RIFF_MOCK_WEBP_PAYLOAD') },
  ];
  const expectedBytes = buildZipBytes(entries, fixedDate);
  const blob = createZipBlob(entries, fixedDate);
  assert.equal(blob.type, 'application/zip');
  const blobBytes = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual(blobBytes, expectedBytes);

  // Empty / malformed data URLs yield 0 bytes so empty PNGs are rejected
  assert.equal(dataUrlToBytes('').length, 0);
  assert.equal(dataUrlToBytes('invalid').length, 0);
  assert.equal(dataUrlToBytes('data:image/png;base64,').length, 0);
});

test('Stage 3 (H3): triggerBlobDownload and triggerDataUrlDownload propagate Android bridge status and FileReader errors', async () => {
  const origWindow = globalThis.window;
  const origFileReader = globalThis.FileReader;
  let lastSavedName = '';
  let bridgeReturn: boolean | void = true;
  let bridgeThrows = false;
  let readerMode: 'ok' | 'error' | 'abort' = 'ok';

  (globalThis as unknown as { window: unknown }).window = {
    AndroidDownload: {
      saveDataUrl(name: string, _url: string) {
        lastSavedName = name;
        if (bridgeThrows) throw new Error('disk full');
        return bridgeReturn;
      },
    },
  };

  (globalThis as unknown as { FileReader: unknown }).FileReader = class MockFileReader {
    public result: string | null = null;
    public onload: (() => void) | null = null;
    public onerror: (() => void) | null = null;
    public onabort: (() => void) | null = null;
    readAsDataURL(_blob: Blob) {
      queueMicrotask(() => {
        if (readerMode === 'error') {
          this.onerror?.();
        } else if (readerMode === 'abort') {
          this.onabort?.();
        } else {
          this.result = 'data:application/zip;base64,UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==';
          this.onload?.();
        }
      });
    }
  };

  try {
    // Rejects empty dataUrl immediately
    assert.equal(await triggerDataUrlDownload('', 'empty.png'), false);

    // Preserves Cyrillic filename passed to AndroidDownload bridge
    bridgeReturn = true;
    assert.equal(
      await triggerDataUrlDownload('data:image/png;base64,iVBORw==', 'Мой_Альбом.png'),
      true
    );
    assert.equal(lastSavedName, 'Мой_Альбом.png');

    // Legacy void bridge (returns undefined) remains compatible
    bridgeReturn = undefined;
    assert.equal(
      await triggerDataUrlDownload('data:image/png;base64,iVBORw==', 'legacy.png'),
      true
    );

    // Bridge returning false reports failure
    bridgeReturn = false;
    assert.equal(
      await triggerDataUrlDownload('data:image/png;base64,iVBORw==', 'fail.png'),
      false
    );

    // Bridge throwing reports failure
    bridgeThrows = true;
    assert.equal(
      await triggerDataUrlDownload('data:image/png;base64,iVBORw==', 'throw.png'),
      false
    );
    bridgeThrows = false;

    // Blob download waits for FileReader and handles success / bridge false / onerror / onabort
    const zipBlob = new Blob([new Uint8Array([80, 75, 5, 6])], { type: 'application/zip' });
    bridgeReturn = true;
    readerMode = 'ok';
    assert.equal(await triggerBlobDownload(zipBlob, 'Набор_иконок.zip'), true);
    assert.equal(lastSavedName, 'Набор_иконок.zip');

    bridgeReturn = false;
    assert.equal(await triggerBlobDownload(zipBlob, 'Набор_иконок.zip'), false);

    bridgeReturn = true;
    readerMode = 'error';
    assert.equal(await triggerBlobDownload(zipBlob, 'Набор_иконок.zip'), false);

    readerMode = 'abort';
    assert.equal(await triggerBlobDownload(zipBlob, 'Набор_иконок.zip'), false);
  } finally {
    (globalThis as unknown as { window: unknown }).window = origWindow;
    (globalThis as unknown as { FileReader: unknown }).FileReader = origFileReader;
  }
});

test('selectDownscaleMime preserves alpha for transparent formats and keeps JPEG for photos (M4)', () => {
  assert.deepEqual(selectDownscaleMime('image/png'), { mime: 'image/png' });
  assert.deepEqual(selectDownscaleMime('image/webp'), { mime: 'image/webp', quality: 0.92 });
  assert.deepEqual(selectDownscaleMime('image/gif'), { mime: 'image/png' });
  assert.deepEqual(selectDownscaleMime('image/avif'), { mime: 'image/png' });
  assert.deepEqual(selectDownscaleMime('image/svg+xml'), { mime: 'image/png' });
  assert.deepEqual(selectDownscaleMime(''), { mime: 'image/png' });
  assert.deepEqual(selectDownscaleMime('image/jpeg'), { mime: 'image/jpeg', quality: 0.92 });
  assert.deepEqual(selectDownscaleMime('IMAGE/JPG'), { mime: 'image/jpeg', quality: 0.92 });
});

test('applyStudioDbUpgrade v2->v3 adds dock_assets without touching existing workspace/icon stores (H2)', () => {
  assert.equal(STUDIO_DB_VERSION, 3);
  const existing = new Set<string>([
    WORKSPACE_STORE_NAME,
    ICON_PROJECTS_STORE_NAME,
    ICON_STYLES_STORE_NAME,
    ICON_ASSETS_STORE_NAME,
  ]);
  const created: { name: string; keyPath: unknown }[] = [];

  applyStudioDbUpgrade({
    objectStoreNames: { contains: (name) => existing.has(name) },
    createObjectStore: (name, options) => {
      if (existing.has(name)) {
        throw new Error(`Unexpected overwrite of store ${name}`);
      }
      existing.add(name);
      created.push({ name, keyPath: options?.keyPath });
      return { createIndex: () => {} };
    },
  });

  assert.deepEqual(created, [{ name: DOCK_ASSETS_STORE_NAME, keyPath: 'key' }]);
});

test('hydrateProjectPayload decodes sequentially and revokes created objectUrls on error (L2)', async () => {
  const origImage = globalThis.Image;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  const createdUrls: string[] = [];
  const revokedUrls: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  let seq = 0;

  URL.createObjectURL = () => {
    const u = `blob:mock_${++seq}`;
    createdUrls.push(u);
    return u;
  };
  URL.revokeObjectURL = (u: string) => {
    revokedUrls.push(u);
  };

  class MockImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 100;
    naturalHeight = 100;
    private _src = '';
    get src() {
      return this._src;
    }
    set src(val: string) {
      this._src = val;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      queueMicrotask(() => {
        inFlight -= 1;
        this.onload?.();
      });
    }
  }

  (globalThis as unknown as { Image: unknown }).Image = MockImage;
  try {
    const validBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' });

    await assert.rejects(
      hydrateProjectPayload({
        version: 4,
        settings: {},
        items: [

          { id: 'c2', image: validBlob },
          { id: 'c3', image: 'not-an-image' },
        ],
      }),
      /Некорректное изображение в проекте/
    );

    assert.equal(maxInFlight, 1, 'hydrateProjectPayload should decode images sequentially');
    assert.equal(createdUrls.length, 1);
    assert.deepEqual(revokedUrls.sort(), [...createdUrls].sort());
  } finally {
    (globalThis as unknown as { Image: unknown }).Image = origImage;
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
  }
});

test('getCachedLiveThumb zeroes width and height of evicted canvas beyond 48 entries (L3)', () => {
  const origDocument = globalThis.document;

  const mockCtx = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: () => {},
    drawImage: () => {},
    clearRect: () => {},
    fillRect: () => {},
    save: () => {},
    restore: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    fillStyle: '',
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
  };

  (globalThis as unknown as { document: unknown }).document = {
    createElement: (tag: string) => {
      assert.equal(tag, 'canvas');
      return {
        width: 0,
        height: 0,
        getContext: () => mockCtx,
      };
    },
  };

  try {
    const thumbs: HTMLCanvasElement[] = [];
    for (let i = 0; i < 50; i++) {
      const hex = `#${i.toString(16).padStart(6, '0')}`;
      const canvas = getCachedLiveThumb(
        {
          style: LIVE_GRADIENT_PRESETS[0].id,
          colors: [hex, '#224466', '#112233'],
          softness: 70,
          intensity: 100,
        },
        12345
      );
      assert.ok(canvas);
      thumbs.push(canvas);
    }

    assert.equal(thumbs[0].width, 0);
    assert.equal(thumbs[0].height, 0);
    assert.equal(thumbs[49].width, 96);
    assert.equal(thumbs[49].height, 96);
  } finally {
    (globalThis as unknown as { document: unknown }).document = origDocument;
  }
});

test('Stage 5: Dock Bar exposes only Liquid Glass and migrates every retired material safely', () => {
  assert.deepEqual(DOCK_PANEL_GROUPS.map((g) => g.id), ['ios']);
  assert.equal(DOCK_PANEL_PRESETS.length, 1);
  assert.equal(DOCK_PANEL_PRESETS[0].id, 'crystal');
  assert.equal(DOCK_PANEL_PRESETS[0].label, 'Liquid Glass');

  // Exact geometry (1024x318 canvas, capsule 33, 51, 958x224, r=78) and zero PNG src dependency.
  assert.equal(DOCK_CANVAS_W, 1024);
  assert.equal(DOCK_CANVAS_H, 318);
  assert.equal(DOCK_ICON_SIZE, 500);
  for (const preset of DOCK_PANEL_PRESETS) {
    assert.equal(preset.src, '', `preset ${preset.id} must be procedural (src === '')`);
    assert.deepEqual(preset.box, { x: 33, y: 51, w: 958, h: 224, r: 78 });
  }

  // Every previously offered material (including Obsidian) migrates to the one Liquid Glass surface.
  const retiredIds = [
    'crystal', 'silverRim', 'smokyAcrylic', 'midnight', 'pearl', 'neon',
    'aurora', 'titanium', 'iosFrost', 'iosDarkGlass', 'oneUiClean',
    'oneUiDark', 'xiaomiCrystal',
  ] as const;
  for (const id of retiredIds) {
    const sanitized = sanitizeDockSettings({ barStyle: { bgMode: 'panel', panelId: id } });
    assert.equal(sanitized.barStyle.bgMode, 'panel');
    assert.equal(sanitized.barStyle.panelId, 'crystal');
    assert.equal((sanitized.barStyle as unknown as Record<string, unknown>).centerBandEnabled, undefined);
  }

  // Harmonizing an icon with the Dock Bar selects Liquid Glass but preserves user data and overlays.
  const base = sanitizeDockSettings({
    iconSize: 384,
    bgPreset: 'sunset',
    iconStyle: {
      ...DEFAULT_DOCK_ICON_STYLE,
      shape: 'circle',
      overlayScale: 135,
      overlayX: 12,
      overlayY: -8,
      solidColor: '#111111',
    },
  });
  const synced = buildHarmonizedDockSettings(base, 'crystal', true);
  assert.equal(synced.barStyle.bgMode, 'panel');
  assert.equal(synced.barStyle.panelId, 'crystal');
  assert.equal(synced.iconSize, 384);
  assert.equal(synced.bgPreset, base.bgPreset);
  assert.equal(synced.iconStyle.overlayScale, 135);
  assert.equal(synced.iconStyle.overlayX, 12);
  assert.equal(synced.iconStyle.overlayY, -8);
  const preset = DOCK_PANEL_PRESETS[0];
  assert.equal(synced.iconStyle.shape, 'circle');
  assert.equal(synced.barStyle.capsuleRadius, base.barStyle.capsuleRadius);
  assert.equal(synced.iconStyle.backgroundOpacity, synced.barStyle.panelOpacity);

  // Any retired preset id safely falls back to Liquid Glass when harmonized.
  const unsynced = buildHarmonizedDockSettings(base, 'neon', false);
  assert.equal(unsynced.barStyle.bgMode, 'panel');
  assert.equal(unsynced.barStyle.panelId, 'crystal');
  assert.deepEqual(unsynced.iconStyle, base.iconStyle);
});

test('Dock Bar removes MagicOS 8 while preserving Dark Squircle and migrating legacy magicos settings safely', () => {
  assert.ok(
    !DOCK_ICON_SHAPE_OPTIONS.some(
      (o) => o.id === 'magicos' || /MagicOS|Honor|184\/192/i.test(`${o.label} ${o.sub}`)
    )
  );
  assert.deepEqual(
    DOCK_ICON_SHAPE_OPTIONS.map((o) => o.id),
    ['squircle', 'ios', 'circle', 'square']
  );

  // Legacy saved settings containing 'magicos' normalize safely to supported 'squircle'
  const legacyDock = sanitizeDockSettings({
    iconStyle: { shape: 'magicos', solidColor: '#1b1c1f' },
  });
  assert.equal(legacyDock.iconStyle.shape, 'squircle');
  assert.equal(legacyDock.iconStyle.solidColor, '#1b1c1f');
  assert.equal(capsuleRadiusToIconShape(20), 'ios');
});

test('Dock Icon Liquid Glass renderer balances its canvas state and uses the independent icon mask', () => {
  const calls: string[] = [];
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy(
    { globalAlpha: 1 } as Record<string, unknown>,
    {
      get(target, key) {
        const name = String(key);
        if (key === 'globalAlpha') return target.globalAlpha;
        if (
          key === 'createLinearGradient' ||
          key === 'createRadialGradient'
        ) {
          return () => gradient;
        }
        const existing = target[name];
        if (typeof existing === 'function') return existing;
        return (..._args: unknown[]) => {
          calls.push(name);
          return undefined;
        };
      },
      set(target, key, value) {
        target[String(key)] = value;
        return true;
      },
    }
  ) as unknown as CanvasRenderingContext2D;

  renderDockIconCanvas({
    ctx,
    size: 500,
    settings: sanitizeDockSettings({
      iconStyle: { ...DEFAULT_DOCK_ICON_STYLE, shape: 'circle', padding: 8 },
    }),
  });
  assert.equal(calls.filter((name) => name === 'save').length, calls.filter((name) => name === 'restore').length);
  assert.ok(calls.includes('clip'));
  assert.ok(calls.includes('stroke'));
  assert.ok(calls.includes('fillRect'));
});

test('Dock Bar and icon share Liquid Glass optics without linking their geometry', () => {
  const start = sanitizeDockSettings({
    iconSize: 384,
    bgPreset: 'sunset',
    barStyle: {
      ...DEFAULT_DOCK_BAR_STYLE,
      capsuleRadius: 44,
      panelExtraBorder: false,
    },
    iconStyle: {
      ...DEFAULT_DOCK_ICON_STYLE,
      shape: 'circle',
      padding: 12,
      plateEnabled: true,
      platePreset: 'border',
      plateScale: 108,
      plateBlur: 4,
      overlayScale: 142,
      overlayX: 17,
      overlayY: -11,
      overlayRotation: 15,
      overlayOpacity: 88,
      overlayShadow: 40,
    },
  });

  // Dock Bar -> icon: optical material values are mirrored, but icon shape/padding stay independent.
  const fromBar = syncBarPatchToDockSettings(start, {
    capsuleRadius: 20,
    panelOpacity: 76,
    rimGloss: 82,
    panelTintEnabled: true,
    panelTintColor: '#ff3366',
    panelExtraBorder: true,
  });
  assert.equal(fromBar.barStyle.bgMode, 'panel');
  assert.equal(fromBar.barStyle.panelId, 'crystal');
  assert.equal(fromBar.barStyle.capsuleRadius, 20);
  assert.equal(fromBar.iconStyle.bgMode, 'glass');
  assert.equal(fromBar.iconStyle.shape, 'circle');
  assert.equal(fromBar.iconStyle.padding, 12);
  assert.equal(fromBar.iconStyle.backgroundOpacity, 76);
  assert.equal(fromBar.iconStyle.rimGloss, 82);
  assert.equal(fromBar.iconStyle.materialTintEnabled, true);
  assert.equal(fromBar.iconStyle.materialTintColor, '#ff3366');
  assert.equal(fromBar.iconStyle.materialExtraBorder, true);
  assert.equal(fromBar.iconSize, 384);
  assert.equal(fromBar.bgPreset, start.bgPreset);
  assert.equal(fromBar.iconStyle.plateEnabled, true);
  assert.equal(fromBar.iconStyle.platePreset, 'border');
  assert.equal(fromBar.iconStyle.plateScale, 108);
  assert.equal(fromBar.iconStyle.plateBlur, 4);
  assert.equal(fromBar.iconStyle.overlayScale, 142);
  assert.equal(fromBar.iconStyle.overlayX, 17);
  assert.equal(fromBar.iconStyle.overlayY, -11);
  assert.equal(fromBar.iconStyle.overlayRotation, 15);
  assert.equal(fromBar.iconStyle.overlayOpacity, 88);
  assert.equal(fromBar.iconStyle.overlayShadow, 40);

  // Icon -> Dock Bar: shared optics flow back, but changing the icon shape never changes capsule radius.
  const fromIcon = syncIconPatchToDockSettings(fromBar, {
    shape: 'square',
    padding: 6,
    backgroundOpacity: 92,
    rimGloss: 45,
    materialTintEnabled: false,
    materialTintColor: '#00cc88',
    materialExtraBorder: false,
  });
  assert.equal(fromIcon.iconStyle.shape, 'square');
  assert.equal(fromIcon.iconStyle.padding, 6);
  assert.equal(fromIcon.barStyle.capsuleRadius, 20);
  assert.equal(fromIcon.barStyle.panelOpacity, 92);
  assert.equal(fromIcon.barStyle.rimGloss, 45);
  assert.equal(fromIcon.barStyle.panelTintEnabled, false);
  assert.equal(fromIcon.barStyle.panelTintColor, '#00cc88');
  assert.equal(fromIcon.barStyle.panelExtraBorder, false);

  // The other direction still preserves an icon shape when only the capsule is edited.
  const changedCapsule = syncBarPatchToDockSettings(fromIcon, { capsuleRadius: 112 });
  assert.equal(changedCapsule.barStyle.capsuleRadius, 112);
  assert.equal(changedCapsule.iconStyle.shape, 'square');

  // Round trip is stable and no linked geometry drifts.
  const roundTrip = syncIconPatchToDockSettings(changedCapsule, {
    shape: 'ios',
    backgroundOpacity: changedCapsule.barStyle.panelOpacity,
    rimGloss: changedCapsule.barStyle.rimGloss,
    materialTintEnabled: changedCapsule.barStyle.panelTintEnabled,
    materialTintColor: changedCapsule.barStyle.panelTintColor,
    materialExtraBorder: changedCapsule.barStyle.panelExtraBorder,
  });
  assert.equal(roundTrip.barStyle.capsuleRadius, 112);
  assert.equal(roundTrip.iconStyle.shape, 'ios');
  assert.equal(roundTrip.barStyle.panelOpacity, 92);
  assert.equal(roundTrip.iconStyle.backgroundOpacity, 92);
});

test('Dock Bar and icon retain Liquid Glass through settings sync and preserve independent photos and overlays', () => {
  const base = sanitizeDockSettings({
    iconSize: 500,
    barStyle: { ...DEFAULT_DOCK_BAR_STYLE, bgMode: 'glass' },
    iconStyle: {
      ...DEFAULT_DOCK_ICON_STYLE,
      bgMode: 'solid',
      shape: 'squircle',
      overlayScale: 125,
      overlayX: -22,
      overlayY: 18,
    },
  });

  // Legacy attempts to switch the Dock Bar material are normalized to Liquid Glass.
  const barPhoto = syncBarPatchToDockSettings(base, { bgMode: 'photo' });
  assert.equal(barPhoto.barStyle.bgMode, 'panel');
  assert.equal(barPhoto.barStyle.panelId, 'crystal');
  assert.equal(barPhoto.iconStyle.bgMode, 'glass');

  // An icon photo stays an optional background under the same Liquid Glass surface.
  const iconPhoto = syncIconPatchToDockSettings(base, { bgMode: 'photo' });
  assert.equal(iconPhoto.iconStyle.bgMode, 'photo');
  assert.equal(iconPhoto.barStyle.bgMode, 'panel');
  assert.equal(iconPhoto.barStyle.panelId, 'crystal');

  const iconGlass = syncIconPatchToDockSettings(iconPhoto, { bgMode: 'glass' });
  assert.equal(iconGlass.iconStyle.bgMode, 'glass');

  // Dragging a Dock Bar photo adjustment cannot mutate icon layers or geometry.
  const draggedBar = syncBarPatchToDockSettings(base, {
    bgPhotoX: 30,
    bgPhotoY: -15,
    bgPhotoZoom: 150,
  });
  assert.equal(draggedBar.iconStyle, base.iconStyle);

  // Editing icon overlay / shape does not alter Dock Bar geometry or unrelated material settings.
  const draggedIcon = syncIconPatchToDockSettings(base, {
    overlayX: 40,
    overlayY: -30,
    overlayScale: 160,
    overlayShadow: 80,
    padding: 8,
    shape: 'circle',
  });
  assert.equal(draggedIcon.barStyle, base.barStyle);
  assert.equal(draggedIcon.iconStyle.shape, 'circle');
  assert.equal(draggedIcon.iconStyle.overlayScale, 160);
  assert.equal(draggedIcon.iconStyle.overlayX, 40);
  assert.equal(draggedIcon.iconStyle.overlayY, -30);
  assert.equal(draggedIcon.iconStyle.padding, 8);

  // Harmonizing to Liquid Glass keeps the icon's own geometry and overlays intact.
  for (const preset of DOCK_PANEL_PRESETS) {
    const applied = buildHarmonizedDockSettings(base, preset.id);
    assert.equal(applied.barStyle.bgMode, 'panel');
    assert.equal(applied.barStyle.panelId, 'crystal');
    assert.equal(applied.barStyle.capsuleRadius, base.barStyle.capsuleRadius);
    assert.equal(applied.iconStyle.shape, base.iconStyle.shape);
    assert.equal(applied.iconStyle.overlayScale, 125);
    assert.equal(applied.iconStyle.overlayX, -22);
    assert.equal(applied.iconStyle.overlayY, 18);
    assert.equal(applied.iconSize, 500);
    assert.deepEqual(preset.box, { x: 33, y: 51, w: 958, h: 224, r: 78 });
  }
});

test('Stage 5.11 (COV-01): hasUncommittedCoverText detects real title/subtitle edits and skips repeated blur or revert', () => {
  const head = [
    { id: 'c1', title: 'Midnight', subtitle: '2026' },
    { id: 'c2', title: 'Dawn', subtitle: 'Lo-Fi' },
  ];

  // Unchanged -> false (no duplicate snapshot on blur)
  assert.equal(hasUncommittedCoverText(head, head), false);
  assert.equal(hasUncommittedCoverText(head, head, 'c1'), false);

  // Title changed on c1 -> true for c1 and global, false for c2
  const editedTitle = [
    { id: 'c1', title: 'Midnight Tape', subtitle: '2026' },
    { id: 'c2', title: 'Dawn', subtitle: 'Lo-Fi' },
  ];
  assert.equal(hasUncommittedCoverText(head, editedTitle, 'c1'), true);
  assert.equal(hasUncommittedCoverText(head, editedTitle, 'c2'), false);
  assert.equal(hasUncommittedCoverText(head, editedTitle), true);

  // Subtitle changed on c2 -> true
  const editedSub = [
    { id: 'c1', title: 'Midnight', subtitle: '2026' },
    { id: 'c2', title: 'Dawn', subtitle: 'Ambient' },
  ];
  assert.equal(hasUncommittedCoverText(head, editedSub, 'c2'), true);

  // Edited then reverted back to original before blur -> false
  const reverted = [
    { id: 'c1', title: 'Midnight', subtitle: '2026' },
    { id: 'c2', title: 'Dawn', subtitle: 'Lo-Fi' },
  ];
  assert.equal(hasUncommittedCoverText(head, reverted, 'c1'), false);

  // Once committed as new head, repeated blur -> false
  assert.equal(hasUncommittedCoverText(editedTitle, editedTitle, 'c1'), false);

  // Empty/null head -> false
  assert.equal(hasUncommittedCoverText(null, editedTitle), false);
  assert.equal(hasUncommittedCoverText([], editedTitle), false);
});

test('Stage 5.11 (COV-02): canvas gesture dead-zone (3 px) and net-change checks filter taps, jitter, and return-to-origin', () => {
  assert.equal(CANVAS_GESTURE_DEADZONE_PX, 3);

  // Drag dead-zone
  assert.equal(exceedsDragDeadzone(0, 0), false);
  assert.equal(exceedsDragDeadzone(2, 2), false); // hypot ~2.83 < 3
  assert.equal(exceedsDragDeadzone(3, 0), true);
  assert.equal(exceedsDragDeadzone(0, -3), true);
  assert.equal(exceedsDragDeadzone(2.5, 2.5), true);

  // Pinch dead-zone
  assert.equal(exceedsPinchDeadzone(100, 100), false);
  assert.equal(exceedsPinchDeadzone(102.9, 100), false);
  assert.equal(exceedsPinchDeadzone(103, 100), true);
  assert.equal(exceedsPinchDeadzone(97, 100), true);

  const base: CanvasGestureSnapshot = {
    mode: 'pan',
    origOffsetX: 10,
    origOffsetY: -20,
    origZoom: 1.2,
    lastOffsetX: 10,
    lastOffsetY: -20,
    lastZoom: 1.2,
    origTextX: 0,
    origTextY: 0,
    lastTextX: 0,
    lastTextY: 0,
  };

  // Plain tap / jitter / drag-and-return-to-origin / pointercancel without net change -> false
  assert.equal(hasCanvasGestureChanged(base), false);
  assert.equal(hasCanvasGestureChanged({ ...base, mode: 'none', lastOffsetX: 99 }), false);
  assert.equal(hasCanvasGestureChanged({ ...base, mode: 'text' }), false);
  assert.equal(hasCanvasGestureChanged({ ...base, mode: 'pinch' }), false);

  assert.equal(hasCanvasGestureChanged({ ...base, mode: 'pan', lastOffsetX: 24 }), true);
  assert.equal(hasCanvasGestureChanged({ ...base, mode: 'text', lastTextY: -12 }), true);
  assert.equal(hasCanvasGestureChanged({ ...base, mode: 'pinch', lastZoom: 1.55 }), true);

  // Combined gesture: 1-finger pan moved offsetX, then 2-finger pinch returned zoom to origZoom -> still true!
  assert.equal(
    hasCanvasGestureChanged({ ...base, mode: 'pinch', lastOffsetX: 42, lastZoom: 1.2 }),
    true
  );
});

test('collectRevocableBlobUrls safely reclaims dropped cover image URLs without duplicates', () => {
  const coverA = 'blob:http://localhost/cover-a';
  const coverB = 'blob:http://localhost/cover-b';
  const dataUrl = 'data:image/png;base64,AAA';

  const dropped = [
    [{ objectUrl: coverA }, { objectUrl: coverB }],
    [{ objectUrl: coverA }, { objectUrl: dataUrl }, { objectUrl: null }],
  ];
  const remaining = [[{ objectUrl: coverA }]];
  const active = [{ objectUrl: dataUrl }];

  assert.deepEqual(collectRevocableBlobUrls(dropped, remaining, active), [coverB]);

  const beforeEvict = collectRevocableBlobUrls(
    [[{ objectUrl: coverA }]],
    [[{ objectUrl: coverA }]],
    [{ objectUrl: coverA }]
  );
  assert.deepEqual(beforeEvict, []);

  const afterEvict = collectRevocableBlobUrls(
    [[{ objectUrl: coverA }]],
    [],
    []
  );
  assert.deepEqual(afterEvict, [coverA]);
});

test('Stage 5.13 (COV-04): applyDuotoneToBuffer matches exact luminance formula with maxErr === 0 and preserves alpha', () => {
  const samplePixels: [number, number, number, number][] = [
    [0, 0, 0, 255],
    [255, 255, 255, 255],
    [254, 7, 0, 255], // worst-case bitshift divergence triple
    [255, 0, 0, 255],
    [0, 255, 255, 255],
    [123, 45, 211, 128], // partially transparent image edge
    [17, 199, 88, 1], // near-transparent edge pixel
    [240, 12, 99, 0], // fully transparent pixel must stay untouched
  ];
  const pairs: [string, string][] = [
    ['#0f172a', '#93c5fd'],
    ['#000000', '#ffffff'],
    ['#f8fafc', '#1e1b4b'], // inverted duotone (dark > light)
    ['#2a0f18', '#fde68a'],
  ];

  for (const [darkHex, lightHex] of pairs) {
    const dark = hexToRgb(darkHex);
    const light = hexToRgb(lightHex);
    const buf = new Uint8ClampedArray(samplePixels.length * 4);
    samplePixels.forEach(([r, g, b, a], idx) => {
      const o = idx * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = a;
    });

    applyDuotoneToBuffer(buf, darkHex, lightHex);

    let maxErr = 0;
    samplePixels.forEach(([r, g, b, a], idx) => {
      const o = idx * 4;
      assert.equal(buf[o + 3], a);
      if (a === 0) {
        assert.equal(buf[o], r);
        assert.equal(buf[o + 1], g);
        assert.equal(buf[o + 2], b);
        return;
      }
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const expR = Math.round(dark.r + (light.r - dark.r) * lum);
      const expG = Math.round(dark.g + (light.g - dark.g) * lum);
      const expB = Math.round(dark.b + (light.b - dark.b) * lum);
      maxErr = Math.max(
        maxErr,
        Math.abs(buf[o] - expR),
        Math.abs(buf[o + 1] - expG),
        Math.abs(buf[o + 2] - expB)
      );
    });
    assert.equal(maxErr, 0);
  }
});

test('Stage 5.13 (COV-04): Film Grain Variant 4 preserves scale, calibrated std (~3.17), alpha, determinism, and strip continuity across 512-3000px', () => {
  assert.equal(GRAIN_REF_WIDTH, 640);
  assert.deepEqual(computeGrainRefDims(1000, 1000), { refW: 640, refH: 640 });
  assert.deepEqual(computeGrainRefDims(3000, 5333), { refW: 640, refH: 1138 });

  // Strip boundary continuity (single 320-row pass vs 256 + 64 split at y = 256)
  const cw = 1000;
  const ch = 1000;
  const fullStrip = new Uint8ClampedArray(cw * 320 * 4);
  const partA = new Uint8ClampedArray(cw * 256 * 4);
  const partB = new Uint8ClampedArray(cw * 64 * 4);
  for (let i = 0; i < fullStrip.length; i += 4) {
    fullStrip[i] = 128;
    fullStrip[i + 1] = 120;
    fullStrip[i + 2] = 140;
    fullStrip[i + 3] = (i >> 2) % 256;
  }
  partA.set(fullStrip.subarray(0, partA.length));
  partB.set(fullStrip.subarray(partA.length));

  applyFilmGrainStrip(fullStrip, cw, ch, 0, 320, 30);
  applyFilmGrainStrip(partA, cw, ch, 0, 256, 30);
  applyFilmGrainStrip(partB, cw, ch, 256, 64, 30);
  assert.deepEqual(partA, fullStrip.subarray(0, partA.length));
  assert.deepEqual(partB, fullStrip.subarray(partA.length));

  // Determinism on repeated render
  const repeatA = new Uint8ClampedArray(cw * 256 * 4);
  for (let i = 0; i < repeatA.length; i += 4) {
    repeatA[i] = 128;
    repeatA[i + 1] = 120;
    repeatA[i + 2] = 140;
    repeatA[i + 3] = (i >> 2) % 256;
  }
  applyFilmGrainStrip(repeatA, cw, ch, 0, 256, 30);
  assert.deepEqual(repeatA, partA);

  // Calibrated statistics across all 5 resolutions and both aspect ratios (amount = 30 -> amp = 16.5)
  const amount = 30;
  const maxAbsDelta = Math.ceil(((amount / 100) * 55) * 0.5); // 9 after Uint8ClampedArray rounding
  const resolutions: [number, number][] = [
    [512, 512],
    [512, 910],
    [640, 640],
    [640, 1138],
    [1000, 1000],
    [1000, 1778],
    [2000, 2000],
    [2000, 3556],
    [3000, 3000],
    [3000, 5333],
  ];

  for (const [w, h] of resolutions) {
    const rows = 96;
    const yStart = Math.floor((h - rows) / 2);
    const buf = new Uint8ClampedArray(w * rows * 4);
    for (let i = 0; i < buf.length; i += 4) {
      buf[i] = 128;
      buf[i + 1] = 128;
      buf[i + 2] = 128;
      buf[i + 3] = 201;
    }
    applyFilmGrainStrip(buf, w, h, yStart, rows, amount);

    let sum = 0;
    let sum2 = 0;
    const count = w * rows;
    for (let i = 0; i < buf.length; i += 4) {
      // Identical additive delta across RGB, alpha strictly untouched
      assert.equal(buf[i], buf[i + 1]);
      assert.equal(buf[i], buf[i + 2]);
      assert.equal(buf[i + 3], 201);
      const d = buf[i] - 128;
      assert.ok(Math.abs(d) <= maxAbsDelta, `${w}x${h}: delta ${d} exceeded ${maxAbsDelta}`);
      sum += d;
      sum2 += d * d;
    }
    const mean = sum / count;
    const std = Math.sqrt(sum2 / count - mean * mean);
    assert.ok(Math.abs(mean) < 0.25, `${w}x${h}: mean ${mean.toFixed(3)} too far from 0`);
    assert.ok(std >= 2.95 && std <= 3.4, `${w}x${h}: std ${std.toFixed(3)} outside calibrated ~3.17 band`);
  }
});

test('Stage 5.13 (COV-04): resolveLiquidGlassDims and SDF edge alpha mask enforce budget and protect center from bleed', () => {
  assert.equal(LIQUID_GLASS_PREVIEW_MAX_WIDTH, 520);
  assert.equal(LIQUID_GLASS_EXPORT_MAX_PIXELS, 2_250_000);

  // PinnedCoverPreview (512 px): strictly native, no upscale to 520
  assert.deepEqual(resolveLiquidGlassDims(512, 512, 512), { width: 512, height: 512 });
  assert.deepEqual(resolveLiquidGlassDims(512, 910, 512), { width: 512, height: 910 });

  // CoverCard / GridPreviewModal (640 px): capped to 520 px for slider smoothness
  assert.deepEqual(resolveLiquidGlassDims(640, 640, 640), { width: 520, height: 520 });
  assert.deepEqual(resolveLiquidGlassDims(640, 1138, 640), { width: 520, height: 925 });

  // Export 1000 px: native (<= 2.25 MP)
  assert.deepEqual(resolveLiquidGlassDims(1000, 1000, 1000), { width: 1000, height: 1000 });
  assert.deepEqual(resolveLiquidGlassDims(1000, 1778, 1000), { width: 1000, height: 1778 });

  // Export 2000 & 3000 px: strictly bounded by 2.25 MP for both 1:1 and 9:16
  for (const [w, h, base] of [
    [2000, 2000, 2000],
    [2000, 3556, 2000],
    [3000, 3000, 3000],
    [3000, 5333, 3000],
  ]) {
    const dims = resolveLiquidGlassDims(w, h, base);
    assert.ok(dims.width <= w && dims.height <= h);
    assert.ok(dims.width * dims.height <= LIQUID_GLASS_EXPORT_MAX_PIXELS);
  }
  assert.deepEqual(resolveLiquidGlassDims(3000, 3000, 3000), { width: 1500, height: 1500 });
  assert.deepEqual(resolveLiquidGlassDims(3000, 5333, 3000), { width: 1125, height: 2000 });

  // Edge alpha mask: exact 0 in center & 1-texel safety guard at depth = band - 1, monotonic to 1 at u >= 0.22
  const gw = 1500;
  const gh = 1500;
  const cornerR = Math.round(gw * 0.22); // 330
  const band = gw * 0.22; // 330

  assert.equal(computeLiquidGlassEdgeMaskAlpha(750, 750, gw, gh, cornerR, true), 0);
  assert.equal(computeLiquidGlassEdgeMaskAlpha(band, 750, gw, gh, cornerR, true), 0);
  assert.equal(computeLiquidGlassEdgeMaskAlpha(band - 1, 750, gw, gh, cornerR, true), 0); // 1-texel guard

  const midLow = computeLiquidGlassEdgeMaskAlpha(Math.round(band * 0.9), 750, gw, gh, cornerR, true);
  const midHigh = computeLiquidGlassEdgeMaskAlpha(Math.round(band * 0.82), 750, gw, gh, cornerR, true);
  assert.ok(midLow > 0 && midLow < midHigh && midHigh < 1);

  assert.equal(computeLiquidGlassEdgeMaskAlpha(Math.round(band * 0.78), 750, gw, gh, cornerR, true), 1);
  assert.equal(computeLiquidGlassEdgeMaskAlpha(0, 750, gw, gh, cornerR, true), 1);
  // Outside rounded corner (sdf > 0): opaque so final destination-in rounded mask cuts at full w x h
  assert.equal(computeLiquidGlassEdgeMaskAlpha(2, 2, gw, gh, cornerR, true), 1);
});

test('Covers scroll-safe touch helpers separate vertical page scroll from deliberate tap & armed editing', () => {
  assert.equal(TOUCH_TAP_MAX_DIST_PX, 8);
  assert.equal(TOUCH_TAP_MAX_DURATION_MS, 380);
  assert.equal(TOUCH_SCROLL_DELTA_TOLERANCE_PX, 2);

  // Pointer type detection
  assert.equal(isTouchOrPenPointerType('touch'), true);
  assert.equal(isTouchOrPenPointerType('pen'), true);
  assert.equal(isTouchOrPenPointerType('mouse'), false);
  assert.equal(isTouchOrPenPointerType(undefined), false);

  // Touch browse mode keeps canvas scroll-safe until explicitly armed; mouse always drags directly
  assert.equal(shouldTreatCanvasTouchAsScrollBrowse('touch', false), true);
  assert.equal(shouldTreatCanvasTouchAsScrollBrowse('pen', false), true);
  assert.equal(shouldTreatCanvasTouchAsScrollBrowse('touch', true), false);
  assert.equal(shouldTreatCanvasTouchAsScrollBrowse('mouse', false), false);
  assert.equal(shouldTreatCanvasTouchAsScrollBrowse('mouse', true), false);

  // Deliberate quick tap selects cover cleanly
  assert.equal(isDeliberateTouchTap(0, 0, 120, false), true);
  assert.equal(isDeliberateTouchTap(5, 6, 200, false), true); // ~7.81 <= 8
  // Vertical scroll / drag / long press / page scroll delta must NOT trigger tap selection
  assert.equal(isDeliberateTouchTap(0, 12, 140, false), false);
  assert.equal(isDeliberateTouchTap(0, 2, 140, true), false);
  assert.equal(isDeliberateTouchTap(0, 0, 500, false), false);
  assert.equal(isDeliberateTouchTap(0, 0, -1, false), false);

  // Card-wide post-scroll click suppression
  assert.equal(shouldSuppressCardClickAfterScroll(3, 4, false), false); // dist 5 <= 8
  assert.equal(shouldSuppressCardClickAfterScroll(0, 15, false), true);
  assert.equal(shouldSuppressCardClickAfterScroll(0, 2, true), true);

  // Scroll snapshot delta tolerates sub-2px jitter and detects real element scroll
  const container = { scrollTop: 120, scrollLeft: 0 } as unknown as Element;
  const snapshots = [{ node: container, top: 120, left: 0 }];
  assert.equal(hasScrollOffsetsMoved(snapshots), false);
  (container as { scrollTop: number }).scrollTop = 121;
  assert.equal(hasScrollOffsetsMoved(snapshots), false);
  (container as { scrollTop: number }).scrollTop = 123;
  assert.equal(hasScrollOffsetsMoved(snapshots), true);
});

test('Dock Bar mask shape options generate identical SVG thumbnail geometry to Icon Studio without geometry drift', () => {
  for (const dockOpt of DOCK_ICON_SHAPE_OPTIONS) {
    const iconOpt = ICON_SHAPE_OPTIONS.find((o) => o.id === dockOpt.id);
    assert.ok(iconOpt, `Dock Bar shape "${dockOpt.id}" must exist in Icon Studio options`);
    assert.equal(dockOpt.label, iconOpt.label);
    const dockSvgPath = buildIconGeometrySvgPath(dockOpt.id, {
      viewBoxSize: 100,
      useOpticalBox: true,
    });
    const iconSvgPath = buildIconGeometrySvgPath(iconOpt.id, {
      viewBoxSize: 100,
      useOpticalBox: true,
    });
    assert.ok(dockSvgPath.length > 10);
    assert.equal(dockSvgPath, iconSvgPath);
  }
});

test('Edge-to-Edge UI constants include horizontal and vertical safe area insets', () => {
  // Mobile navigation bar must include bottom, left, and right safe area insets
  assert.ok(MOBILE_NAV_BAR.includes('safe-area-inset-bottom'));
  assert.ok(MOBILE_NAV_BAR.includes('safe-area-inset-left'));
  assert.ok(MOBILE_NAV_BAR.includes('safe-area-inset-right'));

  // Modal overlay must protect all 4 screen edges from camera cutout & system bars
  assert.ok(MODAL_OVERLAY.includes('safe-area-inset-top'));
  assert.ok(MODAL_OVERLAY.includes('safe-area-inset-bottom'));
  assert.ok(MODAL_OVERLAY.includes('safe-area-inset-left'));
  assert.ok(MODAL_OVERLAY.includes('safe-area-inset-right'));

  // Desktop sidebar aside must dynamically adapt to header height and bottom safe area
  assert.ok(SIDEBAR_ASIDE.includes('--cs-header-h'));
  assert.ok(SIDEBAR_ASIDE.includes('safe-area-inset-bottom'));
});

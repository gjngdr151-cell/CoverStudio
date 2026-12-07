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
import { buildAnalogFilmPlan, resolveFilmTextureSeed } from './coverRenderer';
import {
  COVER_STUDIO_WAVE_SVG_PATH,
  COVER_STUDIO_WAVE_VIEWBOX,
  drawCoverStudioWave,
} from './coverWaveLogo';
import { applyBrushStroke, autoCutout, findAlphaBounds, invertMask } from './cutout';
import {
  DEFAULT_DOCK_BAR_STYLE,
  DEFAULT_DOCK_ICON_STYLE,
  DEFAULT_DOCK_SETTINGS,
  DOCK_BLUR_PRESET,
  DOCK_CANVAS_H,
  DOCK_CANVAS_W,
  DOCK_ICON_SIZE,
  DOCK_LIQUID_PRESET,
  DOCK_PANEL_PRESETS,
  computeDockGlassVars,
  getDockExportFilename,
  getDockIconRadius,
  sanitizeDockSettings,
} from './dockRenderer';
import {
  DEFAULT_ICON_SETTINGS,
  ICON_PLATE_PRESETS,
  applyOverlayRelief,
  clampIconSize,
  computeIconFit,
  formatIconFilename,
  getIconShapeClipPath,
} from './iconRenderer';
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
  DEFAULT_LIQUID_ART_STATE,
  clampExportResolution,
  computePerfSummary,
  evaluateOrganicDisplacement,
  sanitizeLiquidArtState,
} from './liquidArt3d';
import {
  createCoalescedSaveRunner,
  isQuotaExceededError,
  sanitizeLiquidLayerTransform,
} from './storage';
import {
  buildLiquidLayerFilterString,
  cloneLiquidLayerEffects,
  createDefaultLiquidLayerEffects,
  hasCustomLiquidEffectsModified,
  resolveLiquidEffectFlags,
  sanitizeLiquidLayerEffects,
} from './liquidLayerEffects';
import { buildZipBytes, sanitizeFilename } from './zip';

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

test('iconRenderer clamps sizes, fits bounds, and applies 3D relief safely', () => {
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

  const dockName = getDockExportFilename('dock', DEFAULT_DOCK_SETTINGS);
  const iconName = getDockExportFilename('icon', DEFAULT_DOCK_SETTINGS);
  const bigIconName = getDockExportFilename('icon', { ...DEFAULT_DOCK_SETTINGS, iconSize: 500 });
  const styledIconName = getDockExportFilename('icon', {
    ...DEFAULT_DOCK_SETTINGS,
    iconSize: 256,
    iconStyle: { ...DEFAULT_DOCK_ICON_STYLE, bgMode: 'live', shape: 'squircle' },
  });
  assert.equal(dockName, `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-liquid-18p-3b.png`);
  assert.equal(iconName, `icon-${DOCK_ICON_SIZE}x${DOCK_ICON_SIZE}-liquid-18p-3b.png`);
  assert.equal(bigIconName, 'icon-500x500-liquid-18p-3b.png');
  assert.equal(styledIconName, 'icon-256x256-live-squircle.png');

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
  assert.equal(styledSanitized.iconStyle.bgMode, 'solid');
  assert.equal(styledSanitized.iconStyle.padding, 16);
  assert.equal(styledSanitized.iconStyle.solidColor, '#123456');
  assert.equal(styledSanitized.iconStyle.rimGloss, 100);
  assert.equal(styledSanitized.iconStyle.overlayStyle, 'neon');
  assert.equal(styledSanitized.iconStyle.overlayStyleLight, 360);
  assert.equal(styledSanitized.iconStyle.referenceGradient.style, 'ember');
  assert.equal(styledSanitized.iconStyle.referenceGradient.colors[0], '#aa1122');
  assert.equal(styledSanitized.iconStyle.referenceGradient.softness, 20);
  assert.equal(styledSanitized.iconStyle.referenceGradient.intensity, 150);

  assert.equal(DOCK_PANEL_PRESETS.length, 8);
  assert.ok(DOCK_PANEL_PRESETS.every((p) => p.box.w > 0));

  const panelDockName = getDockExportFilename('dock', {
    ...DEFAULT_DOCK_SETTINGS,
    barStyle: { ...DEFAULT_DOCK_BAR_STYLE, bgMode: 'panel', panelId: 'silverRim' },
  });
  const liveDockName = getDockExportFilename('dock', {
    ...DEFAULT_DOCK_SETTINGS,
    barStyle: { ...DEFAULT_DOCK_BAR_STYLE, bgMode: 'live', capsuleRadius: 44 },
  });
  assert.equal(panelDockName, `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-panel-silverRim.png`);
  assert.equal(liveDockName, `dock-${DOCK_CANVAS_W}x${DOCK_CANVAS_H}-live-r44.png`);

  const barSanitized = sanitizeDockSettings({
    barStyle: {
      bgMode: 'panel',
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
  assert.equal(barSanitized.barStyle.panelId, 'smokyAcrylic');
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

test('liquidArt3d sanitizes state, computes organic displacement, export clamp, and perf summary', () => {
  const s = sanitizeLiquidArtState({
    shape: 'invalid' as never,
    material: 'pearl',
    lightPreset: 'aurora',
    quality: 'mobile',
    rotX: 999,
    rotY: -999,
    posX: 10,
    posY: -10,
    scale: 5,
    organicWarp: 150,
    lightAngle: 480,
    lightIntensity: 0.01,
    envIntensity: 9,
  });
  assert.equal(s.shape, DEFAULT_LIQUID_ART_STATE.shape);
  assert.equal(s.material, 'pearl');
  assert.equal(s.lightPreset, 'aurora');
  assert.equal(s.quality, 'mobile');
  assert.equal(s.rotX, 180);
  assert.equal(s.rotY, -180);
  assert.equal(s.posX, 2);
  assert.equal(s.posY, -2);
  assert.equal(s.scale, 1.8);
  assert.equal(s.organicWarp, 100);
  assert.equal(s.lightAngle, 360);
  assert.equal(s.lightIntensity, 0.2);
  assert.equal(s.envIntensity, 3);

  assert.equal(evaluateOrganicDisplacement(1, 0, 0, 0, 0), 1);
  const d = evaluateOrganicDisplacement(0.577, 0.577, 0.577, 80, 1.2);
  assert.ok(d >= 0.45 && d <= 1.5);

  assert.equal(clampExportResolution(100, 4096), 512);
  assert.equal(clampExportResolution(8192, 4096), 4096);
  assert.equal(clampExportResolution(2000, 1024), 1024);

  const fast = computePerfSummary([16, 16.5, 17, 16.2, 16.8]);
  assert.equal(fast.samples, 5);
  assert.equal(fast.rating, 'excellent');
  assert.ok(fast.avgFps >= 55);

  const empty = computePerfSummary([]);
  assert.equal(empty.samples, 0);
  assert.equal(empty.avgFps, 0);

  const defLayer = sanitizeLiquidLayerTransform({});
  assert.deepEqual(defLayer, { offsetX: 0, offsetY: 0, scale: 0.88, rotation: 0 });
  const clampedLayer = sanitizeLiquidLayerTransform({
    offsetX: 9999,
    offsetY: -9999,
    scale: 10,
    rotation: -450,
  });
  assert.deepEqual(clampedLayer, { offsetX: 500, offsetY: -500, scale: 2.2, rotation: -180 });
  const minScale = sanitizeLiquidLayerTransform({ scale: 0.01, offsetX: 'bad', rotation: 270 });
  assert.deepEqual(minScale, { offsetX: 0, offsetY: 0, scale: 0.25, rotation: 180 });
});

test('liquidLayerEffects sanitizes legacy data, resolves modes, and builds deterministic filter strings', () => {
  // Backward compatibility: missing/null E5.2 effects hydrate cleanly to default inherit mode
  const def = sanitizeLiquidLayerEffects(undefined);
  assert.deepEqual(def, createDefaultLiquidLayerEffects());
  assert.equal(def.mode, 'inherit');
  assert.equal(def.inherited.colorMode, true);
  assert.equal(def.inherited.texture, true);
  assert.equal(hasCustomLiquidEffectsModified(def), false);

  // Clamping & invalid mode fallback
  const clamped = sanitizeLiquidLayerEffects({
    mode: 'bogus',
    inherited: { texture: false, grain: 'not-bool' },
    intensity: 200,
    brightness: 10,
    contrast: 999,
    saturation: -50,
    hue: 720,
    opacity: 1,
    blur: 99,
    glow: -5,
    shadow: 150,
    ambientMatch: 120,
  });
  assert.equal(clamped.mode, 'inherit');
  assert.equal(clamped.inherited.texture, false);
  assert.equal(clamped.inherited.grain, true);
  assert.equal(clamped.intensity, 100);
  assert.equal(clamped.brightness, 50);
  assert.equal(clamped.contrast, 160);
  assert.equal(clamped.saturation, 0);
  assert.equal(clamped.hue, 180);
  assert.equal(clamped.opacity, 15);
  assert.equal(clamped.blur, 16);
  assert.equal(clamped.glow, 0);
  assert.equal(clamped.shadow, 100);
  assert.equal(clamped.ambientMatch, 100);
  assert.equal(hasCustomLiquidEffectsModified(clamped), true);

  // Deep clone immutability for Undo/Redo safety
  const cloned = cloneLiquidLayerEffects(clamped);
  cloned.inherited.colorMode = false;
  assert.equal(clamped.inherited.colorMode, true);

  const photo = {
    brightness: 120,
    contrast: 110,
    saturation: 80,
    blur: 6,
    grayscale: true,
    duotone: false,
    duotoneDark: '#000000',
    duotoneLight: '#ffffff',
  };

  // Mode A: inherit uses cover color & grayscale, does NOT blur foreground 3D layer
  const rInherit = resolveLiquidEffectFlags({ ...def, mode: 'inherit' });
  const fInherit = buildLiquidLayerFilterString(rInherit, photo, 1);
  assert.ok(fInherit.includes('brightness(120%)'));
  assert.ok(fInherit.includes('grayscale(100%)'));
  assert.ok(!fInherit.includes('blur('));

  // Mode B: custom ignores cover grayscale/color and scales custom deltas by intensity
  const rCustom = resolveLiquidEffectFlags({
    ...def,
    mode: 'custom',
    intensity: 50,
    brightness: 140,
    hue: 80,
    blur: 8,
  });
  assert.equal(rCustom.inheritColor, false);
  assert.equal(rCustom.inheritTexture, false);
  const fCustom = buildLiquidLayerFilterString(rCustom, photo, 0.5);
  assert.ok(fCustom.includes('brightness(120%)')); // 100 + (140-100)*0.5
  assert.ok(fCustom.includes('hue-rotate(40deg)')); // 80*0.5
  assert.ok(fCustom.includes('blur(2.0px)')); // 8*0.5*0.5
  assert.ok(!fCustom.includes('grayscale'));

  // Mode C: combined merges cover color & custom adjustments multiplicatively
  const rCombined = resolveLiquidEffectFlags({
    ...def,
    mode: 'combined',
    intensity: 100,
    brightness: 125,
    hue: -30,
  });
  assert.equal(rCombined.inheritColor, true);
  assert.equal(rCombined.customActive, true);
  const fCombined = buildLiquidLayerFilterString(rCombined, photo, 1);
  assert.ok(fCombined.includes('brightness(150%)')); // 120% * 125% = 150%
  assert.ok(fCombined.includes('hue-rotate(-30deg)'));
  assert.ok(fCombined.includes('grayscale(100%)'));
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

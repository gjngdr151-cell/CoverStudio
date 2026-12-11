import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMonetCssVars,
  detectSystemDarkTheme,
  detectSystemPalette,
  getContrastRatio,
  getThemeButtonMeta,
  nextThemePreference,
  parseSystemPaletteJson,
  parseThemePreference,
  resolveIsDarkTheme,
  subscribeSystemPalette,
  syncAndroidThemeBridge,
  type AndroidSystemPalette,
} from './theme';

test('parseThemePreference defaults unknown or empty values to system', () => {
  assert.equal(parseThemePreference(null), 'system');
  assert.equal(parseThemePreference(undefined), 'system');
  assert.equal(parseThemePreference(''), 'system');
  assert.equal(parseThemePreference('auto'), 'system');
  assert.equal(parseThemePreference('system'), 'system');
  assert.equal(parseThemePreference('light'), 'light');
  assert.equal(parseThemePreference('dark'), 'dark');
});

test('resolveIsDarkTheme follows system when preference is system and respects manual overrides', () => {
  assert.equal(resolveIsDarkTheme('system', false), false);
  assert.equal(resolveIsDarkTheme('system', true), true);
  assert.equal(resolveIsDarkTheme('light', true), false);
  assert.equal(resolveIsDarkTheme('light', false), false);
  assert.equal(resolveIsDarkTheme('dark', false), true);
  assert.equal(resolveIsDarkTheme('dark', true), true);
});

test('nextThemePreference switches immediately from system and returns to system on second tap', () => {
  // System is dark: system -> light -> system
  assert.equal(nextThemePreference('system', true), 'light');
  assert.equal(nextThemePreference('light', true), 'system');
  // Manual matches system (e.g. OS switched to match user override): jumps to opposite
  assert.equal(nextThemePreference('dark', true), 'light');

  // System is light: system -> dark -> system
  assert.equal(nextThemePreference('system', false), 'dark');
  assert.equal(nextThemePreference('dark', false), 'system');
  assert.equal(nextThemePreference('light', false), 'dark');
});

test('detectSystemDarkTheme prefers AndroidTheme.isSystemDark when available, else falls back to matchMedia', () => {
  // Native bridge says light even if matchMedia says dark
  assert.equal(
    detectSystemDarkTheme({
      androidBridge: { isSystemDark: () => false },
      matchMedia: () => ({ matches: true }),
    }),
    false
  );
  // Native bridge says dark even if matchMedia says light
  assert.equal(
    detectSystemDarkTheme({
      androidBridge: { isSystemDark: () => true },
      matchMedia: () => ({ matches: false }),
    }),
    true
  );
  // No bridge -> matchMedia controls
  assert.equal(
    detectSystemDarkTheme({
      matchMedia: () => ({ matches: true }),
    }),
    true
  );
  assert.equal(
    detectSystemDarkTheme({
      matchMedia: () => ({ matches: false }),
    }),
    false
  );
  // Bridge throws -> gracefully falls back to matchMedia
  assert.equal(
    detectSystemDarkTheme({
      androidBridge: {
        isSystemDark: () => {
          throw new Error('bridge error');
        },
      },
      matchMedia: () => ({ matches: true }),
    }),
    true
  );
});

test('syncAndroidThemeBridge prefers setThemeMode and falls back to legacy setDark', () => {
  const calls: string[] = [];
  syncAndroidThemeBridge('system', true, {
    androidBridge: {
      setThemeMode: (mode, dark) => calls.push(`mode:${mode}:${dark}`),
      setDark: (dark) => calls.push(`dark:${dark}`),
    },
  });
  assert.deepEqual(calls, ['mode:system:true']);

  const legacyCalls: boolean[] = [];
  syncAndroidThemeBridge('light', false, {
    androidBridge: {
      setDark: (dark) => legacyCalls.push(dark),
    },
  });
  assert.deepEqual(legacyCalls, [false]);
});

test('getThemeButtonMeta provides clear Russian labels for all modes', () => {
  assert.equal(getThemeButtonMeta('system', true).label, 'Авто');
  assert.match(getThemeButtonMeta('system', true).ariaLabel, /системная.*тёмная/i);
  assert.equal(getThemeButtonMeta('system', false).label, 'Авто');
  assert.match(getThemeButtonMeta('system', false).ariaLabel, /системная.*светлая/i);
  assert.equal(getThemeButtonMeta('light', false).label, 'Светлая');
  assert.equal(getThemeButtonMeta('dark', true).label, 'Тёмная');
});

const SAMPLE_MONET_EMERALD: AndroidSystemPalette = {
  isMonet: true,
  source: 'android-monet',
  sdk: 34,
  accent1: {
    '100': '#a6f4c5',
    '200': '#6ce9a6',
    '300': '#32d583',
    '500': '#12b76a',
    '600': '#039855',
    '700': '#027a48',
    '900': '#054f31',
  },
  accent2: {
    '100': '#ccebe0',
    '200': '#99d7c2',
    '300': '#66c2a3',
    '500': '#359c7b',
    '600': '#287e62',
    '700': '#1f644d',
  },
  accent3: {
    '100': '#d0ebff',
    '200': '#a5d8ff',
    '300': '#74c0fc',
    '500': '#339af0',
    '600': '#1c7ed6',
    '700': '#1864ab',
  },
  neutral1: {
    '0': '#ffffff',
    '10': '#fbfdfc',
    '50': '#f2f6f4',
    '100': '#e4ebe7',
    '800': '#212925',
    '900': '#131815',
  },
  neutral2: {
    '100': '#dfe8e3',
    '200': '#c2d1c9',
    '300': '#98aba1',
    '700': '#46544d',
    '800': '#2f3a34',
  },
};

test('parseSystemPaletteJson parses valid Android 12+ JSON, normalizes 8-digit ARGB hex, and rejects malformed inputs', () => {
  assert.equal(parseSystemPaletteJson(null), null);
  assert.equal(parseSystemPaletteJson(''), null);
  assert.equal(parseSystemPaletteJson('{bad json'), null);
  assert.equal(parseSystemPaletteJson(JSON.stringify({ isMonet: false })), null);
  assert.equal(parseSystemPaletteJson(JSON.stringify({ isMonet: true, accent1: {}, neutral1: {} })), null);

  const rawWithArgb = JSON.stringify({
    isMonet: true,
    source: 'android-monet',
    sdk: 34,
    accent1: { '600': '#FF039855', '300': '32D583' },
    neutral1: { '50': '#fff2f6f4', '900': '#ff131815' },
  });
  const parsed = parseSystemPaletteJson(rawWithArgb);
  assert.ok(parsed);
  assert.equal(parsed.accent1['600'], '#039855');
  assert.equal(parsed.accent1['300'], '#32d583');
  assert.equal(parsed.neutral1['50'], '#f2f6f4');
  // Missing accent2/neutral2 gracefully inherit primary/neutral1 ramps
  assert.equal(parsed.accent2['600'], '#039855');
  assert.equal(parsed.neutral2['50'], '#f2f6f4');
});

test('computeMonetCssVars maps accent1/2/3 and neutral1/2 in both light and dark modes with WCAG AA button contrast', () => {
  const lightVars = computeMonetCssVars(SAMPLE_MONET_EMERALD, false);
  assert.equal(lightVars['--cs-bg'], '#f2f6f4');
  assert.equal(lightVars['--cs-accent'], '#027a48');
  assert.equal(lightVars['--cs-accent-fg'], '#ffffff');
  assert.equal(lightVars['--cs-accent2'], '#287e62');
  assert.equal(lightVars['--cs-accent3-text'], '#1864ab');
  assert.ok(
    getContrastRatio(lightVars['--cs-accent'], lightVars['--cs-accent-fg']) >= 4.5,
    'Light mode Monet primary button contrast should stay >= 4.5:1'
  );

  const darkVars = computeMonetCssVars(SAMPLE_MONET_EMERALD, true);
  assert.equal(darkVars['--cs-surface'], '#131815');
  assert.equal(darkVars['--cs-accent'], '#32d583');
  assert.equal(darkVars['--cs-accent2'], '#66c2a3');
  assert.equal(darkVars['--cs-accent3-text'], '#a5d8ff');
  // Bright pastel dark-mode accent MUST pick dark ink (#054f31) rather than white
  assert.equal(darkVars['--cs-accent-fg'], '#054f31');
  assert.ok(
    getContrastRatio(darkVars['--cs-accent'], darkVars['--cs-accent-fg']) >= 4.5,
    'Dark mode Monet pastel button contrast should stay >= 4.5:1'
  );

  // Extreme bright yellow wallpaper Monet accent
  const yellowPalette: AndroidSystemPalette = {
    ...SAMPLE_MONET_EMERALD,
    accent1: {
      '100': '#fef9c3',
      '200': '#fef08a',
      '300': '#fde047',
      '500': '#eab308',
      '600': '#ca8a04',
      '700': '#a16207',
      '900': '#422006',
    },
  };
  const yellowDarkVars = computeMonetCssVars(yellowPalette, true);
  assert.equal(yellowDarkVars['--cs-accent-fg'], '#422006');
  assert.ok(getContrastRatio(yellowDarkVars['--cs-accent'], yellowDarkVars['--cs-accent-fg']) >= 7);
});

test('Monet semantic text and accent labels keep readable contrast in both themes', () => {
  for (const [mode, vars] of [
    ['light', computeMonetCssVars(SAMPLE_MONET_EMERALD, false)],
    ['dark', computeMonetCssVars(SAMPLE_MONET_EMERALD, true)],
  ] as const) {
    for (const key of [
      '--cs-text',
      '--cs-text-muted',
      '--cs-accent-text',
      '--cs-accent2-text',
      '--cs-accent3-text',
    ]) {
      assert.ok(
        getContrastRatio(vars[key], vars['--cs-bg']) >= 4.5,
        `${mode} Monet ${key} should meet WCAG AA against the app background`
      );
    }
  }
});

test('detectSystemPalette reads AndroidTheme.getSystemPaletteJson safely', () => {
  assert.equal(detectSystemPalette({}), null);
  assert.equal(
    detectSystemPalette({
      androidBridge: {
        getSystemPaletteJson: () => {
          throw new Error('boom');
        },
      },
    }),
    null
  );
  const detected = detectSystemPalette({
    androidBridge: {
      getSystemPaletteJson: () => JSON.stringify(SAMPLE_MONET_EMERALD),
    },
  });
  assert.equal(detected?.accent1['600'], '#039855');
});

test('subscribeSystemPalette reacts to native push hook and deduplicates identical palettes', () => {
  const listeners = new Map<string, Set<(ev: unknown) => void>>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevDocument = (globalThis as { document?: unknown }).document;

  const mockWindow: Record<string, unknown> = {
    addEventListener: (type: string, fn: (ev: unknown) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (ev: unknown) => void) => {
      listeners.get(type)?.delete(fn);
    },
  };
  const mockDocument = {
    visibilityState: 'visible',
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  (globalThis as { window: unknown }).window = mockWindow;
  (globalThis as { document: unknown }).document = mockDocument;

  try {
    const received: Array<string | null> = [];
    const unsub = subscribeSystemPalette(
      (palette) => {
        received.push(palette?.accent1['600'] ?? null);
      },
      { androidBridge: { getSystemPaletteJson: () => '' } }
    );

    const hook = mockWindow.__csOnSystemPaletteChange as (raw: string | null) => void;
    assert.equal(typeof hook, 'function');

    hook(JSON.stringify(SAMPLE_MONET_EMERALD));
    hook(JSON.stringify(SAMPLE_MONET_EMERALD)); // duplicate ignored

    const coralPalette = {
      ...SAMPLE_MONET_EMERALD,
      accent1: { ...SAMPLE_MONET_EMERALD.accent1, '600': '#e11d48', '300': '#fb7185' },
    };
    hook(JSON.stringify(coralPalette));
    hook(''); // cleared back to null

    assert.deepEqual(received, ['#039855', '#e11d48', null]);
    unsub();
  } finally {
    (globalThis as { window: unknown }).window = prevWindow;
    (globalThis as { document: unknown }).document = prevDocument;
  }
});

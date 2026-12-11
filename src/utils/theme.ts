export type ThemePreference = 'system' | 'light' | 'dark';

export type MonetToneKey =
  | '0'
  | '10'
  | '50'
  | '100'
  | '200'
  | '300'
  | '400'
  | '500'
  | '600'
  | '700'
  | '800'
  | '900'
  | '1000';

export type MonetTonalRamp = Partial<Record<MonetToneKey, string>>;

export interface AndroidSystemPalette {
  isMonet: boolean;
  source: 'android-monet';
  sdk?: number;
  accent1: MonetTonalRamp;
  accent2: MonetTonalRamp;
  accent3: MonetTonalRamp;
  neutral1: MonetTonalRamp;
  neutral2: MonetTonalRamp;
}

export interface AndroidThemeBridge {
  isSystemDark?: () => boolean;
  setDark?: (isDark: boolean) => void;
  setThemeMode?: (mode: ThemePreference, isDark: boolean) => void;
  getSystemPaletteJson?: () => string;
}

export const THEME_TRANSITION_CLASS = 'cs-theme-transition';
export const THEME_TRANSITION_MS = 180;
export const SYSTEM_THEME_EVENT = 'cs-system-theme-change';
export const SYSTEM_PALETTE_EVENT = 'cs-system-palette-change';

const MONET_TONE_KEYS: readonly MonetToneKey[] = [
  '0',
  '10',
  '50',
  '100',
  '200',
  '300',
  '400',
  '500',
  '600',
  '700',
  '800',
  '900',
  '1000',
];

export const MONET_CSS_VAR_KEYS = [
  '--cs-bg',
  '--cs-surface',
  '--cs-surface-elevated',
  '--cs-surface-sheet',
  '--cs-surface-hover',
  '--cs-border',
  '--cs-border-strong',
  '--cs-border-subtle',
  '--cs-text',
  '--cs-text-muted',
  '--cs-track',
  '--cs-thumb-ring',
  '--cs-accent',
  '--cs-accent-hover',
  '--cs-accent-fg',
  '--cs-accent-soft',
  '--cs-accent-text',
  '--cs-accent-ring',
  '--cs-accent2',
  '--cs-accent2-hover',
  '--cs-accent2-soft',
  '--cs-accent2-text',
  '--cs-accent2-border',
  '--cs-accent3',
  '--cs-accent3-soft',
  '--cs-accent3-text',
  '--cs-overlay',
  '--cs-focus-ring',
  '--cs-selection-bg',
] as const;

/**
 * Parse a persisted theme preference value. Any unknown, empty, or legacy
 * value defaults to `'system'` so the app automatically follows the Android
 * / OS theme unless the user explicitly overrides it.
 */
export function parseThemePreference(raw: string | null | undefined): ThemePreference {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return 'system';
}

/**
 * Resolve whether dark mode should be active for a given preference and
 * current system dark-mode flag.
 */
export function resolveIsDarkTheme(
  preference: ThemePreference,
  systemIsDark: boolean
): boolean {
  if (preference === 'dark') return true;
  if (preference === 'light') return false;
  return systemIsDark;
}

/**
 * Compute the next theme preference when the user taps the single header
 * theme button:
 * - `'system'` → switches immediately to the opposite of the current system theme
 * - opposite manual override → returns to `'system'` (auto-follow Android theme)
 * - manual override matching current system → switches to the opposite theme
 */
export function nextThemePreference(
  current: ThemePreference,
  systemIsDark: boolean
): ThemePreference {
  if (current === 'system') {
    return systemIsDark ? 'light' : 'dark';
  }
  const opposite: ThemePreference = systemIsDark ? 'light' : 'dark';
  if (current === opposite) {
    return 'system';
  }
  return opposite;
}

/**
 * Short Russian label and accessible description for the header theme button.
 */
export function getThemeButtonMeta(
  preference: ThemePreference,
  isDark: boolean
): { label: string; ariaLabel: string; title: string } {
  if (preference === 'system') {
    const nextName = isDark ? 'светлую' : 'тёмную';
    return {
      label: 'Авто',
      ariaLabel: `Тема: системная (${isDark ? 'тёмная' : 'светлая'}). Нажмите, чтобы включить ${nextName}`,
      title: `Системная тема (${isDark ? 'тёмная' : 'светлая'}) · нажмите для ручного переключения`,
    };
  }
  if (preference === 'light') {
    return {
      label: 'Светлая',
      ariaLabel: 'Тема: светлая. Нажмите, чтобы вернуться к системной теме',
      title: 'Светлая тема · нажмите для возврата к системной',
    };
  }
  return {
    label: 'Тёмная',
    ariaLabel: 'Тема: тёмная. Нажмите, чтобы вернуться к системной теме',
    title: 'Тёмная тема · нажмите для возврата к системной',
  };
}

interface MediaQueryLike {
  matches: boolean;
  addEventListener?: (type: 'change', listener: (e: { matches: boolean }) => void) => void;
  removeEventListener?: (type: 'change', listener: (e: { matches: boolean }) => void) => void;
  addListener?: (listener: (e: { matches: boolean }) => void) => void;
  removeListener?: (listener: (e: { matches: boolean }) => void) => void;
}

export interface ThemeEnvironment {
  androidBridge?: AndroidThemeBridge;
  matchMedia?: (query: string) => MediaQueryLike | null;
}

function getDefaultEnv(): ThemeEnvironment {
  if (typeof window === 'undefined') return {};
  const w = window as unknown as {
    AndroidTheme?: AndroidThemeBridge;
    matchMedia?: (q: string) => MediaQueryLike;
  };
  return {
    androidBridge: w.AndroidTheme,
    matchMedia: typeof w.matchMedia === 'function' ? (q) => w.matchMedia!(q) : undefined,
  };
}

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const six = /^#?([0-9a-fA-F]{6})$/.exec(trimmed);
  if (six) return `#${six[1].toLowerCase()}`;
  const eight = /^#?([0-9a-fA-F]{8})$/.exec(trimmed);
  if (eight) return `#${eight[1].slice(2).toLowerCase()}`;
  return null;
}

function sanitizeMonetRamp(raw: unknown): MonetTonalRamp {
  const out: MonetTonalRamp = {};
  if (!raw || typeof raw !== 'object') return out;
  const rec = raw as Record<string, unknown>;
  for (const key of MONET_TONE_KEYS) {
    const normalized = normalizeHexColor(rec[key]);
    if (normalized) {
      out[key] = normalized;
    }
  }
  return out;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex) ?? '#2563eb';
  const n = parseInt(clean.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixHexColors(hexA: string, hexB: string, ratioB: number): string {
  const [ar, ag, ab] = parseHexRgb(hexA);
  const [br, bg, bb] = parseHexRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  const inv = 1 - t;
  const r = Math.round(ar * inv + br * t);
  const g = Math.round(ag * inv + bg * t);
  const b = Math.round(ab * inv + bb * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  const cleanAlpha = Number(a.toFixed(3));
  return `rgba(${r}, ${g}, ${b}, ${cleanAlpha})`;
}

export function getRelativeLuminance(hex: string): number {
  const [r8, g8, b8] = parseHexRgb(hex);
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r8) + 0.7152 * toLin(g8) + 0.0722 * toLin(b8);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

export function pickReadableForeground(
  bgHex: string,
  lightInk = '#ffffff',
  darkInk = '#111319'
): string {
  return getContrastRatio(bgHex, lightInk) >= getContrastRatio(bgHex, darkInk)
    ? lightInk
    : darkInk;
}

/**
 * Parse and validate an Android Material You / Monet system palette payload.
 */
export function parseSystemPaletteJson(
  raw: string | AndroidSystemPalette | null | undefined
): AndroidSystemPalette | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  if (rec.isMonet !== true) return null;

  const accent1 = sanitizeMonetRamp(rec.accent1);
  const accent2 = sanitizeMonetRamp(rec.accent2);
  const accent3 = sanitizeMonetRamp(rec.accent3);
  const neutral1 = sanitizeMonetRamp(rec.neutral1);
  const neutral2 = sanitizeMonetRamp(rec.neutral2);

  const hasPrimaryAccent = Boolean(accent1['500'] || accent1['600'] || accent1['300'] || accent1['200']);
  const hasNeutralBase = Boolean(neutral1['50'] || neutral1['900'] || neutral1['10'] || neutral1['100']);
  if (!hasPrimaryAccent || !hasNeutralBase) {
    return null;
  }

  return {
    isMonet: true,
    source: 'android-monet',
    sdk: typeof rec.sdk === 'number' ? rec.sdk : undefined,
    accent1,
    accent2: Object.keys(accent2).length ? accent2 : accent1,
    accent3: Object.keys(accent3).length ? accent3 : (Object.keys(accent2).length ? accent2 : accent1),
    neutral1,
    neutral2: Object.keys(neutral2).length ? neutral2 : neutral1,
  };
}

/**
 * Compute full semantic Cover Studio CSS variables from an Android Monet tonal palette.
 * Ensures WCAG AA foreground contrast on filled primary buttons (`--cs-accent-fg`)
 * and consistent tonal hierarchy in both light and dark modes.
 */
export function computeMonetCssVars(
  palette: AndroidSystemPalette,
  isDark: boolean
): Record<string, string> {
  const { accent1, accent2, accent3, neutral1, neutral2 } = palette;

  if (isDark) {
    const n50 = neutral1['50'] ?? '#f4f4f5';
    const n800 = neutral1['800'] ?? '#262832';
    const n900 = neutral1['900'] ?? '#14161c';
    const n2_100 = neutral2['100'] ?? neutral1['100'] ?? '#e4e4e7';
    const n2_300 = neutral2['300'] ?? neutral1['300'] ?? '#a1a1aa';
    const n2_700 = neutral2['700'] ?? neutral1['700'] ?? '#3f3f46';

    const a1Base = accent1['300'] ?? accent1['200'] ?? accent1['400'] ?? '#60a5fa';
    const a1Bright = accent1['200'] ?? accent1['100'] ?? a1Base;
    const a1Ink = accent1['900'] ?? '#0d111a';

    const a2Base = accent2['300'] ?? accent2['200'] ?? accent2['400'] ?? a1Base;
    const a2Bright = accent2['200'] ?? accent2['100'] ?? a2Base;

    const a3Base = accent3['300'] ?? accent3['200'] ?? accent3['400'] ?? a2Base;
    const a3Bright = accent3['200'] ?? accent3['100'] ?? a3Base;

    return {
      '--cs-bg': mixHexColors(n900, '#000000', 0.45),
      '--cs-surface': n900,
      '--cs-surface-elevated': mixHexColors(n900, n800, 0.34),
      '--cs-surface-sheet': mixHexColors(n900, n800, 0.14),
      '--cs-surface-hover': mixHexColors(n900, n800, 0.62),
      '--cs-border': hexToRgba(n2_100, 0.13),
      '--cs-border-strong': hexToRgba(n2_100, 0.22),
      '--cs-border-subtle': hexToRgba(n2_100, 0.08),
      '--cs-text': n50,
      '--cs-text-muted': n2_300,
      '--cs-track': n2_700,
      '--cs-thumb-ring': n900,
      '--cs-accent': a1Base,
      '--cs-accent-hover': a1Bright,
      '--cs-accent-fg': pickReadableForeground(a1Base, '#ffffff', a1Ink),
      '--cs-accent-soft': hexToRgba(a1Base, 0.16),
      '--cs-accent-text': a1Bright,
      '--cs-accent-ring': hexToRgba(a1Base, 0.36),
      '--cs-accent2': a2Base,
      '--cs-accent2-hover': a2Bright,
      '--cs-accent2-soft': hexToRgba(a2Base, 0.16),
      '--cs-accent2-text': a2Bright,
      '--cs-accent2-border': hexToRgba(a2Base, 0.34),
      '--cs-accent3': a3Base,
      '--cs-accent3-soft': hexToRgba(a3Base, 0.16),
      '--cs-accent3-text': a3Bright,
      '--cs-overlay': 'rgba(0, 0, 0, 0.7)',
      '--cs-focus-ring': hexToRgba(a1Base, 0.65),
      '--cs-selection-bg': hexToRgba(a1Base, 0.3),
    };
  }

  const n0 = neutral1['0'] ?? '#ffffff';
  const n10 = neutral1['10'] ?? '#fcfcfd';
  const n50 = neutral1['50'] ?? '#f4f5f8';
  const n100 = neutral1['100'] ?? '#e8eaf0';
  const n900 = neutral1['900'] ?? '#18181b';
  const n2_200 = neutral2['200'] ?? neutral1['200'] ?? '#d4d4d8';
  const n2_700 = neutral2['700'] ?? neutral1['700'] ?? '#52525b';
  const n2_800 = neutral2['800'] ?? neutral1['800'] ?? '#3f3f46';

  const a1Mid = accent1['500'] ?? accent1['600'] ?? '#2563eb';
  const a1MainRaw = accent1['600'] ?? a1Mid;
  const a1Deep = accent1['700'] ?? a1MainRaw;
  const a1Darker = accent1['800'] ?? a1Deep;
  let a1Main = a1MainRaw;
  let a1Hover = a1Deep;
  let a1Fg = '#ffffff';
  if (getContrastRatio(a1MainRaw, '#ffffff') >= 4.5) {
    a1Main = a1MainRaw;
    a1Hover = a1Deep;
    a1Fg = '#ffffff';
  } else if (getContrastRatio(a1Deep, '#ffffff') >= 4.5) {
    a1Main = a1Deep;
    a1Hover = a1Darker;
    a1Fg = '#ffffff';
  } else {
    a1Main = a1MainRaw;
    a1Hover = a1Deep;
    a1Fg = pickReadableForeground(a1MainRaw, '#ffffff', n900);
  }

  const a2Mid = accent2['500'] ?? accent2['600'] ?? a1Mid;
  const a2Main = accent2['600'] ?? a2Mid;
  const a2Deep = accent2['700'] ?? a2Main;

  const a3Mid = accent3['500'] ?? accent3['600'] ?? a2Mid;
  const a3Main = accent3['600'] ?? a3Mid;
  const a3Deep = accent3['700'] ?? a3Main;

  return {
    '--cs-bg': n50,
    '--cs-surface': mixHexColors(n0, n10, 0.25),
    '--cs-surface-elevated': mixHexColors(n10, n50, 0.55),
    '--cs-surface-sheet': n0,
    '--cs-surface-hover': mixHexColors(n50, n100, 0.55),
    '--cs-border': hexToRgba(n2_800, 0.14),
    '--cs-border-strong': hexToRgba(n2_800, 0.24),
    '--cs-border-subtle': hexToRgba(n2_800, 0.08),
    '--cs-text': n900,
    '--cs-text-muted': n2_700,
    '--cs-track': n2_200,
    '--cs-thumb-ring': n0,
    '--cs-accent': a1Main,
    '--cs-accent-hover': a1Hover,
    '--cs-accent-fg': a1Fg,
    '--cs-accent-soft': hexToRgba(a1Mid, 0.12),
    '--cs-accent-text': a1Deep,
    '--cs-accent-ring': hexToRgba(a1Mid, 0.35),
    '--cs-accent2': a2Main,
    '--cs-accent2-hover': a2Deep,
    '--cs-accent2-soft': hexToRgba(a2Mid, 0.12),
    '--cs-accent2-text': a2Deep,
    '--cs-accent2-border': hexToRgba(a2Mid, 0.34),
    '--cs-accent3': a3Main,
    '--cs-accent3-soft': hexToRgba(a3Mid, 0.12),
    '--cs-accent3-text': a3Deep,
    '--cs-overlay': hexToRgba(mixHexColors(n900, '#000000', 0.65), 0.56),
    '--cs-focus-ring': hexToRgba(a1Main, 0.65),
    '--cs-selection-bg': hexToRgba(a1Mid, 0.28),
  };
}

/**
 * Read the Android 12+ Material You / Monet dynamic palette from `AndroidTheme`.
 * Returns `null` on browsers or Android < 12 so the app cleanly uses Cover Studio defaults.
 */
export function detectSystemPalette(
  env: ThemeEnvironment = getDefaultEnv()
): AndroidSystemPalette | null {
  try {
    if (env.androidBridge && typeof env.androidBridge.getSystemPaletteJson === 'function') {
      const raw = env.androidBridge.getSystemPaletteJson();
      return parseSystemPaletteJson(raw);
    }
  } catch {
    // Non-fatal fallback
  }
  return null;
}

/**
 * Detect the current OS / Android system dark-mode state.
 * Prefers the native Android WebView bridge when available (reliable across all
 * Android WebView versions and live `uiMode` changes), and falls back to
 * standard CSS `prefers-color-scheme: dark`.
 */
export function detectSystemDarkTheme(env: ThemeEnvironment = getDefaultEnv()): boolean {
  try {
    if (env.androidBridge && typeof env.androidBridge.isSystemDark === 'function') {
      return Boolean(env.androidBridge.isSystemDark());
    }
  } catch {
    // Fall back to prefers-color-scheme below.
  }

  try {
    const mq = env.matchMedia?.('(prefers-color-scheme: dark)');
    if (mq && typeof mq.matches === 'boolean') {
      return mq.matches;
    }
  } catch {
    // Ignore unsupported matchMedia environments.
  }

  return false;
}

/**
 * Sync the active theme & preference back to the native Android WebView bridge
 * so status bar, navigation bar, window background, and cold-launch state stay
 * seamlessly aligned.
 */
export function syncAndroidThemeBridge(
  preference: ThemePreference,
  isDark: boolean,
  env: ThemeEnvironment = getDefaultEnv()
): void {
  try {
    const bridge = env.androidBridge;
    if (!bridge) return;
    if (typeof bridge.setThemeMode === 'function') {
      bridge.setThemeMode(preference, isDark);
    } else if (typeof bridge.setDark === 'function') {
      bridge.setDark(isDark);
    }
  } catch {
    // Non-fatal in browser / restricted WebView contexts.
  }
}

/**
 * Subscribe to live system color-scheme updates from BOTH:
 * 1. Standard CSS `window.matchMedia('(prefers-color-scheme: dark)')`
 * 2. Native Android WebView `onConfigurationChanged` (`window.__csOnSystemThemeChange`
 *    and `cs-system-theme-change` CustomEvent)
 */
export function subscribeSystemTheme(onChange: (isDark: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const w = window as unknown as Window & {
    __csOnSystemThemeChange?: (isDark: boolean) => void;
    AndroidTheme?: AndroidThemeBridge;
  };

  let lastValue = detectSystemDarkTheme();
  const emit = (next: boolean) => {
    const normalized = Boolean(next);
    if (normalized === lastValue) return;
    lastValue = normalized;
    onChange(normalized);
  };

  // 1. matchMedia('(prefers-color-scheme: dark)')
  let mq: MediaQueryLike | null = null;
  const handleMediaChange = (e: { matches: boolean }) => emit(e.matches);
  try {
    if (typeof window.matchMedia === 'function') {
      mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', handleMediaChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(handleMediaChange);
      }
    }
  } catch {
    mq = null;
  }

  // 2. Android WebView native hook + CustomEvent
  const prevHook = w.__csOnSystemThemeChange;
  w.__csOnSystemThemeChange = (isDark: boolean) => {
    emit(isDark);
    if (typeof prevHook === 'function') {
      try {
        prevHook(isDark);
      } catch {
        // Ignore previous hook errors.
      }
    }
  };

  const handleCustomEvent = (e: Event) => {
    const detail = (e as CustomEvent<{ isDark?: boolean }>).detail;
    if (detail && typeof detail.isDark === 'boolean') {
      emit(detail.isDark);
    }
  };
  window.addEventListener(SYSTEM_THEME_EVENT, handleCustomEvent);

  // 3. Re-sync when returning to foreground (covers Android split-screen / quick-settings toggles)
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      emit(detectSystemDarkTheme());
    }
  };
  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    if (mq) {
      try {
        if (typeof mq.removeEventListener === 'function') {
          mq.removeEventListener('change', handleMediaChange);
        } else if (typeof mq.removeListener === 'function') {
          mq.removeListener(handleMediaChange);
        }
      } catch {
        // Ignore cleanup errors.
      }
    }
    w.__csOnSystemThemeChange = prevHook;
    window.removeEventListener(SYSTEM_THEME_EVENT, handleCustomEvent);
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}

/**
 * Subscribe to live Android Material You / Monet dynamic palette changes via:
 * 1. Native Android push hook (`window.__csOnSystemPaletteChange(jsonStringOrObject)`)
 * 2. DOM `cs-system-palette-change` CustomEvent
 * 3. Returning to foreground (`visibilitychange` / `focus`), re-reading `AndroidTheme.getSystemPaletteJson()`
 */
export function subscribeSystemPalette(
  onChange: (palette: AndroidSystemPalette | null) => void,
  env?: ThemeEnvironment
): () => void {
  if (typeof window === 'undefined') return () => {};

  const w = window as unknown as Window & {
    __csOnSystemPaletteChange?: (raw: string | AndroidSystemPalette | null | undefined) => void;
  };

  let lastSerialized = JSON.stringify(detectSystemPalette(env));

  const emitRaw = (raw: string | AndroidSystemPalette | null | undefined) => {
    const parsed = parseSystemPaletteJson(raw);
    const serialized = JSON.stringify(parsed);
    if (serialized === lastSerialized) return;
    lastSerialized = serialized;
    onChange(parsed);
  };

  const prevHook = w.__csOnSystemPaletteChange;
  w.__csOnSystemPaletteChange = (raw) => {
    emitRaw(raw);
    if (typeof prevHook === 'function') {
      try {
        prevHook(raw);
      } catch {
        // Ignore previous hook errors.
      }
    }
  };

  const handleCustomEvent = (e: Event) => {
    const detail = (e as CustomEvent<string | AndroidSystemPalette | null | undefined>).detail;
    emitRaw(detail ?? null);
  };
  window.addEventListener(SYSTEM_PALETTE_EVENT, handleCustomEvent);

  const handleForegroundSync = () => {
    if (document.visibilityState === 'visible') {
      const next = detectSystemPalette(env);
      const serialized = JSON.stringify(next);
      if (serialized !== lastSerialized) {
        lastSerialized = serialized;
        onChange(next);
      }
    }
  };
  document.addEventListener('visibilitychange', handleForegroundSync);
  window.addEventListener('focus', handleForegroundSync);

  return () => {
    w.__csOnSystemPaletteChange = prevHook;
    window.removeEventListener(SYSTEM_PALETTE_EVENT, handleCustomEvent);
    document.removeEventListener('visibilitychange', handleForegroundSync);
    window.removeEventListener('focus', handleForegroundSync);
  };
}

let themeTransitionTimer: number | null = null;

/**
 * Enable the coordinated short-lived theme cross-fade class on `<html>` while
 * toggling `.dark` and/or applying Android Monet dynamic CSS variables.
 * Automatically skipped during slider drag focus mode and `prefers-reduced-motion: reduce`.
 */
export function applyDocumentTheme(
  isDark: boolean,
  animate: boolean,
  palette: AndroidSystemPalette | null = detectSystemPalette()
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const currentlyDark = root.classList.contains('dark');
  const prevPaletteSig = root.getAttribute('data-cs-palette-sig') ?? '';
  const nextPaletteSig = palette
    ? [
        palette.accent1['600'] ?? '',
        palette.accent1['300'] ?? '',
        palette.accent2['600'] ?? '',
        palette.accent2['300'] ?? '',
        palette.accent3['600'] ?? '',
        palette.neutral1['50'] ?? '',
        palette.neutral1['900'] ?? '',
      ].join('|')
    : '';
  const changed = currentlyDark !== isDark || prevPaletteSig !== nextPaletteSig;

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const animatorScaleRaw =
    typeof window !== 'undefined'
      ? Number.parseFloat(window.getComputedStyle(root).getPropertyValue('--cs-motion-animator-scale'))
      : 1;
  const animatorScale = Number.isFinite(animatorScaleRaw) ? Math.max(0, animatorScaleRaw) : 1;
  const sliderActive = document.body?.classList.contains('cs-slider-active') ?? false;

  if (animate && changed && !reducedMotion && !sliderActive && animatorScale > 0) {
    root.classList.add(THEME_TRANSITION_CLASS);
    if (themeTransitionTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(themeTransitionTimer);
    }
    if (typeof window !== 'undefined') {
      themeTransitionTimer = window.setTimeout(() => {
        root.classList.remove(THEME_TRANSITION_CLASS);
        themeTransitionTimer = null;
      }, THEME_TRANSITION_MS * animatorScale + 32);
    }
  } else if (!animate || reducedMotion || sliderActive || animatorScale === 0) {
    root.classList.remove(THEME_TRANSITION_CLASS);
  }

  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';

  if (palette) {
    const vars = computeMonetCssVars(palette, isDark);
    for (const [prop, val] of Object.entries(vars)) {
      root.style.setProperty(prop, val);
    }
    root.setAttribute('data-cs-monet', '1');
    root.setAttribute('data-cs-palette-sig', nextPaletteSig);
  } else {
    for (const prop of MONET_CSS_VAR_KEYS) {
      root.style.removeProperty(prop);
    }
    root.removeAttribute('data-cs-monet');
    root.removeAttribute('data-cs-palette-sig');
  }
}

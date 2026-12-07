export type ThemePreference = 'system' | 'light' | 'dark';

export interface AndroidThemeBridge {
  isSystemDark?: () => boolean;
  setDark?: (isDark: boolean) => void;
  setThemeMode?: (mode: ThemePreference, isDark: boolean) => void;
}

export const THEME_TRANSITION_CLASS = 'cs-theme-transition';
export const THEME_TRANSITION_MS = 300;
export const SYSTEM_THEME_EVENT = 'cs-system-theme-change';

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

let themeTransitionTimer: number | null = null;

/**
 * Enable the coordinated short-lived theme cross-fade class on `<html>` while
 * toggling `.dark`. Automatically skipped during slider drag focus mode and
 * when `prefers-reduced-motion: reduce` is enabled.
 */
export function applyDocumentTheme(isDark: boolean, animate: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const currentlyDark = root.classList.contains('dark');
  const changed = currentlyDark !== isDark;

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sliderActive = document.body?.classList.contains('cs-slider-active') ?? false;

  if (animate && changed && !reducedMotion && !sliderActive) {
    root.classList.add(THEME_TRANSITION_CLASS);
    if (themeTransitionTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(themeTransitionTimer);
    }
    if (typeof window !== 'undefined') {
      themeTransitionTimer = window.setTimeout(() => {
        root.classList.remove(THEME_TRANSITION_CLASS);
        themeTransitionTimer = null;
      }, THEME_TRANSITION_MS);
    }
  } else if (!animate || reducedMotion || sliderActive) {
    root.classList.remove(THEME_TRANSITION_CLASS);
  }

  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';
}

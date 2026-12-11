export interface SystemAnimationScales {
  animator: number;
  window: number;
  transition: number;
}

export interface AndroidMotionBridge {
  getAnimationScalesJson?: () => string;
}

export interface MotionEnvironment {
  androidBridge?: AndroidMotionBridge;
}

export const DEFAULT_SYSTEM_ANIMATION_SCALES: SystemAnimationScales = {
  animator: 1,
  window: 1,
  transition: 1,
};

const MAX_ANDROID_ANIMATION_SCALE = 10;

function normalizeScale(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.min(MAX_ANDROID_ANIMATION_SCALE, Math.max(0, value));
}

/** Parse the three live Android Developer options scales without inventing values. */
export function parseSystemAnimationScales(raw: unknown): SystemAnimationScales {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return { ...DEFAULT_SYSTEM_ANIMATION_SCALES };
    }
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_SYSTEM_ANIMATION_SCALES };
  }

  const record = value as Record<string, unknown>;
  return {
    animator: normalizeScale(record.animator),
    window: normalizeScale(record.window),
    transition: normalizeScale(record.transition),
  };
}

/** Apply native Android scale values to CSS so every CSS motion token can use them. */
export function applySystemAnimationScales(
  raw: unknown,
  rootStyle?: { setProperty: (name: string, value: string) => void }
): SystemAnimationScales {
  const scales = parseSystemAnimationScales(raw);
  const target =
    rootStyle ??
    (typeof document !== 'undefined' ? document.documentElement.style : undefined);

  if (target) {
    target.setProperty('--cs-motion-animator-scale', String(scales.animator));
    target.setProperty('--cs-motion-window-scale', String(scales.window));
    target.setProperty('--cs-motion-transition-scale', String(scales.transition));
  }

  return scales;
}

/**
 * Connect the native Android bridge to CSS. Android pushes changes immediately;
 * visibility sync is a fallback for devices that defer ContentObserver delivery.
 */
export function installSystemMotionSettings(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const w = window as Window & {
    AndroidMotion?: AndroidMotionBridge;
    __csOnSystemAnimationScalesChange?: (raw: string) => void;
  };

  const readAndApply = () => {
    try {
      const raw = w.AndroidMotion?.getAnimationScalesJson?.();
      if (typeof raw === 'string') applySystemAnimationScales(raw);
    } catch {
      // Browser preview / older WebView: retain the standard 1x defaults.
    }
  };

  readAndApply();

  const previousHook = w.__csOnSystemAnimationScalesChange;
  w.__csOnSystemAnimationScalesChange = (raw: string) => {
    applySystemAnimationScales(raw);
    if (typeof previousHook === 'function') {
      try {
        previousHook(raw);
      } catch {
        // Do not let a previous observer break native settings synchronization.
      }
    }
  };

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') readAndApply();
  };
  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('focus', readAndApply);

  return () => {
    w.__csOnSystemAnimationScalesChange = previousHook;
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('focus', readAndApply);
  };
}

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import type { ReferenceGradientConfig, ToastItem } from '../types/studio';
import { renderLiveGradient } from './color';
import { LIVE_GRADIENT_PRESETS } from './presets';

export const BTN_SECONDARY =
  'min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-40 whitespace-nowrap';

export const SELECT_CLASS =
  'w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs font-medium focus:outline-none focus:border-blue-500';

export const CHECKERBOARD_STYLE: CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(128,128,136,0.18) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,136,0.18) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,136,0.18) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,136,0.18) 75%)',
  backgroundSize: '20px 20px',
  backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
};

const THUMB_SIZE = 96;
const THUMB_FIELD_RES = 72;
const thumbCache = new Map<string, HTMLCanvasElement>();

export function getCachedLiveThumb(config: ReferenceGradientConfig, seed: number): HTMLCanvasElement | null {
  const key = `${config.style}|${config.colors[0]}|${config.colors[1]}|${config.colors[2]}|${config.softness}|${config.intensity}`;
  const hit = thumbCache.get(key);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = THUMB_SIZE;
  canvas.height = THUMB_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  renderLiveGradient(ctx, config, seed, {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    fieldRes: THUMB_FIELD_RES,
  });

  if (thumbCache.size > 48) {
    const oldest = thumbCache.keys().next().value;
    if (oldest !== undefined) {
      const oldCanvas = thumbCache.get(oldest);
      thumbCache.delete(oldest);
      if (oldCanvas) {
        oldCanvas.width = 0;
        oldCanvas.height = 0;
      }
    }
  }
  thumbCache.set(key, canvas);
  return canvas;
}

export function scheduleLiveThumbRender(
  enabled: boolean,
  activeRefConfig: ReferenceGradientConfig,
  canvasMap: Record<string, HTMLCanvasElement | null>
): () => void {
  if (!enabled) return () => {};
  let cancelled = false;
  let rafId = 0;
  let idx = 0;
  const tasks = LIVE_GRADIENT_PRESETS.map((preset, i) => ({
    id: preset.id,
    idx: i,
    cfg:
      activeRefConfig.style === preset.id
        ? activeRefConfig
        : {
            style: preset.id,
            colors: preset.defaults,
            softness: 72,
            intensity: 100,
          },
  }));

  const step = () => {
    if (cancelled) return;
    const start = performance.now();
    while (idx < tasks.length) {
      const task = tasks[idx++];
      const canvas = canvasMap[task.id];
      if (!canvas) continue;
      const thumb = getCachedLiveThumb(task.cfg, 23063 + task.idx * 7919);
      if (!thumb) continue;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(thumb, 0, 0, canvas.width, canvas.height);
      }
      if (performance.now() - start >= 12) break;
    }
    if (!cancelled && idx < tasks.length) {
      rafId = requestAnimationFrame(step);
    }
  };

  step();
  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
  };
}

export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const pushToast = useCallback((text: string, tone: ToastItem['tone'] = 'info') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3000);
  }, []);
  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);
  const clearToasts = useCallback(() => {
    setToasts([]);
  }, []);
  return { toasts, pushToast, dismissToast, clearToasts };
}

export function useIsDesktop(onMatchDesktop?: () => void): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (ev: MediaQueryListEvent) => {
      setIsDesktop(ev.matches);
      if (ev.matches) onMatchDesktop?.();
    };
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [onMatchDesktop]);

  return isDesktop;
}

export function useEscapeKey(active: boolean, onEscape: () => void): void {
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [active, onEscape]);
}

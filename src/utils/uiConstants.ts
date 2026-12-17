import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import type { ReferenceGradientConfig, ToastItem } from '../types/studio';
import { renderLiveGradient } from './color';
import { LIVE_GRADIENT_PRESETS } from './presets';

export const BTN_PRIMARY =
  'min-h-[42px] px-4 rounded-[14px] bg-[var(--cs-accent)] hover:bg-[var(--cs-accent-hover)] text-[var(--cs-accent-fg)] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all disabled:opacity-40 whitespace-nowrap shadow-sm';

export const BTN_SECONDARY =
  'min-h-[42px] px-3.5 rounded-[14px] border border-[var(--cs-border)] bg-[var(--cs-surface)] text-[var(--cs-text)] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[var(--cs-surface-hover)] hover:border-[var(--cs-border-strong)] transition-all disabled:opacity-40 whitespace-nowrap';

export const BTN_ACCENT2_SOFT =
  'min-h-[42px] px-3.5 rounded-[14px] border border-[var(--cs-accent2-border)] bg-[var(--cs-accent2-soft)] text-[var(--cs-accent2-text)] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:brightness-95 dark:hover:brightness-110 transition-all disabled:opacity-40 whitespace-nowrap';

export const BTN_GHOST_ICON =
  'min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-[13px] text-[var(--cs-text-muted)] hover:bg-[var(--cs-accent-soft)] hover:text-[var(--cs-accent-text)] transition-all disabled:opacity-40';

export const SEG_TRACK =
  'inline-grid p-1 rounded-[16px] border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] gap-1';

export const SEG_ITEM =
  'min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap';

export const SEG_ITEM_ACTIVE =
  'bg-[var(--cs-surface)] text-[var(--cs-accent-text)] shadow-xs';

export const SEG_ITEM_IDLE =
  'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]';

export function getSegItemClass(active: boolean): string {
  return `${SEG_ITEM} ${active ? SEG_ITEM_ACTIVE : SEG_ITEM_IDLE}`;
}

export const SIDEBAR_ASIDE =
  'cs-settings-rail hidden lg:block w-[376px] xl:w-[408px] shrink-0 sticky top-[calc(var(--cs-header-h,76px)+18px)] max-h-[calc(100dvh-var(--cs-header-h,76px)-36px-env(safe-area-inset-bottom))] overflow-y-auto rounded-[24px] border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 xl:p-5 shadow-[0_12px_42px_rgba(27,22,44,0.055)]';

export const DESKTOP_TAB_TRACK =
  'cs-editor-tabs grid p-1.5 rounded-[18px] border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] gap-1';

export function getDesktopTabClass(active: boolean): string {
  return `min-h-[48px] px-1 py-2 rounded-[13px] flex flex-col items-center justify-center gap-1.5 text-[10px] font-semibold transition-all whitespace-nowrap ${
    active
      ? 'bg-[var(--cs-surface)] text-[var(--cs-accent-text)] shadow-xs'
      : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
  }`;
}

export function getSubTabClass(active: boolean): string {
  return `min-h-[36px] px-2.5 rounded-[12px] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
    active
      ? 'bg-[var(--cs-surface)] text-[var(--cs-accent-text)] shadow-xs'
      : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
  }`;
}

export function getOptionChipClass(active: boolean): string {
  return `rounded-xl border transition-colors ${
    active
      ? 'border-[var(--cs-accent)] bg-[var(--cs-accent-soft)] text-[var(--cs-accent-text)] ring-1 ring-[var(--cs-accent-ring)]'
      : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
  }`;
}

export function getOptionChip2Class(active: boolean): string {
  return `rounded-xl border transition-colors ${
    active
      ? 'border-[var(--cs-accent2)] bg-[var(--cs-accent2-soft)] text-[var(--cs-accent2-text)] ring-1 ring-[var(--cs-accent2-border)]'
      : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]'
  }`;
}

export const MOBILE_NAV_BAR =
  'cs-mobile-tools-dock lg:hidden fixed bottom-[calc(10px+env(safe-area-inset-bottom))] left-[calc(12px+env(safe-area-inset-left))] right-[calc(12px+env(safe-area-inset-right))] z-50 h-[64px] px-2 py-1 rounded-[22px] border border-[var(--cs-border)] bg-[var(--cs-surface-sheet)] shadow-[0_12px_36px_rgba(24,18,40,0.16)] grid items-center gap-1';

export const BTN_STAGE_PRIMARY =
  'min-h-[40px] sm:min-h-[42px] px-3 sm:px-3.5 rounded-[14px] bg-[var(--cs-accent)] hover:bg-[var(--cs-accent-hover)] text-[var(--cs-accent-fg)] text-[10.5px] min-[390px]:text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm transition-all whitespace-nowrap disabled:opacity-45';

export const BTN_STAGE_SECONDARY =
  'min-h-[40px] sm:min-h-[42px] px-3 sm:px-3.5 rounded-[14px] border border-[var(--cs-border)] bg-[var(--cs-surface)] hover:bg-[var(--cs-surface-hover)] text-[var(--cs-text)] text-[10.5px] min-[390px]:text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all whitespace-nowrap disabled:opacity-45';

export const BTN_STAGE_ACCENT_SOFT =
  'min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3.5 rounded-xl border border-[var(--cs-accent-ring)] bg-[var(--cs-accent-soft)] text-[var(--cs-accent-text)] text-[10.5px] min-[390px]:text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 sm:gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap disabled:opacity-45';

export const STAGE_SPEC_CHIP =
  'px-2.5 py-1 rounded-lg bg-[var(--cs-surface-elevated)] border border-[var(--cs-border)] font-medium text-[var(--cs-text-muted)] transition-colors';

export const MODAL_OVERLAY =
  'cs-motion-overlay fixed inset-0 z-[105] flex items-center justify-center bg-[var(--cs-overlay)] p-4 pt-[calc(16px+env(safe-area-inset-top))] pb-[calc(16px+env(safe-area-inset-bottom))] pl-[calc(16px+env(safe-area-inset-left))] pr-[calc(16px+env(safe-area-inset-right))]';

export const MODAL_PANEL =
  'cs-motion-panel w-full rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] text-[var(--cs-text)] shadow-2xl overflow-hidden';

export const CARD_SURFACE =
  'rounded-[22px] border border-[var(--cs-border)] bg-[var(--cs-surface)] shadow-[0_8px_28px_rgba(27,22,44,0.045)]';

export const CARD_INSET =
  'rounded-[16px] border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)]';

export const INPUT_CLASS =
  'w-full min-h-[42px] px-3.5 rounded-[14px] border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] text-xs font-medium focus:outline-none focus:border-[var(--cs-accent)] focus:ring-2 focus:ring-[var(--cs-accent-ring)] transition-all';

export const SELECT_CLASS =
  'w-full min-h-[42px] px-3.5 rounded-[14px] border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] text-xs font-medium focus:outline-none focus:border-[var(--cs-accent)]';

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

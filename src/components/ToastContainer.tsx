import React from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import type { ToastItem } from '../types/studio';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (!toasts.length) return null;
  return (
    <div
      style={{
        top: 'calc(var(--cs-header-h, 122px) + 8px)',
      }}
      className="fixed md:top-auto md:bottom-6 left-1/2 -translate-x-1/2 z-[120] flex flex-col gap-2 w-[min(420px,calc(100%-24px))] pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 md:px-4 md:py-3 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)]/95 text-[var(--cs-text)] shadow-xl backdrop-blur-md text-xs md:text-sm"
        >
          {t.tone === 'success' && (
            <CircleCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          {t.tone === 'error' && (
            <CircleAlert className="w-4 h-4 text-[var(--cs-danger)] shrink-0" />
          )}
          {t.tone === 'info' && (
            <Info className="w-4 h-4 text-[var(--cs-accent)] shrink-0" />
          )}
          <span className="flex-1 leading-snug">{t.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Закрыть уведомление"
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--cs-focus-ring)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};

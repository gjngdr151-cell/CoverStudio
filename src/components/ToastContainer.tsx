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
      className="fixed top-[calc(env(safe-area-inset-top)+122px)] md:top-auto md:bottom-6 left-1/2 -translate-x-1/2 z-[120] flex flex-col gap-2 w-[min(420px,calc(100%-24px))] pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 md:px-4 md:py-3 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white/95 dark:bg-zinc-900/95 text-zinc-900 dark:text-zinc-100 shadow-lg backdrop-blur-md text-xs md:text-sm"
        >
          {t.tone === 'success' && (
            <CircleCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          {t.tone === 'error' && (
            <CircleAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          )}
          {t.tone === 'info' && (
            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          )}
          <span className="flex-1 leading-snug">{t.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Закрыть уведомление"
            className="p-1 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};

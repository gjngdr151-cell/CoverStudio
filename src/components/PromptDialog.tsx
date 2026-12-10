import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useEscapeKey } from '../utils/uiConstants';

interface PromptDialogProps {
  open: boolean;
  title: string;
  description?: string;
  mode: 'prompt' | 'confirm';
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

export const PromptDialog: React.FC<PromptDialogProps> = ({
  open,
  title,
  description,
  mode,
  defaultValue = '',
  placeholder = '',
  confirmLabel = 'Сохранить',
  danger = false,
  onConfirm,
  onCancel,
}) => {
  const [val, setVal] = useState(defaultValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setVal(defaultValue);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [open, defaultValue]);

  useEscapeKey(open, onCancel);

  if (!open) return null;

  return (
    <div
      className="cs-motion-overlay fixed inset-0 z-[110] flex items-center justify-center bg-[var(--cs-overlay)] backdrop-blur-xs p-4 pt-[calc(16px+env(safe-area-inset-top))] pb-[calc(16px+env(safe-area-inset-bottom))] pl-[calc(16px+env(safe-area-inset-left))] pr-[calc(16px+env(safe-area-inset-right))]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(val.trim());
        }}
        className="cs-motion-panel w-full max-w-sm rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] text-[var(--cs-text)] p-5 shadow-2xl flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="prompt-dialog-title" className="text-base font-semibold text-[var(--cs-text)]">
              {title}
            </h3>
            {description && (
              <p className="mt-1 text-sm text-[var(--cs-text-muted)] leading-relaxed">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Закрыть окно"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)] hover:text-[var(--cs-text)] focus-visible:outline-2 focus-visible:outline-[var(--cs-focus-ring)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === 'prompt' && (
          <input
            ref={inputRef}
            type="text"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder={placeholder}
            maxLength={60}
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--cs-border-strong)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] text-sm focus:outline-none focus:border-[var(--cs-accent)] focus:ring-2 focus:ring-[var(--cs-accent-ring)] transition-colors"
          />
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] text-sm font-medium hover:bg-[var(--cs-surface-hover)] transition-colors"
          >
            Отмена
          </button>
          <button
            type="submit"
            className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold transition-colors shadow-xs ${
              danger
                ? 'bg-[var(--cs-danger)] text-white hover:opacity-90'
                : 'bg-[var(--cs-accent)] hover:bg-[var(--cs-accent-hover)] text-[var(--cs-accent-fg)]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
};

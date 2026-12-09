import React, { useId } from 'react';
import { X } from 'lucide-react';
import { BTN_GHOST_ICON, useEscapeKey } from '../utils/uiConstants';

export interface MobileBottomSheetProps {
  open: boolean;
  title: string;
  titleId?: string;
  closeLabel?: string;
  onClose: () => void;
  children: React.ReactNode;
  pinnedPreview?: React.ReactNode;
  /** When true, the sheet occupies the full area below an externally pinned stage without a dismiss scrim. */
  splitBelowPinned?: boolean;
  previewHeightClass?: string;
  sheetMaxHeightClass?: string;
  topOffset?: string;
  bottomOffset?: string;
  backdropClassName?: string;
  panelClassName?: string;
  contentClassName?: string;
  zIndexClass?: string;
  scrollTestId?: string;
}

/**
 * Shared mobile (< lg) split-screen bottom sheet shell.
 * Supports an optional configurable top preview area on an opaque surface
 * without transforms on fixed ancestors (safe for Android WebView).
 */
export const MobileBottomSheet: React.FC<MobileBottomSheetProps> = ({
  open,
  title,
  titleId,
  closeLabel = 'Закрыть панель настроек',
  onClose,
  children,
  pinnedPreview,
  splitBelowPinned = false,
  previewHeightClass = 'shrink-0',
  sheetMaxHeightClass = 'max-h-[68%]',
  topOffset = 'var(--cs-header-h, calc(124px + env(safe-area-inset-top)))',
  bottomOffset = 'calc(58px + env(safe-area-inset-bottom))',
  backdropClassName,
  panelClassName = '',
  contentClassName = 'flex-1 min-h-0 p-4 pb-[calc(16px+env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain',
  zIndexClass = 'z-40',
  scrollTestId,
}) => {
  const generatedTitleId = useId();
  const headingId = titleId ?? generatedTitleId;

  useEscapeKey(open, onClose);

  if (!open) return null;

  const hasPreview = Boolean(pinnedPreview);
  const fillsSpace = hasPreview || splitBelowPinned;
  const resolvedBackdrop = backdropClassName ?? (hasPreview ? 'bg-[var(--cs-bg)]' : '');

  return (
    <div
      className={`lg:hidden fixed left-0 right-0 ${zIndexClass} flex flex-col ${resolvedBackdrop} pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]`}
      style={{
        top: topOffset,
        bottom: bottomOffset,
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
    >
      {hasPreview ? (
        <div className={previewHeightClass}>{pinnedPreview}</div>
      ) : !splitBelowPinned ? (
        <div className="flex-1 min-h-0 bg-black/20" onClick={onClose} />
      ) : null}

      <section
        className={`${
          fillsSpace ? 'flex-1 min-h-0' : sheetMaxHeightClass
        } flex flex-col rounded-t-2xl border-t border-[var(--cs-border)] bg-[var(--cs-surface-sheet)] shadow-2xl overflow-hidden ${panelClassName}`}
      >
        <div className="pt-2 pb-1 flex justify-center shrink-0 touch-none">
          <span className="w-9 h-1 rounded-full bg-[var(--cs-border-strong)]" />
        </div>
        <div className="px-4 pb-2.5 flex items-center justify-between border-b border-[var(--cs-border-subtle)] shrink-0 touch-none">
          <h2 id={headingId} className="text-sm font-semibold text-[var(--cs-text)] truncate pr-2">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className={BTN_GHOST_ICON}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div data-testid={scrollTestId} className={contentClassName}>
          {children}
        </div>
      </section>
    </div>
  );
};

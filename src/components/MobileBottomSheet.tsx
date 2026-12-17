import React, { useId } from 'react';
import { X } from 'lucide-react';
import { useEscapeKey } from '../utils/uiConstants';

export interface MobileBottomSheetProps {
  open: boolean;
  title: string;
  titleId?: string;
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
 * Shared mobile bottom sheet.
 * Mount only while open: closing immediately releases the settings subtree,
 * canvas thumbnails and sheet surface instead of animating a large fixed layer.
 * The editor workspace remains outside this component and stays mounted.
 */
export const MobileBottomSheet: React.FC<MobileBottomSheetProps> = ({
  open,
  title,
  titleId,
  onClose,
  children,
  pinnedPreview,
  splitBelowPinned = false,
  previewHeightClass = 'shrink-0',
  sheetMaxHeightClass = 'max-h-[68%]',
  topOffset = 'var(--cs-header-bottom, calc(124px + env(safe-area-inset-top)))',
  bottomOffset = 'calc(84px + env(safe-area-inset-bottom))',
  backdropClassName,
  panelClassName = '',
  contentClassName = 'flex-1 min-h-0 p-4 pb-[calc(96px+env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain',
  zIndexClass = 'z-40',
  scrollTestId,
}) => {
  const generatedTitleId = useId();
  const headingId = titleId ?? generatedTitleId;
  useEscapeKey(open, onClose);

  if (!open) return null;

  const hasPreview = Boolean(pinnedPreview);
  const fillsSpace = hasPreview || splitBelowPinned;
  const useViewportScrim = !hasPreview && !splitBelowPinned;
  const resolvedTopOffset = useViewportScrim ? '0px' : topOffset;
  const resolvedBackdrop = backdropClassName ?? (hasPreview ? 'bg-[var(--cs-bg)]' : '');

  return (
    <div
      className={`cs-mobile-sheet-shell lg:hidden fixed left-0 right-0 ${zIndexClass} flex flex-col ${useViewportScrim ? "cs-mobile-sheet-fullscreen" : ""} ${resolvedBackdrop} pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]`}
      style={{ top: resolvedTopOffset, bottom: bottomOffset }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
    >
      {hasPreview && (
        <div className={`cs-mobile-sheet-preview ${previewHeightClass}`}>
          {pinnedPreview}
        </div>
      )}

      {useViewportScrim && (
        <button
          type="button"
          className="cs-mobile-sheet-scrim absolute inset-0 z-0 border-0 p-0 bg-black/20"
          aria-label="Закрыть панель настроек"
          tabIndex={-1}
          onClick={onClose}
        />
      )}

      <section
        className={`${fillsSpace ? 'flex-1 min-h-0' : sheetMaxHeightClass} ${useViewportScrim ? 'relative z-10 mt-auto' : ''} flex flex-col rounded-t-[24px] overflow-hidden border-t border-[var(--cs-border)] bg-[var(--cs-surface-sheet)] shadow-lg ${panelClassName}`}
        style={{ backgroundClip: 'padding-box' }}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-[52px] px-4 py-2 flex items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] shrink-0">
            <h2 id={headingId} className="min-w-0 flex-1 text-sm font-semibold text-[var(--cs-text)] truncate">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Закрыть меню: ${title}`}
              className="min-h-[36px] shrink-0 px-3 rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <X className="w-4 h-4 shrink-0" />
              <span>Закрыть</span>
            </button>
          </div>
          <div data-testid={scrollTestId} className={contentClassName}>
            {children}
          </div>
        </div>
      </section>
    </div>
  );
};

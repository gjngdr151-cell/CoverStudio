import React, { useId, useRef } from 'react';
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
 * Shared mobile (< lg) split-screen bottom sheet shell.
 * Supports an optional configurable top preview area on an opaque surface
 * without transforms on fixed ancestors (safe for Android WebView).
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
  const hasBeenOpenedRef = useRef(false);
  if (open) hasBeenOpenedRef.current = true;
  const keepContentMounted = hasBeenOpenedRef.current;

  useEscapeKey(open, onClose);

  const hasPreview = Boolean(pinnedPreview);
  const fillsSpace = hasPreview || splitBelowPinned;
  const resolvedBackdrop = backdropClassName ?? (hasPreview ? 'bg-[var(--cs-bg)]' : '');



  return (
    <div
      className={`cs-mobile-sheet-shell lg:hidden fixed left-0 right-0 ${zIndexClass} flex flex-col ${resolvedBackdrop} pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]`}
      style={{
        top: topOffset,
        bottom: bottomOffset,
        // Keep the fixed sheet laid out while closed. `display:none` makes
        // Android WebView discard the sheet's layout/compositor surfaces; the
        // next open then has to rebuild a long settings panel before it can
        // respond. Visibility is delayed until the small surface transitions
        // finish; inert/focus handling prevents hidden controls receiving input.
        // Do not fade the entire full-screen shell: on Android WebView that
        // composites the preview canvas, long settings tree and sheet shadow
        // into one large surface during every close. Fade only the visible
        // surfaces below, and hide the shell after their exit transition.
        visibility: open ? 'visible' : 'hidden',
        pointerEvents: open ? 'auto' : 'none',
        transition: `visibility 0s linear ${open ? '0ms' : 'var(--cs-dur-panel)'}`,
        backgroundColor: hasPreview ? (open ? 'var(--cs-bg)' : 'transparent') : undefined,
        transitionProperty: 'visibility, background-color',
        transitionDuration: 'var(--cs-dur-panel), var(--cs-dur-ui)',
        transitionTimingFunction: 'linear, var(--cs-ease-standard)',
        transitionDelay: `${open ? '0ms' : 'var(--cs-dur-panel)'}, 0ms`,
      }}
      role="dialog"
      aria-modal={open ? true : undefined}
      aria-hidden={!open}
      inert={!open}
      aria-labelledby={headingId}
    >
      {hasPreview && keepContentMounted ? (
        // Keep the surface square at its lower edge. The sheet overlaps it by
        // 24px and supplies the only visible rounded contour; clipping both
        // adjoining surfaces creates doubled/jagged edge fragments in WebView.
        <div
          className={`cs-mobile-sheet-preview ${previewHeightClass}`}
          style={{
            opacity: open ? 1 : 0,
            transition: 'opacity var(--cs-dur-panel) var(--cs-ease-standard)',
          }}
        >
          {pinnedPreview}
        </div>
      ) : !splitBelowPinned && keepContentMounted ? (
        <div
          className="cs-mobile-sheet-scrim flex-1 min-h-0 bg-black/20"
          style={{
            opacity: open ? 1 : 0,
            transition: 'opacity var(--cs-dur-panel) var(--cs-ease-standard)',
          }}
          onClick={onClose}
        />
      ) : null}

      <section
        className={`${
          fillsSpace ? 'flex-1 min-h-0' : sheetMaxHeightClass
        } flex flex-col rounded-t-[24px] overflow-hidden border-t border-[var(--cs-border)] bg-[var(--cs-surface-sheet)] shadow-2xl ${panelClassName}`}
        style={{
          isolation: 'isolate',
          backgroundClip: 'padding-box',
          overflow: 'hidden',
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          opacity: open ? 1 : 0,
          transform: open ? 'translate3d(0, 0, 0)' : 'translate3d(0, 14px, 0)',
          transition: 'transform var(--cs-dur-panel) var(--cs-ease-emphasized), opacity var(--cs-dur-ui) var(--cs-ease-standard)',
          // The sheet is the single rounded surface at this join. Its 24px
          // overlap covers the square lower edge of the preceding preview.
          marginTop: -24,
        }}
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
            {keepContentMounted ? children : null}
          </div>
        </div>
      </section>
    </div>
  );
};

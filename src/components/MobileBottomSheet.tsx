import React, { useEffect, useId, useRef } from 'react';
import { useEscapeKey } from '../utils/uiConstants';
import { shouldDismissMobileSheet } from '../utils/mobileBottomSheetGesture';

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
  const dragStartRef = useRef<{ pointerId: number; startY: number } | null>(null);
  const onCloseRef = useRef(onClose);
  const pendingCloseFrameRef = useRef<number | null>(null);
  onCloseRef.current = onClose;
  const hasBeenOpenedRef = useRef(false);
  if (open) hasBeenOpenedRef.current = true;
  const keepContentMounted = hasBeenOpenedRef.current;

  useEscapeKey(open, onClose);

  const hasPreview = Boolean(pinnedPreview);
  const fillsSpace = hasPreview || splitBelowPinned;
  const resolvedBackdrop = backdropClassName ?? (hasPreview ? 'bg-[var(--cs-bg)]' : '');

  // Track the handle gesture with Pointer Events for both touch and mouse/pen.
  // Do not explicitly capture the pointer: Android WebView can retain the
  // captured touch target after the sheet closes and delay the next navigation tap.
  const handlePointerStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    // touch-action:none on the handle already prevents native panning. Do not
    // cancel pointerdown: WebView must be allowed to finish the normal pointer
    // activation sequence before the sheet changes its hit-test state.
    dragStartRef.current = { pointerId: event.pointerId, startY: event.clientY };
  };

  useEffect(() => {
    const handlePointerEnd = (event: PointerEvent) => {
      const drag = dragStartRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragStartRef.current = null;

      if (shouldDismissMobileSheet(drag.startY, event.clientY)) {
        // Apply the close after the current pointer event has fully completed.
        // The panel has no click action, so do not install a global click blocker.
        if (pendingCloseFrameRef.current !== null) {
          window.cancelAnimationFrame(pendingCloseFrameRef.current);
        }
        pendingCloseFrameRef.current = window.requestAnimationFrame(() => {
          pendingCloseFrameRef.current = null;
          onCloseRef.current();
        });
      }
    };

    const handlePointerCancel = (event: PointerEvent) => {
      if (dragStartRef.current?.pointerId === event.pointerId) {
        dragStartRef.current = null;
      }
    };

    // Window-level listeners still receive pointerup if the finger ends outside
    // the handle. No pointer capture or global click interception is required.
    window.addEventListener('pointerup', handlePointerEnd, true);
    window.addEventListener('pointercancel', handlePointerCancel, true);

    return () => {
      window.removeEventListener('pointerup', handlePointerEnd, true);
      window.removeEventListener('pointercancel', handlePointerCancel, true);
      if (pendingCloseFrameRef.current !== null) {
        window.cancelAnimationFrame(pendingCloseFrameRef.current);
        pendingCloseFrameRef.current = null;
      }
    };
  }, []);


  return (
    <div
      className={`lg:hidden fixed left-0 right-0 ${zIndexClass} flex flex-col ${resolvedBackdrop} pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]`}
      style={{
        top: topOffset,
        bottom: bottomOffset,
        // Keep the fixed sheet laid out while closed. `display:none` makes
        // Android WebView discard the sheet's layout/compositor surfaces; the
        // next open then has to rebuild a long settings panel before it can
        // respond. Opacity plus inert/focus handling preserves the warm layout without
        // allowing hidden controls to receive taps or focus.
        opacity: open ? 1 : 0,
        pointerEvents: open ? 'auto' : 'none',
        transition: 'opacity 180ms cubic-bezier(0.2, 0.8, 0.2, 1)',
        willChange: keepContentMounted ? 'opacity' : 'auto',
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
        <div className={previewHeightClass}>
          {pinnedPreview}
        </div>
      ) : !splitBelowPinned && keepContentMounted ? (
        <div
          className="flex-1 min-h-0 bg-black/20"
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
          transform: open ? 'translate3d(0, 0, 0)' : 'translate3d(0, 22px, 0)',
          transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          // The sheet is the single rounded surface at this join. Its 24px
          // overlap covers the square lower edge of the preceding preview.
          marginTop: -24,
        }}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div
            className="relative h-10 shrink-0 flex items-center justify-center touch-none select-none"
            style={{ touchAction: 'none' }}
            onPointerDown={handlePointerStart}
            aria-hidden="true"
          >
            <span className="absolute top-2 w-9 h-1 rounded-full bg-[var(--cs-border-strong)]" />
          </div>
          <div className="px-4 pb-2.5 flex items-center justify-between border-b border-[var(--cs-border-subtle)] shrink-0">
            <h2 id={headingId} className="text-sm font-semibold text-[var(--cs-text)] truncate">
              {title}
            </h2>
          </div>
          <div data-testid={scrollTestId} className={contentClassName}>
            {keepContentMounted ? children : null}
          </div>
        </div>
      </section>
    </div>
  );
};

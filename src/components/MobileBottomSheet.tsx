import React, { useId, useRef } from 'react';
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
  const touchStartYRef = useRef<number | null>(null);
  const hasBeenOpenedRef = useRef(false);
  if (open) hasBeenOpenedRef.current = true;
  const keepContentMounted = hasBeenOpenedRef.current;

  useEscapeKey(open, onClose);

  const hasPreview = Boolean(pinnedPreview);
  const fillsSpace = hasPreview || splitBelowPinned;
  const resolvedBackdrop = backdropClassName ?? (hasPreview ? 'bg-[var(--cs-bg)]' : '');

  // Touch gestures use the native touch lifecycle without Pointer Capture.
  // In Android WebView, capturing a touch on the handle and releasing it while
  // the sheet is being unmounted can swallow/delay the next tap on the fixed
  // bottom navigation. The handle is touch-action:none, so its touch sequence
  // remains local and does not scroll the settings panel.
  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 1) {
      touchStartYRef.current = null;
      return;
    }
    touchStartYRef.current = event.touches[0].clientY;
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const startY = touchStartYRef.current;
    touchStartYRef.current = null;
    const touch = event.changedTouches[0];
    if (startY !== null && touch && shouldDismissMobileSheet(startY, touch.clientY)) {
      onClose();
    }
  };

  const handleTouchCancel = () => {
    touchStartYRef.current = null;
  };

  // Keep mouse/pen drag-to-dismiss support for narrow desktop windows. Touch is
  // deliberately excluded here and handled above without pointer capture.
  const handleDragStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    dragStartRef.current = { pointerId: event.pointerId, startY: event.clientY };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      dragStartRef.current = null;
    }
  };

  const handleDragEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const shouldClose = shouldDismissMobileSheet(drag.startY, event.clientY);
    // Do not call releasePointerCapture from pointerup. The browser releases it
    // after dispatch; manual release can produce a duplicate lost-capture path.
    dragStartRef.current = null;
    if (shouldClose) onClose();
  };

  const handleDragCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    if (dragStartRef.current?.pointerId === event.pointerId) {
      dragStartRef.current = null;
    }
  };

  return (
    <div
      className={`lg:hidden fixed left-0 right-0 ${zIndexClass} flex flex-col ${resolvedBackdrop} pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]`}
      style={{
        top: topOffset,
        bottom: bottomOffset,
        display: open ? 'flex' : 'none',
      }}
      role="dialog"
      aria-modal={open ? true : undefined}
      aria-hidden={!open}
      aria-labelledby={headingId}
    >
      {hasPreview && keepContentMounted ? (
        <div
          className={`${previewHeightClass} overflow-hidden rounded-b-[24px]`}
          style={{
            borderBottomLeftRadius: 24,
            borderBottomRightRadius: 24,
            clipPath: 'inset(0 round 0 0 24px 24px)',
            WebkitClipPath: 'inset(0 round 0 0 24px 24px)',
          }}
        >
          {pinnedPreview}
        </div>
      ) : !splitBelowPinned && keepContentMounted ? (
        <div
          className="flex-1 min-h-0 bg-black/20 overflow-hidden rounded-b-[24px]"
          style={{
            borderBottomLeftRadius: 24,
            borderBottomRightRadius: 24,
            clipPath: 'inset(0 round 0 0 24px 24px)',
            WebkitClipPath: 'inset(0 round 0 0 24px 24px)',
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
          // Overlap the preceding rounded backdrop/stage by one radius so
          // the two opposite corner arcs meet without square exposed corners.
          marginTop: -24,
        }}
      >
        <div
          className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[24px]"
          style={{
            clipPath: 'inset(0 round 24px 24px 0 0)',
            WebkitClipPath: 'inset(0 round 24px 24px 0 0)',
            isolation: 'isolate',
          }}
        >
          <div
            className="relative h-10 shrink-0 flex items-center justify-center touch-none select-none"
            style={{ touchAction: 'none' }}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
            onPointerDown={handleDragStart}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragCancel}
            onLostPointerCapture={handleDragCancel}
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

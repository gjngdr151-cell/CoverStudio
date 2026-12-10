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

  useEscapeKey(open, onClose);

  if (!open) return null;

  const hasPreview = Boolean(pinnedPreview);
  const fillsSpace = hasPreview || splitBelowPinned;
  const resolvedBackdrop = backdropClassName ?? (hasPreview ? 'bg-[var(--cs-bg)]' : '');

  const handleDragStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    dragStartRef.current = { pointerId: event.pointerId, startY: event.clientY };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      dragStartRef.current = null;
    }
  };

  const clearDrag = (element: HTMLDivElement, pointerId: number) => {
    if (dragStartRef.current?.pointerId === pointerId) dragStartRef.current = null;
    // Release synchronously rather than relying only on the browser's implicit
    // pointerup release. This keeps the navigation below immediately tappable.
    try {
      if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
    } catch {
      // The pointer may already have been released by the WebView/browser.
    }
  };

  const handleDragEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const shouldClose = shouldDismissMobileSheet(drag.startY, event.clientY);
    clearDrag(event.currentTarget, event.pointerId);
    if (shouldClose) onClose();
  };

  const handleDragCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    clearDrag(event.currentTarget, event.pointerId);
  };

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
        } flex flex-col rounded-t-2xl overflow-hidden border-t border-[var(--cs-border)] bg-[var(--cs-surface-sheet)] shadow-2xl ${panelClassName}`}
        style={{
          isolation: 'isolate',
          backgroundClip: 'padding-box',
          clipPath: 'inset(0 round 1rem 1rem 0 0)',
          WebkitClipPath: 'inset(0 round 1rem 1rem 0 0)',
        }}
      >
        <div
          className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-2xl"
          style={{ clipPath: 'inset(0 round 1rem 1rem 0 0)', isolation: 'isolate' }}
        >
          <div
            className="relative h-10 shrink-0 flex items-center justify-center touch-none select-none"
            style={{ touchAction: 'none' }}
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
            {children}
          </div>
        </div>
      </section>
    </div>
  );
};

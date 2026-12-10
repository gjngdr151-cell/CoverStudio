import { useEffect, useRef } from 'react';
import type { CoverItem, CoverSettings } from '../types/studio';
import { renderCoverCanvas } from '../utils/coverRenderer';

interface PinnedCoverPreviewProps {
  item: CoverItem;
  index: number;
  total: number;
  settings: CoverSettings;
  customLogoImg: HTMLImageElement | null;
  customFontFamily: string | null;
  onDismiss?: () => void;
}

/**
 * Compact pinned live work surface displayed on mobile (< lg) above open settings sheets.
 * Reuses renderCoverCanvas directly so preview stays 100% live, crisp, unblurred,
 * and visible even when the user scrolls to the bottom of long parameter panels.
 */
export function PinnedCoverPreview({
  item,
  index,
  total,
  settings,
  customLogoImg,
  customFontFamily,
  onDismiss,
}: PinnedCoverPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      renderCoverCanvas({
        canvas,
        item,
        index,
        settings,
        targetWidth: 512,
        customLogoImg,
        customFontFamily,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [item, index, settings, customLogoImg, customFontFamily]);

  const titleLabel = item.title.replace(/\n+/g, ' ').trim() || `Обложка ${index + 1}`;
  const isTall = settings.aspectRatio === '9:16';

  return (
    <div
      data-testid="mobile-pinned-cover-stage"
      onClick={onDismiss}
      className="shrink-0 h-[clamp(172px,33dvh,276px)] px-3 pt-2 pb-8 flex flex-col items-center justify-center gap-1 select-none bg-[var(--cs-bg)] rounded-b-2xl overflow-hidden"
      style={{
        height: 'calc(clamp(172px, 33dvh, 276px) + 24px)',
        borderBottomLeftRadius: 24,
        borderBottomRightRadius: 24,
        clipPath: 'inset(0 round 0 0 24px 24px)',
        WebkitClipPath: 'inset(0 round 0 0 24px 24px)',
      }}
    >
      <div
        data-cs-slider-preserve
        onClick={(e) => e.stopPropagation()}
        className="flex-1 min-h-0 w-full flex items-center justify-center"
      >
        <canvas
          ref={canvasRef}
          data-testid="mobile-pinned-cover-canvas"
          className={`h-full max-w-full w-auto block object-contain shadow-md shadow-black/20 ${
            isTall ? 'aspect-[9/16]' : 'aspect-square'
          } ${settings.shapeMode === 'rounded' && !isTall ? 'rounded-[18px]' : 'rounded-lg'}`}
        />
      </div>
      <div className="shrink-0 flex items-center gap-1.5 max-w-full text-[10px] text-[var(--cs-text-muted)] tabular-nums">
        <span className="font-semibold text-[var(--cs-text)]">
          {String(index + 1).padStart(2, '0')}/{total}
        </span>
        <span aria-hidden="true">·</span>
        <span className="truncate max-w-[200px]">{titleLabel}</span>
      </div>
    </div>
  );
}

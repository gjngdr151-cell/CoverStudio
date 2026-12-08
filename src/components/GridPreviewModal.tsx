import React, { useEffect, useRef } from 'react';
import { Download, Share2, X } from 'lucide-react';
import type { CoverItem, CoverSettings } from '../types/studio';
import { renderGridPreviewCanvas } from '../utils/coverRenderer';
import { useEscapeKey } from '../utils/uiConstants';
import { triggerDataUrlDownload } from '../utils/zip';

interface GridPreviewModalProps {
  open: boolean;
  items: CoverItem[];
  getEffectiveSettings: (item: CoverItem) => CoverSettings;
  customLogoImg: HTMLImageElement | null;
  customFontFamily: string | null;
  isLightTheme: boolean;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const GridPreviewModal: React.FC<GridPreviewModalProps> = ({
  open,
  items,
  getEffectiveSettings,
  customLogoImg,
  customFontFamily,
  isLightTheme,
  onClose,
  onNotify,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    renderGridPreviewCanvas({
      canvas: canvasRef.current,
      items,
      getEffectiveSettings,
      customLogoImg,
      customFontFamily,
      isLightTheme,
    });
  }, [open, items, getEffectiveSettings, customLogoImg, customFontFamily, isLightTheme]);

  useEscapeKey(open, onClose);

  if (!open) return null;

  const handleDownload = async () => {
    if (!canvasRef.current) return;
    const saved = await triggerDataUrlDownload(
      canvasRef.current.toDataURL('image/png'),
      'cover_studio_grid_3x3_2160px.png'
    );
    if (saved) {
      onNotify('Коллаж 3×3 сохранён (2160×2160)', 'success');
    } else {
      onNotify('Не удалось сохранить коллаж', 'error');
    }
  };

  const handleShare = async () => {
    if (!canvasRef.current) return;
    try {
      const blob = await new Promise<Blob | null>((res) => canvasRef.current?.toBlob(res, 'image/png'));
      if (!blob) return;
      const file = new File([blob], 'cover_studio_grid_3x3.png', { type: 'image/png' });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Cover Studio — Сетка 3×3' });
        return;
      }
      handleDownload();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') handleDownload();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="grid-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[calc(100dvh-32px)] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#15171e] p-5 shadow-2xl flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 id="grid-modal-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Предпросмотр сеткой 3×3
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
              2160 × 2160 px · {items.length} из 9 слотов
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть сетку 3×3"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <canvas
          ref={canvasRef}
          data-testid="grid-preview-canvas"
          className="w-full aspect-square rounded-xl bg-zinc-100 dark:bg-zinc-950"
        />

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleDownload}
            className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Скачать PNG</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>Поделиться</span>
          </button>
        </div>
      </div>
    </div>
  );
};

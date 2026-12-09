import {
  ICON_EXPORT_SIZES,
  MAX_ICON_SIZE,
  MIN_ICON_SIZE,
  clampIconSize,
} from '../utils/iconRenderer';
import { getOptionChipClass } from '../utils/uiConstants';

interface IconSizeControlProps {
  idPrefix: string;
  size: number;
  onDraftChange: (nextSize: number) => void;
  onCommit: (clampedSize: number) => void;
}

export function IconSizeControl({
  idPrefix,
  size,
  onDraftChange,
  onCommit,
}: IconSizeControlProps) {
  const clamped = clampIconSize(size);
  const rangeId = `${idPrefix}-size-range`;

  return (
    <div data-cs-slider-group className="space-y-2.5">
      <div data-cs-slider-header className="flex items-center justify-between gap-2">
        <label
          htmlFor={rangeId}
          className="text-xs font-semibold text-[var(--cs-text)]"
        >
          Размер иконки ({MIN_ICON_SIZE}–{MAX_ICON_SIZE} px)
        </label>
        <div className="inline-flex items-center gap-1 shrink-0">
          <input
            type="number"
            aria-label="Размер иконки в пикселях"
            min={MIN_ICON_SIZE}
            max={MAX_ICON_SIZE}
            value={size}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isNaN(v)) onDraftChange(v);
            }}
            onBlur={() => onCommit(clampIconSize(size))}
            className="w-16 px-2 py-1 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-xs font-semibold text-right tabular-nums text-[var(--cs-text)] focus:outline-none focus:border-[var(--cs-accent)]"
          />
          <span className="text-[11px] text-[var(--cs-text-muted)]">px</span>
        </div>
      </div>

      <input
        id={rangeId}
        type="range"
        min={MIN_ICON_SIZE}
        max={MAX_ICON_SIZE}
        step={2}
        value={clamped}
        onChange={(e) => onCommit(Number(e.target.value))}
        className="w-full h-5 cursor-pointer"
      />

      <div className="grid grid-cols-4 gap-1.5">
        {ICON_EXPORT_SIZES.map((sz) => {
          const active = clamped === sz;
          return (
            <button
              key={sz}
              type="button"
              aria-pressed={active}
              onClick={() => onCommit(sz)}
              className={`min-h-[34px] text-xs font-semibold tabular-nums ${getOptionChipClass(active)}`}
            >
              {sz}
            </button>
          );
        })}
      </div>
    </div>
  );
}

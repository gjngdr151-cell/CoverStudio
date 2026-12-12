import React, { useEffect, useRef, useState } from 'react';
import { normalizeRangeValue } from '../utils/sliderScrollGuard';

interface RangeSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  hints?: [string, string];
  compact?: boolean;
  accent?: 'default' | 'secondary' | 'violet';
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
}

export const RangeSlider: React.FC<RangeSliderProps> = ({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  hints,
  compact = false,
  accent = 'default',
  onChange,
  onCommit,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const onCommitRef = useRef(onCommit);
  const [editingValue, setEditingValue] = useState(false);
  const [draftValue, setDraftValue] = useState(String(value));
  onCommitRef.current = onCommit;

  useEffect(() => {
    const input = inputRef.current;
    if (!input || !onCommit) return;
    const handleNativeChange = () => {
      onCommitRef.current?.(Number(input.value));
    };
    input.addEventListener('change', handleNativeChange);
    return () => {
      input.removeEventListener('change', handleNativeChange);
    };
  }, [Boolean(onCommit)]);

  useEffect(() => {
    if (!editingValue) setDraftValue(String(value));
  }, [value, editingValue]);

  const commitTypedValue = () => {
    const enteredValue = draftValue.trim().replace(',', '.');
    const parsed = enteredValue === '' ? value : Number(enteredValue);
    const next = normalizeRangeValue(Number.isFinite(parsed) ? parsed : value, min, max, step);
    setDraftValue(String(next));
    setEditingValue(false);
    if (next !== value) onChange(next);
    if (next !== value) onCommitRef.current?.(next);
  };

  const groupStyle =
    accent === 'secondary' || accent === 'violet'
      ? ({
          '--cs-accent': 'var(--cs-accent2)',
          '--cs-accent-text': 'var(--cs-accent2-text)',
          '--cs-accent-ring': 'var(--cs-accent2-border)',
        } as React.CSSProperties)
      : undefined;

  return (
    <div
      data-cs-slider-group
      style={groupStyle}
      className={compact ? 'space-y-0.5' : 'space-y-1'}
    >
      <div
        data-cs-slider-header
        className={`flex items-center justify-between text-[var(--cs-text-muted)] gap-2 ${
          compact ? 'text-[11px]' : 'text-xs'
        }`}
      >
        <label htmlFor={id} className="font-medium truncate min-w-0">
          {label}
        </label>
        <span className="inline-flex items-center gap-1 shrink-0">
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={12}
            aria-label={`Значение параметра «${label}»`}
            min={min}
            max={max}
            step={step}
            value={draftValue}
            onFocus={() => setEditingValue(true)}
            onChange={(event) => setDraftValue(event.target.value)}
            onBlur={commitTypedValue}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            className={`rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] px-1.5 text-right font-semibold tabular-nums text-[var(--cs-text)] focus:outline-none focus:border-[var(--cs-accent)] ${
              compact ? 'w-14 h-6 text-[11px]' : 'w-16 h-7 text-xs'
            }`}
          />
          {unit && <span className="text-[var(--cs-text)] font-semibold">{unit}</span>}
        </span>
      </div>
      <input
        ref={inputRef}
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-5 cursor-pointer"
      />
      {hints && (
        <div className="flex items-center justify-between text-[10px] text-[var(--cs-text-muted)] -mt-0.5">
          <span>{hints[0]}</span>
          <span>{hints[1]}</span>
        </div>
      )}
    </div>
  );
};

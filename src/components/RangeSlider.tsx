import React, { useEffect, useRef } from 'react';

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
        <label htmlFor={id} className="font-medium truncate">
          {label}
        </label>
        <span className="tabular-nums text-[var(--cs-text)] font-semibold shrink-0">
          {value}
          {unit}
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

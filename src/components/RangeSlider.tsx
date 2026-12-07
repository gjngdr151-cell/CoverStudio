import React from 'react';

interface RangeSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  hints?: [string, string];
  onChange: (value: number) => void;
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
  onChange,
}) => (
  <div data-cs-slider-group className="space-y-1">
    <div data-cs-slider-header className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400 gap-2">
      <label htmlFor={id} className="font-medium truncate">
        {label}
      </label>
      <span className="tabular-nums text-zinc-800 dark:text-zinc-200 font-semibold shrink-0">
        {value}
        {unit}
      </span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-5 cursor-pointer accent-blue-600"
    />
    {hints && (
      <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400 -mt-0.5">
        <span>{hints[0]}</span>
        <span>{hints[1]}</span>
      </div>
    )}
  </div>
);

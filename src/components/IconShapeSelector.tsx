import type { IconShape } from '../types/studio';
import { buildIconGeometrySvgPath } from '../utils/iconGeometry';
import { getOptionChipClass } from '../utils/uiConstants';

export interface IconShapeOption {
  id: IconShape;
  label: string;
  sub: string;
}

interface IconShapeSelectorProps {
  options: readonly IconShapeOption[];
  value: IconShape;
  onChange: (shape: IconShape) => void;
  title?: string;
  gridTestId?: string;
  thumbTestIdPrefix?: string;
  buttonTestIdPrefix?: string;
}

export function IconShapeSelector({
  options,
  value,
  onChange,
  title = 'Форма маски',
  gridTestId,
  thumbTestIdPrefix,
  buttonTestIdPrefix,
}: IconShapeSelectorProps) {
  return (
    <div className="space-y-2">
      {title && <h3 className="text-xs font-semibold text-[var(--cs-text)]">{title}</h3>}
      <div className="grid grid-cols-2 gap-2" data-testid={gridTestId}>
        {options.map((opt) => {
          const active = value === opt.id;
          const thumbPath = buildIconGeometrySvgPath(opt.id, {
            viewBoxSize: 100,
            useOpticalBox: true,
          });
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              data-testid={buttonTestIdPrefix ? `${buttonTestIdPrefix}-${opt.id}` : undefined}
              onClick={() => onChange(opt.id)}
              className={`min-h-[54px] px-2.5 py-2 text-left flex items-center gap-2.5 min-w-0 ${getOptionChipClass(active)}`}
            >
              <svg
                viewBox="0 0 100 100"
                className="w-7 h-7 shrink-0"
                aria-hidden="true"
                data-testid={thumbTestIdPrefix ? `${thumbTestIdPrefix}-${opt.id}` : undefined}
              >
                <path
                  d={thumbPath}
                  fill="currentColor"
                  fillOpacity={active ? 0.2 : 0.08}
                  stroke="currentColor"
                  strokeWidth={5}
                />
              </svg>
              <div className="min-w-0">
                <div className="text-xs font-semibold leading-tight truncate">{opt.label}</div>
                <div className="text-[10px] opacity-70 mt-0.5 truncate">{opt.sub}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

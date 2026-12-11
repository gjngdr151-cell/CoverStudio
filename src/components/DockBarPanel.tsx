import {
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Shapes,
  Trash2,
} from 'lucide-react';
import type {
  DockBarBgMode,
  DockBarStyleSettings,
  DockSettings,
} from '../types/studio';
import { DOCK_CAPSULE_RADIUS_PRESETS } from '../utils/dockRenderer';
import {
  BTN_SECONDARY,
  CARD_INSET,
  DESKTOP_TAB_TRACK,
  getOptionChipClass,
  getSubTabClass,
} from '../utils/uiConstants';
import { RangeSlider } from './RangeSlider';

export type DockBarSubTab = 'style' | 'shape';

export const DOCK_BAR_BG_LABELS: Record<DockBarBgMode, string> = {
  glass: 'Стекло',
  panel: 'Программный стиль',
  live: 'Градиент',
  solid: 'Однотонный',
  photo: 'Фото',
};

interface DockBarPanelProps {
  settings: DockSettings;
  activeSubTab: DockBarSubTab;
  onSubTabChange: (tab: DockBarSubTab) => void;
  barBgPhotoImg: HTMLImageElement | null;
  barBgPhotoName: string;
  onCommitSettings: (patch: Partial<DockSettings>) => void;
  onCommitBarStyle: (patch: Partial<DockBarStyleSettings>) => void;
  onResetBarStyle: () => void;
  onPickBarBgPhoto: () => void;
  onClearBarBgPhoto: () => void;
}

const SUB_TABS: { id: DockBarSubTab; label: string; icon: typeof Palette }[] = [
  { id: 'style', label: 'Стили док-бара', icon: Palette },
  { id: 'shape', label: 'Форма и свет', icon: Shapes },
];

export function DockBarPanel({
  settings,
  activeSubTab,
  onSubTabChange,
  barBgPhotoImg,
  barBgPhotoName,
  onCommitSettings,
  onCommitBarStyle,
  onResetBarStyle,
  onPickBarBgPhoto,
  onClearBarBgPhoto,
}: DockBarPanelProps) {
  const barStyle = settings.barStyle;
  const borderWidth = Number.isFinite(settings.borderWidth)
    ? Math.max(0, Math.min(8, settings.borderWidth))
    : 2;
  const isPhotoMode = barStyle.bgMode === 'photo';

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Подразделы стиля док-бара"
        className={`${DESKTOP_TAB_TRACK} grid-cols-2`}
      >
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSubTabChange(tab.id)}
              className={getSubTabClass(active)}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeSubTab === 'style' && (
        <>
          <div className={`${CARD_INSET} p-3`}>
            <RangeSlider
              id="dock-bar-opacity"
              label="Прозрачность док-бара"
              value={barStyle.barOpacity ?? 100}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(v) => onCommitBarStyle({ barOpacity: v })}
            />
          </div>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">
              Стиль док-бара
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'solid' as const, label: 'Однотонный' },
                { id: 'photo' as const, label: 'Фото' },
              ].map((m) => {
                const active = m.id === 'photo' ? isPhotoMode : !isPhotoMode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onCommitBarStyle({ bgMode: m.id })}
                    className={`min-h-[36px] px-2 text-xs font-semibold whitespace-nowrap ${getOptionChipClass(
                      active
                    )}`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </section>

          {!isPhotoMode && (
            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)] cursor-pointer">
                <span className="font-medium">Свой цвет док-бара</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase text-[var(--cs-text-muted)]">
                    {barStyle.solidColor}
                  </span>
                  <input
                    type="color"
                    value={barStyle.solidColor}
                    onChange={(e) => onCommitBarStyle({ solidColor: e.target.value })}
                    className="w-8 h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer"
                  />
                </div>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer min-h-[28px]">
                <input
                  type="checkbox"
                  checked={barStyle.solidDepth}
                  onChange={(e) => onCommitBarStyle({ solidDepth: e.target.checked })}
                  className="w-4 h-4 accent-[var(--cs-accent)]"
                />
                <span>Мягкий матовый объём (сверху светлее)</span>
              </label>
            </div>
          )}

          {isPhotoMode && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onPickBarBgPhoto}
                  className={`flex-1 ${BTN_SECONDARY}`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{barBgPhotoImg ? 'Заменить текстуру' : 'Выбрать картинку / PNG'}</span>
                </button>
                {barBgPhotoImg && (
                  <button
                    type="button"
                    aria-label="Удалить фоновое изображение док-бара"
                    onClick={onClearBarBgPhoto}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] flex items-center justify-center text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)] hover:bg-[var(--cs-danger-soft)] transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              {barBgPhotoName && (
                <p className="text-[11px] text-[var(--cs-text-muted)] truncate">
                  Файл: {barBgPhotoName}
                </p>
              )}
              <RangeSlider
                id="dock-bar-bg-zoom"
                label="Масштаб фона"
                value={barStyle.bgPhotoZoom}
                min={100}
                max={280}
                unit="%"
                onChange={(v) => onCommitBarStyle({ bgPhotoZoom: v })}
              />
              <RangeSlider
                id="dock-bar-bg-blur"
                label="Размытие фотографии внутри док-бара"
                value={barStyle.bgPhotoBlur}
                min={0}
                max={24}
                unit="px"
                onChange={(v) => onCommitBarStyle({ bgPhotoBlur: v })}
              />
              <RangeSlider
                id="dock-bar-bg-bright"
                label="Яркость фона"
                value={barStyle.bgPhotoBrightness}
                min={40}
                max={160}
                unit="%"
                onChange={(v) => onCommitBarStyle({ bgPhotoBrightness: v })}
              />
            </div>
          )}
        </>
      )}

      {activeSubTab === 'shape' && (
        <>
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--cs-text)]">
                Форма капсулы
              </h3>
              <span className="text-[11px] font-mono text-[var(--cs-text-muted)]">
                R{barStyle.capsuleRadius}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {DOCK_CAPSULE_RADIUS_PRESETS.map((opt) => {
                const active = barStyle.capsuleRadius === opt.radius;
                return (
                  <button
                    key={opt.radius}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onCommitBarStyle({ capsuleRadius: opt.radius })}
                    className={`min-h-[54px] px-2.5 py-2 text-left flex items-center gap-2.5 min-w-0 ${getOptionChipClass(active)}`}
                  >
                    <svg viewBox="0 0 64 36" className="w-10 h-7 shrink-0" aria-hidden="true">
                      <rect x="3" y="4" width="58" height="28" rx={Math.max(0, Math.min(14, opt.radius / 8))} fill="currentColor" fillOpacity={active ? 0.24 : 0.10} stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold leading-tight truncate">{opt.label}</span>
                      <span className="block text-[10px] opacity-70 mt-0.5">Радиус {opt.radius}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <RangeSlider
              id="dock-bar-radius"
              label="Скругление углов"
              value={barStyle.capsuleRadius}
              min={0}
              max={112}
              unit="px"
              onChange={(v) => onCommitBarStyle({ capsuleRadius: v })}
            />
          </section>

          <RangeSlider
            id="dock-bar-border-width-shape"
            label="Толщина обводки (иконка и док)"
            value={borderWidth}
            min={0}
            max={8}
            step={0.5}
            unit="px"
            hints={['0 px (Без обводки)', '8 px (Толстая)']}
            onChange={(v) => onCommitSettings({ borderWidth: v })}
          />

          <RangeSlider
            id="dock-bar-rim"
            label="Верхний блик / фаска"
            value={barStyle.rimGloss}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => onCommitBarStyle({ rimGloss: v })}
          />

          <hr className="border-[var(--cs-border)]" />

          <div className="space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--cs-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={barStyle.showLiquidGlass}
                onChange={(e) => onCommitBarStyle({ showLiquidGlass: e.target.checked })}
                className="w-4 h-4 accent-[var(--cs-accent)]"
              />
              <span>Эффект жидкого стекла</span>
            </label>
            {barStyle.showLiquidGlass && (
              <details className={`${CARD_INSET} p-3`}>
                <summary className="cursor-pointer text-xs font-semibold text-[var(--cs-text)]">
                  Тонкая настройка стекла
                </summary>
                <div className="pt-3 space-y-3">
                  <RangeSlider
                    id="dock-bar-glass-edge"
                    label="Преломление краёв"
                    value={barStyle.glassEdge}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) => onCommitBarStyle({ glassEdge: v })}
                  />
                  <RangeSlider
                    id="dock-bar-glass-wave"
                    label="Волна стекла"
                    value={barStyle.glassWave}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) => onCommitBarStyle({ glassWave: v })}
                  />
                </div>
              </details>
            )}
          </div>

          <button type="button" onClick={onResetBarStyle} className={`w-full ${BTN_SECONDARY}`}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить стиль док-бара</span>
          </button>
        </>
      )}
    </div>
  );
}

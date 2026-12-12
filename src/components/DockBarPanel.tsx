import {
  Palette,
  RotateCcw,
  Shapes,
  Sparkles,
} from 'lucide-react';
import { ColorField } from './ColorField';
import type {
  DockBarBgMode,
  DockBarStyleSettings,
  DockPanelPresetId,
  DockSettings,
} from '../types/studio';
import {
  DOCK_CAPSULE_RADIUS_PRESETS,
  DOCK_PANEL_PRESETS,
} from '../utils/dockRenderer';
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
  panel: 'Liquid Glass',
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
  { id: 'style', label: 'Liquid Glass', icon: Palette },
  { id: 'shape', label: 'Форма и свет', icon: Shapes },
];

const MATERIALS: { id: DockPanelPresetId; label: string; description: string; swatch: string; mode: 'liquid' }[] = [
  {
    id: 'crystal',
    label: 'Liquid Glass',
    description: 'Единственная стеклянная поверхность',
    swatch: 'linear-gradient(145deg,#ffffffb8 0%,#c9ddf466 42%,#9fb5cf55 72%,#ffffff9c 100%)',
    mode: 'liquid',
  },
];

export function DockBarPanel({
  settings,
  activeSubTab,
  onSubTabChange,
  onCommitSettings,
  onCommitBarStyle,
  onResetBarStyle,
}: DockBarPanelProps) {
  const barStyle = settings.barStyle;
  const borderWidth = Number.isFinite(settings.borderWidth)
    ? Math.max(0, Math.min(8, settings.borderWidth))
    : 2;
  const chooseMaterial = (id: DockPanelPresetId) => {
    const preset = DOCK_PANEL_PRESETS.find((item) => item.id === id);
    if (!preset) return;
    const h = preset.harmony;
    onCommitSettings({
      mode: h.mode,
      blur: h.blur,
      density: h.density,
      colorHex: h.colorHex,
      highlight: h.highlight,
      borderWidth: h.borderWidth,
    });
    onCommitBarStyle({
      bgMode: 'panel',
      panelId: id,
      capsuleRadius: h.capsuleRadius,
    });
  };

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Настройки внешнего вида док-бара" className={`${DESKTOP_TAB_TRACK} grid-cols-2`}>
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button key={tab.id} type="button" role="tab" aria-selected={active}
              onClick={() => onSubTabChange(tab.id)} className={getSubTabClass(active)}>
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeSubTab === 'style' && (
        <>
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--cs-text)]">Материал поверхности</h3>
              <span className="text-[10px] text-[var(--cs-text-muted)]">1 материал</span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {MATERIALS.map((material) => {
                const active = barStyle.bgMode === 'panel' && barStyle.panelId === material.id;
                return (
                  <button key={material.id} type="button" aria-pressed={active}
                    onClick={() => chooseMaterial(material.id)}
                    className={`min-w-0 rounded-xl border p-3 text-left transition-all ${getOptionChipClass(active)}`}>
                    <span className="mb-2 block h-9 rounded-lg border border-black/10 dark:border-white/15"
                      style={{ background: material.swatch }} />
                    <span className="block text-xs font-semibold leading-tight">{material.label}</span>
                    <span className="mt-1 block text-[10px] leading-snug text-[var(--cs-text-muted)]">{material.description}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <div className={`${CARD_INSET} p-3 space-y-3`}>
              <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)]">
                <span>Цвет поверхности</span>
                <ColorField value={barStyle.solidColor}
                  onChange={(value) => onCommitBarStyle({ solidColor: value })}
                  ariaLabel="Цвет док-бара" />
              </label>
              <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer">
                <input type="checkbox" checked={barStyle.solidDepth}
                  onChange={(e) => onCommitBarStyle({ solidDepth: e.target.checked })}
                  className="w-4 h-4 accent-[var(--cs-accent)]" />
                <span>Объёмный градиент поверхности</span>
              </label>
            </div>
          )}

          {isGradientMode && (
            <div className={`${CARD_INSET} p-3 space-y-3`}>
              <h3 className="text-xs font-semibold text-[var(--cs-text)]">Цветовой перелив</h3>
              <div className="grid grid-cols-3 gap-2">
                {barStyle.referenceGradient.colors.map((color, index) => (
                  <label key={index} className="min-w-0 space-y-1">
                    <span className="block text-[10px] text-[var(--cs-text-muted)]">Цвет {index + 1}</span>
                    <ColorField value={color} onChange={(value) => {
                      const colors = [...barStyle.referenceGradient.colors] as [string, string, string];
                      colors[index] = value;
                      updateGradient({ colors });
                    }} ariaLabel={`Цвет градиента ${index + 1}`} />
                  </label>
                ))}
              </div>
              <RangeSlider id="dock-gradient-softness" label="Мягкость переходов"
                value={barStyle.referenceGradient.softness} min={20} max={100} unit="%"
                onChange={(v) => updateGradient({ softness: v })} />
              <RangeSlider id="dock-gradient-intensity" label="Интенсивность цвета"
                value={barStyle.referenceGradient.intensity} min={50} max={150} unit="%"
                onChange={(v) => updateGradient({ intensity: v })} />
            </div>
          )}

          {isPhotoMode && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <button type="button" onClick={onPickBarBgPhoto} className={`flex-1 ${BTN_SECONDARY}`}>
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{barBgPhotoImg ? 'Заменить текстуру' : 'Выбрать картинку / PNG'}</span>
                </button>
                {barBgPhotoImg && (
                  <button type="button" aria-label="Удалить фоновое изображение док-бара"
                    onClick={onClearBarBgPhoto}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] flex items-center justify-center text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)]">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              {barBgPhotoName && <p className="text-[11px] text-[var(--cs-text-muted)] truncate">Файл: {barBgPhotoName}</p>}
              <RangeSlider id="dock-bar-bg-zoom" label="Масштаб текстуры" value={barStyle.bgPhotoZoom} min={100} max={280} unit="%"
                onChange={(v) => onCommitBarStyle({ bgPhotoZoom: v })} />
              <RangeSlider id="dock-bar-bg-blur" label="Размытие текстуры" value={barStyle.bgPhotoBlur} min={0} max={24} unit="px"
                onChange={(v) => onCommitBarStyle({ bgPhotoBlur: v })} />
              <RangeSlider id="dock-bar-bg-bright" label="Яркость текстуры" value={barStyle.bgPhotoBrightness} min={40} max={160} unit="%"
                onChange={(v) => onCommitBarStyle({ bgPhotoBrightness: v })} />
            </div>
          )}

          <div className={`${CARD_INSET} p-3 space-y-3`}>
            <RangeSlider id="dock-bar-opacity" label="Прозрачность док-бара"
              value={barStyle.barOpacity ?? 100} min={0} max={100} step={1} unit="%"
              onChange={(v) => onCommitBarStyle({ barOpacity: v })} />
            <RangeSlider id="dock-material-opacity" label="Плотность Liquid Glass"
              value={barStyle.panelOpacity} min={30} max={200} unit="%"
              onChange={(v) => onCommitBarStyle({ panelOpacity: v })} />
            <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer">
              <input type="checkbox" checked={barStyle.centerBandEnabled}
                onChange={(e) => onCommitBarStyle({ centerBandEnabled: e.target.checked })}
                className="w-4 h-4 accent-[var(--cs-accent)]" />
              <span>Показывать полосу по центру</span>
            </label>
            <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer">
              <input type="checkbox" checked={barStyle.panelTintEnabled}
                onChange={(e) => onCommitBarStyle({ panelTintEnabled: e.target.checked })}
                className="w-4 h-4 accent-[var(--cs-accent)]" />
              <span>Тонировать материал выбранным цветом</span>
            </label>
            {barStyle.panelTintEnabled && (
              <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)]">
                <span>Цвет тонировки</span>
                <ColorField value={barStyle.panelTintColor}
                  onChange={(value) => onCommitBarStyle({ panelTintColor: value })}
                  ariaLabel="Цвет тонировки док-бара" />
              </label>
            )}
          </div>
        </>
      )}

      {activeSubTab === 'shape' && (
        <>
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--cs-text)]">Геометрия капсулы</h3>
              <span className="text-[11px] font-mono text-[var(--cs-text-muted)]">R{barStyle.capsuleRadius}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {DOCK_CAPSULE_RADIUS_PRESETS.map((opt) => {
                const active = barStyle.capsuleRadius === opt.radius;
                return (
                  <button key={opt.radius} type="button" aria-pressed={active}
                    onClick={() => onCommitBarStyle({ capsuleRadius: opt.radius })}
                    className={`min-h-[54px] px-2.5 py-2 text-left flex items-center gap-2.5 min-w-0 ${getOptionChipClass(active)}`}>
                    <svg viewBox="0 0 64 36" className="w-10 h-7 shrink-0" aria-hidden="true">
                      <rect x="3" y="4" width="58" height="28" rx={Math.max(0, Math.min(14, opt.radius / 8))}
                        fill="currentColor" fillOpacity={active ? 0.24 : 0.10} stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold leading-tight truncate">{opt.label}</span>
                      <span className="block text-[10px] opacity-70 mt-0.5">Радиус {opt.radius}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <RangeSlider id="dock-bar-radius" label="Скругление углов" value={barStyle.capsuleRadius}
              min={0} max={112} unit="px" onChange={(v) => onCommitBarStyle({ capsuleRadius: v })} />
          </section>

          <section className={`${CARD_INSET} p-3 space-y-3`}>
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cs-text)]">
              <Sparkles className="w-3.5 h-3.5 text-[var(--cs-accent-text)]" />
              <span>Свет, отражения и объём</span>
            </div>
            <RangeSlider id="dock-bar-highlight" label="Интенсивность бликов"
              value={settings.highlight} min={0} max={100} unit="%"
              onChange={(v) => onCommitSettings({ highlight: v })} />
            <RangeSlider id="dock-bar-reflection" label="Зеркальные отражения"
              value={barStyle.reflectionStrength} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ reflectionStrength: v })} />
            <RangeSlider id="dock-bar-rim" label="Блик по кромке / фаска"
              value={barStyle.rimGloss} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ rimGloss: v })} />
            <RangeSlider id="dock-bar-glow" label="Внешнее свечение"
              value={barStyle.glowIntensity} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ glowIntensity: v })} />
            <RangeSlider id="dock-bar-shadow" label="Глубина и мягкая тень"
              value={barStyle.shadowDepth} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ shadowDepth: v })} />
            <RangeSlider id="dock-bar-border-width" label="Толщина контура"
              value={borderWidth} min={0} max={8} step={0.5} unit="px"
              onChange={(v) => onCommitSettings({ borderWidth: v })} />
          </section>

          <button type="button" onClick={onResetBarStyle} className={`w-full ${BTN_SECONDARY}`}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить стиль док-бара</span>
          </button>
        </>
      )}
    </div>
  );
}

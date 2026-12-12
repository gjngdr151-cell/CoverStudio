import {
  Image as ImageIcon,
  Layers3,
  Lightbulb,
  Palette,
  RotateCcw,
  Shapes,
  Sparkles,
  Trash2,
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

export type DockBarSubTab = 'material' | 'light' | 'scene';

export const DOCK_BAR_BG_LABELS: Record<DockBarBgMode, string> = {
  glass: 'Стекло',
  panel: 'Материал',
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
  { id: 'material', label: 'Материал', icon: Layers3 },
  { id: 'light', label: 'Свет и оптика', icon: Lightbulb },
  { id: 'scene', label: 'Фон и форма', icon: Shapes },
];

const MATERIAL_FAMILIES: {
  id: string;
  label: string;
  description: string;
  presetIds: DockPanelPresetId[];
  defaultPreset: DockPanelPresetId;
  swatch: string;
  roughness: number;
}[] = [
  {
    id: 'liquid',
    label: 'Liquid Glass',
    description: 'Прозрачная линза с оптическими бликами',
    presetIds: ['crystal', 'xiaomiCrystal', 'aurora'],
    defaultPreset: 'crystal',
    swatch: 'linear-gradient(125deg,#ffffff 0%,#d9f1ff 18%,#8ab8e8 34%,#ffffff 47%,#a7c7e8 62%,#f9fdff 78%,#6b94c5 100%)',
    roughness: 8,
  },
  {
    id: 'frost',
    label: 'Матовое стекло',
    description: 'Молочное рассеивание и мягкая поверхность',
    presetIds: ['iosFrost', 'oneUiClean', 'pearl'],
    defaultPreset: 'iosFrost',
    swatch: 'linear-gradient(145deg,#ffffff 0%,#eef3f8 42%,#c9d4e2 100%)',
    roughness: 78,
  },
  {
    id: 'acrylic',
    label: 'Прозрачный пластик',
    description: 'Дымчатый акрил с глубиной и кромкой',
    presetIds: ['smokyAcrylic', 'iosDarkGlass'],
    defaultPreset: 'smokyAcrylic',
    swatch: 'linear-gradient(145deg,#a8d7f0 0%,#536b80 26%,#1c2a3b 54%,#71899d 72%,#101722 100%)',
    roughness: 14,
  },
  {
    id: 'gloss',
    label: 'Глянцевый лак',
    description: 'Зеркальная поверхность и глубокий блеск',
    presetIds: ['midnight', 'neon'],
    defaultPreset: 'midnight',
    swatch: 'linear-gradient(180deg,#9aa9bd 0%,#273142 18%,#070a12 47%,#263246 50%,#03050a 100%)',
    roughness: 4,
  },
  {
    id: 'metal',
    label: 'Металл',
    description: 'Шлифованный алюминий и матовый титан',
    presetIds: ['silverRim', 'titanium'],
    defaultPreset: 'silverRim',
    swatch: 'linear-gradient(180deg,#f8fbff 0%,#aab6c5 18%,#eef2f7 32%,#697789 49%,#dbe2ea 65%,#788596 82%,#f8fafc 100%)',
    roughness: 38,
  },
];

function getFamilyForPreset(id: DockPanelPresetId) {
  return MATERIAL_FAMILIES.find((family) => family.presetIds.includes(id)) ?? MATERIAL_FAMILIES[0];
}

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
  const isGradientMode = barStyle.bgMode === 'live';
  const isPanelMode = barStyle.bgMode === 'panel';
  const activeFamily = getFamilyForPreset(barStyle.panelId);

  const chooseMaterial = (familyId: string) => {
    const family = MATERIAL_FAMILIES.find((item) => item.id === familyId);
    if (!family) return;
    const preset = DOCK_PANEL_PRESETS.find((item) => item.id === family.defaultPreset);
    if (!preset) return;
    onCommitSettings({
      mode: preset.harmony.mode,
      blur: preset.harmony.blur,
      density: preset.harmony.density,
      colorHex: preset.harmony.colorHex,
      highlight: preset.harmony.highlight,
      borderWidth: preset.harmony.borderWidth,
    });
    onCommitBarStyle({
      bgMode: 'panel',
      panelId: family.defaultPreset,
      capsuleRadius: preset.harmony.capsuleRadius,
      surfaceRoughness: family.roughness,
      reflectionStrength: family.id === 'frost' ? 18 : family.id === 'metal' ? 54 : 68,
      reflectionWidth: family.id === 'gloss' ? 28 : 48,
      reflectionAngle: family.id === 'metal' ? 90 : 318,
    });
  };

  const chooseVariant = (id: DockPanelPresetId) => {
    const preset = DOCK_PANEL_PRESETS.find((item) => item.id === id);
    if (!preset) return;
    onCommitSettings({
      mode: preset.harmony.mode,
      blur: preset.harmony.blur,
      density: preset.harmony.density,
      colorHex: preset.harmony.colorHex,
      highlight: preset.harmony.highlight,
      borderWidth: preset.harmony.borderWidth,
    });
    onCommitBarStyle({ bgMode: 'panel', panelId: id, capsuleRadius: preset.harmony.capsuleRadius });
  };

  const updateGradient = (patch: Partial<DockBarStyleSettings['referenceGradient']>) => {
    onCommitBarStyle({
      referenceGradient: {
        ...barStyle.referenceGradient,
        ...patch,
        colors: [...barStyle.referenceGradient.colors] as [string, string, string],
      },
    });
  };

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Инструменты оформления док-бара"
        className={`${DESKTOP_TAB_TRACK} grid-cols-3`}>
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

      {activeSubTab === 'material' && (
        <>
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--cs-text)]">Физический тип поверхности</h3>
              <span className="text-[10px] text-[var(--cs-text-muted)]">5 материалов</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MATERIAL_FAMILIES.map((family) => {
                const active = isPanelMode && activeFamily.id === family.id;
                return (
                  <button key={family.id} type="button" aria-pressed={active}
                    onClick={() => chooseMaterial(family.id)}
                    className={`min-w-0 rounded-xl border p-2.5 text-left transition-all ${getOptionChipClass(active)}`}>
                    <span className="relative mb-2 flex h-10 items-center overflow-hidden rounded-lg border border-black/10 dark:border-white/15"
                      style={{ background: family.swatch }}>
                      <span className="absolute inset-x-1 top-[2px] h-[35%] rounded-full bg-white/45 blur-[3px]" />
                      <span className="absolute inset-x-2 bottom-[3px] h-px bg-white/60" />
                    </span>
                    <span className="block text-[11px] font-semibold leading-tight">{family.label}</span>
                    <span className="mt-1 block text-[9px] leading-snug text-[var(--cs-text-muted)]">{family.description}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {isPanelMode && (
            <section className={`${CARD_INSET} space-y-2.5 p-3`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--cs-text)]">Характер поверхности</h3>
                <span className="text-[10px] text-[var(--cs-text-muted)]">{activeFamily.label}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeFamily.presetIds.map((id) => {
                  const preset = DOCK_PANEL_PRESETS.find((item) => item.id === id);
                  if (!preset) return null;
                  const active = barStyle.panelId === id;
                  return (
                    <button key={id} type="button" aria-pressed={active}
                      onClick={() => chooseVariant(id)}
                      className={`min-h-8 rounded-lg border px-2.5 py-1.5 text-[10px] font-semibold ${getOptionChipClass(active)}`}>
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] leading-relaxed text-[var(--cs-text-muted)]">
                {DOCK_PANEL_PRESETS.find((item) => item.id === barStyle.panelId)?.sub ?? 'Выбранный профиль материала'}
              </p>
            </section>
          )}

          <section className={`${CARD_INSET} space-y-3 p-3`}>
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">Плотность и оттенок</h3>
            <RangeSlider id="dock-material-density" label="Плотность материала"
              value={settings.density} min={0} max={100} unit="%"
              onChange={(v) => onCommitSettings({ density: v })} />
            <RangeSlider id="dock-material-opacity" label="Насыщенность слоя"
              value={barStyle.panelOpacity} min={30} max={200} unit="%"
              onChange={(v) => onCommitBarStyle({ panelOpacity: v })} />
            <RangeSlider id="dock-bar-opacity" label="Общая прозрачность"
              value={barStyle.barOpacity ?? 100} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ barOpacity: v })} />
            <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)]">
              <span>Цвет тонировки</span>
              <span className="flex items-center gap-2">
                <input type="checkbox" checked={barStyle.panelTintEnabled}
                  onChange={(e) => onCommitBarStyle({ panelTintEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[var(--cs-accent)]" />
                <ColorField value={barStyle.panelTintColor}
                  onChange={(value) => onCommitBarStyle({ panelTintEnabled: true, panelTintColor: value })}
                  ariaLabel="Цвет тонировки док-бара" />
              </span>
            </label>
            <RangeSlider id="dock-material-roughness" label="Шероховатость / матовость"
              value={barStyle.surfaceRoughness} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ surfaceRoughness: v })} />
          </section>
        </>
      )}

      {activeSubTab === 'light' && (
        <>
          <section className={`${CARD_INSET} space-y-3 p-3`}>
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cs-text)]">
              <Sparkles className="h-3.5 w-3.5 text-[var(--cs-accent-text)]" />
              <span>Отражения и блики</span>
            </div>
            <RangeSlider id="dock-reflection-strength" label="Сила отражения"
              value={barStyle.reflectionStrength} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ reflectionStrength: v })} />
            <RangeSlider id="dock-reflection-width" label="Ширина световой полосы"
              value={barStyle.reflectionWidth} min={10} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ reflectionWidth: v })} />
            <RangeSlider id="dock-reflection-angle" label="Угол отражения"
              value={barStyle.reflectionAngle} min={0} max={360} step={1} unit="°"
              onChange={(v) => onCommitBarStyle({ reflectionAngle: v })} />
            <RangeSlider id="dock-highlight-strength" label="Общее освещение поверхности"
              value={settings.highlight} min={0} max={100} unit="%"
              onChange={(v) => onCommitSettings({ highlight: v })} />
            <RangeSlider id="dock-rim-gloss" label="Блик по кромке"
              value={barStyle.rimGloss} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ rimGloss: v })} />
          </section>

          <section className={`${CARD_INSET} space-y-3 p-3`}>
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">Внешнее свечение</h3>
            <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)]">
              <span>Цвет свечения</span>
              <ColorField value={barStyle.glowColor}
                onChange={(value) => onCommitBarStyle({ glowColor: value })}
                ariaLabel="Цвет внешнего свечения" />
            </label>
            <RangeSlider id="dock-glow-strength" label="Интенсивность свечения"
              value={barStyle.glowIntensity} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ glowIntensity: v })} />
            <RangeSlider id="dock-shadow-depth" label="Глубина тени"
              value={barStyle.shadowDepth} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ shadowDepth: v })} />
            <RangeSlider id="dock-shadow-softness" label="Мягкость тени"
              value={barStyle.shadowSoftness} min={0} max={100} unit="%"
              onChange={(v) => onCommitBarStyle({ shadowSoftness: v })} />
          </section>

          <section className={`${CARD_INSET} space-y-3 p-3`}>
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">Стеклянная оптика</h3>
            <RangeSlider id="dock-blur-strength" label="Размытие фона под стеклом"
              value={settings.blur} min={0} max={45} unit="px"
              onChange={(v) => onCommitSettings({ blur: v })} />
            <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer">
              <input type="checkbox" checked={barStyle.showLiquidGlass}
                onChange={(e) => onCommitBarStyle({ showLiquidGlass: e.target.checked })}
                className="h-4 w-4 accent-[var(--cs-accent)]" />
              <span>Включить преломление стекла</span>
            </label>
            {barStyle.showLiquidGlass && (
              <>
                <RangeSlider id="dock-glass-edge" label="Преломление по краям"
                  value={barStyle.glassEdge} min={0} max={100} unit="%"
                  onChange={(v) => onCommitBarStyle({ glassEdge: v })} />
                <RangeSlider id="dock-glass-wave" label="Волна преломления"
                  value={barStyle.glassWave} min={0} max={100} unit="%"
                  onChange={(v) => onCommitBarStyle({ glassWave: v })} />
              </>
            )}
          </section>
        </>
      )}

      {activeSubTab === 'scene' && (
        <>
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">Источник поверхности</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'panel' as const, label: 'Материал' },
                { id: 'solid' as const, label: 'Цвет' },
                { id: 'live' as const, label: 'Градиент' },
                { id: 'photo' as const, label: 'Фото' },
                { id: 'glass' as const, label: 'Стекло' },
              ].map((mode) => (
                <button key={mode.id} type="button" aria-pressed={barStyle.bgMode === mode.id}
                  onClick={() => onCommitBarStyle({ bgMode: mode.id })}
                  className={`min-h-[38px] px-2 text-xs font-semibold ${getOptionChipClass(barStyle.bgMode === mode.id)}`}>
                  {mode.label}
                </button>
              ))}
            </div>
          </section>

          {barStyle.bgMode === 'solid' && (
            <section className={`${CARD_INSET} space-y-3 p-3`}>
              <h3 className="text-xs font-semibold text-[var(--cs-text)]">Однотонная поверхность</h3>
              <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)]">
                <span>Цвет</span>
                <ColorField value={barStyle.solidColor}
                  onChange={(value) => onCommitBarStyle({ solidColor: value })}
                  ariaLabel="Цвет док-бара" />
              </label>
              <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer">
                <input type="checkbox" checked={barStyle.solidDepth}
                  onChange={(e) => onCommitBarStyle({ solidDepth: e.target.checked })}
                  className="h-4 w-4 accent-[var(--cs-accent)]" />
                <span>Объёмный градиент</span>
              </label>
            </section>
          )}

          {isGradientMode && (
            <section className={`${CARD_INSET} space-y-3 p-3`}>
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
            </section>
          )}

          {isPhotoMode && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <button type="button" onClick={onPickBarBgPhoto} className={`flex-1 ${BTN_SECONDARY}`}>
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>{barBgPhotoImg ? 'Заменить текстуру' : 'Выбрать изображение'}</span>
                </button>
                {barBgPhotoImg && (
                  <button type="button" aria-label="Удалить изображение поверхности"
                    onClick={onClearBarBgPhoto}
                    className="flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)]">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              {barBgPhotoName && <p className="truncate text-[11px] text-[var(--cs-text-muted)]">Файл: {barBgPhotoName}</p>}
              <RangeSlider id="dock-photo-zoom" label="Масштаб текстуры" value={barStyle.bgPhotoZoom} min={100} max={280} unit="%"
                onChange={(v) => onCommitBarStyle({ bgPhotoZoom: v })} />
              <RangeSlider id="dock-photo-blur" label="Размытие текстуры" value={barStyle.bgPhotoBlur} min={0} max={24} unit="px"
                onChange={(v) => onCommitBarStyle({ bgPhotoBlur: v })} />
              <RangeSlider id="dock-photo-brightness" label="Яркость текстуры" value={barStyle.bgPhotoBrightness} min={40} max={160} unit="%"
                onChange={(v) => onCommitBarStyle({ bgPhotoBrightness: v })} />
            </section>
          )}

          <section className={`${CARD_INSET} space-y-3 p-3`}>
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">Геометрия капсулы</h3>
            <div className="grid grid-cols-2 gap-2">
              {DOCK_CAPSULE_RADIUS_PRESETS.map((opt) => {
                const active = barStyle.capsuleRadius === opt.radius;
                return (
                  <button key={opt.radius} type="button" aria-pressed={active}
                    onClick={() => onCommitBarStyle({ capsuleRadius: opt.radius })}
                    className={`flex min-h-[48px] min-w-0 items-center gap-2 rounded-xl border px-2 py-2 text-left ${getOptionChipClass(active)}`}>
                    <svg viewBox="0 0 64 36" className="h-7 w-10 shrink-0" aria-hidden="true">
                      <rect x="3" y="4" width="58" height="28" rx={Math.max(0, Math.min(14, opt.radius / 8))}
                        fill="currentColor" fillOpacity={active ? 0.24 : 0.10} stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold leading-tight">{opt.label}</span>
                      <span className="mt-0.5 block text-[10px] opacity-70">R {opt.radius}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <RangeSlider id="dock-capsule-radius" label="Точное скругление"
              value={barStyle.capsuleRadius} min={0} max={112} unit="px"
              onChange={(v) => onCommitBarStyle({ capsuleRadius: v })} />
            <RangeSlider id="dock-capsule-border" label="Толщина контура"
              value={borderWidth} min={0} max={8} step={0.5} unit="px"
              onChange={(v) => onCommitSettings({ borderWidth: v })} />
          </section>

          <button type="button" onClick={onResetBarStyle} className={`w-full ${BTN_SECONDARY}`}>
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Сбросить оформление док-бара</span>
          </button>
        </>
      )}
    </div>
  );
}

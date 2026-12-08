import { useEffect, useRef, useState } from 'react';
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
  DockGlassMode,
  DockPanelGroupId,
  DockPanelPresetId,
  DockSettings,
  ReferenceGradientConfig,
} from '../types/studio';
import {
  DOCK_CAPSULE_RADIUS_PRESETS,
  DOCK_GLASS_TINTS,
  DOCK_PANEL_GROUPS,
  DOCK_PANEL_PRESETS,
  renderProceduralDockPanel,
} from '../utils/dockRenderer';
import { ICON_SOLID_SWATCHES } from '../utils/iconRenderer';
import { LIVE_GRADIENT_PRESETS } from '../utils/presets';
import { BTN_SECONDARY, scheduleLiveThumbRender } from '../utils/uiConstants';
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
  isPanelOpen: boolean;
  barBgPhotoImg: HTMLImageElement | null;
  barBgPhotoName: string;
  onCommitSettings: (patch: Partial<DockSettings>) => void;
  onCommitBarStyle: (patch: Partial<DockBarStyleSettings>) => void;
  onApplyPanelPreset: (presetId: DockPanelPresetId) => void;
  onApplyGlassPreset: (mode: DockGlassMode) => void;
  onResetBarStyle: () => void;
  onPickBarBgPhoto: () => void;
  onClearBarBgPhoto: () => void;
}

const SUB_TABS: { id: DockBarSubTab; label: string; icon: typeof Palette }[] = [
  { id: 'style', label: 'Стили / Панели', icon: Palette },
  { id: 'shape', label: 'Форма и свет', icon: Shapes },
];

export function DockBarPanel({
  settings,
  activeSubTab,
  onSubTabChange,
  isPanelOpen,
  barBgPhotoImg,
  barBgPhotoName,
  onCommitSettings,
  onCommitBarStyle,
  onApplyPanelPreset,
  onApplyGlassPreset,
  onResetBarStyle,
  onPickBarBgPhoto,
  onClearBarBgPhoto,
}: DockBarPanelProps) {
  const thumbCanvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const panelThumbRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const [activeGroup, setActiveGroup] = useState<'all' | DockPanelGroupId>('all');
  const barStyle = settings.barStyle;
  const borderWidth = Number.isFinite(settings.borderWidth)
    ? Math.max(0, Math.min(8, settings.borderWidth))
    : 2;

  useEffect(() => {
    if (!isPanelOpen || activeSubTab !== 'style' || barStyle.bgMode !== 'panel') return;
    for (const preset of DOCK_PANEL_PRESETS) {
      const c = panelThumbRefs.current[preset.id];
      if (!c) continue;
      const w = 160;
      const h = 50;
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const ctx = c.getContext('2d');
      if (!ctx) continue;
      // Draw rich subtle preview backdrop so glass/translucency differences are immediately clear
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0f2744');
      bg.addColorStop(0.5, '#d94c7a');
      bg.addColorStop(1, '#3b577c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      renderProceduralDockPanel({
        ctx,
        boxX: 8,
        boxY: 8,
        boxW: w - 16,
        boxH: h - 16,
        radius: Math.round((preset.harmony.capsuleRadius / 224) * (h - 16)),
        panelId: preset.id,
        opacityPct: 100,
        rimWidth: preset.harmony.borderWidth,
        highQuality: false,
      });
    }
  }, [isPanelOpen, activeSubTab, barStyle.bgMode, activeGroup]);

  useEffect(() => {
    const visible = isPanelOpen && activeSubTab === 'style' && barStyle.bgMode === 'live';
    return scheduleLiveThumbRender(visible, barStyle.referenceGradient, thumbCanvasRefs.current);
  }, [
    isPanelOpen,
    activeSubTab,
    barStyle.bgMode,
    barStyle.referenceGradient.style,
    barStyle.referenceGradient.colors[0],
    barStyle.referenceGradient.colors[1],
    barStyle.referenceGradient.colors[2],
    barStyle.referenceGradient.softness,
    barStyle.referenceGradient.intensity,
  ]);

  const updateRefGradient = (cfg: ReferenceGradientConfig) => {
    onCommitBarStyle({ referenceGradient: cfg, bgMode: 'live' });
  };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Подразделы стиля док-бара"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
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
              className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeSubTab === 'style' && (
        <>
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Стиль док-бара
            </h3>
            <div className="grid grid-cols-6 gap-1.5">
              {[
                { id: 'glass', label: 'Стекло', span: 'col-span-3' },
                { id: 'panel', label: 'Стили (13)', span: 'col-span-3' },
                { id: 'live', label: 'Градиент', span: 'col-span-2' },
                { id: 'solid', label: 'Однотонный', span: 'col-span-2' },
                { id: 'photo', label: 'Фото', span: 'col-span-2' },
              ].map((m) => {
                const active = barStyle.bgMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onCommitBarStyle({ bgMode: m.id as DockBarBgMode })}
                    className={`${m.span} min-h-[36px] px-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </section>

          {barStyle.bgMode === 'glass' && (
            <>
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Режим стекла
                  </h4>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {settings.mode === 'liquid' ? 'iOS 26–27' : 'Матовый режим'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'liquid', label: 'Жидкое стекло', sub: 'Линза и преломление' },
                    { id: 'blur', label: 'Матовый режим', sub: 'Классическая дымка' },
                  ].map((m) => {
                    const active = settings.mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onApplyGlassPreset(m.id as DockGlassMode)}
                        className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors ${
                          active
                            ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <div className="text-xs font-semibold leading-tight whitespace-nowrap">
                          {m.label}
                        </div>
                        <div className="text-[10px] opacity-75 mt-0.5 truncate">{m.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <hr className="border-zinc-200 dark:border-zinc-800" />

              <section className="space-y-3.5">
                <RangeSlider
                  id="dock-density"
                  label="Прозрачность / Плотность"
                  value={settings.density}
                  min={0}
                  max={100}
                  unit="%"
                  hints={['Прозрачный (стекло)', 'Плотный матовый']}
                  onChange={(v) => onCommitSettings({ density: v })}
                />
                <RangeSlider
                  id="dock-blur"
                  label="Размытие стекла док-бара"
                  value={settings.blur}
                  min={0}
                  max={45}
                  unit="px"
                  hints={['0 px (Чёткая линза)', '45 px (Сильное размытие)']}
                  onChange={(v) => onCommitSettings({ blur: v })}
                />
                <details className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-zinc-700 dark:text-zinc-300">Дополнительно: объёмный блик</summary>
                  <div className="pt-3">
                    <RangeSlider id="dock-highlight" label="Объёмный блик линзы" value={settings.highlight} min={0} max={100} unit="%" hints={['Плоский (без бликов)', 'Сильный объём']} onChange={(v) => onCommitSettings({ highlight: v })} />
                  </div>
                </details>
              </section>

              <hr className="border-zinc-200 dark:border-zinc-800" />

              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="dock-tint-color"
                    className="text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  >
                    Оттенок стекла
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase text-zinc-500 dark:text-zinc-400">
                      {settings.colorHex}
                    </span>
                    <input
                      id="dock-tint-color"
                      type="color"
                      value={settings.colorHex}
                      onChange={(e) => onCommitSettings({ colorHex: e.target.value })}
                      className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {DOCK_GLASS_TINTS.map((tint) => {
                    const active = settings.colorHex.toLowerCase() === tint.hex.toLowerCase();
                    return (
                      <button
                        key={tint.hex}
                        type="button"
                        title={tint.name}
                        aria-label={tint.name}
                        onClick={() => onCommitSettings({ colorHex: tint.hex })}
                        className={`h-8 rounded-lg border transition-all flex items-center justify-center ${
                          active
                            ? 'border-blue-500 ring-2 ring-blue-500/35 scale-[1.03]'
                            : 'border-zinc-300 dark:border-zinc-700 hover:scale-[1.03]'
                        }`}
                        style={{ backgroundColor: tint.hex }}
                      />
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {barStyle.bgMode === 'panel' && (
            <div className="space-y-3.5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Программные стили
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Направления стилей док-бара"
                  className="flex flex-wrap gap-1"
                >
                  {([{ id: 'all', label: 'Все' }, ...DOCK_PANEL_GROUPS] as const).map((g) => {
                    const selected = activeGroup === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setActiveGroup(g.id)}
                        className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
                          selected
                            ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        {g.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {DOCK_PANEL_PRESETS.filter(
                    (preset) => activeGroup === 'all' || preset.group === activeGroup
                  ).map((preset) => {
                    const active = barStyle.panelId === preset.id;
                    const groupLabel =
                      DOCK_PANEL_GROUPS.find((g) => g.id === preset.group)?.label ?? '';
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onApplyPanelPreset(preset.id)}
                        className={`p-2 rounded-xl border text-left transition-all flex flex-col gap-1.5 ${
                          active
                            ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20 ring-1 ring-blue-500/35'
                            : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        <canvas
                          ref={(el) => {
                            panelThumbRefs.current[preset.id] = el;
                          }}
                          width={160}
                          height={50}
                          aria-hidden="true"
                          className="w-full h-[36px] rounded-lg object-cover border border-black/10 dark:border-white/10"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {preset.label}
                            </span>
                            {activeGroup === 'all' && (
                              <span className="text-[9px] font-medium text-zinc-400 dark:text-zinc-500 shrink-0">
                                {groupLabel}
                              </span>
                            )}
                          </div>
                          <span className="block text-[10px] text-zinc-500 dark:text-zinc-400 leading-tight truncate">
                            {preset.sub}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <hr className="border-zinc-200 dark:border-zinc-800" />

              <RangeSlider
                id="dock-panel-opacity"
                label="Плотность панели"
                value={barStyle.panelOpacity}
                min={30}
                max={200}
                unit="%"
                hints={['Воздушная (30%)', 'Усиленная (200%)']}
                onChange={(v) => onCommitBarStyle({ panelOpacity: v })}
              />
              <RangeSlider
                id="dock-panel-blur"
                label="Размытие превью обоев"
                value={settings.blur}
                min={0}
                max={45}
                unit="px"
                onChange={(v) => onCommitSettings({ blur: v })}
              />

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label className="flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={barStyle.panelTintEnabled}
                    onChange={(e) => onCommitBarStyle({ panelTintEnabled: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span>Тонировать панель в цвет</span>
                </label>
                {barStyle.panelTintEnabled && (
                  <input
                    type="color"
                    aria-label="Цвет тонировки панели док-бара"
                    value={barStyle.panelTintColor}
                    onChange={(e) => onCommitBarStyle({ panelTintColor: e.target.value })}
                    className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                  />
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={barStyle.panelExtraBorder}
                  onChange={(e) => onCommitBarStyle({ panelExtraBorder: e.target.checked })}
                  className="w-4 h-4 accent-blue-600"
                />
                <span>Дополнительная обводка ({borderWidth}px)</span>
              </label>
            </div>
          )}

          {barStyle.bgMode === 'live' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {LIVE_GRADIENT_PRESETS.map((preset) => {
                  const active = barStyle.referenceGradient.style === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateRefGradient({
                          style: preset.id,
                          colors: [...preset.defaults],
                          softness: barStyle.referenceGradient.softness,
                          intensity: barStyle.referenceGradient.intensity,
                        })
                      }
                      className={`p-1.5 rounded-xl border text-left transition-colors bg-zinc-50 dark:bg-zinc-900 flex flex-col gap-1.5 ${
                        active
                          ? 'border-blue-500 ring-1 ring-blue-500/35'
                          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                      }`}
                    >
                      <canvas
                        ref={(el) => {
                          thumbCanvasRefs.current[preset.id] = el;
                        }}
                        width={96}
                        height={96}
                        className="w-full h-11 rounded-lg block object-cover"
                      />
                      <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 leading-tight truncate">
                        {preset.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(['Цвет 1', 'Цвет 2', 'Фон'] as const).map((lbl, idx) => (
                  <label
                    key={lbl}
                    className="flex flex-col items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400"
                  >
                    <input
                      type="color"
                      value={barStyle.referenceGradient.colors[idx]}
                      onChange={(e) => {
                        const colors = [...barStyle.referenceGradient.colors] as [
                          string,
                          string,
                          string,
                        ];
                        colors[idx] = e.target.value;
                        updateRefGradient({ ...barStyle.referenceGradient, colors });
                      }}
                      className="w-full h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>

              <RangeSlider
                id="dock-bar-grad-soft"
                label="Плавность"
                value={barStyle.referenceGradient.softness}
                min={20}
                max={100}
                unit="%"
                onChange={(v) => updateRefGradient({ ...barStyle.referenceGradient, softness: v })}
              />
              <RangeSlider
                id="dock-bar-grad-int"
                label="Свечение"
                value={barStyle.referenceGradient.intensity}
                min={50}
                max={150}
                unit="%"
                onChange={(v) => updateRefGradient({ ...barStyle.referenceGradient, intensity: v })}
              />
            </div>
          )}

          {barStyle.bgMode === 'solid' && (
            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-2">
                {ICON_SOLID_SWATCHES.map((sw) => {
                  const active = barStyle.solidColor.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => onCommitBarStyle({ solidColor: sw.hex })}
                      className={`p-1.5 rounded-xl border flex flex-col items-center gap-1 transition-colors ${
                        active
                          ? 'border-blue-500 ring-1 ring-blue-500/35 bg-blue-500/5'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900'
                      }`}
                    >
                      <span
                        className="w-7 h-7 rounded-lg border border-black/15 dark:border-white/15"
                        style={{ backgroundColor: sw.hex }}
                      />
                      <span className="text-[10px] font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-full">
                        {sw.name}
                      </span>
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center justify-between gap-3 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <span className="font-medium">Свой цвет док-бара</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase text-zinc-500">
                    {barStyle.solidColor}
                  </span>
                  <input
                    type="color"
                    value={barStyle.solidColor}
                    onChange={(e) => onCommitBarStyle({ solidColor: e.target.value })}
                    className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                  />
                </div>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer min-h-[28px]">
                <input
                  type="checkbox"
                  checked={barStyle.solidDepth}
                  onChange={(e) => onCommitBarStyle({ solidDepth: e.target.checked })}
                  className="w-4 h-4 accent-blue-600"
                />
                <span>Мягкий матовый объём (сверху светлее)</span>
              </label>
            </div>
          )}

          {barStyle.bgMode === 'photo' && (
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
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-500 hover:text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              {barBgPhotoName && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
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
          {barStyle.bgMode !== 'panel' && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Форма капсулы
                </h3>
                <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  R{barStyle.capsuleRadius}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {DOCK_CAPSULE_RADIUS_PRESETS.map((opt) => {
                  const active = barStyle.capsuleRadius === opt.radius;
                  return (
                    <button
                      key={opt.radius}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onCommitBarStyle({ capsuleRadius: opt.radius })}
                      className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-center transition-colors ${
                        active
                          ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">{opt.label}</div>
                      <div className="text-[10px] opacity-70">R{opt.radius}</div>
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
          )}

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

          {barStyle.bgMode !== 'panel' && (
            <RangeSlider
              id="dock-bar-rim"
              label="Верхний блик / фаска"
              value={barStyle.rimGloss}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onCommitBarStyle({ rimGloss: v })}
            />
          )}

          {barStyle.bgMode !== 'glass' && barStyle.bgMode !== 'panel' && (
            <>
              <hr className="border-zinc-200 dark:border-zinc-800" />
              <div className="space-y-3">
                <label className="flex items-center gap-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={barStyle.showLiquidGlass}
                    onChange={(e) => onCommitBarStyle({ showLiquidGlass: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span>Эффект жидкого стекла</span>
                </label>
                {barStyle.showLiquidGlass && (
                  <details className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3">
                    <summary className="cursor-pointer text-xs font-semibold text-zinc-700 dark:text-zinc-300">Тонкая настройка стекла</summary>
                    <div className="pt-3 space-y-3">
                      <RangeSlider id="dock-bar-glass-edge" label="Преломление краёв" value={barStyle.glassEdge} min={0} max={100} unit="%" onChange={(v) => onCommitBarStyle({ glassEdge: v })} />
                      <RangeSlider id="dock-bar-glass-wave" label="Волна стекла" value={barStyle.glassWave} min={0} max={100} unit="%" onChange={(v) => onCommitBarStyle({ glassWave: v })} />
                    </div>
                  </details>
                )}
              </div>
            </>
          )}

          <button type="button" onClick={onResetBarStyle} className={`w-full ${BTN_SECONDARY}`}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить стиль док-бара</span>
          </button>
        </>
      )}
    </div>
  );
}

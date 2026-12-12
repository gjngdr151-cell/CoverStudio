import { Droplets, RotateCcw, Sparkles } from 'lucide-react';
import { ColorField } from './ColorField';
import type { DockBarStyleSettings, DockPanelPresetId, DockSettings } from '../types/studio';
import { DOCK_CAPSULE_RADIUS_PRESETS } from '../utils/dockRenderer';
import { BTN_SECONDARY, CARD_INSET, getOptionChipClass } from '../utils/uiConstants';
import { RangeSlider } from './RangeSlider';

interface DockBarPanelProps {
  settings: DockSettings;
  onCommitSettings: (patch: Partial<DockSettings>) => void;
  onCommitBarStyle: (patch: Partial<DockBarStyleSettings>) => void;
  onResetBarStyle: () => void;
}

const LIQUID_GLASS_PROFILES: {
  id: DockPanelPresetId;
  label: string;
  detail: string;
  swatch: string;
}[] = [
  { id: 'crystal', label: 'Кристалл', detail: 'Чистая линза и мягкие каустики', swatch: 'linear-gradient(125deg,#fff 0%,#dceeff 22%,#8fbce9 40%,#fff 52%,#c2e9ff 72%,#719bd0 100%)' },
  { id: 'xiaomiCrystal', label: 'Призма', detail: 'Диагональное преломление света', swatch: 'linear-gradient(135deg,#dff7ff 0%,#74c5ef 24%,#d8c7ff 49%,#fff 58%,#83a5ef 76%,#b5f4ed 100%)' },
  { id: 'aurora', label: 'Аврора', detail: 'Цветные волны внутри стекла', swatch: 'linear-gradient(125deg,#46d9dc 0%,#99b6ff 34%,#e0a9ef 62%,#83ead0 100%)' },
  { id: 'iosDarkGlass', label: 'Дымчатый', detail: 'Графитовая глубина и холодный кант', swatch: 'linear-gradient(145deg,#9ab6cf 0%,#34465c 24%,#121d2b 56%,#526d85 76%,#101722 100%)' },
  { id: 'oneUiDark', label: 'Сапфир', detail: 'Насыщенная синяя глубина', swatch: 'linear-gradient(130deg,#d8f6ff 0%,#578aca 28%,#142f63 58%,#6ba9ec 78%,#101b43 100%)' },
  { id: 'pearl', label: 'Опал', detail: 'Перламутровые спектральные переливы', swatch: 'linear-gradient(125deg,#fff6e8 0%,#d8d9ff 28%,#a9e3eb 50%,#f3c9e6 72%,#fff 100%)' },
];

export function DockBarPanel({ settings, onCommitSettings, onCommitBarStyle, onResetBarStyle }: DockBarPanelProps) {
  const barStyle = settings.barStyle;
  const activeProfile = LIQUID_GLASS_PROFILES.some((profile) => profile.id === barStyle.panelId)
    ? barStyle.panelId : 'crystal';

  const chooseProfile = (id: DockPanelPresetId) => onCommitBarStyle({
    bgMode: 'panel',
    panelId: id,
    showLiquidGlass: true,
  });

  return (
    <div className="space-y-4">
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[var(--cs-text)]">Текстура Liquid Glass</h3>
          <span className="text-[10px] text-[var(--cs-text-muted)]">6 оптических профилей</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {LIQUID_GLASS_PROFILES.map((profile) => {
            const active = activeProfile === profile.id;
            return (
              <button key={profile.id} type="button" aria-pressed={active}
                onClick={() => chooseProfile(profile.id)}
                className={'min-w-0 rounded-xl border p-2.5 text-left transition-all ' + getOptionChipClass(active)}>
                <span className="relative mb-2 flex h-12 items-center overflow-hidden rounded-lg border border-black/10 dark:border-white/15"
                  style={{ background: profile.swatch }}>
                  <span className="absolute inset-x-1 top-[2px] h-[38%] rounded-full bg-white/55 blur-[4px]" />
                  <span className="absolute inset-x-2 top-[42%] h-[2px] rounded-full bg-white/60 blur-[1px]" />
                  <span className="absolute inset-x-2 bottom-[3px] h-px bg-white/55" />
                </span>
                <span className="block text-[11px] font-semibold leading-tight">{profile.label}</span>
                <span className="mt-1 block text-[9px] leading-snug text-[var(--cs-text-muted)]">{profile.detail}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className={CARD_INSET + ' space-y-3 p-3'}>
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cs-text)]">
          <Droplets className="h-3.5 w-3.5 text-[var(--cs-accent-text)]" />
          <span>Прозрачность и глубина</span>
        </div>
        <RangeSlider id="dock-glass-density" label="Плотность стекла" value={settings.density} min={0} max={100} unit="%"
          onChange={(v) => onCommitSettings({ density: v })} />
        <RangeSlider id="dock-glass-layer" label="Насыщенность слоя" value={barStyle.panelOpacity} min={30} max={200} unit="%"
          onChange={(v) => onCommitBarStyle({ panelOpacity: v })} />
        <RangeSlider id="dock-glass-opacity" label="Общая прозрачность" value={barStyle.barOpacity ?? 100} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ barOpacity: v })} />
        <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)]">
          <span>Цветовой оттенок</span>
          <span className="flex items-center gap-2">
            <input type="checkbox" checked={barStyle.panelTintEnabled}
              onChange={(e) => onCommitBarStyle({ panelTintEnabled: e.target.checked })}
              className="h-4 w-4 accent-[var(--cs-accent)]" />
            <ColorField value={barStyle.panelTintColor}
              onChange={(value) => onCommitBarStyle({ panelTintEnabled: true, panelTintColor: value })}
              ariaLabel="Цветовой оттенок Liquid Glass" />
          </span>
        </label>
        <RangeSlider id="dock-glass-grain" label="Микротекстура поверхности" value={barStyle.surfaceRoughness} min={0} max={35} unit="%"
          onChange={(v) => onCommitBarStyle({ surfaceRoughness: v })} />
      </section>

      <section className={CARD_INSET + ' space-y-3 p-3'}>
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cs-text)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--cs-accent-text)]" />
          <span>Свет и преломление</span>
        </div>
        <RangeSlider id="dock-glass-reflection" label="Интенсивность отражений" value={barStyle.reflectionStrength} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ reflectionStrength: v })} />
        <RangeSlider id="dock-glass-reflection-width" label="Ширина световых полос" value={barStyle.reflectionWidth} min={10} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ reflectionWidth: v })} />
        <RangeSlider id="dock-glass-reflection-angle" label="Направление отражения" value={barStyle.reflectionAngle} min={0} max={360} step={1} unit="°"
          onChange={(v) => onCommitBarStyle({ reflectionAngle: v })} />
        <RangeSlider id="dock-glass-edge" label="Свет по кромке" value={barStyle.glassEdge} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ glassEdge: v })} />
        <RangeSlider id="dock-glass-wave" label="Волны преломления" value={barStyle.glassWave} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ glassWave: v })} />
        <RangeSlider id="dock-glass-highlight" label="Мягкий свет внутри стекла" value={settings.highlight} min={0} max={100} unit="%"
          onChange={(v) => onCommitSettings({ highlight: v })} />
        <RangeSlider id="dock-glass-rim" label="Глянцевый кант" value={barStyle.rimGloss} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ rimGloss: v })} />
      </section>

      <section className={CARD_INSET + ' space-y-3 p-3'}>
        <h3 className="text-xs font-semibold text-[var(--cs-text)]">Объём и геометрия</h3>
        <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)]">
          <span>Цвет свечения</span>
          <ColorField value={barStyle.glowColor} onChange={(value) => onCommitBarStyle({ glowColor: value })}
            ariaLabel="Цвет свечения Liquid Glass" />
        </label>
        <RangeSlider id="dock-glass-glow" label="Внешнее свечение" value={barStyle.glowIntensity} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ glowIntensity: v })} />
        <RangeSlider id="dock-glass-shadow" label="Глубина тени" value={barStyle.shadowDepth} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ shadowDepth: v })} />
        <RangeSlider id="dock-glass-shadow-softness" label="Мягкость тени" value={barStyle.shadowSoftness} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ shadowSoftness: v })} />
        <div className="grid grid-cols-2 gap-2">
          {DOCK_CAPSULE_RADIUS_PRESETS.map((option) => {
            const active = barStyle.capsuleRadius === option.radius;
            return (
              <button key={option.radius} type="button" aria-pressed={active}
                onClick={() => onCommitBarStyle({ capsuleRadius: option.radius })}
                className={'flex min-h-[44px] min-w-0 items-center gap-2 rounded-xl border px-2 py-2 text-left ' + getOptionChipClass(active)}>
                <svg viewBox="0 0 64 36" className="h-7 w-10 shrink-0" aria-hidden="true">
                  <rect x="3" y="4" width="58" height="28" rx={Math.max(0, Math.min(14, option.radius / 8))}
                    fill="currentColor" fillOpacity={active ? 0.24 : 0.10} stroke="currentColor" strokeWidth="1.5" />
                </svg>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold leading-tight">{option.label}</span>
                  <span className="mt-0.5 block text-[10px] opacity-70">R {option.radius}</span>
                </span>
              </button>
            );
          })}
        </div>
        <RangeSlider id="dock-glass-radius" label="Точное скругление" value={barStyle.capsuleRadius} min={0} max={112} unit="px"
          onChange={(v) => onCommitBarStyle({ capsuleRadius: v })} />
        <RangeSlider id="dock-glass-border" label="Толщина светового контура" value={settings.borderWidth} min={0} max={8} step={0.5} unit="px"
          onChange={(v) => onCommitSettings({ borderWidth: v })} />
        <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer">
          <input type="checkbox" checked={barStyle.panelExtraBorder}
            onChange={(e) => onCommitBarStyle({ panelExtraBorder: e.target.checked })}
            className="h-4 w-4 accent-[var(--cs-accent)]" />
          <span>Дополнительная внутренняя кромка</span>
        </label>
      </section>

      <button type="button" onClick={onResetBarStyle} className={'w-full ' + BTN_SECONDARY}>
        <RotateCcw className="h-3.5 w-3.5" />
        <span>Сбросить Liquid Glass</span>
      </button>
    </div>
  );
}

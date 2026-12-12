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
  { id: 'crystal', label: 'Прозрачный', detail: 'Нейтральное чистое стекло', swatch: 'linear-gradient(180deg,rgba(255,255,255,.92),rgba(226,240,251,.58) 58%,rgba(112,145,174,.44))' },
  { id: 'xiaomiCrystal', label: 'Ледяной', detail: 'Холодный голубой оттенок', swatch: 'linear-gradient(180deg,rgba(250,255,255,.94),rgba(210,240,253,.64) 58%,rgba(91,145,178,.48))' },
  { id: 'aurora', label: 'Морской', detail: 'Едва заметный аква-тон', swatch: 'linear-gradient(180deg,rgba(250,255,253,.94),rgba(218,243,238,.64) 58%,rgba(86,145,138,.46))' },
  { id: 'iosDarkGlass', label: 'Графит', detail: 'Прозрачное тёмное стекло', swatch: 'linear-gradient(180deg,rgba(221,235,248,.72),rgba(67,89,113,.65) 58%,rgba(20,32,48,.84))' },
  { id: 'oneUiDark', label: 'Сапфир', detail: 'Сдержанный синий тон', swatch: 'linear-gradient(180deg,rgba(243,249,255,.92),rgba(197,222,248,.62) 58%,rgba(54,91,139,.58))' },
  { id: 'pearl', label: 'Перламутр', detail: 'Мягкий светлый оттенок', swatch: 'linear-gradient(180deg,rgba(255,253,250,.95),rgba(235,230,246,.66) 58%,rgba(135,126,161,.48))' },
];

export function DockBarPanel({ settings, onCommitSettings, onCommitBarStyle, onResetBarStyle }: DockBarPanelProps) {
  const barStyle = settings.barStyle;
  const activeProfile = LIQUID_GLASS_PROFILES.some((profile) => profile.id === barStyle.panelId)
    ? barStyle.panelId : 'crystal';

  const chooseProfile = (id: DockPanelPresetId) => onCommitBarStyle({
    bgMode: 'panel',
    panelId: id,
  });

  return (
    <div className="space-y-4">
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[var(--cs-text)]">Оттенок Liquid Glass</h3>
          <span className="text-[10px] text-[var(--cs-text-muted)]">Единое стекло · 6 тонов</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {LIQUID_GLASS_PROFILES.map((profile) => {
            const active = activeProfile === profile.id;
            return (
              <button key={profile.id} type="button" aria-pressed={active}
                onClick={() => chooseProfile(profile.id)}
                className={'min-w-0 rounded-xl border p-2.5 text-left transition-all ' + getOptionChipClass(active)}>
                <span className="mb-2 block h-12 overflow-hidden rounded-lg border border-black/10 dark:border-white/15"
                  style={{ background: profile.swatch }} />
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
          <span>Прозрачность и тонирование</span>
        </div>
        <RangeSlider id="dock-glass-density" label="От прозрачного к тонированному"
          value={settings.density} min={0} max={100} unit="%"
          onChange={(v) => onCommitSettings({ density: v })} />
        <div className="-mt-2 flex justify-between text-[9px] text-[var(--cs-text-muted)]">
          <span>Прозрачнее</span><span>Плотнее</span>
        </div>
        <RangeSlider id="dock-glass-opacity" label="Общая непрозрачность слоя"
          value={barStyle.barOpacity ?? 100} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ barOpacity: v })} />
        <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)]">
          <span>Свой оттенок</span>
          <span className="flex items-center gap-2">
            <input type="checkbox" checked={barStyle.panelTintEnabled}
              onChange={(e) => onCommitBarStyle({ panelTintEnabled: e.target.checked })}
              className="h-4 w-4 accent-[var(--cs-accent)]" />
            <ColorField value={barStyle.panelTintColor}
              onChange={(value) => onCommitBarStyle({ panelTintEnabled: true, panelTintColor: value })}
              ariaLabel="Свой оттенок Liquid Glass" />
          </span>
        </label>
      </section>

      <section className={CARD_INSET + ' space-y-3 p-3'}>
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cs-text)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--cs-accent-text)]" />
          <span>Мягкий свет и кромка</span>
        </div>
        <RangeSlider id="dock-glass-highlight" label="Широкий мягкий блик"
          value={barStyle.rimGloss} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ rimGloss: v })} />
        <RangeSlider id="dock-glass-edge" label="Чёткость стеклянного края"
          value={barStyle.glassEdge} min={0} max={100} unit="%"
          onChange={(v) => onCommitBarStyle({ glassEdge: v })} />
      </section>

      <section className={CARD_INSET + ' space-y-3 p-3'}>
        <h3 className="text-xs font-semibold text-[var(--cs-text)]">Форма и глубина</h3>
        <RangeSlider id="dock-glass-shadow" label="Глубина тени"
          value={barStyle.shadowDepth} min={0} max={60} unit="%"
          onChange={(v) => onCommitBarStyle({ shadowDepth: v })} />
        <RangeSlider id="dock-glass-shadow-softness" label="Мягкость тени"
          value={barStyle.shadowSoftness} min={30} max={100} unit="%"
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
        <RangeSlider id="dock-glass-radius" label="Точное скругление"
          value={barStyle.capsuleRadius} min={0} max={112} unit="px"
          onChange={(v) => onCommitBarStyle({ capsuleRadius: v })} />
        <RangeSlider id="dock-glass-border" label="Толщина кромки"
          value={settings.borderWidth} min={0.5} max={2.5} step={0.1} unit="px"
          onChange={(v) => onCommitSettings({ borderWidth: v })} />
      </section>

      <button type="button" onClick={onResetBarStyle} className={'w-full ' + BTN_SECONDARY}>
        <RotateCcw className="h-3.5 w-3.5" />
        <span>Сбросить Liquid Glass</span>
      </button>
    </div>
  );
}

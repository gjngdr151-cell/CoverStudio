import {
  Crosshair,
  Image as ImageIcon,
  Layers,
  Palette,
  RotateCcw,
  Scissors,
  Shapes,
  Trash2,
  Upload,
} from 'lucide-react';
import { ColorField } from './ColorField';
import type {
  DockBarStyleSettings,
  DockIconStyleSettings,
  DockSettings,
  IconOverlayBlend,
  IconOverlayFit,
  IconOverlayStyle,
  IconShape,
} from '../types/studio';
import {
  ICON_BLEND_OPTIONS,
  ICON_FIT_OPTIONS,
  ICON_STYLE_OPTIONS,
} from '../utils/iconRenderer';
import { DOCK_ICON_SHAPE_OPTIONS } from '../utils/dockRenderer';
import {
  BTN_SECONDARY,
  CARD_INSET,
  DESKTOP_TAB_TRACK,
  SELECT_CLASS,
  getOptionChipClass,
  getSubTabClass,
} from '../utils/uiConstants';
import { IconShapeSelector } from './IconShapeSelector';
import { RangeSlider } from './RangeSlider';

export type DockIconSubTab = 'style' | 'shape' | 'overlay';

interface DockIconPanelProps {
  iconStyle: DockIconStyleSettings;
  barStyle: DockBarStyleSettings;
  highlight: number;
  borderWidth: number;
  activeSubTab: DockIconSubTab;
  onSubTabChange: (tab: DockIconSubTab) => void;
  overlayImg: HTMLImageElement | null;
  overlayName: string;
  onCommitStyle: (patch: Partial<DockIconStyleSettings>) => void;
  onCommitBarStyle: (patch: Partial<DockBarStyleSettings>) => void;
  onCommitSettings: (patch: Partial<DockSettings>) => void;
  onResetIconStyle: () => void;
  onPickOverlay: () => void;
  onClearOverlay: () => void;
  onOpenCutout: () => void;
  onPickCutoutOther: () => void;
  onApplyFitMode: (fit: IconOverlayFit) => void;
}

const SUB_TABS: { id: DockIconSubTab; label: string; icon: typeof Palette }[] = [
  { id: 'style', label: 'Фон', icon: Palette },
  { id: 'shape', label: 'Форма', icon: Shapes },
  { id: 'overlay', label: 'PNG', icon: Layers },
];

export const DOCK_ICON_BG_LABELS: Record<'glass' | 'live' | 'plate' | 'solid' | 'photo', string> = {
  glass: 'Liquid Glass',
  live: 'Liquid Glass',
  plate: 'Liquid Glass',
  solid: 'Liquid Glass',
  photo: 'Liquid Glass + фото',
};

export function DockIconPanel({
  iconStyle,
  barStyle,
  highlight,
  borderWidth,
  activeSubTab,
  onSubTabChange,
  overlayImg,
  overlayName,
  onCommitStyle,
  onCommitBarStyle,
  onCommitSettings,
  onResetIconStyle,
  onPickOverlay,
  onClearOverlay,
  onOpenCutout,
  onPickCutoutOther,
  onApplyFitMode,
}: DockIconPanelProps) {
  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Подразделы стиля иконки"
        className={`${DESKTOP_TAB_TRACK} grid-cols-3`}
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
              className={`${getSubTabClass(active)} min-w-0 !px-1 min-[375px]:!px-1.5 !gap-1 min-[375px]:!gap-1.5 !text-[10px] min-[375px]:!text-[10.5px]`}
            >
              <Icon className="hidden min-[375px]:inline-block w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeSubTab === 'style' && (
        <>
          <div className={`${CARD_INSET} p-3 space-y-3`}>
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">Общий материал — Liquid Glass</h3>
            <RangeSlider
              id="dock-icon-opacity"
              label="Прозрачность иконки"
              value={iconStyle.iconOpacity ?? 100}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(v) => onCommitStyle({ iconOpacity: v })}
            />
            <RangeSlider
              id="dock-icon-material-opacity"
              label="Плотность стекла"
              value={barStyle.panelOpacity}
              min={30}
              max={200}
              unit="%"
              onChange={(v) => onCommitBarStyle({ panelOpacity: v })}
            />
            <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={barStyle.panelTintEnabled}
                onChange={(e) => onCommitBarStyle({ panelTintEnabled: e.target.checked })}
                className="w-4 h-4 accent-[var(--cs-accent)]"
              />
              <span>Изменять цвет общего Liquid Glass</span>
            </label>
            {barStyle.panelTintEnabled && (
              <>
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-medium text-[var(--cs-text-muted)]">Режим изменения цвета</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" aria-pressed={barStyle.panelTintMode === 'tint'}
                      onClick={() => onCommitBarStyle({ panelTintMode: 'tint' })}
                      className={`min-h-[38px] px-2 text-[11px] font-medium ${getOptionChipClass(barStyle.panelTintMode === 'tint')}`}>Тонировка</button>
                    <button type="button" aria-pressed={barStyle.panelTintMode === 'replace'}
                      onClick={() => onCommitBarStyle({ panelTintMode: 'replace' })}
                      className={`min-h-[38px] px-2 text-[11px] font-medium ${getOptionChipClass(barStyle.panelTintMode === 'replace')}`}>Полная замена</button>
                  </div>
                  <p className="text-[10px] leading-snug text-[var(--cs-text-muted)]">
                    {barStyle.panelTintMode === 'replace'
                      ? 'Полностью меняет оттенок, сохраняя прозрачность, текстуру и световые эффекты.'
                      : 'Мягко добавляет цвет к исходному оттенку стекла.'}
                  </p>
                </div>
                <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)]">
                <span>Цвет материала</span>
                <ColorField
                  value={barStyle.panelTintColor}
                  onChange={(value) => onCommitBarStyle({ panelTintColor: value })}
                  ariaLabel="Цвет общего Liquid Glass"
                />
                </label>
              </>
            )}
          </div>
        </>
      )}

      {activeSubTab === 'shape' && (
        <>
          <IconShapeSelector
            options={DOCK_ICON_SHAPE_OPTIONS}
            value={iconStyle.shape}
            onChange={(shape: IconShape) => onCommitStyle({ shape })}
            gridTestId="dock-icon-shape-grid"
            thumbTestIdPrefix="dock-icon-shape-thumb"
            buttonTestIdPrefix="dock-icon-shape-btn"
          />

          <div className={`${CARD_INSET} p-3 space-y-3`}>
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">Форма и общие эффекты</h3>
            <RangeSlider
              id="dock-icon-pad"
              label="Прозрачный отступ по краям"
              value={iconStyle.padding}
              min={0}
              max={16}
              unit="%"
              onChange={(v) => onCommitStyle({ padding: v })}
            />
            <RangeSlider
              id="dock-icon-highlight"
              label="Интенсивность бликов"
              value={highlight}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onCommitSettings({ highlight: v })}
            />
            <RangeSlider
              id="dock-icon-rim"
              label="Блик по кромке / фаска"
              value={barStyle.rimGloss}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onCommitBarStyle({ rimGloss: v })}
            />
            <RangeSlider
              id="dock-icon-glow"
              label="Внешнее свечение"
              value={barStyle.glowIntensity}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onCommitBarStyle({ glowIntensity: v })}
            />
            <RangeSlider
              id="dock-icon-shadow"
              label="Глубина и мягкая тень"
              value={barStyle.shadowDepth}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onCommitBarStyle({ shadowDepth: v })}
            />
            <RangeSlider
              id="dock-icon-border-width"
              label="Толщина контура"
              value={borderWidth}
              min={0}
              max={8}
              step={0.5}
              unit="px"
              onChange={(v) => onCommitSettings({ borderWidth: v })}
            />
            <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={barStyle.panelExtraBorder}
                onChange={(e) => onCommitBarStyle({ panelExtraBorder: e.target.checked })}
                className="w-4 h-4 accent-[var(--cs-accent)]"
              />
              <span>Дополнительный внутренний контур</span>
            </label>
            <p className="text-[10px] leading-snug text-[var(--cs-text-muted)]">
              Свет, блики, тень, тонировка и плотность синхронизируются с док-баром. Форма и отступ иконки не меняют форму док-бара.
            </p>
          </div>

          <button type="button" onClick={onResetIconStyle} className={`w-full ${BTN_SECONDARY}`}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить стиль иконки</span>
          </button>
        </>
      )}

      {activeSubTab === 'overlay' && (
        <>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onPickOverlay}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-dashed border-[var(--cs-border-strong)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-xs font-semibold text-[var(--cs-text)] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Upload className="w-4 h-4 text-[var(--cs-accent-text)]" />
                <span>{overlayImg ? 'Заменить PNG / SVG' : 'Загрузить PNG / SVG'}</span>
              </button>
              {overlayImg && (
                <button
                  type="button"
                  aria-label="Удалить PNG-слой иконки"
                  onClick={onClearOverlay}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] flex items-center justify-center text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)] hover:bg-[var(--cs-danger-soft)] transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onOpenCutout} className={BTN_SECONDARY}>
                <Scissors className="w-3.5 h-3.5 text-[var(--cs-accent2-text)]" />
                <span>{overlayImg ? 'Вырезать фон' : 'Вырезать из файла'}</span>
              </button>
              {overlayImg && (
                <button type="button" onClick={onPickCutoutOther} className={BTN_SECONDARY}>
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Другую иконку</span>
                </button>
              )}
            </div>

            <p className="text-[11px] text-[var(--cs-text-muted)] truncate">
              {overlayName
                ? `Слой: ${overlayName}`
                : 'Добавьте логотип или иконку поверх однотонного фона.'}
            </p>
          </div>

          <div className={`space-y-3 ${overlayImg ? '' : 'opacity-45 pointer-events-none'}`}>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--cs-text-muted)]">Подгонка под форму</span>
                <span className="text-[10px] text-[var(--cs-text-muted)]">
                  {iconStyle.overlayFit === 'manual'
                    ? 'Вручную'
                    : DOCK_ICON_SHAPE_OPTIONS.find((s) => s.id === iconStyle.shape)?.label}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {ICON_FIT_OPTIONS.map((opt) => {
                  const active = iconStyle.overlayFit === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.hint}
                      aria-pressed={active}
                      onClick={() => onApplyFitMode(opt.id)}
                      className={`min-h-[34px] px-2 text-[11px] font-medium whitespace-nowrap ${getOptionChipClass(
                        active
                      )}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--cs-text-muted)]">Стиль объекта</span>
                <span className="text-[10px] text-[var(--cs-text-muted)]">
                  {ICON_STYLE_OPTIONS.find((s) => s.id === iconStyle.overlayStyle)?.label ?? 'Оригинал'}
                </span>
              </div>
              <div
                role="group"
                aria-label="Стиль поверхности объекта иконки"
                className="grid grid-cols-3 gap-1.5"
              >
                {ICON_STYLE_OPTIONS.filter((st) => st.id !== 'bevel').map((st) => {
                  const active = iconStyle.overlayStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      title={st.hint}
                      aria-pressed={active}
                      onClick={() => onCommitStyle({ overlayStyle: st.id as IconOverlayStyle })}
                      className={`min-h-[34px] px-2 text-[11px] font-medium whitespace-nowrap ${getOptionChipClass(
                        active
                      )}`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
              {iconStyle.overlayStyle !== 'none' && (
                <div className={`${CARD_INSET} pt-2 space-y-2.5 p-2.5`}>
                  <RangeSlider
                    id="dock-icon-ov-style-depth"
                    label={iconStyle.overlayStyle === 'acrylic' || iconStyle.overlayStyle === 'acrylicGlass' ? 'Глубина вдавленности' : 'Глубина объёма'}
                    value={iconStyle.overlayStyleDepth}
                    min={10}
                    max={100}
                    unit="%"
                    onChange={(v) => onCommitStyle({ overlayStyleDepth: v })}
                  />
                  <RangeSlider
                    id="dock-icon-ov-style-gloss"
                    label={iconStyle.overlayStyle === 'acrylic' || iconStyle.overlayStyle === 'acrylicGlass' ? 'Яркость внутреннего свечения' : 'Сила блика'}
                    value={iconStyle.overlayStyleGloss}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) => onCommitStyle({ overlayStyleGloss: v })}
                  />
                  <RangeSlider
                    id="dock-icon-ov-style-light"
                    label={iconStyle.overlayStyle === 'acrylic' || iconStyle.overlayStyle === 'acrylicGlass' ? 'Направление света' : 'Угол света'}
                    value={iconStyle.overlayStyleLight}
                    min={0}
                    max={360}
                    step={5}
                    unit="°"
                    onChange={(v) => onCommitStyle({ overlayStyleLight: v })}
                  />
                </div>
              )}
            </div>

            <RangeSlider
              id="dock-icon-ov-scale"
              label="Размер PNG"
              value={iconStyle.overlayScale}
              min={10}
              max={250}
              unit="%"
              onChange={(v) => onCommitStyle({ overlayScale: v, overlayFit: 'manual' })}
            />
            <RangeSlider
              id="dock-icon-ov-x"
              label="Смещение по горизонтали"
              value={iconStyle.overlayX}
              min={-100}
              max={100}
              unit="%"
              onChange={(v) => onCommitStyle({ overlayX: v, overlayFit: 'manual' })}
            />
            <RangeSlider
              id="dock-icon-ov-y"
              label="Смещение по вертикали"
              value={iconStyle.overlayY}
              min={-100}
              max={100}
              unit="%"
              onChange={(v) => onCommitStyle({ overlayY: v, overlayFit: 'manual' })}
            />
            <RangeSlider
              id="dock-icon-ov-rot"
              label="Поворот"
              value={iconStyle.overlayRotation}
              min={-180}
              max={180}
              unit="°"
              onChange={(v) => onCommitStyle({ overlayRotation: v })}
            />
            <RangeSlider
              id="dock-icon-ov-alpha"
              label="Прозрачность"
              value={iconStyle.overlayOpacity}
              min={10}
              max={100}
              unit="%"
              onChange={(v) => onCommitStyle({ overlayOpacity: v })}
            />
            <RangeSlider
              id="dock-icon-ov-shadow"
              label="Мягкая тень"
              value={iconStyle.overlayShadow}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onCommitStyle({ overlayShadow: v })}
            />

            <div className="space-y-1">
              <label htmlFor="dock-icon-ov-blend" className="text-xs font-medium text-[var(--cs-text-muted)]">
                Режим наложения
              </label>
              <select
                id="dock-icon-ov-blend"
                value={iconStyle.overlayBlend}
                onChange={(e) => onCommitStyle({ overlayBlend: e.target.value as IconOverlayBlend })}
                className={SELECT_CLASS}
              >
                {ICON_BLEND_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={iconStyle.overlayTintEnabled}
                  onChange={(e) => onCommitStyle({ overlayTintEnabled: e.target.checked })}
                  className="w-4 h-4 accent-[var(--cs-accent)]"
                />
                <span>Перекрасить PNG в цвет</span>
              </label>
              {iconStyle.overlayTintEnabled && (
                <ColorField
                  value={iconStyle.overlayTintColor}
                  onChange={(value) => onCommitStyle({ overlayTintColor: value })}
                  ariaLabel="Цвет перекраски PNG иконки"
                />
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={iconStyle.clipOverlayToMask}
                onChange={(e) => onCommitStyle({ clipOverlayToMask: e.target.checked })}
                className="w-4 h-4 accent-[var(--cs-accent)]"
              />
              <span>Обрезать по контуру иконки</span>
            </label>

            <button type="button" onClick={() => onApplyFitMode('auto')} className={`w-full ${BTN_SECONDARY}`}>
              <Crosshair className="w-3.5 h-3.5" />
              <span>По центру и авто-подгонка</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

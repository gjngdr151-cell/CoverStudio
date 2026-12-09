import { useEffect, useRef } from 'react';
import {
  Crosshair,
  Image as ImageIcon,
  Layers,
  Palette,
  RotateCcw,
  Scissors,
  Shapes,
  Shield,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  DockIconBgMode,
  DockIconStyleSettings,
  IconOverlayBlend,
  IconOverlayFit,
  IconOverlayStyle,
  IconShape,
  ReferenceGradientConfig,
} from '../types/studio';
import {
  ICON_BLEND_OPTIONS,
  ICON_FIT_OPTIONS,
  ICON_PLATE_PRESETS,
  ICON_SOLID_SWATCHES,
  ICON_STYLE_OPTIONS,
} from '../utils/iconRenderer';
import { DOCK_ICON_SHAPE_OPTIONS } from '../utils/dockRenderer';
import { LIVE_GRADIENT_PRESETS } from '../utils/presets';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  CARD_INSET,
  DESKTOP_TAB_TRACK,
  INPUT_CLASS,
  SELECT_CLASS,
  getOptionChipClass,
  getSubTabClass,
  scheduleLiveThumbRender,
} from '../utils/uiConstants';
import { IconShapeSelector } from './IconShapeSelector';
import { RangeSlider } from './RangeSlider';

export type DockIconSubTab = 'style' | 'plate' | 'shape' | 'overlay';

interface DockIconPanelProps {
  iconStyle: DockIconStyleSettings;
  activeSubTab: DockIconSubTab;
  onSubTabChange: (tab: DockIconSubTab) => void;
  isPanelOpen: boolean;
  bgPhotoImg: HTMLImageElement | null;
  bgPhotoName: string;
  overlayImg: HTMLImageElement | null;
  overlayName: string;
  onCommitStyle: (patch: Partial<DockIconStyleSettings>) => void;
  onApplyDarkSquircle: () => void;
  onResetIconStyle: () => void;
  onPickBgPhoto: () => void;
  onClearBgPhoto: () => void;
  onPickOverlay: () => void;
  onClearOverlay: () => void;
  onOpenCutout: () => void;
  onPickCutoutOther: () => void;
  onApplyFitMode: (fit: IconOverlayFit) => void;
}

const SUB_TABS: { id: DockIconSubTab; label: string; icon: typeof Palette }[] = [
  { id: 'style', label: 'Фон', icon: Palette },
  { id: 'plate', label: 'Подложка', icon: Shield },
  { id: 'shape', label: 'Форма', icon: Shapes },
  { id: 'overlay', label: 'PNG / 3D', icon: Layers },
];

export const DOCK_ICON_BG_LABELS: Record<DockIconBgMode, string> = {
  glass: 'Стекло',
  live: 'Градиент',
  plate: 'Подложка',
  solid: 'Однотонный',
  photo: 'Фото',
};

export function DockIconPanel({
  iconStyle,
  activeSubTab,
  onSubTabChange,
  isPanelOpen,
  bgPhotoImg,
  bgPhotoName,
  overlayImg,
  overlayName,
  onCommitStyle,
  onApplyDarkSquircle,
  onResetIconStyle,
  onPickBgPhoto,
  onClearBgPhoto,
  onPickOverlay,
  onClearOverlay,
  onOpenCutout,
  onPickCutoutOther,
  onApplyFitMode,
}: DockIconPanelProps) {
  const thumbCanvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  useEffect(() => {
    const visible = isPanelOpen && activeSubTab === 'style' && iconStyle.bgMode === 'live';
    return scheduleLiveThumbRender(visible, iconStyle.referenceGradient, thumbCanvasRefs.current);
  }, [
    isPanelOpen,
    activeSubTab,
    iconStyle.bgMode,
    iconStyle.referenceGradient.style,
    iconStyle.referenceGradient.colors[0],
    iconStyle.referenceGradient.colors[1],
    iconStyle.referenceGradient.colors[2],
    iconStyle.referenceGradient.softness,
    iconStyle.referenceGradient.intensity,
  ]);

  const updateRefGradient = (cfg: ReferenceGradientConfig) => {
    onCommitStyle({ referenceGradient: cfg, bgMode: 'live' });
  };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Подразделы стиля иконки"
        className={`${DESKTOP_TAB_TRACK} grid-cols-4`}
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
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--cs-text)]">
              Стиль фона иконки
            </h3>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'glass', label: 'Стекло' },
                { id: 'live', label: 'Градиент' },
                { id: 'plate', label: 'Подложка' },
                { id: 'solid', label: 'Цвет' },
                { id: 'photo', label: 'Фото' },
              ].map((m) => {
                const active = iconStyle.bgMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (m.id === 'plate') {
                        onCommitStyle({ bgMode: 'plate', plateEnabled: true });
                      } else {
                        onCommitStyle({ bgMode: m.id as DockIconBgMode });
                      }
                    }}
                    className={`min-h-[36px] px-2 text-xs font-semibold whitespace-nowrap text-center ${getOptionChipClass(
                      active
                    )}`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </section>

          {iconStyle.bgMode === 'glass' && (
            <div className={`${CARD_INSET} p-3 space-y-2`}>
              <p className="text-[11px] text-[var(--cs-text-muted)] leading-relaxed">
                Иконка использует стиль стекла и толщину обводки из вкладки «Док-бар». Можно выбрать форму маски и добавить PNG-слой с 3D-стилем.
              </p>
            </div>
          )}

          {iconStyle.bgMode === 'plate' && (
            <div className="rounded-xl border border-[var(--cs-accent-ring)] bg-[var(--cs-accent-soft)] p-3 space-y-2">
              <p className="text-[11px] text-[var(--cs-text-muted)] leading-relaxed">
                Выбран режим «Рамка-подложка». Настроить стиль, масштаб и световой контур можно во вкладке «Подложка».
              </p>
              <button
                type="button"
                onClick={() => onSubTabChange('plate')}
                className={`w-full min-h-[36px] ${BTN_PRIMARY}`}
              >
                <span>Настроить подложку</span>
              </button>
            </div>
          )}

          {iconStyle.bgMode === 'live' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {LIVE_GRADIENT_PRESETS.map((preset) => {
                  const active = iconStyle.referenceGradient.style === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateRefGradient({
                          style: preset.id,
                          colors: [...preset.defaults],
                          softness: iconStyle.referenceGradient.softness,
                          intensity: iconStyle.referenceGradient.intensity,
                        })
                      }
                      className={`p-1.5 text-left flex flex-col gap-1.5 min-w-0 ${getOptionChipClass(active)}`}
                    >
                      <canvas
                        ref={(el) => {
                          thumbCanvasRefs.current[preset.id] = el;
                        }}
                        width={96}
                        height={96}
                        className="w-full aspect-square rounded-lg block"
                      />
                      <span className="text-[11px] font-semibold leading-tight truncate max-w-full">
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
                    className="flex flex-col items-center gap-1 text-[11px] text-[var(--cs-text-muted)]"
                  >
                    <input
                      type="color"
                      value={iconStyle.referenceGradient.colors[idx]}
                      onChange={(e) => {
                        const colors = [...iconStyle.referenceGradient.colors] as [
                          string,
                          string,
                          string,
                        ];
                        colors[idx] = e.target.value;
                        updateRefGradient({ ...iconStyle.referenceGradient, colors });
                      }}
                      className="w-full h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer"
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>

              <RangeSlider
                id="dock-icon-grad-soft"
                label="Плавность"
                value={iconStyle.referenceGradient.softness}
                min={20}
                max={100}
                unit="%"
                onChange={(v) => updateRefGradient({ ...iconStyle.referenceGradient, softness: v })}
              />
              <RangeSlider
                id="dock-icon-grad-int"
                label="Свечение"
                value={iconStyle.referenceGradient.intensity}
                min={50}
                max={150}
                unit="%"
                onChange={(v) => updateRefGradient({ ...iconStyle.referenceGradient, intensity: v })}
              />
            </div>
          )}

          {iconStyle.bgMode === 'solid' && (
            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-2">
                {ICON_SOLID_SWATCHES.map((sw) => {
                  const active = iconStyle.solidColor.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => onCommitStyle({ solidColor: sw.hex })}
                      className={`p-1.5 flex flex-col items-center gap-1 min-w-0 ${getOptionChipClass(active)}`}
                    >
                      <span
                        className="w-7 h-7 rounded-lg border border-black/15 dark:border-white/15"
                        style={{ backgroundColor: sw.hex }}
                      />
                      <span className="text-[10px] font-medium truncate max-w-full">
                        {sw.name}
                      </span>
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center justify-between gap-3 text-xs text-[var(--cs-text)] cursor-pointer">
                <span className="font-medium">Свой цвет фона</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase text-[var(--cs-text-muted)]">
                    {iconStyle.solidColor}
                  </span>
                  <input
                    type="color"
                    value={iconStyle.solidColor}
                    onChange={(e) => onCommitStyle({ solidColor: e.target.value })}
                    className="w-8 h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer"
                  />
                </div>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-[var(--cs-text)] cursor-pointer min-h-[28px]">
                <input
                  type="checkbox"
                  checked={iconStyle.solidDepth}
                  onChange={(e) => onCommitStyle({ solidDepth: e.target.checked })}
                  className="w-4 h-4 accent-[var(--cs-accent)]"
                />
                <span>Мягкий матовый объём (сверху светлее)</span>
              </label>
            </div>
          )}

          {iconStyle.bgMode === 'photo' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onPickBgPhoto}
                  className={`flex-1 ${BTN_SECONDARY}`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{bgPhotoImg ? 'Заменить фон' : 'Выбрать картинку'}</span>
                </button>
                {bgPhotoImg && (
                  <button
                    type="button"
                    aria-label="Удалить фоновое изображение иконки"
                    onClick={onClearBgPhoto}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] flex items-center justify-center text-[var(--cs-text-muted)] hover:text-[var(--cs-danger)] hover:bg-[var(--cs-danger-soft)] transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              {bgPhotoName && (
                <p className="text-[11px] text-[var(--cs-text-muted)] truncate">
                  Файл: {bgPhotoName}
                </p>
              )}
              <RangeSlider
                id="dock-icon-bg-zoom"
                label="Масштаб фона"
                value={iconStyle.bgPhotoZoom}
                min={100}
                max={280}
                unit="%"
                onChange={(v) => onCommitStyle({ bgPhotoZoom: v })}
              />
              <RangeSlider
                id="dock-icon-bg-blur"
                label="Размытие фона"
                value={iconStyle.bgPhotoBlur}
                min={0}
                max={24}
                unit="px"
                onChange={(v) => onCommitStyle({ bgPhotoBlur: v })}
              />
              <RangeSlider
                id="dock-icon-bg-bright"
                label="Яркость фона"
                value={iconStyle.bgPhotoBrightness}
                min={40}
                max={160}
                unit="%"
                onChange={(v) => onCommitStyle({ bgPhotoBrightness: v })}
              />
            </div>
          )}

          <hr className="border-[var(--cs-border)]" />

          <button type="button" onClick={onApplyDarkSquircle} className={`w-full ${BTN_SECONDARY}`}>
            <Sparkles className="w-3.5 h-3.5 text-[var(--cs-accent-text)]" />
            <span>Тёмный сквиркл (как в примере)</span>
          </button>
        </>
      )}

      {activeSubTab === 'plate' && (
        <>
          <div className={`${CARD_INSET} p-3.5 space-y-3`}>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-[var(--cs-text)]">
                  Подложка под иконку
                </span>
                <p className="text-[11px] text-[var(--cs-text-muted)]">
                  {iconStyle.plateEnabled ? 'Активна и отображается' : 'Отключена'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={iconStyle.plateEnabled}
                onClick={() => onCommitStyle({ plateEnabled: !iconStyle.plateEnabled })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                  iconStyle.plateEnabled ? 'bg-[var(--cs-accent)]' : 'bg-[var(--cs-track)]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    iconStyle.plateEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[var(--cs-text-muted)]">
                Режим применения
              </span>
              <div className={`${DESKTOP_TAB_TRACK} grid-cols-2`}>
                <button
                  type="button"
                  onClick={() => onCommitStyle({ plateMode: 'background', plateEnabled: true })}
                  className={getSubTabClass(iconStyle.plateMode === 'background')}
                >
                  Как основа (фон)
                </button>
                <button
                  type="button"
                  onClick={() => onCommitStyle({ plateMode: 'frame', plateEnabled: true })}
                  className={getSubTabClass(iconStyle.plateMode === 'frame')}
                >
                  Рамка поверх фона
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-[var(--cs-text)]">
              Векторные стили подложки
            </span>
            <div className="grid grid-cols-2 gap-2">
              {ICON_PLATE_PRESETS.filter((p) => p.id !== 'custom').map((p) => {
                const active = iconStyle.platePreset === p.id && iconStyle.plateEnabled;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onCommitStyle({ platePreset: p.id, plateEnabled: true })}
                    className={`p-2.5 text-left flex flex-col justify-between gap-1.5 min-w-0 ${getOptionChipClass(
                      active
                    )}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold truncate">
                        {p.label}
                      </span>
                      {p.badge && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-[var(--cs-accent-soft)] text-[var(--cs-accent-text)] font-medium shrink-0">
                          {p.badge}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-[var(--cs-text-muted)] leading-tight">
                      {p.sub}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`${CARD_INSET} p-3 space-y-3`}>
            <RangeSlider
              id="dock-icon-plate-scale"
              label="Масштаб подложки"
              value={iconStyle.plateScale}
              min={80}
              max={115}
              unit="%"
              onChange={(v) => onCommitStyle({ plateScale: v, plateEnabled: true })}
            />

            <RangeSlider
              id="dock-icon-plate-opacity"
              label="Непрозрачность"
              value={iconStyle.plateOpacity}
              min={10}
              max={150}
              unit="%"
              onChange={(v) => onCommitStyle({ plateOpacity: v, plateEnabled: true })}
            />

            <RangeSlider
              id="dock-icon-plate-blur"
              label="Размытие (эффект матовости)"
              value={iconStyle.plateBlur}
              min={0}
              max={20}
              unit="px"
              onChange={(v) => onCommitStyle({ plateBlur: v, plateEnabled: true })}
            />
          </div>

          <label className={`${CARD_INSET} flex items-center justify-between p-3 cursor-pointer`}>
            <div className="pr-2">
              <span className="text-xs font-medium text-[var(--cs-text)]">
                Обрезать по форме иконки
              </span>
              <p className="text-[11px] text-[var(--cs-text-muted)]">
                Маскирование под форму ({iconStyle.shape}) без выступающих пикселей
              </p>
            </div>
            <input
              type="checkbox"
              checked={iconStyle.plateMatchShape}
              onChange={(e) => onCommitStyle({ plateMatchShape: e.target.checked })}
              className="w-4 h-4 accent-[var(--cs-accent)]"
            />
          </label>

          <div className={`${CARD_INSET} space-y-2.5 p-3`}>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-[var(--cs-text)]">
                  Оттенок подложки
                </span>
                <p className="text-[11px] text-[var(--cs-text-muted)]">
                  Тонирование бортика и акрила
                </p>
              </div>
              <input
                type="checkbox"
                checked={iconStyle.plateTintEnabled}
                onChange={(e) => onCommitStyle({ plateTintEnabled: e.target.checked })}
                className="w-4 h-4 accent-[var(--cs-accent)]"
              />
            </div>

            {iconStyle.plateTintEnabled && (
              <div className="space-y-2 pt-1.5 border-t border-[var(--cs-border)]">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={iconStyle.plateTintColor}
                    onChange={(e) => onCommitStyle({ plateTintColor: e.target.value })}
                    className="w-9 h-9 rounded-lg border border-[var(--cs-border)] cursor-pointer p-0.5 bg-transparent shrink-0"
                  />
                  <input
                    type="text"
                    value={iconStyle.plateTintColor}
                    onChange={(e) => onCommitStyle({ plateTintColor: e.target.value })}
                    className={`${INPUT_CLASS} flex-1 min-w-0 min-h-[36px] font-mono uppercase`}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    { hex: '#ffffff', label: 'Белый' },
                    { hex: '#cce7ff', label: 'Лёд' },
                    { hex: '#1c1f26', label: 'Графит' },
                    { hex: '#34d399', label: 'Мята' },
                    { hex: '#f59e0b', label: 'Золото' },
                    { hex: '#c084fc', label: 'Неон' },
                  ].map((s) => (
                    <button
                      key={s.hex}
                      type="button"
                      onClick={() => onCommitStyle({ plateTintColor: s.hex })}
                      className={`px-2 py-1 text-[10px] font-medium flex items-center gap-1 ${getOptionChipClass(
                        iconStyle.plateTintColor.toLowerCase() === s.hex.toLowerCase()
                      )}`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full border border-black/10" style={{ backgroundColor: s.hex }} />
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>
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

          <details className={`${CARD_INSET} p-3`}>
            <summary className="cursor-pointer text-xs font-semibold text-[var(--cs-text)]">Дополнительно: отступы и блики</summary>
            <div className="pt-3 space-y-3">
              <RangeSlider id="dock-icon-pad" label="Прозрачный отступ по краям" value={iconStyle.padding} min={0} max={16} unit="%" onChange={(v) => onCommitStyle({ padding: v })} />
              <RangeSlider id="dock-icon-rim" label="Верхний блик / фаска" value={iconStyle.rimGloss} min={0} max={100} unit="%" onChange={(v) => onCommitStyle({ rimGloss: v })} />
            </div>
          </details>

          {iconStyle.bgMode !== 'glass' && (
            <>
              <hr className="border-[var(--cs-border)]" />
              <div className="space-y-3">
                <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--cs-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={iconStyle.showLiquidGlass}
                    onChange={(e) => onCommitStyle({ showLiquidGlass: e.target.checked })}
                    className="w-4 h-4 accent-[var(--cs-accent)]"
                  />
                  <span>Эффект жидкого стекла</span>
                </label>
                {iconStyle.showLiquidGlass && (
                  <details className={`${CARD_INSET} p-3`}>
                    <summary className="cursor-pointer text-xs font-semibold text-[var(--cs-text)]">Тонкая настройка стекла</summary>
                    <div className="pt-3 space-y-3">
                      <RangeSlider id="dock-icon-glass-edge" label="Преломление краёв" value={iconStyle.glassEdge} min={0} max={100} unit="%" onChange={(v) => onCommitStyle({ glassEdge: v })} />
                      <RangeSlider id="dock-icon-glass-wave" label="Волна стекла" value={iconStyle.glassWave} min={0} max={100} unit="%" onChange={(v) => onCommitStyle({ glassWave: v })} />
                    </div>
                  </details>
                )}
              </div>
            </>
          )}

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
                <Scissors className="w-3.5 h-3.5 text-violet-500" />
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
                : 'Добавьте логотип или иконку поверх стекла, градиента или однотонного фона.'}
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
                {ICON_STYLE_OPTIONS.map((st) => {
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
                    label="Глубина объёма"
                    value={iconStyle.overlayStyleDepth}
                    min={10}
                    max={100}
                    unit="%"
                    onChange={(v) => onCommitStyle({ overlayStyleDepth: v })}
                  />
                  <RangeSlider
                    id="dock-icon-ov-style-gloss"
                    label="Сила блика"
                    value={iconStyle.overlayStyleGloss}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) => onCommitStyle({ overlayStyleGloss: v })}
                  />
                  <RangeSlider
                    id="dock-icon-ov-style-light"
                    label="Угол света"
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
                <input
                  type="color"
                  aria-label="Цвет перекраски PNG иконки"
                  value={iconStyle.overlayTintColor}
                  onChange={(e) => onCommitStyle({ overlayTintColor: e.target.value })}
                  className="w-8 h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer"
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

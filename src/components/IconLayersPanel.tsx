import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Lock,
  Plus,
  Scissors,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { ColorField } from './ColorField';
import type { IconLayer } from '../types/iconStudio';
import type { IconOverlayBlend, IconOverlayFit, IconOverlayStyle, IconShape } from '../types/studio';
import {
  ICON_BLEND_OPTIONS,
  ICON_FIT_OPTIONS,
  ICON_SHAPE_OPTIONS,
  ICON_EDITOR_STYLE_OPTIONS,
} from '../utils/iconRenderer';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  CARD_INSET,
  CHECKERBOARD_STYLE,
  INPUT_CLASS,
  SELECT_CLASS,
  getOptionChipClass,
} from '../utils/uiConstants';
import { RangeSlider } from './RangeSlider';

interface DraftRangeSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onDraft: (val: number) => void;
  onCommitDraft: () => void;
}

function DraftRangeSlider({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onDraft,
  onCommitDraft,
}: DraftRangeSliderProps) {
  const pointerActiveRef = useRef(false);
  const changedDuringDragRef = useRef(false);
  const settleTimerRef = useRef<number | null>(null);

  const flush = useCallback(() => {
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (pointerActiveRef.current) {
      pointerActiveRef.current = false;
      if (changedDuringDragRef.current) {
        changedDuringDragRef.current = false;
        onCommitDraft();
      }
    }
  }, [onCommitDraft]);

  useEffect(() => {
    const onGlobalUp = () => flush();
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);
    return () => {
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, [flush]);

  return (
    <div
      onPointerDownCapture={() => {
        pointerActiveRef.current = true;
        changedDuringDragRef.current = false;
      }}
      onBlur={() => flush()}
    >
      <RangeSlider
        id={id}
        label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        unit={unit}
        onChange={(nextVal) => {
          onDraft(nextVal);
          if (pointerActiveRef.current) {
            changedDuringDragRef.current = true;
          } else {
            if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
            settleTimerRef.current = window.setTimeout(() => {
              settleTimerRef.current = null;
              onCommitDraft();
            }, 340);
          }
        }}
      />
    </div>
  );
}

interface IconLayersPanelProps {
  layers: IconLayer[];
  activeLayerId: string | null;
  iconShape: IconShape;
  maxLayers: number;
  getPreviewUrl: (assetId: string | null) => string | null;
  onAddLayerClick: () => void;
  onCutoutClick: () => void;
  onReplaceLayerImageClick: () => void;
  onSelectLayer: (layerId: string) => void;
  onToggleVisible: (layerId: string) => void;
  onToggleLock: (layerId: string) => void;
  onMoveLayer: (layerId: string, direction: 'up' | 'down') => void;
  onDuplicateLayer: (layerId: string) => void;
  onDeleteLayer: (layerId: string) => void;
  onDraftLayerPatch: (layerId: string, patch: Partial<IconLayer>) => void;
  onCommitLayerPatch: (layerId: string, patch: Partial<IconLayer>) => void;
  onCommitDraft: () => void;
  onApplyFit: (layerId: string, fit: IconOverlayFit) => void;
}

export function IconLayersPanel({
  layers,
  activeLayerId,
  iconShape,
  maxLayers,
  getPreviewUrl,
  onAddLayerClick,
  onCutoutClick,
  onReplaceLayerImageClick,
  onSelectLayer,
  onToggleVisible,
  onToggleLock,
  onMoveLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onDraftLayerPatch,
  onCommitLayerPatch,
  onCommitDraft,
  onApplyFit,
}: IconLayersPanelProps) {
  const orderedTopFirst = [...layers].sort((a, b) => b.order - a.order);
  const activeLayer =
    layers.find((l) => l.id === activeLayerId) ?? orderedTopFirst[0] ?? null;

  const [editingName, setEditingName] = useState(activeLayer?.name ?? '');
  useEffect(() => {
    setEditingName(activeLayer?.name ?? '');
  }, [activeLayer?.id, activeLayer?.name]);

  const canAddMore = layers.length < maxLayers;

  return (
    <div className="space-y-4">
      {/* Top Action Row */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!canAddMore}
            onClick={onAddLayerClick}
            className={`min-h-[44px] ${BTN_PRIMARY}`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Добавить слой</span>
          </button>
          <button
            type="button"
            disabled={!canAddMore}
            onClick={onCutoutClick}
            className={`min-h-[44px] ${BTN_SECONDARY}`}
          >
            <Scissors className="w-3.5 h-3.5 text-[var(--cs-accent2-text)] shrink-0" />
            <span>Вырезать объект</span>
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[var(--cs-text-muted)] tabular-nums">
          <span>
            Слоёв: {layers.length} из {maxLayers}
          </span>
          <span>Верхний в списке — поверх остальных</span>
        </div>
      </div>

      {/* Layer Stack */}
      {orderedTopFirst.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--cs-border-strong)] bg-[var(--cs-surface-elevated)] p-4 text-center space-y-2">
          <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--cs-accent-soft)] text-[var(--cs-accent-text)] flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </div>
          <p className="text-xs font-medium text-[var(--cs-text)]">
            Пока нет добавленных слоёв
          </p>
          <p className="text-[11px] text-[var(--cs-text-muted)] leading-relaxed">
            Загрузите PNG, SVG или WebP или вырежьте объект из готовой иконки, чтобы составить композицию из нескольких слоёв.
          </p>
        </div>
      ) : (
        <div
          role="list"
          aria-label="Список слоёв иконки"
          data-testid="icon-layers-list"
          className="space-y-1.5"
        >
          {orderedTopFirst.map((layer, topIdx) => {
            const selected = activeLayer?.id === layer.id;
            const thumbUrl = getPreviewUrl(layer.assetId);
            const isTopmost = topIdx === 0;
            const isBottommost = topIdx === orderedTopFirst.length - 1;
            const metaParts = [
              `${layer.scale}%`,
              `${layer.opacity}%`,
              layer.visible ? null : 'Скрыт',
              layer.locked ? 'Заблокирован' : null,
            ].filter(Boolean);

            return (
              <div
                key={layer.id}
                role="listitem"
                data-testid={`icon-layer-row-${layer.id}`}
                className={`rounded-xl border p-2 transition-colors ${
                  selected
                    ? 'border-[var(--cs-accent)] bg-[var(--cs-accent-soft)]'
                    : 'border-[var(--cs-border)] bg-[var(--cs-surface)]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectLayer(layer.id)}
                    aria-pressed={selected}
                    aria-label={`Выбрать слой «${layer.name}»`}
                    className="flex-1 min-w-0 min-h-[40px] flex items-center gap-2.5 text-left"
                  >
                    <span
                      className="w-9 h-9 rounded-lg border border-[var(--cs-border)] shrink-0 overflow-hidden flex items-center justify-center"
                      style={CHECKERBOARD_STYLE}
                    >
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt=""
                          className={`w-full h-full object-contain ${layer.visible ? '' : 'opacity-35'}`}
                        />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-[var(--cs-text-muted)]" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-xs font-semibold truncate ${
                            layer.visible
                              ? 'text-[var(--cs-text)]'
                              : 'text-[var(--cs-text-muted)] line-through'
                          }`}
                        >
                          {layer.name}
                        </span>
                      </span>
                      <span className="block text-[10.5px] text-[var(--cs-text-muted)] truncate tabular-nums">
                        {metaParts.join(' · ')}
                      </span>
                    </span>
                  </button>

                  {/* Primary quick toggles always easy to tap */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleVisible(layer.id)}
                      aria-label={
                        layer.visible
                          ? `Скрыть слой «${layer.name}»`
                          : `Показать слой «${layer.name}»`
                      }
                      title={layer.visible ? 'Скрыть слой' : 'Показать слой'}
                      className="min-h-[40px] min-w-[38px] rounded-lg flex items-center justify-center text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:bg-[var(--cs-surface-hover)]"
                    >
                      {layer.visible ? (
                        <Eye className="w-4 h-4" />
                      ) : (
                        <EyeOff className="w-4 h-4 opacity-50" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleLock(layer.id)}
                      aria-label={
                        layer.locked
                          ? `Разблокировать слой «${layer.name}»`
                          : `Заблокировать слой «${layer.name}»`
                      }
                      title={layer.locked ? 'Разблокировать' : 'Заблокировать'}
                      className={`min-h-[40px] min-w-[38px] rounded-lg flex items-center justify-center hover:bg-[var(--cs-surface-hover)] ${
                        layer.locked
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                      }`}
                    >
                      {layer.locked ? (
                        <Lock className="w-4 h-4" />
                      ) : (
                        <Unlock className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Compact Layer Action Strip for selected layer (prevents accidental mis-taps on Android) */}
                {selected && (
                  <div className="mt-2 pt-2 grid grid-cols-4 gap-1">
                    <button
                      type="button"
                      disabled={isTopmost}
                      onClick={() => onMoveLayer(layer.id, 'up')}
                      aria-label={`Поднять слой «${layer.name}» выше`}
                      className="min-h-[38px] px-1.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-[11px] font-medium text-[var(--cs-text)] inline-flex items-center justify-center gap-1 disabled:opacity-35 whitespace-nowrap"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                      <span>Выше</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBottommost}
                      onClick={() => onMoveLayer(layer.id, 'down')}
                      aria-label={`Опустить слой «${layer.name}» ниже`}
                      className="min-h-[38px] px-1.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-[11px] font-medium text-[var(--cs-text)] inline-flex items-center justify-center gap-1 disabled:opacity-35 whitespace-nowrap"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                      <span>Ниже</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canAddMore}
                      onClick={() => onDuplicateLayer(layer.id)}
                      aria-label={`Дублировать слой «${layer.name}»`}
                      className="min-h-[38px] px-1.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-surface-hover)] text-[11px] font-medium text-[var(--cs-text)] inline-flex items-center justify-center gap-1 disabled:opacity-35 whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Копия</span>
                    </button>
                    <button
                      type="button"
                      disabled={layer.locked}
                      onClick={() => onDeleteLayer(layer.id)}
                      aria-label={`Удалить слой «${layer.name}»`}
                      className="min-h-[38px] px-1.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] hover:bg-[var(--cs-danger-soft)] text-[11px] font-medium text-[var(--cs-danger)] inline-flex items-center justify-center gap-1 disabled:opacity-35 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Удалить</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Active Layer Inspector */}
      {activeLayer && (
        <div className="pt-2 space-y-3.5">
          <div className="flex items-center gap-2">
            <label htmlFor="active-layer-name" className="sr-only">
              Название активного слоя
            </label>
            <input
              id="active-layer-name"
              type="text"
              disabled={activeLayer.locked}
              value={editingName}
              onChange={(e) => setEditingName(e.target.value)}
              onBlur={() => {
                const next = editingName.trim();
                if (next && next !== activeLayer.name) {
                  onCommitLayerPatch(activeLayer.id, { name: next });
                } else {
                  setEditingName(activeLayer.name);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              className={`flex-1 min-w-0 !min-h-[38px] font-semibold disabled:opacity-60 ${INPUT_CLASS}`}
            />
            <button
              type="button"
              disabled={activeLayer.locked}
              onClick={onReplaceLayerImageClick}
              aria-label="Заменить изображение активного слоя"
              className={`!min-h-[38px] shrink-0 ${BTN_SECONDARY}`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Заменить</span>
            </button>
          </div>

          {activeLayer.locked && (
            <div className="p-2.5 rounded-xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/25 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-amber-900 dark:text-amber-200">
                Слой заблокирован от изменений
              </span>
              <button
                type="button"
                onClick={() => onToggleLock(activeLayer.id)}
                className="min-h-[32px] px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold whitespace-nowrap"
              >
                Разблокировать
              </button>
            </div>
          )}

          <div className={`space-y-3 ${activeLayer.locked ? 'opacity-45 pointer-events-none' : ''}`}>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--cs-text-muted)]">Подгонка под форму</span>
                <span className="text-[10px] text-[var(--cs-text-muted)]">
                  {activeLayer.fit === 'manual'
                    ? 'Вручную'
                    : ICON_SHAPE_OPTIONS.find((s) => s.id === iconShape)?.label}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {ICON_FIT_OPTIONS.map((opt) => {
                  const active = activeLayer.fit === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.hint}
                      aria-pressed={active}
                      onClick={() => onApplyFit(activeLayer.id, opt.id)}
                      className={`min-h-[36px] px-2 text-[11px] font-medium whitespace-nowrap ${getOptionChipClass(active)}`}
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
                  {ICON_EDITOR_STYLE_OPTIONS.find((s) => s.id === activeLayer.overlayStyle)?.label ?? 'Оригинал'}
                </span>
              </div>
              <div
                role="group"
                aria-label="Стиль поверхности активного слоя"
                className="grid grid-cols-3 gap-1.5"
              >
                {ICON_EDITOR_STYLE_OPTIONS.map((st) => {
                  const active = activeLayer.overlayStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      title={st.hint}
                      aria-pressed={active}
                      onClick={() =>
                        onCommitLayerPatch(activeLayer.id, {
                          overlayStyle: st.id as IconOverlayStyle,
                        })
                      }
                      className={`min-h-[36px] px-2 text-[11px] font-medium whitespace-nowrap ${getOptionChipClass(active)}`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
              <div className={`space-y-1.5 p-2.5 ${CARD_INSET}`}>
                <div className="text-[11px] font-medium text-[var(--cs-text-muted)]">Быстрые комбинации</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" className={`min-h-[36px] px-2 text-[11px] ${BTN_SECONDARY}`} onClick={() => onCommitLayerPatch(activeLayer.id, {
                    overlayStyle: 'gel',
                    tintEnabled: true,
                    tintMode: 'solid',
                    tintColor: '#f1fff5',
                    overlayStyleDepth: 72,
                    overlayStyleGloss: 88,
                    overlayStyleLight: 315,
                    shadow: 42,
                    shadowColor: '#48bd78',
                  })}>Молочный гель</button>
                  <button type="button" className={`min-h-[36px] px-2 text-[11px] ${BTN_SECONDARY}`} onClick={() => onCommitLayerPatch(activeLayer.id, {
                    overlayStyle: 'chrome',
                    tintEnabled: false,
                    overlayStyleDepth: 88,
                    overlayStyleGloss: 94,
                    overlayStyleLight: 315,
                    shadow: 28,
                    shadowColor: '#080a0d',
                  })}>Серебряный хром</button>
                  <button type="button" className={`min-h-[36px] px-2 text-[11px] ${BTN_SECONDARY}`} onClick={() => onCommitLayerPatch(activeLayer.id, {
                    overlayStyle: 'sticker',
                    tintEnabled: true,
                    tintMode: 'gradient',
                    gradientFrom: '#62c7ff',
                    gradientMid: '#168cff',
                    gradientTo: '#0759dc',
                    gradientAngle: 35,
                    rimColor: '#f9fdff',
                    rimWidth: 62,
                    overlayStyleDepth: 72,
                    overlayStyleGloss: 84,
                    overlayStyleLight: 315,
                    shadow: 48,
                    shadowColor: '#619be8',
                  })}>Синий стикер</button>
                  <button type="button" className={`min-h-[36px] px-2 text-[11px] ${BTN_SECONDARY}`} onClick={() => onCommitLayerPatch(activeLayer.id, {
                    overlayStyle: 'sticker',
                    tintEnabled: true,
                    tintMode: 'gradient',
                    gradientFrom: '#ff7077',
                    gradientMid: '#e5c34b',
                    gradientTo: '#3188ff',
                    gradientAngle: 90,
                    rimColor: '#ffffff',
                    rimWidth: 72,
                    overlayStyleDepth: 76,
                    overlayStyleGloss: 82,
                    overlayStyleLight: 315,
                    shadow: 42,
                    shadowColor: '#8eaee8',
                  })}>Радужный стикер</button>
                </div>
              </div>
              {activeLayer.overlayStyle === 'sticker' && (
                <div className={`flex items-center justify-between gap-2 px-2.5 py-2 ${CARD_INSET}`}>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium">Цвет окантовки</div>
                    <div className="text-[10px] text-[var(--cs-text-muted)]">Белая или цветная фаска</div>
                  </div>
                  <ColorField value={activeLayer.rimColor} onChange={(value) => onCommitLayerPatch(activeLayer.id, { rimColor: value })} ariaLabel="Цвет окантовки объекта" className="w-9 h-9 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer" />
                </div>
              )}
              {activeLayer.overlayStyle === 'sticker' && (
                <DraftRangeSlider id="icon-object-rim-width" label="Ширина окантовки" value={activeLayer.rimWidth} min={10} max={100} unit="%" onDraft={(v) => onDraftLayerPatch(activeLayer.id, { rimWidth: v })} onCommitDraft={onCommitDraft} />
              )}
              {activeLayer.overlayStyle !== 'none' && (
                <div className={`pt-1.5 space-y-2.5 p-2.5 ${CARD_INSET}`}>
                  <DraftRangeSlider
                    id="icon-ov-style-depth"
                    label={activeLayer.overlayStyle === 'acrylic' || activeLayer.overlayStyle === 'acrylicGlass' ? 'Глубина вдавленности' : activeLayer.overlayStyle === 'liquidGlass' ? 'Толщина стекла' : activeLayer.overlayStyle === 'sticker' ? 'Толщина кромки и рельефа' : 'Глубина объёма'}
                    value={activeLayer.overlayStyleDepth}
                    min={10}
                    max={100}
                    unit="%"
                    onDraft={(v) => onDraftLayerPatch(activeLayer.id, { overlayStyleDepth: v })}
                    onCommitDraft={onCommitDraft}
                  />
                  <DraftRangeSlider
                    id="icon-ov-style-gloss"
                    label={activeLayer.overlayStyle === 'acrylic' || activeLayer.overlayStyle === 'acrylicGlass' ? 'Яркость внутреннего свечения' : activeLayer.overlayStyle === 'liquidGlass' ? 'Сила отражений' : activeLayer.overlayStyle === 'sticker' ? 'Блеск фаски' : 'Сила блика'}
                    value={activeLayer.overlayStyleGloss}
                    min={0}
                    max={100}
                    unit="%"
                    onDraft={(v) => onDraftLayerPatch(activeLayer.id, { overlayStyleGloss: v })}
                    onCommitDraft={onCommitDraft}
                  />
                  <DraftRangeSlider
                    id="icon-ov-style-light"
                    label={activeLayer.overlayStyle === 'acrylic' || activeLayer.overlayStyle === 'acrylicGlass' || activeLayer.overlayStyle === 'liquidGlass' || activeLayer.overlayStyle === 'sticker' ? 'Направление света' : 'Угол света'}
                    value={activeLayer.overlayStyleLight}
                    min={0}
                    max={360}
                    step={5}
                    unit="°"
                    onDraft={(v) => onDraftLayerPatch(activeLayer.id, { overlayStyleLight: v })}
                    onCommitDraft={onCommitDraft}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs text-[var(--cs-text-muted)]">Цвет падающей тени</span>
              <ColorField value={activeLayer.shadowColor} onChange={(value) => onCommitLayerPatch(activeLayer.id, { shadowColor: value })} ariaLabel="Цвет тени объекта" className="w-9 h-9 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer" />
            </div>
            <DraftRangeSlider
              id="icon-ov-scale"
              label="Масштаб слоя"
              value={activeLayer.scale}
              min={10}
              max={250}
              unit="%"
              onDraft={(v) => onDraftLayerPatch(activeLayer.id, { scale: v, fit: 'manual' })}
              onCommitDraft={onCommitDraft}
            />
            <DraftRangeSlider
              id="icon-ov-x"
              label="Смещение по горизонтали"
              value={activeLayer.x}
              min={-100}
              max={100}
              unit="%"
              onDraft={(v) => onDraftLayerPatch(activeLayer.id, { x: v, fit: 'manual' })}
              onCommitDraft={onCommitDraft}
            />
            <DraftRangeSlider
              id="icon-ov-y"
              label="Смещение по вертикали"
              value={activeLayer.y}
              min={-100}
              max={100}
              unit="%"
              onDraft={(v) => onDraftLayerPatch(activeLayer.id, { y: v, fit: 'manual' })}
              onCommitDraft={onCommitDraft}
            />
            <DraftRangeSlider
              id="icon-ov-rot"
              label="Поворот"
              value={activeLayer.rotation}
              min={-180}
              max={180}
              unit="°"
              onDraft={(v) => onDraftLayerPatch(activeLayer.id, { rotation: v })}
              onCommitDraft={onCommitDraft}
            />
            <DraftRangeSlider
              id="icon-ov-alpha"
              label="Прозрачность"
              value={activeLayer.opacity}
              min={10}
              max={100}
              unit="%"
              onDraft={(v) => onDraftLayerPatch(activeLayer.id, { opacity: v })}
              onCommitDraft={onCommitDraft}
            />
            <DraftRangeSlider
              id="icon-ov-shadow"
              label="Мягкая тень"
              value={activeLayer.shadow}
              min={0}
              max={100}
              unit="%"
              onDraft={(v) => onDraftLayerPatch(activeLayer.id, { shadow: v })}
              onCommitDraft={onCommitDraft}
            />

            <div className="space-y-1">
              <label htmlFor="icon-ov-blend" className="text-xs font-medium text-[var(--cs-text-muted)]">
                Режим наложения
              </label>
              <select
                id="icon-ov-blend"
                value={activeLayer.blend}
                onChange={(e) =>
                  onCommitLayerPatch(activeLayer.id, { blend: e.target.value as IconOverlayBlend })
                }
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
              <label className="flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  checked={activeLayer.tintEnabled}
                  onChange={(e) =>
                    onCommitLayerPatch(activeLayer.id, { tintEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[var(--cs-accent)]"
                />
                <span>Перекрасить слой в цвет</span>
              </label>
              {activeLayer.tintEnabled && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex gap-1">
                    <button type="button" onClick={() => onCommitLayerPatch(activeLayer.id, { tintMode: 'solid' })} className={getOptionChipClass(activeLayer.tintMode === 'solid')}>Цвет</button>
                    <button type="button" onClick={() => onCommitLayerPatch(activeLayer.id, { tintMode: 'gradient' })} className={getOptionChipClass(activeLayer.tintMode === 'gradient')}>Градиент</button>
                  </div>
                  {activeLayer.tintMode === 'solid' ? (
                    <ColorField value={activeLayer.tintColor} onChange={(value) => onCommitLayerPatch(activeLayer.id, { tintColor: value })} ariaLabel="Цвет перекраски слоя" className="w-9 h-9 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer" />
                  ) : (
                    <div className="w-full space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[var(--cs-text-muted)]">Три цвета заливки</span>
                        <div className="flex gap-2">
                          <ColorField value={activeLayer.gradientFrom} onChange={(value) => onCommitLayerPatch(activeLayer.id, { gradientFrom: value })} ariaLabel="Начальный цвет градиента" className="w-8 h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer" />
                          <ColorField value={activeLayer.gradientMid} onChange={(value) => onCommitLayerPatch(activeLayer.id, { gradientMid: value })} ariaLabel="Средний цвет градиента" className="w-8 h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer" />
                          <ColorField value={activeLayer.gradientTo} onChange={(value) => onCommitLayerPatch(activeLayer.id, { gradientTo: value })} ariaLabel="Конечный цвет градиента" className="w-8 h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer" />
                        </div>
                      </div>
                      <DraftRangeSlider id="icon-layer-gradient-angle" label="Направление градиента" value={activeLayer.gradientAngle} min={0} max={360} step={5} unit="°" onDraft={(v) => onDraftLayerPatch(activeLayer.id, { gradientAngle: v })} onCommitDraft={onCommitDraft} />
                    </div>
                  )}
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--cs-text)] cursor-pointer min-h-[36px]">
              <input
                type="checkbox"
                checked={activeLayer.clipToMask}
                onChange={(e) =>
                  onCommitLayerPatch(activeLayer.id, { clipToMask: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--cs-accent)]"
              />
              <span>Обрезать по контуру иконки</span>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onCommitLayerPatch(activeLayer.id, { x: 0, y: 0, fit: 'manual' })}
                className={`min-h-[42px] ${BTN_SECONDARY}`}
                title="Выравнивает слой по центру, сохраняя масштаб и поворот"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Точно по центру</span>
              </button>
              <button
                type="button"
                onClick={() => onApplyFit(activeLayer.id, 'auto')}
                className={`min-h-[42px] ${BTN_SECONDARY}`}
                title="Центрирует и подбирает масштаб под форму"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Автоподгонка</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

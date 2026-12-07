import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bookmark,
  Box,
  Check,
  Code2,
  Copy,
  Download,
  FileUp,
  FolderDown,
  ImagePlus,
  Layers,
  LayoutGrid,
  Palette,
  RotateCcw,
  Save,
  Shuffle,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  CoverItem,
  CoverSettings,
  CustomFontData,
  ExportOptions,
  FavoriteGradient,
  PhotoAdjustments,
  ReferenceGradientConfig,
  SidebarTabId,
} from '../types/studio';
import { generateGradientImage } from '../utils/color';
import {
  DUOTONE_PRESETS,
  LIVE_GRADIENT_PRESETS,
  MOOD_PRESETS,
  encodePresetCode,
  getCoverLiveGradientLabel,
  getPhotoColorMode,
  photoColorModePatch,
  resolveInspectorLiveGradient,
  type PhotoColorMode,
} from '../utils/presets';
import { BTN_SECONDARY, SELECT_CLASS, scheduleLiveThumbRender } from '../utils/uiConstants';
import { PwaInstallButton, isStandaloneOrAndroidApp } from './PwaInstallButton';
import { RangeSlider } from './RangeSlider';

export const COVER_SIDEBAR_TABS: { id: SidebarTabId; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'covers', label: 'Обложки', icon: LayoutGrid },
  { id: 'background', label: 'Фон', icon: Palette },
  { id: 'effects', label: 'Эффекты', icon: Sliders },
  { id: 'text', label: 'Текст', icon: Type },
  { id: 'export', label: 'Сохранить', icon: Download },
];

export const COVER_MOBILE_SHEET_TITLES: Record<SidebarTabId, string> = {
  covers: 'Обложки и макет',
  background: 'Фон и градиенты',
  text: 'Типографика',
  effects: 'Эффекты и цвет',
  export: 'Экспорт и проект',
};

const COVER_QUICK_TEMPLATES: {
  id: string;
  name: string;
  hint: string;
  settings: Partial<CoverSettings>;
}[] = [
  {
    id: 'minimal',
    name: 'Минимализм',
    hint: 'Чистая типографика',
    settings: {
      layoutStyle: 'bottom', showNum: false, showSubtitle: false, showSideLines: false,
      showDash: false, showDot: true, logoMode: 'none', showLiquidGlass: false,
      textureMode: 'none', geometryMode: 'none', geometryOpacity: 0, geometryGlow: 0,
      fontChoice: 'jakarta', fontScale: 96, firstLineScale: 118, subtitleScale: 92,
      textAlignChoice: 'left', letterSpacing: 0, lineSpacing: 100,
      shadeMode: 'rounded', shadePower: 18, grainAmount: 0,
    },
  },
  {
    id: 'editorial',
    name: 'Редакционный',
    hint: 'Журнальная композиция',
    settings: {
      layoutStyle: 'editorial', showNum: true, showSubtitle: true, showSideLines: false,
      showDash: true, showDot: false, logoMode: 'wave', showLiquidGlass: false,
      textureMode: 'paper', geometryMode: 'lines', geometryOpacity: 22, geometryGlow: 8,
      fontChoice: 'playfair', fontScale: 100, firstLineScale: 122, subtitleScale: 88,
      textAlignChoice: 'left', letterSpacing: 2, lineSpacing: 104,
      shadeMode: 'direct', shadePower: 28, grainAmount: 12,
    },
  },
  {
    id: 'neon',
    name: 'Неон',
    hint: 'Яркий цифровой стиль',
    settings: {
      layoutStyle: 'center', showNum: true, showSubtitle: true, showSideLines: true,
      showDash: false, showDot: false, logoMode: 'wave', showLiquidGlass: true,
      textureMode: 'haze', geometryMode: 'rings', geometryOpacity: 42, geometryGlow: 65,
      fontChoice: 'oswald', fontScale: 104, firstLineScale: 124, subtitleScale: 90,
      textAlignChoice: 'center', letterSpacing: 3, lineSpacing: 98,
      shadeMode: 'rounded', shadePower: 42, grainAmount: 6,
    },
  },
];

interface CoverSidebarProps {
  activeTab: SidebarTabId;
  onChangeTab: (tab: SidebarTabId) => void;
  hideTabs?: boolean;
  scope: 'all' | 'selected';
  onChangeScope: (scope: 'all' | 'selected') => void;
  selectedIndex: number;
  selectedCover: CoverItem | null;
  items: CoverItem[];
  settings: CoverSettings;
  exportOptions: ExportOptions;
  favorites: FavoriteGradient[];
  customLogoDataUrl: string | null;
  customFont: CustomFontData | null;
  autosaveLabel: string;
  isGenerating4: boolean;
  isZipping: boolean;
  onUpdateSettings: (patch: Partial<CoverSettings>, regenerateGradient?: boolean) => void;
  onUpdatePhoto: (patch: Partial<PhotoAdjustments>) => void;
  onResetSelectedOverrides: () => void;
  onResetSection: (tab: SidebarTabId) => void;
  onUploadPhotos: (files: FileList) => void;
  onAddGradient: () => void;
  onGenerate4Variants: () => void;
  onOpenLiquid3D: () => void;
  onApplyLiveGradient: (cfg: ReferenceGradientConfig) => void;
  onReturnToClassic: () => void;
  onApplyGradientSeed: (seed: number) => void;
  onOpenSaveFavorite: () => void;
  onLoadFavorite: (fav: FavoriteGradient) => void;
  onDeleteFavorite: (id: string) => void;
  onRandomLayout: () => void;
  onAutoMatchFont: () => void;
  onUploadCustomFont: (file: File) => void;
  onRemoveCustomFont: () => void;
  onUploadCustomLogo: (file: File) => void;
  onRemoveCustomLogo: () => void;
  onChangeExportOptions: (patch: Partial<ExportOptions>) => void;
  onDownloadZip: () => void;
  onSavePresetLocal: () => void;
  onApplyPresetCode: (code: string) => boolean;
  onRequestResetAll: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
}

export function CoverSidebar(props: CoverSidebarProps) {
  const {
    activeTab,
    onChangeTab,
    hideTabs = false,
    scope,
    onChangeScope,
    selectedIndex,
    selectedCover,
    items,
    settings,
    exportOptions,
    favorites,
    customLogoDataUrl,
    customFont,
    autosaveLabel,
    isGenerating4,
    isZipping,
    onUpdateSettings,
    onUpdatePhoto,
    onResetSelectedOverrides,
    onResetSection,
    onUploadPhotos,
    onAddGradient,
    onGenerate4Variants,
    onOpenLiquid3D,
    onApplyLiveGradient,
    onReturnToClassic,
    onApplyGradientSeed,
    onOpenSaveFavorite,
    onLoadFavorite,
    onDeleteFavorite,
    onRandomLayout,
    onAutoMatchFont,
    onUploadCustomFont,
    onRemoveCustomFont,
    onUploadCustomLogo,
    onRemoveCustomLogo,
    onChangeExportOptions,
    onDownloadZip,
    onSavePresetLocal,
    onApplyPresetCode,
    onRequestResetAll,
    onExportJson,
    onImportJson,
  } = props;

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const thumbCanvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  const [favId, setFavId] = useState('');
  const [variants6, setVariants6] = useState<{ seed: number; dataUrl: string }[]>([]);
  const [activeSeed6, setActiveSeed6] = useState<number | null>(null);
  const [isGenerating6, setIsGenerating6] = useState(false);
  const [showPresetCode, setShowPresetCode] = useState(false);
  const [presetCodeValue, setPresetCodeValue] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const liveCfg: ReferenceGradientConfig = resolveInspectorLiveGradient(selectedCover, settings);
  const overrideCount = selectedCover ? Object.keys(selectedCover.overrides || {}).length : 0;

  useEffect(() => {
    return scheduleLiveThumbRender(activeTab === 'background', liveCfg, thumbCanvasRefs.current);
  }, [
    activeTab,
    liveCfg.style,
    liveCfg.colors[0],
    liveCfg.colors[1],
    liveCfg.colors[2],
    liveCfg.softness,
    liveCfg.intensity,
  ]);

  const handleGenerate6Variants = async () => {
    setIsGenerating6(true);
    try {
      const list: { seed: number; dataUrl: string }[] = [];
      for (let i = 0; i < 6; i++) {
        const seed = Math.floor(Math.random() * 2147483640) + 1;
        const { img } = await generateGradientImage({ settings, referenceConfig: null, seed });
        const c = document.createElement('canvas');
        c.width = 220;
        c.height = 220;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, 220, 220);
          list.push({ seed, dataUrl: c.toDataURL('image/webp', 0.85) });
        }
      }
      setVariants6(list);
      setActiveSeed6(list[0]?.seed ?? null);
    } finally {
      setIsGenerating6(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(presetCodeValue);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard may be unavailable
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {!hideTabs && (
        <nav
          className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
          role="tablist"
          aria-label="Разделы настроек"
        >
          {COVER_SIDEBAR_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeTab(t.id)}
                className={`min-h-[44px] px-1 py-1.5 rounded-lg flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Scope toggle */}
      {activeTab !== 'export' && items.length > 0 && (
        <div className="space-y-1.5 pb-3 border-b border-zinc-200 dark:border-zinc-800">
          <p className="px-0.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            К каким обложкам применить изменения?
          </p>
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
            role="group"
            aria-label="Область применения настроек"
          >
            <button
              type="button"
              onClick={() => onChangeScope('all')}
              className={`min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                scope === 'all'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Все обложки
            </button>
            <button
              type="button"
              onClick={() => onChangeScope('selected')}
              disabled={!selectedCover}
              className={`min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap truncate disabled:opacity-40 ${
                scope === 'selected'
                  ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Только выбранная
            </button>
          </div>
          {scope === 'selected' && selectedCover && (
            <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 px-0.5">
              <span className="truncate">
                {selectedCover.title.replace(/\n+/g, ' ').trim() || `Обложка ${selectedIndex + 1}`}
              </span>
              {overrideCount > 0 && (
                <button
                  type="button"
                  onClick={onResetSelectedOverrides}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium shrink-0 ml-2"
                >
                  Сбросить ({overrideCount})
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: COVERS / LAYOUT */}
      {activeTab === 'covers' && (
        <div className="space-y-5">
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Добавить обложки</h3>
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="w-full min-h-[46px] px-4 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900/70 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-sm font-semibold text-zinc-900 dark:text-zinc-100 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ImagePlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Загрузить фото (до 9)</span>
            </button>
            <input
              ref={photoInputRef}
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) onUploadPhotos(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={items.length >= 9}
                onClick={onAddGradient}
                className="min-h-[42px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>Градиент</span>
              </button>
              <button
                type="button"
                disabled={items.length > 5 || isGenerating4}
                onClick={onGenerate4Variants}
                className={BTN_SECONDARY}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isGenerating4 ? 'Создаю…' : '+4 обложки'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenLiquid3D}
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-violet-500/35 bg-violet-500/10 hover:bg-violet-500/15 dark:bg-violet-500/15 dark:hover:bg-violet-500/25 text-violet-700 dark:text-violet-300 text-xs font-semibold inline-flex items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Box className="w-4 h-4 shrink-0" />
                <span>3D Liquid Art</span>
              </span>
              <span aria-hidden="true">→</span>
            </button>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              Используется {items.length} из 9 слотов.
            </p>
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Быстрые стили</h3>
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400">1 касание</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {COVER_QUICK_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => onUpdateSettings(template.settings)}
                  className="min-h-[66px] px-2 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-left hover:border-blue-400 hover:bg-blue-50/60 dark:hover:bg-blue-950/20 transition-colors"
                  title={template.hint}
                >
                  <span className="block text-[11px] leading-tight font-semibold text-zinc-900 dark:text-zinc-100">{template.name}</span>
                  <span className="block mt-1 text-[9px] leading-tight text-zinc-500 dark:text-zinc-400">{template.hint}</span>
                </button>
              ))}
            </div>
            <p className="text-[10px] leading-relaxed text-zinc-500 dark:text-zinc-400">Шаблон меняет компоновку и оформление, но не заменяет вашу фотографию и текст.</p>
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Форма обложки</h3>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'rounded', label: 'Скруглённый' },
                { id: 'square', label: 'Ровный квадрат' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdateSettings({ shapeMode: item.id as CoverSettings['shapeMode'] })}
                  className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                    settings.shapeMode === item.id
                      ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Элементы макета</h3>
            <label className="flex items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200 cursor-pointer min-h-[32px]">
              <input
                type="checkbox"
                checked={settings.showNum}
                onChange={(e) => onUpdateSettings({ showNum: e.target.checked })}
                className="w-4 h-4 accent-blue-600"
              />
              <span>Показывать номера (01, 02…)</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200 cursor-pointer min-h-[32px]">
              <input
                type="checkbox"
                checked={settings.showSubtitle}
                onChange={(e) => onUpdateSettings({ showSubtitle: e.target.checked })}
                className="w-4 h-4 accent-blue-600"
              />
              <span>Показывать подзаголовок</span>
            </label>
            {settings.layoutStyle === 'center' && (
              <label className="flex items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200 cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={settings.showSideLines}
                  onChange={(e) => onUpdateSettings({ showSideLines: e.target.checked })}
                  className="w-4 h-4 accent-blue-600"
                />
                <span>Тонкие линии по бокам</span>
              </label>
            )}
            {settings.layoutStyle === 'editorial' && (
              <label className="flex items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200 cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={settings.showDash}
                  onChange={(e) => onUpdateSettings({ showDash: e.target.checked })}
                  className="w-4 h-4 accent-blue-600"
                />
                <span>Акцентная плашка-тире</span>
              </label>
            )}
            {settings.layoutStyle === 'bottom' && (
              <label className="flex items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200 cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={settings.showDot}
                  onChange={(e) => onUpdateSettings({ showDot: e.target.checked })}
                  className="w-4 h-4 accent-blue-600"
                />
                <span>Точка перед названием (•)</span>
              </label>
            )}
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <button
            type="button"
            onClick={() => onChangeTab('effects')}
            className={`w-full ${BTN_SECONDARY} justify-between`}
          >
            <span className="inline-flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5" />
              <span>Настроить эффекты и слои</span>
            </span>
            <span aria-hidden="true">→</span>
          </button>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Логотип / стикер</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'none', label: 'Нет' },
                { id: 'wave', label: 'Волна' },
                { id: 'custom', label: 'Свой PNG' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ logoMode: opt.id as CoverSettings['logoMode'] });
                    if (opt.id === 'custom' && !customLogoDataUrl) logoInputRef.current?.click();
                  }}
                  className={`min-h-[38px] px-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                    settings.logoMode === opt.id
                      ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/svg+xml,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadCustomLogo(f);
                e.target.value = '';
              }}
            />
            {settings.logoMode === 'custom' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className={`flex-1 ${BTN_SECONDARY}`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{customLogoDataUrl ? 'Заменить файл' : 'Выбрать PNG / SVG'}</span>
                </button>
                {customLogoDataUrl && (
                  <button
                    type="button"
                    onClick={onRemoveCustomLogo}
                    aria-label="Удалить свой логотип"
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-500 hover:text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
            {settings.logoMode !== 'none' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Позиция логотипа"
                    value={settings.wavePos}
                    onChange={(e) => onUpdateSettings({ wavePos: e.target.value as CoverSettings['wavePos'] })}
                    className={SELECT_CLASS}
                  >
                    <option value="top-left">Слева сверху</option>
                    <option value="top-right">Справа сверху</option>
                    <option value="bottom-left">Слева снизу</option>
                    <option value="bottom-right">Справа снизу</option>
                  </select>
                  {settings.logoMode === 'wave' && (
                    <select
                      aria-label="Цвет волны"
                      value={settings.waveStyle}
                      onChange={(e) => onUpdateSettings({ waveStyle: e.target.value as CoverSettings['waveStyle'] })}
                      className={SELECT_CLASS}
                    >
                      <option value="auto">Авто-контраст</option>
                      <option value="white">Белый</option>
                      <option value="black">Чёрный</option>
                    </select>
                  )}
                </div>
                <RangeSlider
                  id="logo-scale"
                  label="Размер значка"
                  value={settings.logoScale}
                  min={50}
                  max={200}
                  unit="%"
                  onChange={(v) => onUpdateSettings({ logoScale: v })}
                />
                <RangeSlider
                  id="logo-opacity"
                  label="Прозрачность значка"
                  value={settings.logoOpacity}
                  min={20}
                  max={100}
                  unit="%"
                  onChange={(v) => onUpdateSettings({ logoOpacity: v })}
                />
              </div>
            )}
          </section>

          <button type="button" onClick={() => onResetSection('covers')} className={`w-full ${BTN_SECONDARY}`}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить раздел</span>
          </button>
        </div>
      )}

      {/* TAB 2: EFFECTS */}
      {activeTab === 'effects' && (
        <div className="space-y-5">
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Стекло и преломление</h3>
            <label className="flex items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showLiquidGlass}
                onChange={(e) => onUpdateSettings({ showLiquidGlass: e.target.checked })}
                className="w-4 h-4 accent-blue-600"
              />
              <span>Жидкое стекло по краю</span>
            </label>
            {settings.showLiquidGlass && (
              <div className="space-y-3">
                <RangeSlider
                  id="cov-glass-edge"
                  label="Окантовка"
                  value={settings.glassEdge}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => onUpdateSettings({ glassEdge: v })}
                />
                <RangeSlider
                  id="cov-glass-wave"
                  label="Волна преломления"
                  value={settings.glassWave}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => onUpdateSettings({ glassWave: v })}
                />
              </div>
            )}
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Цветокоррекция фона</h3>
            <RangeSlider
              id="ph-bright"
              label="Яркость"
              value={settings.photo.brightness}
              min={50}
              max={150}
              unit="%"
              onChange={(v) => onUpdatePhoto({ brightness: v })}
            />
            <RangeSlider
              id="ph-contrast"
              label="Контрастность"
              value={settings.photo.contrast}
              min={50}
              max={150}
              unit="%"
              onChange={(v) => onUpdatePhoto({ contrast: v })}
            />
            {(() => {
              const colorMode = getPhotoColorMode(settings.photo);
              const modes: { id: PhotoColorMode; label: string }[] = [
                { id: 'color', label: 'Цветной' },
                { id: 'grayscale', label: 'Чёрно-белый' },
                { id: 'duotone', label: 'Дуотон' },
              ];
              return (
                <>
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      Цветовой режим
                    </span>
                    <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Цветовой режим">
                      {modes.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          aria-checked={colorMode === m.id}
                          onClick={() => onUpdatePhoto(photoColorModePatch(m.id))}
                          className={`min-h-[36px] px-2 rounded-xl border text-[11px] font-medium transition-colors whitespace-nowrap ${
                            colorMode === m.id
                              ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {colorMode === 'color' && (
                    <RangeSlider
                      id="ph-sat"
                      label="Насыщенность"
                      value={settings.photo.saturation}
                      min={0}
                      max={200}
                      unit="%"
                      onChange={(v) => onUpdatePhoto({ saturation: v })}
                    />
                  )}
                  <RangeSlider
                    id="ph-blur"
                    label="Размытие фона"
                    value={settings.photo.blur}
                    min={0}
                    max={24}
                    unit="px"
                    onChange={(v) => onUpdatePhoto({ blur: v })}
                  />
                </>
              );
            })()}
            {getPhotoColorMode(settings.photo) === 'duotone' && (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap gap-1.5">
                  {DUOTONE_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => onUpdatePhoto({ duotoneDark: p.dark, duotoneLight: p.light })}
                      className="min-h-[30px] px-2.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full"
                        style={{ background: `linear-gradient(135deg, ${p.dark} 45%, ${p.light} 55%)` }}
                      />
                      <span>{p.name}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                    <input
                      type="color"
                      value={settings.photo.duotoneDark}
                      onChange={(e) => onUpdatePhoto({ duotoneDark: e.target.value })}
                      className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                    />
                    <span>Тени</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                    <input
                      type="color"
                      value={settings.photo.duotoneLight}
                      onChange={(e) => onUpdatePhoto({ duotoneLight: e.target.value })}
                      className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                    />
                    <span>Света</span>
                  </label>
                </div>
              </div>
            )}
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Затемнение и зерно</h3>
            <select
              aria-label="Режим затемнения"
              value={settings.shadeMode}
              onChange={(e) => onUpdateSettings({ shadeMode: e.target.value as CoverSettings['shadeMode'] })}
              className={SELECT_CLASS}
            >
              <option value="none">Без затемнения</option>
              <option value="rounded">Мягкое по форме</option>
              <option value="direct">Прямое / по центру</option>
            </select>
            {settings.shadeMode !== 'none' && (
              <RangeSlider
                id="shade-power"
                label="Сила затемнения"
                value={settings.shadePower}
                min={10}
                max={90}
                unit="%"
                onChange={(v) => onUpdateSettings({ shadePower: v })}
              />
            )}
            <RangeSlider
              id="film-grain"
              label="Плёночное зерно"
              value={settings.grainAmount}
              min={0}
              max={60}
              unit="%"
              onChange={(v) => onUpdateSettings({ grainAmount: v })}
            />
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Текстуры и геометрия</h3>
            <select
              aria-label="Фактура изображения"
              value={settings.textureMode}
              onChange={(e) => onUpdateSettings({ textureMode: e.target.value as CoverSettings['textureMode'] })}
              className={SELECT_CLASS}
            >
              <option value="none">Без фактуры</option>
              <option value="haze">Мягкая дымка</option>
              <option value="paper">Матовая бумага</option>
              <option value="dust">Пыль и мелкие частицы</option>
              <option value="film">Плёночная фактура</option>
            </select>
            <select
              aria-label="Геометрические элементы"
              value={settings.geometryMode}
              onChange={(e) => onUpdateSettings({ geometryMode: e.target.value as CoverSettings['geometryMode'] })}
              className={SELECT_CLASS}
            >
              <option value="none">Без геометрии</option>
              <option value="circle">Тонкий круг</option>
              <option value="rings">Концентрические круги</option>
              <option value="lines">Тонкие линии</option>
              <option value="grid">Редкая сетка</option>
              <option value="cross">Минималистичный крест</option>
              <option value="arcs">Мягкие дуги</option>
              <option value="hex">Геометрия сот</option>
              <option value="waves">Волновые линии</option>
              <option value="diagonal">Диагональная композиция</option>
              <option value="orbit">Орбитальные кольца</option>
            </select>
            {settings.geometryMode !== 'none' && (
              <RangeSlider
                id="geo-opacity"
                label="Интенсивность геометрии"
                value={settings.geometryOpacity}
                min={5}
                max={70}
                unit="%"
                onChange={(v) => onUpdateSettings({ geometryOpacity: v })}
              />
            )}
            {settings.geometryMode !== 'none' && (
              <RangeSlider
                id="geo-glow"
                label="Свечение геометрии"
                value={settings.geometryGlow}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => onUpdateSettings({ geometryGlow: v })}
                hints={['Чёткий контур', 'Мягкое свечение']}
              />
            )}
          </section>

          <button type="button" onClick={() => onResetSection('effects')} className={`w-full ${BTN_SECONDARY}`}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить раздел</span>
          </button>
        </div>
      )}

      {/* TAB 3: BACKGROUND */}
      {activeTab === 'background' && (
        <div className="space-y-5">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Живые градиенты</h3>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">12 стилей</span>
            </div>
            <div
              className="grid grid-cols-2 gap-1.5"
              data-testid="cover-live-gradients-grid"
            >
              {LIVE_GRADIENT_PRESETS.map((preset) => {
                const active = liveCfg.style === preset.id;
                const label = getCoverLiveGradientLabel(preset.id);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    title={preset.hint}
                    data-testid={`cover-live-grad-${preset.id}`}
                    onClick={() =>
                      onApplyLiveGradient({
                        style: preset.id,
                        colors: [...preset.defaults],
                        softness: liveCfg.softness,
                        intensity: liveCfg.intensity,
                      })
                    }
                    className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-left transition-colors flex items-center gap-2 min-w-0 ${
                      active
                        ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/35'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:border-zinc-300 dark:hover:border-zinc-700 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80'
                    }`}
                  >
                    <canvas
                      ref={(el) => {
                        thumbCanvasRefs.current[preset.id] = el;
                      }}
                      width={56}
                      height={56}
                      aria-hidden="true"
                      className="w-7 h-7 rounded-md shrink-0 block border border-black/10 dark:border-white/10"
                    />
                    <span className="text-[11.5px] font-semibold leading-tight break-words min-w-0">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 3 Custom Color Pickers + Softness + Intensity */}
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-3 gap-2">
                {(['Цвет 1', 'Цвет 2', 'Фон'] as const).map((label, cIdx) => (
                  <label key={label} className="flex flex-col items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <input
                      type="color"
                      value={liveCfg.colors[cIdx]}
                      onChange={(e) => {
                        const nextColors = [...liveCfg.colors] as [string, string, string];
                        nextColors[cIdx] = e.target.value;
                        onApplyLiveGradient({
                          style: liveCfg.style === 'classic' ? 'soft' : liveCfg.style,
                          colors: nextColors,
                          softness: liveCfg.softness,
                          intensity: liveCfg.intensity,
                        });
                      }}
                      className="w-full h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <RangeSlider
                id="ref-softness"
                label="Плавность переходов"
                value={liveCfg.softness}
                min={20}
                max={100}
                unit="%"
                onChange={(v) =>
                  onApplyLiveGradient({
                    ...liveCfg,
                    style: liveCfg.style === 'classic' ? 'soft' : liveCfg.style,
                    softness: v,
                  })
                }
              />
              <RangeSlider
                id="ref-intensity"
                label="Интенсивность свечения"
                value={liveCfg.intensity}
                min={50}
                max={150}
                unit="%"
                onChange={(v) =>
                  onApplyLiveGradient({
                    ...liveCfg,
                    style: liveCfg.style === 'classic' ? 'soft' : liveCfg.style,
                    intensity: v,
                  })
                }
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const st = liveCfg.style === 'classic' ? 'soft' : liveCfg.style;
                    const preset = LIVE_GRADIENT_PRESETS.find((p) => p.id === st) || LIVE_GRADIENT_PRESETS[0];
                    const pick = preset.variations[Math.floor(Math.random() * preset.variations.length)];
                    onApplyLiveGradient({
                      style: st,
                      colors: [...pick],
                      softness: 55 + Math.floor(Math.random() * 40),
                      intensity: 85 + Math.floor(Math.random() * 50),
                    });
                  }}
                  className={BTN_SECONDARY}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Вариация</span>
                </button>
                <button type="button" onClick={onReturnToClassic} className={BTN_SECONDARY}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Классический</span>
                </button>
              </div>
            </div>
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Классические палитры</h3>
            <div className="grid grid-cols-3 gap-2">
              {MOOD_PRESETS.map((p) => {
                const active = settings.paletteMood === p.mood && liveCfg.style === 'classic';
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings(
                        {
                          paletteMood: p.mood,
                          gradientAmount: p.amount,
                          colorBlobAmount: p.blobs,
                          gradientPosition: p.position,
                          glowIntensity: p.glow,
                          blobSize: p.size,
                          referenceGradient: { ...settings.referenceGradient, style: 'classic' },
                        },
                        true
                      )
                    }
                    className={`p-1.5 rounded-xl border text-left transition-colors bg-zinc-50 dark:bg-zinc-900 flex flex-col gap-1.5 ${
                      active
                        ? 'border-blue-500 ring-1 ring-blue-500/30'
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <span
                      className="block w-full aspect-[1.6] rounded-lg border border-black/10 dark:border-white/10"
                      style={{ background: p.swatch }}
                    />
                    <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 leading-tight truncate">
                      {p.name}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Все настроения (8)
                </span>
                <select
                  aria-label="Настроение палитры"
                  value={settings.paletteMood}
                  onChange={(e) =>
                    onUpdateSettings(
                      {
                        paletteMood: e.target.value as CoverSettings['paletteMood'],
                        referenceGradient: { ...settings.referenceGradient, style: 'classic' },
                      },
                      true
                    )
                  }
                  className={SELECT_CLASS}
                >
                  <option value="natural">Естественные и приглушённые</option>
                  <option value="pastel">Мягкие пастельные</option>
                  <option value="cool">Холодные и туманные</option>
                  <option value="warm">Тёплые и землистые</option>
                  <option value="dark">Тёмные и глубокие</option>
                  <option value="dreamy">Мечтательные — лаванда и небо</option>
                  <option value="earth">Природные — мох, песок, камень</option>
                  <option value="vibrant">Насыщенные — ягоды и море</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Яркость палитры
                  </span>
                  <select
                    aria-label="Яркость палитры"
                    value={settings.gradientAmount}
                    onChange={(e) =>
                      onUpdateSettings({ gradientAmount: e.target.value as CoverSettings['gradientAmount'] }, true)
                    }
                    className={SELECT_CLASS}
                  >
                    <option value="less">Спокойнее</option>
                    <option value="more">Насыщеннее</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Количество пятен
                  </span>
                  <select
                    aria-label="Количество пятен"
                    value={settings.colorBlobAmount}
                    onChange={(e) =>
                      onUpdateSettings({ colorBlobAmount: e.target.value as CoverSettings['colorBlobAmount'] }, true)
                    }
                    className={SELECT_CLASS}
                  >
                    <option value="few">3–4 пятна</option>
                    <option value="many">7–10 пятен</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Расположение пятен"
                  value={settings.gradientPosition}
                  onChange={(e) =>
                    onUpdateSettings(
                      { gradientPosition: e.target.value as CoverSettings['gradientPosition'] },
                      true
                    )
                  }
                  className={SELECT_CLASS}
                >
                  <option value="random">Случайное</option>
                  <option value="corners">По углам</option>
                  <option value="diagonal">По диагонали</option>
                  <option value="center">Вокруг центра</option>
                  <option value="edges">По краям</option>
                </select>
                <select
                  aria-label="Размер пятен"
                  value={settings.blobSize}
                  onChange={(e) =>
                    onUpdateSettings({ blobSize: e.target.value as CoverSettings['blobSize'] }, true)
                  }
                  className={SELECT_CLASS}
                >
                  <option value="small">Мелкие</option>
                  <option value="medium">Средние</option>
                  <option value="large">Крупные</option>
                  <option value="mixed">Смешанные</option>
                </select>
              </div>

              <div className="space-y-1">
                <RangeSlider
                  id="classic-glow"
                  label="Свечение пятен"
                  value={settings.glowIntensity}
                  min={50}
                  max={150}
                  unit="%"
                  onChange={(v) => onUpdateSettings({ glowIntensity: v }, true)}
                />
                {selectedCover && (selectedCover.isPhoto || selectedCover.referenceGradient) && (
                  <p className="text-[11px] leading-snug text-amber-700 dark:text-amber-300/90">
                    Свечение пятен работает только с классическим градиентом
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer min-h-[28px]">
                <input
                  type="checkbox"
                  checked={settings.lockPalette}
                  onChange={(e) => onUpdateSettings({ lockPalette: e.target.checked })}
                  className="w-4 h-4 accent-blue-600"
                />
                <span>Фиксировать палитру</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer min-h-[28px]">
                <input
                  type="checkbox"
                  checked={settings.lockComposition}
                  onChange={(e) => onUpdateSettings({ lockComposition: e.target.checked })}
                  className="w-4 h-4 accent-blue-600"
                />
                <span>Фиксировать расположение пятен</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer min-h-[28px]">
                <input
                  type="checkbox"
                  checked={settings.lockVisualStyle}
                  onChange={(e) => onUpdateSettings({ lockVisualStyle: e.target.checked })}
                  className="w-4 h-4 accent-blue-600"
                />
                <span>Сохранять палитру в «+4 обложках»</span>
              </label>
            </div>

            <div className="space-y-2 pt-1">
              <button type="button" onClick={onOpenSaveFavorite} className={`w-full ${BTN_SECONDARY}`}>
                <Bookmark className="w-3.5 h-3.5" />
                <span>Сохранить градиент в избранное</span>
              </button>
              {favorites.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Избранные градиенты"
                    value={favId}
                    onChange={(e) => setFavId(e.target.value)}
                    className={`flex-1 ${SELECT_CLASS}`}
                  >
                    <option value="">Избранные ({favorites.length})</option>
                    {favorites.map((fav) => (
                      <option key={fav.id} value={fav.id}>
                        {fav.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!favId}
                    onClick={() => {
                      const found = favorites.find((f) => f.id === favId);
                      if (found) onLoadFavorite(found);
                    }}
                    className={BTN_SECONDARY}
                  >
                    Открыть
                  </button>
                  <button
                    type="button"
                    disabled={!favId}
                    aria-label="Удалить избранный градиент"
                    onClick={() => {
                      if (favId) {
                        onDeleteFavorite(favId);
                        setFavId('');
                      }
                    }}
                    className="min-h-[40px] min-w-[38px] rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-500 hover:text-rose-500 disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={isGenerating6}
                onClick={handleGenerate6Variants}
                className={`w-full ${BTN_SECONDARY}`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isGenerating6 ? 'Подбираю 6 фонов…' : 'Подобрать 6 фонов'}</span>
              </button>
              {variants6.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {variants6.map((v, idx) => (
                    <button
                      key={v.seed}
                      type="button"
                      onClick={() => {
                        setActiveSeed6(v.seed);
                        onApplyGradientSeed(v.seed);
                      }}
                      className={`p-1 rounded-xl border bg-zinc-50 dark:bg-zinc-900 transition-all ${
                        activeSeed6 === v.seed
                          ? 'border-blue-500 ring-1 ring-blue-500/40'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <img
                        src={v.dataUrl}
                        alt={`Вариант градиента ${idx + 1}`}
                        className="w-full aspect-square rounded-lg object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          <button type="button" onClick={() => onResetSection('background')} className={`w-full ${BTN_SECONDARY}`}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить раздел</span>
          </button>
        </div>
      )}

      {/* TAB 4: TEXT */}
      {activeTab === 'text' && (
        <div className="space-y-5">
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Композиция текста</h3>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'bottom', label: 'Минимализм', sub: 'Снизу' },
                { id: 'center', label: 'Центр', sub: 'CAPS' },
                { id: 'editorial', label: 'Редакция', sub: 'Сверху' },
              ].map((layout) => {
                const active = settings.layoutStyle === layout.id;
                return (
                  <button
                    key={layout.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ layoutStyle: layout.id as CoverSettings['layoutStyle'] })}
                    className={`p-2 rounded-xl border text-left transition-colors bg-zinc-50 dark:bg-zinc-900 flex flex-col gap-1.5 ${
                      active
                        ? 'border-blue-500 ring-1 ring-blue-500/30'
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div
                      className={`h-11 rounded-lg bg-gradient-to-br from-zinc-700 to-zinc-900 p-2 flex flex-col gap-1 ${
                        layout.id === 'center'
                          ? 'items-center justify-center'
                          : layout.id === 'editorial'
                            ? 'justify-start'
                            : 'justify-end'
                      }`}
                    >
                      <span
                        className={`block h-1 rounded-full bg-white/90 ${
                          layout.id === 'editorial' ? 'w-4 h-1.5' : layout.id === 'center' ? 'w-9' : 'w-8'
                        }`}
                      />
                      <span
                        className={`block h-0.5 rounded-full bg-white/55 ${
                          layout.id === 'editorial' ? 'w-10' : 'w-5'
                        }`}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 leading-tight">
                      {layout.label}
                    </span>
                    <span className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-tight -mt-1">
                      {layout.sub}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onRandomLayout} className={BTN_SECONDARY}>
                <Shuffle className="w-3.5 h-3.5" />
                <span>Случайный макет</span>
              </button>
              <button type="button" onClick={onAutoMatchFont} className={BTN_SECONDARY}>
                <Wand2 className="w-3.5 h-3.5" />
                <span>Подбор шрифта</span>
              </button>
            </div>
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Шрифт</h3>
            <select
              aria-label="Выбор шрифта"
              value={settings.fontChoice}
              onChange={(e) => onUpdateSettings({ fontChoice: e.target.value as CoverSettings['fontChoice'] })}
              className={SELECT_CLASS}
            >
              <option value="jakarta">Plus Jakarta Sans (Геометрический)</option>
              <option value="apple">SF Pro / System (Apple)</option>
              <option value="helvetica">Helvetica Neue (Швейцарский)</option>
              <option value="playfair">Playfair Display (Антиква / Serif)</option>
              <option value="oswald">Oswald (Узкий / Condensed)</option>
              <option value="mono">JetBrains Mono (Моноширинный)</option>
              {customFont && <option value="custom">Свой: {customFont.name}</option>}
            </select>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fontInputRef.current?.click()}
                className={`flex-1 ${BTN_SECONDARY}`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{customFont ? `Шрифт: ${customFont.name}` : 'Загрузить .woff2 / .ttf'}</span>
              </button>
              {customFont && (
                <button
                  type="button"
                  onClick={onRemoveCustomFont}
                  aria-label="Удалить загруженный шрифт"
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-500 hover:text-rose-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            <input
              ref={fontInputRef}
              type="file"
              accept=".woff2,.woff,.ttf,.otf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadCustomFont(f);
                e.target.value = '';
              }}
            />

            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'left', label: 'Слева', icon: AlignLeft },
                { id: 'center', label: 'По центру', icon: AlignCenter },
                { id: 'right', label: 'Справа', icon: AlignRight },
              ].map((al) => {
                const Icon = al.icon;
                const active = settings.textAlignChoice === al.id;
                return (
                  <button
                    key={al.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ textAlignChoice: al.id as CoverSettings['textAlignChoice'] })}
                    className={`min-h-[36px] px-2 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                      active
                        ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{al.label}</span>
                  </button>
                );
              })}
            </div>

            <RangeSlider
              id="txt-scale"
              label="Размер заголовка"
              value={settings.fontScale}
              min={60}
              max={140}
              unit="%"
              onChange={(v) => onUpdateSettings({ fontScale: v })}
            />
            <RangeSlider
              id="txt-first"
              label="Акцент первой строки"
              value={settings.firstLineScale}
              min={70}
              max={150}
              unit="%"
              onChange={(v) => onUpdateSettings({ firstLineScale: v })}
            />
            <RangeSlider
              id="txt-sub"
              label="Размер подзаголовка"
              value={settings.subtitleScale}
              min={60}
              max={140}
              unit="%"
              onChange={(v) => onUpdateSettings({ subtitleScale: v })}
            />
            <RangeSlider
              id="txt-track"
              label="Межбуквенный интервал"
              value={settings.letterSpacing}
              min={-2}
              max={18}
              unit="px"
              onChange={(v) => onUpdateSettings({ letterSpacing: v })}
            />
            <RangeSlider
              id="txt-lead"
              label="Межстрочный интервал"
              value={settings.lineSpacing}
              min={75}
              max={150}
              unit="%"
              onChange={(v) => onUpdateSettings({ lineSpacing: v })}
            />
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Цвет и читаемость</h3>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { id: 'auto', label: 'Авто' },
                { id: 'white', label: 'Белый' },
                { id: 'black', label: 'Чёрный' },
                { id: 'custom', label: 'Свой' },
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateSettings({ textColorMode: mode.id as CoverSettings['textColorMode'] })}
                  className={`min-h-[36px] px-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                    settings.textColorMode === mode.id
                      ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            {settings.textColorMode === 'custom' && (
              <label className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Пользовательский цвет текста</span>
                <input
                  type="color"
                  value={settings.customTextColor}
                  onChange={(e) => onUpdateSettings({ customTextColor: e.target.value })}
                  className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer"
                />
              </label>
            )}
            <RangeSlider
              id="txt-alpha"
              label="Непрозрачность текста"
              value={settings.textAlpha}
              min={40}
              max={100}
              unit="%"
              onChange={(v) => onUpdateSettings({ textAlpha: v })}
            />
            <RangeSlider
              id="txt-shadow"
              label="Тень под текстом"
              value={settings.textShadow}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdateSettings({ textShadow: v })}
            />
            <RangeSlider
              id="txt-stroke"
              label="Обводка контура"
              value={settings.textStroke}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdateSettings({ textStroke: v })}
            />
          </section>

          <button type="button" onClick={() => onResetSection('text')} className={`w-full ${BTN_SECONDARY}`}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить раздел</span>
          </button>
        </div>
      )}

      {/* TAB 5: EXPORT */}
      {activeTab === 'export' && (
        <div className="space-y-5">
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Параметры экспорта</h3>
            <div className="space-y-2">
              <label htmlFor="export-res" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Нативное разрешение (векторный рендер текста)
              </label>
              <select
                id="export-res"
                value={exportOptions.resolution}
                onChange={(e) => onChangeExportOptions({ resolution: Number(e.target.value) })}
                className={SELECT_CLASS}
              >
                <option value={1000}>1000 px (быстрый)</option>
                <option value={2000}>2000 px (оптимально для стриминга)</option>
                <option value={3000}>3000 px (максимальная чёткость)</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['png', 'jpeg', 'webp'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onChangeExportOptions({ format: fmt })}
                  className={`min-h-[38px] rounded-xl border text-xs font-semibold uppercase transition-colors ${
                    exportOptions.format === fmt
                      ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
            {exportOptions.format !== 'png' && (
              <RangeSlider
                id="export-quality"
                label="Качество сжатия"
                value={exportOptions.quality}
                min={60}
                max={100}
                unit="%"
                onChange={(v) => onChangeExportOptions({ quality: v })}
              />
            )}
            <button
              type="button"
              disabled={!items.length || isZipping}
              onClick={onDownloadZip}
              className="w-full min-h-[46px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
            >
              <Download className="w-4 h-4" />
              <span>{isZipping ? 'Собираю ZIP…' : `Скачать все ZIP (${items.length})`}</span>
            </button>
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Пресеты настроек</h3>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onSavePresetLocal} className={BTN_SECONDARY}>
                <Save className="w-3.5 h-3.5" />
                <span>Сохранить пресет</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !showPresetCode;
                  setShowPresetCode(next);
                  if (next) setPresetCodeValue(encodePresetCode(settings));
                }}
                className={BTN_SECONDARY}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Код пресета</span>
              </button>
            </div>
            {showPresetCode && (
              <div className="space-y-2 pt-1">
                <textarea
                  value={presetCodeValue}
                  onChange={(e) => setPresetCodeValue(e.target.value)}
                  placeholder="Вставьте Base64-код пресета…"
                  aria-label="Код пресета"
                  className="w-full h-20 p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 font-mono text-[11px] text-blue-700 dark:text-blue-300 resize-none focus:outline-none focus:border-blue-500"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="min-h-[38px] px-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Готово' : 'Копия'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyPresetCode(presetCodeValue)}
                    className={BTN_SECONDARY}
                  >
                    Применить
                  </button>
                  <button type="button" onClick={onRequestResetAll} className={BTN_SECONDARY}>
                    Сброс
                  </button>
                </div>
              </div>
            )}
          </section>

          <hr className="border-zinc-200 dark:border-zinc-800" />

          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Резервная копия проекта</h3>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onExportJson} className={BTN_SECONDARY}>
                <FolderDown className="w-3.5 h-3.5" />
                <span>Скачать копию (.json)</span>
              </button>
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className={BTN_SECONDARY}
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Загрузить</span>
              </button>
            </div>
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportJson(f);
                e.target.value = '';
              }}
            />
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {autosaveLabel}. Формат файла резервной копии — .json (совместимо с прошлыми версиями).
            </p>
          </section>

          {!isStandaloneOrAndroidApp() && (
            <>
              <hr className="border-zinc-200 dark:border-zinc-800" />

              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Установка приложения</h3>
                <PwaInstallButton />
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Сохраните резервную копию проекта (.json) для переноса между устройствами.
                </p>
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}

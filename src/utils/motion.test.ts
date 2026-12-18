import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readSource = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8');

const css = readSource('../index.css');
const app = readSource('../App.tsx');
const coverSidebar = readSource('../components/CoverSidebar.tsx');
const iconEditor = readSource('../components/IconEditor.tsx');
const dockEditor = readSource('../components/DockEditor.tsx');
const mobileBottomSheet = readSource('../components/MobileBottomSheet.tsx');
const cutoutModal = readSource('../components/CutoutModal.tsx');
const mainActivity = readSource('../../android/app/src/main/java/com/coverstudio/offline/MainActivity.kt');
const androidManifest = readSource('../../android/app/src/main/AndroidManifest.xml');

test('fixed header height is measured after hydration before the first workspace paint', () => {
  assert.match(app, /useLayoutEffect\(\(\) => \{\s*const el = headerRef\.current;/);
  assert.match(app, /getBoundingClientRect\(\)/);
  assert.match(app, /\}, \[isHydrating, studioMode\]\);/);
  assert.ok(app.indexOf('if (isHydrating) {') < app.indexOf('ref={headerRef}'));
  assert.match(css, /\.cs-main-workspace\s*\{\s*padding-top:\s*calc\(var\(--cs-header-h/);
});

test('cover, icon and dock status rows share one aligned metadata layout', () => {
  assert.match(app, /className="cs-workspace-meta"/);
  assert.match(iconEditor, /className="cs-workspace-meta"/);
  assert.match(dockEditor, /className="cs-workspace-meta"/);
  assert.match(css, /\.cs-workspace-meta\s*\{[\s\S]*?min-height:\s*38px;[\s\S]*?padding:\s*0 2px;/);
  assert.match(css, /\.cs-workspace-meta-content\s*\{[\s\S]*?white-space:\s*nowrap;[\s\S]*?font-size:\s*12px;/);
  assert.doesNotMatch(app, /cs-gallery-meta/);
});

test('workspace transitions use opacity only on editor roots', () => {
  assert.match(css, /@keyframes cs-studio-mode-enter\s*\{\s*from\s*\{\s*opacity:\s*0;/);
  assert.match(css, /\.cs-studio-mode-enter\s*\{[\s\S]*?animation:\s*cs-studio-mode-enter/);
  assert.match(app, /studioMode === 'icons' \? 'cs-studio-mode-enter' : 'hidden'/);
  assert.match(app, /studioMode === 'dock' \? 'cs-studio-mode-enter' : 'hidden'/);
  assert.match(app, /studioMode === 'covers' \? 'cs-studio-mode-enter flex/);
});

test('editor instances are mounted progressively after their chunks load during idle time', () => {
  assert.match(app, /Preload and mount each editor progressively while the main thread is idle[\s\S]*?scheduleIdle\(\(\) => \{/);
  assert.match(app, /loadIconEditor\(\)[\s\S]*?setVisitedModes\(\(prev\) => \(prev\.icons \? prev : \{ \.\.\.prev, icons: true \}\)\)/);
  assert.match(app, /loadDockEditor\(\)[\s\S]*?setVisitedModes\(\(prev\) => \(prev\.dock \? prev : \{ \.\.\.prev, dock: true \}\)\)/);
  assert.match(app, /if \(!cancelled\) \{\s*setVisitedModes/);
});

test('settings panel motion is keyed to tab changes, not slider updates', () => {
  assert.match(coverSidebar, /activeTab === 'effects' && \(\s*<div key=\{activeTab\} className="cs-panel-enter/);
  assert.match(coverSidebar, /activeTab === 'background' && \(\s*<div key=\{activeTab\} className="cs-panel-enter/);
  assert.match(coverSidebar, /activeTab === 'text' && \(\s*<div key=\{activeTab\} className="cs-panel-enter/);
  assert.match(coverSidebar, /activeTab === 'export' && \(\s*<div key=\{activeTab\} className="cs-panel-enter/);
  assert.match(iconEditor, /renderPanelContent = \(tab: IconTabId\) => \(\s*<div key=\{tab\} className="cs-panel-enter/);
  assert.match(dockEditor, /renderPanelContent = \(tab: DockTabId\) => \(\s*<div key=\{tab\} className="cs-panel-enter/);
});

test('all added motion respects reduced-motion preference', () => {
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)/);
  const reducedMotionBlock = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reducedMotionBlock, /\.cs-studio-mode-enter/);
  assert.match(reducedMotionBlock, /\.cs-panel-enter/);
});


test('tab and mobile navigation activation have perceptible one-shot motion', () => {
  assert.match(css, /@keyframes cs-tab-select/);
  assert.match(css, /button\[role="tab"\]\[aria-selected="true"\]\s*\{\s*animation:\s*cs-tab-select/);
  assert.match(css, /\.cs-mobile-nav-item\[aria-expanded="true"\]\s*\{\s*animation:\s*cs-mobile-nav-select/);
  // Covers wraps its navigation icon in a span; the shared descendant selector must reach it.
  assert.match(css, /\.cs-mobile-nav-item\[aria-expanded="true"\]\s+svg\s*\{\s*animation:\s*cs-icon-select/);
  const reducedMotionBlock = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reducedMotionBlock, /\.cs-mobile-nav-item\[aria-expanded="true"\]\s+svg/);
  assert.match(css, /@keyframes cs-icon-select/);
});

test('workspace, panel and dialog motion use strengthened durations without moving fixed roots', () => {
  assert.match(css, /cs-studio-mode-enter 110ms/);
  assert.match(css, /cs-panel-enter 230ms/);
  assert.match(css, /--cs-dur-panel: 280ms/);
  assert.match(css, /translate3d\(0, 18px, 0\) scale\(0\.965\)/);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)/);
});


test('mobile sheets unmount heavy surfaces immediately and avoid large-layer close animation', () => {
  assert.match(mobileBottomSheet, /if \(!open\) return null/);
  assert.match(mobileBottomSheet, /\{children\}/);
  assert.doesNotMatch(mobileBottomSheet, /useRef|keepContentMounted|willChange|backdrop-filter|translate3d|opacity:/);
  assert.doesNotMatch(mobileBottomSheet, /shadow-2xl|isolation: 'isolate'/);
  assert.match(app, /effectiveSettingsById = useMemo/);
  assert.match(app, /pinnedCoverSettings = useMemo/);
  assert.match(app, /settings=\{pinnedCoverSettings \?\? DEFAULT_COVER_SETTINGS\}/);
  assert.match(iconEditor, /<MobileBottomSheet/);
  assert.match(dockEditor, /<MobileBottomSheet/);
  assert.match(mobileBottomSheet, /cs-mobile-sheet-preview/);
  assert.match(mobileBottomSheet, /cs-mobile-sheet-scrim/);
  assert.match(css, /\.cs-mobile-nav-item\s*\{[\s\S]*?box-shadow var\(--cs-dur-ui\)/);
});


test('mobile cover preview caption stays above the settings sheet without overlap', () => {
  assert.doesNotMatch(mobileBottomSheet, /marginTop:\s*-24/);
  assert.match(mobileBottomSheet, /cs-mobile-sheet-preview/);
  assert.match(mobileBottomSheet, /\{pinnedPreview\}/);
  assert.match(app, /bottomOffset="0px"/);
  assert.match(mobileBottomSheet, /pb-\[calc\(96px\+env\(safe-area-inset-bottom\)\)\]/);
});

test('mobile settings sheet preserves the same floating dock capsule while open', () => {
  assert.doesNotMatch(mobileBottomSheet, /bottomNavigation|cs-mobile-sheet-footer/);
  assert.doesNotMatch(app, /bottomNavigation=\{/);
  assert.match(app, /bottomOffset="0px"/);
  assert.match(app, /studioMode === 'covers' && \([\s\S]*?renderMobileBottomNav\(\)/);
  assert.match(iconEditor, /bottomOffset="0px"/);
  assert.match(dockEditor, /bottomOffset="0px"/);
  assert.doesNotMatch(css, /cs-mobile-sheet-dock|cs-mobile-sheet-footer/);
  assert.match(css, /\.cs-mobile-tools-dock\s*\{[\s\S]*?border-radius:\s*999px\s*!important/);
  assert.match(css, /\.cs-mobile-tools-dock \.cs-mobile-nav-item\[aria-expanded="true"\]/);
});

test('shared mobile dock adds a static low-cost fade without backdrop blur', () => {
  assert.match(css, /\.cs-mobile-tools-dock\s*\{[\s\S]*?isolation:\s*isolate/);
  assert.match(css, /\.cs-mobile-tools-dock::before\s*\{[\s\S]*?position:\s*fixed/);
  assert.match(css, /\.cs-mobile-tools-dock::before\s*\{[\s\S]*?pointer-events:\s*none/);
  assert.match(css, /\.cs-mobile-tools-dock::before\s*\{[\s\S]*?background:\s*linear-gradient/);
  assert.doesNotMatch(css.slice(css.lastIndexOf('Low-cost fade behind the shared floating mobile dock')), /backdrop-filter/);
});


test('empty cover settings sheet uses a viewport-wide scrim behind the header', () => {
  assert.match(mobileBottomSheet, /const useViewportScrim = !hasPreview && !splitBelowPinned/);
  assert.match(mobileBottomSheet, /useViewportScrim \? '0px' : topOffset/);
  assert.match(mobileBottomSheet, /cs-mobile-sheet-scrim absolute inset-0 z-0/);
  assert.match(mobileBottomSheet, /useViewportScrim \? 'relative z-10 mt-auto' : ''/);
  assert.match(mobileBottomSheet, /cs-mobile-sheet-fullscreen/);
  assert.match(app, /cs-app-header fixed top-0 left-0 right-0 z-\[60\]/);
  assert.match(css, /\.cs-mobile-sheet-shell\s*\{[\s\S]*?isolation:\s*isolate/);
});

test('all studio pinned stages share measured header and centralized height tokens', () => {
  assert.match(app, /setProperty\('--cs-header-bottom'/);
  assert.match(iconEditor, /max-lg:top-\[var\(--cs-header-bottom,124px\)\]/);
  assert.match(iconEditor, /var\(--cs-mobile-icon-stage-height\)/);
  assert.match(iconEditor, /var\(--cs-mobile-stage-sheet-gap\)/);
  assert.match(dockEditor, /max-lg:top-\[var\(--cs-header-bottom,124px\)\]/);
  assert.match(dockEditor, /var\(--cs-mobile-dock-stage-height\)/);
  assert.match(dockEditor, /var\(--cs-mobile-stage-sheet-gap\)/);
  assert.match(css, /--cs-mobile-icon-stage-height:\s*clamp/);
  assert.match(css, /--cs-mobile-dock-stage-height:\s*clamp/);
});
test('Cover Studio Android build has no online AI bridge or network permission', () => {
  assert.doesNotMatch(cutoutModal, /AndroidAI|__csAi|BGNinja|облачная модель|Для обработки потребуется интернет/i);
  assert.doesNotMatch(mainActivity, /AiBridge|AndroidAI|bgninja|HttpURLConnection|java\.net\.URL/i);
  assert.match(mainActivity, /webView\.settings\.blockNetworkLoads = true/);
  assert.match(androidManifest, /android\.permission\.INTERNET" tools:node="remove"/);
  assert.doesNotMatch(androidManifest, /<uses-permission android:name="android\.permission\.INTERNET"\s*\/>/);
});

test('mobile sheet surface styles do not leak onto nested settings sections', () => {
  assert.match(css, /\.cs-mobile-sheet-shell > section\s*\{/);
  assert.doesNotMatch(css, /\.cs-mobile-sheet-shell section\s*\{/);
  assert.doesNotMatch(css, /\.dark \.cs-mobile-sheet-shell section\s*\{/);
});


test('all studio mobile docks use icon-only inactive items and a labeled selected pill', () => {
  assert.match(css, /\.cs-mobile-tools-dock\s*\{[\s\S]*?display:\s*flex\s*!important/);
  assert.match(css, /\.cs-mobile-tools-dock \.cs-mobile-nav-item > span:last-child\s*\{[\s\S]*?display:\s*none/);
  assert.match(css, /\.cs-mobile-tools-dock \.cs-mobile-nav-item\[aria-expanded="true"\]\s*\{[\s\S]*?background:\s*var\(--cs-accent-soft\)/);
  assert.match(css, /\.cs-mobile-tools-dock \.cs-mobile-nav-item\[aria-expanded="true"\] > span:last-child\s*\{[\s\S]*?display:\s*inline-block/);
  assert.match(app, /cs-cover-add-action fixed right-\[calc\(12px\+env\(safe-area-inset-right\)\)\]/);
  assert.match(iconEditor, /aria-expanded=\{batchBackgroundOpen\}/);
  assert.match(iconEditor, /aria-label="Открыть режим улучшения"/);
  assert.match(dockEditor, /aria-expanded=\{active\}/);
  assert.match(app, /aria-expanded=\{active\}/);
});

test('each studio retains its original mobile navigation button collection', () => {
  assert.match(app, /COVER_SIDEBAR_TABS\.slice\(0, 2\)/);
  assert.match(app, /COVER_SIDEBAR_TABS\.slice\(2\)/);
  assert.match(iconEditor, /ICON_TABS\.map\(\(t\) =>/);
  assert.match(dockEditor, /DOCK_TABS\.map\(\(t\) =>/);
});


test('Icon workspace metadata and preview backdrop controls occupy separate mobile rows', () => {
  assert.match(iconEditor, /cs-icon-workspace-info/);
  assert.match(iconEditor, /cs-icon-backdrop-controls/);
  assert.match(iconEditor, /cs-icon-backdrop-track/);
  assert.match(css, /@media \(max-width: 639px\)\s*\{[\s\S]*?\.cs-workspace-meta:has\(\.cs-icon-backdrop-controls\)[\s\S]*?flex-direction:\s*column/);
  assert.match(css, /\.cs-icon-backdrop-track\s*\{[\s\S]*?grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(iconEditor, /doc\.name\?\.trim\(\)\s*\?/);
});

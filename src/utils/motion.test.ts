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

test('workspace transitions use opacity only on editor roots', () => {
  assert.match(css, /@keyframes cs-studio-mode-enter\s*\{\s*from\s*\{\s*opacity:\s*0;/);
  assert.match(css, /\.cs-studio-mode-enter\s*\{[\s\S]*?animation:\s*cs-studio-mode-enter/);
  assert.match(app, /studioMode === 'icons' \? 'cs-studio-mode-enter' : 'hidden'/);
  assert.match(app, /studioMode === 'dock' \? 'cs-studio-mode-enter' : 'hidden'/);
  assert.match(app, /studioMode === 'covers' \? 'cs-studio-mode-enter flex/);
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
  assert.match(css, /@keyframes cs-icon-select/);
});

test('workspace, panel and dialog motion use strengthened durations without moving fixed roots', () => {
  assert.match(css, /cs-studio-mode-enter 250ms/);
  assert.match(css, /cs-panel-enter 230ms/);
  assert.match(css, /--cs-dur-panel: 280ms/);
  assert.match(css, /translate3d\(0, 18px, 0\) scale\(0\.965\)/);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)/);
});


test('mobile sheets avoid full-shell opacity compositing on close across all editor modes', () => {
  const shellStyle = mobileBottomSheet
    .split('className={`cs-mobile-sheet-shell')[1]
    ?.split('role="dialog"')[0] ?? '';
  assert.match(shellStyle, /visibility: open \? 'visible' : 'hidden'/);
  assert.doesNotMatch(shellStyle, /opacity:/);
  assert.doesNotMatch(shellStyle, /willChange:/);
  assert.match(app, /<MobileBottomSheet/);
  assert.match(iconEditor, /<MobileBottomSheet/);
  assert.match(dockEditor, /<MobileBottomSheet/);
  assert.match(mobileBottomSheet, /transition: `visibility 0s linear/);
  assert.match(mobileBottomSheet, /cs-mobile-sheet-preview/);
  assert.match(mobileBottomSheet, /cs-mobile-sheet-scrim/);
  assert.match(mobileBottomSheet, /opacity: open \? 1 : 0/);
  assert.match(mobileBottomSheet, /translate3d\(0, 14px, 0\)/);
  assert.doesNotMatch(mobileBottomSheet, /willChange: keepContentMounted \? 'opacity'/);
  assert.match(css, /\.cs-mobile-nav-item\s*\{[\s\S]*?box-shadow var\(--cs-dur-ui\)/);
});

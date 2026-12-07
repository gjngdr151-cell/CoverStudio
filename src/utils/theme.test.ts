import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectSystemDarkTheme,
  getThemeButtonMeta,
  nextThemePreference,
  parseThemePreference,
  resolveIsDarkTheme,
  syncAndroidThemeBridge,
} from './theme';

test('parseThemePreference defaults unknown or empty values to system', () => {
  assert.equal(parseThemePreference(null), 'system');
  assert.equal(parseThemePreference(undefined), 'system');
  assert.equal(parseThemePreference(''), 'system');
  assert.equal(parseThemePreference('auto'), 'system');
  assert.equal(parseThemePreference('system'), 'system');
  assert.equal(parseThemePreference('light'), 'light');
  assert.equal(parseThemePreference('dark'), 'dark');
});

test('resolveIsDarkTheme follows system when preference is system and respects manual overrides', () => {
  assert.equal(resolveIsDarkTheme('system', false), false);
  assert.equal(resolveIsDarkTheme('system', true), true);
  assert.equal(resolveIsDarkTheme('light', true), false);
  assert.equal(resolveIsDarkTheme('light', false), false);
  assert.equal(resolveIsDarkTheme('dark', false), true);
  assert.equal(resolveIsDarkTheme('dark', true), true);
});

test('nextThemePreference switches immediately from system and returns to system on second tap', () => {
  // System is dark: system -> light -> system
  assert.equal(nextThemePreference('system', true), 'light');
  assert.equal(nextThemePreference('light', true), 'system');
  // Manual matches system (e.g. OS switched to match user override): jumps to opposite
  assert.equal(nextThemePreference('dark', true), 'light');

  // System is light: system -> dark -> system
  assert.equal(nextThemePreference('system', false), 'dark');
  assert.equal(nextThemePreference('dark', false), 'system');
  assert.equal(nextThemePreference('light', false), 'dark');
});

test('detectSystemDarkTheme prefers AndroidTheme.isSystemDark when available, else falls back to matchMedia', () => {
  // Native bridge says light even if matchMedia says dark
  assert.equal(
    detectSystemDarkTheme({
      androidBridge: { isSystemDark: () => false },
      matchMedia: () => ({ matches: true }),
    }),
    false
  );
  // Native bridge says dark even if matchMedia says light
  assert.equal(
    detectSystemDarkTheme({
      androidBridge: { isSystemDark: () => true },
      matchMedia: () => ({ matches: false }),
    }),
    true
  );
  // No bridge -> matchMedia controls
  assert.equal(
    detectSystemDarkTheme({
      matchMedia: () => ({ matches: true }),
    }),
    true
  );
  assert.equal(
    detectSystemDarkTheme({
      matchMedia: () => ({ matches: false }),
    }),
    false
  );
  // Bridge throws -> gracefully falls back to matchMedia
  assert.equal(
    detectSystemDarkTheme({
      androidBridge: {
        isSystemDark: () => {
          throw new Error('bridge error');
        },
      },
      matchMedia: () => ({ matches: true }),
    }),
    true
  );
});

test('syncAndroidThemeBridge prefers setThemeMode and falls back to legacy setDark', () => {
  const calls: string[] = [];
  syncAndroidThemeBridge('system', true, {
    androidBridge: {
      setThemeMode: (mode, dark) => calls.push(`mode:${mode}:${dark}`),
      setDark: (dark) => calls.push(`dark:${dark}`),
    },
  });
  assert.deepEqual(calls, ['mode:system:true']);

  const legacyCalls: boolean[] = [];
  syncAndroidThemeBridge('light', false, {
    androidBridge: {
      setDark: (dark) => legacyCalls.push(dark),
    },
  });
  assert.deepEqual(legacyCalls, [false]);
});

test('getThemeButtonMeta provides clear Russian labels for all modes', () => {
  assert.equal(getThemeButtonMeta('system', true).label, 'Авто');
  assert.match(getThemeButtonMeta('system', true).ariaLabel, /системная.*тёмная/i);
  assert.equal(getThemeButtonMeta('system', false).label, 'Авто');
  assert.match(getThemeButtonMeta('system', false).ariaLabel, /системная.*светлая/i);
  assert.equal(getThemeButtonMeta('light', false).label, 'Светлая');
  assert.equal(getThemeButtonMeta('dark', true).label, 'Тёмная');
});

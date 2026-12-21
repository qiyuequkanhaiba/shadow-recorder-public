import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  isFloatingToolbarEnabled,
  isSystemNotificationsEnabled,
  nextToolbarPreferenceEffect,
  shouldOpenMainWindowOnShortcutStop,
} from '../src-electron/desktop-preferences';
import {
  mainWindowBackgroundFor,
  nativeThemeSourceFor,
  parseUiThemeRequest,
} from '../src-electron/window-theme';
import { nextThemeMode } from '../src-react/lib/theme';

function testParseUiThemeRequest(): void {
  assert.deepEqual(parseUiThemeRequest('dark'), { theme: 'dark', mode: 'dark' });
  assert.deepEqual(parseUiThemeRequest('light'), { theme: 'light', mode: 'light' });
  assert.deepEqual(parseUiThemeRequest({ theme: 'dark', mode: 'system' }), {
    theme: 'dark',
    mode: 'system',
  });
  assert.deepEqual(parseUiThemeRequest({ theme: 'light' }), { theme: 'light', mode: 'light' });
  assert.equal(parseUiThemeRequest('system'), null);
  assert.equal(parseUiThemeRequest({ theme: 'blue', mode: 'dark' }), null);
  assert.equal(parseUiThemeRequest(null), null);
}

function testNativeThemeSourceFollowsExplicitThemeAndSystemMode(): void {
  assert.equal(nativeThemeSourceFor({ theme: 'dark', mode: 'dark' }), 'dark');
  assert.equal(nativeThemeSourceFor({ theme: 'light', mode: 'light' }), 'light');
  assert.equal(nativeThemeSourceFor({ theme: 'dark', mode: 'system' }), 'system');
  assert.equal(nativeThemeSourceFor({ theme: 'light', mode: 'system' }), 'system');
  assert.equal(mainWindowBackgroundFor('dark'), '#020617');
  assert.equal(mainWindowBackgroundFor('light'), '#f4f6f9');
}

function testMainWindowChromeFollowsRendererTheme(): void {
  const mainSource = readFileSync(join(__dirname, '../src-electron/main.ts'), 'utf8');
  const themeSource = readFileSync(join(__dirname, '../src-react/lib/theme.ts'), 'utf8');
  const themeInit = readFileSync(join(__dirname, '../public/theme-init.js'), 'utf8');

  assert.match(mainSource, /let nativeThemeSynced = false;/);
  assert.match(mainSource, /nativeTheme\.themeSource = nativeThemeSourceFor\(request\)/);
  assert.match(mainSource, /window\.setBackgroundColor\(mainWindowBackgroundFor\(request\.theme\)\)/);
  assert.match(mainSource, /if \(process\.platform !== 'win32'\)/);
  assert.match(mainSource, /Menu\.setApplicationMenu\(menu\)/);
  assert.match(mainSource, /if \(nativeThemeSynced\) \{[\s\S]*nativeTheme\.themeSource = nativeThemeSourceFor\(uiThemeRequest\);/);
  assert.match(themeSource, /setUiTheme\?\.\(\{ theme: resolved, mode \}\)/);
  assert.match(themeInit, /setUiTheme\(\{ theme: resolved, mode: mode \}\)/);
  assert.match(mainSource, /document\.documentElement\.style\.colorScheme='only light'/);
}

function testSecondLaunchReusesTheRunningInstance(): void {
  const mainSource = readFileSync(join(__dirname, '../src-electron/main.ts'), 'utf8');
  assert.match(mainSource, /const hasSingleInstanceLock = app\.requestSingleInstanceLock\(\);/);
  assert.match(mainSource, /app\.on\('second-instance'/);
  assert.match(mainSource, /focusRunningInstance\(\)/);
  assert.match(mainSource, /if \(!hasSingleInstanceLock\) \{\s*\/\/[\s\S]*app\.quit\(\);\s*\} else \{/);
  assert.doesNotMatch(mainSource, /app\.exit\(/);
  const closedHandler = mainSource.slice(
    mainSource.indexOf("app.on('window-all-closed'"),
    mainSource.indexOf("app.on('before-quit'"),
  );
  assert.doesNotMatch(closedHandler, /app\.quit\(\)/);
  assert.match(
    mainSource,
    /function focusRunningInstance\(\): void \{[\s\S]*showFloatingToolbar\(\);[\s\S]*recorderService\?\.isRecording\(\)[\s\S]*showMainWindow\(\);/,
  );
  assert.match(mainSource, /app\.whenReady\(\)\.then\(\(\) => \{\s*registerMediaProtocol\(\);/);
}

function withSystemTheme(theme: 'light' | 'dark', run: () => void): void {
  const previous = globalThis.window;
  globalThis.window = {
    matchMedia: (query: string) => ({ matches: theme === 'light' && query.includes('light') }),
  } as unknown as Window & typeof globalThis.window;
  try {
    run();
  } finally {
    globalThis.window = previous;
  }
}

function testLightThemeReachesDarkInOneClick(): void {
  withSystemTheme('light', () => {
    assert.equal(nextThemeMode('light'), 'dark');
    assert.equal(nextThemeMode('system'), 'dark');
  });
  withSystemTheme('dark', () => {
    assert.equal(nextThemeMode('light'), 'system');
    assert.equal(nextThemeMode('dark'), 'light');
    assert.equal(nextThemeMode('system'), 'light');
  });
}

function testDesktopPreferencesDefaultOn(): void {
  assert.equal(isFloatingToolbarEnabled(undefined), true);
  assert.equal(isFloatingToolbarEnabled({}), true);
  assert.equal(isFloatingToolbarEnabled({ floatingToolbarEnabled: false }), false);
  assert.equal(isSystemNotificationsEnabled(undefined), true);
  assert.equal(isSystemNotificationsEnabled({ systemNotificationsEnabled: false }), false);
  assert.equal(shouldOpenMainWindowOnShortcutStop(undefined), false);
  assert.equal(shouldOpenMainWindowOnShortcutStop({}), false);
  assert.equal(shouldOpenMainWindowOnShortcutStop({ openMainWindowOnShortcutStop: true }), true);
  assert.equal(nextToolbarPreferenceEffect(null, true), 'show');
  assert.equal(nextToolbarPreferenceEffect(null, false), 'hide');
  assert.equal(nextToolbarPreferenceEffect(true, true), 'unchanged');
  assert.equal(nextToolbarPreferenceEffect(false, true), 'show');
  assert.equal(nextToolbarPreferenceEffect(true, false), 'hide');

  const nativeSource = readFileSync(join(__dirname, '../src-electron/native-binding.ts'), 'utf8');
  const setConfig = nativeSource.slice(nativeSource.indexOf('export function setRecorderConfig'));
  assert.doesNotMatch(setConfig.slice(0, 2500), /floatingToolbarEnabled|systemNotificationsEnabled|openMainWindowOnShortcutStop/);
  const mainSource = readFileSync(join(__dirname, '../src-electron/main.ts'), 'utf8');
  assert.match(mainSource, /showFloatingToolbar\('user'\)/);
  assert.match(mainSource, /hideWindowToTray: \(\) => \{[\s\S]*showFloatingToolbar\('user'\);[\s\S]*disposeMainWindow\(\);/);
  const shortcutSource = readFileSync(
    join(__dirname, '../src-electron/modules/reqcase-shadow-recorder/ipc-shortcuts.ts'),
    'utf8',
  );
  assert.match(shortcutSource, /shouldOpenMainWindowOnShortcutStop\(options\.getRuntimeConfig\(\)\)[\s\S]*options\.showMainWindow\(\)/);
  assert.match(mainSource, /syncFloatingToolbarPreference/);
}

function run(): void {
  testParseUiThemeRequest();
  testNativeThemeSourceFollowsExplicitThemeAndSystemMode();
  testMainWindowChromeFollowsRendererTheme();
  testSecondLaunchReusesTheRunningInstance();
  testLightThemeReachesDarkInOneClick();
  testDesktopPreferencesDefaultOn();
  console.log('[window-theme-test] PASS');
}

run();

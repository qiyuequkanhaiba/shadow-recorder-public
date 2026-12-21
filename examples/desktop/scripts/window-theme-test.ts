import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  mainWindowBackgroundFor,
  nativeThemeSourceFor,
  parseUiThemeRequest,
} from '../src-electron/window-theme';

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

function run(): void {
  testParseUiThemeRequest();
  testNativeThemeSourceFollowsExplicitThemeAndSystemMode();
  testMainWindowChromeFollowsRendererTheme();
  console.log('[window-theme-test] PASS');
}

run();

export type ResolvedUiTheme = 'dark' | 'light';
export type UiThemeMode = ResolvedUiTheme | 'system';

export type UiThemeRequest = {
  theme: ResolvedUiTheme;
  mode: UiThemeMode;
};

const MAIN_WINDOW_BACKGROUND: Record<ResolvedUiTheme, string> = {
  // Same color the main BrowserWindow is created with, so a later dark
  // switch does not leave the light page background in the native frame.
  dark: '#020617',
  // tokens.css --bg-app for the light theme.
  light: '#f4f6f9',
};

export function parseUiThemeRequest(input: unknown): UiThemeRequest | null {
  if (input === 'dark' || input === 'light') {
    return { theme: input, mode: input };
  }
  if (!input || typeof input !== 'object') {
    return null;
  }
  const record = input as { theme?: unknown; mode?: unknown };
  if (record.theme !== 'dark' && record.theme !== 'light') {
    return null;
  }
  const mode: UiThemeMode = record.mode === 'system' || record.mode === 'dark' || record.mode === 'light'
    ? record.mode
    : record.theme;
  return { theme: record.theme, mode };
}

/**
 * Explicit light/dark drives the native window chrome. System mode leaves
 * that chrome on the OS theme, which already matches the resolved page theme.
 * A string theme without a mode is an explicit choice, not system.
 */
export function nativeThemeSourceFor(request: UiThemeRequest): UiThemeMode {
  return request.mode === 'system' ? 'system' : request.theme;
}

export function mainWindowBackgroundFor(theme: ResolvedUiTheme): string {
  return MAIN_WINDOW_BACKGROUND[theme];
}

export type DesktopPreferenceConfig = {
  floatingToolbarEnabled?: boolean;
  systemNotificationsEnabled?: boolean;
  openMainWindowOnShortcutStop?: boolean;
};

export type ToolbarPreferenceEffect = 'show' | 'hide' | 'unchanged';

let floatingToolbarEnabled = true;
let systemNotificationsEnabled = true;
let openMainWindowOnShortcutStop = false;
let toolbarSessionVisible = false;
let toolbarPreferenceSeen = false;

export function isFloatingToolbarEnabled(config: DesktopPreferenceConfig | undefined): boolean {
  return config?.floatingToolbarEnabled !== false;
}

export function isSystemNotificationsEnabled(config: DesktopPreferenceConfig | undefined): boolean {
  return config?.systemNotificationsEnabled !== false;
}

/** Missing or false keeps the main window where it is. Only an explicit true opens it. */
export function shouldOpenMainWindowOnShortcutStop(
  config: DesktopPreferenceConfig | undefined,
): boolean {
  return config?.openMainWindowOnShortcutStop === true;
}

export function nextToolbarPreferenceEffect(
  previous: boolean | null,
  enabled: boolean,
): ToolbarPreferenceEffect {
  if (previous === null || previous !== enabled) {
    return enabled ? 'show' : 'hide';
  }
  return 'unchanged';
}

export function isFloatingToolbarAutoEnabled(): boolean {
  return floatingToolbarEnabled;
}

export function isOpenMainWindowOnShortcutStopEnabled(): boolean {
  return openMainWindowOnShortcutStop;
}

export function isToolbarSessionVisible(): boolean {
  return toolbarSessionVisible;
}

export function markToolbarSessionVisible(): void {
  toolbarSessionVisible = true;
}

export function clearToolbarSessionVisible(): void {
  toolbarSessionVisible = false;
}

export function applyDesktopPreferences(
  config: DesktopPreferenceConfig | undefined,
): ToolbarPreferenceEffect {
  const enabled = isFloatingToolbarEnabled(config);
  const effect = nextToolbarPreferenceEffect(
    toolbarPreferenceSeen ? floatingToolbarEnabled : null,
    enabled,
  );
  toolbarPreferenceSeen = true;
  floatingToolbarEnabled = enabled;
  systemNotificationsEnabled = isSystemNotificationsEnabled(config);
  openMainWindowOnShortcutStop = shouldOpenMainWindowOnShortcutStop(config);
  if (effect !== 'unchanged') {
    toolbarSessionVisible = false;
  }
  return effect;
}

export function showSystemNotification(options: {
  title: string;
  body: string;
  icon?: string;
}): void {
  if (!systemNotificationsEnabled) {
    return;
  }
  const { Notification } = require('electron') as typeof import('electron');
  if (!Notification.isSupported()) {
    return;
  }
  const notification = new Notification({
    title: options.title,
    body: options.body,
    icon: options.icon,
  });
  notification.show();
}

import { BrowserWindow, globalShortcut } from 'electron';
import { shouldOpenMainWindowOnShortcutStop, showSystemNotification } from '../../desktop-preferences';
import type { WebContents } from 'electron';

import { beginAreaScreenshot, captureInstantScreenshot, pinQuickScreenshot } from '../../screenshot-session';
import { suspendScreenshotHotkeys, syncScreenshotHotkeys } from '../../screenshot-hotkeys';
import { REQCASE_SHADOW_RECORDER_CHANNELS } from './ipc-channels';
import type { ReqCaseShadowRecorderService } from './service';
import type { ReqCaseShadowRecorderConfig } from './types';

export type ShortcutStatusTone = 'info' | 'success' | 'warning' | 'error';

export type ShortcutStatus = {
  body: string;
  tone: ShortcutStatusTone;
};

export interface IpcShortcutCoordinatorOptions {
  service: ReqCaseShadowRecorderService;
  getRuntimeConfig: () => ReqCaseShadowRecorderConfig | undefined;
  getRendererTargets: () => WebContents[];
  isFloatingToolbarVisible: () => boolean;
  setFloatingToolbarCollapsed: (collapsed: boolean) => { collapsed: boolean };
  showMainWindow: () => void;
  pushMetricsToSubscribers: (force?: boolean) => void;
  notifySessionsChanged: (reason: string) => void;
}

export interface IpcShortcutCoordinator {
  updateShortcuts: (config: ReqCaseShadowRecorderConfig) => string[];
  suspend: () => void;
  resume: () => void;
}

function unregisterShortcut(accelerator: string | null): void {
  if (!accelerator) {
    return;
  }
  try {
    globalShortcut.unregister(accelerator);
  } catch (error: unknown) {
    console.warn('Failed to unregister shortcut', accelerator, error);
  }
}

export function createIpcShortcutCoordinator(
  options: IpcShortcutCoordinatorOptions,
): IpcShortcutCoordinator {
  let registeredStartShortcut: string | null = null;
  let registeredStopShortcut: string | null = null;
  let registeredPauseShortcut: string | null = null;
  let registeredMarkDefectShortcut: string | null = null;
  let shortcutCaptureSuspended = false;

  const notifyShortcutResult = (body: string, tone: ShortcutStatusTone = 'info'): void => {
    console.warn('[global-shortcut]', body);
    const status: ShortcutStatus = { body, tone };
    for (const webContents of options.getRendererTargets()) {
      if (!webContents.isDestroyed()) {
        webContents.send(REQCASE_SHADOW_RECORDER_CHANNELS.shortcutStatus, status);
      }
    }
    // The compact floating toolbar remains user-visible even when the main window is hidden.
    if (
      BrowserWindow.getAllWindows().every((window) => !window.isVisible())
      && !options.isFloatingToolbarVisible()
    ) {
      showSystemNotification({ title: 'ReqCaseIntelligence', body });
    }
  };

  const startFromSavedSettings = (): void => {
    if (options.service.isRecording()) return;
    try {
      options.service.start();
      options.setFloatingToolbarCollapsed(true);
      options.pushMetricsToSubscribers(true);
      options.notifySessionsChanged('shortcut-start');
      notifyShortcutResult('▶ 全局快捷键：循环录像已开始', 'success');
    } catch (error: unknown) {
      console.error('Failed to start recording from global shortcut', error);
      notifyShortcutResult(`开始录制失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  };

  const stopFromSavedSettings = (): void => {
    if (!options.service.isRecording()) return;
    try {
      options.service.stop();
      options.setFloatingToolbarCollapsed(false);
      options.pushMetricsToSubscribers(true);
      options.notifySessionsChanged('shortcut-stop');
      notifyShortcutResult('⏹ 全局快捷键：循环录像已停止', 'success');
      if (shouldOpenMainWindowOnShortcutStop(options.getRuntimeConfig())) {
        options.showMainWindow();
      }
    } catch (error: unknown) {
      console.error('Failed to stop recording from global shortcut', error);
      notifyShortcutResult(`停止录制失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  };

  const togglePauseFromSavedSettings = (): void => {
    if (!options.service.isRecording()) {
      notifyShortcutResult('当前未在录制，无法暂停或继续', 'warning');
      return;
    }
    try {
      if (options.service.isPaused()) {
        options.service.resume();
        options.setFloatingToolbarCollapsed(true);
        options.pushMetricsToSubscribers(true);
        options.notifySessionsChanged('shortcut-resume');
        notifyShortcutResult('全局快捷键：录制已继续', 'success');
      } else {
        options.service.pause();
        options.setFloatingToolbarCollapsed(true);
        options.pushMetricsToSubscribers(true);
        options.notifySessionsChanged('shortcut-pause');
        notifyShortcutResult('全局快捷键：录制已暂停', 'info');
      }
    } catch (error: unknown) {
      console.error('Failed to pause/resume recording from global shortcut', error);
      notifyShortcutResult(
        `暂停/继续录制失败：${error instanceof Error ? error.message : String(error)}`,
        'error',
      );
    }
  };

  const markDefectFromSavedSettings = (): void => {
    if (!options.service.isRecording()) {
      notifyShortcutResult('当前未在录制，无法标记缺陷', 'warning');
      return;
    }
    try {
      const runtimeConfig = options.getRuntimeConfig();
      const activeSession = options.service.getActiveSession();
      const result = options.service.markTestDefect({
        sessionId: activeSession?.sessionId,
        note: '全局快捷键快速标记缺陷',
        preWindowSeconds: runtimeConfig?.defectPreWindowSeconds,
        postWindowSeconds: runtimeConfig?.defectPostWindowSeconds,
      }) as { markerId?: string } | undefined;
      options.pushMetricsToSubscribers(true);
      options.notifySessionsChanged('shortcut-mark-defect');
      notifyShortcutResult(
        `全局快捷键：已标记缺陷片段${result?.markerId ? ` (${result.markerId})` : ''}`,
        'success',
      );
    } catch (error: unknown) {
      console.error('Failed to mark defect from global shortcut', error);
      notifyShortcutResult(
        `标记缺陷失败：${error instanceof Error ? error.message : String(error)}`,
        'error',
      );
    }
  };

  const registerShortcutSlot = (
    nextShortcut: string | null,
    currentShortcut: string | null,
    label: string,
    handler: () => void,
    rejected: string[],
  ): string | null => {
    if (currentShortcut && currentShortcut !== nextShortcut) {
      unregisterShortcut(currentShortcut);
      currentShortcut = null;
    }
    if (nextShortcut && currentShortcut !== nextShortcut) {
      try {
        if (globalShortcut.register(nextShortcut, handler)) {
          return nextShortcut;
        }
        rejected.push(nextShortcut);
        notifyShortcutResult(`${label}快捷键注册失败或已被占用：${nextShortcut}`, 'warning');
      } catch (error: unknown) {
        rejected.push(nextShortcut);
        console.error(`Failed to register ${label} shortcut`, error);
        notifyShortcutResult(`${label}快捷键注册失败：${nextShortcut}`, 'error');
      }
    }
    return currentShortcut;
  };

  const updateShortcuts = (config: ReqCaseShadowRecorderConfig): string[] => {
    const rejected: string[] = [];
    if (shortcutCaptureSuspended) {
      return rejected;
    }
    registeredStartShortcut = registerShortcutSlot(
      config.shortcutStartRecording?.trim() || null,
      registeredStartShortcut,
      '开始录制',
      startFromSavedSettings,
      rejected,
    );
    registeredStopShortcut = registerShortcutSlot(
      config.shortcutStopRecording?.trim() || null,
      registeredStopShortcut,
      '停止录制',
      stopFromSavedSettings,
      rejected,
    );
    registeredPauseShortcut = registerShortcutSlot(
      config.shortcutPauseRecording?.trim() || null,
      registeredPauseShortcut,
      '暂停/继续录制',
      togglePauseFromSavedSettings,
      rejected,
    );
    registeredMarkDefectShortcut = registerShortcutSlot(
      config.shortcutMarkDefect?.trim() || null,
      registeredMarkDefectShortcut,
      '标记缺陷',
      markDefectFromSavedSettings,
      rejected,
    );

    const screenshotRejected = syncScreenshotHotkeys(config, {
      area: () => {
        void beginAreaScreenshot(options.getRuntimeConfig).catch((error: unknown) => {
          console.error('area screenshot failed', error);
        });
      },
      monitor: () => {
        void captureInstantScreenshot('monitor', options.getRuntimeConfig);
      },
      window: () => {
        void captureInstantScreenshot('window', options.getRuntimeConfig);
      },
      pin: () => {
        pinQuickScreenshot();
      },
    });
    if (screenshotRejected.length > 0) {
      rejected.push(...screenshotRejected);
      console.warn('Skipped conflicting screenshot shortcuts', screenshotRejected);
    }
    return rejected;
  };

  const suspend = (): void => {
    shortcutCaptureSuspended = true;
    unregisterShortcut(registeredStartShortcut);
    unregisterShortcut(registeredStopShortcut);
    unregisterShortcut(registeredPauseShortcut);
    unregisterShortcut(registeredMarkDefectShortcut);
    registeredStartShortcut = null;
    registeredStopShortcut = null;
    registeredPauseShortcut = null;
    registeredMarkDefectShortcut = null;
    suspendScreenshotHotkeys();
  };

  const resume = (): void => {
    shortcutCaptureSuspended = false;
    const runtimeConfig = options.getRuntimeConfig();
    if (runtimeConfig) {
      updateShortcuts(runtimeConfig);
    }
  };

  return {
    updateShortcuts,
    suspend,
    resume,
  };
}

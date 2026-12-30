import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { applyDesktopPreferences, showSystemNotification, type ToolbarPreferenceEffect } from '../../desktop-preferences';
import { listAllowedDataUrls, listAllowedFileUrls } from '../../trusted-entries';
import { isTrustedIpcSender } from '../../trusted-sender';
import { parseUiThemeRequest, type UiThemeRequest } from '../../window-theme';
import {
  annotatePinnedScreenshot,
  annotateScreenshotHistory,
  beginAreaScreenshot,
  bindScreenshotRecordingState,
  cancelAreaScreenshot,
  cancelScreenshotDelay,
  beginPinnedDrag,
  closeAllPinnedScreenshots,
  closePinnedScreenshot,
  copyPickedColor,
  copyScreenshotHistory,
  copyTextPin,
  deleteScreenshotHistory,
  endPinnedDrag,
  movePinnedScreenshot,
  beginScreenshotDrag,
  confirmAreaSelection,
  confirmCrossDisplaySelection,
  previewScreenshotDrag,
  repeatLastScreenshot,
  rotatePinnedScreenshot,
  windowSelectionAtClientPoint,
  copyFrozenScreenshot,
  copyPinnedScreenshot,
  listScreenshotHistory,
  listVisibleWindowsForExclusion,
  pickPrivacyMaskRegion,
  pinFrozenScreenshot,
  resetPinnedScreenshot,
  scalePinnedScreenshot,
  setPinnedClickThrough,
  setPinnedOpacity,
  pinScreenshotHistory,
  revealScreenshotHistory,
  saveFrozenScreenshot,
  savePinnedScreenshot,
  saveTextPin,
  togglePinnedFold,
} from '../../screenshot-session';
import type { IpcMainEvent, IpcMainInvokeEvent, WebContents } from 'electron';
import path from 'node:path';

import { REQCASE_SHADOW_RECORDER_CHANNELS } from './ipc-channels';
import { renderHtmlReportToPdf } from './ipc-pdf-export';
import { createIpcShortcutCoordinator } from './ipc-shortcuts';
import {
  assertRendererExportDirAllowed,
  collectSavedExportDirs,
} from './export-dir-policy';
import {
  ExportEvidenceInputSchema,
  GetBufferPageInputSchema,
  RecorderConfigSchema,
  RecorderSettingsSchema,
  ReplayStepGenerateInputSchema,
  ScreenshotDragCursorSchema,
  ScreenshotDragStartSchema,
  parseIpcInput,
} from './ipc-validators';
import {
  OperationDetailInputSchema,
  OperationListInputSchema,
  OperationRebuildInputSchema,
  OperationUpdateInputSchema,
  parseOperationIpcInput,
} from './operation-ipc-validators';
import {
  shouldBroadcastMetricsSnapshot,
  shouldPublishStepDrivenMetrics,
} from './metrics-stream';
import { exportDiagnosticsBundle, recorderDiagnosticsErrorLog } from './diagnostics';
import { exportReportInUtilityProcess } from './utility-export';
import {
  DEFAULT_RECORDING_WINDOW_SECONDS,
  DEFAULT_SEGMENT_DURATION_SECONDS,
  deriveInternalMaxSteps,
} from '../../../types/recording-defaults';
import {
  loadRecorderSettings,
  sanitizeRecorderSettings,
  saveRecorderSettings,
} from './settings-store';
import { ReqCaseShadowRecorderService } from './service';
import {
  IDLE_EXPORT_PROGRESS,
  reduceExportProgress,
  type ExportProgressEvent,
  type ExportProgressState,
} from '../../export-progress';
import {
  isFloatingToolbarDragCommand,
  isFloatingToolbarFitRequest,
  isFloatingToolbarMoveRequest,
  type FloatingToolbarDragCommand,
  type FloatingToolbarFitRequest,
  type FloatingToolbarMoveRequest,
} from '../../floating-toolbar-drag-protocol';
import type {
  ReqCaseShadowRecorderConfig,
  ReqCaseShadowRecorderExportInput,
  ReqCaseShadowRecorderMetrics,
  ReqCaseShadowRecorderPersistedSettings,
  ReqCaseShadowRecorderReplayStepGenerateInput,
  ReqCaseShadowRecorderTestSessionEvidenceExportInput,
  ReqCaseShadowRecorderTestSessionLogInput,
  ReqCaseShadowRecorderTestSessionNoteInput,
  ReqCaseShadowRecorderTuningProfile,
  ReqCaseShadowRecorderTuningSnapshotExportInput,
} from './types';

const METRICS_PUSH_INTERVAL_MS = 1500;
const METRICS_PUSH_STEP_MIN_INTERVAL_MS = 500;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function requireRecord(value: unknown, label: string): UnknownRecord {
  if (!isRecord(value)) {
    throw new Error(`Invalid ${label}: expected object payload`);
  }
  return value;
}

function optionalString(record: UnknownRecord, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function optionalNumber(record: UnknownRecord, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function optionalBoolean(record: UnknownRecord, key: string): boolean | undefined {
  const value = record[key];
  return typeof value === 'boolean' ? value : undefined;
}

function ensureOptionalEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
): T | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new Error(`Invalid ${field}: ${String(value)}`);
  }
  return value as T;
}

function ensureString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Invalid ${field}: expected string`);
  }
  return value;
}

function parseSubscribeStepsV2Input(input: unknown): {
  streamPayload?: 'meta_only' | 'meta_plus_thumb' | 'full';
} {
  if (input === undefined || input === null) {
    return {};
  }

  const record = requireRecord(input, 'subscribeStepsV2');
  return {
    streamPayload: ensureOptionalEnum(
      record.streamPayload,
      ['meta_only', 'meta_plus_thumb', 'full'],
      'streamPayload',
    ),
  };
}

function parseGetBufferPageInput(input: unknown): {
  cursor: string;
  limit: number;
  includeImage: boolean;
} {
  return parseIpcInput(GetBufferPageInputSchema, input, 'getBufferPage');
}

function parseGetStepImageInput(input: unknown): {
  stepId: string;
  variant: 'thumb' | 'full';
} {
  const record = requireRecord(input, 'getStepImage');
  const stepId = ensureString(record.stepId, 'stepId');
  const variant = ensureOptionalEnum(record.variant, ['thumb', 'full'], 'variant') ?? 'full';
  return { stepId, variant };
}

function parseGetBufferSinceInput(input: unknown): string {
  return ensureString(input, 'lastId');
}

function parseReportInput(input: unknown): ReqCaseShadowRecorderExportInput {
  const record = requireRecord(input, 'exportReport');
  const targetDir = ensureString(record.targetDir, 'targetDir');
  const manifestMode =
    ensureOptionalEnum(record.manifestMode, ['full', 'lite'], 'manifestMode') ?? undefined;
  const sessionId = optionalString(record, 'sessionId')?.trim() || undefined;
  const rawRange = record.range;
  let range: ReqCaseShadowRecorderExportInput['range'];
  if (rawRange !== undefined) {
    const rangeRecord = requireRecord(rawRange, 'exportReport.range');
    const startMs = optionalNumber(rangeRecord, 'startMs');
    const endMs = optionalNumber(rangeRecord, 'endMs');
    if (startMs === undefined || endMs === undefined || startMs < 0 || endMs < startMs) {
      throw new Error('Invalid exportReport.range: expected non-negative startMs <= endMs');
    }
    range = { startMs, endMs };
  }
  return {
    ...(record as unknown as ReqCaseShadowRecorderExportInput),
    sessionId,
    range,
    targetDir,
    manifestMode,
  };
}

function parseReplayStepGenerateInput(input: unknown): ReqCaseShadowRecorderReplayStepGenerateInput {
  return parseIpcInput(ReplayStepGenerateInputSchema, input, 'generateReplaySteps');
}

function parseConfigInput(input: unknown): ReqCaseShadowRecorderConfig {
  return parseIpcInput(RecorderConfigSchema, input, 'setConfig');
}

function parseSettingsInput(input: unknown): ReqCaseShadowRecorderPersistedSettings {
  return parseIpcInput(RecorderSettingsSchema, input, 'setSettings');
}

function parseDiagnosticsInput(input: unknown): { targetDir: string } {
  const record = requireRecord(input, 'exportDiagnostics');
  return { targetDir: ensureString(record.targetDir, 'targetDir') };
}

function parseTuningSnapshotInput(input: unknown): ReqCaseShadowRecorderTuningSnapshotExportInput {
  const record = requireRecord(input, 'exportTuningSnapshot');
  return {
    ...(record as unknown as ReqCaseShadowRecorderTuningSnapshotExportInput),
    targetDir: ensureString(record.targetDir, 'targetDir'),
    profile: ensureOptionalEnum(record.profile, ['stability', 'latency', 'size'], 'profile')
      ?? 'stability',
    reason: ensureString(record.reason, 'reason'),
  };
}

function parseGetTestSessionEventsInput(input: unknown): {
  sessionId?: string;
  limit?: number;
} {
  if (input === undefined || input === null) {
    return {};
  }

  const record = requireRecord(input, 'getTestSessionEvents');
  return {
    sessionId: optionalString(record, 'sessionId'),
    limit: optionalNumber(record, 'limit'),
  };
}

function parseGetTestSessionEventsTailInput(input: unknown): {
  sessionId?: string;
  afterEventId?: string;
  limit?: number;
} {
  if (input === undefined || input === null) {
    return {};
  }

  const record = requireRecord(input, 'getTestSessionEventsTail');
  return {
    sessionId: optionalString(record, 'sessionId'),
    afterEventId: optionalString(record, 'afterEventId'),
    limit: optionalNumber(record, 'limit'),
  };
}

function parseGetTestSessionVideoStreamsInput(input: unknown): {
  sessionId?: string;
} {
  if (input === undefined || input === null) {
    return {};
  }

  const record = requireRecord(input, 'getTestSessionVideoStreams');
  return {
    sessionId: optionalString(record, 'sessionId'),
  };
}

function parseGetTestSessionVideoSegmentsInput(input: unknown): {
  sessionId?: string;
  streamId?: string;
  limit?: number;
} {
  if (input === undefined || input === null) {
    return {};
  }

  const record = requireRecord(input, 'getTestSessionVideoSegments');
  return {
    sessionId: optionalString(record, 'sessionId'),
    streamId: optionalString(record, 'streamId'),
    limit: optionalNumber(record, 'limit'),
  };
}

function parseGetTestSessionVideoSegmentsTailInput(input: unknown): {
  sessionId?: string;
  streamId?: string;
  afterSegmentId?: string;
  limit?: number;
} {
  if (input === undefined || input === null) {
    return {};
  }

  const record = requireRecord(input, 'getTestSessionVideoSegmentsTail');
  return {
    sessionId: optionalString(record, 'sessionId'),
    streamId: optionalString(record, 'streamId'),
    afterSegmentId: optionalString(record, 'afterSegmentId'),
    limit: optionalNumber(record, 'limit'),
  };
}

function parseGetTestSessionVideoSegmentsForTimestampInput(input: unknown): {
  sessionId?: string;
  occurredAtMs?: number;
  displayId?: string;
  limit?: number;
} {
  if (input === undefined || input === null) {
    return {};
  }

  const record = requireRecord(input, 'getTestSessionVideoSegmentsForTimestamp');
  return {
    sessionId: optionalString(record, 'sessionId'),
    occurredAtMs: optionalNumber(record, 'occurredAtMs'),
    displayId: optionalString(record, 'displayId'),
    limit: optionalNumber(record, 'limit'),
  };
}

function parseTestSessionNoteInput(input: unknown): ReqCaseShadowRecorderTestSessionNoteInput {
  if (input === undefined || input === null) {
    return {};
  }

  const record = requireRecord(input, 'appendTestSessionNote');
  return {
    title: optionalString(record, 'title'),
    message: optionalString(record, 'message'),
  };
}

function parseTestSessionLogInput(input: unknown): ReqCaseShadowRecorderTestSessionLogInput {
  if (input === undefined || input === null) {
    return {};
  }

  const record = requireRecord(input, 'appendTestSessionLog');
  return {
    level: ensureOptionalEnum(record.level, ['trace', 'debug', 'info', 'warn', 'error'], 'level'),
    source: optionalString(record, 'source'),
    message: optionalString(record, 'message'),
  };
}

function parseTestSessionEvidenceExportInput(
  input: unknown,
): ReqCaseShadowRecorderTestSessionEvidenceExportInput {
  return parseIpcInput(ExportEvidenceInputSchema, input, 'exportTestSessionEvidence');
}

function classifyOperationIpcError(message: string): string {
  if (/validation failed|invalid/i.test(message)) {
    return 'invalid';
  }
  if (/unavailable|not available|missing|stale/i.test(message)) {
    return 'unavailable';
  }
  if (/corrupt|invalid json|parse/i.test(message)) {
    return 'corrupt';
  }
  if (/rebuild/i.test(message)) {
    return 'rebuild failed';
  }
  if (/observer degraded/i.test(message)) {
    return 'observer degraded';
  }
  return 'failed';
}

function withOperationIpcErrors<T>(label: string, action: () => T): T {
  try {
    return action();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${label} ${classifyOperationIpcError(message)}: ${message}`);
  }
}

function resolveEvidenceZipSaveDialogFileName(
  input: ReqCaseShadowRecorderTestSessionEvidenceExportInput,
): string {
  const lookbackSuffix =
    input.lookbackSeconds != null && Number.isFinite(input.lookbackSeconds) && input.lookbackSeconds > 0
      ? `-last-${Math.round(input.lookbackSeconds)}s`
      : '';
  const fallbackName = input.sessionId?.trim()
    ? `evidence-${input.sessionId.trim()}${lookbackSuffix}`
    : `evidence${lookbackSuffix}.zip`;
  const preferredName = input.zipFileName?.trim() || input.bundleName?.trim() || fallbackName;
  const safeName = path.basename(preferredName).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  const fileName = safeName || 'evidence.zip';
  return /\.zip$/i.test(fileName) ? fileName : `${fileName}.zip`;
}

function resolveEvidenceZipSaveDialogDefaultPath(
  input: ReqCaseShadowRecorderTestSessionEvidenceExportInput,
): string {
  const targetDir = input.targetDir?.trim() || app.getPath('documents');
  return path.join(targetDir, resolveEvidenceZipSaveDialogFileName(input));
}

const DEFAULT_BASELINE_CONFIG: ReqCaseShadowRecorderConfig = {
  recordingWindowSeconds: DEFAULT_RECORDING_WINDOW_SECONDS,
  segmentDurationSeconds: DEFAULT_SEGMENT_DURATION_SECONDS,
  recordingProfile: 'balanced',
  encoderPreference: 'auto',
  targetCaptureMode: 'target_display',
  maxSteps: deriveInternalMaxSteps(DEFAULT_RECORDING_WINDOW_SECONDS),
  maxBufferBytes: 150 * 1024 * 1024,
  debounceMs: 120,
  webpQuality: 75,
  thumbWebpQuality: 45,
  adaptiveQualityEnabled: true,
  adaptiveBufferHighRatio: 0.8,
  adaptiveBufferLowRatio: 0.55,
  adaptiveLatencyHighMs: 90,
  adaptiveLatencyLowMs: 45,
  adaptiveTargetImageKb: 100,
  adaptiveStepDown: 6,
  adaptiveStepUp: 2,
  adaptiveMinQuality: 25,
  adaptiveMaxQuality: 90,
  inputMode: 'auto',
  captureBackend: 'auto',
  strictBackend: false,
  deltaMode: 'hash_dedup',
  transportMode: 'push',
  streamPayload: 'meta_only',
  captureReuseEnabled: true,
  privacyEnabled: true,
  semanticPlaintextInputEnabled: false,
  hideScreenshotUiFromCapture: true,
  audioCaptureEnabled: false,
  systemAudioEnabled: false,
  microphoneCaptureEnabled: false,
};

function createPresetConfig(
  baseConfig: ReqCaseShadowRecorderConfig,
  profile: ReqCaseShadowRecorderTuningProfile,
): ReqCaseShadowRecorderConfig {
  if (profile === 'stability') {
    return {
      ...baseConfig,
      adaptiveQualityEnabled: true,
      webpQuality: 70,
      adaptiveBufferHighRatio: 0.76,
      adaptiveBufferLowRatio: 0.5,
      adaptiveLatencyHighMs: 110,
      adaptiveLatencyLowMs: 55,
      adaptiveTargetImageKb: 95,
      adaptiveStepDown: 7,
      adaptiveStepUp: 1.5,
      adaptiveMinQuality: 22,
      adaptiveMaxQuality: 85,
      maxBufferBytes: Math.max(baseConfig.maxBufferBytes ?? 150 * 1024 * 1024, 180 * 1024 * 1024),
    };
  }

  if (profile === 'latency') {
    return {
      ...baseConfig,
      adaptiveQualityEnabled: true,
      webpQuality: 62,
      adaptiveBufferHighRatio: 0.7,
      adaptiveBufferLowRatio: 0.45,
      adaptiveLatencyHighMs: 70,
      adaptiveLatencyLowMs: 35,
      adaptiveTargetImageKb: 85,
      adaptiveStepDown: 8,
      adaptiveStepUp: 1,
      adaptiveMinQuality: 20,
      adaptiveMaxQuality: 80,
      debounceMs: Math.min(baseConfig.debounceMs ?? 120, 100),
    };
  }

  return {
    ...baseConfig,
    adaptiveQualityEnabled: true,
    webpQuality: 54,
    adaptiveBufferHighRatio: 0.68,
    adaptiveBufferLowRatio: 0.4,
    adaptiveLatencyHighMs: 95,
    adaptiveLatencyLowMs: 45,
    adaptiveTargetImageKb: 70,
    adaptiveStepDown: 9,
    adaptiveStepUp: 1,
    adaptiveMinQuality: 18,
    adaptiveMaxQuality: 72,
  };
}

type RegisterReqCaseIpcOptions = {
  hideWindowToTray: () => void;
  showWindow: () => void;
  setFloatingToolbarCollapsed: (collapsed: boolean) => { collapsed: boolean };
  getFloatingToolbarState: () => { collapsed: boolean; theme: 'dark' | 'light' };
  isFloatingToolbarVisible: () => boolean;
  setUiTheme: (request: UiThemeRequest) => { theme: 'dark' | 'light' };
  syncFloatingToolbarPreference: (effect: ToolbarPreferenceEffect) => void;
  fitFloatingToolbarSize: (
    event: IpcMainInvokeEvent,
    request: FloatingToolbarFitRequest,
  ) => { width: number; height: number };
  moveFloatingToolbar: (
    event: IpcMainInvokeEvent,
    request: FloatingToolbarMoveRequest,
  ) => { x: number; y: number };
  setFloatingToolbarDragging: (
    event: IpcMainInvokeEvent,
    command: FloatingToolbarDragCommand,
  ) => { dragging: boolean; accepted: boolean };
  addRendererTarget: (target: WebContents) => void;
  removeRendererTarget: (target: WebContents) => void;
  getRendererTargets: () => WebContents[];
};

let exportProgressState: ExportProgressState = IDLE_EXPORT_PROGRESS;
let nextExportAttemptId = 0;

export function registerReqCaseShadowRecorderIpc(
  options: RegisterReqCaseIpcOptions,
): ReqCaseShadowRecorderService {
  const service = new ReqCaseShadowRecorderService();
  bindScreenshotRecordingState(() => service.isRecording());
  const loadedSettings = loadRecorderSettings();
  const savedExportDirs = collectSavedExportDirs(loadedSettings);

  const assertTrustedSender = (sender: WebContents): void => {
    if (sender.isDestroyed()) {
      throw new Error('IPC sender is destroyed.');
    }

    const url = sender.getURL() || '';
    if (!isTrustedIpcSender({
      senderUrl: url,
      isPackaged: app.isPackaged,
      allowedFileUrls: listAllowedFileUrls(),
      allowedDataUrls: listAllowedDataUrls(),
    })) {
      throw new Error(`Blocked IPC from untrusted sender: ${url}`);
    }
  };

  const handleTrusted = <TArgs extends unknown[], TResult>(
    channel: string,
    handler: (event: IpcMainInvokeEvent, ...args: TArgs) => TResult | Promise<TResult>,
  ): void => {
    ipcMain.handle(channel, async (event, ...args) => {
      assertTrustedSender(event.sender);
      return handler(event, ...(args as TArgs));
    });
  };

  let runtimeSettings = sanitizeRecorderSettings(loadedSettings);
  runtimeSettings = {
    ...runtimeSettings,
    config: {
      ...DEFAULT_BASELINE_CONFIG,
      ...(runtimeSettings.config ?? {}),
    },
  };

  const notifySessionsChanged = (reason: string): void => {
    for (const webContents of options.getRendererTargets()) {
      if (!webContents.isDestroyed()) {
        webContents.send(REQCASE_SHADOW_RECORDER_CHANNELS.sessionsChanged, {
          reason,
          atMs: Date.now(),
        });
      }
    }
  };

  const shortcutCoordinator = createIpcShortcutCoordinator({
    service,
    getRuntimeConfig: () => runtimeSettings.config,
    getRendererTargets: options.getRendererTargets,
    isFloatingToolbarVisible: options.isFloatingToolbarVisible,
    setFloatingToolbarCollapsed: options.setFloatingToolbarCollapsed,
    showMainWindow: options.showWindow,
    pushMetricsToSubscribers: (force?: boolean) => {
      pushMetricsToSubscribers(force);
    },
    notifySessionsChanged,
  });
  const updateShortcuts = (config: ReqCaseShadowRecorderConfig): string[] =>
    shortcutCoordinator.updateShortcuts(config);

  if (runtimeSettings.config) {
    updateShortcuts(runtimeSettings.config);
  }

  handleTrusted('reqcase:screenshot:confirm', async (event, rect: unknown) => (
    confirmAreaSelection(rect, event.sender)
  ));
  handleTrusted('reqcase:screenshot:drag-start', async (event, raw: unknown) => {
    const parsed = ScreenshotDragStartSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false };
    }
    return beginScreenshotDrag(parsed.data.clientX, parsed.data.clientY, event.sender);
  });
  handleTrusted('reqcase:screenshot:drag-move', async (event, raw: unknown) => {
    const parsed = ScreenshotDragCursorSchema.safeParse(raw);
    if (!parsed.success) {
      return { cross: false, local: null };
    }
    return previewScreenshotDrag(event.sender);
  });
  handleTrusted('reqcase:screenshot:confirm-cross', async (event, raw: unknown) => {
    const parsed = ScreenshotDragCursorSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, message: '选区无效' };
    }
    return confirmCrossDisplaySelection(event.sender);
  });
  handleTrusted('reqcase:screenshot:window-at', async (event, x: unknown, y: unknown) => {
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }
    return windowSelectionAtClientPoint(x, y, event.sender);
  });
  handleTrusted('reqcase:screenshot:cancel', async () => {
    cancelAreaScreenshot();
  });
  handleTrusted('reqcase:screenshot:cancel-delay', async () => {
    cancelScreenshotDelay();
  });
  handleTrusted('reqcase:screenshot:copy', async (_event, pngBase64: unknown) => copyFrozenScreenshot(pngBase64));
  handleTrusted('reqcase:screenshot:save', async (_event, pngBase64: unknown) => saveFrozenScreenshot(pngBase64));
  handleTrusted('reqcase:screenshot:pin', async (_event, pngBase64: unknown) => pinFrozenScreenshot(pngBase64));
  handleTrusted('reqcase:screenshot:copy-color', async (_event, hex: unknown) => {
    if (typeof hex !== 'string') {
      return { ok: false, message: '无效色值' };
    }
    return copyPickedColor(hex);
  });
  handleTrusted('reqcase:screenshot:repeat-last', async () =>
    repeatLastScreenshot(() => runtimeSettings.config),
  );
  handleTrusted('reqcase:screenshot:copy-pin', async (_event, id: unknown, overrideBase64?: unknown) => {
    if (typeof id !== 'string') {
      return { ok: false, message: '没有可复制的截图' };
    }
    return copyPinnedScreenshot(id, overrideBase64);
  });
  handleTrusted('reqcase:screenshot:save-pin', async (_event, id: unknown, overrideBase64?: unknown) => {
    if (typeof id !== 'string') {
      return { ok: false, message: '没有可保存的截图' };
    }
    return savePinnedScreenshot(id, overrideBase64);
  });
  handleTrusted('reqcase:screenshot:annotate-pin', async (_event, id: unknown, overrideBase64?: unknown) => {
    if (typeof id !== 'string') {
      return { ok: false, message: '没有可标注的截图' };
    }
    return annotatePinnedScreenshot(id, () => runtimeSettings.config, overrideBase64);
  });
  handleTrusted('reqcase:screenshot:pin-opacity', async (_event, id: unknown, deltaY: unknown) => {
    if (typeof id !== 'string' || typeof deltaY !== 'number') {
      return 100;
    }
    return setPinnedOpacity(id, deltaY);
  });
  handleTrusted('reqcase:screenshot:pin-rotate', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return 0;
    }
    return rotatePinnedScreenshot(id);
  });
  handleTrusted('reqcase:screenshot:pin-fold', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return false;
    }
    return togglePinnedFold(id);
  });
  handleTrusted('reqcase:screenshot:copy-text-pin', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return { ok: false, message: '没有可复制的文字' };
    }
    return copyTextPin(id);
  });
  handleTrusted('reqcase:screenshot:save-text-pin', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return { ok: false, message: '没有可保存的文字' };
    }
    return saveTextPin(id);
  });
  handleTrusted('reqcase:screenshot:close-pin', async (_event, id: unknown) => {
    if (typeof id === 'string') {
      closePinnedScreenshot(id);
    }
  });
  const onTrusted = (channel: string, handler: (event: IpcMainEvent, ...args: unknown[]) => void): void => {
    ipcMain.on(channel, (event, ...args) => {
      try {
        assertTrustedSender(event.sender);
      } catch {
        return;
      }
      handler(event, ...args);
    });
  };
  const pinPoint = (screenX: unknown, screenY: unknown): [number, number] | null => {
    if (typeof screenX !== 'number' || typeof screenY !== 'number') {
      return null;
    }
    return [screenX, screenY];
  };
  onTrusted('reqcase:screenshot:pin-drag-start', (_event, id, screenX, screenY) => {
    const point = typeof id === 'string' ? pinPoint(screenX, screenY) : null;
    if (point) beginPinnedDrag(id as string, point[0], point[1]);
  });
  onTrusted('reqcase:screenshot:pin-drag', (_event, id, screenX, screenY) => {
    const point = typeof id === 'string' ? pinPoint(screenX, screenY) : null;
    if (point) movePinnedScreenshot(id as string, point[0], point[1]);
  });
  onTrusted('reqcase:screenshot:pin-drag-end', (_event, id) => {
    if (typeof id === 'string') endPinnedDrag(id);
  });
  onTrusted('reqcase:screenshot:pin-scale', (_event, id, deltaY, screenX, screenY) => {
    const point = typeof id === 'string' ? pinPoint(screenX, screenY) : null;
    if (point && typeof deltaY === 'number') scalePinnedScreenshot(id as string, deltaY, point[0], point[1]);
  });
  onTrusted('reqcase:screenshot:pin-reset', (_event, id) => {
    if (typeof id === 'string') resetPinnedScreenshot(id);
  });
  onTrusted('reqcase:screenshot:pin-click-through', (_event, id, enabled) => {
    if (typeof id === 'string') setPinnedClickThrough(id, enabled === true);
  });
  onTrusted('reqcase:screenshot:pin-close-all', () => {
    closeAllPinnedScreenshots();
  });
  handleTrusted('reqcase:screenshot:list-history', async () => listScreenshotHistory());
  handleTrusted('reqcase:screenshot:list-visible-windows', async () => listVisibleWindowsForExclusion());
  handleTrusted('reqcase:screenshot:pick-mask-region', async () =>
    pickPrivacyMaskRegion(() => runtimeSettings.config),
  );
  handleTrusted('reqcase:screenshot:pin-history', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return { ok: false, message: '找不到这张截图' };
    }
    return pinScreenshotHistory(id);
  });
  handleTrusted('reqcase:screenshot:copy-history', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return { ok: false, message: '找不到这张截图' };
    }
    return copyScreenshotHistory(id);
  });
  handleTrusted('reqcase:screenshot:delete-history', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return { ok: false, message: '找不到这张截图' };
    }
    return deleteScreenshotHistory(id);
  });
  handleTrusted('reqcase:screenshot:annotate-history', async (_event, id: unknown) => {
    if (typeof id !== 'string') {
      return { ok: false, message: '找不到这张截图' };
    }
    return annotateScreenshotHistory(id, () => runtimeSettings.config);
  });
  handleTrusted('reqcase:screenshot:reveal-history', async () => {
    revealScreenshotHistory();
  });
  handleTrusted('reqcase:screenshot:suspend-hotkeys', async () => {
    shortcutCoordinator.suspend();
  });
  handleTrusted('reqcase:screenshot:resume-hotkeys', async () => {
    shortcutCoordinator.resume();
  });
  handleTrusted('reqcase:screenshot:begin-area', async () => {
    await beginAreaScreenshot(() => runtimeSettings.config);
  });

  const metricsSubscribers = new Set<WebContents>();
  let metricsTimer: NodeJS.Timeout | null = null;
  let lastBroadcastMetrics: ReqCaseShadowRecorderMetrics | null = null;
  let lastStepMetricsPushAtMs = 0;

  const pruneMetricsSubscribers = (): void => {
    for (const target of Array.from(metricsSubscribers)) {
      if (target.isDestroyed()) {
        metricsSubscribers.delete(target);
      }
    }
  };

  const sendMetricsToTarget = (
    target: WebContents,
    metrics: ReqCaseShadowRecorderMetrics,
  ): void => {
    if (!target.isDestroyed()) {
      target.send(REQCASE_SHADOW_RECORDER_CHANNELS.metricsEvent, metrics);
    }
  };

  const stopMetricsTimerIfIdle = (): void => {
    if (metricsSubscribers.size > 0 || metricsTimer === null) {
      return;
    }
    clearInterval(metricsTimer);
    metricsTimer = null;
  };

  const pushMetricsToSubscribers = (force = false): boolean => {
    pruneMetricsSubscribers();
    if (metricsSubscribers.size === 0) {
      stopMetricsTimerIfIdle();
      return false;
    }

    const metrics = service.getMetrics();
    if (!force && !shouldBroadcastMetricsSnapshot(lastBroadcastMetrics, metrics)) {
      return false;
    }

    lastBroadcastMetrics = metrics;
    for (const target of metricsSubscribers) {
      sendMetricsToTarget(target, metrics);
    }
    return true;
  };

  const pushMetricsToSubscribersFromStep = (): void => {
    const now = Date.now();
    if (
      !shouldPublishStepDrivenMetrics({
        nowMs: now,
        lastStepPublishAtMs: lastStepMetricsPushAtMs,
        minIntervalMs: METRICS_PUSH_STEP_MIN_INTERVAL_MS,
      })
    ) {
      return;
    }
    if (pushMetricsToSubscribers()) {
      lastStepMetricsPushAtMs = now;
    }
  };

  const ensureMetricsTimer = (): void => {
    if (metricsTimer !== null) {
      return;
    }

    metricsTimer = setInterval(() => {
      if (!service.isRecording()) {
        return;
      }
      pushMetricsToSubscribers();
    }, METRICS_PUSH_INTERVAL_MS);
  };

  if (runtimeSettings.config) {
    service.setConfig(runtimeSettings.config);
  }

  if (runtimeSettings.autoApplyLastRecommendedProfile && runtimeSettings.lastRecommendedProfile) {
    const base = runtimeSettings.config ?? DEFAULT_BASELINE_CONFIG;
    const next = createPresetConfig(base, runtimeSettings.lastRecommendedProfile);
    service.setConfig(next);
    runtimeSettings = {
      ...runtimeSettings,
      config: next,
    };
    void saveRecorderSettings(runtimeSettings);
  }

  options.syncFloatingToolbarPreference(applyDesktopPreferences(runtimeSettings.config));

  const restorePersistedSemanticProfile = (): void => {
    const fromList = Array.isArray(runtimeSettings.semanticProfiles)
      ? (runtimeSettings.semanticProfiles as any[])
      : [];
    const list =
      fromList.length > 0
        ? fromList
        : runtimeSettings.semanticProfile &&
            (runtimeSettings.semanticProfile as any).profile
          ? [runtimeSettings.semanticProfile as any]
          : [];
    if (list.length === 0) {
      return;
    }
    const activeId =
      typeof runtimeSettings.activeSemanticProfileId === 'string'
        ? runtimeSettings.activeSemanticProfileId
        : null;
    const selected =
      (activeId &&
        list.find(
          (item: any) => item?.id === activeId || item?.profile?.profileId === activeId,
        )) ||
      list[0];
    if (!selected?.profile || typeof selected.profile !== 'object') {
      return;
    }
    try {
      service.restoreSemanticProfileObject(selected.profile as Record<string, unknown>);
      if (!Array.isArray(runtimeSettings.semanticProfiles) || runtimeSettings.semanticProfiles.length === 0) {
        const id =
          typeof selected.id === 'string' && selected.id
            ? selected.id
            : String(selected.profile?.profileId || 'imported');
        runtimeSettings = {
          ...runtimeSettings,
          semanticProfiles: [{ ...selected, id }],
          activeSemanticProfileId: id,
        };
        void saveRecorderSettings(runtimeSettings);
      }
    } catch (error) {
      console.error('Failed to restore persisted semantic profile', error);
    }
  };
  restorePersistedSemanticProfile();

  const profileRecordId = (
    profile: Record<string, unknown>,
    sourceFileName: string,
    fallbackIndex = 0,
  ): string => {
    const profileId = typeof profile.profileId === 'string' ? profile.profileId.trim() : '';
    if (profileId) return profileId;
    const name = typeof profile.name === 'string' ? profile.name.trim() : '';
    if (name) return `name:${name}`;
    const base = sourceFileName.replace(/\.json$/i, '').trim() || 'profile';
    return `${base}-${fallbackIndex + 1}`;
  };

  const listSemanticProfiles = (): Array<{
    id: string;
    sourceFileName: string;
    sourcePath?: string;
    importedAtMs: number;
    updatedAtMs?: number;
    profile: Record<string, unknown>;
  }> => {
    const fromList = Array.isArray(runtimeSettings.semanticProfiles)
      ? (runtimeSettings.semanticProfiles as any[])
      : [];
    if (fromList.length > 0) {
      return fromList as any;
    }
    const legacy = runtimeSettings.semanticProfile as any;
    if (legacy?.profile && typeof legacy.profile === 'object') {
      const id =
        typeof legacy.id === 'string' && legacy.id.trim()
          ? legacy.id.trim()
          : profileRecordId(legacy.profile, legacy.sourceFileName || 'imported-profile.json', 0);
      return [
        {
          id,
          sourceFileName: legacy.sourceFileName || 'imported-profile.json',
          sourcePath: legacy.sourcePath,
          importedAtMs: legacy.importedAtMs || Date.now(),
          updatedAtMs: legacy.updatedAtMs,
          profile: legacy.profile,
        },
      ];
    }
    return [];
  };

  const upsertSemanticProfile = (entry: {
    id?: string;
    sourceFileName: string;
    sourcePath?: string;
    profile: Record<string, unknown>;
  }) => {
    const list = listSemanticProfiles();
    const id =
      (entry.id && entry.id.trim()) ||
      profileRecordId(entry.profile, entry.sourceFileName, list.length);
    const now = Date.now();
    const existingIndex = list.findIndex((item) => item.id === id);
    const nextEntry = {
      id,
      sourceFileName: entry.sourceFileName,
      sourcePath: entry.sourcePath,
      importedAtMs: existingIndex >= 0 ? list[existingIndex].importedAtMs : now,
      updatedAtMs: now,
      profile: entry.profile,
    };
    const nextList =
      existingIndex >= 0
        ? list.map((item, index) => (index === existingIndex ? nextEntry : item))
        : [...list, nextEntry];
    runtimeSettings = {
      ...runtimeSettings,
      semanticProfiles: nextList,
      activeSemanticProfileId: id,
      semanticProfile: nextEntry,
    };
    return nextEntry;
  };

  const activateSemanticProfileById = (id: string): string | null => {
    const list = listSemanticProfiles();
    const found = list.find((item) => item.id === id);
    if (!found?.profile) {
      return null;
    }
    const restored = service.restoreSemanticProfileObject(found.profile);
    runtimeSettings = {
      ...runtimeSettings,
      semanticProfiles: list,
      activeSemanticProfileId: found.id,
      semanticProfile: found,
    };
    return restored;
  };

  service.setPushPublisher((step) => {
    for (const webContents of options.getRendererTargets()) {
      if (!webContents.isDestroyed()) {
        webContents.send(REQCASE_SHADOW_RECORDER_CHANNELS.stepEvent, step);
      }
    }
    pushMetricsToSubscribersFromStep();
  });

  const exportReportWithUtilityFallback = async (
    input: ReqCaseShadowRecorderExportInput,
  ): Promise<Awaited<ReturnType<ReqCaseShadowRecorderService['exportReport']>>> => {
    const safeInput = service.buildSafeReportInput(input);
    // Legacy in-memory reports are only valid without an explicitly selected session.
    // Session exports stay in the service so the manifest, operations and media share one source.
    if (safeInput.sessionId) {
      return service.exportReport(safeInput);
    }
    const steps = service.getBuffer();
    try {
      return await exportReportInUtilityProcess(safeInput, steps);
    } catch (error) {
      recorderDiagnosticsErrorLog.record(error, 'exportReportInUtilityProcess');
      console.warn('[utility-export] fallback to main process export:', error);
      return service.exportReport(safeInput);
    }
  };

  const exportDiagnostics = async (targetDir: string) => exportDiagnosticsBundle({
    targetDir,
    appVersion: app.getVersion(),
    nativeLoaded: service.isNativeLoaded(),
    lastMetrics: service.isNativeLoaded() ? service.getMetrics() : undefined,
    recentErrors: recorderDiagnosticsErrorLog.list(),
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.start, async () => {
    service.start();
    options.setFloatingToolbarCollapsed(true);
    pushMetricsToSubscribers(true);
    notifySessionsChanged('start');
    showSystemNotification({
      title: 'ReqCaseIntelligence',
      body: '▶ 循环录像已开始',
    });
  });


  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.stop, async () => {
    service.stop();
    options.setFloatingToolbarCollapsed(false);
    pushMetricsToSubscribers(true);
    notifySessionsChanged('stop');
    showSystemNotification({
      title: 'ReqCaseIntelligence',
      body: '⏹ 循环录像已停止',
    });
    options.showWindow();
  });


  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.clearBuffer, async () => {
    service.clearBuffer();
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.pause, async () => {
    service.pause();
    options.setFloatingToolbarCollapsed(true);
    notifySessionsChanged('pause');
  });


  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.resume, async () => {
    service.resume();
    options.setFloatingToolbarCollapsed(true);
    notifySessionsChanged('resume');
  });


  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.isPaused, async () => {
    return service.isPaused();
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getActiveTestSession, async () => {
    return service.getActiveSession();
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.listTestSessions, async () => {
    return service.listSessions();
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getTestSessionCapabilities, async (_event, rawInput: unknown) => {
    return withOperationIpcErrors('getTestSessionCapabilities', () => {
      const input = parseOperationIpcInput(OperationRebuildInputSchema, rawInput, 'getTestSessionCapabilities');
      return service.getSessionCapabilities(input.sessionId);
    });
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getTestSessionOperations, async (_event, rawInput: unknown) => {
    return withOperationIpcErrors('getTestSessionOperations', () => {
      const input = parseOperationIpcInput(OperationListInputSchema, rawInput, 'getTestSessionOperations');
      return service.getSessionOperations(input);
    });
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getTestSessionOperation, async (_event, rawInput: unknown) => {
    return withOperationIpcErrors('getTestSessionOperation', () => {
      const input = parseOperationIpcInput(OperationDetailInputSchema, rawInput, 'getTestSessionOperation');
      return service.getSessionOperation(input);
    });
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.rebuildTestSessionOperations, async (_event, rawInput: unknown) => {
    return withOperationIpcErrors('rebuildTestSessionOperations', () => {
      const input = parseOperationIpcInput(OperationRebuildInputSchema, rawInput, 'rebuildTestSessionOperations');
      return service.rebuildSessionOperations(input);
    });
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.updateTestSessionOperation, async (_event, rawInput: unknown) => {
    return withOperationIpcErrors('updateTestSessionOperation', () => {
      const input = parseOperationIpcInput(OperationUpdateInputSchema, rawInput, 'updateTestSessionOperation');
      return service.updateSessionOperation(input);
    });
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getTestSessionEvents, async (_event, rawInput: unknown) => {
    const input = parseGetTestSessionEventsInput(rawInput);
    return service.getSessionEvents(input.sessionId, input.limit);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getTestSessionEventsTail, async (_event, rawInput: unknown) => {
    const input = parseGetTestSessionEventsTailInput(rawInput);
    return service.getSessionEventsTail(input.sessionId, input.afterEventId, input.limit);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getTestSessionVideoStreams, async (_event, rawInput: unknown) => {
    const input = parseGetTestSessionVideoStreamsInput(rawInput);
    return service.getSessionVideoStreams(input.sessionId);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getTestSessionVideoSegments, async (_event, rawInput: unknown) => {
    const input = parseGetTestSessionVideoSegmentsInput(rawInput);
    return service.getSessionVideoSegments(input.sessionId, input.streamId, input.limit);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getTestSessionVideoSegmentsTail, async (_event, rawInput: unknown) => {
    const input = parseGetTestSessionVideoSegmentsTailInput(rawInput);
    return service.getSessionVideoSegmentsTail(
      input.sessionId,
      input.streamId,
      input.afterSegmentId,
      input.limit,
    );
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getTestSessionVideoSegmentsForTimestamp, async (_event, rawInput: unknown) => {
    const input = parseGetTestSessionVideoSegmentsForTimestampInput(rawInput);
    return service.getSessionVideoSegmentsForTimestamp(
      input.sessionId,
      input.occurredAtMs,
      input.displayId,
      input.limit,
    );
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.exportTestSessionEvidence, async (event, rawInput: unknown) => {
    const input = parseTestSessionEvidenceExportInput(rawInput);
    const reportProgress = (progress: {
      percent: number;
      message: string;
      phase: 'idle' | 'running' | 'complete' | 'canceled' | 'failed';
    }) => {
      const targets = new Set<WebContents>();
      if (!event.sender.isDestroyed()) {
        targets.add(event.sender);
      }
      for (const target of options.getRendererTargets()) {
        if (!target.isDestroyed()) {
          targets.add(target);
        }
      }
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
          targets.add(win.webContents);
        }
      }
      for (const target of targets) {
        try {
          target.send(REQCASE_SHADOW_RECORDER_CHANNELS.exportTestSessionEvidenceProgress, progress);
        } catch {
          // ignore
        }
      }
    };
    const attemptId = ++nextExportAttemptId;
    const emitProgress = (event: Omit<ExportProgressEvent, 'attemptId'>) => {
      const reduced = reduceExportProgress(exportProgressState, { ...event, attemptId });
      exportProgressState = reduced.state;
      if (!reduced.emit) {
        return;
      }
      reportProgress({
        percent: reduced.state.percent,
        message: reduced.state.message,
        phase: reduced.state.phase,
      });
    };
    const forwardProgress = (progress: { percent: number; message: string }) => {
      emitProgress({
        percent: progress.percent,
        message: progress.message,
        status: progress.percent >= 100 ? 'complete' : 'running',
      });
    };

    try {
      let targetDir = input.targetDir?.trim() ?? '';
      let chosenByDialog = false;
      if (!targetDir) {
        const senderWindow = BrowserWindow.fromWebContents(event.sender);
        const isSenderFloating = senderWindow && !senderWindow.isResizable();
        const dialogParent = senderWindow && !senderWindow.isDestroyed() && !isSenderFloating
          ? senderWindow
          : undefined;

        if (input.outputMode === 'zip') {
          const dialogOptions = {
            title: '保存证据 ZIP',
            defaultPath: resolveEvidenceZipSaveDialogDefaultPath(input),
            filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
          };
          const result = dialogParent
            ? await dialog.showSaveDialog(dialogParent, dialogOptions)
            : await dialog.showSaveDialog(dialogOptions);
          if (result.canceled || !result.filePath) {
            throw new Error('Export canceled by user');
          }
          emitProgress({ percent: 8, message: '正在准备导出', status: 'running' });
          return await service.exportSessionEvidence({
            ...input,
            targetDir: path.dirname(result.filePath),
            zipFileName: path.basename(result.filePath),
          }, forwardProgress);
        }

        const dialogOptions = {
          title: '选择证据包导出目录',
          properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[],
        };
        const result = dialogParent
          ? await dialog.showOpenDialog(dialogParent, dialogOptions)
          : await dialog.showOpenDialog(dialogOptions);
        if (result.canceled || result.filePaths.length === 0) {
          throw new Error('Export canceled by user');
        }
        targetDir = result.filePaths[0];
        chosenByDialog = true;
      }
      if (!chosenByDialog) {
        assertRendererExportDirAllowed(targetDir, {
          documentsDir: app.getPath('documents'),
          desktopDir: app.getPath('desktop'),
          downloadsDir: app.getPath('downloads'),
          savedExportDirs,
        });
      }
      emitProgress({ percent: 8, message: '正在准备导出', status: 'running' });
      return await service.exportSessionEvidence({ ...input, targetDir }, forwardProgress);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const canceled = /cancel/i.test(message);
      emitProgress({
        percent: 0,
        message: canceled ? '已取消导出' : (message || '导出失败'),
        status: canceled ? 'canceled' : 'failed',
      });
      throw error;
    }
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.appendTestSessionNote, async (_event, rawInput: unknown) => {
    const input = parseTestSessionNoteInput(rawInput);
    return service.appendSessionNote(input);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.appendTestSessionLog, async (_event, rawInput: unknown) => {
    const input = parseTestSessionLogInput(rawInput);
    return service.appendSessionLog(input);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.subscribeSteps, async (event) => {
    options.addRendererTarget(event.sender);
    service.subscribePush('full');
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.subscribeStepsV2, async (event, input: unknown) => {
    const optionsV2 = parseSubscribeStepsV2Input(input);
    options.addRendererTarget(event.sender);
    service.subscribePush(optionsV2.streamPayload);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.unsubscribeSteps, async (event) => {
    options.removeRendererTarget(event.sender);
    if (options.getRendererTargets().length === 0) {
      service.unsubscribePush();
    }
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.subscribeMetrics, async (event) => {
    const sender = event.sender;
    if (!metricsSubscribers.has(sender)) {
      metricsSubscribers.add(sender);
      sender.once('destroyed', () => {
        metricsSubscribers.delete(sender);
        stopMetricsTimerIfIdle();
      });
    }
    ensureMetricsTimer();
    const metrics = service.getMetrics();
    lastBroadcastMetrics = metrics;
    sendMetricsToTarget(sender, metrics);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.unsubscribeMetrics, async (event) => {
    metricsSubscribers.delete(event.sender);
    stopMetricsTimerIfIdle();
  });

  handleTrusted(
    REQCASE_SHADOW_RECORDER_CHANNELS.setConfig,
    async (_event, rawConfig: unknown) => {
      const config = parseConfigInput(rawConfig);
      service.setConfig(config);
      updateShortcuts(config);
      options.syncFloatingToolbarPreference(applyDesktopPreferences(config));
      pushMetricsToSubscribers(true);
      runtimeSettings = {
        ...runtimeSettings,
        config,
      };
      await saveRecorderSettings(runtimeSettings);
    },
  );

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getSettings, async () => {
    return runtimeSettings;
  });

  handleTrusted(
    REQCASE_SHADOW_RECORDER_CHANNELS.setSettings,
    async (_event, rawSettings: unknown) => {
      const settings = parseSettingsInput(rawSettings);
      const sanitized = sanitizeRecorderSettings(settings);
      runtimeSettings = {
        ...runtimeSettings,
        ...sanitized,
      };
      if (sanitized.config) {
        service.setConfig(sanitized.config);
        updateShortcuts(sanitized.config);
        options.syncFloatingToolbarPreference(applyDesktopPreferences(sanitized.config));
      }
      await saveRecorderSettings(runtimeSettings);
      return runtimeSettings;
    },
  );

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getBuffer, async () => {
    return service.getBuffer();
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getBufferSince, async (_event, input: unknown) => {
    const lastId = parseGetBufferSinceInput(input);
    return service.getBufferSince(lastId);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getBufferPage, async (_event, input: unknown) => {
    const parsed = parseGetBufferPageInput(input);
    return service.getBufferPage(parsed.cursor, parsed.limit, parsed.includeImage);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getStepImage, async (_event, input: unknown) => {
    const parsed = parseGetStepImageInput(input);
    return service.getStepImage(parsed.stepId, parsed.variant);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getMetrics, async () => {
    return service.getMetrics();
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.runtimeHealth, async (_event, rawOptions: unknown) => {
    const includeResourceUsage =
      isRecord(rawOptions) && rawOptions.includeResourceUsage === false
        ? false
        : true;
    return service.getRuntimeHealth({ includeResourceUsage });
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.hideToTray, async () => {
    options.hideWindowToTray();
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.showWindow, async () => {
    options.showWindow();
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.setFloatingToolbarCollapsed, async (_event, rawInput: unknown) => {
    if (typeof rawInput !== 'boolean') {
      throw new Error('Invalid setFloatingToolbarCollapsed payload: expected boolean');
    }
    return options.setFloatingToolbarCollapsed(rawInput);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.getFloatingToolbarState, async () => {
    return options.getFloatingToolbarState();
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.setUiTheme, async (_event, rawInput: unknown) => {
    const request = parseUiThemeRequest(rawInput);
    if (!request) {
      throw new Error('Invalid setUiTheme payload: expected "dark" | "light" or { theme, mode }');
    }
    return options.setUiTheme(request);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.fitFloatingToolbarSize, async (event, rawInput: unknown) => {
    if (!isFloatingToolbarFitRequest(rawInput)) {
      throw new Error('Invalid fitFloatingToolbarSize payload');
    }
    return options.fitFloatingToolbarSize(event, {
      width: Math.round(rawInput.width),
      height: Math.round(rawInput.height),
      documentEpoch: rawInput.documentEpoch,
    });
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.moveFloatingToolbar, async (event, rawInput: unknown) => {
    if (!isFloatingToolbarMoveRequest(rawInput)) {
      throw new Error('Invalid moveFloatingToolbar payload');
    }
    return options.moveFloatingToolbar(event, {
      x: Math.round(rawInput.x),
      y: Math.round(rawInput.y),
      documentEpoch: rawInput.documentEpoch,
      dragEpoch: rawInput.dragEpoch,
    });
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.setFloatingToolbarDragging, async (event, rawInput: unknown) => {
    if (!isFloatingToolbarDragCommand(rawInput)) {
      throw new Error('Invalid setFloatingToolbarDragging payload');
    }
    return options.setFloatingToolbarDragging(event, rawInput);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.generateReplaySteps, async (_event, rawInput: unknown) => {
    const input = parseReplayStepGenerateInput(rawInput);
    return service.generateReplaySteps(input);
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.searchEvidenceIndex, async (_event, rawInput: unknown) => {
    const record = isRecord(rawInput) ? rawInput : {};
    return service.searchEvidenceIndex({
      sessionId: optionalString(record, 'sessionId'),
      pathContains: optionalString(record, 'pathContains'),
      sha256: optionalString(record, 'sha256'),
      limit: optionalNumber(record, 'limit'),
    });
  });

  handleTrusted(
    REQCASE_SHADOW_RECORDER_CHANNELS.exportReport,
    async (_event, rawInput: unknown) => {
      const input = parseReportInput(rawInput);
      let targetDir = input.targetDir;
      if (!targetDir) {
        const result = await dialog.showOpenDialog({
          title: '选择报告导出目录',
          properties: ['openDirectory', 'createDirectory'],
        });
        if (result.canceled || result.filePaths.length === 0) {
          throw new Error('Export canceled by user');
        }
        targetDir = result.filePaths[0];
      }
      return exportReportWithUtilityFallback({ ...input, targetDir });
    },
  );

  handleTrusted(
    REQCASE_SHADOW_RECORDER_CHANNELS.exportPdf,
    async (_event, rawInput: unknown) => {
      const input = parseReportInput(rawInput);
      let targetDir = input.targetDir;
      if (!targetDir) {
        const result = await dialog.showOpenDialog({
          title: '选择 PDF 导出目录',
          properties: ['openDirectory', 'createDirectory'],
        });
        if (result.canceled || result.filePaths.length === 0) {
          throw new Error('Export canceled by user');
        }
        targetDir = result.filePaths[0];
      }

      const report = input.sessionId
        ? await service.exportPrintableSessionReport({ ...input, targetDir })
        : await exportReportWithUtilityFallback({ ...input, targetDir });
      return renderHtmlReportToPdf(report);
    },
  );

  handleTrusted(
    REQCASE_SHADOW_RECORDER_CHANNELS.exportDiagnostics,
    async (_event, rawInput: unknown) => {
      const input = parseDiagnosticsInput(rawInput);
      let targetDir = input.targetDir.trim();
      let chosenByDialog = false;
      if (!targetDir) {
        const result = await dialog.showOpenDialog({
          title: 'Select diagnostics export directory',
          properties: ['openDirectory', 'createDirectory'],
        });
        if (result.canceled || result.filePaths.length === 0) {
          throw new Error('Export canceled by user');
        }
        targetDir = result.filePaths[0];
        chosenByDialog = true;
      }
      if (!chosenByDialog) {
        assertRendererExportDirAllowed(targetDir, {
          documentsDir: app.getPath('documents'),
          desktopDir: app.getPath('desktop'),
          downloadsDir: app.getPath('downloads'),
          savedExportDirs,
        });
      }
      return exportDiagnostics(targetDir);
    },
  );

  handleTrusted(
    REQCASE_SHADOW_RECORDER_CHANNELS.exportTuningSnapshot,
    async (_event, rawInput: unknown) => {
      const input = parseTuningSnapshotInput(rawInput);
      let targetDir = input.targetDir;
      if (!targetDir) {
        const result = await dialog.showOpenDialog({
          title: '选择调优快照导出目录',
          properties: ['openDirectory', 'createDirectory'],
        });
        if (result.canceled || result.filePaths.length === 0) {
          throw new Error('Export canceled by user');
        }
        targetDir = result.filePaths[0];
      }
      return service.exportTuningSnapshot({ ...input, targetDir });
    },
  );

  ipcMain.handle('reqcase:shadow-recorder:mark-test-defect', async (_event, input) => {
    const record = isRecord(input) ? input : {};
    const marked = service.markTestDefect({
      sessionId: optionalString(record, 'sessionId'),
      note: optionalString(record, 'note') ?? optionalString(record, 'message'),
      expected: optionalString(record, 'expected'),
      actual: optionalString(record, 'actual'),
      severity: optionalString(record, 'severity') as 'blocker' | 'critical' | 'major' | 'minor' | undefined,
      markedAtMs: optionalNumber(record, 'markedAtMs'),
      preWindowSeconds: optionalNumber(record, 'preWindowSeconds'),
      postWindowSeconds: optionalNumber(record, 'postWindowSeconds'),
    });
    notifySessionsChanged('mark-defect');
    return marked;
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.listTestDefectMarks, async (_event, rawInput: unknown) => {
    const record = isRecord(rawInput) ? rawInput : {};
    return service.listTestDefectMarks(optionalString(record, 'sessionId'));
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.updateTestDefectMark, async (_event, rawInput: unknown) => {
    const record = isRecord(rawInput) ? rawInput : {};
    const sessionId = optionalString(record, 'sessionId');
    const defectId = optionalString(record, 'defectId');
    if (!sessionId || !defectId) {
      throw new Error('sessionId and defectId are required');
    }
    const updated = service.updateTestDefectMark({
      sessionId,
      defectId,
      note: optionalString(record, 'note'),
      expected: optionalString(record, 'expected'),
      actual: optionalString(record, 'actual'),
      severity: optionalString(record, 'severity') as 'blocker' | 'critical' | 'major' | 'minor' | undefined,
      windowStartMs: optionalNumber(record, 'windowStartMs'),
      windowEndMs: optionalNumber(record, 'windowEndMs'),
    });
    notifySessionsChanged('update-defect-mark');
    return updated;
  });

  handleTrusted(REQCASE_SHADOW_RECORDER_CHANNELS.deleteTestDefectMark, async (_event, rawInput: unknown) => {
    const record = isRecord(rawInput) ? rawInput : {};
    const sessionId = optionalString(record, 'sessionId');
    const defectId = optionalString(record, 'defectId');
    if (!sessionId || !defectId) {
      throw new Error('sessionId and defectId are required');
    }
    const deleted = service.deleteTestDefectMark({ sessionId, defectId });
    notifySessionsChanged('delete-defect-mark');
    return deleted;
  });

  handleTrusted('reqcase:shadow-recorder:purge-test-session-events', async (_event, rawInput: unknown) => {
    const record = isRecord(rawInput) ? rawInput : {};
    const result = service.purgeTestSessionEvents(optionalString(record, 'sessionId'));
    notifySessionsChanged('purge-events');
    return result;
  });

  handleTrusted('reqcase:shadow-recorder:update-test-session-meta', async (_event, rawInput: unknown) => {
    const record = isRecord(rawInput) ? rawInput : {};
    const sessionId = optionalString(record, 'sessionId');
    if (!sessionId) {
      throw new Error('sessionId is required');
    }
    const updated = service.updateTestSessionMeta({
      sessionId,
      name: record.name,
      notes: record.notes,
      historyRetentionMode: record.historyRetentionMode,
      historyRetentionHours: record.historyRetentionHours,
      historyRetentionMaxSegments: record.historyRetentionMaxSegments,
    });
    notifySessionsChanged('update-meta');
    return updated;
  });

  handleTrusted('reqcase:shadow-recorder:delete-test-session', async (_event, rawInput: unknown) => {
    const record = isRecord(rawInput) ? rawInput : {};
    const sessionIds = Array.isArray((record as { sessionIds?: unknown }).sessionIds)
      ? ((record as { sessionIds: unknown[] }).sessionIds)
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
        .map((value) => value.trim())
      : [];
    const res = sessionIds.length > 0
      ? service.deleteTestSessions(sessionIds)
      : service.deleteTestSession(optionalString(record, 'sessionId'));
    notifySessionsChanged('delete-session');
    return res;
  });

  ipcMain.handle('reqcase:shadow-recorder:get-test-session-steps', async (_event, input) => {
    try {
      if (input === undefined || input === null) {
        return service.getTestSessionSteps();
      }
      if (typeof input === 'string') {
        return service.getTestSessionSteps(input);
      }
      const record = requireRecord(input, 'getTestSessionSteps');
      return service.getTestSessionSteps(optionalString(record, 'sessionId'), optionalNumber(record, 'limit'));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/not active|SessionNotFound|no active|not found/i.test(message)) {
        return [];
      }
      throw error;
    }
  });

  ipcMain.handle('reqcase:shadow-recorder:rebuild-test-session-steps', async (_event, input) => {
    if (typeof input === 'string') {
      return service.rebuildTestSessionSteps(input);
    }
    if (input && typeof input === 'object') {
      const record = requireRecord(input, 'rebuildTestSessionSteps');
      return service.rebuildTestSessionSteps(optionalString(record, 'sessionId'));
    }
    return service.rebuildTestSessionSteps();
  });

  ipcMain.handle('reqcase:shadow-recorder:render-test-session-repro-steps', async (_event, input) => {
    const record = input && typeof input === 'object' ? requireRecord(input, 'renderTestSessionReproSteps') : {};
    return service.renderTestSessionReproSteps(
      optionalString(record, 'sessionId'),
      optionalNumber(record, 'windowStartMs'),
      optionalNumber(record, 'windowEndMs'),
      optionalString(record, 'defectNote') ?? optionalString(record, 'note'),
    );
  });

  ipcMain.handle('reqcase:shadow-recorder:export-test-defect-pack', async (event, input) => {
    const record = requireRecord(input, 'exportTestDefectPack');
    let targetDir = optionalString(record, 'targetDir')?.trim() ?? '';
    let chosenByDialog = false;
    if (!targetDir) {
      const result = await dialog.showOpenDialog({
        title: '选择缺陷证据包导出目录',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || !result.filePaths[0]) {
        throw new Error('export canceled');
      }
      targetDir = result.filePaths[0];
      chosenByDialog = true;
    }
    if (!chosenByDialog) {
      assertRendererExportDirAllowed(targetDir, {
        documentsDir: app.getPath('documents'),
        desktopDir: app.getPath('desktop'),
        downloadsDir: app.getPath('downloads'),
        savedExportDirs,
      });
    }
    return await service.exportTestDefectPack({
      sessionId: optionalString(record, 'sessionId'),
      targetDir,
      markedAtMs: optionalNumber(record, 'markedAtMs'),
      preWindowSeconds: optionalNumber(record, 'preWindowSeconds'),
      postWindowSeconds: optionalNumber(record, 'postWindowSeconds'),
      note: optionalString(record, 'note'),
      expected: optionalString(record, 'expected'),
      actual: optionalString(record, 'actual'),
    });
  });

  ipcMain.handle('reqcase:shadow-recorder:update-test-session-step', async (_event, input) => {
    const record = isRecord(input) ? input : {};
    return service.updateTestSessionStep({
      sessionId: optionalString(record, 'sessionId'),
      stepId: optionalString(record, 'stepId'),
      title: optionalString(record, 'title'),
      summary: optionalString(record, 'summary'),
    });
  });

  ipcMain.handle('reqcase:shadow-recorder:set-semantic-alias-profile', async (_event, input) => {
    return service.setSemanticAliasProfile(input ?? null);
  });

  ipcMain.handle('reqcase:shadow-recorder:get-semantic-alias-profile', async () => {
    return service.getSemanticAliasProfile();
  });

  ipcMain.handle('reqcase:shadow-recorder:load-semantic-profile', async (_event, input) => {
    const profilePath = typeof input === 'string' ? input : input?.path;
    if (!profilePath || typeof profilePath !== 'string') {
      throw new Error('semantic profile path is required');
    }
    const imported = service.importSemanticProfileFromPath(profilePath);
    upsertSemanticProfile({
      sourceFileName: path.basename(profilePath),
      sourcePath: profilePath,
      profile: imported.profile,
    });
    await saveRecorderSettings(runtimeSettings);
    return imported.profileJson;
  });

  ipcMain.handle('reqcase:shadow-recorder:import-semantic-profile', async () => {
    const result = await dialog.showOpenDialog({
      title: '导入语义画像',
      properties: ['openFile'],
      filters: [
        { name: 'Semantic Profile JSON', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths[0]) {
      return null;
    }
    const profilePath = result.filePaths[0];
    const imported = service.importSemanticProfileFromPath(profilePath);
    const entry = upsertSemanticProfile({
      sourceFileName: path.basename(profilePath),
      sourcePath: profilePath,
      profile: imported.profile,
    });
    await saveRecorderSettings(runtimeSettings);
    return imported.profileJson;
  });

  ipcMain.handle('reqcase:shadow-recorder:get-semantic-profile-json', async () => {
    return service.getSemanticProfileJson();
  });

  ipcMain.handle('reqcase:shadow-recorder:clear-semantic-profile', async () => {
    service.clearSemanticProfile();
    runtimeSettings = {
      ...runtimeSettings,
      semanticProfile: null,
      semanticProfiles: [],
      activeSemanticProfileId: null,
    };
    await saveRecorderSettings(runtimeSettings);
  });

  ipcMain.handle('reqcase:shadow-recorder:set-active-semantic-profile', async (_event, input) => {
    const id = typeof input === 'string' ? input : input?.id;
    if (!id || typeof id !== 'string') {
      throw new Error('semantic profile id is required');
    }
    const restored = activateSemanticProfileById(id);
    if (!restored) {
      throw new Error(`semantic profile not found: ${id}`);
    }
    await saveRecorderSettings(runtimeSettings);
    return restored;
  });

  ipcMain.handle('reqcase:shadow-recorder:remove-semantic-profile', async (_event, input) => {
    const id = typeof input === 'string' ? input : input?.id;
    if (!id || typeof id !== 'string') {
      throw new Error('semantic profile id is required');
    }
    const list = listSemanticProfiles().filter((item) => item.id !== id);
    const activeId = runtimeSettings.activeSemanticProfileId;
    const nextActive = activeId === id ? (list[0]?.id ?? null) : ((activeId as string | null | undefined) ?? null);
    runtimeSettings = {
      ...runtimeSettings,
      semanticProfiles: list,
      activeSemanticProfileId: nextActive,
      semanticProfile: list.find((p) => p.id === nextActive) ?? list[0] ?? null,
    };
    if (activeId === id) {
      if (list[0]?.profile) {
        service.restoreSemanticProfileObject(list[0].profile);
        runtimeSettings = {
          ...runtimeSettings,
          activeSemanticProfileId: list[0].id,
          semanticProfile: list[0],
        };
      } else {
        service.clearSemanticProfile();
      }
    }
    await saveRecorderSettings(runtimeSettings);
  });

  ipcMain.handle('reqcase:shadow-recorder:set-semantic-profile-json', async (_event, input) => {
    const content =
      typeof input === 'string'
        ? input
        : input && typeof input === 'object' && typeof (input as any).json === 'string'
          ? (input as any).json
          : input && typeof input === 'object' && (input as any).profile
            ? JSON.stringify((input as any).profile)
            : null;
    if (!content || typeof content !== 'string') {
      throw new Error('semantic profile JSON content is required');
    }
    const saved = service.setSemanticProfileJson(content);
    const preferredId =
      input && typeof input === 'object' && typeof (input as any).id === 'string'
        ? String((input as any).id).trim()
        : typeof runtimeSettings.activeSemanticProfileId === 'string'
          ? runtimeSettings.activeSemanticProfileId
          : undefined;
    const list = listSemanticProfiles();
    const existing = preferredId ? list.find((p) => p.id === preferredId) : undefined;
    upsertSemanticProfile({
      id: preferredId || undefined,
      sourceFileName: existing?.sourceFileName || 'edited-profile.json',
      sourcePath: existing?.sourcePath,
      profile: saved.profile,
    });
    await saveRecorderSettings(runtimeSettings);
    return saved.profileJson;
  });

  return service;
}

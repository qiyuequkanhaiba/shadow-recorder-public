import { existsSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { app } from 'electron';
import { showSystemNotification } from '../../desktop-preferences';

import {
  DISK_CHECK_INTERVAL_MS,
  DISK_RECORDING_STOPPED_MESSAGE,
  MIN_FREE_BYTES_TO_START,
  MIN_FREE_BYTES_WHILE_RECORDING,
  shouldStopForDisk,
} from './disk-space';

import {
  resolveRecordingWindowSeconds,
  resolveSegmentDurationSeconds,
} from '../../../types/recording-defaults';
import {
  appendTestSessionLog,
  deleteTestDefectMarkRange as nativeDeleteTestDefectMarkRange,
  markTestDefect as nativeMarkTestDefect,
  getTestSessionOperations as nativeGetTestSessionOperations,
  hasTestSessionOperationListApi,
  hasTestSessionOperationRebuildApi,
  hasTestSessionOperationUpdateApi,
  rebuildTestSessionOperations as nativeRebuildTestSessionOperations,
  updateTestSessionMeta as nativeUpdateTestSessionMeta,

  updateTestSessionOperation as nativeUpdateTestSessionOperation,
  getTestSessionSteps as nativeGetTestSessionSteps,
  rebuildTestSessionSteps as nativeRebuildTestSessionSteps,
  renderTestSessionReproSteps as nativeRenderTestSessionReproSteps,
  exportTestDefectPack as nativeExportTestDefectPack,
  diskFreeBytes,
  updateTestSessionStep as nativeUpdateTestSessionStep,
  setSemanticAliasProfile as nativeSetSemanticAliasProfile,
  getSemanticAliasProfile as nativeGetSemanticAliasProfile,
  loadSemanticProfile as nativeLoadSemanticProfile,
  getSemanticProfileJson as nativeGetSemanticProfileJson,
  clearSemanticProfile as nativeClearSemanticProfile,
  setSemanticProfileJson as nativeSetSemanticProfileJson,
  appendTestSessionNote,
  buildRuntimeHealthSnapshot,
  clearRecorderBuffer,
  getActiveTestSession,
  getRecorderBuffer,
  getRecorderBufferPage,
  getRecorderBufferSince,
  getRecorderMetrics,
  getRecorderStepImage,
  isNativeBindingLoaded,
  getTestSessionEvents,
  getTestSessionEventsTail,
  getTestSessionVideoSegments,
  getTestSessionVideoSegmentsTail,
  getTestSessionVideoSegmentsForTimestamp,
  getTestSessionVideoStreams,
  isRecordingPaused,
  listAvailableDisplays,
  listTestSessions,
  pauseRecording,
  pauseTestSession,
  resumeRecording,
  resumeTestSession,
  setRecorderConfig,
  startTestSession,
  stopRecording,
  stopTestSession,
  subscribeRecorderStepsV2,
  unsubscribeRecorderSteps,
  updateActiveTestSessionVideoConfig,
} from '../../native-binding';
import { configureBundledFfmpegEnv } from '../../ffmpeg-resource';
import {
  createDisabledReplayStepProvider,
  createMockReplayStepProvider,
  createOpenAiCompatibleReplayStepProvider,
} from './ai-provider';
import {
  deleteDefectMarkInSession,
  listCombinedDefectMarks,
  mergeDefectMarksIntoEvents,
  normalizeDefectSeverity,
  updateDefectMarkInSession,
  upsertDefectMarkInSession,
} from './defect-marks';
import { exportTestSessionEvidence } from './evidence-export';
import {
  indexExportedEvidence,
  searchEvidenceIndex as searchSqliteEvidenceIndex,
} from './evidence-index-sqlite';
import {
  assertHistoricalSessionWritable,
  writeHistoricalOperationOverride,
} from './historical-session-writer';
import {
  findHistoricalTestSession,
  findHistoricalVideoSegmentsForTimestamp,
  listHistoricalTestSessions,
  sealAbandonedRecordingSessions,
  readHistoricalSessionEvents,
  readHistoricalSessionEventsTail,
  readHistoricalSessionOperationsTail,
  readHistoricalSessionSteps,
  readHistoricalSessionVideoSegments,
  readHistoricalSessionVideoSegmentsTail,
  readHistoricalSessionVideoStreams,
  renderHistoricalReproSteps,
  selectChronologicalSliceAroundTimestamp,
} from './historical-session-reader';
import {
  applyAndPersistHistoricalOperationAliases,
  applyProfileAliasesToOperations,
  loadSemanticProfileSnapshot,
} from './semantic-alias-apply';
import { exportShadowRecorderReport } from './report-export';
import { RecorderResourceUsageMonitor } from './runtime-resource-usage';
import { buildStructuredStepContext, buildStructuredStepContextFromEvent } from './step-context';
import { exportTuningSnapshot } from './tuning-snapshot';
import { exportTuningSnapshotInUtilityProcess } from './utility-maintenance';
import type {
  DefectMarkDeleteInput,
  DefectMarkUpdateInput,
  DefectSeverity,
  EvidenceIndexSearchQuery,
  EvidenceIndexSearchResult,
  ReqCaseShadowRecorderConfig,
  ReqCaseShadowRecorderDisplayTarget,
  ReqCaseShadowRecorderExportInput,
  ReqCaseShadowRecorderExportResult,
  ReqCaseShadowRecorderMetrics,
  ReqCaseShadowRecorderReplayStepGenerateInput,
  ReqCaseShadowRecorderReplayStepGenerateResult,
  ReqCaseShadowRecorderRuntimeHealth,
  ReqCaseShadowRecorderStep,
  ReqCaseShadowRecorderTestSessionEvidenceExportInput,
  ReqCaseShadowRecorderTestSessionEvidenceExportResult,
  ReqCaseShadowRecorderTestSessionLogInput,
  ReqCaseShadowRecorderTestSessionNoteInput,
  ReqCaseShadowRecorderTestSessionOperationDetailInput,
  ReqCaseShadowRecorderTestSessionOperationListInput,
  ReqCaseShadowRecorderTestSessionOperationRebuildInput,
  ReqCaseShadowRecorderTestSessionOperationRecord,
  ReqCaseShadowRecorderTestSessionOperationTailResult,
  ReqCaseShadowRecorderSessionCapabilities,
  ReqCaseShadowRecorderTestSessionOperationUpdateInput,
  ReqCaseShadowRecorderTestSessionStartInput,
  ReqCaseShadowRecorderTestSessionState,
  ReqCaseShadowRecorderTestSessionTimelineEvent,
  ReqCaseShadowRecorderTestSessionTimelineEventTailResult,
  ReqCaseShadowRecorderTestSessionVideoSegment,
  ReqCaseShadowRecorderTestSessionVideoSegmentTailResult,
  ReqCaseShadowRecorderTestSessionVideoStream,
  ReqCaseShadowRecorderTuningSnapshotExportInput,
  ReqCaseShadowRecorderTuningSnapshotExportResult,
} from './types';

function asLegacyRecord(value: unknown): Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function legacyString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function legacyNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function legacyBoolean(record: Record<string, unknown>, key: string): boolean | undefined {
  const value = record[key];
  return typeof value === 'boolean' ? value : undefined;
}

function mapLegacyOperationActionKind(
  action?: string,
): ReqCaseShadowRecorderTestSessionOperationRecord['action']['kind'] {
  const normalized = (action ?? '').toLowerCase();
  if (normalized.includes('double')) {
    return 'doubleClick';
  }
  if (normalized.includes('right')) {
    return 'rightClick';
  }
  if (normalized.includes('scroll')) {
    return 'scroll';
  }
  if (normalized.includes('type') || normalized.includes('key')) {
    return 'typeSummary';
  }
  if (normalized.includes('click') || normalized.includes('lbutton')) {
    return 'click';
  }
  return 'manualMark';
}

function normalizeHistoryRetentionMode(value: unknown): 'age' | 'count' {
  return value === 'age' ? 'age' : 'count';
}

function clampHistoryRetentionHours(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return 24;
  }
  return Math.max(1, Math.min(168, Math.trunc(parsed)));
}

function clampHistoryRetentionMaxSegments(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return 200;
  }
  return Math.max(10, Math.min(2000, Math.trunc(parsed)));
}

function sessionNameError(value: unknown): string | null {
  const trimmed = String(value ?? '').trim();
  if (!trimmed || [...trimmed].length > 80 || /[\\/:\n\r]/.test(trimmed)) {
    return 'Invalid session name';
  }
  return null;
}

function sessionNotesError(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || [...value].length > 2000) {
    return 'Session notes exceed 2000 characters';
  }
  return null;
}

function privacyVideoSignature(config: {
  privacyEnabled?: boolean;
  maskRegions?: Array<{ x?: number; y?: number; width?: number; height?: number }>;
}): string {
  const regions = Array.isArray(config.maskRegions) ? config.maskRegions : [];
  return JSON.stringify({
    enabled: config.privacyEnabled === true,
    regions: regions.map((region) => [
      region.x ?? 0,
      region.y ?? 0,
      region.width ?? 0,
      region.height ?? 0,
    ]),
  });
}

export class ReqCaseShadowRecorderService {
  private recording = false;
  private currentConfig: ReqCaseShadowRecorderConfig = {
    targetCaptureMode: 'target_display',
    recordingProfile: 'balanced',
    encoderPreference: 'auto',
    showMouseInVideo: false,
    captureBackend: 'dxgi',
    debounceMs: 90,
    recordingWindowSeconds: 90,
    segmentDurationSeconds: 5,
    historyRetentionMode: 'count',
    historyRetentionHours: 24,
    historyRetentionMaxSegments: 200,
  };
  private diskWatchTimer: ReturnType<typeof setInterval> | null = null;
  private pushPublisher: ((step: ReqCaseShadowRecorderStep) => void) | null = null;
  private pushBound = false;
  private readonly resourceUsageMonitor = new RecorderResourceUsageMonitor();

  public constructor() {
    configureBundledFfmpegEnv();
  }

  private resolveDesktopRoot(): string {
    return path.resolve(__dirname, '../../../');
  }

  private resolveReportsRoot(): string {
    if (app.isPackaged) {
      return path.resolve(app.getPath('userData'), 'reports');
    }
    return path.resolve(this.resolveDesktopRoot(), 'reports');
  }

  private resolveTestSessionsRoot(): string {
    return path.resolve(this.resolveReportsRoot(), 'test-sessions');
  }

  private resolveEvidenceIndexDbPath(): string {
    return path.join(this.resolveReportsRoot(), 'evidence-index.sqlite');
  }

  public searchEvidenceIndex(query?: EvidenceIndexSearchQuery): EvidenceIndexSearchResult {
    return searchSqliteEvidenceIndex(this.resolveEvidenceIndexDbPath(), query);
  }

  private getNativeSessionsSafe(): ReqCaseShadowRecorderTestSessionState[] {
    try {
      return listTestSessions();
    } catch {
      return [];
    }
  }

  private isNativeSessionKnown(sessionId?: string): boolean {
    if (!sessionId) {
      return false;
    }
    return this.getNativeSessionsSafe().some((session) => session.sessionId === sessionId);
  }

  private findHistoricalSession(sessionId?: string): ReqCaseShadowRecorderTestSessionState | null {
    return findHistoricalTestSession(this.resolveTestSessionsRoot(), sessionId);
  }

  private isWithinRoot(rootDir: string, targetDir: string): boolean {
    const relative = path.relative(rootDir, targetDir);
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  }

  private resolveSafeReportDir(targetDir: string): string {
    const desktopRoot = this.resolveDesktopRoot();
    const reportsRoot = this.resolveReportsRoot();
    const resolved = path.isAbsolute(targetDir)
      ? path.resolve(targetDir)
      : path.resolve(desktopRoot, targetDir);

    if (!this.isWithinRoot(reportsRoot, resolved)) {
      throw new Error(
        `Invalid report targetDir: ${resolved}. Allowed root: ${reportsRoot}`,
      );
    }

    return resolved;
  }

  private resolveSafeSessionDir(storageDir?: string): string {
    const desktopRoot = this.resolveDesktopRoot();
    const sessionsRoot = this.resolveTestSessionsRoot();
    const requested = storageDir && storageDir.trim().length > 0
      ? storageDir
      : sessionsRoot;
    const resolved = path.isAbsolute(requested)
      ? path.resolve(requested)
      : path.resolve(desktopRoot, requested);

    if (!this.isWithinRoot(this.resolveReportsRoot(), resolved)) {
      throw new Error(
        `Invalid session storageDir: ${resolved}. Allowed root: ${this.resolveReportsRoot()}`,
      );
    }

    return resolved;
  }

  private resolveEvidenceExportDir(targetDir: string): string {
    const desktopRoot = this.resolveDesktopRoot();
    const requested = targetDir.trim();
    if (!requested) {
      throw new Error('Evidence export targetDir is required.');
    }
    return path.isAbsolute(requested)
      ? path.resolve(requested)
      : path.resolve(desktopRoot, requested);
  }

  private buildDefaultSessionName(): string {
    return `循环录制 ${new Date().toLocaleString('zh-CN', { hour12: false })}`;
  }

  private buildSessionStartInput(
    input: ReqCaseShadowRecorderTestSessionStartInput = {},
  ): ReqCaseShadowRecorderTestSessionStartInput {
    const bufferWindowSeconds = input.bufferWindowSeconds
      ?? resolveRecordingWindowSeconds(this.currentConfig.recordingWindowSeconds);
    const segmentDurationSeconds = input.segmentDurationSeconds
      ?? resolveSegmentDurationSeconds(this.currentConfig.segmentDurationSeconds, bufferWindowSeconds);
    const targetDisplayIds = this.resolveConfiguredDisplayIds(
      input.targetDisplayIds ?? this.currentConfig.targetDisplayIds,
    );
    const targetDisplayId = input.targetDisplayId
      ?? this.currentConfig.targetDisplayId
      ?? targetDisplayIds?.[0];

    return {
      ...input,
      name: input.name?.trim() || this.buildDefaultSessionName(),
      storageDir: this.resolveSafeSessionDir(input.storageDir),
      targetCaptureMode: input.targetCaptureMode ?? this.currentConfig.targetCaptureMode ?? 'target_display',
      targetDisplayId,
      targetDisplayIds,
      bufferWindowSeconds,
      segmentDurationSeconds,
      recordingProfile: input.recordingProfile ?? this.currentConfig.recordingProfile ?? 'balanced',
      encoderPreference: input.encoderPreference ?? this.currentConfig.encoderPreference ?? 'auto',
      showMouseInVideo: input.showMouseInVideo ?? this.currentConfig.showMouseInVideo ?? false,
      historyRetentionMode: normalizeHistoryRetentionMode(
        input.historyRetentionMode ?? this.currentConfig.historyRetentionMode,
      ),
      historyRetentionHours: clampHistoryRetentionHours(
        input.historyRetentionHours ?? this.currentConfig.historyRetentionHours,
      ),
      historyRetentionMaxSegments: clampHistoryRetentionMaxSegments(
        input.historyRetentionMaxSegments ?? this.currentConfig.historyRetentionMaxSegments,
      ),
      minFreeBytesToStart: input.minFreeBytesToStart ?? this.currentConfig.minFreeBytesToStart,
    };
  }

  private clearDiskWatch(): void {
    if (this.diskWatchTimer) {
      clearInterval(this.diskWatchTimer);
      this.diskWatchTimer = null;
    }
  }

  private armDiskWatch(): void {
    this.clearDiskWatch();
    this.diskWatchTimer = setInterval(() => {
      this.checkDiskWhileRecording();
    }, DISK_CHECK_INTERVAL_MS);
  }

  private recordingStorageDir(): string | null {
    const active = this.getActiveSession();
    if (active?.sessionDir) {
      return active.sessionDir;
    }
    try {
      return this.resolveSafeSessionDir();
    } catch {
      return null;
    }
  }

  private checkDiskWhileRecording(): void {
    if (!this.isRecording()) {
      this.clearDiskWatch();
      return;
    }
    const storageDir = this.recordingStorageDir();
    if (!storageDir) {
      return;
    }
    const free = diskFreeBytes(storageDir);
    if (free == null) {
      return;
    }
    const minimum = this.currentConfig.minFreeBytesWhileRecording ?? MIN_FREE_BYTES_WHILE_RECORDING;
    if (!shouldStopForDisk(free, minimum)) {
      return;
    }
    try {
      this.stop();
    } catch (error) {
      console.error('[disk-space] stop failed', error);
    }
    showSystemNotification({
      title: 'ReqCaseIntelligence',
      body: DISK_RECORDING_STOPPED_MESSAGE,
    });
  }

  private notifyDiskSpace(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes('磁盘剩余空间不足') && !message.includes('无法读取磁盘剩余空间')) {
      return;
    }
    showSystemNotification({
      title: 'ReqCaseIntelligence',
      body: message,
    });
  }

  private resolveConfiguredDisplayIds(
    value?: string[],
  ): string[] | undefined {
    if (!Array.isArray(value)) {
      return undefined;
    }

    const next = value
      .map((displayId) => displayId.trim())
      .filter((displayId, index, displayIds) => displayId.length > 0 && displayIds.indexOf(displayId) === index);

    return next.length > 0 ? next : undefined;
  }

  public start(): void {
    if (this.recording) {
      if (!this.diskWatchTimer) {
        this.armDiskWatch();
      }
      return;
    }

    if (this.getActiveSession()) {
      this.recording = true;
      this.armDiskWatch();
      return;
    }

    if (this.currentConfig.captureBackend !== 'dxgi') {
      this.currentConfig = {
        ...this.currentConfig,
        captureBackend: 'dxgi',
      };
    }
    setRecorderConfig(this.currentConfig);
    try {
      startTestSession(this.buildSessionStartInput());
    } catch (error) {
      this.notifyDiskSpace(error);
      throw error;
    }
    this.recording = true;
    this.armDiskWatch();
  }

  public stop(): void {
    this.clearDiskWatch();
    this.unsubscribePush();
    if (this.getActiveSession()) {
      stopTestSession();
    } else {
      stopRecording();
    }
    this.recording = false;
  }

  public isRecording(): boolean {
    return this.recording || this.getActiveSession() !== null;
  }

  public pause(): void {
    if (this.getActiveSession()) {
      pauseTestSession();
      return;
    }
    pauseRecording();
  }

  public resume(): void {
    if (this.getActiveSession()) {
      resumeTestSession();
      return;
    }
    resumeRecording();
  }

  public isPaused(): boolean {
    return isRecordingPaused();
  }

  public getActiveSession(): ReqCaseShadowRecorderTestSessionState | null {
    try {
      return getActiveTestSession();
    } catch {
      return null;
    }
  }

  public listAvailableDisplays(): ReqCaseShadowRecorderDisplayTarget[] {
    return listAvailableDisplays();
  }

  public listSessions(): ReqCaseShadowRecorderTestSessionState[] {
    let nativeSessions: ReqCaseShadowRecorderTestSessionState[] = [];
    let nativeListReady = false;
    try {
      nativeSessions = listTestSessions();
      nativeListReady = true;
    } catch {
      nativeSessions = [];
    }
    if (nativeListReady) {
      const liveSessionIds = new Set(
        nativeSessions
          .filter((session) => session.status === 'active' || session.status === 'paused')
          .map((session) => session.sessionId),
      );
      try {
        sealAbandonedRecordingSessions(this.resolveTestSessionsRoot(), liveSessionIds);
      } catch (error) {
        console.warn('[shadow-recorder] failed to seal abandoned sessions', error);
      }
    }
    const merged = [
      ...nativeSessions,
      ...listHistoricalTestSessions(this.resolveTestSessionsRoot(), nativeSessions),
    ];
    const seen = new Set<string>();
    const visible: ReqCaseShadowRecorderTestSessionState[] = [];
    for (const session of merged) {
      if (seen.has(session.sessionId)) {
        continue;
      }
      seen.add(session.sessionId);
      const isLive = session.status === 'active' || session.status === 'paused';
      if (!isLive && session.sessionDir) {
        const sessionDir = path.resolve(session.sessionDir);
        if (!existsSync(sessionDir)) {
          continue;
        }
      }
      visible.push(session);
    }
    return visible;
  }

  public getSessionEvents(
    sessionId?: string,
    limit?: number,
  ): ReqCaseShadowRecorderTestSessionTimelineEvent[] {
    const historical = this.findHistoricalSession(sessionId);
    if (sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      return readHistoricalSessionEvents(historical, limit)
        .map((event) => this.attachStructuredEventContext(event));
    }

    try {
      return getTestSessionEvents(sessionId, limit)
        .map((event) => this.attachStructuredEventContext(event));
    } catch (error) {
      if (historical) {
        return readHistoricalSessionEvents(historical, limit)
          .map((event) => this.attachStructuredEventContext(event));
      }
      throw error;
    }
  }

  public getSessionEventsTail(
    sessionId?: string,
    afterEventId?: string,
    limit?: number,
  ): ReqCaseShadowRecorderTestSessionTimelineEventTailResult {
    const historical = this.findHistoricalSession(sessionId);
    if (sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      const result = readHistoricalSessionEventsTail(historical, afterEventId, limit);
      return {
        ...result,
        items: result.items.map((event) => this.attachStructuredEventContext(event)),
      };
    }

    let result: ReqCaseShadowRecorderTestSessionTimelineEventTailResult;
    try {
      result = getTestSessionEventsTail(sessionId, afterEventId, limit);
    } catch (error) {
      if (!historical) {
        throw error;
      }
      result = readHistoricalSessionEventsTail(historical, afterEventId, limit);
    }
    return {
      ...result,
      items: result.items.map((event) => this.attachStructuredEventContext(event)),
    };
  }

  public getSessionVideoStreams(
    sessionId?: string,
  ): ReqCaseShadowRecorderTestSessionVideoStream[] {
    const historical = this.findHistoricalSession(sessionId);
    if (sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      return readHistoricalSessionVideoStreams(historical);
    }

    try {
      return getTestSessionVideoStreams(sessionId);
    } catch (error) {
      if (historical) {
        return readHistoricalSessionVideoStreams(historical);
      }
      throw error;
    }
  }

  public getSessionVideoSegments(
    sessionId?: string,
    streamId?: string,
    limit?: number,
  ): ReqCaseShadowRecorderTestSessionVideoSegment[] {
    const historical = this.findHistoricalSession(sessionId);
    if (sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      return readHistoricalSessionVideoSegments(historical, streamId, limit);
    }

    try {
      return getTestSessionVideoSegments(sessionId, streamId, limit);
    } catch (error) {
      if (historical) {
        return readHistoricalSessionVideoSegments(historical, streamId, limit);
      }
      throw error;
    }
  }

  public getSessionVideoSegmentsTail(
    sessionId?: string,
    streamId?: string,
    afterSegmentId?: string,
    limit?: number,
  ): ReqCaseShadowRecorderTestSessionVideoSegmentTailResult {
    const historical = this.findHistoricalSession(sessionId);
    if (sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      return readHistoricalSessionVideoSegmentsTail(historical, streamId, afterSegmentId, limit);
    }

    try {
      return getTestSessionVideoSegmentsTail(sessionId, streamId, afterSegmentId, limit);
    } catch (error) {
      if (historical) {
        return readHistoricalSessionVideoSegmentsTail(historical, streamId, afterSegmentId, limit);
      }
      throw error;
    }
  }

  public getSessionVideoSegmentsForTimestamp(
    sessionId?: string,
    occurredAtMs?: number,
    displayId?: string,
    limit?: number,
  ): ReqCaseShadowRecorderTestSessionVideoSegment[] {
    const historical = this.findHistoricalSession(sessionId);
    if (sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      return findHistoricalVideoSegmentsForTimestamp(historical, occurredAtMs, displayId, limit);
    }

    try {
      const segments = getTestSessionVideoSegmentsForTimestamp(sessionId, occurredAtMs, displayId, limit);
      if (segments.length > 0 || !historical) {
        return segments;
      }
      return findHistoricalVideoSegmentsForTimestamp(historical, occurredAtMs, displayId, limit);
    } catch (error) {
      if (historical) {
        return findHistoricalVideoSegmentsForTimestamp(historical, occurredAtMs, displayId, limit);
      }
      throw error;
    }
  }

  public appendSessionNote(
    input: ReqCaseShadowRecorderTestSessionNoteInput,
  ): ReqCaseShadowRecorderTestSessionTimelineEvent {
    return appendTestSessionNote(input);
  }

  public appendSessionLog(
    input: ReqCaseShadowRecorderTestSessionLogInput,
  ): ReqCaseShadowRecorderTestSessionTimelineEvent | null {
    return appendTestSessionLog(input);
  }

  private toLegacyOperationRecord(
    step: unknown,
    sessionId: string | undefined,
    index: number,
  ): ReqCaseShadowRecorderTestSessionOperationRecord {
    const record = asLegacyRecord(step);
    const stepId = legacyString(record, 'id') ?? legacyString(record, 'stepId') ?? `legacy-step-${index + 1}`;
    const operationId = legacyString(record, 'operationId') ?? stepId;
    const occurredAtMs = legacyNumber(record, 'timestampMs')
      ?? legacyNumber(record, 'occurredAtMs')
      ?? legacyNumber(record, 'startedAtMs')
      ?? Date.now();
    const endedAtMs = legacyNumber(record, 'endedAtMs') ?? occurredAtMs;
    const actionText = legacyString(record, 'action') ?? legacyString(record, 'title') ?? 'Legacy step';
    const title = legacyString(record, 'title') ?? actionText;
    const legacyResultSummary = '旧记录未采集操作结果';
    const resultSummary = legacyString(record, 'resultSummary') ?? legacyResultSummary;
    const x = legacyNumber(record, 'x') ?? legacyNumber(record, 'logicalX');
    const y = legacyNumber(record, 'y') ?? legacyNumber(record, 'logicalY');
    const windowTitle = legacyString(record, 'windowTitle');
    const processName = legacyString(record, 'processName');
    const windowHwnd = legacyString(record, 'windowHwnd');
    const target = windowTitle || processName || windowHwnd
      ? {
        runtimeId: null,
        processId: legacyNumber(record, 'windowPid') ?? null,
        windowHwnd: windowHwnd ?? null,
        name: windowTitle ?? processName ?? null,
        automationId: null,
        controlType: null,
        localizedControlType: null,
        className: null,
        frameworkId: null,
        parentPath: [],
        boundingRect: null,
      }
      : null;
    const sourceId = legacyString(record, 'eventId') ?? stepId;

    return {
      schemaVersion: 1,
      kind: 'reqcase.test-session-operation',
      operationId,
      sessionId: legacyString(record, 'sessionId') ?? sessionId ?? '',
      sequence: legacyNumber(record, 'sequence') ?? index + 1,
      startedAtMs: occurredAtMs,
      endedAtMs,
      relativeMsFromSessionStart: legacyNumber(record, 'relativeMsFromSessionStart') ?? 0,
      action: {
        actionId: legacyString(record, 'actionId') ?? `legacy-action-${operationId}`,
        kind: mapLegacyOperationActionKind(actionText),
        occurredAtMs,
        endedAtMs,
        target,
        stateBefore: null,
        coordinate: x !== undefined && y !== undefined
          ? { x, y, displayId: legacyString(record, 'displayId') ?? null }
          : null,
        sourceEventIds: [sourceId],
        targetReasonCodes: ['legacy-step-adapter'],
        confidence: { target: null, temporal: null, overall: null },
      },
      outcome: {
        outcomeId: `legacy-outcome-${operationId}`,
        status: 'legacyUnknown',
        summary: resultSummary,
        observedAtMs: endedAtMs,
        latencyMs: Math.max(0, endedAtMs - occurredAtMs),
        primaryTransitionId: null,
        candidateTransitionIds: [],
        reasonCodes: ['legacy-step-adapter'],
        confidence: {
          temporal: null,
          identity: null,
          transition: null,
          evidence: null,
          overall: null,
        },
      },
      completionCandidates: [],
      transitions: [],
      evidence: [{
        evidenceId: `legacy-evidence-${operationId}`,
        kind: 'rawEvent',
        role: 'context',
        sourceId,
        occurredAtMs,
        artifactRef: legacyString(record, 'fullImagePath') ?? legacyString(record, 'thumbImagePath') ?? null,
        videoRange: null,
        reasonCode: 'legacy-step-adapter',
      }],
      title,
      resultSummary,
      displaySummary: title === resultSummary ? title : `${title} -> ${resultSummary}`,
      precisionLevel: 'legacy-step-adapter',
      outcomeSelectionSource: 'auto',
      edited: legacyBoolean(record, 'edited') ?? false,
      ignored: legacyBoolean(record, 'ignored') ?? false,
      businessAlias: legacyString(record, 'businessAlias') ?? null,
      manualNote: legacyString(record, 'manualNote') ?? legacyString(record, 'note') ?? null,
    };
  }

  private buildLegacyOperations(sessionId?: string): ReqCaseShadowRecorderTestSessionOperationRecord[] {
    return this.getTestSessionSteps(sessionId, undefined)
      .map((step: unknown, index: number) => this.toLegacyOperationRecord(step, sessionId, index));
  }

  private buildLegacyOperationsTail(
    input: ReqCaseShadowRecorderTestSessionOperationListInput,
  ): ReqCaseShadowRecorderTestSessionOperationTailResult {
    const operations = this.buildLegacyOperations(input.sessionId);
    let startIndex = 0;
    let reset = false;
    if (input.cursor) {
      const cursorIndex = operations.findIndex((operation) => operation.operationId === input.cursor);
      if (cursorIndex >= 0) {
        startIndex = cursorIndex + 1;
      } else {
        reset = true;
      }
    }
    const limit = input.limit ?? 100;
    const items = operations.slice(startIndex, startIndex + limit);
    const nextOffset = startIndex + items.length;
    return {
      items,
      nextCursor: nextOffset < operations.length ? items[items.length - 1]?.operationId : undefined,
      reset,
      totalCount: operations.length,
      diagnostics: operations.length > 0 ? [{
        code: 'legacyStepsAdapter',
        severity: 'info',
        message: '旧会话只有 steps 记录，已按 legacyUnknown 操作结果只读适配。',
      }] : [],
    };
  }

  private findNativeOperationById(
    sessionId: string | undefined,
    operationId: string,
  ): ReqCaseShadowRecorderTestSessionOperationRecord | null {
    let cursor: string | undefined;
    for (let page = 0; page < 200; page += 1) {
      const result = nativeGetTestSessionOperations(sessionId, cursor, 1000);
      const found = result.items.find((operation) => operation.operationId === operationId);
      if (found) {
        return found;
      }
      if (!result.nextCursor || result.nextCursor === cursor) {
        return null;
      }
      cursor = result.nextCursor;
    }
    throw new Error('operation detail lookup failed: pagination guard reached');
  }

  public getSessionCapabilities(sessionId?: string): ReqCaseShadowRecorderSessionCapabilities {
    const requestedSessionId = sessionId?.trim() || undefined;
    let active: ReqCaseShadowRecorderTestSessionState | null = null;
    try {
      active = getActiveTestSession();
    } catch {
      // Capability reads must not fail merely because the recorder is unavailable.
    }
    if (active && (!requestedSessionId || active.sessionId === requestedSessionId)) {
      const supportsOperations = hasTestSessionOperationListApi();
      const supportsOperationEdits = supportsOperations && hasTestSessionOperationUpdateApi();
      return {
        sessionId: active.sessionId,
        sourceKind: supportsOperations ? 'active' : 'legacyStep',
        canEditMeta: true,
        canMarkDefect: true,
        canExportPack: true,
        canRebuildOperations: supportsOperations && hasTestSessionOperationRebuildApi(),
        editableOperationFields: supportsOperationEdits
          ? ['title', 'resultSummary', 'selectedOutcomeStatus', 'selectedTransitionId', 'ignored', 'businessAlias', 'note']
          : ['title', 'resultSummary', 'note'],
        readOnlyReason: supportsOperationEdits
          ? undefined
          : 'Legacy steps support only title, result summary, and notes.',
      };
    }

    const historical = this.findHistoricalSession(requestedSessionId);
    const nativeKnown = requestedSessionId ? this.isNativeSessionKnown(requestedSessionId) : false;
    if (historical && !nativeKnown) {
      const tail = readHistoricalSessionOperationsTail(historical, undefined, 1);
      const futureSchema = tail.diagnostics?.some((diagnostic) => diagnostic.code === 'futureSchema');
      if (futureSchema) {
        return {
          sessionId: historical.sessionId,
          sourceKind: 'futureSchema',
          canEditMeta: false,
          canMarkDefect: false,
          canExportPack: true,
          canRebuildOperations: false,
          editableOperationFields: [],
          readOnlyReason: 'This session contains a newer operation schema and is opened read-only.',
        };
      }
      let writableSidecar = false;
      if (historical.sessionDir) {
        try {
          assertHistoricalSessionWritable(historical.sessionDir);
          writableSidecar = true;
        } catch {
          writableSidecar = false;
        }
      }
      return writableSidecar
        ? {
          sessionId: historical.sessionId,
          sourceKind: 'diskReadOnly',
          canEditMeta: true,
          canMarkDefect: false,
          canExportPack: true,
          canRebuildOperations: false,
          editableOperationFields: ['title', 'resultSummary', 'ignored', 'businessAlias', 'note'],
        }
        : {
          sessionId: historical.sessionId,
          sourceKind: 'diskReadOnly',
          canEditMeta: false,
          canMarkDefect: false,
          canExportPack: true,
          canRebuildOperations: false,
          editableOperationFields: [],
          readOnlyReason: 'Historical disk sessions not known by the native recorder are opened read-only.',
        };
    }

    if (!requestedSessionId || !nativeKnown) {
      return {
        sessionId: requestedSessionId,
        sourceKind: 'diskReadOnly',
        canEditMeta: false,
        canMarkDefect: false,
        canExportPack: false,
        canRebuildOperations: false,
        editableOperationFields: [],
        readOnlyReason: 'The requested session is unavailable for editing.',
      };
    }

    const supportsOperations = hasTestSessionOperationListApi();
    const supportsOperationEdits = supportsOperations && hasTestSessionOperationUpdateApi();
    return {
      sessionId: requestedSessionId,
      sourceKind: supportsOperations ? 'nativeHistorical' : 'legacyStep',
      canEditMeta: true,
      canMarkDefect: true,
      canExportPack: true,
      canRebuildOperations: supportsOperations && hasTestSessionOperationRebuildApi(),
      editableOperationFields: supportsOperationEdits
        ? ['title', 'resultSummary', 'selectedOutcomeStatus', 'selectedTransitionId', 'ignored', 'businessAlias', 'note']
        : ['title', 'resultSummary', 'note'],
      readOnlyReason: supportsOperationEdits
        ? undefined
        : 'Legacy steps support only title, result summary, and notes.',
    };
  }

  private filterOperationsByTime(
    result: ReqCaseShadowRecorderTestSessionOperationTailResult,
    timeQuery: Pick<ReqCaseShadowRecorderTestSessionOperationListInput, 'windowStartMs' | 'windowEndMs'>,
  ): ReqCaseShadowRecorderTestSessionOperationTailResult {
    const items = result.items.filter((operation) => (
      (timeQuery.windowStartMs === undefined || operation.startedAtMs >= timeQuery.windowStartMs)
      && (timeQuery.windowEndMs === undefined || operation.startedAtMs <= timeQuery.windowEndMs)
    ));
    return { ...result, items };
  }

  private getNativeOperationsInTimeWindow(
    input: ReqCaseShadowRecorderTestSessionOperationListInput,
  ): ReqCaseShadowRecorderTestSessionOperationTailResult {
    const items: ReqCaseShadowRecorderTestSessionOperationRecord[] = [];
    const diagnostics: NonNullable<ReqCaseShadowRecorderTestSessionOperationTailResult['diagnostics']> = [];
    let cursor: string | undefined;
    for (let page = 0; page < 200; page += 1) {
      const result = nativeGetTestSessionOperations(input.sessionId, cursor, 1000);
      items.push(...result.items);
      diagnostics.push(...(result.diagnostics ?? []));
      if (!result.nextCursor || result.nextCursor === cursor) {
        break;
      }
      cursor = result.nextCursor;
    }
    const filtered = this.filterOperationsByTime({
      items,
      reset: true,
      totalCount: items.length,
      diagnostics,
    }, input);
    const chronological = [...filtered.items].sort(
      (left, right) => left.startedAtMs - right.startedAtMs || left.sequence - right.sequence,
    );
    const page = input.aroundTimestampMs === undefined
      ? chronological.slice(0, input.limit)
      : selectChronologicalSliceAroundTimestamp(
          chronological,
          input.aroundTimestampMs,
          input.limit,
        );
    return {
      ...filtered,
      items: page,
      totalCount: filtered.items.length,
      nextCursor: undefined,
    };
  }

  public getSessionOperations(
    input: ReqCaseShadowRecorderTestSessionOperationListInput,
  ): ReqCaseShadowRecorderTestSessionOperationTailResult {
    const historical = this.findHistoricalSession(input.sessionId);
    const timeQuery = {
      aroundTimestampMs: input.aroundTimestampMs,
      windowStartMs: input.windowStartMs,
      windowEndMs: input.windowEndMs,
    };
    if (input.sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      const tail = readHistoricalSessionOperationsTail(historical, input.cursor, input.limit, timeQuery);
      const sessionDir = historical.sessionDir || '';
      if (sessionDir) {
        const enriched = applyAndPersistHistoricalOperationAliases(sessionDir, tail.items || []);
        return { ...tail, items: enriched as typeof tail.items };
      }
      return tail;
    }

    let hasNativeListApi = false;
    try {
      hasNativeListApi = hasTestSessionOperationListApi();
    } catch {
      hasNativeListApi = false;
    }

    if (!hasNativeListApi) {
      if (historical) {
        return readHistoricalSessionOperationsTail(historical, input.cursor, input.limit, timeQuery);
      }
      return this.filterOperationsByTime(this.buildLegacyOperationsTail(input), timeQuery);
    }

    try {
      const hasTimeQuery = input.aroundTimestampMs !== undefined
        || input.windowStartMs !== undefined
        || input.windowEndMs !== undefined;
      const result = hasTimeQuery
        ? this.getNativeOperationsInTimeWindow(input)
        : nativeGetTestSessionOperations(input.sessionId, input.cursor, input.limit);
      if (historical && result.items.length === 0 && (result.diagnostics?.length ?? 0) === 0) {
        return readHistoricalSessionOperationsTail(historical, input.cursor, input.limit, timeQuery);
      }
      return result;
    } catch (error) {
      if (historical) {
        return readHistoricalSessionOperationsTail(historical, input.cursor, input.limit, timeQuery);
      }
      throw error;
    }
  }

  public getSessionOperation(
    input: ReqCaseShadowRecorderTestSessionOperationDetailInput,
  ): ReqCaseShadowRecorderTestSessionOperationRecord | null {
    const historical = this.findHistoricalSession(input.sessionId);
    if (input.sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      return readHistoricalSessionOperationsTail(historical, undefined, 1000)
        .items
        .find((operation) => operation.operationId === input.operationId) ?? null;
    }

    try {
      if (hasTestSessionOperationListApi()) {
        return this.findNativeOperationById(input.sessionId, input.operationId);
      }
    } catch (error) {
      if (!historical) {
        throw error;
      }
    }
    return (historical
      ? readHistoricalSessionOperationsTail(historical, undefined, 1000).items
      : this.buildLegacyOperations(input.sessionId))
      .find((operation) => operation.operationId === input.operationId) ?? null;
  }

  public rebuildSessionOperations(
    input: ReqCaseShadowRecorderTestSessionOperationRebuildInput,
  ): ReqCaseShadowRecorderTestSessionOperationRecord[] {
    const historical = this.findHistoricalSession(input.sessionId);
    if (input.sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      const items = readHistoricalSessionOperationsTail(historical, undefined, 1000).items || [];
      const sessionDir = historical.sessionDir || '';
      if (sessionDir) {
        return applyAndPersistHistoricalOperationAliases(sessionDir, items) as typeof items;
      }
      return items;
    }

    let hasNativeRebuildApi = false;
    try {
      hasNativeRebuildApi = hasTestSessionOperationRebuildApi();
    } catch {
      hasNativeRebuildApi = false;
    }

    if (!hasNativeRebuildApi) {
      if (historical) {
        return readHistoricalSessionOperationsTail(historical, undefined, 1000).items;
      }
      return this.buildLegacyOperations(input.sessionId);
    }
    try {
      const rebuilt = nativeRebuildTestSessionOperations(input.sessionId);
      const sessionDir = historical?.sessionDir
        || this.findHistoricalSession(input.sessionId)?.sessionDir
        || '';
      if (sessionDir) {
        return applyAndPersistHistoricalOperationAliases(sessionDir, rebuilt || []) as typeof rebuilt;
      }
      return rebuilt;
    } catch (error) {
      if (historical) {
        return readHistoricalSessionOperationsTail(historical, undefined, 1000).items;
      }
      throw error;
    }
  }

  public updateSessionOperation(
    input: ReqCaseShadowRecorderTestSessionOperationUpdateInput,
  ): ReqCaseShadowRecorderTestSessionOperationRecord {
    const historical = this.findHistoricalSession(input.sessionId);
    if (input.sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      if (!historical.sessionDir) {
        throw new Error('operation update unavailable: historical session directory is missing.');
      }
      const tail = readHistoricalSessionOperationsTail(historical, undefined, 10_000);
      const target = tail.items.find((operation) => operation.operationId === input.operationId);
      if (!target) {
        throw new Error(`operation update unavailable: operation ${input.operationId} not found.`);
      }
      return writeHistoricalOperationOverride(historical.sessionDir, historical.sessionId, input, target);
    }

    try {
      if (hasTestSessionOperationUpdateApi()) {
        return nativeUpdateTestSessionOperation(input);
      }
    } catch (error) {
      if (historical) {
        throw new Error('operation update unavailable: historical disk session is opened read-only.');
      }
      throw error;
    }

    const summary = input.resultSummary ?? input.note;
    if (input.title === undefined && summary === undefined) {
      throw new Error(
        'operation update unavailable: legacy steps adapter can only persist title/resultSummary/note fields.',
      );
    }

    const updatedStep = this.updateTestSessionStep({
      sessionId: input.sessionId,
      stepId: input.operationId,
      title: input.title,
      summary,
    });
    return this.toLegacyOperationRecord(updatedStep, input.sessionId, 0);
  }

  public updateTestSessionMeta(input: any = {}) {
    try {
      return nativeUpdateTestSessionMeta(input);
    } catch (e) {
      if (String(e).includes("SessionNotFound")) {
        if (input.sessionId) {
           const path = require("path");
           const fs = require("fs");
           const sessionDir = this.resolveManagedSessionDir(input.sessionId);
           if (!sessionDir) return { error: "SessionDir not found" };
           const sessionJson = path.join(sessionDir, "session.json");
           if (fs.existsSync(sessionJson)) {
              try {
                const record = JSON.parse(fs.readFileSync(sessionJson, "utf8"));
                if (input.name !== undefined) {
                   const nameError = sessionNameError(input.name);
                   if (nameError) {
                      return { error: nameError };
                   }
                   record.name = String(input.name).trim();
                }
                if (input.notes !== undefined) {
                   const notesError = sessionNotesError(input.notes);
                   if (notesError) {
                      return { error: notesError };
                   }
                   record.notes = input.notes;
                }
                if (input.historyRetentionMode !== undefined) {
                  record.historyRetentionMode = normalizeHistoryRetentionMode(input.historyRetentionMode);
                }
                if (input.historyRetentionHours !== undefined) {
                  record.historyRetentionHours = clampHistoryRetentionHours(input.historyRetentionHours);
                }
                if (input.historyRetentionMaxSegments !== undefined) {
                  record.historyRetentionMaxSegments = clampHistoryRetentionMaxSegments(input.historyRetentionMaxSegments);
                }
                fs.writeFileSync(sessionJson, JSON.stringify(record, null, 2));
                return record;
              } catch (err) {
                return { error: String(err) };
              }
           }
        }
      }
      return { error: String(e) };
    }
  }

  public updateTestSessionStep(input: any = {}) {
    return nativeUpdateTestSessionStep(input);
  }

  public setSemanticAliasProfile(profile?: any) {
    return nativeSetSemanticAliasProfile(profile ?? null);
  }

  public getSemanticAliasProfile() {
    return nativeGetSemanticAliasProfile();
  }

  resolveSemanticProfileActivePath(): string {
    return path.join(app.getPath('userData'), 'semantic-profiles', 'active.json');
  }

  loadSemanticProfile(profilePath: string) {
    return nativeLoadSemanticProfile(profilePath);
  }

  /**
   * Import a profile file: validate via native load, copy into userData, return normalized JSON.
   */
  importSemanticProfileFromPath(sourcePath: string): {
    profileJson: string;
    profile: Record<string, unknown>;
    activePath: string;
  } {
    const profileJson = nativeLoadSemanticProfile(sourcePath);
    const profile = JSON.parse(profileJson) as Record<string, unknown>;
    const activePath = this.resolveSemanticProfileActivePath();
    mkdirSync(path.dirname(activePath), { recursive: true });
    writeFileSync(activePath, JSON.stringify(profile, null, 2), 'utf-8');
    // Reload from managed copy so runtime always pins to userData path.
    nativeLoadSemanticProfile(activePath);
    return {
      profileJson: nativeGetSemanticProfileJson() ?? profileJson,
      profile,
      activePath,
    };
  }

  restoreSemanticProfileObject(profile: Record<string, unknown>): string {
    const activePath = this.resolveSemanticProfileActivePath();
    mkdirSync(path.dirname(activePath), { recursive: true });
    writeFileSync(activePath, JSON.stringify(profile, null, 2), 'utf-8');
    return nativeLoadSemanticProfile(activePath);
  }

  getSemanticProfileJson() {
    return nativeGetSemanticProfileJson();
  }

  clearSemanticProfile() {
    nativeClearSemanticProfile();
    try {
      const activePath = this.resolveSemanticProfileActivePath();
      if (existsSync(activePath)) {
        unlinkSync(activePath);
      }
    } catch {
      // best-effort cleanup of managed copy
    }
  }

  /**
   * Activate profile from JSON content (profile object or elements_selected array) and pin managed copy.
   */
  setSemanticProfileJson(content: string): {
    profileJson: string;
    profile: Record<string, unknown>;
    activePath: string;
  } {
    const profileJson = nativeSetSemanticProfileJson(content);
    const profile = JSON.parse(profileJson) as Record<string, unknown>;
    const activePath = this.resolveSemanticProfileActivePath();
    mkdirSync(path.dirname(activePath), { recursive: true });
    writeFileSync(activePath, JSON.stringify(profile, null, 2), 'utf-8');
    nativeLoadSemanticProfile(activePath);
    return {
      profileJson: nativeGetSemanticProfileJson() ?? profileJson,
      profile,
      activePath,
    };
  }

  saveSemanticProfileObject(profile: Record<string, unknown>): {
    profileJson: string;
    profile: Record<string, unknown>;
    activePath: string;
  } {
    return this.setSemanticProfileJson(JSON.stringify(profile));
  }

  public markTestDefect(input: {
    sessionId?: string;
    note?: string;
    expected?: string;
    actual?: string;
    severity?: DefectSeverity;
    markedAtMs?: number;
    preWindowSeconds?: number;
    postWindowSeconds?: number;
  } = {}) {
    const severity = normalizeDefectSeverity(input.severity);
    const sessions = this.listSessions();
    const targetSession = input.sessionId
      ? sessions.find((s) => s.sessionId === input.sessionId)
      : this.getActiveSession() ?? sessions.at(-1);
    const resolvedSessionId = input.sessionId ?? targetSession?.sessionId;
    const sessionDir =
      (resolvedSessionId ? this.resolveManagedSessionDir(resolvedSessionId) : null)
      ?? targetSession?.sessionDir
      ?? null;

    let nativeResult: ReturnType<typeof nativeMarkTestDefect>;
    try {
      // Always forward sessionId so stopped sessions can be marked without requiring active recording.
      nativeResult = nativeMarkTestDefect({
        sessionId: input.sessionId,
        note: input.note,
        expected: input.expected,
        actual: input.actual,
        severity,
        markedAtMs: input.markedAtMs,
        preWindowSeconds: input.preWindowSeconds,
        postWindowSeconds: input.postWindowSeconds,
      });
    } catch (error) {
      if (!sessionDir || !resolvedSessionId) {
        throw error;
      }
      const markedAtMs = Math.max(1, Math.trunc(input.markedAtMs ?? Date.now()));
      const preWindowSeconds = Math.max(5, Math.min(600, Math.trunc(input.preWindowSeconds ?? 15)));
      const postWindowSeconds = Math.max(0, Math.min(300, Math.trunc(input.postWindowSeconds ?? 10)));
      const windowStartMs = Math.max(0, markedAtMs - preWindowSeconds * 1000);
      const windowEndMs = markedAtMs + postWindowSeconds * 1000;
      const defectId = `defect-${markedAtMs}`;
      upsertDefectMarkInSession(sessionDir, {
        schemaVersion: 1,
        defectId,
        sessionId: resolvedSessionId,
        severity,
        note: input.note?.trim() ?? '',
        expected: input.expected?.trim() || undefined,
        actual: input.actual?.trim() || undefined,
        markedAtMs,
        windowStartMs,
        windowEndMs,
        preWindowSeconds,
        postWindowSeconds,
        stepCount: 0,
        createdAtMs: markedAtMs,
        updatedAtMs: Date.now(),
        deleted: false,
      });
      return {
        event: {
          eventId: defectId,
          sessionId: resolvedSessionId,
          eventType: 'defect_marked',
          occurredAtMs: markedAtMs,
          title: `缺陷标记 [${severity}] ${windowStartMs}-${windowEndMs}`,
          message: input.note?.trim() || '已标记缺陷',
        },
        defectId,
        severity,
        markedAtMs,
        windowStartMs,
        windowEndMs,
        preWindowSeconds,
        postWindowSeconds,
        note: input.note,
        expected: input.expected,
        actual: input.actual,
        stepCount: 0,
      };
    }

    const defectId = String(nativeResult.event?.eventId ?? `defect-${nativeResult.markedAtMs}`);
    if (sessionDir && resolvedSessionId) {
      upsertDefectMarkInSession(sessionDir, {
        schemaVersion: 1,
        defectId,
        sessionId: resolvedSessionId,
        severity,
        note: (input.note ?? nativeResult.note ?? '').trim(),
        expected: (input.expected ?? nativeResult.expected)?.trim() || undefined,
        actual: (input.actual ?? nativeResult.actual)?.trim() || undefined,
        markedAtMs: nativeResult.markedAtMs,
        windowStartMs: nativeResult.windowStartMs,
        windowEndMs: nativeResult.windowEndMs,
        preWindowSeconds: nativeResult.preWindowSeconds,
        postWindowSeconds: nativeResult.postWindowSeconds,
        stepCount: nativeResult.stepCount ?? 0,
        createdAtMs: nativeResult.markedAtMs,
        updatedAtMs: Date.now(),
        deleted: false,
      });
    }
    return {
      ...nativeResult,
      defectId,
      severity,
    };
  }

  public listTestDefectMarks(sessionId?: string) {
    const resolvedId = sessionId?.trim() || this.getActiveSession()?.sessionId || '';
    if (!resolvedId) {
      return [];
    }
    const sessionDir =
      this.resolveManagedSessionDir(resolvedId)
      ?? this.findHistoricalSession(resolvedId)?.sessionDir
      ?? null;
    const events = this.getSessionEvents(resolvedId);
    return listCombinedDefectMarks(sessionDir, resolvedId, events);
  }

  public updateTestDefectMark(input: DefectMarkUpdateInput) {
    const sessionDir =
      this.resolveManagedSessionDir(input.sessionId)
      ?? this.findHistoricalSession(input.sessionId)?.sessionDir;
    if (!sessionDir) {
      throw new Error(`Session directory unavailable for defect update: ${input.sessionId}`);
    }
    const capability = this.getSessionCapabilities(input.sessionId);
    if (!capability.canMarkDefect) {
      throw new Error(capability.readOnlyReason || '当前会话为只读，无法修改缺陷标记');
    }
    return updateDefectMarkInSession(sessionDir, input.defectId, {
      note: input.note,
      expected: input.expected,
      actual: input.actual,
      severity: input.severity,
      windowStartMs: input.windowStartMs,
      windowEndMs: input.windowEndMs,
    });
  }

  public deleteTestDefectMark(input: DefectMarkDeleteInput) {
    const sessionDir =
      this.resolveManagedSessionDir(input.sessionId)
      ?? this.findHistoricalSession(input.sessionId)?.sessionDir;
    if (!sessionDir) {
      throw new Error(`Session directory unavailable for defect deletion: ${input.sessionId}`);
    }
    const capability = this.getSessionCapabilities(input.sessionId);
    if (!capability.canMarkDefect) {
      throw new Error(capability.readOnlyReason || '当前会话为只读，无法删除缺陷标记');
    }
    try {
      nativeDeleteTestDefectMarkRange(input.sessionId, input.defectId);
    } catch {
      // Non-native / disk-only historical sessions rely on sidecar protectedRanges recomputation.
    }
    return deleteDefectMarkInSession(sessionDir, input.defectId);
  }

  private resolveManagedSessionDir(sessionId: string): string | null {
    const nativeMatch = this.getNativeSessionsSafe().find((session) => session.sessionId === sessionId);
    const historical = this.findHistoricalSession(sessionId);
    const sessionDir = nativeMatch?.sessionDir || historical?.sessionDir || '';
    if (!sessionDir) {
      return null;
    }
    const resolved = path.resolve(sessionDir);
    if (!this.isWithinRoot(this.resolveTestSessionsRoot(), resolved)) {
      return null;
    }
    return resolved;
  }

  public purgeTestSessionEvents(sessionId?: string): { sessionId: string; cleared: boolean } {
    const id = sessionId?.trim();
    if (!id) {
      throw new Error('sessionId is required');
    }
    const sessionDir = this.resolveManagedSessionDir(id);
    if (!sessionDir) {
      return { sessionId: id, cleared: false };
    }
    const eventsPath = path.join(sessionDir, 'events.ndjson');
    if (existsSync(eventsPath)) {
      writeFileSync(eventsPath, '');
    }
    return { sessionId: id, cleared: true };
  }

  public deleteTestSession(sessionId?: string): { sessionId: string; deleted: boolean } {
    const id = sessionId?.trim();
    if (!id) {
      throw new Error('sessionId is required');
    }
    try {
      const active = getActiveTestSession();
      if (active?.sessionId === id && active.status !== 'stopped') {
        throw new Error('不能删除当前录制会话，请先停止录制');
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('不能删除当前录制会话')) {
        throw error;
      }
    }
    const sessionDir = this.resolveManagedSessionDir(id);
    if (!sessionDir || !existsSync(sessionDir)) {
      return { sessionId: id, deleted: false };
    }
    rmSync(sessionDir, { recursive: true, force: true });
    return { sessionId: id, deleted: true };
  }

  public deleteTestSessions(sessionIds: string[]): { deleted: string[]; skipped: string[] } {
    const deleted: string[] = [];
    const skipped: string[] = [];
    for (const sessionId of sessionIds) {
      try {
        const result = this.deleteTestSession(sessionId);
        if (result.deleted) {
          deleted.push(result.sessionId);
        } else {
          skipped.push(sessionId);
        }
      } catch {
        skipped.push(sessionId);
      }
    }
    return { deleted, skipped };
  }

  public getTestSessionSteps(sessionId?: any, limit?: number) {
    const resolvedSessionId = sessionId && typeof sessionId === 'object'
      ? sessionId.sessionId ?? sessionId.session_id
      : typeof sessionId === 'string'
        ? sessionId
        : undefined;
    const resolvedLimit = sessionId && typeof sessionId === 'object'
      ? sessionId.limit ?? limit
      : limit;
    const historical = this.findHistoricalSession(resolvedSessionId);
    if (resolvedSessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      return readHistoricalSessionSteps(historical, resolvedLimit);
    }

    try {
      if (sessionId && typeof sessionId === 'object') {
        return nativeGetTestSessionSteps(sessionId.sessionId ?? sessionId.session_id, sessionId.limit ?? limit) ?? [];
      }
      return nativeGetTestSessionSteps(sessionId, limit) ?? [];
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (historical) {
        return readHistoricalSessionSteps(historical, resolvedLimit);
      }
      if (/not active|SessionNotFound|no active|not found/i.test(message)) {
        return [];
      }
      throw error;
    }
  }

  public rebuildTestSessionSteps(sessionId?: string) {
    return nativeRebuildTestSessionSteps(sessionId);
  }

  public renderTestSessionReproSteps(
    sessionId?: string,
    windowStartMs?: number,
    windowEndMs?: number,
    defectNote?: string,
  ) {
    const historical = this.findHistoricalSession(sessionId);
    if (sessionId && historical && !this.isNativeSessionKnown(historical.sessionId)) {
      return renderHistoricalReproSteps(historical, windowStartMs, windowEndMs, defectNote);
    }

    try {
      return nativeRenderTestSessionReproSteps(sessionId, windowStartMs, windowEndMs, defectNote);
    } catch (error) {
      if (historical) {
        return renderHistoricalReproSteps(historical, windowStartMs, windowEndMs, defectNote);
      }
      throw error;
    }
  }

  public async exportTestDefectPack(input: {
    sessionId?: string;
    targetDir?: string;
    markedAtMs?: number;
    preWindowSeconds?: number;
    postWindowSeconds?: number;
    note?: string;
    expected?: string;
    actual?: string;
  }) {
    return await nativeExportTestDefectPack(input);
  }

  private listExportOperations(sessionId: string): unknown[] {
    const records: unknown[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 40; page += 1) {
      const result = this.getSessionOperations({ sessionId, cursor, limit: 200 });
      records.push(...(result.items ?? []));
      if (!result.nextCursor || result.items.length === 0) {
        break;
      }
      cursor = result.nextCursor;
    }
    return records;
  }

  public async exportSessionEvidence(
    input: ReqCaseShadowRecorderTestSessionEvidenceExportInput,
    onProgress?: (progress: { percent: number; message: string }) => void,
  ): Promise<ReqCaseShadowRecorderTestSessionEvidenceExportResult> {
    const sessions = this.listSessions();
    const session = input.sessionId
      ? sessions.find((candidate) => candidate.sessionId === input.sessionId)
      : this.getActiveSession() ?? sessions[0];

    if (!session) {
      throw new Error('No recording session is available for evidence export.');
    }

    const targetDir = this.resolveEvidenceExportDir(input.targetDir);
    const result = await exportTestSessionEvidence(
      {
        ...input,
        sessionId: session.sessionId,
        targetDir,
      },
      {
        session,
        events: mergeDefectMarksIntoEvents(
          this.getSessionEvents(session.sessionId),
          this.listTestDefectMarks(session.sessionId),
        ),
        operations: this.listExportOperations(session.sessionId),
        videoStreams: this.getSessionVideoStreams(session.sessionId),
        videoSegments: this.getSessionVideoSegments(session.sessionId, undefined, undefined),
      },
      onProgress,
    );
    try {
      indexExportedEvidence(this.resolveEvidenceIndexDbPath(), result, session);
    } catch (indexError) {
      console.warn('[evidence-index-sqlite] failed to index exported evidence:', indexError);
    }
    return result;
  }

  public setConfig(config: ReqCaseShadowRecorderConfig): void {
    const previousVideoConfig = {
      recordingProfile: this.currentConfig.recordingProfile ?? 'balanced',
      encoderPreference: this.currentConfig.encoderPreference ?? 'auto',
      showMouseInVideo: this.currentConfig.showMouseInVideo ?? false,
    };
    const nextVideoConfig = {
      recordingProfile: config.recordingProfile ?? 'balanced',
      encoderPreference: config.encoderPreference ?? 'auto',
      showMouseInVideo: config.showMouseInVideo ?? false,
    };
    const previousPrivacy = privacyVideoSignature(this.currentConfig);
    const nextPrivacy = privacyVideoSignature(config);

    this.currentConfig = config;
    setRecorderConfig(config);

    if (
      previousVideoConfig.recordingProfile !== nextVideoConfig.recordingProfile ||
      previousVideoConfig.encoderPreference !== nextVideoConfig.encoderPreference ||
      previousVideoConfig.showMouseInVideo !== nextVideoConfig.showMouseInVideo ||
      previousPrivacy !== nextPrivacy
    ) {
      updateActiveTestSessionVideoConfig(nextVideoConfig);
    }
    try {
       const active = getActiveTestSession();
       if (active?.sessionId) {
         nativeUpdateTestSessionMeta({
            sessionId: active.sessionId,
            historyRetentionMode: normalizeHistoryRetentionMode(config.historyRetentionMode),
            historyRetentionHours: clampHistoryRetentionHours(config.historyRetentionHours),
            historyRetentionMaxSegments: clampHistoryRetentionMaxSegments(config.historyRetentionMaxSegments),
         });
       }
    } catch (e) {
       console.warn("Failed to update retention settings on active session", e);
    }
  }

  private attachStructuredStepContext(
    step: ReqCaseShadowRecorderStep,
  ): ReqCaseShadowRecorderStep {
    return {
      ...step,
      structuredContext: buildStructuredStepContext(step),
    };
  }

  private attachStructuredEventContext(
    event: ReqCaseShadowRecorderTestSessionTimelineEvent,
  ): ReqCaseShadowRecorderTestSessionTimelineEvent {
    const structuredContext = buildStructuredStepContextFromEvent(event);
    if (!structuredContext) {
      return event;
    }

    return {
      ...event,
      structuredContext,
    };
  }

  public clearBuffer(): void {
    clearRecorderBuffer();
  }

  public getBuffer(): ReqCaseShadowRecorderStep[] {
    return getRecorderBuffer().map((step) => this.attachStructuredStepContext(step));
  }

  public getBufferSince(lastId: string): ReqCaseShadowRecorderStep[] {
    return getRecorderBufferSince(lastId).map((step) => this.attachStructuredStepContext(step));
  }

  public getBufferPage(
    cursor: string,
    limit: number,
    includeImage: boolean,
  ): ReqCaseShadowRecorderStep[] {
    return getRecorderBufferPage(cursor, limit, includeImage)
      .map((step) => this.attachStructuredStepContext(step));
  }

  public getStepImage(stepId: string, variant: 'thumb' | 'full' = 'full'): string | null {
    return getRecorderStepImage(stepId, variant);
  }

  public setPushPublisher(publisher: (step: ReqCaseShadowRecorderStep) => void): void {
    this.pushPublisher = publisher;
  }

  public subscribePush(
    streamPayloadOverride?: ReqCaseShadowRecorderConfig['streamPayload'],
  ): void {
    if (this.pushBound || !this.pushPublisher) {
      return;
    }

    const publisher = this.pushPublisher;
    const streamPayload = streamPayloadOverride ?? this.currentConfig.streamPayload ?? 'meta_only';
    subscribeRecorderStepsV2({ streamPayload }, (step) => {
      publisher(this.attachStructuredStepContext(step));
    });
    this.pushBound = true;
  }

  public unsubscribePush(): void {
    if (!this.pushBound) {
      return;
    }

    unsubscribeRecorderSteps();
    this.pushBound = false;
  }

  public getMetrics(): ReqCaseShadowRecorderMetrics {
    return getRecorderMetrics();
  }

  public isNativeLoaded(): boolean {
    return isNativeBindingLoaded();
  }

  public async getRuntimeHealth(options?: {
    includeResourceUsage?: boolean;
  }): Promise<ReqCaseShadowRecorderRuntimeHealth> {
    const paused = this.isPaused();
    const shouldSampleResourceUsage = options?.includeResourceUsage !== false;
    const resourceUsage = shouldSampleResourceUsage
      ? await this.resourceUsageMonitor.getSnapshot(this.isRecording() && !paused)
      : null;
    const storageDir = this.recordingStorageDir();
    const freeBytes = storageDir ? diskFreeBytes(storageDir) : null;
    const minToStart = this.currentConfig.minFreeBytesToStart ?? MIN_FREE_BYTES_TO_START;
    const minWhile = this.currentConfig.minFreeBytesWhileRecording ?? MIN_FREE_BYTES_WHILE_RECORDING;
    const lowThreshold = Math.max(minToStart, minWhile * 2);
    const diskLowWarning = freeBytes != null && freeBytes < lowThreshold;
    return buildRuntimeHealthSnapshot({
      recording: this.isRecording(),
      paused,
      config: this.currentConfig,
      metrics: this.getMetrics(),
      resourceUsage,
      diskFreeBytes: freeBytes,
      diskLowWarning,
    });
  }

  public generateReplaySteps(
    input: ReqCaseShadowRecorderReplayStepGenerateInput,
  ): Promise<ReqCaseShadowRecorderReplayStepGenerateResult> {
    const providerName = input.provider ?? this.currentConfig.aiReplayProvider ?? 'disabled';
    const provider = providerName === 'mock'
      ? createMockReplayStepProvider()
      : providerName === 'openai_compatible'
        ? createOpenAiCompatibleReplayStepProvider({
          baseUrl: input.openAiCompatible?.baseUrl ?? this.currentConfig.aiReplayOpenAiBaseUrl ?? '',
          apiKey: input.openAiCompatible?.apiKey ?? this.currentConfig.aiReplayOpenAiApiKey,
          model: input.openAiCompatible?.model ?? this.currentConfig.aiReplayOpenAiModel ?? '',
          timeoutMs: input.openAiCompatible?.timeoutMs ?? this.currentConfig.aiReplayOpenAiTimeoutMs ?? 30_000,
        })
        : createDisabledReplayStepProvider();

    return provider.generate({
      contexts: input.contexts ?? [],
      operations: input.operations,
      defect: input.defect,
      templateFormat: input.templateFormat,
      aiEnabled: input.aiEnabled === true || this.currentConfig.aiReplayEnabled === true,
      privacyAcknowledgedAt: input.privacyAcknowledgedAt,
    });
  }

  /**
   * Materializes an explicit-session evidence directory and a standalone HTML report
   * inside it.  Unlike the normal session report export this deliberately does not
   * archive the directory: BrowserWindow.printToPDF requires a real HTML file that
   * remains available until printing completes.
   */
  public async exportPrintableSessionReport(
    input: ReqCaseShadowRecorderExportInput,
  ): Promise<ReqCaseShadowRecorderExportResult> {
    if (!input.sessionId) {
      throw new Error('Printable session report requires an explicit sessionId.');
    }
    const session = this.listSessions().find((candidate) => candidate.sessionId === input.sessionId);
    if (!session) {
      throw new Error(`Requested export session was not found: ${input.sessionId}`);
    }

    const evidence = await this.exportSessionEvidence({
      sessionId: session.sessionId,
      targetDir: this.resolveEvidenceExportDir(input.targetDir),
      bundleName: input.title,
      outputMode: 'directory',
      range: input.range,
    });
    if (!evidence.exportDir) {
      throw new Error('Session evidence directory is unavailable for PDF export.');
    }

    const withinRange = (timestampMs: number): boolean =>
      !input.range || (timestampMs >= input.range.startMs && timestampMs <= input.range.endMs);
    const steps = this.getSessionEvents(session.sessionId)
      .filter((event) => event.eventType === 'step_captured' && withinRange(event.occurredAtMs))
      .map((event): ReqCaseShadowRecorderStep => ({
        id: event.stepId ?? event.eventId,
        timestampMs: event.occurredAtMs,
        action: event.action ?? 'step_captured',
        x: event.x ?? 0,
        y: event.y ?? 0,
        windowLeft: event.windowLeft ?? 0,
        windowTop: event.windowTop ?? 0,
        windowRight: event.windowRight ?? 1,
        windowBottom: event.windowBottom ?? 1,
        processName: event.processName ?? '',
        windowTitle: event.windowTitle ?? event.title ?? '',
        // Evidence images are represented by paths in the bundle; the printable
        // summary remains valid even when the source did not retain a thumbnail.
        imageWebpBase64: '',
        captureBackend: event.captureBackend,
      }));
    const report = await exportShadowRecorderReport(
      {
        ...input,
        targetDir: evidence.exportDir,
        generatedAtMs: evidence.generatedAtMs,
      },
      steps,
    );
    return {
      ...report,
      sessionId: evidence.sessionId,
      outputMode: evidence.outputMode,
      bundleRootName: evidence.bundleRootName,
      artifactPath: evidence.artifactPath,
      exportDir: evidence.exportDir,
      operationsJsonPath: evidence.operationsJsonPath,
      generatedAtMs: evidence.generatedAtMs,
      eventCount: evidence.eventCount,
      stepEventCount: evidence.stepEventCount,
      videoStreamCount: evidence.videoStreamCount,
      videoSegmentCount: evidence.videoSegmentCount,
      playableVideoSegmentCount: evidence.playableVideoSegmentCount,
      copiedFileCount: evidence.copiedFileCount,
      copiedBytes: evidence.copiedBytes,
    };
  }

  public async exportReport(
    input: ReqCaseShadowRecorderExportInput,
  ): Promise<ReqCaseShadowRecorderExportResult> {
    const sessions = this.listSessions();
    const session = input.sessionId
      ? sessions.find((candidate) => candidate.sessionId === input.sessionId)
      : this.getActiveSession() ?? sessions[0];

    if (input.sessionId && !session) {
      throw new Error(`Requested export session was not found: ${input.sessionId}`);
    }

    if (session) {
      const evidence = await this.exportSessionEvidence({
        sessionId: session.sessionId,
        targetDir: this.resolveEvidenceExportDir(input.targetDir),
        bundleName: input.title,
        outputMode: 'zip',
        range: input.range,
      });

      return {
        htmlPath: evidence.summaryHtmlPath ?? evidence.artifactPath,
        manifestPath: evidence.manifestPath ?? evidence.artifactPath,
        imageCount: evidence.stepEventCount ?? 0,
        sessionId: evidence.sessionId,
        outputMode: evidence.outputMode,
        bundleRootName: evidence.bundleRootName,
        artifactPath: evidence.artifactPath,
        zipPath: evidence.zipPath,
        exportDir: evidence.exportDir,
        sessionCopyDir: evidence.sessionCopyDir,
        summaryHtmlPath: evidence.summaryHtmlPath,
        operationsJsonPath: evidence.operationsJsonPath,
        operationsCsvPath: evidence.operationsCsvPath,
        checksumManifestPath: evidence.checksumManifestPath,
        checksumManifestRelativePath: evidence.checksumManifestRelativePath,
        checksumEntryCount: evidence.checksumEntryCount,
        artifactSha256Path: evidence.artifactSha256Path,
        artifactSha256: evidence.artifactSha256,
        generatedAtMs: evidence.generatedAtMs,
        eventCount: evidence.eventCount,
        stepEventCount: evidence.stepEventCount,
        videoStreamCount: evidence.videoStreamCount,
        videoSegmentCount: evidence.videoSegmentCount,
        playableVideoSegmentCount: evidence.playableVideoSegmentCount,
        copiedFileCount: evidence.copiedFileCount,
        copiedBytes: evidence.copiedBytes,
      };
    }

    const safeInput = this.buildSafeReportInput(input);
    return exportShadowRecorderReport(safeInput, this.getBuffer());
  }

  public buildSafeReportInput(input: ReqCaseShadowRecorderExportInput): ReqCaseShadowRecorderExportInput {
    return {
      ...input,
      targetDir: this.resolveSafeReportDir(input.targetDir),
    };
  }

  public async exportTuningSnapshot(
    input: ReqCaseShadowRecorderTuningSnapshotExportInput,
  ): Promise<ReqCaseShadowRecorderTuningSnapshotExportResult> {
    const safeInput = {
      ...input,
      targetDir: this.resolveSafeReportDir(input.targetDir),
    };

    try {
      return await exportTuningSnapshotInUtilityProcess(safeInput);
    } catch (utilityError) {
      console.warn('[utility-maintenance] fallback to main process tuning snapshot export:', utilityError);
      return exportTuningSnapshot(safeInput);
    }
  }
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import type {
  RecorderConfigPayload,
  RecorderPersistedSettings,
  RecorderRuntimeHealth,
  RecorderTuningProfile,
  TestSessionPlaybackFocus,
} from '../../types/contracts';
import { GlobalErrorBanner } from '../app/GlobalErrorBanner';
import { TopBar } from '../app/TopBar';
import { cloneConfig, countUnsavedConfigChanges } from '../app/config-baseline';
import {
  useAvailableDisplays,
  useExportProgressToast,
} from '../app/recorder-page-effects';
import { ToastBanner, useToast } from '../app/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RecorderPlaybackStage } from '../components/RecorderPlaybackStage';
import { HistoryExportMenu } from '../features/evidence/HistoryExportMenu';
import {
  RecordingReviewPanel,
  type ReviewSessionCacheEntry,
  type ReviewSheetTab,
} from '../features/evidence/RecordingReviewPanel';
import { SessionListRail } from '../features/evidence/SessionListRail';
import {
  SettingsWorkspace,
  type ConfigApplyFeedback,
  type SettingsNavId,
} from '../features/settings/SettingsWorkspace';
import styles from './RecorderPage.module.css';
import { useRecorderBootstrap } from '../hooks/useRecorderBootstrap';
import { useRecorderDashboardSnapshot } from '../hooks/useRecorderDashboardSnapshot';
import { useRecorderRuntime } from '../hooks/useRecorderRuntime';
import { useTuningAdvisor } from '../hooks/useTuningAdvisor';
import { useTheme } from '../hooks/useTheme';
import {
  createRecorderRuntimeInput,
  createTuningAdvisorInput,
  isSemanticRecordingEnabled,
} from '../lib/recorder-page-bindings';
import { DEFAULT_CONFIG } from '../lib/tuning-advisor';
import { toUiErrorMessage } from '../lib/ui-error';
import { resolveVideoEncoderSummary } from '../lib/video-encoder-summary';

const IDLE_CONFIG_APPLY_FEEDBACK: ConfigApplyFeedback = {
  status: 'idle',
  message: '参数调整后，可保存并应用到当前录制内核。',
};

function formatRangeShort(range: { startMs: number; endMs: number } | null): string | undefined {
  if (!range) return undefined;
  const durationSec = Math.max(0, Math.round((range.endMs - range.startMs) / 1000));
  return `${durationSec}s`;
}

export function RecorderPage() {
  const theme = useTheme();
  const [activeTab, setActiveTab] = useState<'main' | 'settings'>('main');
  const [config, setConfig] = useState<RecorderConfigPayload>(DEFAULT_CONFIG);
  const [baselineConfig, setBaselineConfig] = useState<RecorderConfigPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [configApplyFeedback, setConfigApplyFeedback] = useState<ConfigApplyFeedback>(IDLE_CONFIG_APPLY_FEEDBACK);
  const [playbackFocus, setPlaybackFocus] = useState<TestSessionPlaybackFocus | null>(null);
  const { availableDisplays, displaysLoading, refreshDisplays } = useAvailableDisplays(activeTab);
  const [settingsNav, setSettingsNav] = useState<SettingsNavId>('capture');
  const [reviewWallClockMs, setReviewWallClockMs] = useState<number | null>(null);
  const [historySelection, setHistorySelection] = useState<string[]>([]);
  const [selectionRevealSeq, setSelectionRevealSeq] = useState(0);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [sessionSheetOpen, setSessionSheetOpen] = useState(false);
  const [reviewSheetOpen, setReviewSheetOpen] = useState(false);
  const [reviewSheetTab, setReviewSheetTab] = useState<ReviewSheetTab>('steps');
  const [showIdleLaunchpad, setShowIdleLaunchpad] = useState(false);
  const [reproOpenSeq, setReproOpenSeq] = useState(0);
  const [selectionRange, setSelectionRange] = useState<{ startMs: number; endMs: number } | null>(null);
  const [externalSelectionRange, setExternalSelectionRange] = useState<{ startMs: number; endMs: number; seq: number } | null>(null);
  const externalSelectionSeqRef = useRef(0);
  const [streamOptions, setStreamOptions] = useState<Array<{ streamId: string; displayLabel: string }>>([]);
  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);
  const [streamOverrideId, setStreamOverrideId] = useState<string | null>(null);
  const [runtimeHealth, setRuntimeHealth] = useState<RecorderRuntimeHealth | null>(null);
  const { toast, showToast } = useToast(2600);
  const noopHydrateFromSettings = useCallback(() => {}, []);
  const sessionSheetWrapRef = useRef<HTMLDivElement | null>(null);
  const reviewSessionCacheRef = useRef<Map<string, ReviewSessionCacheEntry>>(new Map());

  const unsavedCount = useMemo(
    () => countUnsavedConfigChanges(config, baselineConfig),
    [config, baselineConfig],
  );

  const handleConfigCommitted = useCallback((committed: RecorderConfigPayload) => {
    setBaselineConfig(cloneConfig(committed));
  }, []);

  const runtime = useRecorderRuntime({
    ...createRecorderRuntimeInput({
      config,
      toUiErrorMessage,
      setError,
    }),
    onConfigCommitted: handleConfigCommitted,
  });

  const tuning = useTuningAdvisor({
    ...createTuningAdvisorInput({
      config,
      setConfig,
      metrics: runtime.metrics,
      toUiErrorMessage,
      setError,
    }),
    onConfigCommitted: handleConfigCommitted,
  });

  const handleHydrateTuningFromSettings = useCallback(
    (settings: RecorderPersistedSettings | null | undefined) => {
      tuning.hydrateFromSettings(settings);
      setBaselineConfig(
        cloneConfig({ ...DEFAULT_CONFIG, ...(settings?.config ?? {}) }),
      );
    },
    [tuning.hydrateFromSettings],
  );

  const handleBootstrapError = useCallback((message: string) => {
    setError(message);
    setBaselineConfig((current) => current ?? cloneConfig(DEFAULT_CONFIG));
  }, []);

  useRecorderBootstrap({
    setConfig,
    setMetrics: runtime.setMetrics,
    hydrateTuningFromSettings: handleHydrateTuningFromSettings,
    hydrateBenchmarkFromSettings: noopHydrateFromSettings,
    hydrateQueueFromSettings: noopHydrateFromSettings,
    setError: handleBootstrapError,
    toUiErrorMessage,
  });

  const handleDiscardConfig = useCallback(() => {
    if (baselineConfig) {
      setConfig(cloneConfig(baselineConfig));
    }
  }, [baselineConfig]);

  const dashboard = useRecorderDashboardSnapshot({
    enabled: activeTab === 'main',
    isRecording: runtime.isRecording,
    playbackFocus,
    onError: setError,
    toUiErrorMessage,
  });

  const encoderSummary = resolveVideoEncoderSummary({
    streams: dashboard.videoStreams,
    segments: dashboard.recentSegments,
  });

  useExportProgressToast(showToast);

  async function runBusyTask(task: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError('');
    try {
      await task();
      return true;
    } catch (err) {
      setError(toUiErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleStart(): Promise<boolean> {
    const ok = await runBusyTask(runtime.startRecording);
    if (ok) {
      setShowIdleLaunchpad(false);
      setSessionSheetOpen(false);
      setPlaybackFocus(null);
      setSelectionRange(null);
    }
    return ok;
  }

  async function handleStop(): Promise<boolean> {
    return runBusyTask(runtime.stopRecording);
  }

  async function handleHideToTray(): Promise<boolean> {
    return runBusyTask(runtime.hideToTray);
  }

  async function handleRecPillClick(): Promise<void> {
    if (busy) return;
    if (!runtime.isRecording) {
      if (await handleStart()) showToast('已开始新录制会话');
      return;
    }
    if (runtime.isPaused) {
      if (await runBusyTask(runtime.resumeRecording)) showToast('录制已继续');
      return;
    }
    if (await runBusyTask(runtime.pauseRecording)) showToast('录制已暂停');
  }

  async function handleApplyConfig(): Promise<void> {
    setBusy(true);
    setError('');
    setConfigApplyFeedback({ status: 'saving', message: '正在保存配置并同步到录制内核...' });
    try {
      await runtime.applyConfig();
      setConfigApplyFeedback({ status: 'success', message: '配置已保存并应用到录制内核。' });
      showToast('配置已成功保存并同步至录制内核');
    } catch (applyError) {
      const message = toUiErrorMessage(applyError);
      setConfigApplyFeedback({ status: 'error', message: `配置保存失败：${message}` });
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleAutoApply(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    await runBusyTask(() => tuning.toggleAutoApply(event.target.checked));
  }

  async function handleApplyProfile(profile: RecorderTuningProfile): Promise<void> {
    await runBusyTask(() => tuning.applyProfile(profile));
  }

  useEffect(() => {
    if (configApplyFeedback.status !== 'success') return () => undefined;
    const timer = window.setTimeout(() => setConfigApplyFeedback(IDLE_CONFIG_APPLY_FEEDBACK), 2600);
    return () => clearTimeout(timer);
  }, [configApplyFeedback.status]);

  // Close floating Session Sheet on outside click (unless selecting multiple sessions)
  useEffect(() => {
    if (!sessionSheetOpen || isSelectionMode) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (sessionSheetWrapRef.current?.contains(target)) return;
      if (target.closest('[data-session-sheet-trigger]')) return;
      setSessionSheetOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [isSelectionMode, sessionSheetOpen]);

  // Close floating sheets on Escape when no modal dialog or input is active
  useEffect(() => {
    if (activeTab !== 'main' || (!sessionSheetOpen && !reviewSheetOpen)) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName?.toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (sessionSheetOpen) {
        event.preventDefault();
        setSessionSheetOpen(false);
      } else if (reviewSheetOpen) {
        event.preventDefault();
        setReviewSheetOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, reviewSheetOpen, sessionSheetOpen]);

  const actionStateRef = useRef({
    isRecording: runtime.isRecording,
    busy,
    handleStart,
    handleStop,
  });
  actionStateRef.current = {
    isRecording: runtime.isRecording,
    busy,
    handleStart,
    handleStop,
  };

  useEffect(() => {
    const unbindStart = window.reqcaseShadowRecorder.onActionStart(() => {
      const current = actionStateRef.current;
      if (!current.isRecording && !current.busy) void current.handleStart();
    });
    const unbindStop = window.reqcaseShadowRecorder.onActionStop(() => {
      const current = actionStateRef.current;
      if (current.isRecording && !current.busy) void current.handleStop();
    });
    const unbindShortcutStatus = window.reqcaseShadowRecorder.onShortcutStatus?.((status) => {
      showToast(status.body, status.tone);
    });
    const refreshHealth = () => {
      void window.reqcaseShadowRecorder.getRuntimeHealth?.()
        .then((health) => {
          if (health) setRuntimeHealth(health);
        })
        .catch(() => undefined);
    };
    refreshHealth();
    const unbindSessionsChanged = window.reqcaseShadowRecorder.onSessionsChanged?.(() => {
      refreshHealth();
    });
    return () => {
      unbindStart();
      unbindStop();
      unbindShortcutStatus?.();
      unbindSessionsChanged?.();
    };
  }, [showToast]);

  useEffect(() => {
    const validIds = new Set(dashboard.sessions.map((session) => session.sessionId));
    setHistorySelection((current) => {
      const next = current.filter((id) => validIds.has(id));
      return next.length === current.length ? current : next;
    });
  }, [dashboard.sessions]);

  const currentSession = dashboard.selectedSession ?? dashboard.playbackSession ?? dashboard.activeSession;
  const historicalSessionIds = dashboard.sessions
    .filter((session) => session.status !== 'active' && session.status !== 'paused')
    .map((session) => session.sessionId);

  useEffect(() => {
    setReviewWallClockMs(null);
    setSelectionRange(null);
    setExternalSelectionRange(null);
    setStreamOverrideId(null);
  }, [currentSession?.sessionId]);

  const hasDefectEvents = useMemo(
    () => dashboard.events.some((ev) => ev.eventType === 'defect_marked'),
    [dashboard.events],
  );

  const recPillState = !runtime.isRecording ? 'idle' : runtime.isPaused ? 'paused' : 'recording';
  const recPillLabel = !runtime.isRecording ? '待机就绪' : runtime.isPaused ? '已暂停' : '录制中';
  const recPillAction = !runtime.isRecording ? '开始录制' : runtime.isPaused ? '继续录制' : '暂停录制';

  async function handleDeleteSelectedSessions(): Promise<void> {
    if (historySelection.length === 0 || busy) return;
    const toDelete = [...historySelection];
    setDeleteConfirmOpen(false);
    setBusy(true);
    try {
      const result = await dashboard.deleteSessions(toDelete);
      if (result.skipped.length > 0) {
        setIsSelectionMode(true);
        setHistorySelection(result.skipped);
        setSelectionRevealSeq((n) => n + 1);
        showToast(
          `已删除 ${result.deleted.length} 条，${result.skipped.length} 条跳过（正在使用或只读）`,
          'warning',
        );
      } else {
        setHistorySelection([]);
        setIsSelectionMode(false);
        showToast(
          result.deleted.length > 1
            ? `已删除 ${result.deleted.length} 条历史会话`
            : '已删除历史会话',
          'success',
        );
      }
    } catch (err) {
      setError(toUiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleExportCurrentSession(options?: {
    range?: { startMs: number; endMs: number };
    clipMode?: 'precise' | 'fast';
  }): Promise<void> {
    const session = currentSession;
    if (!session || !window.reqcaseShadowRecorder.exportTestSessionEvidence) {
      showToast('当前没有可导出的会话');
      return;
    }
    setBusy(true);
    try {
      const baseName = session.name?.trim() || session.sessionId;
      const bundleName = options?.range ? `${baseName}-clip` : baseName;
      await window.reqcaseShadowRecorder.exportTestSessionEvidence({
        sessionId: session.sessionId,
        outputMode: 'zip',
        bundleName,
        targetDir: '',
        zipFileName: `${bundleName}.zip`,
        privacyAcknowledgedAt: new Date().toISOString(),
        range: options?.range,
        clipMode: options?.clipMode,
      });
    } catch {
      // 完成、取消和失败只由导出进度通知显示一次。
    } finally {
      setBusy(false);
    }
  }

  async function handleExportReport(kind: 'html' | 'pdf'): Promise<void> {
    const api = window.reqcaseShadowRecorder;
    const method = kind === 'pdf' ? api.exportPdf : api.exportReport;
    if (!currentSession || typeof method !== 'function') {
      setError('当前环境不能导出报告');
      return;
    }
    const baseName = currentSession.name?.trim() || currentSession.sessionId;
    setBusy(true);
    try {
      const result = await method({
        sessionId: currentSession.sessionId,
        targetDir: '',
        title: selectionRange ? `${baseName}-clip` : baseName,
        range: selectionRange ?? undefined,
      });
      const outPath = kind === 'pdf'
        ? (result as { pdfPath?: string }).pdfPath ?? result.htmlPath
        : result.htmlPath;
      showToast(`已导出${kind === 'pdf' ? ' PDF ' : ' HTML '}报告：${outPath}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(msg)) showToast('已取消导出', 'info');
      else setError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleExportDefectPack(): Promise<void> {
    const api = window.reqcaseShadowRecorder;
    if (!currentSession || !api.exportTestDefectPack) {
      setError('当前环境不能导出缺陷包');
      return;
    }
    setBusy(true);
    try {
      const res = await api.exportTestDefectPack({
        sessionId: currentSession.sessionId,
        preWindowSeconds: config.defectPreWindowSeconds,
        postWindowSeconds: config.defectPostWindowSeconds,
      });
      showToast(`缺陷包已导出: ${res.packDir || res.reproStepsPath}`, 'success');
    } catch (err) {
      setError(toUiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const handleStreamOptionsChange = useCallback(
    (opts: Array<{ streamId: string; displayLabel: string }>, nextActiveId: string | null) => {
      setStreamOptions((prev) => {
        if (
          prev.length === opts.length &&
          prev.every(
            (item, idx) =>
              item.streamId === opts[idx]?.streamId &&
              item.displayLabel === opts[idx]?.displayLabel,
          )
        ) {
          return prev;
        }
        return opts;
      });
      setActiveStreamId(nextActiveId);
    },
    [],
  );

  const handleReviewWallClockChange = useCallback((next: number | null) => {
    setReviewWallClockMs((prev) =>
      prev !== null && next !== null && Math.abs(next - prev) < 500 ? prev : next,
    );
  }, []);

  const handleOpenReviewSheet = useCallback((tab: ReviewSheetTab) => {
    setReviewSheetTab(tab);
    setReviewSheetOpen(true);
  }, []);

  const streamSelectNode =
    !showIdleLaunchpad && !runtime.isRecording && streamOptions.length > 1 ? (
      <select
        className={styles.topStreamSelect}
        aria-label="切换显示流"
        value={activeStreamId ?? ''}
        onChange={(e) => {
          setPlaybackFocus(null);
          setStreamOverrideId(e.target.value);
        }}
      >
        {streamOptions.map((opt) => (
          <option key={opt.streamId} value={opt.streamId}>
            {opt.displayLabel}
          </option>
        ))}
      </select>
    ) : null;

  const exportMenuNode = (
    <HistoryExportMenu
      variant="ghost"
      disabled={busy || !currentSession}
      isExporting={busy}
      hasSegment={Boolean(selectionRange)}
      segmentLabel="导出时间轴选区"
      rangeHint={formatRangeShort(selectionRange)}
      onExportAll={() => { void handleExportCurrentSession(); }}
      onExportSegment={
        selectionRange
          ? () => { void handleExportCurrentSession({ range: selectionRange, clipMode: 'precise' }); }
          : undefined
      }
      onExportDefectPack={() => { void handleExportDefectPack(); }}
      onExportReport={() => { void handleExportReport('html'); }}
      onExportPdf={() => { void handleExportReport('pdf'); }}
      onOpenRepro={() => {
        setReviewSheetOpen(true);
        setReviewSheetTab('defects');
        setReproOpenSeq((n) => n + 1);
      }}
    />
  );

  return (
    <main className="layout">
      <section className="workspace-shell workspace-shell-mvp">
        <div className="app-shell">
          {activeTab === 'main' ? (
            <TopBar
              activeTab={activeTab}
              onSelectTab={(tab) => {
                setSessionSheetOpen(false);
                setReviewSheetOpen(false);
                setActiveTab(tab);
              }}
              historicalSessionCount={historicalSessionIds.length}
              recPillState={recPillState}
              recPillLabel={recPillLabel}
              recPillAction={recPillAction}
              isRecording={runtime.isRecording}
              isPaused={runtime.isPaused}
              recordingStartedAtMs={dashboard.activeSession?.startedAtMs}
              unsavedCount={unsavedCount}
              diskFreeBytes={runtimeHealth?.diskFreeBytes}
              diskLowWarning={runtimeHealth?.diskLowWarning}
              onOpenStorageSettings={() => {
                setSettingsNav('recording');
                setActiveTab('settings');
              }}
              busy={busy}
              onRecPillClick={() => {
                void handleRecPillClick();
              }}
              onStopClick={() => {
                void handleStop().then((ok) => {
                  if (ok) showToast('录制已停止，最近切片已自动入库');
                });
              }}
              onFloatingIslandClick={() => {
                void handleHideToTray().then((ok) => {
                  if (ok) showToast('已唤起桌面极简透明悬浮窗');
                });
              }}
              themeResolved={theme.resolved}
              themeLabel={theme.label}
              onCycleTheme={theme.cycleMode}
              currentSessionTitle={
                showIdleLaunchpad
                  ? '新建录制'
                  : currentSession?.name?.trim() || (runtime.isRecording ? '正在录制' : '影子录制器')
              }
              sessionSheetOpen={sessionSheetOpen}
              onToggleSessionSheet={() => setSessionSheetOpen((open) => !open)}
              reviewSheetOpen={reviewSheetOpen}
              reviewHasDefects={hasDefectEvents}
              onToggleReviewSheet={() => setReviewSheetOpen((open) => !open)}
              streamSelectNode={streamSelectNode}
              exportMenuNode={exportMenuNode}
            />
          ) : null}

          <GlobalErrorBanner message={error} onDismiss={() => setError('')} />

          <div className="app-tab-panels">
            {activeTab === 'main' ? (
              <section
                className={styles.canvasPanel}
                role="tabpanel"
                id="panel-main"
              >
                <RecorderPlaybackStage
                  isRecording={runtime.isRecording}
                  isPaused={runtime.isPaused}
                  loading={dashboard.loading}
                  metrics={runtime.metrics}
                  resourceUsage={runtime.resourceUsage}
                  activeSession={dashboard.activeSession}
                  playbackSession={currentSession}
                  videoStreams={dashboard.videoStreams}
                  recentSegments={dashboard.recentSegments}
                  matchedSegments={dashboard.matchedSegments}
                  playbackFocus={playbackFocus}
                  timelineEvents={dashboard.events}
                  config={config}
                  onNotice={showToast}
                  onMarked={() => { void dashboard.refresh(); }}
                  onPlaybackFocusChange={setPlaybackFocus}
                  onExportSession={handleExportCurrentSession}
                  isExporting={busy}
                  onClearEvents={async () => {
                    await dashboard.clearEvents();
                    showToast('已清除当前事件流');
                  }}
                  showIdleLaunchpad={showIdleLaunchpad && !runtime.isRecording}
                  onExitIdleLaunchpad={() => setShowIdleLaunchpad(false)}
                  onStartRecording={() => {
                    void handleStart().then((ok) => {
                      if (ok) showToast('已开始新录制会话');
                    });
                  }}
                  onPauseOrResume={() => {
                    void handleRecPillClick();
                  }}
                  onStopRecording={() => {
                    void handleStop().then((ok) => {
                      if (ok) showToast('录制已停止，最近切片已自动入库');
                    });
                  }}
                  onFloatingIslandClick={() => {
                    void handleHideToTray().then((ok) => {
                      if (ok) showToast('已唤起桌面极简透明悬浮窗');
                    });
                  }}
                  onConfigQuickChange={(updater) => setConfig(updater)}
                  onOpenAudioSettings={() => {
                    showToast('开启音频录制前请先在设置中确认隐私告知', 'info');
                    setSettingsNav('capture');
                    setActiveTab('settings');
                  }}
                  availableDisplays={availableDisplays}
                  onCurrentWallClockChange={reviewSheetOpen ? handleReviewWallClockChange : undefined}
                  onOpenReviewSheet={handleOpenReviewSheet}
                  externalSelectionRange={externalSelectionRange}
                  onTimelineSelectionChange={setSelectionRange}
                  selectedStreamIdOverride={streamOverrideId}
                  onStreamOptionsChange={handleStreamOptionsChange}
                />

                {/* Floating Left Session Library Sheet */}
                <div ref={sessionSheetWrapRef}>
                  <SessionListRail
                    floating
                    isOpen={sessionSheetOpen}
                    onClose={() => setSessionSheetOpen(false)}
                    onNewRecording={() => {
                      setSessionSheetOpen(false);
                      setReviewSheetOpen(false);
                      setShowIdleLaunchpad(true);
                    }}
                    sessions={dashboard.sessions}
                    selectedSessionId={dashboard.selectedSessionId}
                    activeSessionId={dashboard.activeSession?.sessionId ?? null}
                    onSelectSession={(sessionId) => {
                      setPlaybackFocus(null);
                      setSelectionRange(null);
                      dashboard.selectSession(sessionId);
                      setShowIdleLaunchpad(false);
                      if (!isSelectionMode) setSessionSheetOpen(false);
                    }}
                    selection={historySelection}
                    selectionRevealSeq={selectionRevealSeq}
                    onSelectionChange={setHistorySelection}
                    isSelectionMode={isSelectionMode}
                    onToggleSelectionMode={setIsSelectionMode}
                    onDeleteSelected={() => {
                      if (historySelection.length > 0 && !busy) setDeleteConfirmOpen(true);
                    }}
                    busy={busy}
                    onCopyNotice={showToast}
                  />
                </div>

                {/* Floating Right Single-Column Review Sheet (does NOT unmount <video>!) */}
                {reviewSheetOpen ? (
                  <aside className={styles.reviewSheet} aria-label="审查抽屉">
                    <RecordingReviewPanel
                      sheetMode
                      activeSheetTab={reviewSheetTab}
                      onSheetTabChange={setReviewSheetTab}
                      onCloseSheet={() => setReviewSheetOpen(false)}
                      session={currentSession}
                      isRecording={runtime.isRecording}
                      enabled
                      semanticEnabled={isSemanticRecordingEnabled(config)}
                      preWindowSeconds={config.defectPreWindowSeconds}
                      postWindowSeconds={config.defectPostWindowSeconds}
                      currentWallClockMs={reviewWallClockMs}
                      onPlaybackFocusChange={setPlaybackFocus}
                      onSelectRangeForExport={(range) => {
                        externalSelectionSeqRef.current += 1;
                        setExternalSelectionRange({
                          ...range,
                          seq: externalSelectionSeqRef.current,
                        });
                        showToast('已将缺陷时间窗设为导出选区');
                      }}
                      onError={setError}
                      toUiErrorMessage={toUiErrorMessage}
                      onOpenSettings={() => {
                        setSettingsNav('privacy');
                        setActiveTab('settings');
                      }}
                      onMetaSaved={() => { void dashboard.refresh(); }}
                      onNotice={showToast}
                      encoderSummary={encoderSummary}
                      metrics={runtime.metrics}
                      resourceUsage={runtime.resourceUsage}
                      reproOpenSeq={reproOpenSeq}
                      sessionCacheRef={reviewSessionCacheRef}
                    />
                  </aside>
                ) : null}
              </section>
            ) : null}

            {activeTab === 'settings' ? (
              <section
                role="tabpanel"
                id="panel-settings"
                className={styles.panelFill}
              >
                <SettingsWorkspace
                  config={config}
                  setConfig={setConfig}
                  unsavedCount={unsavedCount}
                  onApplyConfig={handleApplyConfig}
                  onDiscardConfig={handleDiscardConfig}
                  onRestoreDefaults={() => setConfig(cloneConfig(DEFAULT_CONFIG))}
                  activeNav={settingsNav}
                  onSelectNav={setSettingsNav}
                  recommendation={tuning.recommendation}
                  profileLabels={tuning.profileLabels}
                  autoApplyRecommendedOnStartup={tuning.autoApplyRecommendedOnStartup}
                  availableDisplays={availableDisplays}
                  displaysLoading={displaysLoading}
                  onRefreshDisplays={() => { void refreshDisplays(); }}
                  onToggleAutoApply={handleToggleAutoApply}
                  onApplyProfile={handleApplyProfile}
                  busy={busy}
                  error=""
                  applyFeedback={configApplyFeedback}
                  encoderSummary={encoderSummary}
                  onClose={() => setActiveTab('main')}
                  onFloatingIslandClick={() => {
                    void handleHideToTray().then((ok) => {
                      if (ok) showToast('已唤起桌面极简透明悬浮窗');
                    });
                  }}
                  themeResolved={theme.resolved}
                  themeLabel={theme.label}
                  onCycleTheme={theme.cycleMode}
                />
              </section>
            ) : null}
          </div>
          <ToastBanner toast={toast} />
          <ConfirmDialog
            open={deleteConfirmOpen}
            title="删除历史会话？"
            description={`将永久删除所选 ${historySelection.length} 条历史会话。正在录制、使用中或只读的会话会被跳过。`}
            confirmLabel="删除会话"
            busy={busy}
            onCancel={() => setDeleteConfirmOpen(false)}
            onConfirm={() => { void handleDeleteSelectedSessions(); }}
          />
        </div>
      </section>
    </main>
  );
}

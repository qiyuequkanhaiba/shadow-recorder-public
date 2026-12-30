import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, SyntheticEvent } from 'react';

import type {
  RecorderConfigPayload,
  RecorderMetrics,
  RecorderResourceUsage,
  TestSessionDisplayTarget,
  TestSessionPlaybackFocus,
  TestSessionState,
  TestSessionTimelineEvent,
  TestSessionVideoSegment,
  TestSessionVideoStream,
} from '../../types/contracts';
import {
  clampNumber,
  computeCoordinateMapping,
  formatDateTime,
} from '../features/player/coordinate-mapping';
import { useContinuousPlayback } from '../features/player/useContinuousPlayback';
import { usePlaybackStreams } from '../features/player/usePlaybackStreams';
import { useVideoElementController } from '../features/player/useVideoElementController';
import {
  useAutoHideControls,
  useElementSize,
  useInitialLoadingGate,
  useSessionStepsAndOperations,
  useWorkbenchShortcuts,
} from '../features/player/workbench-hooks';
import styles from '../features/player/Workbench.module.css';
import { WorkbenchHudOverlay } from '../features/player/WorkbenchHudOverlay';
import { WorkbenchTransportDock } from '../features/player/WorkbenchTransportDock';
import { WorkbenchViewportContent } from '../features/player/WorkbenchViewportContent';
import { useDocumentVisibility } from '../hooks/useDocumentVisibility';
import { selectionToWallClockRange, type TimelineExportSelection } from '../lib/export-range';
import { frameStepMs, nextPlaybackRate, playbackFrameRate } from '../lib/playback-review';
import { appendNoteForActiveQuickDefect } from '../lib/quick-defect-fallback';
import { resolveVideoEncoderSummary } from '../lib/video-encoder-summary';
import type { CoordinateMappingResult, SelectedTimelineItem } from './StudioDrawer';
import { StudioTimelineDock } from './StudioTimelineDock';

const PLAYBACK_LOCKED_NOTICE = '暂停或停止后可回放';

export type RecorderPlaybackStageProps = {
  isRecording: boolean;
  isPaused: boolean;
  metrics: RecorderMetrics | null;
  resourceUsage: RecorderResourceUsage | null;
  activeSession: TestSessionState | null;
  playbackSession: TestSessionState | null;
  videoStreams: TestSessionVideoStream[];
  recentSegments: TestSessionVideoSegment[];
  matchedSegments: TestSessionVideoSegment[];
  playbackFocus?: TestSessionPlaybackFocus | null;
  timelineEvents?: TestSessionTimelineEvent[];
  config?: RecorderConfigPayload;
  onNotice?: (message: string) => void;
  onMarked?: () => void;
  onPlaybackFocusChange?: (focus: TestSessionPlaybackFocus | null) => void;
  onExportSession?: (options?: {
    range?: { startMs: number; endMs: number };
    clipMode?: 'precise' | 'fast';
  }) => Promise<void>;
  isExporting?: boolean;
  onClearEvents?: () => Promise<void> | void;
  loading?: boolean;
  /* Single-canvas optional props */
  showIdleLaunchpad?: boolean;
  onExitIdleLaunchpad?: () => void;
  onStartRecording?: () => void;
  onPauseOrResume?: () => void;
  onStopRecording?: () => void;
  onFloatingIslandClick?: () => void;
  onConfigQuickChange?: (updater: (c: RecorderConfigPayload) => RecorderConfigPayload) => void;
  onOpenAudioSettings?: () => void;
  availableDisplays?: TestSessionDisplayTarget[];
  onCurrentWallClockChange?: (wallClockMs: number | null) => void;
  onOpenReviewSheet?: (tab: 'steps' | 'defects' | 'info') => void;
  externalSelectionRange?: { startMs: number; endMs: number; seq?: number } | null;
  onTimelineSelectionChange?: (wallRange: { startMs: number; endMs: number } | null) => void;
  selectedStreamIdOverride?: string | null;
  onStreamOptionsChange?: (options: Array<{ streamId: string; displayLabel: string }>, activeStreamId: string | null) => void;
};

export function RecorderPlaybackStage(props: RecorderPlaybackStageProps) {
  const pageVisible = useDocumentVisibility();
  const controller = useVideoElementController();
  const {
    videoRef,
    playbackRate,
    isFullscreen,
    errorMessage: playerError,
    setCustomError: setPlayerError,
    clearError,
  } = controller;

  const playerRootRef = useRef<HTMLDivElement | null>(null);
  const quickDefectPendingRef = useRef(false);

  const [isQuickDefectPending, setIsQuickDefectPending] = useState(false);
  const [telemetryCollapsed, setTelemetryCollapsed] = useState(true);
  const [proTimelineOpen, setProTimelineOpen] = useState(false);
  const [timelineSelection, setTimelineSelection] = useState<TimelineExportSelection | null>(null);
  const [isLoopingSelection, setIsLoopingSelection] = useState(false);
  const [selectedItem, setSelectedItem] = useState<SelectedTimelineItem | null>(null);
  const [videoNaturalSize, setVideoNaturalSize] = useState({ width: 0, height: 0 });

  const currentSessionId = props.activeSession?.sessionId || props.playbackSession?.sessionId || null;
  const isInitialLoading = useInitialLoadingGate(currentSessionId, props.loading, props.recentSegments.length);
  const isLiveWriting = props.isRecording && !props.isPaused;

  const { semanticSteps, operations } = useSessionStepsAndOperations(
    currentSessionId,
    props.timelineEvents?.length,
  );

  const streams = usePlaybackStreams({
    recentSegments: props.recentSegments,
    matchedSegments: props.matchedSegments,
    videoStreams: props.videoStreams,
  });
  const {
    continuousSegments,
    activeStreamId,
    selectedStream,
    availablePlaybackStreams,
    setSelectedStreamId,
  } = streams;

  const playback = useContinuousPlayback({
    controller,
    continuousSegments,
    playableMatchedSegments: streams.playableMatchedSegments,
    playbackFocus: props.playbackFocus,
    isRecording: props.isRecording,
    isPaused: props.isPaused,
    pageVisible,
    timelineSelection,
    isLoopingSelection,
  });
  const { globalPlaybackMs, isPlaybackRunning, activeContinuousSegment, totalDurationMs, seekToPlaybackTime } =
    playback;

  const resetPlaybackRef = useRef(playback.resetPlayback);
  resetPlaybackRef.current = playback.resetPlayback;
  const seekToPlaybackTimeRef = useRef(seekToPlaybackTime);
  seekToPlaybackTimeRef.current = seekToPlaybackTime;
  const continuousSegmentsRef = useRef(continuousSegments);
  continuousSegmentsRef.current = continuousSegments;
  const lastAppliedExternalRangeRef = useRef<{ startMs: number; endMs: number; seq?: number } | null>(null);
  const wasPlayingBeforePlayheadScrubRef = useRef(false);

  useEffect(() => {
    if (
      props.selectedStreamIdOverride &&
      props.selectedStreamIdOverride !== activeStreamId
    ) {
      setSelectedStreamId(props.selectedStreamIdOverride);
      resetPlaybackRef.current();
    }
  }, [props.selectedStreamIdOverride, activeStreamId, setSelectedStreamId]);

  useEffect(() => {
    props.onStreamOptionsChange?.(availablePlaybackStreams, activeStreamId);
  }, [props.onStreamOptionsChange, activeStreamId, availablePlaybackStreams]);

  const { controlsVisible, scheduleHideControls, revealControls } = useAutoHideControls(
    isFullscreen,
    isPlaybackRunning,
  );

  useEffect(() => {
    setTimelineSelection(null);
  }, [currentSessionId]);

  // Apply external selection range ONCE per explicit request (e.g., from Defects tab "设为选区")
  useEffect(() => {
    const ext = props.externalSelectionRange;
    const segments = continuousSegmentsRef.current;
    if (!ext || segments.length === 0 || ext === lastAppliedExternalRangeRef.current) return;
    lastAppliedExternalRangeRef.current = ext;
    const toPlayback = (wallMs: number): number => {
      const exact = segments.find((s) => wallMs >= s.startedAtMs && wallMs <= s.endedAtMs);
      if (exact) {
        return exact.accumulatedStartMs + clampNumber(wallMs - exact.startedAtMs, 0, Math.max(exact.durationMs, 0));
      }
      if (wallMs < segments[0]!.startedAtMs) return 0;
      return segments.at(-1)!.accumulatedEndMs;
    };
    const inMs = toPlayback(ext.startMs);
    const outMs = toPlayback(ext.endMs);
    setTimelineSelection({ inPlaybackMs: Math.min(inMs, outMs), outPlaybackMs: Math.max(inMs, outMs) });
    seekToPlaybackTimeRef.current(Math.min(inMs, outMs));
  }, [continuousSegments.length, props.externalSelectionRange]);

  // Report current wall clock timestamp for Review Sheet sync
  useEffect(() => {
    if (!props.onCurrentWallClockChange) return;
    if (!activeContinuousSegment) {
      props.onCurrentWallClockChange(null);
      return;
    }
    const offset = clampNumber(
      globalPlaybackMs - activeContinuousSegment.accumulatedStartMs,
      0,
      Math.max(activeContinuousSegment.durationMs, 0),
    );
    props.onCurrentWallClockChange(activeContinuousSegment.startedAtMs + offset);
  }, [activeContinuousSegment, globalPlaybackMs, props.onCurrentWallClockChange]);

  // Report wall-clock selection range upward for unified TopBar Export menu
  useEffect(() => {
    if (!props.onTimelineSelectionChange) return;
    if (!timelineSelection || continuousSegments.length === 0) {
      props.onTimelineSelectionChange(null);
      return;
    }
    props.onTimelineSelectionChange(selectionToWallClockRange(timelineSelection, continuousSegments));
  }, [continuousSegments, props.onTimelineSelectionChange, timelineSelection]);

  const frameDimensions = useElementSize(playerRootRef, isFullscreen);

  const encoderSummary = useMemo(() => {
    return resolveVideoEncoderSummary({
      streams: props.videoStreams,
      segments: props.recentSegments,
      preferredStreamId: activeStreamId,
    });
  }, [activeStreamId, props.recentSegments, props.videoStreams]);

  const playbackProgressPct =
    totalDurationMs > 0 ? Math.min(100, (globalPlaybackMs / totalDurationMs) * 100) : 0;
  const canRenderVideo =
    !isLiveWriting && !props.showIdleLaunchpad && continuousSegments.length > 0 && !!activeContinuousSegment?.playbackUrl;
  const canMarkQuickDefect = Boolean(
    props.activeSession?.sessionId || props.playbackSession?.sessionId || activeContinuousSegment?.sessionId,
  );

  function blockWhileLiveWriting(): boolean {
    if (!isLiveWriting) return false;
    props.onNotice?.(PLAYBACK_LOCKED_NOTICE);
    return true;
  }

  function handleTogglePlayback(): void {
    if (blockWhileLiveWriting()) return;
    playback.togglePlaybackRunning();
  }

  async function enterOrExitFullscreen(): Promise<void> {
    const root = playerRootRef.current;
    if (!root) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen();
      } else {
        setPlayerError('当前环境不支持全屏回放');
      }
    } catch {
      setPlayerError('无法切换全屏回放');
    }
  }

  function handleSeekByDelta(deltaMs: number): void {
    if (blockWhileLiveWriting() || continuousSegments.length === 0) return;
    seekToPlaybackTime(playback.globalPlaybackMsRef.current + deltaMs);
    revealControls();
  }

  function handleFrameStep(direction: -1 | 1): void {
    if (blockWhileLiveWriting()) return;
    playback.setIsPlaybackRunning(false);
    const fps = playbackFrameRate(
      props.playbackSession?.recordingProfile ?? props.activeSession?.recordingProfile,
    );
    handleSeekByDelta(frameStepMs(fps, direction));
  }

  function handleSeekBarInput(event: ChangeEvent<HTMLInputElement>): void {
    if (blockWhileLiveWriting() || continuousSegments.length === 0) return;
    seekToPlaybackTime(Number(event.target.value));
    revealControls();
  }

  function handleSetInPoint(): void {
    setTimelineSelection((prev) => ({
      inPlaybackMs: globalPlaybackMs,
      outPlaybackMs: prev ? Math.max(prev.outPlaybackMs, globalPlaybackMs) : totalDurationMs,
    }));
    props.onNotice?.('已设置入点 (In Point)');
  }

  function handleSetOutPoint(): void {
    setTimelineSelection((prev) => ({
      inPlaybackMs: prev ? Math.min(prev.inPlaybackMs, globalPlaybackMs) : 0,
      outPlaybackMs: globalPlaybackMs,
    }));
    props.onNotice?.('已设置出点 (Out Point)');
  }

  function handleToggleLoopSelection(): void {
    setIsLoopingSelection((prev) => {
      const nextVal = !prev;
      props.onNotice?.(nextVal ? '已开启选区循环预览' : '已关闭选区循环预览');
      return nextVal;
    });
  }

  function exportTimelineSelection(): Promise<void> | undefined {
    const wallRange = timelineSelection
      ? selectionToWallClockRange(timelineSelection, continuousSegments)
      : null;
    if (timelineSelection && !wallRange) {
      props.onNotice?.('无法计算选中区间的绝对时间');
      return undefined;
    }
    return props.onExportSession?.(wallRange ? { range: wallRange, clipMode: 'precise' } : undefined);
  }

  async function handleQuickDefect(customNote?: string): Promise<void> {
    if (quickDefectPendingRef.current) return;

    const segment = activeContinuousSegment;
    const sessionId =
      segment?.sessionId || props.playbackSession?.sessionId || props.activeSession?.sessionId;
    if (!sessionId) {
      const message = '当前没有可标记的会话，请先开始录制或选择历史录像';
      setPlayerError(message);
      props.onNotice?.(message);
      return;
    }

    const markedAtMs =
      segment && videoRef.current
        ? segment.startedAtMs
          + clampNumber(
            Math.round(videoRef.current.currentTime * 1000),
            0,
            Math.max(segment.durationMs ?? 0, 0),
          )
        : Date.now();
    const api = window.reqcaseShadowRecorder;
    const note = customNote?.trim() || (segment ? '回放位置瞬时打标' : '录制位置瞬时打标');

    quickDefectPendingRef.current = true;
    setIsQuickDefectPending(true);
    try {
      let marked = false;
      if (api.markTestDefect) {
        try {
          await api.markTestDefect({ sessionId, markedAtMs, note, actual: note });
          marked = true;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (!/disabled|not active|SessionNotFound|no active|not found|unavailable|not supported|bridge/i.test(message)) {
            throw error;
          }
        }
      }
      if (!marked) {
        marked = await appendNoteForActiveQuickDefect(api, {
          sessionId,
          title: note,
          message: `${note} ${formatDateTime(markedAtMs)}`,
        });
      }
      if (!marked) {
        const message = '当前会话不支持问题标记';
        setPlayerError(message);
        props.onNotice?.(message);
        return;
      }
      clearError();
      props.onNotice?.('已记录瞬时标记');
      props.onMarked?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : '标记当前位置失败';
      setPlayerError(message);
      props.onNotice?.(message);
    } finally {
      quickDefectPendingRef.current = false;
      setIsQuickDefectPending(false);
    }
  }

  useWorkbenchShortcuts({
    isRecording: props.isRecording,
    isPaused: props.isPaused,
    hasSegments: continuousSegments.length > 0,
    globalPlaybackMs,
    totalDurationMs,
    onNotice: props.onNotice,
    onTogglePlayback: handleTogglePlayback,
    onSeekByDelta: handleSeekByDelta,
    onFrameStep: handleFrameStep,
    onToggleFullscreen: () => void enterOrExitFullscreen(),
    onToggleLoopSelection: handleToggleLoopSelection,
    onSetInPoint: handleSetInPoint,
    onSetOutPoint: handleSetOutPoint,
    onClearSelection: () => {
      setTimelineSelection(null);
      props.onNotice?.('已清除选区');
    },
    onRevealControls: revealControls,
  });

  const preWindowSeconds = props.config?.defectPreWindowSeconds ?? 10;
  const postWindowSeconds = props.config?.defectPostWindowSeconds ?? 10;

  const handleSelectAction = useCallback((event: TestSessionTimelineEvent, playbackMs: number) => {
    setSelectedItem({ type: 'action', event, playbackMs });
    props.onPlaybackFocusChange?.({
      eventId: event.eventId,
      sessionId: event.sessionId,
      occurredAtMs: event.occurredAtMs,
      displayId: event.displayId,
    });
    props.onOpenReviewSheet?.('steps');
  }, [props]);

  const handleSelectDefect = useCallback((event: TestSessionTimelineEvent, playbackMs: number) => {
    setSelectedItem({ type: 'defect', event, playbackMs });
    props.onPlaybackFocusChange?.({
      eventId: event.eventId,
      sessionId: event.sessionId,
      occurredAtMs: event.occurredAtMs,
      displayId: event.displayId,
    });
    props.onOpenReviewSheet?.('defects');
  }, [props]);

  const handleVideoLoadedMetadata = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    playback.videoHandlers.onLoadedMetadata(event);
    const { videoWidth, videoHeight } = event.currentTarget;
    setVideoNaturalSize((current) =>
      current.width === videoWidth && current.height === videoHeight
        ? current
        : { width: videoWidth, height: videoHeight },
    );
  }, [playback.videoHandlers]);

  const coordinateMappingResult = useMemo<CoordinateMappingResult | null>(() => {
    return computeCoordinateMapping({
      isRecording: props.isRecording,
      isPaused: props.isPaused,
      selectedItem,
      semanticSteps,
      operations,
      selectedStream,
      videoElement: videoRef.current,
      frameDimensions,
    });
  }, [frameDimensions, operations, props.isPaused, props.isRecording, selectedItem, selectedStream, semanticSteps, videoNaturalSize, videoRef]);

  const isCleanCanvas = isLiveWriting || Boolean(props.showIdleLaunchpad) || !canRenderVideo;

  return (
    <section data-ui-scope="workbench" className={styles.stage}>
      <div className={styles.viewportShell}>
        <div
          ref={playerRootRef}
          className={`${styles.screenFrame}${isCleanCanvas ? ` ${styles.screenFrameClean}` : ''}${isFullscreen ? ` ${styles.isFullscreen}` : ''}${isFullscreen && !controlsVisible ? ` ${styles.controlsHidden}` : ''}`}
          onMouseMove={() => {
            if (isFullscreen) revealControls();
          }}
          onMouseLeave={() => {
            if (isFullscreen && isPlaybackRunning) scheduleHideControls();
          }}
        >
          <WorkbenchHudOverlay
            selectedStream={selectedStream}
            availablePlaybackStreams={streams.availablePlaybackStreams}
            activeStreamId={activeStreamId}
            onChangeStream={(streamId) => {
              streams.setSelectedStreamId(streamId);
              playback.resetPlayback();
            }}
            encoderSummary={encoderSummary}
            activeEncoderName={activeContinuousSegment?.encoderName}
            telemetryCollapsed={telemetryCollapsed}
            onToggleTelemetry={setTelemetryCollapsed}
            metrics={props.metrics}
            resourceUsage={props.resourceUsage}
            showMarkerOverlay={canRenderVideo}
            coordinateMappingResult={coordinateMappingResult}
          />

          <WorkbenchViewportContent
            isLiveWriting={isLiveWriting}
            isInitialLoading={isInitialLoading}
            canRenderVideo={canRenderVideo}
            sealedSegmentCount={continuousSegments.length}
            activeSegment={activeContinuousSegment}
            videoRef={videoRef}
            badgeText=""
            playerError={playerError}
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => void enterOrExitFullscreen()}
            onVideoClick={() => {
              handleTogglePlayback();
              if (isFullscreen) revealControls();
            }}
            onVideoDoubleClick={() => void enterOrExitFullscreen()}
            videoHandlers={{
              ...playback.videoHandlers,
              onLoadedMetadata: handleVideoLoadedMetadata,
            }}
            showIdleLaunchpad={props.showIdleLaunchpad}
            onExitIdleLaunchpad={props.onExitIdleLaunchpad}
            onStartRecording={props.onStartRecording}
            onPauseOrResume={props.onPauseOrResume}
            onStopRecording={props.onStopRecording}
            onFloatingIslandClick={props.onFloatingIslandClick}
            onQuickDefectWithNote={(note) => void handleQuickDefect(note)}
            isQuickDefectPending={isQuickDefectPending}
            config={props.config}
            onConfigQuickChange={props.onConfigQuickChange}
            onOpenAudioSettings={props.onOpenAudioSettings}
            availableDisplays={props.availableDisplays}
            recentEvents={props.timelineEvents}
          />
        </div>

        {/* Floating Centered Playback Pill & Optional Expandable Pro 3-Track Tray */}
        {!props.showIdleLaunchpad && !isLiveWriting ? (
          <div className={styles.floatingDockWrap}>
            {proTimelineOpen ? (
              <StudioTimelineDock
                floating
                isRecording={props.isRecording}
                isPaused={props.isPaused}
                continuousSegments={continuousSegments}
                totalDurationMs={totalDurationMs}
                globalPlaybackMs={globalPlaybackMs}
                onSeek={(timeMs, options) => {
                  if (blockWhileLiveWriting() || continuousSegments.length === 0) return;
                  seekToPlaybackTime(timeMs, options);
                }}
                onScrubStart={() => {
                  wasPlayingBeforePlayheadScrubRef.current = playback.isPlaybackRunning;
                  playback.setIsPlaybackRunning(false);
                }}
                onScrubEnd={() => {
                  if (wasPlayingBeforePlayheadScrubRef.current) {
                    wasPlayingBeforePlayheadScrubRef.current = false;
                    playback.setIsPlaybackRunning(true);
                  }
                }}
                timelineEvents={props.timelineEvents ?? []}
                playbackFocus={props.playbackFocus}
                onPlaybackFocusChange={props.onPlaybackFocusChange}
                preWindowSeconds={preWindowSeconds}
                postWindowSeconds={postWindowSeconds}
                onNotice={props.onNotice}
                drawerOpen={false}
                onToggleDrawer={() => props.onOpenReviewSheet?.('steps')}
                onSelectAction={handleSelectAction}
                onSelectDefect={handleSelectDefect}
                selection={timelineSelection}
                onSelectionChange={setTimelineSelection}
                isLoopingSelection={isLoopingSelection}
                onToggleLoopSelection={handleToggleLoopSelection}
                onExportSelection={
                  props.onExportSession && timelineSelection ? () => void exportTimelineSelection() : undefined
                }
                isExporting={props.isExporting}
                playbackRate={playbackRate}
                onSeekByDelta={handleSeekByDelta}
                onFrameStep={handleFrameStep}
                onCyclePlaybackRate={() => controller.setRate(nextPlaybackRate(playbackRate))}
                onSetInPoint={handleSetInPoint}
                onSetOutPoint={handleSetOutPoint}
              />
            ) : null}

            <WorkbenchTransportDock
              hasSegments={continuousSegments.length > 0}
              isPlaybackRunning={isPlaybackRunning}
              playbackRate={playbackRate}
              globalPlaybackMs={globalPlaybackMs}
              totalDurationMs={totalDurationMs}
              playbackProgressPct={playbackProgressPct}
              canMarkQuickDefect={canMarkQuickDefect}
              isQuickDefectPending={isQuickDefectPending}
              isFullscreen={isFullscreen}
              continuousSegments={continuousSegments}
              timelineEvents={props.timelineEvents}
              preWindowSeconds={preWindowSeconds}
              postWindowSeconds={postWindowSeconds}
              selection={timelineSelection}
              onSelectionChange={setTimelineSelection}
              isLoopingSelection={isLoopingSelection}
              onToggleLoopSelection={handleToggleLoopSelection}
              proTimelineOpen={proTimelineOpen}
              onSeekToMs={(timeMs, options) => {
                if (blockWhileLiveWriting() || continuousSegments.length === 0) return;
                seekToPlaybackTime(timeMs, options);
              }}
              onScrubStart={(kind) => {
                if (kind === 'playhead') {
                  wasPlayingBeforePlayheadScrubRef.current = playback.isPlaybackRunning;
                } else {
                  wasPlayingBeforePlayheadScrubRef.current = false;
                }
                playback.setIsPlaybackRunning(false);
              }}
              onScrubEnd={(kind) => {
                if (kind === 'playhead' && wasPlayingBeforePlayheadScrubRef.current) {
                  wasPlayingBeforePlayheadScrubRef.current = false;
                  playback.setIsPlaybackRunning(true);
                }
              }}
              onSelectAction={handleSelectAction}
              onSelectDefect={handleSelectDefect}
              onToggleProTimeline={() => setProTimelineOpen((open) => !open)}
              onExportSelection={
                props.onExportSession && timelineSelection ? () => void exportTimelineSelection() : undefined
              }
              onClearSelection={() => setTimelineSelection(null)}
              onSeekByDelta={handleSeekByDelta}
              onTogglePlayback={handleTogglePlayback}
              onFrameStep={handleFrameStep}
              onCyclePlaybackRate={() => controller.setRate(nextPlaybackRate(playbackRate))}
              onSeekBarInput={handleSeekBarInput}
              onSetInPoint={handleSetInPoint}
              onSetOutPoint={handleSetOutPoint}
              onQuickDefect={() => void handleQuickDefect()}
              onToggleFullscreen={() => void enterOrExitFullscreen()}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}

import { useState, type RefObject, type SyntheticEvent } from 'react';
import { ChevronDown, ChevronUp, Film, Hourglass, Maximize2, Minimize2 } from 'lucide-react';

import type {
  RecorderConfigPayload,
  TestSessionDisplayTarget,
  TestSessionTimelineEvent,
} from '../../../types/contracts';
import type { ContinuousPlaybackSegment } from '../../components/StudioTimelineDock';
import { formatDateTime } from './coordinate-mapping';
import styles from './Workbench.module.css';

export type WorkbenchViewportContentProps = {
  isLiveWriting: boolean;
  isInitialLoading: boolean;
  canRenderVideo: boolean;
  sealedSegmentCount: number;
  activeSegment: ContinuousPlaybackSegment | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  badgeText: string;
  playerError: string | null;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onVideoClick: () => void;
  onVideoDoubleClick: () => void;
  videoHandlers: {
    onLoadedMetadata: (event: SyntheticEvent<HTMLVideoElement>) => void;
    onTimeUpdate: (event: SyntheticEvent<HTMLVideoElement>) => void;
    onEnded: () => void;
    onError: () => void;
  };
  /* Minimal Idle Launchpad & Live Monitor */
  showIdleLaunchpad?: boolean;
  onExitIdleLaunchpad?: () => void;
  onStartRecording?: () => void;
  onPauseOrResume?: () => void;
  onStopRecording?: () => void;
  onFloatingIslandClick?: () => void;
  onQuickDefectWithNote?: (note: string) => void;
  isQuickDefectPending?: boolean;
  config?: RecorderConfigPayload;
  onConfigQuickChange?: (updater: (c: RecorderConfigPayload) => RecorderConfigPayload) => void;
  onOpenAudioSettings?: () => void;
  availableDisplays?: TestSessionDisplayTarget[];
  recentEvents?: TestSessionTimelineEvent[];
};

const PROFILE_ORDER: Array<'efficiency' | 'balanced' | 'smooth'> = ['efficiency', 'balanced', 'smooth'];
const PROFILE_LABELS: Record<'efficiency' | 'balanced' | 'smooth', string> = {
  efficiency: '7 FPS',
  balanced: '14 FPS',
  smooth: '20 FPS',
};

export function WorkbenchViewportContent(props: WorkbenchViewportContentProps) {
  const [liveNote, setLiveNote] = useState('');
  const [liveFeedOpen, setLiveFeedOpen] = useState(false);

  let content;
  if (props.isLiveWriting) {
    const recentOps = (props.recentEvents ?? []).slice(-4).reverse();
    content = (
      <div className={styles.liveMonitor}>
        <div className={styles.recordPulse} aria-hidden="true">
          <span className={styles.recordPulseRing} />
          <span className={styles.recordPulseCore} />
        </div>
        <h3 className={styles.stateTitle}>正在写入当前切片</h3>
        <p className={styles.stateSub}>
          已封口 {props.sealedSegmentCount} 段 · 暂停或停止后可回放
        </p>

        {(props.onPauseOrResume || props.onStopRecording) ? (
          <div className={styles.liveActions}>
            {props.onPauseOrResume ? (
              <button
                type="button"
                className={styles.pillSecondary}
                onClick={props.onPauseOrResume}
              >
                暂停
              </button>
            ) : null}
            {props.onStopRecording ? (
              <button
                type="button"
                className={styles.pillDanger}
                onClick={props.onStopRecording}
              >
                停止
              </button>
            ) : null}
            {props.onFloatingIslandClick ? (
              <button
                type="button"
                className={styles.pillGhostLink}
                onClick={props.onFloatingIslandClick}
              >
                悬浮岛
              </button>
            ) : null}
          </div>
        ) : null}

        {props.onQuickDefectWithNote ? (
          <form
            className={styles.liveNoteForm}
            onSubmit={(e) => {
              e.preventDefault();
              props.onQuickDefectWithNote?.(liveNote.trim() || '录制位置瞬时打标');
              setLiveNote('');
            }}
          >
            <input
              type="text"
              className={styles.liveNoteInput}
              placeholder="记录此刻问题，回车打标…"
              value={liveNote}
              onChange={(e) => setLiveNote(e.target.value)}
            />
            <button
              type="submit"
              className={styles.liveNoteSubmit}
              aria-label="标记当前回放位置为缺陷"
              disabled={props.isQuickDefectPending}
            >
              打标
            </button>
          </form>
        ) : null}

        {recentOps.length > 0 ? (
          <div className={styles.liveFeedWrap}>
            <button
              type="button"
              className={styles.liveFeedToggle}
              onClick={() => setLiveFeedOpen((open) => !open)}
            >
              <span>实时动态 ({recentOps.length})</span>
              {liveFeedOpen ? <ChevronUp size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
            </button>
            {liveFeedOpen ? (
              <div className={styles.liveFeedList}>
                {recentOps.map((ev) => (
                  <div key={ev.eventId} className={styles.liveFeedRow}>
                    <span className={styles.liveFeedText}>{ev.title || ev.message || ev.action || ev.eventType}</span>
                    <span className={styles.liveFeedTime}>{formatDateTime(ev.occurredAtMs).split(' ').pop()}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  } else if (props.showIdleLaunchpad) {
    const profile = props.config?.recordingProfile ?? 'balanced';
    const nextProfile = PROFILE_ORDER[(PROFILE_ORDER.indexOf(profile) + 1) % PROFILE_ORDER.length]!;
    const audioOn = Boolean(props.config?.audioCaptureEnabled);
    const semanticOn = Boolean(props.config?.semanticRecordingEnabled ?? props.config?.defectEvidenceEnabled);
    const mode = props.config?.targetCaptureMode ?? 'target_display';
    const targetLabel =
      mode === 'all_displays'
        ? '全部显示器'
        : mode === 'foreground_window'
          ? '前台窗口'
          : (props.availableDisplays?.find((d) => d.displayId === props.config?.targetDisplayId)?.label
            ?? '主显示器');

    content = (
      <div className={styles.launchpad}>
        {props.onStartRecording ? (
          <button
            type="button"
            className={styles.launchStartBtn}
            onClick={props.onStartRecording}
          >
            <span className={styles.launchDot} aria-hidden="true" />
            <span>开始录制</span>
          </button>
        ) : null}

        {props.onConfigQuickChange ? (
          <div className={styles.launchMetaRow}>
            <button
              type="button"
              className={styles.launchMetaItem}
              onClick={() =>
                props.onConfigQuickChange?.((c) => ({
                  ...c,
                  targetCaptureMode:
                    c.targetCaptureMode === 'target_display'
                      ? 'all_displays'
                      : c.targetCaptureMode === 'all_displays'
                        ? 'foreground_window'
                        : 'target_display',
                }))
              }
            >
              {targetLabel}
            </button>
            <span className={styles.launchSep} aria-hidden="true">·</span>
            <button
              type="button"
              className={styles.launchMetaItem}
              onClick={() =>
                props.onConfigQuickChange?.((c) => ({
                  ...c,
                  recordingProfile: nextProfile,
                }))
              }
            >
              {PROFILE_LABELS[profile]}
            </button>
            <span className={styles.launchSep} aria-hidden="true">·</span>
            <button
              type="button"
              className={styles.launchMetaItem}
              onClick={() => {
                if (!audioOn && !props.config?.audioPrivacyAcknowledgedAt) {
                  props.onOpenAudioSettings?.();
                  return;
                }
                props.onConfigQuickChange?.((c) => ({
                  ...c,
                  audioCaptureEnabled: !audioOn,
                  ...(audioOn
                    ? { systemAudioEnabled: false, microphoneCaptureEnabled: false }
                    : {}),
                }));
              }}
            >
              {audioOn ? '音频开启' : '静音'}
            </button>
            <span className={styles.launchSep} aria-hidden="true">·</span>
            <button
              type="button"
              className={styles.launchMetaItem}
              onClick={() =>
                props.onConfigQuickChange?.((c) => ({
                  ...c,
                  semanticRecordingEnabled: !semanticOn,
                  defectEvidenceEnabled: !semanticOn,
                }))
              }
            >
              {semanticOn ? '语义开启' : '语义关闭'}
            </button>
          </div>
        ) : null}

        <div className={styles.launchLinks}>
          {props.onFloatingIslandClick ? (
            <button type="button" className={styles.pillGhostLink} onClick={props.onFloatingIslandClick}>
              悬浮岛
            </button>
          ) : null}
          {props.onExitIdleLaunchpad ? (
            <button type="button" className={styles.pillGhostLink} onClick={props.onExitIdleLaunchpad}>
              回看最近会话
            </button>
          ) : null}
        </div>
      </div>
    );
  } else if (props.isInitialLoading) {
    content = (
      <div className={styles.centerState} role="status">
        <div className={styles.emptyIcon} aria-hidden="true"><Hourglass size={24} /></div>
        <h3 className={styles.stateTitle}>正在读取录像切片…</h3>
        <p className={styles.stateSub}>正在同步最近录制片段数据</p>
      </div>
    );
  } else if (props.canRenderVideo && props.activeSegment) {
    content = (
      <>
        <video
          key={props.activeSegment.segmentId}
          ref={props.videoRef}
          className={styles.videoElement}
          aria-label="已封口录像回放"
          src={props.activeSegment.playbackUrl}
          playsInline
          preload="metadata"
          muted
          onClick={(event) => {
            event.preventDefault();
            props.onVideoClick();
          }}
          onDoubleClick={(event) => {
            event.preventDefault();
            props.onVideoDoubleClick();
          }}
          onLoadedMetadata={props.videoHandlers.onLoadedMetadata}
          onTimeUpdate={props.videoHandlers.onTimeUpdate}
          onEnded={props.videoHandlers.onEnded}
          onError={props.videoHandlers.onError}
        />
        {props.onToggleFullscreen ? (
          <button
            type="button"
            className={styles.fsCornerBtn}
            onClick={props.onToggleFullscreen}
            title={props.isFullscreen ? '退出全屏' : '全屏回放 (F)'}
            aria-label={props.isFullscreen ? '退出全屏' : '全屏回放'}
          >
            {props.isFullscreen ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
          </button>
        ) : null}
      </>
    );
  } else {
    content = (
      <div className={styles.centerState}>
        <div className={styles.emptyIcon} aria-hidden="true"><Film size={24} /></div>
        <h3 className={styles.stateTitle}>暂无可回放录像</h3>
        <p className={styles.stateSub}>等待录制封口后切片就绪</p>
        {props.onStartRecording ? (
          <button
            type="button"
            className={styles.emptyStartBtn}
            onClick={props.onStartRecording}
          >
            开始录制
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {content}
      {props.playerError ? (
        <div className={styles.playerError} role="alert">
          <strong>提示:</strong> <span>{props.playerError}</span>
        </div>
      ) : null}
    </>
  );
}

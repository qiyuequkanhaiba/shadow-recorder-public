import { useMemo, type MouseEvent } from 'react';
import clsx from 'clsx';
import {
  Flag,
  Pause,
  Play,
  Scissors,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { TestSessionTimelineEvent } from '../../../types/contracts';
import type { ContinuousPlaybackSegment } from '../../components/StudioTimelineDock';
import { clampNumber, formatClock } from './coordinate-mapping';
import { isUserOperationEvent } from './timeline-geometry';
import styles from './Workbench.module.css';

export type WorkbenchTransportDockProps = {
  hasSegments: boolean;
  isPlaybackRunning: boolean;
  playbackRate: number;
  globalPlaybackMs: number;
  totalDurationMs: number;
  playbackProgressPct: number;
  canMarkQuickDefect: boolean;
  isQuickDefectPending: boolean;
  isFullscreen: boolean;
  continuousSegments?: ContinuousPlaybackSegment[];
  timelineEvents?: TestSessionTimelineEvent[];
  preWindowSeconds?: number;
  postWindowSeconds?: number;
  selection?: { inPlaybackMs: number; outPlaybackMs: number } | null;
  proTimelineOpen?: boolean;
  onSeekToMs?: (timeMs: number) => void;
  onSelectAction?: (event: TestSessionTimelineEvent, playbackMs: number) => void;
  onSelectDefect?: (event: TestSessionTimelineEvent, playbackMs: number) => void;
  onToggleProTimeline?: () => void;
  onExportSelection?: () => void;
  onClearSelection?: () => void;
  onSeekByDelta: (deltaMs: number) => void;
  onTogglePlayback: () => void;
  onFrameStep: (direction: -1 | 1) => void;
  onCyclePlaybackRate: () => void;
  onSeekBarInput: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onSetInPoint: () => void;
  onSetOutPoint: () => void;
  onQuickDefect: () => void;
  onToggleFullscreen: () => void;
};

function wallToPlaybackMs(
  wallMs: number,
  segments: ContinuousPlaybackSegment[],
): number | null {
  if (segments.length === 0) return null;
  const exact = segments.find((s) => wallMs >= s.startedAtMs && wallMs <= s.endedAtMs);
  if (exact) {
    return exact.accumulatedStartMs + clampNumber(wallMs - exact.startedAtMs, 0, Math.max(exact.durationMs, 0));
  }
  const first = segments[0]!;
  if (wallMs < first.startedAtMs) return 0;
  const last = segments.at(-1)!;
  return last.accumulatedEndMs;
}

export function WorkbenchTransportDock(props: WorkbenchTransportDockProps) {
  const segments = props.continuousSegments ?? [];
  const events = props.timelineEvents ?? [];
  const preMs = (props.preWindowSeconds ?? 10) * 1000;
  const postMs = (props.postWindowSeconds ?? 10) * 1000;

  const ribbonMarkers = useMemo(() => {
    if (props.totalDurationMs <= 0 || segments.length === 0) {
      return { actions: [], defects: [] };
    }
    const actions: Array<{ event: TestSessionTimelineEvent; playbackMs: number; pct: number }> = [];
    const defects: Array<{ event: TestSessionTimelineEvent; playbackMs: number; leftPct: number; widthPct: number }> = [];

    for (const ev of events) {
      const pb = wallToPlaybackMs(ev.occurredAtMs, segments);
      if (pb === null) continue;
      if (ev.eventType === 'defect_marked') {
        const start = Math.max(0, pb - preMs);
        const end = Math.min(props.totalDurationMs, pb + postMs);
        defects.push({
          event: ev,
          playbackMs: pb,
          leftPct: (start / props.totalDurationMs) * 100,
          widthPct: Math.max(3, ((end - start) / props.totalDurationMs) * 100),
        });
      } else if (isUserOperationEvent(ev)) {
        actions.push({
          event: ev,
          playbackMs: pb,
          pct: clampNumber((pb / props.totalDurationMs) * 100, 0, 100),
        });
      }
    }
    return { actions, defects };
  }, [events, postMs, preMs, props.totalDurationMs, segments]);

  const selectionStyle = useMemo(() => {
    if (!props.selection || props.totalDurationMs <= 0) return null;
    const lo = Math.min(props.selection.inPlaybackMs, props.selection.outPlaybackMs);
    const hi = Math.max(props.selection.inPlaybackMs, props.selection.outPlaybackMs);
    return {
      left: `${(lo / props.totalDurationMs) * 100}%`,
      width: `${Math.max(1, ((hi - lo) / props.totalDurationMs) * 100)}%`,
    };
  }, [props.selection, props.totalDurationMs]);

  const handleRibbonClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!props.hasSegments || props.totalDurationMs <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = clampNumber((e.clientX - rect.left) / rect.width, 0, 1);
    const targetMs = Math.round(frac * props.totalDurationMs);
    if (props.onSeekToMs) {
      props.onSeekToMs(targetMs);
    }
  };

  return (
    <div className={styles.floatingPill} role="toolbar" aria-label="回放控制栏">
      <button
        type="button"
        className={styles.pillPlayBtn}
        onClick={props.onTogglePlayback}
        disabled={!props.hasSegments}
        title={props.isPlaybackRunning ? '暂停播放 (空格)' : '播放录像 (空格)'}
        aria-label={props.isPlaybackRunning ? '暂停播放 (空格)' : '播放录像 (空格)'}
      >
        {props.isPlaybackRunning ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
      </button>

      <span className={styles.clockReadout}>
        {props.hasSegments
          ? `${formatClock(props.globalPlaybackMs)} / ${formatClock(props.totalDurationMs)}`
          : '-- / --'}
      </span>

      <div
        className={styles.eventRibbon}
        onClick={handleRibbonClick}
        title="点击跳转 · 圆点为操作步骤 · 橙条为缺陷窗口"
      >
        {selectionStyle ? (
          <div className={styles.ribbonSelection} style={selectionStyle} aria-hidden="true" />
        ) : null}

        {ribbonMarkers.defects.map((d) => (
          <button
            key={d.event.eventId}
            type="button"
            className={styles.ribbonDefect}
            style={{ left: `${d.leftPct}%`, width: `${d.widthPct}%` }}
            title={d.event.message || d.event.title || '缺陷窗口'}
            onClick={(e) => {
              e.stopPropagation();
              props.onSeekToMs?.(d.playbackMs);
              props.onSelectDefect?.(d.event, d.playbackMs);
            }}
          />
        ))}

        {ribbonMarkers.actions.map((a) => (
          <button
            key={a.event.eventId}
            type="button"
            className={styles.ribbonDot}
            style={{ left: `${a.pct}%` }}
            title={a.event.title || a.event.action || '用户操作'}
            onClick={(e) => {
              e.stopPropagation();
              props.onSeekToMs?.(a.playbackMs);
              props.onSelectAction?.(a.event, a.playbackMs);
            }}
          />
        ))}

        <div
          className={styles.ribbonPlayhead}
          style={{ left: `${props.playbackProgressPct}%` }}
          aria-hidden="true"
        />
      </div>

      {props.selection && props.onExportSelection ? (
        <div className={styles.selectionChipGroup}>
          <button
            type="button"
            className={styles.exportChipBtn}
            onClick={props.onExportSelection}
            title="导出当前选区 ZIP"
          >
            导出选区
          </button>
          {props.onClearSelection ? (
            <button
              type="button"
              className={styles.exportChipClearBtn}
              onClick={props.onClearSelection}
              title="清除选区 (Esc)"
              aria-label="清除选区"
            >
              <X size={12} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={styles.pillIcons}>
        <button
          type="button"
          className={styles.pillIconBtn}
          onClick={props.onQuickDefect}
          disabled={!props.canMarkQuickDefect || props.isQuickDefectPending}
          title="标记当前回放位置为缺陷"
          aria-label="标记当前回放位置为缺陷"
          aria-busy={props.isQuickDefectPending}
        >
          <Flag size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={clsx(styles.pillIconBtn, props.selection && styles.pillIconBtnActive)}
          disabled={!props.hasSegments}
          onClick={props.onSetInPoint}
          title="设置导出入点 (I)"
          aria-label="设置入点"
        >
          <Scissors size={14} aria-hidden="true" />
        </button>

        {props.onToggleProTimeline ? (
          <button
            type="button"
            className={clsx(styles.pillIconBtn, props.proTimelineOpen && styles.pillIconBtnActive)}
            onClick={props.onToggleProTimeline}
            title={props.proTimelineOpen ? '收起多轨时间轴' : '展开多轨精准时间轴'}
            aria-label={props.proTimelineOpen ? '收起多轨时间轴' : '展开多轨时间轴'}
            aria-expanded={props.proTimelineOpen}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

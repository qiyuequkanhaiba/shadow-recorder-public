import { useCallback, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import clsx from 'clsx';
import {
  Flag,
  Pause,
  Play,
  Repeat,
  Scissors,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { TestSessionTimelineEvent } from '../../../types/contracts';
import type { ContinuousPlaybackSegment } from '../../components/StudioTimelineDock';
import { clampNumber, formatClock } from './coordinate-mapping';
import {
  isDefectTimelineEvent,
  isUserOperationEvent,
  mapOccurredAtToPlaybackMs,
} from './timeline-geometry';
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
  onSelectionChange?: (selection: { inPlaybackMs: number; outPlaybackMs: number } | null) => void;
  isLoopingSelection?: boolean;
  onToggleLoopSelection?: () => void;
  proTimelineOpen?: boolean;
  onSeekToMs?: (timeMs: number, options?: { throttleVideo?: boolean }) => void;
  onScrubStart?: (kind: 'marquee' | 'handle' | 'playhead') => void;
  onScrubEnd?: (kind: 'marquee' | 'handle' | 'playhead') => void;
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

const RIBBON_CLUSTER_GAP_PCT = 2.4;
const RIBBON_DOT_EDGE_PCT = 1.2;

type RibbonActionCluster = {
  events: TestSessionTimelineEvent[];
  playbackMs: number;
  pct: number;
};

export function WorkbenchTransportDock(props: WorkbenchTransportDockProps) {
  const {
    hasSegments,
    totalDurationMs,
    selection,
    onSelectionChange,
    onSeekToMs,
    onScrubStart,
    onScrubEnd,
  } = props;
  const segments = props.continuousSegments ?? [];
  const events = props.timelineEvents ?? [];
  const preMs = (props.preWindowSeconds ?? 10) * 1000;
  const postMs = (props.postWindowSeconds ?? 10) * 1000;

  const ribbonMarkers = useMemo(() => {
    if (totalDurationMs <= 0 || segments.length === 0) {
      return { actions: [] as RibbonActionCluster[], defects: [] };
    }
    const rawActions: Array<{ event: TestSessionTimelineEvent; playbackMs: number; rawPct: number }> = [];
    const defects: Array<{ event: TestSessionTimelineEvent; playbackMs: number; leftPct: number; widthPct: number }> = [];

    for (const ev of events) {
      const pb = mapOccurredAtToPlaybackMs(ev.occurredAtMs, segments);
      if (pb === null) continue;
      if (isDefectTimelineEvent(ev)) {
        const start = Math.max(0, pb - preMs);
        const end = Math.min(totalDurationMs, pb + postMs);
        const rawLeftPct = (start / totalDurationMs) * 100;
        const widthPct = Math.min(100, Math.max(2, ((end - start) / totalDurationMs) * 100));
        const leftPct = clampNumber(rawLeftPct, 0, Math.max(0, 100 - widthPct));
        defects.push({
          event: ev,
          playbackMs: pb,
          leftPct,
          widthPct,
        });
      } else if (isUserOperationEvent(ev)) {
        rawActions.push({
          event: ev,
          playbackMs: pb,
          rawPct: clampNumber((pb / totalDurationMs) * 100, 0, 100),
        });
      }
    }

    rawActions.sort((a, b) => a.playbackMs - b.playbackMs);
    const actions: RibbonActionCluster[] = [];
    for (const item of rawActions) {
      const prev = actions[actions.length - 1];
      const clampedPct = clampNumber(item.rawPct, RIBBON_DOT_EDGE_PCT, 100 - RIBBON_DOT_EDGE_PCT);
      if (prev && Math.abs(clampedPct - prev.pct) < RIBBON_CLUSTER_GAP_PCT) {
        prev.events.push(item.event);
      } else {
        actions.push({
          events: [item.event],
          playbackMs: item.playbackMs,
          pct: clampedPct,
        });
      }
    }
    return { actions, defects };
  }, [events, postMs, preMs, totalDurationMs, segments]);

  const ribbonRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    mode: 'marquee' | 'handle-in' | 'handle-out' | 'playhead' | null;
    startX: number;
    startMs: number;
    moved: boolean;
  }>({ mode: null, startX: 0, startMs: 0, moved: false });
  const [hoverTime, setHoverTime] = useState<{ timeMs: number; pct: number } | null>(null);

  const clientXToMs = useCallback(
    (clientX: number): number => {
      const el = ribbonRef.current;
      if (!el || totalDurationMs <= 0) return 0;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      const frac = clampNumber((clientX - rect.left) / rect.width, 0, 1);
      return Math.round(frac * totalDurationMs);
    },
    [totalDurationMs],
  );

  const updateHoverTime = useCallback(
    (hoverMs: number) => {
      if (totalDurationMs <= 0) return;
      const pct = clampNumber((hoverMs / totalDurationMs) * 100, 0, 100);
      setHoverTime((prev) =>
        prev &&
        Math.abs(prev.pct - pct) < 0.5 &&
        Math.floor(prev.timeMs / 1000) === Math.floor(hoverMs / 1000)
          ? prev
          : { timeMs: hoverMs, pct },
      );
    },
    [totalDurationMs],
  );

  const selIn = selection
    ? Math.min(selection.inPlaybackMs, selection.outPlaybackMs)
    : 0;
  const selOut = selection
    ? Math.max(selection.inPlaybackMs, selection.outPlaybackMs)
    : 0;

  const selectionStyle = useMemo(() => {
    if (!selection || totalDurationMs <= 0) return null;
    return {
      left: `${(selIn / totalDurationMs) * 100}%`,
      width: `${Math.max(1, ((selOut - selIn) / totalDurationMs) * 100)}%`,
    };
  }, [selection, totalDurationMs, selIn, selOut]);

  const handleRibbonPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('[data-ribbon-interactive]')) return;
      if (!hasSegments || totalDurationMs <= 0) return;
      const startMs = clientXToMs(e.clientX);
      dragStateRef.current = { mode: 'marquee', startX: e.clientX, startMs, moved: false };
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {}
    },
    [clientXToMs, hasSegments, totalDurationMs],
  );

  const handleRibbonPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (hasSegments && totalDurationMs > 0) {
        updateHoverTime(clientXToMs(e.clientX));
      }
      const drag = dragStateRef.current;
      if (drag.mode !== 'marquee' || !hasSegments || totalDurationMs <= 0) return;
      const curMs = clientXToMs(e.clientX);
      if (!drag.moved && Math.abs(e.clientX - drag.startX) >= 5) {
        drag.moved = true;
        onScrubStart?.('marquee');
      }
      if (drag.moved) {
        onSelectionChange?.({
          inPlaybackMs: Math.min(drag.startMs, curMs),
          outPlaybackMs: Math.max(drag.startMs, curMs),
        });
        onSeekToMs?.(curMs, { throttleVideo: true });
      }
    },
    [clientXToMs, hasSegments, onScrubStart, onSeekToMs, onSelectionChange, totalDurationMs, updateHoverTime],
  );

  const handleRibbonPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {}
      const drag = dragStateRef.current;
      dragStateRef.current = { mode: null, startX: 0, startMs: 0, moved: false };
      if (drag.mode !== 'marquee' || !hasSegments || totalDurationMs <= 0) return;
      const endMs = clientXToMs(e.clientX);
      if (!drag.moved) {
        onSeekToMs?.(endMs);
        return;
      }
      if (Math.abs(endMs - drag.startMs) < 150) {
        onSelectionChange?.(null);
        onSeekToMs?.(endMs);
      } else {
        onSeekToMs?.(Math.min(drag.startMs, endMs));
      }
      onScrubEnd?.('marquee');
    },
    [clientXToMs, hasSegments, onScrubEnd, onSeekToMs, onSelectionChange, totalDurationMs],
  );

  const handleRibbonPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {}
      const drag = dragStateRef.current;
      dragStateRef.current = { mode: null, startX: 0, startMs: 0, moved: false };
      if (drag.mode === 'marquee' && drag.moved) {
        onScrubEnd?.('marquee');
      }
    },
    [onScrubEnd],
  );

  const handleHandlePointerDown = useCallback(
    (mode: 'handle-in' | 'handle-out' | 'playhead', e: ReactPointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      if (!hasSegments || totalDurationMs <= 0) return;
      dragStateRef.current = { mode, startX: e.clientX, startMs: clientXToMs(e.clientX), moved: true };
      onScrubStart?.(mode === 'playhead' ? 'playhead' : 'handle');
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {}
    },
    [clientXToMs, hasSegments, onScrubStart, totalDurationMs],
  );

  const handleHandlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const mode = dragStateRef.current.mode;
      if (!mode || mode === 'marquee' || !hasSegments || totalDurationMs <= 0) return;
      e.stopPropagation();
      const curMs = clientXToMs(e.clientX);
      updateHoverTime(curMs);
      if (mode === 'playhead') {
        onSeekToMs?.(curMs, { throttleVideo: true });
        return;
      }
      if (!selection) return;
      const currentIn = Math.min(selection.inPlaybackMs, selection.outPlaybackMs);
      const currentOut = Math.max(selection.inPlaybackMs, selection.outPlaybackMs);
      if (mode === 'handle-in') {
        const nextIn = Math.min(curMs, currentOut);
        onSelectionChange?.({ inPlaybackMs: nextIn, outPlaybackMs: currentOut });
        onSeekToMs?.(nextIn, { throttleVideo: true });
      } else {
        const nextOut = Math.max(curMs, currentIn);
        onSelectionChange?.({ inPlaybackMs: currentIn, outPlaybackMs: nextOut });
        onSeekToMs?.(nextOut, { throttleVideo: true });
      }
    },
    [clientXToMs, hasSegments, onSeekToMs, onSelectionChange, selection, totalDurationMs, updateHoverTime],
  );

  const handleHandlePointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {}
      const mode = dragStateRef.current.mode;
      dragStateRef.current = { mode: null, startX: 0, startMs: 0, moved: false };
      if (!mode || mode === 'marquee') return;
      if (hasSegments && totalDurationMs > 0) {
        const finalMs = clientXToMs(e.clientX);
        if (mode === 'playhead') {
          onSeekToMs?.(finalMs);
        } else if (selection) {
          const currentIn = Math.min(selection.inPlaybackMs, selection.outPlaybackMs);
          const currentOut = Math.max(selection.inPlaybackMs, selection.outPlaybackMs);
          onSeekToMs?.(mode === 'handle-in' ? Math.min(finalMs, currentOut) : Math.max(finalMs, currentIn));
        }
      }
      onScrubEnd?.(mode === 'playhead' ? 'playhead' : 'handle');
    },
    [clientXToMs, hasSegments, onScrubEnd, onSeekToMs, selection, totalDurationMs],
  );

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
        ref={ribbonRef}
        data-ribbon-track=""
        className={styles.eventRibbon}
        onPointerDown={handleRibbonPointerDown}
        onPointerMove={handleRibbonPointerMove}
        onPointerUp={handleRibbonPointerUp}
        onPointerCancel={handleRibbonPointerCancel}
        onPointerLeave={() => setHoverTime(null)}
        title="点击跳转 · 拖拽选择导出区间 · 圆点为操作步骤 · 橙条为缺陷窗口"
      >
        {props.hasSegments && props.totalDurationMs > 0 ? (
          <div
            className={styles.ribbonPlayed}
            style={{ width: `${clampNumber(props.playbackProgressPct, 0, 100)}%` }}
            aria-hidden="true"
          />
        ) : null}

        {hoverTime && props.hasSegments && props.totalDurationMs > 0 ? (
          <div className={styles.ribbonHoverTooltip} style={{ left: `${hoverTime.pct}%` }} aria-hidden="true">
            {formatClock(hoverTime.timeMs)}
          </div>
        ) : null}

        {selectionStyle && props.selection ? (
          <div className={styles.ribbonSelection} style={selectionStyle}>
            <div
              className={clsx(styles.ribbonHandle, styles.ribbonHandleIn)}
              data-ribbon-interactive=""
              role="slider"
              aria-label="拖拽微调入点"
              title="拖拽微调入点"
              aria-valuemin={0}
              aria-valuemax={props.totalDurationMs}
              aria-valuenow={selIn}
              onPointerDown={(e) => handleHandlePointerDown('handle-in', e)}
              onPointerMove={handleHandlePointerMove}
              onPointerUp={handleHandlePointerUp}
              onPointerCancel={handleHandlePointerUp}
              onClick={(e) => e.stopPropagation()}
            >
              <span className={styles.ribbonHandleGrip} />
            </div>
            <div
              className={clsx(styles.ribbonHandle, styles.ribbonHandleOut)}
              data-ribbon-interactive=""
              role="slider"
              aria-label="拖拽微调出点"
              title="拖拽微调出点"
              aria-valuemin={0}
              aria-valuemax={props.totalDurationMs}
              aria-valuenow={selOut}
              onPointerDown={(e) => handleHandlePointerDown('handle-out', e)}
              onPointerMove={handleHandlePointerMove}
              onPointerUp={handleHandlePointerUp}
              onPointerCancel={handleHandlePointerUp}
              onClick={(e) => e.stopPropagation()}
            >
              <span className={styles.ribbonHandleGrip} />
            </div>
          </div>
        ) : null}

        {ribbonMarkers.defects.map((d) => (
          <button
            key={d.event.eventId}
            type="button"
            data-ribbon-interactive=""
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

        {ribbonMarkers.actions.map((cluster) => {
          const primary = cluster.events[0]!;
          const title = cluster.events.length > 1
            ? `${cluster.events.length} 次连续操作 · ${formatClock(cluster.playbackMs)}`
            : `${primary.title || primary.action || '用户操作'} · ${formatClock(cluster.playbackMs)}`;
          return (
            <button
              key={primary.eventId}
              type="button"
              data-ribbon-interactive=""
              className={styles.ribbonDot}
              style={{ left: `${cluster.pct}%` }}
              title={title}
              onClick={(e) => {
                e.stopPropagation();
                props.onSeekToMs?.(cluster.playbackMs);
                props.onSelectAction?.(primary, cluster.playbackMs);
              }}
            />
          );
        })}

        <div
          className={styles.ribbonPlayhead}
          data-ribbon-interactive=""
          style={{ left: `${props.playbackProgressPct}%` }}
          title="拖拽调整播放进度"
          onPointerDown={(e) => handleHandlePointerDown('playhead', e)}
          onPointerMove={handleHandlePointerMove}
          onPointerUp={handleHandlePointerUp}
          onPointerCancel={handleHandlePointerUp}
          onClick={(e) => e.stopPropagation()}
        />
      </div>

      {props.selection && props.onExportSelection ? (
        <div className={styles.selectionChipGroup}>
          <span className={styles.selectionRangeText}>
            {formatClock(selIn)}–{formatClock(selOut)}
          </span>
          {props.onToggleLoopSelection ? (
            <button
              type="button"
              className={clsx(
                styles.exportChipIconBtn,
                props.isLoopingSelection && styles.exportChipIconBtnActive,
              )}
              onClick={props.onToggleLoopSelection}
              title="A-B 选区循环预览 (L)"
              aria-label="选区循环预览"
              aria-pressed={Boolean(props.isLoopingSelection)}
            >
              <Repeat size={12} aria-hidden="true" />
            </button>
          ) : null}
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
              title="清除选区 (X)"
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
          title="设置导出入点 (I) · 可直接拖动进度条或左右滑块调整范围"
          aria-label="设置入点"
        >
          <Scissors size={14} aria-hidden="true" />
        </button>

        {props.onToggleProTimeline ? (
          <button
            type="button"
            className={clsx(styles.pillIconBtn, props.proTimelineOpen && styles.pillIconBtnActive)}
            onClick={props.onToggleProTimeline}
            title={props.proTimelineOpen ? '收起多轨时间轴' : '展开多轨时间轴（帧步进 / 倍速 / 缩放 / 精准拖选）'}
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

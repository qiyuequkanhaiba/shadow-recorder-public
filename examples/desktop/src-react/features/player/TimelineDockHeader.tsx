import clsx from 'clsx';
import { Radio, Repeat, Scissors, SkipBack, SkipForward, X } from 'lucide-react';

import { formatClock } from './coordinate-mapping';
import styles from './Timeline.module.css';

type Selection = { inPlaybackMs: number; outPlaybackMs: number };

export type TimelineDockHeaderProps = {
  isWritingActive: boolean;
  segmentCount: number;
  totalDurationMs: number;
  selection?: Selection | null;
  onSelectionChange?: (selection: Selection | null) => void;
  isLoopingSelection?: boolean;
  onToggleLoopSelection?: () => void;
  onExportSelection?: () => void;
  isExporting?: boolean;
  onNotice?: (message: string) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  /* Precision controls shown inside expandable Pro Tray */
  playbackRate?: number;
  onSeekByDelta?: (deltaMs: number) => void;
  onFrameStep?: (direction: -1 | 1) => void;
  onCyclePlaybackRate?: () => void;
  onSetInPoint?: () => void;
  onSetOutPoint?: () => void;
};

export function TimelineDockHeader({
  isWritingActive,
  segmentCount,
  totalDurationMs,
  selection,
  onSelectionChange,
  isLoopingSelection,
  onToggleLoopSelection,
  onExportSelection,
  isExporting,
  onNotice,
  zoom,
  onZoomChange,
  playbackRate,
  onSeekByDelta,
  onFrameStep,
  onCyclePlaybackRate,
  onSetInPoint,
  onSetOutPoint,
}: TimelineDockHeaderProps) {
  return (
    <div className={styles.header}>
      <div className={styles.meta}>
        {onSeekByDelta ? (
          <>
            <button type="button" className={styles.miniTextBtn} onClick={() => onSeekByDelta(-5000)} title="后退 5 秒">-5s</button>
            <button type="button" className={styles.miniTextBtn} onClick={() => onSeekByDelta(5000)} title="前进 5 秒">+5s</button>
          </>
        ) : null}
        {onFrameStep ? (
          <>
            <button type="button" className={styles.miniTextBtn} onClick={() => onFrameStep(-1)} title="上一帧 (,)" aria-label="上一帧">
              <SkipBack size={12} aria-hidden="true" />
            </button>
            <button type="button" className={styles.miniTextBtn} onClick={() => onFrameStep(1)} title="下一帧 (.)" aria-label="下一帧">
              <SkipForward size={12} aria-hidden="true" />
            </button>
          </>
        ) : null}
        {onCyclePlaybackRate ? (
          <button type="button" className={styles.miniTextBtn} onClick={onCyclePlaybackRate} title="切换倍速">
            {playbackRate === 1.5 ? '1.5×' : `${playbackRate ?? 1}×`}
          </button>
        ) : null}
        {onSetInPoint ? (
          <button type="button" className={styles.miniTextBtn} onClick={onSetInPoint} title="设置导出入点 (I)">[入点</button>
        ) : null}
        {onSetOutPoint ? (
          <button type="button" className={styles.miniTextBtn} onClick={onSetOutPoint} title="设置导出出点 (O)">出点]</button>
        ) : null}
        {!onSeekByDelta ? (
          <span className={styles.metaText}>
            {isWritingActive ? `正在写入 · 已封口 ${segmentCount} 段` : `${segmentCount} 段 · ${formatClock(totalDurationMs)}`}
          </span>
        ) : null}
        {isWritingActive ? (
          <span className={styles.liveTag}>
            <Radio size={11} aria-hidden="true" />
            <span>写入中</span>
          </span>
        ) : null}
      </div>

      {selection && totalDurationMs > 0 ? (
        <div className={styles.selectionBar} role="toolbar" aria-label="导出选区控制">
          <span className={styles.selectionReadout}>
            <Scissors size={11} aria-hidden="true" />
            <span>
              {formatClock(Math.min(selection.inPlaybackMs, selection.outPlaybackMs))} - {formatClock(Math.max(selection.inPlaybackMs, selection.outPlaybackMs))}
            </span>
          </span>
          {onToggleLoopSelection ? (
            <button
              type="button"
              className={clsx(styles.actionBtn, isLoopingSelection && styles.actionBtnActive)}
              onClick={onToggleLoopSelection}
              title="A-B 选区循环预览 (L)"
            >
              <Repeat size={11} aria-hidden="true" />
              <span>循环</span>
            </button>
          ) : null}
          {onExportSelection ? (
            <button
              type="button"
              className={clsx(styles.actionBtn, styles.actionBtnPrimary)}
              disabled={isExporting}
              onClick={onExportSelection}
            >
              {isExporting ? '导出中…' : '导出'}
            </button>
          ) : null}
          <button
            type="button"
            className={styles.actionBtn}
            onClick={() => {
              onSelectionChange?.(null);
              onNotice?.('已清除导出选区');
            }}
            aria-label="清除导出选区"
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className={styles.controls}>
        <label className={styles.zoomControl} title="时间轴缩放 (Ctrl + 滚轮)">
          <span className={styles.zoomLabel}>{zoom.toFixed(1)}x</span>
          <input
            type="range"
            min="1"
            max="4"
            step="0.2"
            value={zoom}
            aria-label="时间轴缩放"
            onChange={(e) => onZoomChange(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}

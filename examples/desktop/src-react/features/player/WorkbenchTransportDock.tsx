import type { ChangeEvent } from 'react';
import {
  Flag,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { formatClock } from './coordinate-mapping';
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
  onSeekByDelta: (deltaMs: number) => void;
  onTogglePlayback: () => void;
  onFrameStep: (direction: -1 | 1) => void;
  onCyclePlaybackRate: () => void;
  onSeekBarInput: (event: ChangeEvent<HTMLInputElement>) => void;
  onSetInPoint: () => void;
  onSetOutPoint: () => void;
  onQuickDefect: () => void;
  onToggleFullscreen: () => void;
};

export function WorkbenchTransportDock(props: WorkbenchTransportDockProps) {
  return (
    <div className={styles.transportDock} role="toolbar" aria-label="回放控制栏">
      <button
        type="button"
        className={styles.btnDockStep}
        onClick={() => props.onSeekByDelta(-5000)}
        disabled={!props.hasSegments}
        title="后退 5 秒"
        aria-label="后退 5 秒"
      >
        -5s
      </button>

      <button
        type="button"
        className={styles.btnDockPlay}
        onClick={props.onTogglePlayback}
        disabled={!props.hasSegments}
        title={props.isPlaybackRunning ? '暂停播放 (空格)' : '播放录像 (空格)'}
        aria-label={props.isPlaybackRunning ? '暂停播放 (空格)' : '播放录像 (空格)'}
      >
        {props.isPlaybackRunning ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
      </button>

      <button
        type="button"
        className={styles.btnDockStep}
        onClick={() => props.onSeekByDelta(5000)}
        disabled={!props.hasSegments}
        title="前进 5 秒"
        aria-label="前进 5 秒"
      >
        +5s
      </button>

      <button
        type="button"
        className={styles.btnDockStep}
        onClick={() => props.onFrameStep(-1)}
        disabled={!props.hasSegments}
        title="上一帧 (,)"
        aria-label="上一帧"
      >
        <SkipBack size={13} aria-hidden="true" />
      </button>

      <button
        type="button"
        className={styles.btnDockStep}
        onClick={props.onCyclePlaybackRate}
        disabled={!props.hasSegments}
        title="切换 1、1.5、2 倍速"
        aria-label={`播放速度 ${props.playbackRate === 1.5 ? '1.5×' : `${props.playbackRate}×`}`}
      >
        {props.playbackRate === 1.5 ? '1.5×' : `${props.playbackRate}×`}
      </button>

      <button
        type="button"
        className={styles.btnDockStep}
        onClick={() => props.onFrameStep(1)}
        disabled={!props.hasSegments}
        title="下一帧 (.)"
        aria-label="下一帧"
      >
        <SkipForward size={13} aria-hidden="true" />
      </button>

      <div className={styles.timeTrack}>
        <span className={styles.clockReadout}>
          {props.hasSegments
            ? `${formatClock(props.globalPlaybackMs)} / ${formatClock(props.totalDurationMs)}`
            : '-- / --'}
        </span>

        <div className={styles.scrubberShell}>
          <div className={styles.scrubberBar} aria-hidden="true">
            <div
              className={styles.scrubberFill}
              style={{ width: `${props.playbackProgressPct}%` }}
            />
          </div>
          <input
            className={styles.scrubberInput}
            type="range"
            min={0}
            max={Math.max(props.totalDurationMs, 1)}
            step={100}
            value={Math.min(props.globalPlaybackMs, Math.max(props.totalDurationMs, 1))}
            disabled={!props.hasSegments}
            aria-label="播放进度"
            onChange={props.onSeekBarInput}
          />
        </div>
      </div>

      <div className={styles.btnGroupRange}>
        <button
          type="button"
          className={styles.btnDockPill}
          disabled={!props.hasSegments}
          onClick={props.onSetInPoint}
          title="设置导出入点 (I)"
        >
          [ 入点
        </button>
        <button
          type="button"
          className={styles.btnDockPill}
          disabled={!props.hasSegments}
          onClick={props.onSetOutPoint}
          title="设置导出出点 (O)"
        >
          出点 ]
        </button>
      </div>

      <button
        type="button"
        className={styles.btnDockQuickDefect}
        onClick={props.onQuickDefect}
        disabled={!props.canMarkQuickDefect || props.isQuickDefectPending}
        title="标记当前回放位置为缺陷"
        aria-label="标记当前回放位置为缺陷"
        aria-busy={props.isQuickDefectPending}
      >
        <Flag size={12} aria-hidden="true" />
        <span>{props.isQuickDefectPending ? '标记中…' : '标记瞬时'}</span>
      </button>

      <button
        type="button"
        className={styles.btnDockStep}
        onClick={props.onToggleFullscreen}
        disabled={!props.hasSegments}
        title={props.isFullscreen ? '退出全屏' : '全屏回放'}
        aria-label={props.isFullscreen ? '退出全屏' : '全屏回放'}
      >
        {props.isFullscreen ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
      </button>
    </div>
  );
}

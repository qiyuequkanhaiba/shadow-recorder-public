import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Copy,
  Film,
  Hourglass,
  Layers,
  Pencil,
  Play,
} from 'lucide-react';
import type {
  TestSessionPlaybackFocus,
  TestSessionState,
  TestSessionVideoSegment,
  TestSessionVideoStream,
} from '../../../types/contracts';
import { STUDIO_SEGMENT_LIMIT } from '../../lib/studio-segment-window';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { useVideoElementController } from '../player/useVideoElementController';
import { HistoryExportMenu } from './HistoryExportMenu';
import { HistoryTransportDock } from './HistoryTransportDock';
import styles from './HistorySessionPanel.module.css';

export type HistorySessionPanelProps = {
  session: TestSessionState | null;
  semanticEnabled?: boolean;
  semanticReviewOpen?: boolean;
  playbackFocus?: TestSessionPlaybackFocus | null;
  onCurrentWallClockChange?: (wallClockMs: number | null) => void;
  onOpenSemanticReview?: () => void;
  onError: (message: string) => void;
  onNotice?: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
  onMetaSaved?: () => void;
};

function formatWhen(timestampMs?: number): string {
  if (!timestampMs) return '未知时间';
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date(timestampMs));
}

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function HistorySessionPanel(props: HistorySessionPanelProps) {
  const [allSegments, setAllSegments] = useState<TestSessionVideoSegment[]>([]);
  const [videoStreams, setVideoStreams] = useState<TestSessionVideoStream[]>([]);
  const [selectedStreamId, setSelectedStreamId] = useState<string | null>(null);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [segmentRangeStartIndex, setSegmentRangeStartIndex] = useState<number | null>(null);
  const [segmentRangeEndIndex, setSegmentRangeEndIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const sessionId = props.session?.sessionId ?? null;
  const isLive = props.session?.status === 'active' || props.session?.status === 'paused';
  const loadedSegmentIdRef = useRef<string | null>(null);
  const pendingAutoPlayRef = useRef(false);
  const pendingSeekMsRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const streamOptions = useMemo(() => {
    const streamIds = [...new Set(allSegments.map((segment) => segment.streamId))];
    return streamIds.map((streamId) => {
      const meta = videoStreams.find((stream) => stream.streamId === streamId);
      const firstSeg = allSegments.find((segment) => segment.streamId === streamId);
      return {
        streamId,
        label: meta?.displayLabel ?? meta?.label ?? firstSeg?.displayId ?? streamId,
      };
    });
  }, [allSegments, videoStreams]);

  const activeStreamId = useMemo(() => {
    if (selectedStreamId && streamOptions.some((item) => item.streamId === selectedStreamId)) {
      return selectedStreamId;
    }
    return streamOptions[0]?.streamId ?? null;
  }, [selectedStreamId, streamOptions]);

  const segments = useMemo(() => {
    if (!activeStreamId) return allSegments;
    return allSegments.filter((segment) => segment.streamId === activeStreamId);
  }, [activeStreamId, allSegments]);

  const controller = useVideoElementController({
    onEnded: () => {
      const rangeMax =
        segmentRangeEndIndex !== null
          ? Math.max(segmentRangeStartIndex ?? segmentIndex, segmentRangeEndIndex)
          : segments.length - 1;
      if (segmentIndex + 1 <= rangeMax && segmentIndex + 1 < segments.length) {
        pendingAutoPlayRef.current = true;
        setSegmentIndex(segmentIndex + 1);
      }
    },
  });
  const { videoRef, play, reset, seekMs } = controller;

  useEffect(() => {
    loadedSegmentIdRef.current = null;
    pendingAutoPlayRef.current = false;
    pendingSeekMsRef.current = null;
    setSelectedStreamId(null);
    setSegmentRangeStartIndex(null);
    setSegmentRangeEndIndex(null);
    reset();
  }, [reset, sessionId]);

  useEffect(() => {
    if (!props.session) {
      setName('');
      setNotes('');
      setEditing(false);
      return;
    }
    setName(props.session.name ?? '');
    setNotes(props.session.notes ?? '');
    setEditing(false);
  }, [props.session]);

  useEffect(() => {
    const api = window.reqcaseShadowRecorder;
    if (!sessionId || !api.getTestSessionVideoSegments) {
      setAllSegments([]);
      setVideoStreams([]);
      setSegmentIndex(0);
      setSegmentRangeStartIndex(null);
      setSegmentRangeEndIndex(null);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    const streamsPromise = api.getTestSessionVideoStreams
      ? api.getTestSessionVideoStreams({ sessionId }).catch(() => [])
      : Promise.resolve([]);
    void Promise.all([
      api.getTestSessionVideoSegments({ sessionId, limit: STUDIO_SEGMENT_LIMIT }),
      streamsPromise,
    ]).then(([result, streamsResult]) => {
      if (cancelled) return;
      const playable = (Array.isArray(result) ? result : [])
        .filter((segment) => segment.isPlayable && Boolean(segment.playbackUrl))
        .slice()
        .sort((a, b) => a.startedAtMs - b.startedAtMs);
      setAllSegments(playable);
      setVideoStreams(Array.isArray(streamsResult) ? streamsResult : []);
      setSegmentIndex(0);
      setSegmentRangeStartIndex(null);
      setSegmentRangeEndIndex(null);
    }).catch((error) => {
      if (!cancelled) {
        props.onError(error instanceof Error ? error.message : String(error));
        setAllSegments([]);
      }
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [props.onError, sessionId]);

  useEffect(() => {
    const focus = props.playbackFocus;
    if (!focus || !sessionId || focus.sessionId !== sessionId || typeof focus.occurredAtMs !== 'number') {
      return;
    }
    if (allSegments.length === 0) return;

    const candidates = focus.displayId
      ? allSegments.filter((seg) => seg.displayId === focus.displayId)
      : [];
    const pool = candidates.length > 0 ? candidates : allSegments;
    const occurredAtMs = focus.occurredAtMs;
    const exact = pool.find((seg) => occurredAtMs >= seg.startedAtMs && occurredAtMs <= seg.endedAtMs);
    const chosen = exact ?? pool.reduce((best, item) => (
      Math.abs(item.startedAtMs - occurredAtMs) < Math.abs(best.startedAtMs - occurredAtMs) ? item : best
    ), pool[0]!);
    if (!chosen) return;

    const targetStreamSegments = allSegments.filter((seg) => seg.streamId === chosen.streamId);
    const nextIdx = Math.max(0, targetStreamSegments.findIndex((seg) => seg.segmentId === chosen.segmentId));
    const offsetMs = Math.max(0, Math.min(occurredAtMs - chosen.startedAtMs, Math.max(chosen.durationMs ?? 0, 0)));

    setSelectedStreamId(chosen.streamId);
    setSegmentRangeStartIndex(null);
    setSegmentRangeEndIndex(null);
    if (nextIdx === segmentIndex && chosen.segmentId === loadedSegmentIdRef.current) {
      seekMs(offsetMs);
    } else {
      pendingSeekMsRef.current = offsetMs;
      setSegmentIndex(nextIdx);
    }
  }, [allSegments, props.playbackFocus, seekMs, segmentIndex, sessionId]);

  const activeSegment = segments[segmentIndex] ?? null;
  const totalDurationMs = useMemo(
    () => segments.reduce((sum, segment) => sum + (segment.durationMs || 0), 0),
    [segments],
  );

  useEffect(() => {
    if (!props.onCurrentWallClockChange) return;
    if (!activeSegment) {
      props.onCurrentWallClockChange(null);
      return;
    }
    props.onCurrentWallClockChange(activeSegment.startedAtMs + controller.currentTimeMs);
  }, [activeSegment, controller.currentTimeMs, props.onCurrentWallClockChange]);

  useEffect(() => {
    const video = videoRef.current;
    if (!activeSegment?.playbackUrl) {
      loadedSegmentIdRef.current = null;
      pendingAutoPlayRef.current = false;
      reset();
      if (video) {
        video.removeAttribute('src');
      }
      return;
    }
    if (!video) return;
    if (loadedSegmentIdRef.current !== activeSegment.segmentId) {
      loadedSegmentIdRef.current = activeSegment.segmentId;
      reset();
      video.src = activeSegment.playbackUrl;
    }
    if (pendingAutoPlayRef.current) {
      pendingAutoPlayRef.current = false;
      void play();
    }
  }, [activeSegment?.playbackUrl, activeSegment?.segmentId, play, reset, sessionId, videoRef]);

  const handleCopySessionId = useCallback(() => {
    if (!sessionId) return;
    void navigator.clipboard.writeText(sessionId).then(() => {
      setCopiedId(true);
      props.onNotice?.(`已复制会话ID: ${sessionId}`);
      setTimeout(() => setCopiedId(false), 1600);
    });
  }, [props, sessionId]);

  async function saveMeta(): Promise<void> {
    const api = window.reqcaseShadowRecorder;
    if (!props.session || !api.updateTestSessionMeta) {
      props.onError('当前环境不能修改会话信息');
      return;
    }
    const nextName = name.trim();
    if (!nextName || /[\\/:\n\r]/.test(nextName)) {
      props.onError('名称无效，请避免斜杠、冒号或换行');
      return;
    }
    setBusy(true);
    try {
      const result = await api.updateTestSessionMeta({
        sessionId: props.session.sessionId,
        name: nextName,
        notes,
      });
      if (result && typeof result === 'object' && 'error' in result && result.error) {
        props.onError(String(result.error));
        return;
      }
      setEditing(false);
      props.onMetaSaved?.();
      props.onNotice?.('会话信息已保存', 'success');
    } catch (error) {
      props.onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function exportSession(options?: { range?: { startMs: number; endMs: number }; clipMode?: 'precise' | 'fast' }): Promise<void> {
    const api = window.reqcaseShadowRecorder;
    if (!props.session || !api.exportTestSessionEvidence) {
      props.onError('当前环境不能导出会话');
      return;
    }
    const baseName = props.session.name?.trim() || props.session.sessionId;
    const bundleName = options?.range ? `${baseName}-clip` : baseName;
    setBusy(true);
    setIsExporting(true);
    try {
      await api.exportTestSessionEvidence({
        sessionId: props.session.sessionId,
        outputMode: 'zip',
        bundleName,
        targetDir: '',
        zipFileName: `${bundleName}.zip`,
        privacyAcknowledgedAt: new Date().toISOString(),
        range: options?.range,
        clipMode: options?.clipMode,
      });
    } catch {
      // Handled by toast
    } finally {
      setBusy(false);
      setIsExporting(false);
    }
  }

  async function exportSessionReport(kind: 'html' | 'pdf', range?: { startMs: number; endMs: number }): Promise<void> {
    const api = window.reqcaseShadowRecorder;
    const method = kind === 'pdf' ? api.exportPdf : api.exportReport;
    if (!props.session || typeof method !== 'function') {
      props.onError('当前环境不能导出报告');
      return;
    }
    const baseName = props.session.name?.trim() || props.session.sessionId;
    setBusy(true);
    setIsExporting(true);
    try {
      const result = await method({
        sessionId: props.session.sessionId,
        targetDir: '',
        title: range ? `${baseName}-clip` : baseName,
        range,
      });
      const outPath = kind === 'pdf'
        ? (result as { pdfPath?: string }).pdfPath ?? result.htmlPath
        : result.htmlPath;
      props.onNotice?.(`已导出${kind === 'pdf' ? ' PDF ' : ' HTML '}报告：${outPath}`, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (/cancel/i.test(msg)) {
        props.onNotice?.('已取消导出', 'info');
      } else {
        props.onError(msg);
      }
    } finally {
      setBusy(false);
      setIsExporting(false);
    }
  }

  if (!props.session) {
    return (
      <section className={styles.panel} data-ui-scope="review" aria-label="历史记录">
        <div className={styles.emptyCard}>
          <Film size={36} className={styles.emptyHeroIcon} aria-hidden="true" />
          <h3>未选择会话</h3>
          <p>请在左侧列表中点击选择一条会话以回放录像、检视切片或导出证据。</p>
        </div>
      </section>
    );
  }

  const durationForDisplay = controller.durationMs || (activeSegment?.durationMs ?? 0);
  const rangeMinIdx = segmentRangeStartIndex !== null && segmentRangeEndIndex !== null
    ? Math.min(segmentRangeStartIndex, segmentRangeEndIndex)
    : segmentIndex;
  const rangeMaxIdx = segmentRangeEndIndex !== null ? Math.max(rangeMinIdx, segmentRangeEndIndex) : segmentIndex;
  const hasMultiple = rangeMinIdx !== rangeMaxIdx && segments.length > 0;
  const startSeg = segments[rangeMinIdx] || activeSegment;
  const endSeg = segments[rangeMaxIdx] || activeSegment;
  const selectedRange = hasMultiple && startSeg && endSeg
    ? { startMs: startSeg.startedAtMs, endMs: endSeg.endedAtMs }
    : undefined;

  return (
    <section
      className={styles.panel}
      data-ui-scope="review"
      aria-label="历史记录"
      tabIndex={-1}
      onKeyDown={(e) => {
        const target = e.target as HTMLElement | null;
        if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) {
          return;
        }
        if (!activeSegment) return;
        if (e.key === ' ') {
          e.preventDefault();
          controller.togglePlay();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          controller.seekDeltaSeconds(-5);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          controller.seekDeltaSeconds(5);
        } else if (e.key === ',') {
          e.preventDefault();
          controller.seekMs(Math.max(0, controller.currentTimeMs - 70));
        } else if (e.key === '.') {
          e.preventDefault();
          controller.seekMs(controller.currentTimeMs + 70);
        } else if (e.key === 'f' || e.key === 'F') {
          e.preventDefault();
          controller.toggleFullscreen(stageRef.current);
        }
      }}
    >
      <header className={styles.header}>
        <div className={styles.metaLead}>
          <div className={styles.titleLine}>
            <h3 className={styles.heading}>{props.session.name?.trim() || '未命名会话'}</h3>
            <Badge tone={isLive ? 'danger' : 'neutral'}>{isLive ? '录制中' : '已归档'}</Badge>
          </div>
          <div className={styles.metaChips}>
            <span className={styles.metaChip} title="会话开始时间">
              <Calendar size={12} aria-hidden="true" />
              <span>{formatWhen(props.session.startedAtMs)}</span>
            </span>
            {totalDurationMs > 0 ? (
              <span className={styles.metaChip} title="总录制时长">
                <Clock size={12} aria-hidden="true" />
                <span>{formatClock(totalDurationMs)}</span>
              </span>
            ) : null}
            <span className={styles.metaChip} title="视频切片总数">
              <Layers size={12} aria-hidden="true" />
              <span>{segments.length} 个切片</span>
            </span>
            <button
              type="button"
              className={styles.copyBtn}
              onClick={handleCopySessionId}
              title={`复制会话 ID: ${sessionId}`}
            >
              {copiedId ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              <span>{copiedId ? '已复制 ID' : '复制 ID'}</span>
            </button>
          </div>
        </div>

        <div className={styles.actions}>
          {streamOptions.length > 1 ? (
            <select
              className={styles.streamSelect}
              value={activeStreamId ?? ''}
              aria-label="切换显示流"
              onChange={(e) => {
                setSelectedStreamId(e.target.value);
                setSegmentIndex(0);
                setSegmentRangeStartIndex(null);
                setSegmentRangeEndIndex(null);
              }}
            >
              {streamOptions.map((item) => (
                <option key={item.streamId} value={item.streamId}>
                  {item.label}
                </option>
              ))}
            </select>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            disabled={busy || isLive}
            icon={editing ? undefined : <Pencil size={13} />}
            onClick={() => setEditing((curr) => !curr)}
          >
            {editing ? '取消编辑' : '编辑'}
          </Button>
          {props.onOpenSemanticReview ? (
            <Button
              variant={props.semanticReviewOpen ? 'primary' : 'secondary'}
              size="sm"
              onClick={props.onOpenSemanticReview}
            >
              {props.semanticReviewOpen ? '收起语义审查' : '语义步骤'}
            </Button>
          ) : null}
          <HistoryExportMenu
            disabled={busy || isLive}
            isExporting={isExporting}
            hasSegment={Boolean(activeSegment)}
            segmentLabel={hasMultiple ? `导出切片 (#${rangeMinIdx + 1}-#${rangeMaxIdx + 1})` : '导出当前切片'}
            onExportAll={() => { void exportSession(); }}
            onExportSegment={() => {
              if (!startSeg || !endSeg) return;
              void exportSession({
                range: { startMs: startSeg.startedAtMs, endMs: endSeg.endedAtMs },
                clipMode: 'precise',
              });
            }}
            onExportReport={() => { void exportSessionReport('html', selectedRange); }}
            onExportPdf={() => { void exportSessionReport('pdf', selectedRange); }}
          />
        </div>
      </header>

      {editing ? (
        <div className={styles.formCard}>
          <div>
            <label htmlFor="history-name-input">会话名称</label>
            <input
              id="history-name-input"
              value={name}
              maxLength={80}
              placeholder="输入简明易记的测试会话名称..."
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="history-notes-input">会话备注 / 缺陷说明</label>
            <textarea
              id="history-notes-input"
              value={notes}
              maxLength={2000}
              rows={3}
              placeholder="记录测试用例编号、前置条件或缺陷概要..."
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className={styles.formActions}>
            <Button variant="primary" size="sm" disabled={busy} onClick={() => { void saveMeta(); }}>保存修改</Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setEditing(false)}>取消</Button>
          </div>
        </div>
      ) : null}

      {/* Primary Video Playback Stage */}
      <div className={styles.stage} ref={stageRef}>
        {loading ? (
          <div className={styles.stageMessage}>
            <Hourglass size={28} className={styles.stageMessageIcon} aria-hidden="true" />
            <p>正在读取录像切片…</p>
          </div>
        ) : null}

        {controller.hasError ? (
          <div className={styles.stageMessage}>
            <AlertTriangle size={28} className={styles.stageMessageIcon} aria-hidden="true" />
            <p>{controller.errorMessage || '当前录像加载失败'}</p>
          </div>
        ) : null}

        {!loading && !activeSegment && !controller.hasError ? (
          <div className={styles.stageMessage}>
            <Film size={28} className={styles.stageMessageIcon} aria-hidden="true" />
            <p>{isLive ? '正在写入当前切片，已封口的片段将在此就绪。' : '当前会话没有可播放的视频切片。'}</p>
          </div>
        ) : null}

        {activeSegment?.playbackUrl ? (
          <div
            className={`${styles.videoContainer} ${controller.hasError ? styles.hiddenContainer : ''}`}
            onClick={controller.togglePlay}
          >
            <video
              ref={controller.videoRef}
              className={styles.videoElement}
              controls={false}
              onError={controller.handleError}
              onLoadedMetadata={(e) => {
                controller.handleLoadedMetadata(e);
                if (pendingSeekMsRef.current !== null) {
                  const target = pendingSeekMsRef.current;
                  pendingSeekMsRef.current = null;
                  seekMs(target);
                }
              }}
              onTimeUpdate={controller.handleTimeUpdate}
              onPlay={controller.handlePlay}
              onPause={controller.handlePause}
              onEnded={controller.handleEnded}
            />
            {!controller.isPlaying ? (
              <div className={styles.centerOverlay} aria-hidden="true">
                <Play size={22} aria-hidden="true" />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Integrated Video Transport Controls */}
      <HistoryTransportDock
        controller={controller}
        hasActiveSegment={Boolean(activeSegment)}
        segmentIndex={segmentIndex}
        totalSegments={segments.length}
        durationMs={durationForDisplay}
        onPrevSegment={() => {
          if (segmentIndex <= 0) return;
          setSegmentRangeStartIndex(null);
          setSegmentRangeEndIndex(null);
          pendingAutoPlayRef.current =
            controller.isPlaying || Boolean(videoRef.current && !videoRef.current.paused);
          setSegmentIndex((current) => Math.max(0, current - 1));
        }}
        onNextSegment={() => {
          if (segmentIndex >= segments.length - 1) return;
          setSegmentRangeStartIndex(null);
          setSegmentRangeEndIndex(null);
          pendingAutoPlayRef.current =
            controller.isPlaying || Boolean(videoRef.current && !videoRef.current.paused);
          setSegmentIndex((current) => Math.min(segments.length - 1, current + 1));
        }}
      />

      {/* Segment Selection Strip */}
      {segments.length > 1 ? (
        <div className={styles.segmentStrip} aria-label="切片导航">
          {segments.map((seg, idx) => {
            const isCurrent = idx === segmentIndex;
            const isInRange = hasMultiple && idx >= rangeMinIdx && idx <= rangeMaxIdx;
            return (
              <button
                key={seg.segmentId}
                type="button"
                className={`${styles.segmentChip} ${isCurrent || isInRange ? styles.segmentChipActive : ''}`}
                onClick={(e) => {
                  if (e.shiftKey) {
                    const anchorIdx = segmentRangeStartIndex ?? segmentIndex;
                    const minIdx = Math.min(anchorIdx, idx);
                    const maxIdx = Math.max(anchorIdx, idx);
                    setSegmentIndex(minIdx);
                    setSegmentRangeStartIndex(minIdx === maxIdx ? null : minIdx);
                    setSegmentRangeEndIndex(minIdx === maxIdx ? null : maxIdx);
                    if (minIdx !== maxIdx) {
                      props.onNotice?.(`已选取切片 #${minIdx + 1} 至 #${maxIdx + 1}`);
                    }
                  } else {
                    setSegmentRangeStartIndex(null);
                    setSegmentRangeEndIndex(null);
                    if (idx === segmentIndex) {
                      void play();
                    } else {
                      pendingAutoPlayRef.current = true;
                      setSegmentIndex(idx);
                    }
                  }
                }}
                title={`切片 #${idx + 1} (${formatClock(seg.durationMs || 0)}) · 按住 Shift 连续多选`}
              >
                <span>#{idx + 1}</span>
                <span>{formatClock(seg.durationMs || 0)}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ChevronLeft, Copy, Pencil, Plus, Trash2, X } from 'lucide-react';

import type {
  DefectSeverity,
  RecorderMetrics,
  RecorderResourceUsage,
  StructuredDefectMark,
  TestSessionPlaybackFocus,
  TestSessionState,
} from '../../../types/contracts';
import type {
  SessionCapabilities,
  TestSessionOperationRecord,
  TestSessionOperationTailResult,
} from '../../../types/operation-contracts';
import {
  OPERATION_PAGE_LIMIT,
  buildOperationReproText,
  buildOperationReviewModel,
  filterOperationsByWindow,
  mergeOperationPages,
  normalizeOperationRecord,
  reviewStatusMessage,
  type OperationReviewStatus,
} from '../../lib/operation-adapter';
import type { VideoEncoderSummary } from '../../lib/video-encoder-summary';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import styles from './RecordingReview.module.css';
import { ReviewDefectForm } from './ReviewDefectForm';
import { type OperationOverridePatch, ReviewInspectorPanel } from './ReviewInspectorPanel';
import { ReviewOperationsList } from './ReviewOperationsList';
import { ReviewReproModal } from './ReviewReproModal';
import { ReviewSessionInfoCard } from './ReviewSessionInfoCard';

export type ReviewSheetTab = 'steps' | 'defects' | 'info';

export type ReviewSessionCacheEntry = {
  operations: TestSessionOperationRecord[];
  reviewStatus: OperationReviewStatus;
  diagnostics: TestSessionOperationTailResult['diagnostics'];
  nextCursor?: string;
  totalCount: number;
  capabilities: SessionCapabilities | null;
  defectMarks: StructuredDefectMark[];
  cachedAtMs: number;
};

const REVIEW_CACHE_TTL_MS = 30_000;
const REVIEW_CACHE_MAX_ENTRIES = 8;

export type RecordingReviewPanelProps = {
  session: TestSessionState | null;
  isRecording: boolean;
  enabled?: boolean;
  semanticEnabled?: boolean;
  preWindowSeconds?: number;
  postWindowSeconds?: number;
  currentWallClockMs?: number | null;
  onPlaybackFocusChange?: (focus: TestSessionPlaybackFocus | null) => void;
  onError: (message: string) => void;
  toUiErrorMessage: (error: unknown) => string;
  onOpenSettings?: () => void;
  onMetaSaved?: () => void;
  onNotice?: (message: string) => void;
  /* Single-column slide-over sheet mode */
  sheetMode?: boolean;
  activeSheetTab?: ReviewSheetTab;
  onSheetTabChange?: (tab: ReviewSheetTab) => void;
  onCloseSheet?: () => void;
  onSelectRangeForExport?: (range: { startMs: number; endMs: number }) => void;
  encoderSummary?: VideoEncoderSummary;
  metrics?: RecorderMetrics | null;
  resourceUsage?: RecorderResourceUsage | null;
  reproOpenSeq?: number;
  sessionCacheRef?: React.MutableRefObject<Map<string, ReviewSessionCacheEntry>>;
};

function getApi() {
  return window.reqcaseShadowRecorder;
}

function asTailResult(value: unknown, sessionId?: string): TestSessionOperationTailResult {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const itemsRaw = Array.isArray(record.items) ? record.items : Array.isArray(value) ? value : [];
  const items = itemsRaw.map((item, index) => normalizeOperationRecord(item, sessionId, index));
  return {
    items,
    nextCursor: typeof record.nextCursor === 'string' ? record.nextCursor : undefined,
    reset: record.reset !== false,
    totalCount: typeof record.totalCount === 'number' ? record.totalCount : items.length,
    diagnostics: Array.isArray(record.diagnostics) ? (record.diagnostics as TestSessionOperationTailResult['diagnostics']) : [],
  };
}

function formatClockMs(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function RecordingReviewPanel(props: RecordingReviewPanelProps) {
  const [note, setNote] = useState('');
  const [expected, setExpected] = useState('');
  const [actual, setActual] = useState('');
  const [severity, setSeverity] = useState<DefectSeverity>('major');
  const [defectMarks, setDefectMarks] = useState<StructuredDefectMark[]>([]);
  const [editingDefectId, setEditingDefectId] = useState<string | null>(null);
  const [defectFormOpen, setDefectFormOpen] = useState(false);
  const [deleteDefectId, setDeleteDefectId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [operations, setOperations] = useState<TestSessionOperationRecord[]>([]);
  const [capabilities, setCapabilities] = useState<SessionCapabilities | null>(null);
  const [reviewStatus, setReviewStatus] = useState<OperationReviewStatus>('empty');
  const [diagnostics, setDiagnostics] = useState<TestSessionOperationTailResult['diagnostics']>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [totalCount, setTotalCount] = useState(0);
  const [defect, setDefect] = useState<{
    markedAtMs: number;
    windowStartMs: number;
    windowEndMs: number;
    preWindowSeconds: number;
    postWindowSeconds: number;
    stepCount: number;
  } | null>(null);
  const [reproText, setReproText] = useState('');
  const [selectedOperationId, setSelectedOperationId] = useState<string | null>(null);
  const [stepDetailOpen, setStepDetailOpen] = useState(false);
  const [markerCollapsed, setMarkerCollapsed] = useState(false);
  const [layoutMode, setLayoutMode] = useState<'split' | 'inline'>('split');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKind, setFilterKind] = useState<'all' | 'issue' | 'click' | 'input'>('all');
  const [showIgnored, setShowIgnored] = useState(false);
  const [isReproModalOpen, setIsReproModalOpen] = useState(false);
  const [localSheetTab, setLocalSheetTab] = useState<ReviewSheetTab>('steps');
  const [metaName, setMetaName] = useState('');
  const [metaNotes, setMetaNotes] = useState('');

  const sheetTab = props.activeSheetTab ?? localSheetTab;
  const setSheetTab = (tab: ReviewSheetTab) => {
    setLocalSheetTab(tab);
    props.onSheetTabChange?.(tab);
  };

  const { enabled, isRecording, onError, onNotice, toUiErrorMessage, sessionCacheRef } = props;
  const sessionId = props.session?.sessionId ?? null;
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const onErrorRef = useRef(onError);
  const onNoticeRef = useRef(onNotice);
  const toUiErrorMessageRef = useRef(toUiErrorMessage);
  const lastAroundSyncAtRef = useRef<number | null>(null);
  const prevRecordingRef = useRef<{ sessionId: string; isRecording: boolean }>({
    sessionId: '',
    isRecording: false,
  });
  onErrorRef.current = onError;
  onNoticeRef.current = onNotice;
  toUiErrorMessageRef.current = toUiErrorMessage;

  const updateSessionCache = useCallback((targetSessionId: string, patch: Partial<ReviewSessionCacheEntry>) => {
    const map = sessionCacheRef?.current;
    if (!map || !targetSessionId) return;
    const prev = map.get(targetSessionId);
    const next: ReviewSessionCacheEntry = {
      operations: patch.operations ?? prev?.operations ?? [],
      reviewStatus: patch.reviewStatus ?? prev?.reviewStatus ?? 'empty',
      diagnostics: patch.diagnostics ?? prev?.diagnostics ?? [],
      nextCursor: 'nextCursor' in patch ? patch.nextCursor : prev?.nextCursor,
      totalCount: patch.totalCount ?? prev?.totalCount ?? 0,
      capabilities: 'capabilities' in patch ? (patch.capabilities ?? null) : (prev?.capabilities ?? null),
      defectMarks: patch.defectMarks ?? prev?.defectMarks ?? [],
      cachedAtMs: patch.cachedAtMs ?? Date.now(),
    };
    map.delete(targetSessionId);
    map.set(targetSessionId, next);
    while (map.size > REVIEW_CACHE_MAX_ENTRIES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey !== undefined) map.delete(oldestKey);
      else break;
    }
  }, [sessionCacheRef]);

  const notify = useCallback((message: string) => {
    onNoticeRef.current?.(message);
  }, []);

  useEffect(() => {
    setMetaName(props.session?.name ?? '');
    setMetaNotes(props.session?.notes ?? '');
  }, [props.session?.name, props.session?.notes, props.session?.sessionId]);

  const ignoredCount = useMemo(
    () => operations.filter((op) => op.ignored).length,
    [operations],
  );

  const windowedOperations = useMemo(
    () =>
      filterOperationsByWindow(
        showIgnored ? operations : operations.filter((op) => !op.ignored),
        defect?.windowStartMs,
        defect?.windowEndMs,
      ),
    [defect, operations, showIgnored],
  );

  const visibleOperations = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return windowedOperations.filter((operation) => {
      if (q) {
        const haystacks = [
          operation.title,
          operation.businessAlias,
          operation.resultSummary,
          operation.action?.target?.name,
          operation.action?.target?.controlType,
          operation.action?.target?.localizedControlType,
          operation.action?.target?.automationId,
          operation.action?.contentPreview,
          operation.action?.stateBefore?.valueText,
        ];
        if (!haystacks.some((value) => (value ?? '').toLowerCase().includes(q))) {
          return false;
        }
      }
      if (filterKind === 'issue') {
        const st = operation.outcome?.status;
        return st === 'candidate' || st === 'ambiguous' || st === 'incomplete' || st === 'observerDegraded';
      }
      if (filterKind === 'click') {
        return (operation.action?.kind || '').toLowerCase().includes('click');
      }
      if (filterKind === 'input') {
        const k = (operation.action?.kind || '').toLowerCase();
        return k.includes('type') || k.includes('key') || k.includes('input');
      }
      return true;
    });
  }, [deferredSearchQuery, filterKind, windowedOperations]);

  const selectedOperation = useMemo(() => {
    if (selectedOperationId) {
      const found = visibleOperations.find((op) => op.operationId === selectedOperationId);
      if (found) return found;
    }
    return visibleOperations[0] ?? null;
  }, [selectedOperationId, visibleOperations]);

  const loadOperationsPage = useCallback(
    async (options?: {
      cursor?: string;
      append?: boolean;
      rebuild?: boolean;
      aroundTimestampMs?: number;
    }) => {
      const api = getApi();
      if (!enabled || !sessionId) {
        setOperations([]);
        setReviewStatus('empty');
        setDiagnostics([]);
        setNextCursor(undefined);
        setTotalCount(0);
        return;
      }

      setLoading(true);
      try {
        if (options?.rebuild) {
          if (typeof api?.rebuildTestSessionOperations === 'function') {
            await api.rebuildTestSessionOperations({ sessionId });
          } else if (typeof api?.rebuildTestSessionSteps === 'function') {
            await api.rebuildTestSessionSteps({ sessionId });
          }
        }

        if (typeof api?.getTestSessionOperations === 'function') {
          const raw = await api.getTestSessionOperations({
            sessionId,
            cursor: options?.cursor,
            limit: OPERATION_PAGE_LIMIT,
            aroundTimestampMs: options?.aroundTimestampMs,
          });
          const tail = asTailResult(raw, sessionId);
          const model = buildOperationReviewModel(tail, [], sessionId);
          setOperations((prev) => {
            const merged = mergeOperationPages(options?.append ? prev : [], model.operations, !options?.append);
            updateSessionCache(sessionId, {
              operations: merged,
              reviewStatus: model.status,
              diagnostics: model.diagnostics,
              nextCursor: model.nextCursor,
              totalCount: model.totalCount,
            });
            return merged;
          });
          setReviewStatus(model.status);
          setDiagnostics(model.diagnostics);
          setNextCursor(model.nextCursor);
          setTotalCount(model.totalCount);
        } else if (typeof api?.getTestSessionSteps === 'function') {
          const rows = await api.getTestSessionSteps({ sessionId });
          const list = Array.isArray(rows) ? rows : [];
          const model = buildOperationReviewModel(
            { items: [], nextCursor: undefined, reset: true, totalCount: 0, diagnostics: [] },
            list,
            sessionId,
          );
          setOperations(model.operations);
          setReviewStatus(model.status);
          setDiagnostics(model.diagnostics);
          setNextCursor(undefined);
          setTotalCount(model.totalCount);
          updateSessionCache(sessionId, {
            operations: model.operations,
            reviewStatus: model.status,
            diagnostics: model.diagnostics,
            nextCursor: undefined,
            totalCount: model.totalCount,
          });
        } else {
          setReviewStatus('unavailable');
          setDiagnostics([]);
          setOperations([]);
        }
      } catch (error) {
        const message = toUiErrorMessageRef.current(error);
        if (!/not active|SessionNotFound|no active|not found|disabled/i.test(message)) {
          onErrorRef.current(message);
        }
        setReviewStatus('unavailable');
      } finally {
        setLoading(false);
      }
    },
    [enabled, sessionId, updateSessionCache],
  );

  useEffect(() => {
    let disposed = false;
    const cached = sessionId ? sessionCacheRef?.current?.get(sessionId) : undefined;
    const isFresh = Boolean(cached && !isRecording && Date.now() - cached.cachedAtMs < REVIEW_CACHE_TTL_MS);
    setDefect(null);
    setCapabilities(cached?.capabilities ?? null);
    setDefectMarks(cached?.defectMarks ?? []);
    setEditingDefectId(null);
    setDefectFormOpen(false);
    setStepDetailOpen(false);
    if (isFresh) {
      return () => {
        disposed = true;
      };
    }
    const api = getApi();
    if (sessionId && typeof api?.getTestSessionCapabilities === 'function') {
      void api.getTestSessionCapabilities({ sessionId }).then((value: SessionCapabilities) => {
        if (!disposed && value?.sessionId === sessionId) {
          setCapabilities(value);
          updateSessionCache(sessionId, { capabilities: value });
        }
      }).catch(() => {
        if (!disposed) setCapabilities(null);
      });
    }
    if (sessionId && typeof api?.listTestDefectMarks === 'function') {
      void api.listTestDefectMarks({ sessionId }).then((marks) => {
        if (!disposed && Array.isArray(marks)) {
          setDefectMarks(marks);
          updateSessionCache(sessionId, { defectMarks: marks });
        }
      }).catch(() => {
        if (!disposed) setDefectMarks([]);
      });
    }
    return () => {
      disposed = true;
    };
  }, [isRecording, sessionCacheRef, sessionId, updateSessionCache]);

  useEffect(() => {
    const activeSessionId = sessionId ?? '';
    const prev = prevRecordingRef.current;
    const justStoppedRecording = prev.sessionId === activeSessionId && prev.isRecording && !isRecording;
    prevRecordingRef.current = { sessionId: activeSessionId, isRecording: Boolean(isRecording) };
    lastAroundSyncAtRef.current = null;
    const cached = activeSessionId ? sessionCacheRef?.current?.get(activeSessionId) : undefined;
    const canReuseCache = Boolean(
      cached
      && !isRecording
      && !justStoppedRecording
      && Date.now() - cached.cachedAtMs < REVIEW_CACHE_TTL_MS,
    );
    if (canReuseCache && cached) {
      setOperations(cached.operations);
      setReviewStatus(cached.reviewStatus);
      setDiagnostics(cached.diagnostics);
      setNextCursor(cached.nextCursor);
      setTotalCount(cached.totalCount);
      return;
    }
    void loadOperationsPage({ rebuild: Boolean(isRecording) || justStoppedRecording });
  }, [isRecording, loadOperationsPage, sessionCacheRef, sessionId]);

  useEffect(() => {
    const wallMs = props.currentWallClockMs;
    if (!enabled || !sessionId || typeof wallMs !== 'number' || !Number.isFinite(wallMs) || loading) {
      return;
    }
    const minStart = operations[0]?.startedAtMs;
    const maxStart = operations.at(-1)?.startedAtMs;
    const hasUnloadedPages = Boolean(nextCursor) || totalCount > operations.length;
    const outsideLoadedWindow =
      hasUnloadedPages
      && minStart !== undefined
      && maxStart !== undefined
      && (wallMs < minStart || wallMs > maxStart);

    if (
      outsideLoadedWindow
      && (lastAroundSyncAtRef.current === null || Math.abs(wallMs - lastAroundSyncAtRef.current) >= 1500)
    ) {
      lastAroundSyncAtRef.current = wallMs;
      void loadOperationsPage({ aroundTimestampMs: wallMs });
      return;
    }

    if (visibleOperations.length === 0) return;
    let closest = visibleOperations[0]!;
    let bestDist = Math.abs(closest.startedAtMs - wallMs);
    for (let i = 1; i < visibleOperations.length; i += 1) {
      const candidate = visibleOperations[i]!;
      const dist = Math.abs(candidate.startedAtMs - wallMs);
      if (dist < bestDist) {
        bestDist = dist;
        closest = candidate;
      }
    }
    if (bestDist <= 5000 && closest.operationId !== selectedOperationId && !stepDetailOpen) {
      setSelectedOperationId(closest.operationId);
    }
  }, [
    enabled,
    loadOperationsPage,
    loading,
    nextCursor,
    operations,
    props.currentWallClockMs,
    selectedOperationId,
    sessionId,
    stepDetailOpen,
    totalCount,
    visibleOperations,
  ]);

  const handleSaveMeta = async (name: string, notes: string): Promise<void> => {
    const api = getApi();
    if (!sessionId || !api?.updateTestSessionMeta) {
      props.onError('当前环境不能修改会话信息');
      return;
    }
    const cleanName = name.trim();
    if (!cleanName || /[\\/:\n\r]/.test(cleanName)) {
      props.onError('名称无效，请避免斜杠或换行');
      return;
    }
    setBusy(true);
    try {
      const res = await api.updateTestSessionMeta({
        sessionId,
        name: cleanName,
        notes,
      });
      if (res && typeof res === 'object' && res.error) {
        props.onError(String(res.error));
      } else {
        props.onMetaSaved?.();
        notify('会话信息已保存');
      }
    } catch (err) {
      props.onError(props.toUiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const refreshDefectMarks = useCallback(async () => {
    const api = getApi();
    if (!sessionId || typeof api?.listTestDefectMarks !== 'function') return;
    try {
      const list = await api.listTestDefectMarks({ sessionId });
      if (Array.isArray(list)) {
        setDefectMarks(list);
        updateSessionCache(sessionId, { defectMarks: list });
      }
    } catch {
      // ignore transient refresh failure
    }
  }, [sessionId, updateSessionCache]);

  const handleMarkDefect = async (): Promise<void> => {
    const api = getApi();
    if (!sessionId || !api?.markTestDefect) {
      props.onError('当前环境不能标记缺陷');
      return;
    }
    setBusy(true);
    try {
      if (editingDefectId && typeof api.updateTestDefectMark === 'function') {
        await api.updateTestDefectMark({
          sessionId,
          defectId: editingDefectId,
          note: note.trim(),
          expected: expected.trim(),
          actual: actual.trim(),
          severity,
        });
        setEditingDefectId(null);
        setDefectFormOpen(false);
        await refreshDefectMarks();
        notify('缺陷标记已更新');
        return;
      }

      const res = await api.markTestDefect({
        sessionId,
        markedAtMs: props.currentWallClockMs ?? undefined,
        note: note.trim(),
        expected: expected.trim() || undefined,
        actual: actual.trim() || undefined,
        severity,
        preWindowSeconds: props.preWindowSeconds ?? 15,
        postWindowSeconds: props.postWindowSeconds ?? 10,
      });
      setDefect({
        markedAtMs: res.markedAtMs,
        windowStartMs: res.windowStartMs,
        windowEndMs: res.windowEndMs,
        preWindowSeconds: res.preWindowSeconds,
        postWindowSeconds: res.postWindowSeconds,
        stepCount: res.stepCount ?? 0,
      });
      setDefectFormOpen(false);
      await Promise.all([
        loadOperationsPage({ rebuild: true }),
        refreshDefectMarks(),
      ]);
      notify('已锁定缺陷复现时间窗');
    } catch (err) {
      props.onError(props.toUiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDefectMark = async (defectId: string): Promise<void> => {
    const api = getApi();
    if (!sessionId || typeof api?.deleteTestDefectMark !== 'function') return;
    setBusy(true);
    try {
      await api.deleteTestDefectMark({ sessionId, defectId });
      if (editingDefectId === defectId) setEditingDefectId(null);
      await refreshDefectMarks();
      notify('已删除缺陷标记并重算保护区间');
    } catch (err) {
      props.onError(props.toUiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleClearDefect = async (): Promise<void> => {
    setDefect(null);
    notify('已清除缺陷标记时间窗');
  };

  const handleBuildRepro = useCallback(async (): Promise<void> => {
    const api = getApi();
    const defectNote = note.trim() || actual.trim() || undefined;
    if (typeof api?.renderTestSessionReproSteps === 'function' && sessionId) {
      try {
        const rendered = await api.renderTestSessionReproSteps({
          sessionId,
          windowStartMs: defect?.windowStartMs,
          windowEndMs: defect?.windowEndMs,
          defectNote,
        });
        const renderedText =
          typeof rendered === 'string'
            ? rendered
            : typeof (rendered as { text?: unknown } | null)?.text === 'string'
              ? (rendered as { text: string }).text
              : '';
        if (renderedText.trim()) {
          setReproText(renderedText);
          setIsReproModalOpen(true);
          return;
        }
      } catch {
        // Fall back to client generator
      }
    }

    const text = buildOperationReproText({
      sessionId: sessionId || '',
      operations: windowedOperations,
      defectNote,
      markedAtMs: defect?.markedAtMs,
      windowStartMs: defect?.windowStartMs,
      windowEndMs: defect?.windowEndMs,
    });
    setReproText(text);
    setIsReproModalOpen(true);
  }, [actual, defect?.markedAtMs, defect?.windowEndMs, defect?.windowStartMs, note, sessionId, windowedOperations]);

  const prevReproSeqRef = useRef(props.reproOpenSeq ?? 0);
  useEffect(() => {
    if ((props.reproOpenSeq ?? 0) > prevReproSeqRef.current) {
      prevReproSeqRef.current = props.reproOpenSeq ?? 0;
      void handleBuildRepro();
    }
  }, [handleBuildRepro, props.reproOpenSeq]);

  const handleExportPack = async (): Promise<void> => {
    const api = getApi();
    if (!sessionId || !api?.exportTestDefectPack) {
      props.onError('当前环境不能导出缺陷包');
      return;
    }
    setBusy(true);
    try {
      const res = await api.exportTestDefectPack({
        sessionId,
        markedAtMs: defect?.markedAtMs,
        preWindowSeconds: defect?.preWindowSeconds ?? props.preWindowSeconds,
        postWindowSeconds: defect?.postWindowSeconds ?? props.postWindowSeconds,
        note: note.trim() || undefined,
        expected: expected.trim() || undefined,
        actual: actual.trim() || undefined,
      });
      notify(`缺陷包已导出: ${res.packDir || res.reproStepsPath}`);
    } catch (err) {
      props.onError(props.toUiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStep = async (
    operationId: string,
    patch: OperationOverridePatch,
  ): Promise<void> => {
    const api = getApi();
    if (!sessionId) return;
    setBusy(true);
    try {
      if (typeof api?.updateTestSessionOperation === 'function') {
        await api.updateTestSessionOperation({
          sessionId,
          operationId,
          ...patch,
        });
        if (
          patch.reason === 'restore-auto-selection' &&
          typeof api.rebuildTestSessionOperations === 'function'
        ) {
          await api.rebuildTestSessionOperations({ sessionId });
        }
      } else if (typeof api?.updateTestSessionStep === 'function') {
        await api.updateTestSessionStep({
          sessionId,
          stepId: operationId,
          title: patch.title,
          summary: patch.resultSummary,
          businessAlias: patch.businessAlias,
          ignored: patch.ignored,
          note: patch.note,
        });
      }
      await loadOperationsPage({ rebuild: false });
      notify('步骤状态已更新');
    } catch (err) {
      props.onError(props.toUiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!props.session) {
    return (
      <section className={clsx(styles.panel, props.sheetMode && styles.sheetPanel)} data-ui-scope="review" aria-label="记录与回顾">
        <div className={styles.emptySheet}>
          <h3>等待会话</h3>
          <p>开始录制或从左侧选择一条历史会话。</p>
        </div>
      </section>
    );
  }

  /* ---- SINGLE-COLUMN SLIDE-OVER SHEET MODE ---- */
  if (props.sheetMode) {
    const isSemanticEnabled = props.semanticEnabled ?? props.enabled;
    const canEditMeta = capabilities?.canEditMeta !== false;
    const canMark = Boolean(props.enabled && sessionId && capabilities?.canMarkDefect !== false);
    const canExport = Boolean(props.enabled && sessionId && capabilities?.canExportPack !== false);
    const statusBannerText = reviewStatusMessage(loading ? 'loading' : reviewStatus);

    return (
      <section className={clsx(styles.panel, styles.sheetPanel)} data-ui-scope="review" aria-label="审查侧栏">
        <header className={styles.sheetHeader}>
          <div className={styles.sheetTabs} role="tablist" aria-label="审查分页">
            {(
              [
                { id: 'steps', label: '步骤' },
                { id: 'defects', label: '缺陷' },
                { id: 'info', label: '信息' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={sheetTab === tab.id}
                className={clsx(styles.sheetTab, sheetTab === tab.id && styles.sheetTabActive)}
                onClick={() => setSheetTab(tab.id)}
              >
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
          {props.onCloseSheet ? (
            <button
              type="button"
              className={styles.sheetCloseBtn}
              aria-label="收起审查"
              title="收起审查"
              onClick={props.onCloseSheet}
            >
              <X size={15} aria-hidden="true" />
            </button>
          ) : null}
        </header>

        {capabilities?.readOnlyReason ? (
          <div className={styles.sheetNoticeWarn} role="status">{capabilities.readOnlyReason}</div>
        ) : null}

        {defect && (sheetTab === 'steps' || sheetTab === 'defects') ? (
          <div className={styles.sheetFilterBanner} role="status">
            <span>已按缺陷时间窗过滤</span>
            <button
              type="button"
              className={styles.textLinkBtn}
              onClick={() => { void handleClearDefect(); }}
            >
              显示全部步骤
            </button>
          </div>
        ) : null}

        {sheetTab === 'steps' ? (
          <div className={styles.sheetBody}>
            {stepDetailOpen && selectedOperation ? (
              <div className={styles.drillWrap}>
                <button
                  type="button"
                  className={styles.backLink}
                  onClick={() => setStepDetailOpen(false)}
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                  <span>返回步骤列表</span>
                </button>
                <div className={styles.drillScroll}>
                  <ReviewInspectorPanel
                    operation={selectedOperation}
                    onSaveStep={handleSaveStep}
                    editableOperationFields={capabilities?.editableOperationFields}
                    busy={busy}
                  />
                </div>
              </div>
            ) : (
              <ReviewOperationsList
                operations={visibleOperations}
                sessionStartedAtMs={props.session?.startedAtMs ?? operations[0]?.startedAtMs}
                selectedOperationId={selectedOperation?.operationId ?? null}
                onSelectOperation={(op) => {
                  setSelectedOperationId(op.operationId);
                  props.onPlaybackFocusChange?.({
                    eventId: op.operationId,
                    sessionId: op.sessionId || sessionId || '',
                    occurredAtMs: op.startedAtMs,
                    displayId: op.action?.coordinate?.displayId ?? undefined,
                  });
                }}
                onOpenDetail={(op) => {
                  setSelectedOperationId(op.operationId);
                  setStepDetailOpen(true);
                  props.onPlaybackFocusChange?.({
                    eventId: op.operationId,
                    sessionId: op.sessionId || sessionId || '',
                    occurredAtMs: op.startedAtMs,
                    displayId: op.action?.coordinate?.displayId ?? undefined,
                  });
                }}
                searchQuery={searchQuery}
                onSearchQueryChange={setSearchQuery}
                filterKind={filterKind}
                onFilterKindChange={setFilterKind}
                showIgnored={showIgnored}
                onToggleShowIgnored={setShowIgnored}
                ignoredCount={ignoredCount}
                onRefresh={() => { void loadOperationsPage({ rebuild: isRecording }); }}
                onRebuild={() => {
                  if (capabilities?.canRebuildOperations !== false) {
                    void loadOperationsPage({ rebuild: true });
                  }
                }}
                canRebuild={capabilities?.canRebuildOperations !== false}
                loading={loading}
                hasMore={Boolean(nextCursor)}
                onLoadMore={() => { void loadOperationsPage({ cursor: nextCursor, append: true }); }}
              />
            )}
          </div>
        ) : null}

        {sheetTab === 'defects' ? (
          <div className={styles.sheetBody}>
            <div className={styles.defectTopBar}>
              <Button
                variant="primary"
                size="sm"
                disabled={busy || !canMark}
                icon={<Plus size={13} aria-hidden="true" />}
                onClick={() => {
                  setEditingDefectId(null);
                  setNote('');
                  setExpected('');
                  setActual('');
                  setDefectFormOpen((open) => !open);
                }}
              >
                标记当前位置
              </Button>
            </div>

            {defectFormOpen ? (
              <div className={styles.defectInlineForm}>
                <input
                  className={styles.input}
                  value={note}
                  disabled={busy || !canMark}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="缺陷现象 / 核心摘要…"
                  maxLength={200}
                />
                <select
                  aria-label="严重级别"
                  className={styles.input}
                  value={severity}
                  disabled={busy || !canMark}
                  onChange={(e) => setSeverity(e.target.value as DefectSeverity)}
                >
                  <option value="blocker">阻塞 (Blocker)</option>
                  <option value="critical">严重 (Critical)</option>
                  <option value="major">一般 (Major)</option>
                  <option value="minor">轻微 (Minor)</option>
                </select>
                <textarea
                  className={styles.textarea}
                  rows={2}
                  value={expected}
                  disabled={busy || !canMark}
                  onChange={(e) => setExpected(e.target.value)}
                  placeholder="预期结果…"
                />
                <textarea
                  className={styles.textarea}
                  rows={2}
                  value={actual}
                  disabled={busy || !canMark}
                  onChange={(e) => setActual(e.target.value)}
                  placeholder="实际表现…"
                />
                <div className={styles.inlineFormActions}>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => { setDefectFormOpen(false); setEditingDefectId(null); }}
                  >
                    取消
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy || !canMark || !note.trim()}
                    onClick={() => { void handleMarkDefect(); }}
                  >
                    {editingDefectId ? '保存修订' : '保存标记'}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className={styles.defectCardsScroll}>
              {defectMarks.length === 0 ? (
                <div className={styles.emptySheet}>暂无缺陷标记</div>
              ) : (
                defectMarks.map((mark) => (
                  <div key={mark.defectId} className={styles.defectCard}>
                    <div className={styles.defectCardHead}>
                      <span className={styles.defectCardMeta}>
                        {formatClockMs(Math.max(0, mark.markedAtMs - (props.session?.startedAtMs ?? mark.markedAtMs)))} · {mark.severity}
                      </span>
                      <button
                        type="button"
                        className={styles.textLinkBtn}
                        onClick={() => {
                          props.onPlaybackFocusChange?.({
                            eventId: mark.defectId,
                            sessionId: mark.sessionId,
                            occurredAtMs: mark.markedAtMs,
                          });
                        }}
                      >
                        定位
                      </button>
                    </div>
                    <div className={styles.defectCardTitle}>{mark.note || '未命名缺陷'}</div>
                    {mark.expected ? <div className={styles.defectCardSub}>预期：{mark.expected}</div> : null}
                    {mark.actual ? <div className={styles.defectCardSub}>实际：{mark.actual}</div> : null}
                    <div className={styles.defectCardActions}>
                      {props.onSelectRangeForExport ? (
                        <button
                          type="button"
                          className={styles.cardActionBtn}
                          onClick={() => props.onSelectRangeForExport?.({ startMs: mark.windowStartMs, endMs: mark.windowEndMs })}
                        >
                          设为选区
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={styles.cardActionBtn}
                        disabled={busy || !canMark}
                        onClick={() => {
                          setEditingDefectId(mark.defectId);
                          setNote(mark.note);
                          setExpected(mark.expected ?? '');
                          setActual(mark.actual ?? '');
                          setSeverity(mark.severity);
                          setDefectFormOpen(true);
                        }}
                      >
                        <Pencil size={11} aria-hidden="true" />
                        <span>编辑</span>
                      </button>
                      <button
                        type="button"
                        className={clsx(styles.cardActionBtn, styles.cardActionDanger)}
                        disabled={busy || !canMark}
                        onClick={() => setDeleteDefectId(mark.defectId)}
                      >
                        <Trash2 size={11} aria-hidden="true" />
                        <span>删除</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className={styles.sheetFooter}>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => { void handleBuildRepro(); }}>
                生成复现步骤
              </Button>
              <Button variant="secondary" size="sm" disabled={busy || !canExport} onClick={() => { void handleExportPack(); }}>
                导出证据包
              </Button>
            </div>
          </div>
        ) : null}

        {sheetTab === 'info' ? (
          <div className={styles.sheetInfoScroll}>
            <div className={styles.infoBlock}>
              <label className={styles.infoLabel} htmlFor="sheet-session-name">会话名称</label>
              <input
                id="sheet-session-name"
                className={styles.input}
                value={metaName}
                maxLength={80}
                disabled={busy || !canEditMeta}
                onChange={(e) => setMetaName(e.target.value)}
              />
              <label className={styles.infoLabel} htmlFor="sheet-session-notes">备注</label>
              <textarea
                id="sheet-session-notes"
                className={styles.textarea}
                rows={3}
                value={metaNotes}
                maxLength={2000}
                disabled={busy || !canEditMeta}
                onChange={(e) => setMetaNotes(e.target.value)}
              />
              <div className={styles.inlineFormActions}>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy || !canEditMeta}
                  onClick={() => { void handleSaveMeta(metaName, metaNotes); }}
                >
                  保存会话信息
                </Button>
              </div>
            </div>

            <div className={styles.infoDivider} />

            <div className={styles.infoMetaList}>
              <div className={styles.infoMetaRow}>
                <span>操作记录</span>
                <strong>{visibleOperations.length} / {totalCount || operations.length}</strong>
              </div>
              <div className={styles.infoMetaRow}>
                <span>语义记录</span>
                <strong>{isSemanticEnabled ? '已开启' : '未开启'}</strong>
              </div>
              {props.encoderSummary ? (
                <div className={styles.infoMetaRow}>
                  <span>编码路径</span>
                  <strong>{props.encoderSummary.encoderLabel} · {props.encoderSummary.pathLabel}</strong>
                </div>
              ) : null}
              {typeof props.metrics?.lastCaptureLatencyMs === 'number' ? (
                <div className={styles.infoMetaRow}>
                  <span>捕获时延</span>
                  <strong>{props.metrics.lastCaptureLatencyMs.toFixed(1)} ms</strong>
                </div>
              ) : null}
              {typeof props.resourceUsage?.totalWorkingSetMb === 'number' ? (
                <div className={styles.infoMetaRow}>
                  <span>内存占用</span>
                  <strong>{Math.round(props.resourceUsage.totalWorkingSetMb)} MB</strong>
                </div>
              ) : null}
            </div>

            {!isSemanticEnabled && props.onOpenSettings ? (
              <Button variant="secondary" size="sm" onClick={props.onOpenSettings}>
                开启语义记录设置
              </Button>
            ) : null}

            {statusBannerText ? (
              <div className={styles.statusBanner} role="status">
                <span>{statusBannerText}</span>
                {diagnostics && diagnostics.length > 0 ? (
                  <span>{diagnostics.map((d) => d.code).join(' · ')}</span>
                ) : null}
              </div>
            ) : null}

            <div className={styles.infoDivider} />

            <div className={styles.sessionIdRow}>
              <code className={styles.sessionIdCode}>{props.session.sessionId}</code>
              <button
                type="button"
                className={styles.cardActionBtn}
                onClick={() => {
                  void navigator.clipboard.writeText(props.session!.sessionId).then(() => {
                    notify(`已复制会话 ID: ${props.session!.sessionId}`);
                  });
                }}
              >
                <Copy size={12} aria-hidden="true" />
                <span>复制</span>
              </button>
            </div>
          </div>
        ) : null}

        <ConfirmDialog
          open={deleteDefectId !== null}
          title="删除缺陷标记？"
          description="删除后将同步移除该标记并重算保护时间区间。"
          confirmLabel="删除标记"
          cancelLabel="取消"
          busy={busy}
          onCancel={() => setDeleteDefectId(null)}
          onConfirm={() => {
            const id = deleteDefectId;
            setDeleteDefectId(null);
            if (id) void handleDeleteDefectMark(id);
          }}
        />

        <ReviewReproModal
          isOpen={isReproModalOpen}
          reproText={reproText}
          sessionName={props.session?.name || props.session?.sessionId}
          defectNote={note}
          expected={expected}
          actual={actual}
          defectSeverity={severity}
          operations={windowedOperations}
          onClose={() => setIsReproModalOpen(false)}
          onCopy={(copied) => {
            const textToCopy = copied ?? reproText;
            void navigator.clipboard.writeText(textToCopy).then(() => {
              notify('已复制复现步骤文本');
            });
          }}
        />
      </section>
    );
  }

  /* ---- STANDALONE MODE (used by isolated unit tests) ---- */
  return (
    <section className={styles.panel} data-ui-scope="review" aria-label="记录与回顾">
      <ReviewSessionInfoCard
        session={props.session}
        enabled={props.enabled}
        capabilities={capabilities}
        totalOperations={totalCount || operations.length}
        visibleOperations={visibleOperations.length}
        layoutMode={layoutMode}
        onLayoutModeChange={setLayoutMode}
        defectLocked={Boolean(defect)}
        defectPreWindow={defect?.preWindowSeconds}
        defectPostWindow={defect?.postWindowSeconds}
        defectStepCount={defect?.stepCount}
        onClearDefectWindow={() => { void handleClearDefect(); }}
        onOpenMarker={() => setMarkerCollapsed(false)}
        onOpenSettings={props.onOpenSettings}
        onSaveMeta={handleSaveMeta}
        busy={busy}
        reviewStatus={loading ? 'loading' : reviewStatus}
        statusBanner={reviewStatusMessage(loading ? 'loading' : reviewStatus)}
        diagnostics={diagnostics}
      />

      {capabilities?.readOnlyReason ? (
        <p className={styles.statusBanner} role="status">{capabilities.readOnlyReason}</p>
      ) : null}

      <ReviewDefectForm
        note={note}
        onNoteChange={setNote}
        expected={expected}
        onExpectedChange={setExpected}
        actual={actual}
        onActualChange={setActual}
        severity={severity}
        onSeverityChange={setSeverity}
        isDefectMarked={Boolean(defect)}
        preWindowSeconds={props.preWindowSeconds ?? 15}
        postWindowSeconds={props.postWindowSeconds ?? 10}
        onMarkDefect={handleMarkDefect}
        onClearDefect={handleClearDefect}
        onExportPack={handleExportPack}
        onBuildRepro={() => { void handleBuildRepro(); }}
        defectMarks={defectMarks}
        editingDefectId={editingDefectId}
        onEditDefectMark={(mark) => {
          setEditingDefectId(mark.defectId);
          setNote(mark.note);
          setExpected(mark.expected ?? '');
          setActual(mark.actual ?? '');
          setSeverity(mark.severity);
          setDefect({
            markedAtMs: mark.markedAtMs,
            windowStartMs: mark.windowStartMs,
            windowEndMs: mark.windowEndMs,
            preWindowSeconds: mark.preWindowSeconds,
            postWindowSeconds: mark.postWindowSeconds,
            stepCount: mark.stepCount,
          });
        }}
        onCancelEditDefectMark={() => setEditingDefectId(null)}
        onDeleteDefectMark={handleDeleteDefectMark}
        busy={busy}
        canMarkDefect={Boolean(props.enabled && sessionId && capabilities?.canMarkDefect !== false)}
        canExportPack={Boolean(props.enabled && sessionId && capabilities?.canExportPack !== false)}
        collapsed={markerCollapsed}
        onToggleCollapse={() => setMarkerCollapsed(!markerCollapsed)}
      />

      <div className={layoutMode === 'split' ? styles.layoutSplit : styles.layoutInline}>
        <ReviewOperationsList
          operations={visibleOperations}
          sessionStartedAtMs={props.session?.startedAtMs ?? operations[0]?.startedAtMs}
          selectedOperationId={selectedOperation?.operationId ?? null}
          onSelectOperation={(op) => {
            setSelectedOperationId(op.operationId);
            props.onPlaybackFocusChange?.({
              eventId: op.operationId,
              sessionId: op.sessionId || sessionId || '',
              occurredAtMs: op.startedAtMs,
              displayId: op.action?.coordinate?.displayId ?? undefined,
            });
          }}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          filterKind={filterKind}
          onFilterKindChange={setFilterKind}
          showIgnored={showIgnored}
          onToggleShowIgnored={setShowIgnored}
          ignoredCount={ignoredCount}
          onRefresh={() => { void loadOperationsPage({ rebuild: isRecording }); }}
          onRebuild={() => {
            if (capabilities?.canRebuildOperations !== false) {
              void loadOperationsPage({ rebuild: true });
            }
          }}
          canRebuild={capabilities?.canRebuildOperations !== false}
          loading={loading}
          hasMore={Boolean(nextCursor)}
          onLoadMore={() => { void loadOperationsPage({ cursor: nextCursor, append: true }); }}
        />

        <ReviewInspectorPanel
          operation={selectedOperation}
          onSaveStep={handleSaveStep}
          editableOperationFields={capabilities?.editableOperationFields}
          busy={busy}
        />
      </div>

      <ReviewReproModal
        isOpen={isReproModalOpen}
        reproText={reproText}
        sessionName={props.session?.name || props.session?.sessionId}
        defectNote={note}
        expected={expected}
        actual={actual}
        defectSeverity={severity}
        operations={windowedOperations}
        onClose={() => setIsReproModalOpen(false)}
        onCopy={(copied) => {
          const textToCopy = copied ?? reproText;
          void navigator.clipboard.writeText(textToCopy).then(() => {
            notify('已复制复现步骤文本');
          });
        }}
      />
    </section>
  );
}

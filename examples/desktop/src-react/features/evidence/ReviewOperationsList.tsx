import React, { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import type { TestSessionOperationRecord } from '../../../types/operation-contracts';
import {
  formatActionKindLabel,
  formatRelativeOperationTime,
  operationStatusPresentation,
} from '../../lib/operation-adapter';
import { Badge, type BadgeTone } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { OutcomeStatusIcon } from '../../ui/icons';
import styles from './RecordingReview.module.css';

export type ReviewOperationsListProps = {
  operations: TestSessionOperationRecord[];
  sessionStartedAtMs?: number;
  selectedOperationId: string | null;
  onSelectOperation: (op: TestSessionOperationRecord) => void;
  onOpenDetail?: (op: TestSessionOperationRecord) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  filterKind: 'all' | 'issue' | 'click' | 'input';
  onFilterKindChange: (kind: 'all' | 'issue' | 'click' | 'input') => void;
  showIgnored?: boolean;
  onToggleShowIgnored?: (next: boolean) => void;
  ignoredCount?: number;
  onRefresh: () => void;
  onRebuild: () => void;
  canRebuild?: boolean;
  loading?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
};

const VIRTUAL_ROW_HEIGHT = 64;
const VIRTUAL_OVERSCAN = 6;
const VIRTUAL_THRESHOLD = 100;

export function ReviewOperationsList({
  operations,
  sessionStartedAtMs,
  selectedOperationId,
  onSelectOperation,
  onOpenDetail,
  searchQuery,
  onSearchQueryChange,
  filterKind,
  onFilterKindChange,
  showIgnored = false,
  onToggleShowIgnored,
  ignoredCount = 0,
  onRefresh,
  onRebuild,
  canRebuild = true,
  loading,
  hasMore,
  onLoadMore,
}: ReviewOperationsListProps) {
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const syncSize = () => {
      setViewportHeight(el.clientHeight);
    };
    syncSize();
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(syncSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  const isVirtualized = operations.length > VIRTUAL_THRESHOLD && viewportHeight > 0;
  const { startIndex, endIndex, topSpacerPx, bottomSpacerPx } = useMemo(() => {
    if (!isVirtualized) {
      return {
        startIndex: 0,
        endIndex: operations.length,
        topSpacerPx: 0,
        bottomSpacerPx: 0,
      };
    }
    const start = Math.max(0, Math.floor(scrollTop / VIRTUAL_ROW_HEIGHT) - VIRTUAL_OVERSCAN);
    const end = Math.min(
      operations.length,
      Math.ceil((scrollTop + viewportHeight) / VIRTUAL_ROW_HEIGHT) + VIRTUAL_OVERSCAN,
    );
    return {
      startIndex: start,
      endIndex: end,
      topSpacerPx: start * VIRTUAL_ROW_HEIGHT,
      bottomSpacerPx: Math.max(0, (operations.length - end) * VIRTUAL_ROW_HEIGHT),
    };
  }, [isVirtualized, operations.length, scrollTop, viewportHeight]);

  const visibleOperations = useMemo(
    () => (isVirtualized ? operations.slice(startIndex, endIndex) : operations),
    [endIndex, isVirtualized, operations, startIndex],
  );

  useEffect(() => {
    if (!selectedOperationId) return;
    if (isVirtualized && listRef.current) {
      const idx = operations.findIndex((op) => op.operationId === selectedOperationId);
      if (idx >= 0) {
        const rowTop = idx * VIRTUAL_ROW_HEIGHT;
        const rowBottom = rowTop + VIRTUAL_ROW_HEIGHT;
        if (rowTop < listRef.current.scrollTop) {
          listRef.current.scrollTop = rowTop;
        } else if (rowBottom > listRef.current.scrollTop + viewportHeight) {
          listRef.current.scrollTop = Math.max(0, rowBottom - viewportHeight);
        }
      }
      return;
    }
    const row = rowRefs.current.get(selectedOperationId);
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [isVirtualized, operations, selectedOperationId, viewportHeight]);

  return (
    <section className={styles.sectionCard} aria-label="操作步骤列表">
      <div className={styles.cardHeader}>
        <div className={styles.templateTabs}>
          <input
            className={styles.input}
            placeholder="搜索操作、控件或结果…"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
          />
          {(['all', 'issue', 'click', 'input'] as const).map((kind) => {
            const labels = {
              all: '全部',
              issue: '异常/待查',
              click: '点击',
              input: '输入',
            };
            return (
              <Button
                key={kind}
                variant={filterKind === kind ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => onFilterKindChange(kind)}
              >
                {labels[kind]}
              </Button>
            );
          })}
          {onToggleShowIgnored && ignoredCount > 0 ? (
            <label className={styles.toggleChipRow}>
              <input
                type="checkbox"
                checked={showIgnored}
                onChange={(e) => onToggleShowIgnored(e.target.checked)}
              />
              <span>显示已忽略 ({ignoredCount})</span>
            </label>
          ) : null}
        </div>

        <div className={styles.templateTabs}>
          <Button variant="ghost" size="sm" onClick={onRefresh} disabled={loading} title="刷新操作列表">
            刷新
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onRebuild}
            disabled={loading || !canRebuild}
            title="重新推导语义操作"
          >
            重建语义
          </Button>
        </div>
      </div>

      <div
        ref={listRef}
        className={styles.operationsList}
        data-virtualized={isVirtualized ? 'true' : 'false'}
        onScroll={(e) => {
          if (operations.length > VIRTUAL_THRESHOLD) {
            setScrollTop(e.currentTarget.scrollTop);
          }
        }}
      >
        {operations.length === 0 ? (
          <div className={styles.operationMeta}>
            暂无匹配的操作步骤
          </div>
        ) : (
          <>
            {topSpacerPx > 0 ? (
              <div style={{ height: `${topSpacerPx}px`, flexShrink: 0 }} aria-hidden="true" />
            ) : null}
            {visibleOperations.map((op, offsetIdx) => {
              const idx = startIndex + offsetIdx;
            const isSelected = op.operationId === selectedOperationId;
            const statusConfig = operationStatusPresentation(op.outcome?.status);
            const actionKind = formatActionKindLabel(op.action?.kind);
            const relativeMs =
              typeof op.relativeMsFromSessionStart === 'number' && op.relativeMsFromSessionStart > 0
                ? op.relativeMsFromSessionStart
                : sessionStartedAtMs !== undefined
                  ? Math.max(0, op.startedAtMs - sessionStartedAtMs)
                  : 0;
            const timeLabel = formatRelativeOperationTime(relativeMs);

            return (
              <div
                key={op.operationId || idx}
                ref={(el) => {
                  if (el && op.operationId) rowRefs.current.set(op.operationId, el);
                  else if (op.operationId) rowRefs.current.delete(op.operationId);
                }}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                data-operation-id={op.operationId}
                className={clsx(
                  styles.operationRow,
                  isSelected && styles.operationRowSelected,
                  op.ignored && styles.operationRowIgnored,
                )}
                onClick={() => onSelectOperation(op)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectOperation(op);
                  }
                }}
              >
                <Badge
                  tone={
                    (statusConfig.tone === 'info' ? 'accent' : statusConfig.tone) as BadgeTone
                  }
                >
                  <OutcomeStatusIcon status={op.outcome?.status} />
                  <span>{statusConfig.shortLabel}</span>
                </Badge>
                <span className={styles.operationMeta}>
                  {actionKind}
                </span>
                <div className={styles.operationHeadline}>
                  <div className={styles.operationTitle}>
                    {op.businessAlias || op.title || '未命名操作'}
                    {op.ignored ? '（已忽略）' : ''}
                  </div>
                  {op.resultSummary ? (
                    <div className={styles.operationMeta}>
                      {op.resultSummary}
                    </div>
                  ) : null}
                </div>
                <span className={styles.operationMeta}>
                  {timeLabel}
                </span>
                {onOpenDetail ? (
                  <button
                    type="button"
                    className={styles.detailChevronBtn}
                    title="查看详情与修订"
                    aria-label="查看步骤详情"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetail(op);
                    }}
                  >
                    详情
                  </button>
                ) : null}
              </div>
            );
          })}
            {bottomSpacerPx > 0 ? (
              <div style={{ height: `${bottomSpacerPx}px`, flexShrink: 0 }} aria-hidden="true" />
            ) : null}
          </>
        )}
      </div>

      {hasMore && onLoadMore ? (
        <div className={styles.modalActions}>
          <Button variant="ghost" size="sm" onClick={onLoadMore} disabled={loading}>
            {loading ? '正在加载更多…' : '加载更多步骤'}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

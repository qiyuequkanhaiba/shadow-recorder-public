import React, { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Copy, Plus, X } from 'lucide-react';
import type { TestSessionState } from '../../../types/contracts';
import { Button } from '../../ui/Button';
import styles from './SessionListRail.module.css';

export type SessionListRailProps = {
  sessions: TestSessionState[];
  selectedSessionId: string | null;
  activeSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  selection: string[];
  selectionRevealSeq?: number;
  onSelectionChange: (ids: string[]) => void;
  isSelectionMode: boolean;
  onToggleSelectionMode: (active: boolean) => void;
  onDeleteSelected: () => void;
  busy?: boolean;
  onCopyNotice?: (message: string) => void;
  floating?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
  onNewRecording?: () => void;
};

function formatSessionDuration(session: TestSessionState): string {
  const start = session.startedAtMs || 0;
  const end = session.endedAtMs || session.updatedAtMs || start;
  const durationSec = Math.max(0, Math.round((end - start) / 1000));
  const mins = Math.floor(durationSec / 60);
  const secs = durationSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSessionListTime(timestampMs?: number): string {
  if (!timestampMs) return '未知时间';
  const d = new Date(timestampMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatGroupDate(timestampMs: number): string {
  const target = new Date(timestampMs);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const thatDay = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const diffDays = Math.round((today - thatDay) / (24 * 3600 * 1000));
  if (diffDays === 0) return '今天';
  if (diffDays === 1) return '昨天';
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
}

type SessionDateGroup = {
  label: string;
  sessions: TestSessionState[];
};

function groupSessionsByDate(sessions: TestSessionState[]): SessionDateGroup[] {
  const groups: Map<string, TestSessionState[]> = new Map();
  for (const session of sessions) {
    const time = session.startedAtMs || Date.now();
    const label = formatGroupDate(time);
    const existing = groups.get(label);
    if (existing) {
      existing.push(session);
    } else {
      groups.set(label, [session]);
    }
  }
  return Array.from(groups.entries()).map(([label, groupedSessions]) => ({
    label,
    sessions: groupedSessions,
  }));
}

export function SessionListRail({
  sessions,
  selectedSessionId,
  activeSessionId,
  onSelectSession,
  selection,
  selectionRevealSeq,
  onSelectionChange,
  isSelectionMode,
  onToggleSelectionMode,
  onDeleteSelected,
  busy,
  onCopyNotice,
  floating = false,
  isOpen = true,
  onClose,
  onNewRecording,
}: SessionListRailProps) {
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (selectionRevealSeq) {
      setSearchQuery('');
    }
  }, [selectionRevealSeq]);

  const historicalSessions = useMemo(
    () => sessions.filter((s) => s.status !== 'active' && s.status !== 'paused'),
    [sessions],
  );

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((session) => {
      const name = (session.name || '').toLowerCase();
      const id = (session.sessionId || '').toLowerCase();
      const time = formatSessionListTime(session.startedAtMs).toLowerCase();
      return name.includes(q) || id.includes(q) || time.includes(q);
    });
  }, [searchQuery, sessions]);

  const filteredHistoricalSessions = useMemo(
    () => filteredSessions.filter((s) => s.status !== 'active' && s.status !== 'paused'),
    [filteredSessions],
  );

  const visibleHistoricalIds = useMemo(
    () => filteredHistoricalSessions.map((s) => s.sessionId),
    [filteredHistoricalSessions],
  );

  const allVisibleSelected =
    visibleHistoricalIds.length > 0 &&
    visibleHistoricalIds.every((id) => selection.includes(id));

  const dateGroups = useMemo(
    () => groupSessionsByDate(filteredSessions),
    [filteredSessions],
  );

  if (floating && !isOpen) {
    return null;
  }

  const handleCopyId = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(sessionId).then(() => {
      onCopyNotice?.(`已复制会话ID: ${sessionId}`);
    });
  };

  return (
    <aside
      className={clsx(styles.rail, floating && styles.floatingRail)}
      data-ui-scope="review"
      aria-label="录制会话列表"
    >
      <div className={styles.header}>
        <div className={styles.title}>会话</div>
        <div className={styles.headerActions}>
          {historicalSessions.length > 0 && !isSelectionMode ? (
            <button
              type="button"
              className={styles.manageBtn}
              onClick={() => onToggleSelectionMode(true)}
            >
              选择模式
            </button>
          ) : null}
          {floating && onClose ? (
            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              aria-label="关闭会话列表"
              title="关闭会话列表"
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      <div className={styles.searchWrapper}>
        <input
          type="text"
          className={styles.searchInput}
          placeholder="搜索会话…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="搜索会话"
        />
        {searchQuery ? (
          <button
            type="button"
            className={styles.searchClear}
            onClick={() => setSearchQuery('')}
            aria-label="清除搜索"
            title="清除搜索"
          >
            <X size={12} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {historicalSessions.length > 0 && isSelectionMode ? (
        <div className={styles.toolbar}>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={(e) => {
                if (e.target.checked) {
                  onSelectionChange(
                    Array.from(new Set([...selection, ...visibleHistoricalIds])),
                  );
                } else {
                  onSelectionChange(
                    selection.filter((id) => !visibleHistoricalIds.includes(id)),
                  );
                }
              }}
            />
            全选
          </label>
          <div className={styles.toolbarActions}>
            <Button
              variant="danger"
              size="sm"
              disabled={selection.length === 0 || busy}
              onClick={onDeleteSelected}
            >
              删除所选{selection.length > 0 ? ` (${selection.length})` : ''}
            </Button>
            <button
              type="button"
              className={styles.manageBtn}
              onClick={() => {
                onToggleSelectionMode(false);
                onSelectionChange([]);
              }}
            >
              退出选择
            </button>
          </div>
        </div>
      ) : null}

      <div className={styles.list}>
        {sessions.length === 0 ? (
          <div className={styles.empty}>暂无会话，开始录制后会显示在这里。</div>
        ) : filteredSessions.length === 0 ? (
          <div className={styles.empty}>未匹配到“{searchQuery}”的会话</div>
        ) : (
          dateGroups.map((group) => (
            <div key={group.label} className={styles.group}>
              <div className={styles.groupLabel}>{group.label}</div>
              {group.sessions.map((session) => {
                const currentSelectedId = selectedSessionId ?? activeSessionId;
                const isSelected = session.sessionId === currentSelectedId;
                const isLive = session.status === 'active' || session.status === 'paused';
                const checked = selection.includes(session.sessionId);

                return (
                  <div
                    key={session.sessionId}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelectionMode ? checked : isSelected}
                    data-session-id={session.sessionId}
                    className={clsx(styles.sessionRow, isSelected && styles.sessionRowSelected)}
                    onClick={() => onSelectSession(session.sessionId)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        onSelectSession(session.sessionId);
                      }
                    }}
                  >
                    {isSelectionMode && !isLive ? (
                      <input
                        type="checkbox"
                        className={styles.sessionCheckbox}
                        checked={checked}
                        aria-label={`选择 ${session.name?.trim() || session.sessionId}`}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const nextChecked = e.target.checked;
                          if (nextChecked) {
                            onSelectionChange(
                              selection.includes(session.sessionId)
                                ? selection
                                : [...selection, session.sessionId],
                            );
                          } else {
                            onSelectionChange(
                              selection.filter((id) => id !== session.sessionId),
                            );
                          }
                        }}
                      />
                    ) : null}

                    <span className={styles.sessionName}>
                      {session.name?.trim() || `会话 #${session.sessionId.slice(0, 6)}`}
                    </span>

                    {isLive ? (
                      <span className={styles.liveTag}>LIVE</span>
                    ) : (
                      <span className={styles.durationText}>{formatSessionDuration(session)}</span>
                    )}

                    <button
                      type="button"
                      className={styles.copyIdBtn}
                      title={`复制会话ID: ${session.sessionId}`}
                      aria-label={`复制会话ID: ${session.sessionId}`}
                      onClick={(e) => handleCopyId(e, session.sessionId)}
                    >
                      <Copy size={12} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {onNewRecording ? (
        <div className={styles.footer}>
          <button
            type="button"
            className={styles.newRecBtn}
            onClick={onNewRecording}
          >
            <Plus size={14} aria-hidden="true" />
            <span>新建录制</span>
          </button>
        </div>
      ) : null}
    </aside>
  );
}

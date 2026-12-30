import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import clsx from 'clsx';
import {
  Camera,
  ChevronDown,
  Copy,
  FolderOpen,
  HardDrive,
  MonitorUp,
  Moon,
  Pause,
  Pencil,
  Pin,
  Play,
  RotateCcw,
  Scissors,
  Settings,
  Square,
  Sun,
  Trash2,
} from 'lucide-react';

import { Button, IconButton } from '../ui';
import { RecordingClock } from './RecordingClock';
import styles from './TopBar.module.css';

export type WorkspaceTabId = 'main' | 'settings';

type ScreenshotHistoryEntry = {
  id: string;
  createdAtMs: number;
  width: number;
  height: number;
  filePath: string;
  thumbnailDataUrl?: string;
};

export type TopBarProps = {
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
  historicalSessionCount: number;
  recPillState: 'recording' | 'paused' | 'idle';
  recPillLabel: string;
  recPillAction: string;
  isRecording: boolean;
  isPaused?: boolean;
  recordingStartedAtMs?: number;
  unsavedCount?: number;
  diskFreeBytes?: number | null;
  diskLowWarning?: boolean;
  onOpenStorageSettings?: () => void;
  busy: boolean;
  onRecPillClick: () => void;
  onStopClick: () => void;
  onFloatingIslandClick: () => void;
  themeResolved: 'dark' | 'light';
  themeLabel: string;
  onCycleTheme: () => void;
  /* Single-canvas optional props */
  currentSessionTitle?: string;
  sessionSheetOpen?: boolean;
  onToggleSessionSheet?: () => void;
  reviewSheetOpen?: boolean;
  reviewHasDefects?: boolean;
  onToggleReviewSheet?: () => void;
  streamSelectNode?: ReactNode;
  exportMenuNode?: ReactNode;
};

export function TopBar({
  activeTab,
  onSelectTab,
  recPillState,
  recPillAction,
  isRecording,
  isPaused,
  recordingStartedAtMs,
  unsavedCount = 0,
  diskFreeBytes,
  diskLowWarning = false,
  onOpenStorageSettings,
  busy,
  onRecPillClick,
  onStopClick,
  onFloatingIslandClick,
  themeResolved,
  themeLabel,
  onCycleTheme,
  currentSessionTitle,
  sessionSheetOpen = false,
  onToggleSessionSheet,
  reviewSheetOpen = false,
  reviewHasDefects = false,
  onToggleReviewSheet,
  streamSelectNode,
  exportMenuNode,
}: TopBarProps) {
  const [screenshotMenuOpen, setScreenshotMenuOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState<ScreenshotHistoryEntry[]>([]);
  const [pinNotice, setPinNotice] = useState('');
  const screenshotMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!screenshotMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        screenshotMenuRef.current &&
        event.target instanceof Node &&
        !screenshotMenuRef.current.contains(event.target)
      ) {
        setScreenshotMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setScreenshotMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [screenshotMenuOpen]);

  const loadScreenshotHistory = async () => {
    const api = window.reqcaseShadowRecorder;
    if (!api?.listScreenshotHistory) return;
    setHistoryLoading(true);
    try {
      const items = await api.listScreenshotHistory();
      setHistoryItems(Array.isArray(items) ? items.slice(0, 5) : []);
    } catch {
      setHistoryItems([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleToggleScreenshotMenu = () => {
    const next = !screenshotMenuOpen;
    setScreenshotMenuOpen(next);
    setPinNotice('');
    if (next) {
      void loadScreenshotHistory();
    }
  };

  const useClockComponent = isPaused !== undefined || recordingStartedAtMs !== undefined;
  const lowDiskGiB =
    typeof diskFreeBytes === 'number' && Number.isFinite(diskFreeBytes)
      ? Math.max(0, Math.round((diskFreeBytes / (1024 * 1024 * 1024)) * 10) / 10)
      : null;
  const showLowDiskPill = Boolean(diskLowWarning) || (lowDiskGiB !== null && lowDiskGiB < 2);

  return (
    <header data-ui-scope="shell" className={styles.topBar}>
      <div className={styles.leftGroup}>
        <span className={styles.brandMark} aria-hidden="true">
          S
        </span>
        {onToggleSessionSheet ? (
          <button
            type="button"
            data-session-sheet-trigger=""
            className={clsx(styles.sessionTrigger, sessionSheetOpen && styles.sessionTriggerActive)}
            aria-label="切换录制会话"
            aria-expanded={sessionSheetOpen}
            title="点击展开会话列表"
            onClick={onToggleSessionSheet}
          >
            <span className={styles.sessionTitle}>{currentSessionTitle || '影子录制器'}</span>
            <ChevronDown size={13} className={styles.sessionChevron} aria-hidden="true" />
          </button>
        ) : (
          <strong className={styles.brandTitle}>{currentSessionTitle || '影子录制器'}</strong>
        )}
        {streamSelectNode}
      </div>

      <div className={styles.rightGroup}>
        {showLowDiskPill ? (
          <button
            type="button"
            className={styles.diskWarnPill}
            title="录制存储目录可用磁盘空间偏低，点击查看设置"
            aria-label={`磁盘空间偏低${lowDiskGiB !== null ? `：剩余 ${lowDiskGiB.toFixed(1)} GiB` : ''}`}
            onClick={() => onOpenStorageSettings?.()}
          >
            <HardDrive size={13} aria-hidden="true" />
            <span>
              {lowDiskGiB !== null ? `余量 ${lowDiskGiB.toFixed(1)}G` : '磁盘偏低'}
            </span>
          </button>
        ) : null}

        <div className={styles.statusToolbar} role="toolbar" aria-label="录制状态">
          <button
            type="button"
            className={clsx(
              styles.recButton,
              recPillState === 'idle' && styles.recStateIdle,
              recPillState === 'recording' && styles.recStateRecording,
              recPillState === 'paused' && styles.recStatePaused,
            )}
            disabled={busy}
            title={`点击${recPillAction}`}
            aria-label={recPillAction}
            onClick={onRecPillClick}
          >
            <span className={styles.recDot} aria-hidden="true" />
            {recPillState === 'recording' ? (
              <Pause size={13} aria-hidden="true" />
            ) : recPillState === 'paused' ? (
              <Play size={13} aria-hidden="true" />
            ) : null}
            <span className={styles.recLabel}>
              {recPillState === 'idle' ? (
                '录制'
              ) : useClockComponent ? (
                <RecordingClock
                  isRecording={isRecording}
                  isPaused={Boolean(isPaused)}
                  startedAtMs={recordingStartedAtMs}
                />
              ) : (
                recPillAction
              )}
            </span>
          </button>

          {isRecording ? (
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              aria-label="停止录制"
              title="停止录制"
              icon={<Square size={12} />}
              onClick={onStopClick}
            >
              停止
            </Button>
          ) : null}
        </div>

        {onToggleReviewSheet ? (
          <button
            type="button"
            className={clsx(styles.ghostPill, reviewSheetOpen && styles.ghostPillActive)}
            aria-label="审查"
            aria-expanded={reviewSheetOpen}
            title="打开步骤、缺陷与会话信息"
            onClick={onToggleReviewSheet}
          >
            {reviewHasDefects ? <span className={styles.defectDot} aria-hidden="true" /> : null}
            <span>审查</span>
          </button>
        ) : null}

        {exportMenuNode}

        <div className={styles.screenshotWrap} ref={screenshotMenuRef}>
          <button
            type="button"
            className={styles.splitIconBtn}
            aria-label="区域截图"
            title="立即区域截图"
            disabled={busy}
            onClick={() => {
              void window.reqcaseShadowRecorder?.beginAreaScreenshot?.();
            }}
          >
            <Camera size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.splitChevronBtn}
            aria-label="快速截图"
            title="截图记录与目录"
            aria-expanded={screenshotMenuOpen}
            aria-haspopup="menu"
            disabled={busy}
            onClick={handleToggleScreenshotMenu}
          >
            <ChevronDown size={11} aria-hidden="true" />
          </button>

          {screenshotMenuOpen ? (
            <div className={styles.screenshotPopover} role="menu" aria-label="快速截图菜单">
              <button
                type="button"
                role="menuitem"
                className={styles.popoverAction}
                onClick={() => {
                  setScreenshotMenuOpen(false);
                  void window.reqcaseShadowRecorder?.beginAreaScreenshot?.();
                }}
              >
                <Scissors size={14} aria-hidden="true" />
                <span>区域截图</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.popoverAction}
                onClick={() => {
                  setScreenshotMenuOpen(false);
                  void window.reqcaseShadowRecorder?.repeatLastScreenshot?.().then((res) => {
                    if (res && !res.ok) setPinNotice(res.message);
                  });
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>重复上次选区</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.popoverAction}
                onClick={() => {
                  setScreenshotMenuOpen(false);
                  void window.reqcaseShadowRecorder?.revealScreenshotHistory?.();
                }}
              >
                <FolderOpen size={14} aria-hidden="true" />
                <span>打开截图目录</span>
              </button>

              <div className={styles.popoverDivider} />
              <div className={styles.popoverSectionTitle}>近期截图</div>
              {historyLoading ? (
                <div className={styles.popoverEmpty}>加载中...</div>
              ) : historyItems.length === 0 ? (
                <div className={styles.popoverEmpty}>暂无近期截图</div>
              ) : (
                <ul className={styles.popoverHistoryList}>
                  {historyItems.map((item) => {
                    const fileName = item.filePath.split(/[/\\]/).pop() || item.id;
                    return (
                      <li key={item.id} className={styles.popoverHistoryItem}>
                        {item.thumbnailDataUrl ? (
                          <img
                            src={item.thumbnailDataUrl}
                            alt=""
                            className={styles.popoverHistoryThumb}
                          />
                        ) : null}
                        <span className={styles.popoverHistoryLabel} title={item.filePath}>
                          {fileName} ({item.width}×{item.height})
                        </span>
                        <div className={styles.popoverHistoryActions}>
                          <button
                            type="button"
                            className={styles.popoverIconBtn}
                            title="复制截图"
                            aria-label={`复制截图 ${fileName}`}
                            onClick={() => {
                              void window.reqcaseShadowRecorder
                                ?.copyScreenshotHistory?.(item.id)
                                .then((res) => setPinNotice(res?.message || '已复制'))
                                .catch(() => setPinNotice('复制失败'));
                            }}
                          >
                            <Copy size={12} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={styles.popoverIconBtn}
                            title="重新标注"
                            aria-label={`标注截图 ${fileName}`}
                            onClick={() => {
                              setScreenshotMenuOpen(false);
                              void window.reqcaseShadowRecorder?.annotateScreenshotHistory?.(item.id);
                            }}
                          >
                            <Pencil size={12} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={styles.popoverIconBtn}
                            title="置顶到屏幕"
                            aria-label={`置顶截图 ${fileName}`}
                            onClick={() => {
                              void window.reqcaseShadowRecorder
                                ?.pinScreenshotHistory?.(item.id)
                                .then((res) => setPinNotice(res?.message || '已置顶'))
                                .catch(() => setPinNotice('置顶失败'));
                            }}
                          >
                            <Pin size={12} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={clsx(styles.popoverIconBtn, styles.popoverIconBtnDanger)}
                            title="删除截图"
                            aria-label={`删除截图 ${fileName}`}
                            onClick={() => {
                              void window.reqcaseShadowRecorder
                                ?.deleteScreenshotHistory?.(item.id)
                                .then((res) => {
                                  if (res?.ok) {
                                    setHistoryItems((prev) => prev.filter((entry) => entry.id !== item.id));
                                  }
                                  setPinNotice(res?.message || '已删除');
                                })
                                .catch(() => setPinNotice('删除失败'));
                            }}
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {pinNotice ? <div className={styles.popoverNotice}>{pinNotice}</div> : null}
            </div>
          ) : null}
        </div>

        <IconButton
          aria-label="唤起悬浮岛"
          title="唤起悬浮岛"
          disabled={busy}
          onClick={onFloatingIslandClick}
        >
          <MonitorUp size={15} aria-hidden="true" />
        </IconButton>

        <IconButton
          aria-label={`切换主题，当前为${themeLabel}`}
          title={`当前主题：${themeLabel}（点击切换）`}
          onClick={onCycleTheme}
        >
          {themeResolved === 'dark' ? (
            <Moon size={15} aria-hidden="true" />
          ) : (
            <Sun size={15} aria-hidden="true" />
          )}
        </IconButton>

        <button
          type="button"
          id="tab-settings"
          className={clsx(styles.gearBtn, activeTab === 'settings' && styles.gearBtnActive)}
          aria-label="偏好设置"
          title={unsavedCount > 0 ? `偏好设置（有 ${unsavedCount} 项未保存）` : '偏好设置'}
          onClick={() => onSelectTab(activeTab === 'settings' ? 'main' : 'settings')}
        >
          <Settings size={15} aria-hidden="true" />
          {unsavedCount > 0 ? (
            <span
              className={styles.unsavedDot}
              aria-label={`有 ${unsavedCount} 项未保存设置`}
            />
          ) : null}
        </button>
      </div>
    </header>
  );
}

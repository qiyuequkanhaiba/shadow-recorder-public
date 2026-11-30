import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  Camera,
  FileText,
  FolderOpen,
  HardDrive,
  MonitorUp,
  Moon,
  Pause,
  Pin,
  Play,
  Scissors,
  Settings,
  Square,
  Sun,
  Video,
} from 'lucide-react';

import { Button, IconButton } from '../ui';
import { RecordingClock } from './RecordingClock';
import styles from './TopBar.module.css';

export type WorkspaceTabId = 'main' | 'evidence' | 'settings';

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
};

export function TopBar({
  activeTab,
  onSelectTab,
  historicalSessionCount,
  recPillState,
  recPillLabel,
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
      <div className={styles.brandGroup} aria-label="影子录制器">
        <span className={styles.brandMark} aria-hidden="true">
          S
        </span>
        <div className={styles.brandCopy}>
          <strong className={styles.brandTitle}>影子录制器</strong>
          <span className={styles.brandSub}>桌面端</span>
        </div>
      </div>

      <nav className={styles.tabList} role="tablist" aria-label="主功能切换">
        <button
          type="button"
          role="tab"
          id="tab-main"
          aria-selected={activeTab === 'main'}
          aria-controls="panel-main"
          className={clsx(styles.tabButton, activeTab === 'main' && styles.tabButtonActive)}
          onClick={() => onSelectTab('main')}
        >
          <Video size={15} aria-hidden="true" />
          <span>录制工作台</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-evidence"
          aria-selected={activeTab === 'evidence'}
          aria-controls="panel-evidence"
          className={clsx(
            styles.tabButton,
            activeTab === 'evidence' && styles.tabButtonActive,
          )}
          onClick={() => onSelectTab('evidence')}
        >
          <FileText size={15} aria-hidden="true" />
          <span>记录与回顾</span>
          {historicalSessionCount > 0 ? (
            <span className={styles.tabCount}>{historicalSessionCount}</span>
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          id="tab-settings"
          aria-selected={activeTab === 'settings'}
          aria-controls="panel-settings"
          className={clsx(
            styles.tabButton,
            activeTab === 'settings' && styles.tabButtonActive,
          )}
          onClick={() => onSelectTab('settings')}
        >
          <Settings size={15} aria-hidden="true" />
          <span>偏好设置</span>
          {unsavedCount > 0 ? (
            <span
              className={styles.unsavedDot}
              aria-label={`有 ${unsavedCount} 项未保存设置`}
              title={`有 ${unsavedCount} 项未保存设置`}
            />
          ) : null}
        </button>
      </nav>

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
              {lowDiskGiB !== null ? `磁盘余量 ${lowDiskGiB.toFixed(1)} GiB` : '磁盘空间偏低'}
            </span>
          </button>
        ) : null}
        <div className={styles.statusToolbar} role="toolbar" aria-label="录制状态">
          <button
            type="button"
            className={clsx(
              styles.recButton,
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
              <Pause size={14} aria-hidden="true" />
            ) : (
              <Play size={14} aria-hidden="true" />
            )}
            <span className={styles.recLabel}>
              {useClockComponent ? (
                <RecordingClock
                  isRecording={isRecording}
                  isPaused={Boolean(isPaused)}
                  startedAtMs={recordingStartedAtMs}
                />
              ) : (
                recPillLabel
              )}
            </span>
          </button>

          {isRecording ? (
            <Button
              variant="danger"
              size="md"
              disabled={busy}
              aria-label="停止录制"
              title="停止录制"
              icon={<Square size={14} />}
              onClick={onStopClick}
            >
              停止
            </Button>
          ) : null}

          <div className={styles.screenshotWrap} ref={screenshotMenuRef}>
            <IconButton
              aria-label="快速截图"
              title="快速截图与近期历史"
              aria-expanded={screenshotMenuOpen}
              aria-haspopup="menu"
              disabled={busy}
              onClick={handleToggleScreenshotMenu}
            >
              <Camera size={16} aria-hidden="true" />
            </IconButton>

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
                          <button
                            type="button"
                            className={styles.popoverPinBtn}
                            title="置顶到屏幕"
                            aria-label={`置顶截图 ${fileName}`}
                            onClick={() => {
                              void window.reqcaseShadowRecorder
                                ?.pinScreenshotHistory?.(item.id)
                                .then((res) => {
                                  setPinNotice(res?.message || '已置顶');
                                })
                                .catch(() => {
                                  setPinNotice('置顶失败');
                                });
                            }}
                          >
                            <Pin size={12} aria-hidden="true" />
                            <span>置顶</span>
                          </button>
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
            <MonitorUp size={16} aria-hidden="true" />
          </IconButton>
        </div>

        <IconButton
          aria-label={`切换主题，当前为${themeLabel}`}
          title={`当前主题：${themeLabel}（点击切换）`}
          onClick={onCycleTheme}
        >
          {themeResolved === 'dark' ? (
            <Moon size={16} aria-hidden="true" />
          ) : (
            <Sun size={16} aria-hidden="true" />
          )}
        </IconButton>
      </div>
    </header>
  );
}

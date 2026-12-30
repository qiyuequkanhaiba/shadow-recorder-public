import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, Dispatch, SetStateAction } from 'react';
import clsx from 'clsx';
import { ArrowLeft, ChevronDown, ChevronUp, MonitorUp, Moon, Sun } from 'lucide-react';

import type {
  RecorderConfigPayload,
  RecorderTuningProfile,
  TestSessionDisplayTarget,
} from '../../../types/contracts';
import type { VideoEncoderSummary } from '../../lib/video-encoder-summary';
import { Button, ConfirmDialog, IconButton } from '../../ui';
import { DefectEvidenceSettingsPanel } from '../evidence/DefectEvidenceSettingsPanel';
import { PrivacySettingsPanel } from '../privacy/PrivacySettingsPanel';
import { CaptureSettingsSection } from './CaptureSettingsSection';
import { PerformanceSettingsSection } from './PerformanceSettingsSection';
import { RecordingSettingsSection } from './RecordingSettingsSection';
import styles from './SettingsWorkspace.module.css';
import { ShortcutsSettingsSection } from './ShortcutsSettingsSection';

export type SettingsNavId =
  | 'recording'
  | 'capture'
  | 'shortcuts'
  | 'performance'
  | 'privacy'
  | 'defect';

type PrimarySettingsTab = 'capture' | 'shortcuts' | 'privacy' | 'performance';

const PRIMARY_TABS: Array<{ id: PrimarySettingsTab; label: string }> = [
  { id: 'capture', label: '录制' },
  { id: 'shortcuts', label: '快捷键' },
  { id: 'privacy', label: '隐私' },
  { id: 'performance', label: '高级' },
];

function toPrimaryTab(nav: SettingsNavId): PrimarySettingsTab {
  if (nav === 'shortcuts') return 'shortcuts';
  if (nav === 'privacy' || nav === 'defect') return 'privacy';
  if (nav === 'performance') return 'performance';
  return 'capture';
}

export type ConfigApplyFeedback = {
  status: 'idle' | 'saving' | 'success' | 'error';
  message: string;
};

export type SettingsWorkspaceProps = {
  config: RecorderConfigPayload;
  setConfig: Dispatch<SetStateAction<RecorderConfigPayload>>;
  unsavedCount: number;
  onApplyConfig: () => Promise<void>;
  onDiscardConfig: () => void;
  onRestoreDefaults?: () => void;
  activeNav?: SettingsNavId;
  onSelectNav?: (nav: SettingsNavId) => void;
  recommendation: {
    profile: RecorderTuningProfile;
    reason: string;
  };
  profileLabels: Record<RecorderTuningProfile, string>;
  autoApplyRecommendedOnStartup: boolean;
  availableDisplays: TestSessionDisplayTarget[];
  displaysLoading: boolean;
  onRefreshDisplays?: () => void;
  onToggleAutoApply: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onApplyProfile: (profile: RecorderTuningProfile) => Promise<void>;
  busy: boolean;
  error: string;
  applyFeedback: ConfigApplyFeedback;
  encoderSummary: VideoEncoderSummary;
  onClose?: () => void;
  onFloatingIslandClick?: () => void;
  themeResolved?: 'dark' | 'light';
  themeLabel?: string;
  onCycleTheme?: () => void;
};

export function SettingsWorkspace(props: SettingsWorkspaceProps) {
  const [localNav, setLocalNav] = useState<SettingsNavId>('capture');
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [moreCaptureOpen, setMoreCaptureOpen] = useState(false);

  const {
    config,
    setConfig,
    unsavedCount,
    onApplyConfig,
    onDiscardConfig,
    onRestoreDefaults,
    activeNav: controlledNav,
    onSelectNav,
    recommendation,
    profileLabels,
    autoApplyRecommendedOnStartup,
    availableDisplays,
    displaysLoading,
    onRefreshDisplays,
    onToggleAutoApply,
    onApplyProfile,
    busy,
    error,
    applyFeedback,
    encoderSummary,
    onClose,
    onFloatingIslandClick,
    themeResolved,
    themeLabel,
    onCycleTheme,
  } = props;

  const activeNav = controlledNav ?? localNav;
  const activeTab = toPrimaryTab(activeNav);
  const setActiveTab = (tab: PrimarySettingsTab) => {
    setLocalNav(tab);
    onSelectNav?.(tab);
  };

  useEffect(() => {
    if (activeNav === 'recording') {
      setMoreCaptureOpen(true);
    }
  }, [activeNav]);

  const applyConfigRef = useRef(onApplyConfig);
  const canSaveShortcutRef = useRef(unsavedCount > 0 && !busy);
  useEffect(() => {
    applyConfigRef.current = onApplyConfig;
  }, [onApplyConfig]);
  useEffect(() => {
    canSaveShortcutRef.current = unsavedCount > 0 && !busy;
  }, [unsavedCount, busy]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        if (!canSaveShortcutRef.current) return;
        event.preventDefault();
        void applyConfigRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const showSavePill = unsavedCount > 0 || applyFeedback.status !== 'idle';

  return (
    <div data-ui-scope="settings" className={styles.workspace}>
      <header className={styles.topHeader}>
        <div className={styles.headerInner}>
          {onClose ? (
            <button
              type="button"
              className={styles.backBtn}
              aria-label="返回工作台"
              onClick={onClose}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>返回</span>
            </button>
          ) : (
            <span className={styles.headerSpacer} />
          )}

          <nav className={styles.tabRow} role="tablist" aria-label="设置分类">
            {PRIMARY_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={clsx(styles.tabBtn, active && styles.tabBtnActive)}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className={styles.headerTools}>
            {onFloatingIslandClick ? (
              <IconButton aria-label="唤起悬浮岛" title="唤起悬浮岛" onClick={onFloatingIslandClick}>
                <MonitorUp size={15} aria-hidden="true" />
              </IconButton>
            ) : null}
            {onCycleTheme ? (
              <IconButton
                aria-label={`切换主题，当前为${themeLabel ?? ''}`}
                title={`切换主题（当前：${themeLabel ?? ''}）`}
                onClick={onCycleTheme}
              >
                {themeResolved === 'dark' ? (
                  <Moon size={15} aria-hidden="true" />
                ) : (
                  <Sun size={15} aria-hidden="true" />
                )}
              </IconButton>
            ) : null}
          </div>
        </div>
      </header>

      <div className={styles.contentScroll} role="tabpanel">
        <div className={styles.centeredColumn}>
          {activeTab === 'capture' ? (
            <div className={styles.groupStack}>
              <CaptureSettingsSection
                config={config}
                setConfig={setConfig}
                availableDisplays={availableDisplays}
                displaysLoading={displaysLoading}
                onRefreshDisplays={onRefreshDisplays}
                error={error}
              />

              <div className={styles.disclosureWrap}>
                <button
                  type="button"
                  className={styles.disclosureBtn}
                  aria-expanded={moreCaptureOpen}
                  onClick={() => setMoreCaptureOpen((open) => !open)}
                >
                  {moreCaptureOpen ? (
                    <ChevronUp size={14} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={14} aria-hidden="true" />
                  )}
                  <span>录制参数与存储策略（时长、档位、鼠标、保留策略、磁盘阈值）</span>
                </button>
                {moreCaptureOpen ? (
                  <div className={styles.disclosureBody}>
                    <RecordingSettingsSection
                      config={config}
                      setConfig={setConfig}
                      encoderSummary={encoderSummary}
                      error={error}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {activeTab === 'shortcuts' ? (
            <ShortcutsSettingsSection
              config={config}
              setConfig={setConfig}
              error={error}
            />
          ) : null}

          {activeTab === 'privacy' ? (
            <div className={styles.groupStack}>
              <PrivacySettingsPanel
                config={config}
                setConfig={setConfig}
                error={error}
              />
              <div className={styles.sectionDivider} />
              <DefectEvidenceSettingsPanel
                config={config}
                setConfig={setConfig}
                error={error}
              />
            </div>
          ) : null}

          {activeTab === 'performance' ? (
            <PerformanceSettingsSection
              config={config}
              setConfig={setConfig}
              recommendation={recommendation}
              profileLabels={profileLabels}
              autoApplyRecommendedOnStartup={autoApplyRecommendedOnStartup}
              onToggleAutoApply={onToggleAutoApply}
              onApplyProfile={onApplyProfile}
              busy={busy}
              encoderSummary={encoderSummary}
              error={error}
            />
          ) : null}

          {onRestoreDefaults ? (
            <div className={styles.resetFooter}>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setRestoreConfirmOpen(true)}>
                恢复默认
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {showSavePill ? (
        <div className={styles.saveBar} role="toolbar" aria-label="配置保存工具栏">
          <div className={styles.saveBarMeta}>
            {unsavedCount > 0 ? (
              <span className={styles.unsavedCount}>有 {unsavedCount} 项未保存</span>
            ) : (
              <span className={styles.unsavedClean}>配置已同步</span>
            )}

            {applyFeedback.status !== 'idle' ? (
              <span
                className={clsx(
                  styles.feedbackStatus,
                  applyFeedback.status === 'success' && styles.feedbackSuccess,
                  applyFeedback.status === 'error' && styles.feedbackError,
                )}
                role="status"
                aria-live="polite"
              >
                {applyFeedback.message}
              </span>
            ) : null}
          </div>

          <div className={styles.saveBarActions}>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || unsavedCount === 0}
              onClick={onDiscardConfig}
            >
              放弃
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => { void onApplyConfig(); }}
            >
              {applyFeedback.status === 'saving'
                ? '应用中...'
                : applyFeedback.status === 'success'
                  ? '已保存'
                  : '保存并应用配置'}
            </Button>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={restoreConfirmOpen}
        title="恢复默认配置"
        description="确定将当前草稿重置为默认录制配置吗？在点击“保存并应用配置”前，运行中的已保存配置不会立即被覆盖。"
        confirmLabel="恢复默认草稿"
        cancelLabel="取消"
        busy={busy}
        onCancel={() => setRestoreConfirmOpen(false)}
        onConfirm={() => {
          setRestoreConfirmOpen(false);
          onRestoreDefaults?.();
        }}
      />
    </div>
  );
}

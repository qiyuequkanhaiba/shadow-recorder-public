import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, Dispatch, SetStateAction } from 'react';
import clsx from 'clsx';
import {
  Camera,
  Check,
  Disc,
  EyeOff,
  Sliders,
  Sparkles,
  Zap,
} from 'lucide-react';

import type {
  RecorderConfigPayload,
  RecorderTuningProfile,
  TestSessionDisplayTarget,
} from '../../../types/contracts';
import type { VideoEncoderSummary } from '../../lib/video-encoder-summary';
import { Button, ConfirmDialog } from '../../ui';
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

type SettingsNavItem = {
  id: SettingsNavId;
  label: string;
  hint: string;
  icon: typeof Disc;
};

const NAV_ITEMS: SettingsNavItem[] = [
  { id: 'recording', label: '录制参数', hint: '窗口 / 档位 / 防抖', icon: Disc },
  { id: 'capture', label: '捕获目标', hint: '显示器 / 后端', icon: Camera },
  { id: 'shortcuts', label: '快捷键', hint: '开始 / 停止 / 截图', icon: Zap },
  { id: 'performance', label: '性能与高级', hint: '预设 / 缓冲 / 编码', icon: Sliders },
  { id: 'privacy', label: '隐私规则', hint: '遮罩 / 排除', icon: EyeOff },
  { id: 'defect', label: '步骤记录', hint: '语义步骤 / 标记', icon: Sparkles },
];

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
};

export function SettingsWorkspace(props: SettingsWorkspaceProps) {
  const [localNav, setLocalNav] = useState<SettingsNavId>('recording');
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);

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
  } = props;

  const activeNav = controlledNav ?? localNav;
  const setActiveNav = (nav: SettingsNavId) => {
    setLocalNav(nav);
    onSelectNav?.(nav);
  };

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
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <div data-ui-scope="settings" className={styles.workspace}>
      <aside className={styles.nav} aria-label="设置分类">
        <div className={styles.navTitle}>配置分类</div>
        <nav className={styles.navList} role="tablist" aria-orientation="vertical">
          {NAV_ITEMS.map((item) => {
            const active = activeNav === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={clsx(styles.navItem, active && styles.navItemActive)}
                onClick={() => setActiveNav(item.id)}
              >
                <div className={styles.navItemHeader}>
                  <Icon size={14} aria-hidden="true" />
                  <span className={styles.navItemLabel}>{item.label}</span>
                </div>
                <span className={styles.navItemHint}>{item.hint}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <div className={styles.mainColumn}>
        <div className={styles.contentScroll} role="tabpanel">
          {activeNav === 'recording' && (
            <RecordingSettingsSection
              config={config}
              setConfig={setConfig}
              encoderSummary={encoderSummary}
              error={error}
            />
          )}

          {activeNav === 'capture' && (
            <CaptureSettingsSection
              config={config}
              setConfig={setConfig}
              availableDisplays={availableDisplays}
              displaysLoading={displaysLoading}
              onRefreshDisplays={onRefreshDisplays}
              error={error}
            />
          )}

          {activeNav === 'shortcuts' && (
            <ShortcutsSettingsSection
              config={config}
              setConfig={setConfig}
              error={error}
            />
          )}

          {activeNav === 'performance' && (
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
          )}

          {activeNav === 'privacy' && (
            <PrivacySettingsPanel
              config={config}
              setConfig={setConfig}
              error={error}
            />
          )}

          {activeNav === 'defect' && (
            <DefectEvidenceSettingsPanel
              config={config}
              setConfig={setConfig}
              error={error}
            />
          )}
        </div>

        <div className={styles.saveBar} role="toolbar" aria-label="配置保存工具栏">
          <div className={styles.saveBarMeta}>
            {unsavedCount > 0 ? (
              <span className={styles.unsavedCount}>有 {unsavedCount} 项未保存</span>
            ) : (
              <span className={styles.unsavedClean}>
                <Check size={14} className={styles.unsavedCheckIcon} aria-hidden="true" />
                配置已同步
              </span>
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
            {onRestoreDefaults ? (
              <Button
                variant="ghost"
                size="md"
                disabled={busy}
                onClick={() => setRestoreConfirmOpen(true)}
              >
                恢复默认
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="md"
              disabled={busy || unsavedCount === 0}
              onClick={onDiscardConfig}
            >
              放弃
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={busy}
              onClick={() => {
                void onApplyConfig();
              }}
            >
              {applyFeedback.status === 'saving'
                ? '应用中...'
                : applyFeedback.status === 'success'
                  ? '已保存'
                  : '保存并应用配置'}
            </Button>
          </div>
        </div>
      </div>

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

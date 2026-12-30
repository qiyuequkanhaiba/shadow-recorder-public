import { useEffect, useState } from 'react';
import type { ChangeEvent, Dispatch, SetStateAction } from 'react';

import type {
  RecorderConfigPayload,
  RecorderRuntimeHealth,
  RecorderTuningProfile,
} from '../../../types/contracts';
import { DEFAULT_BUFFER_BYTES } from '../../lib/tuning-advisor';
import { t } from '../../lib/i18n';
import type { VideoEncoderSummary } from '../../lib/video-encoder-summary';
import { Badge, Button, Field, NumericField, SelectField } from '../../ui';
import styles from './SettingsSection.module.css';

export type PerformanceSettingsSectionProps = {
  config: RecorderConfigPayload;
  setConfig: Dispatch<SetStateAction<RecorderConfigPayload>>;
  recommendation: { profile: RecorderTuningProfile; reason: string };
  profileLabels: Record<RecorderTuningProfile, string>;
  autoApplyRecommendedOnStartup: boolean;
  onToggleAutoApply: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onApplyProfile: (profile: RecorderTuningProfile) => Promise<void>;
  busy: boolean;
  encoderSummary: VideoEncoderSummary;
  error?: string;
};

export function PerformanceSettingsSection(props: PerformanceSettingsSectionProps) {
  const [runtimeHealth, setRuntimeHealth] = useState<RecorderRuntimeHealth | null>(null);
  const [healthError, setHealthError] = useState('');
  const [healthLoading, setHealthLoading] = useState(false);
  const [diagnosticsStatus, setDiagnosticsStatus] = useState('');
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
  const [morePerfOpen, setMorePerfOpen] = useState(false);

  const refreshRuntimeHealth = async () => {
    if (!window.reqcaseShadowRecorder.getRuntimeHealth) {
      setHealthError('当前版本不支持运行状况检查。');
      return;
    }
    setHealthLoading(true);
    setHealthError('');
    try {
      setRuntimeHealth(await window.reqcaseShadowRecorder.getRuntimeHealth());
    } catch (error) {
      setHealthError(error instanceof Error ? error.message : '无法读取运行状况。');
    } finally {
      setHealthLoading(false);
    }
  };

  useEffect(() => {
    void refreshRuntimeHealth();
  }, []);

  const exportDiagnostics = async () => {
    if (!window.reqcaseShadowRecorder.exportDiagnostics) {
      setDiagnosticsStatus('当前版本不支持诊断导出。');
      return;
    }
    setDiagnosticsLoading(true);
    setDiagnosticsStatus('');
    try {
      const result = await window.reqcaseShadowRecorder.exportDiagnostics();
      setDiagnosticsStatus(`诊断包已导出：${result.zipPath}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      setDiagnosticsStatus(
        /cancel/i.test(message) ? '已取消诊断包导出。' : message ? `导出失败：${message}` : '导出诊断包失败。',
      );
    } finally {
      setDiagnosticsLoading(false);
    }
  };

  return (
    <section className={styles.pane} aria-label="性能与高级">
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <h2 className={styles.headerTitle}>性能与高级</h2>
          <p className={styles.headerDesc}>性能预设与缓冲、传输、编码策略等进阶选项。</p>
        </div>
        <div className={styles.statusBadges}>
          <Badge tone="neutral">编码：{props.encoderSummary.encoderLabel}</Badge>
          <Badge tone="neutral">路径：{props.encoderSummary.pathLabel}</Badge>
        </div>
      </header>

      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <div>
            <div className={styles.sectionTitleRow}>
              <h3 className={styles.sectionTitle}>性能预设</h3>
              <Badge tone="accent">即时生效</Badge>
            </div>
            <p className={styles.sectionDesc}>
              {t('preset.recommendation')}:{' '}
              {props.profileLabels[props.recommendation.profile]} ·{' '}
              {props.recommendation.reason}
            </p>
          </div>
        </div>

        <label className={styles.toggleLabel}>
          <input
            type="checkbox"
            className={styles.toggleInput}
            checked={props.autoApplyRecommendedOnStartup}
            onChange={props.onToggleAutoApply}
          />
          <span className={styles.toggleCopy}>
            <strong className={styles.toggleTitle}>{t('preset.autoApply')}</strong>
          </span>
        </label>

        <div className={styles.actionRow}>
          <Button
            variant="ghost"
            size="sm"
            disabled={props.busy}
            onClick={() => void props.onApplyProfile('stability')}
          >
            {t('preset.apply')} {t('preset.stability')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={props.busy}
            onClick={() => void props.onApplyProfile('latency')}
          >
            {t('preset.apply')} {t('preset.latency')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={props.busy}
            onClick={() => void props.onApplyProfile('size')}
          >
            {t('preset.apply')} {t('preset.size')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={props.busy}
            onClick={() => void props.onApplyProfile(props.recommendation.profile)}
          >
            {t('preset.applyRecommended')}
          </Button>
        </div>

        <p className={styles.hintText}>
          桌面操作较频繁时，优先「流畅」档，防抖建议 60–90ms。
        </p>
      </div>

      <div className={styles.section}>
        <button
          type="button"
          className={styles.disclosureToggleBtn}
          aria-expanded={morePerfOpen}
          onClick={() => setMorePerfOpen((open) => !open)}
        >
          {morePerfOpen ? '收起底层引擎参数' : '更多底层引擎参数（缓冲 / 传输 / 编码 / AI）'}
        </button>

        {morePerfOpen ? (
        <div className={styles.fieldGrid}>
          <NumericField
            label={t('config.maxBuffer')}
            min={10}
            max={1024}
            unit="MB"
            value={Math.round(
              (props.config.maxBufferBytes ?? DEFAULT_BUFFER_BYTES) / (1024 * 1024),
            )}
            onValueChange={(valueMb) => {
              props.setConfig((current) => ({
                ...current,
                maxBufferBytes: Math.round(valueMb) * 1024 * 1024,
              }));
            }}
          />

          <SelectField
            label={t('config.transportMode')}
            value={props.config.transportMode ?? 'poll'}
            onChange={(event) =>
              props.setConfig((current) => ({
                ...current,
                transportMode: event.target
                  .value as RecorderConfigPayload['transportMode'],
              }))
            }
          >
            <option value="poll">{t('config.transport.poll')}</option>
            <option value="push">{t('config.transport.push')}</option>
          </SelectField>

          <SelectField
            label="编码策略"
            hint={`实际：${props.encoderSummary.encoderLabel} · ${props.encoderSummary.pathLabel}`}
            value={props.config.encoderPreference ?? 'auto'}
            onChange={(event) =>
              props.setConfig((current) => ({
                ...current,
                encoderPreference: event.target
                  .value as RecorderConfigPayload['encoderPreference'],
              }))
            }
          >
            <option value="auto">自动优先硬编</option>
            <option value="hardware">优先硬件编码</option>
            <option value="software">仅软件编码</option>
          </SelectField>

          <SelectField
            label={t('config.captureReuse')}
            value={
              (props.config.captureReuseEnabled ?? true) ? 'enabled' : 'disabled'
            }
            onChange={(event) =>
              props.setConfig((current) => ({
                ...current,
                captureReuseEnabled: event.target.value === 'enabled',
              }))
            }
          >
            <option value="enabled">{t('config.reuse.enabled')}</option>
            <option value="disabled">{t('config.reuse.disabled')}</option>
          </SelectField>

          <NumericField
            label={t('config.webpQuality')}
            min={10}
            max={95}
            value={props.config.webpQuality ?? 75}
            onValueChange={(webpQuality) =>
              props.setConfig((current) => ({
                ...current,
                webpQuality: Math.round(webpQuality),
              }))
            }
          />

          <NumericField
            label={t('config.targetImage')}
            min={30}
            max={4096}
            unit="KB"
            value={props.config.adaptiveTargetImageKb ?? 100}
            onValueChange={(adaptiveTargetImageKb) =>
              props.setConfig((current) => ({
                ...current,
                adaptiveTargetImageKb: Math.round(adaptiveTargetImageKb),
              }))
            }
          />

          <SelectField
            label="AI 回放服务"
            hint="默认关闭。兼容 OpenAI 的服务可用于 OpenAI、Ollama 或 LM Studio。"
            value={props.config.aiReplayProvider ?? 'disabled'}
            onChange={(event) =>
              props.setConfig((current) => ({
                ...current,
                aiReplayProvider: event.target
                  .value as RecorderConfigPayload['aiReplayProvider'],
                aiReplayEnabled:
                  event.target.value === 'openai_compatible'
                    ? current.aiReplayEnabled === true
                    : false,
              }))
            }
          >
            <option value="disabled">关闭（默认）</option>
            <option value="mock">模拟（本地确定性结果）</option>
            <option value="openai_compatible">兼容 OpenAI 的服务（云端或本地）</option>
          </SelectField>

          {props.config.aiReplayProvider === 'openai_compatible' ? (
            <>
              <div className={styles.fieldSpan}>
                <label className={styles.toggleLabel}>
                  <input
                    type="checkbox"
                    className={styles.toggleInput}
                    checked={props.config.aiReplayEnabled === true}
                    onChange={(event) =>
                      props.setConfig((current) => ({
                        ...current,
                        aiReplayEnabled: event.target.checked,
                      }))
                    }
                  />
                  <span className={styles.toggleCopy}>
                    <strong className={styles.toggleTitle}>启用 AI 回放步骤生成</strong>
                  </span>
                </label>
              </div>

              <Field
                label="服务地址"
                placeholder="https://api.openai.com/v1/chat/completions"
                value={props.config.aiReplayOpenAiBaseUrl ?? ''}
                onChange={(event) =>
                  props.setConfig((current) => ({
                    ...current,
                    aiReplayOpenAiBaseUrl: event.target.value,
                  }))
                }
              />

              <Field
                label="模型名称"
                placeholder="gpt-4o-mini"
                value={props.config.aiReplayOpenAiModel ?? ''}
                onChange={(event) =>
                  props.setConfig((current) => ({
                    ...current,
                    aiReplayOpenAiModel: event.target.value,
                  }))
                }
              />

              <Field
                label="API 密钥"
                type="password"
                value={props.config.aiReplayOpenAiApiKey ?? ''}
                onChange={(event) =>
                  props.setConfig((current) => ({
                    ...current,
                    aiReplayOpenAiApiKey: event.target.value,
                  }))
                }
              />

              <NumericField
                label="请求超时"
                min={1000}
                max={120000}
                unit="ms"
                value={props.config.aiReplayOpenAiTimeoutMs ?? 30000}
                onValueChange={(aiReplayOpenAiTimeoutMs) =>
                  props.setConfig((current) => ({
                    ...current,
                    aiReplayOpenAiTimeoutMs: Math.round(aiReplayOpenAiTimeoutMs),
                  }))
                }
              />
            </>
          ) : null}
        </div>
        ) : null}
      </div>

      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <div>
            <h3 className={styles.sectionTitle}>运行状况与诊断</h3>
            <p className={styles.sectionDesc}>
              {runtimeHealth
                ? `${runtimeHealth.recording ? '录制中' : '空闲'} · ${runtimeHealth.paused ? '已暂停' : '运行正常'} · ${runtimeHealth.captureBackend}`
                : healthError || '正在读取运行状况…'}
            </p>
          </div>
          <div className={styles.actionRow}>
            <Button variant="ghost" size="sm" disabled={healthLoading} onClick={() => void refreshRuntimeHealth()}>
              {healthLoading ? '检查中…' : '刷新状态'}
            </Button>
            <Button variant="secondary" size="sm" disabled={diagnosticsLoading} onClick={() => void exportDiagnostics()}>
              {diagnosticsLoading ? '导出中…' : '导出诊断包'}
            </Button>
          </div>
        </div>
        {runtimeHealth ? (
          <p className={styles.hintText}>
            传输：{runtimeHealth.transportMode} · 数据：{runtimeHealth.streamPayload} · 差分：{runtimeHealth.effectiveDeltaMode ?? '未启用'}
            {runtimeHealth.dirtyRectSupported === undefined ? '' : ` · 脏矩形：${runtimeHealth.dirtyRectSupported ? '支持' : '不支持'}`}
            {runtimeHealth.resourceUsage?.totalCpuPercent === undefined ? '' : ` · CPU：${runtimeHealth.resourceUsage.totalCpuPercent.toFixed(1)}%`}
            {runtimeHealth.resourceUsage?.totalWorkingSetMb === undefined ? '' : ` · 内存：${runtimeHealth.resourceUsage.totalWorkingSetMb.toFixed(0)} MB`}
          </p>
        ) : null}
        {diagnosticsStatus ? <p className={styles.hintText} role="status">{diagnosticsStatus}</p> : null}
      </div>

      {props.error ? <p className={styles.errorBanner}>{props.error}</p> : null}
    </section>
  );
}

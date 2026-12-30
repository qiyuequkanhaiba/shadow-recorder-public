import { useMemo, type Dispatch, type SetStateAction } from 'react';
import clsx from 'clsx';
import { RefreshCw } from 'lucide-react';

import type {
  RecorderConfigPayload,
  TestSessionDisplayTarget,
} from '../../../types/contracts';
import { t } from '../../lib/i18n';
import { Badge, Button, Field, SelectField, fieldStyles } from '../../ui';
import styles from './SettingsSection.module.css';

export type CaptureSettingsSectionProps = {
  config: RecorderConfigPayload;
  setConfig: Dispatch<SetStateAction<RecorderConfigPayload>>;
  availableDisplays: TestSessionDisplayTarget[];
  displaysLoading: boolean;
  onRefreshDisplays?: () => void;
  error?: string;
};

export function CaptureSettingsSection(props: CaptureSettingsSectionProps) {
  const availableDisplays = props.availableDisplays;
  const singleTargetDisplayId =
    props.config.targetDisplayId ??
    props.config.targetDisplayIds?.[0] ??
    availableDisplays.find((display) => display.isPrimary)?.displayId ??
    availableDisplays[0]?.displayId ??
    '';
  const selectedDisplayIds = Array.isArray(props.config.targetDisplayIds)
    ? props.config.targetDisplayIds.filter((displayId) =>
        availableDisplays.some((display) => display.displayId === displayId),
      )
    : [];
  const allDisplayIds = availableDisplays.map((display) => display.displayId);
  const effectiveSelectedDisplayIds =
    selectedDisplayIds.length > 0 ? selectedDisplayIds : allDisplayIds;
  const primaryDisplayId =
    availableDisplays.find((display) => display.isPrimary)?.displayId ??
    availableDisplays[0]?.displayId ??
    '';

  function formatDisplayLabel(display: TestSessionDisplayTarget): string {
    const primaryTag = display.isPrimary ? ' · 主显示器' : '';
    return `${display.label} · ${display.width}×${display.height}${primaryTag}`;
  }

  function formatDisplayMeta(display: TestSessionDisplayTarget): string {
    return `坐标 ${display.left}, ${display.top} · 区域 ${display.width}×${display.height}`;
  }

  function handleTargetModeChange(
    nextMode: RecorderConfigPayload['targetCaptureMode'],
  ): void {
    props.setConfig((current) => {
      const nextConfig: RecorderConfigPayload = {
        ...current,
        targetCaptureMode: nextMode,
      };

      if (
        (nextMode === 'target_display' || nextMode === 'desktop') &&
        availableDisplays.length > 0
      ) {
        const nextDisplayId =
          current.targetDisplayId ??
          current.targetDisplayIds?.[0] ??
          availableDisplays.find((display) => display.isPrimary)?.displayId ??
          availableDisplays[0]?.displayId;
        nextConfig.targetDisplayId = nextDisplayId;
        nextConfig.targetDisplayIds = nextDisplayId ? [nextDisplayId] : undefined;
      }

      if (nextMode === 'all_displays' && availableDisplays.length > 0) {
        nextConfig.targetDisplayIds = current.targetDisplayIds?.length
          ? current.targetDisplayIds
          : availableDisplays.map((display) => display.displayId);
        nextConfig.targetDisplayId = nextConfig.targetDisplayIds[0];
      }

      return nextConfig;
    });
  }

  function handleSingleDisplayChange(nextDisplayId: string): void {
    props.setConfig((current) => ({
      ...current,
      targetDisplayId: nextDisplayId || undefined,
      targetDisplayIds: nextDisplayId ? [nextDisplayId] : undefined,
    }));
  }

  function handleMultiDisplayToggle(displayId: string): void {
    props.setConfig((current) => {
      const currentIds =
        Array.isArray(current.targetDisplayIds) && current.targetDisplayIds.length > 0
          ? current.targetDisplayIds
          : allDisplayIds;
      const nextIds = currentIds.includes(displayId)
        ? currentIds.filter((item) => item !== displayId)
        : [...currentIds, displayId];
      return {
        ...current,
        targetDisplayId: nextIds[0],
        targetDisplayIds: nextIds.length > 0 ? nextIds : undefined,
      };
    });
  }

  function applyMultiDisplaySelection(nextDisplayIds: string[]): void {
    props.setConfig((current) => ({
      ...current,
      targetDisplayId: nextDisplayIds[0],
      targetDisplayIds: nextDisplayIds.length > 0 ? nextDisplayIds : undefined,
    }));
  }

  const mode = props.config.targetCaptureMode ?? 'target_display';

  const topology = useMemo(() => {
    if (availableDisplays.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const display of availableDisplays) {
      const w = Math.max(1, display.width);
      const h = Math.max(1, display.height);
      if (display.left < minX) minX = display.left;
      if (display.top < minY) minY = display.top;
      if (display.left + w > maxX) maxX = display.left + w;
      if (display.top + h > maxY) maxY = display.top + h;
    }
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const canvasW = 600;
    const pad = 16;
    const scale = (canvasW - pad * 2) / spanX;
    const canvasH = Math.max(132, Math.round(spanY * scale + pad * 2));
    const items = availableDisplays.map((display) => ({
      display,
      x: Math.round(pad + (display.left - minX) * scale),
      y: Math.round(pad + (display.top - minY) * scale),
      width: Math.max(36, Math.round(display.width * scale)),
      height: Math.max(28, Math.round(display.height * scale)),
    }));
    return { canvasW, canvasH, items };
  }, [availableDisplays]);

  return (
    <section className={styles.pane} aria-label="捕获目标">
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <h2 className={styles.headerTitle}>捕获目标</h2>
          <p className={styles.headerDesc}>选择录制范围、显示器与捕获后端。</p>
        </div>
        {props.onRefreshDisplays ? (
          <div className={styles.statusBadges}>
            <Button
              variant="ghost"
              size="sm"
              disabled={props.displaysLoading}
              icon={<RefreshCw size={14} />}
              onClick={() => props.onRefreshDisplays?.()}
            >
              {props.displaysLoading ? '刷新中...' : '刷新显示器'}
            </Button>
          </div>
        ) : null}
      </header>

      <div className={styles.section}>
        <div className={styles.fieldGrid}>
          <SelectField
            label="录制目标"
            value={mode}
            onChange={(event) =>
              handleTargetModeChange(
                event.target.value as RecorderConfigPayload['targetCaptureMode'],
              )
            }
          >
            <option value="target_display">当前显示器录制</option>
            <option value="desktop">当前桌面录制</option>
            <option value="all_displays">全部显示器</option>
            <option value="foreground_window">前台窗口跟随录制</option>
          </SelectField>

          {mode === 'target_display' || mode === 'desktop' ? (
            <SelectField
              label="指定显示器"
              value={singleTargetDisplayId}
              disabled={props.displaysLoading || availableDisplays.length === 0}
              hint={
                props.displaysLoading
                  ? '正在检测显示器…'
                  : availableDisplays.length > 0
                    ? `已检测 ${availableDisplays.length} 台，仅录制当前选中显示器。`
                    : '未检测到显示器，将回退到主显示器。'
              }
              onChange={(event) => {
                handleSingleDisplayChange(event.target.value);
              }}
            >
              {availableDisplays.length === 0 ? (
                <option value="">未检测到显示器</option>
              ) : (
                availableDisplays.map((display) => (
                  <option key={display.displayId} value={display.displayId}>
                    {formatDisplayLabel(display)}
                  </option>
                ))
              )}
            </SelectField>
          ) : null}

          <SelectField
            label={t('config.captureBackend')}
            hint="默认 DXGI，避免 WGC 黄色边框。"
            value={props.config.captureBackend ?? 'dxgi'}
            onChange={(event) =>
              props.setConfig((current) => ({
                ...current,
                captureBackend: event.target
                  .value as RecorderConfigPayload['captureBackend'],
              }))
            }
          >
            <option value="dxgi">{t('config.backend.dxgi')}</option>
            <option value="wgc">{t('config.backend.wgc')}</option>
          </SelectField>
        </div>

        {topology && mode !== 'foreground_window' ? (
          mode === 'all_displays' ? (
            <div className={styles.captureSplitGrid}>
              <div className={styles.subpanel}>
                <div className={styles.subpanelHead}>
                  <div>
                    <strong className={styles.sectionTitle}>显示器拓扑图</strong>
                    <p className={styles.hintText}>
                      点击对应显示器即可切换录制目标，坐标支持负向副屏空间。
                    </p>
                  </div>
                  <Badge tone="neutral">{availableDisplays.length} 台在线</Badge>
                </div>
                <div className={styles.displayMapWrap}>
                  <svg
                    className={styles.displayMapSvg}
                    viewBox={`0 0 ${topology.canvasW} ${topology.canvasH}`}
                    role="img"
                    aria-label="显示器物理布局与选中状态示意图"
                  >
                    {topology.items.map(({ display, x, y, width, height }) => {
                      const selected = effectiveSelectedDisplayIds.includes(display.displayId);
                      const titleText = `${display.label}${display.isPrimary ? ' · 主' : ''}`;
                      const metaText = `${display.width}×${display.height} (${display.left},${display.top})`;
                      return (
                        <g
                          key={display.displayId}
                          className={clsx(
                            styles.displayTile,
                            selected && styles.displayTileSelected,
                          )}
                          role="button"
                          tabIndex={0}
                          aria-label={`选择显示器 ${display.label}`}
                          aria-pressed={selected}
                          onClick={() => handleMultiDisplayToggle(display.displayId)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              handleMultiDisplayToggle(display.displayId);
                            }
                          }}
                        >
                          <rect
                            x={x + 2}
                            y={y + 2}
                            width={Math.max(20, width - 4)}
                            height={Math.max(20, height - 4)}
                            rx={8}
                            className={styles.displayTileRect}
                          />
                          <text
                            x={x + width / 2}
                            y={y + height / 2 - 4}
                            textAnchor="middle"
                            className={styles.displayTileLabel}
                          >
                            {titleText}
                          </text>
                          <text
                            x={x + width / 2}
                            y={y + height / 2 + 14}
                            textAnchor="middle"
                            className={styles.displayTileMeta}
                          >
                            {metaText}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              <div className={styles.subpanel}>
                <div className={styles.subpanelHead}>
                  <div>
                    <strong className={styles.sectionTitle}>同时录制的显示器</strong>
                    <p className={styles.hintText}>
                      {props.displaysLoading
                        ? '正在检测…'
                        : availableDisplays.length > 0
                          ? `已检测 ${availableDisplays.length} 台，可多选。`
                          : '未检测到显示器。'}
                    </p>
                  </div>
                  <Badge tone="neutral">
                    {selectedDisplayIds.length > 0
                      ? `已选 ${selectedDisplayIds.length} 台`
                      : '默认全部'}
                  </Badge>
                </div>

                <div className={styles.checkGrid}>
                  {availableDisplays.length === 0 ? (
                    <p className={styles.hintText}>当前未检测到可用显示器。</p>
                  ) : (
                    availableDisplays.map((display) => {
                      const checked = effectiveSelectedDisplayIds.includes(display.displayId);
                      return (
                        <label
                          key={display.displayId}
                          className={clsx(styles.checkCard, checked && styles.checkCardActive)}
                        >
                          <input
                            type="checkbox"
                            className={styles.toggleInput}
                            checked={checked}
                            onChange={() => {
                              handleMultiDisplayToggle(display.displayId);
                            }}
                          />
                          <span className={styles.toggleCopy}>
                            <strong className={styles.toggleTitle}>
                              {formatDisplayLabel(display)}
                            </strong>
                            <small className={styles.toggleSub}>
                              {formatDisplayMeta(display)}
                            </small>
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>

                <div className={styles.actionRow}>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={availableDisplays.length === 0}
                    onClick={() => {
                      applyMultiDisplaySelection(allDisplayIds);
                    }}
                  >
                    全选
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!primaryDisplayId}
                    onClick={() => {
                      applyMultiDisplaySelection(primaryDisplayId ? [primaryDisplayId] : []);
                    }}
                  >
                    仅主屏
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={selectedDisplayIds.length === 0}
                    onClick={() => {
                      applyMultiDisplaySelection([]);
                    }}
                  >
                    默认全部
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className={styles.subpanel}>
              <div className={styles.subpanelHead}>
                <div>
                  <strong className={styles.sectionTitle}>显示器拓扑图</strong>
                  <p className={styles.hintText}>
                    点击对应显示器即可切换录制目标，坐标支持负向副屏空间。
                  </p>
                </div>
                <Badge tone="neutral">{availableDisplays.length} 台在线</Badge>
              </div>
              <div className={styles.displayMapWrap}>
                <svg
                  className={styles.displayMapSvg}
                  viewBox={`0 0 ${topology.canvasW} ${topology.canvasH}`}
                  role="img"
                  aria-label="显示器物理布局与选中状态示意图"
                >
                  {topology.items.map(({ display, x, y, width, height }) => {
                    const selected = display.displayId === singleTargetDisplayId;
                    const titleText = `${display.label}${display.isPrimary ? ' · 主' : ''}`;
                    const metaText = `${display.width}×${display.height} (${display.left},${display.top})`;
                    return (
                      <g
                        key={display.displayId}
                        className={clsx(
                          styles.displayTile,
                          selected && styles.displayTileSelected,
                        )}
                        role="button"
                        tabIndex={0}
                        aria-label={`选择显示器 ${display.label}`}
                        aria-pressed={selected}
                        onClick={() => handleSingleDisplayChange(display.displayId)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            handleSingleDisplayChange(display.displayId);
                          }
                        }}
                      >
                        <rect
                          x={x + 2}
                          y={y + 2}
                          width={Math.max(20, width - 4)}
                          height={Math.max(20, height - 4)}
                          rx={8}
                          className={styles.displayTileRect}
                        />
                        <text
                          x={x + width / 2}
                          y={y + height / 2 - 4}
                          textAnchor="middle"
                          className={styles.displayTileLabel}
                        >
                          {titleText}
                        </text>
                        <text
                          x={x + width / 2}
                          y={y + height / 2 + 14}
                          textAnchor="middle"
                          className={styles.displayTileMeta}
                        >
                          {metaText}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )
        ) : mode === 'all_displays' ? (
          <div className={styles.subpanel}>
            <div className={styles.subpanelHead}>
              <div>
                <strong className={styles.sectionTitle}>同时录制的显示器</strong>
                <p className={styles.hintText}>
                  {props.displaysLoading ? '正在检测…' : '未检测到显示器。'}
                </p>
              </div>
              <Badge tone="neutral">默认全部</Badge>
            </div>
            <p className={styles.hintText}>当前未检测到可用显示器。</p>
          </div>
        ) : null}

        <div className={styles.subpanel}>
          <div className={styles.subpanelHead}>
            <div>
              <strong className={styles.sectionTitle}>可选音频录制（默认关闭）</strong>
              <p className={styles.hintText}>
                为避免误录隐私对话，音频采集默认关闭，需先确认隐私提示后方可开启系统声音或麦克风。
              </p>
            </div>
            <Badge tone={props.config.audioCaptureEnabled ? 'accent' : 'neutral'}>
              {props.config.audioCaptureEnabled ? '已启用' : '默认关闭'}
            </Badge>
          </div>

          <label className={styles.toggleLabel}>
            <input
              type="checkbox"
              className={styles.toggleInput}
              checked={Boolean(props.config.audioPrivacyAcknowledgedAt)}
              onChange={(event) => {
                const acknowledged = event.target.checked;
                props.setConfig((current) => ({
                  ...current,
                  audioPrivacyAcknowledgedAt: acknowledged ? new Date().toISOString() : undefined,
                  ...(acknowledged
                    ? {}
                    : {
                        audioCaptureEnabled: false,
                        systemAudioEnabled: false,
                        microphoneCaptureEnabled: false,
                      }),
                }));
              }}
            />
            <span className={styles.toggleCopy}>
              <strong className={styles.toggleTitle}>
                我已了解音频录制将采集本地声音并可能包含敏感语音内容
              </strong>
              <small className={styles.toggleSub}>
                取消勾选将立即关闭系统声音与麦克风录制。
              </small>
            </span>
          </label>

          <div className={styles.checkGrid}>
            <label
              className={clsx(
                styles.checkCard,
                props.config.audioCaptureEnabled && styles.checkCardActive,
              )}
            >
              <input
                type="checkbox"
                className={styles.toggleInput}
                disabled={!props.config.audioPrivacyAcknowledgedAt}
                checked={Boolean(props.config.audioPrivacyAcknowledgedAt && props.config.audioCaptureEnabled)}
                onChange={(event) => {
                  const enabled = event.target.checked;
                  props.setConfig((current) => ({
                    ...current,
                    audioCaptureEnabled: enabled,
                    ...(enabled
                      ? {}
                      : {
                          systemAudioEnabled: false,
                          microphoneCaptureEnabled: false,
                        }),
                  }));
                }}
              />
              <span className={styles.toggleCopy}>
                <strong className={styles.toggleTitle}>启用音频录制</strong>
                <small className={styles.toggleSub}>音频总开关</small>
              </span>
            </label>

            <label
              className={clsx(
                styles.checkCard,
                props.config.systemAudioEnabled && styles.checkCardActive,
              )}
            >
              <input
                type="checkbox"
                className={styles.toggleInput}
                disabled={!props.config.audioPrivacyAcknowledgedAt || !props.config.audioCaptureEnabled}
                checked={Boolean(
                  props.config.audioPrivacyAcknowledgedAt
                  && props.config.audioCaptureEnabled
                  && props.config.systemAudioEnabled,
                )}
                onChange={(event) => {
                  props.setConfig((current) => ({
                    ...current,
                    systemAudioEnabled: event.target.checked,
                  }));
                }}
              />
              <span className={styles.toggleCopy}>
                <strong className={styles.toggleTitle}>系统声音 (WASAPI Loopback)</strong>
                <small className={styles.toggleSub}>录制系统扬声器输出音频</small>
              </span>
            </label>

            <label
              className={clsx(
                styles.checkCard,
                props.config.microphoneCaptureEnabled && styles.checkCardActive,
              )}
            >
              <input
                type="checkbox"
                className={styles.toggleInput}
                disabled={!props.config.audioPrivacyAcknowledgedAt || !props.config.audioCaptureEnabled}
                checked={Boolean(
                  props.config.audioPrivacyAcknowledgedAt
                  && props.config.audioCaptureEnabled
                  && props.config.microphoneCaptureEnabled,
                )}
                onChange={(event) => {
                  props.setConfig((current) => ({
                    ...current,
                    microphoneCaptureEnabled: event.target.checked,
                  }));
                }}
              />
              <span className={styles.toggleCopy}>
                <strong className={styles.toggleTitle}>麦克风输入</strong>
                <small className={styles.toggleSub}>录制语音备注与口述复现</small>
              </span>
            </label>
          </div>

          <Field
            label="麦克风设备名称（可选）"
            hint="留空表示使用系统默认输入设备；仅在开启麦克风时生效。"
          >
            <input
              type="text"
              className={fieldStyles.input}
              disabled={
                !props.config.audioPrivacyAcknowledgedAt
                || !props.config.audioCaptureEnabled
                || !props.config.microphoneCaptureEnabled
              }
              value={props.config.microphoneDeviceName ?? ''}
              placeholder="默认系统麦克风"
              onChange={(event) => {
                props.setConfig((current) => ({
                  ...current,
                  microphoneDeviceName: event.target.value,
                }));
              }}
            />
          </Field>
        </div>
      </div>

      {props.error ? <p className={styles.errorBanner}>{props.error}</p> : null}
    </section>
  );
}

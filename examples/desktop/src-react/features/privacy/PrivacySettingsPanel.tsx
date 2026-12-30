import { useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import { Crosshair, Plus, Trash2 } from 'lucide-react';

import type {
  RecorderConfigPayload,
  RecorderMaskRegionPayload,
} from '../../../types/contracts';
import { isSemanticRecordingEnabled } from '../../lib/recorder-page-bindings';
import { Badge, Button, Field, NumericField, TextareaField } from '../../ui';
import styles from '../settings/SettingsSection.module.css';

type PrivacySettingsPanelProps = {
  config: RecorderConfigPayload;
  setConfig: Dispatch<SetStateAction<RecorderConfigPayload>>;
  error?: string;
};

const KEYWORD_SPLIT_RE = /[,，\n]+/;

function parseKeywords(value: string): string[] {
  return value
    .split(KEYWORD_SPLIT_RE)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item, index, values) => values.indexOf(item) === index);
}

function formatKeywords(values: string[] | undefined): string {
  return Array.isArray(values) ? values.join('\n') : '';
}

function normalizeSignedInt(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function resolveMaskRegion(config: RecorderConfigPayload, index = 0): RecorderMaskRegionPayload {
  const regions = Array.isArray(config.maskRegions) ? config.maskRegions : [];
  const region = regions[index];
  return {
    x: Number.isFinite(region?.x) ? Math.trunc(region!.x) : 0,
    y: Number.isFinite(region?.y) ? Math.trunc(region!.y) : 0,
    width: Math.max(0, Math.trunc(region?.width ?? 0)),
    height: Math.max(0, Math.trunc(region?.height ?? 0)),
    label: region?.label ?? '固定遮罩区域',
    enabled: region?.enabled !== false,
    ...(region?.displayId ? { displayId: region.displayId } : {}),
  };
}

export function PrivacySettingsPanel(props: PrivacySettingsPanelProps) {
  const allMaskRegions = Array.isArray(props.config.maskRegions) ? props.config.maskRegions : [];
  const [activeMaskIndex, setActiveMaskIndex] = useState(0);
  const safeMaskIndex = allMaskRegions.length > 0 ? Math.min(activeMaskIndex, allMaskRegions.length - 1) : 0;
  const maskRegion = resolveMaskRegion(props.config, safeMaskIndex);
  const semanticRecordingEnabled = isSemanticRecordingEnabled(props.config);
  const [visibleWindows, setVisibleWindows] = useState<
    Array<{ id: string; windowTitle: string; displayId?: string }>
  >([]);
  const [loadingWindows, setLoadingWindows] = useState(false);
  const [pickingMask, setPickingMask] = useState(false);

  function updateKeywords(
    key: 'excludedWindowTitleKeywords' | 'excludedProcessNames',
    event: ChangeEvent<HTMLTextAreaElement>,
  ): void {
    const values = parseKeywords(event.target.value);
    props.setConfig((current) => ({
      ...current,
      [key]: values,
    }));
  }

  function updateMaskRegion(nextRegion: RecorderMaskRegionPayload): void {
    props.setConfig((current) => {
      const existingRegions = Array.isArray(current.maskRegions) ? [...current.maskRegions] : [];
      if (existingRegions.length === 0) {
        return {
          ...current,
          maskRegions: [nextRegion],
        };
      }
      const targetIndex = Math.min(safeMaskIndex, existingRegions.length - 1);
      existingRegions[targetIndex] = nextRegion;
      return {
        ...current,
        // Preserve all other mask regions when editing the selected mask inline.
        maskRegions: existingRegions,
      };
    });
  }

  function updateMaskRegionAt(index: number, patch: Partial<RecorderMaskRegionPayload>): void {
    props.setConfig((current) => {
      const existing = Array.isArray(current.maskRegions) ? [...current.maskRegions] : [];
      const currentItem = existing[index];
      if (!currentItem) return current;
      existing[index] = { ...currentItem, ...patch };
      return { ...current, maskRegions: existing };
    });
  }

  function addMaskRegion(): void {
    props.setConfig((current) => {
      const existing = Array.isArray(current.maskRegions) ? [...current.maskRegions] : [];
      existing.push({
        x: 0,
        y: 0,
        width: 320,
        height: 120,
        label: `遮罩区域 ${existing.length + 1}`,
        enabled: true,
        coordinateSpace: 'virtual_desktop',
      });
      return { ...current, maskRegions: existing };
    });
  }

  function removeMaskRegionAt(index: number): void {
    props.setConfig((current) => {
      const existing = Array.isArray(current.maskRegions) ? current.maskRegions : [];
      return {
        ...current,
        maskRegions: existing.filter((_, idx) => idx !== index),
      };
    });
  }

  async function pickScreenMaskRegion(): Promise<void> {
    const picker = window.reqcaseShadowRecorder?.pickPrivacyMaskRegion;
    if (!picker || pickingMask) return;
    setPickingMask(true);
    try {
      const picked = await picker();
      if (!picked) return;
      props.setConfig((current) => {
        const existing = Array.isArray(current.maskRegions) ? [...current.maskRegions] : [];
        existing.push({
          ...picked,
          label: `框选遮罩 ${existing.length + 1}`,
          enabled: true,
        });
        return { ...current, maskRegions: existing };
      });
    } finally {
      setPickingMask(false);
    }
  }

  async function refreshVisibleWindows(): Promise<void> {
    const api = window.reqcaseShadowRecorder?.listVisibleWindows;
    if (!api) return;
    setLoadingWindows(true);
    try {
      const list = await api();
      setVisibleWindows(Array.isArray(list) ? list : []);
    } catch {
      setVisibleWindows([]);
    } finally {
      setLoadingWindows(false);
    }
  }

  function toggleExcludedWindowKeyword(title: string): void {
    const currentList = Array.isArray(props.config.excludedWindowTitleKeywords)
      ? props.config.excludedWindowTitleKeywords
      : [];
    const exists = currentList.includes(title);
    const nextList = exists
      ? currentList.filter((item) => item !== title)
      : [...currentList, title];
    props.setConfig((current) => ({
      ...current,
      excludedWindowTitleKeywords: nextList,
    }));
  }

  function updateMaskField(
    key: keyof RecorderMaskRegionPayload,
    event: ChangeEvent<HTMLInputElement>,
  ): void {
    const nextValue =
      key === 'label' ? event.target.value : normalizeSignedInt(event.target.value);
    updateMaskRegion({
      ...maskRegion,
      [key]: nextValue,
    });
  }

  return (
    <section className={styles.pane} aria-label="隐私规则">
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <h2 className={styles.headerTitle}>隐私规则</h2>
          <p className={styles.headerDesc}>
            启用后，新的录像片段会把遮罩画进视频。已经写好的片段不会改。命中排除规则时仅保留步骤元数据。
          </p>
        </div>
      </header>

      <div className={styles.section}>
        <label className={styles.toggleLabel}>
          <input
            type="checkbox"
            className={styles.toggleInput}
            checked={!!props.config.privacyEnabled}
            onChange={(event) =>
              props.setConfig((current) => ({
                ...current,
                privacyEnabled: event.target.checked,
              }))
            }
          />
          <span className={styles.toggleCopy}>
            <strong className={styles.toggleTitle}>启用隐私保护</strong>
            <small className={styles.toggleSub}>仅影响新帧，不回溯修改缓存。</small>
          </span>
        </label>

        <label className={styles.toggleLabel}>
          <input
            type="checkbox"
            className={styles.toggleInput}
            checked={!!props.config.semanticPlaintextInputEnabled}
            disabled={!semanticRecordingEnabled}
            onChange={(event) =>
              props.setConfig((current) => ({
                ...current,
                semanticPlaintextInputEnabled: event.target.checked,
              }))
            }
          />
          <span className={styles.toggleCopy}>
            <strong className={styles.toggleTitle}>允许采集非密码文本</strong>
            <small className={styles.toggleSub}>
              关闭时只记录非文本语义元数据。开启后，输入内容、选项名称或路径可能出现在本地会话和导出文件中；密码字段仍不记录文本。
            </small>
          </span>
        </label>
      </div>

      <div className={styles.section}>
        <h3 className={styles.sectionTitle}>排除规则</h3>
        <p className={styles.sectionDesc}>
          遮罩和排除规则仅影响后续采集，不会修改已写入的视频或导出文件。
        </p>

        <div className={styles.fieldGrid}>
          <TextareaField
            label="排除进程名"
            rows={3}
            value={formatKeywords(props.config.excludedProcessNames)}
            placeholder={'password-manager.exe\nwechat'}
            hint="每行或逗号分隔；匹配后不保存截图。"
            onChange={(event) => updateKeywords('excludedProcessNames', event)}
          />

          <TextareaField
            label="排除窗口标题"
            rows={3}
            value={formatKeywords(props.config.excludedWindowTitleKeywords)}
            placeholder={'Secret\nPayment'}
            hint="适合密钥、支付、隐私会话等窗口。"
            onChange={(event) => updateKeywords('excludedWindowTitleKeywords', event)}
          />
        </div>

        <div className={styles.actionRow}>
          <Button
            variant="ghost"
            size="sm"
            disabled={loadingWindows}
            onClick={() => { void refreshVisibleWindows(); }}
          >
            {loadingWindows ? '扫描可见窗口...' : '快速勾选可见窗口排除'}
          </Button>
        </div>

        {visibleWindows.length > 0 ? (
          <div className={styles.checkGrid}>
            {visibleWindows.slice(0, 12).map((win) => {
              const checked = (props.config.excludedWindowTitleKeywords ?? []).includes(win.windowTitle);
              return (
                <label key={win.id} className={styles.toggleLabel}>
                  <input
                    type="checkbox"
                    className={styles.toggleInput}
                    checked={checked}
                    onChange={() => toggleExcludedWindowKeyword(win.windowTitle)}
                  />
                  <span className={styles.toggleCopy}>
                    <strong className={styles.toggleTitle}>{win.windowTitle}</strong>
                    {win.displayId ? (
                      <small className={styles.toggleSub}>显示器 {win.displayId}</small>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className={styles.section}>
        <div className={styles.subpanelHead}>
          <div>
            <h3 className={styles.sectionTitle}>固定区域遮罩（支持负坐标副屏与单条开关）</h3>
            <p className={styles.sectionDesc}>
              支持虚拟桌面有符号坐标（左侧/上方副屏可为负值）；宽或高为 0 或关闭时不生效。
            </p>
          </div>
          <div className={styles.actionRow}>
            <Button
              variant="ghost"
              size="sm"
              disabled={pickingMask}
              icon={<Crosshair size={14} aria-hidden="true" />}
              onClick={() => { void pickScreenMaskRegion(); }}
            >
              {pickingMask ? '框选中...' : '屏幕框选遮罩'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<Plus size={14} aria-hidden="true" />}
              onClick={addMaskRegion}
            >
              新增遮罩
            </Button>
          </div>
        </div>

        <div className={styles.fieldGridMask}>
          <NumericField
            label="X"
            value={maskRegion.x}
            onValueChange={(value) => updateMaskRegion({ ...maskRegion, x: Math.trunc(value) })}
          />
          <NumericField
            label="Y"
            value={maskRegion.y}
            onValueChange={(value) => updateMaskRegion({ ...maskRegion, y: Math.trunc(value) })}
          />
          <NumericField
            label="宽"
            min={0}
            value={maskRegion.width}
            onValueChange={(value) => updateMaskRegion({ ...maskRegion, width: Math.trunc(value) })}
          />
          <NumericField
            label="高"
            min={0}
            value={maskRegion.height}
            onValueChange={(value) => updateMaskRegion({ ...maskRegion, height: Math.trunc(value) })}
          />
          <Field
            label="标签"
            type="text"
            value={maskRegion.label ?? ''}
            onChange={(event) => updateMaskField('label', event)}
          />
        </div>

        {allMaskRegions.length > 0 ? (
          <div className={styles.subpanel}>
            <div className={styles.sectionTitle}>已配置遮罩列表（{allMaskRegions.length} 条）</div>
            {allMaskRegions.map((region, idx) => (
              <div key={`${idx}-${region.label ?? ''}`} className={styles.subpanelHead}>
                <label className={styles.toggleLabel}>
                  <input
                    type="checkbox"
                    className={styles.toggleInput}
                    checked={region.enabled !== false}
                    onChange={(e) => updateMaskRegionAt(idx, { enabled: e.target.checked })}
                  />
                  <span className={styles.toggleCopy}>
                    <strong className={styles.toggleTitle}>
                      #{idx + 1} {region.label || '未命名遮罩'}
                    </strong>
                    <small className={styles.toggleSub}>
                      ({region.x}, {region.y}) · {region.width}×{region.height}
                      {region.displayId ? ` · ${region.displayId}` : ''}
                    </small>
                  </span>
                </label>
                <div className={styles.actionRow}>
                  {idx === safeMaskIndex ? (
                    <Badge tone="accent">编辑中</Badge>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`编辑遮罩 ${idx + 1}`}
                      onClick={() => setActiveMaskIndex(idx)}
                    >
                      编辑
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash2 size={13} aria-hidden="true" />}
                    aria-label={`删除遮罩 ${idx + 1}`}
                    onClick={() => removeMaskRegionAt(idx)}
                  >
                    删除
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {props.error ? <p className={styles.errorBanner}>{props.error}</p> : null}
    </section>
  );
}

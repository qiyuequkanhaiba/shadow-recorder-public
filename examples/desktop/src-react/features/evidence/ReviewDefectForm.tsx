import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import type { DefectSeverity, StructuredDefectMark } from '../../../types/contracts';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import styles from './RecordingReview.module.css';

const SEVERITY_OPTIONS: Array<{ value: DefectSeverity; label: string }> = [
  { value: 'blocker', label: '阻塞 (Blocker)' },
  { value: 'critical', label: '严重 (Critical)' },
  { value: 'major', label: '一般 (Major)' },
  { value: 'minor', label: '轻微 (Minor)' },
];

export type ReviewDefectFormProps = {
  note: string;
  onNoteChange: (val: string) => void;
  expected: string;
  onExpectedChange: (val: string) => void;
  actual: string;
  onActualChange: (val: string) => void;
  severity?: DefectSeverity;
  onSeverityChange?: (val: DefectSeverity) => void;
  isDefectMarked: boolean;
  preWindowSeconds: number;
  postWindowSeconds: number;
  onMarkDefect: () => Promise<void>;
  onClearDefect: () => Promise<void>;
  onExportPack: () => Promise<void>;
  onBuildRepro: () => void;
  defectMarks?: StructuredDefectMark[];
  editingDefectId?: string | null;
  onEditDefectMark?: (mark: StructuredDefectMark) => void;
  onCancelEditDefectMark?: () => void;
  onDeleteDefectMark?: (defectId: string) => Promise<void>;
  busy?: boolean;
  /** Mutating the defect marker requires this permission. */
  canMarkDefect?: boolean;
  /** Exporting an evidence pack remains allowed for read-only historical sessions. */
  canExportPack?: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
};

export function ReviewDefectForm({
  note,
  onNoteChange,
  expected,
  onExpectedChange,
  actual,
  onActualChange,
  severity = 'major',
  onSeverityChange,
  isDefectMarked,
  preWindowSeconds,
  postWindowSeconds,
  onMarkDefect,
  onClearDefect,
  onExportPack,
  onBuildRepro,
  defectMarks = [],
  editingDefectId = null,
  onEditDefectMark,
  onCancelEditDefectMark,
  onDeleteDefectMark,
  busy,
  canMarkDefect = true,
  canExportPack = true,
  collapsed,
  onToggleCollapse,
}: ReviewDefectFormProps) {
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  return (
    <section className={styles.sectionCard} aria-label="问题标记面板">
      <div className={styles.cardHeader}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h4 className={styles.cardTitle}>标记问题与导出缺陷包</h4>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            时间窗: -{preWindowSeconds}s ~ +{postWindowSeconds}s
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={collapsed ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronUp size={14} aria-hidden="true" />}
          onClick={onToggleCollapse}
        >
          {collapsed ? '展开表单' : '收起表单'}
        </Button>
      </div>

      {!collapsed ? (
        <div className={styles.formGrid}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
              缺陷现象 / 核心摘要
            </label>
            <input
              className={styles.input}
              value={note}
              disabled={busy || !canMarkDefect}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder="例如：点击提交订单按钮后无响应，控制台出现 500 报错..."
              maxLength={200}
            />
          </div>

          {onSeverityChange ? (
            <div>
              <label
                htmlFor="defect-severity-select"
                style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}
              >
                严重级别
              </label>
              <select
                id="defect-severity-select"
                aria-label="严重级别"
                className={styles.input}
                value={severity}
                disabled={busy || !canMarkDefect}
                onChange={(e) => onSeverityChange(e.target.value as DefectSeverity)}
              >
                {SEVERITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                预期结果
              </label>
              <textarea
                className={styles.textarea}
                value={expected}
                disabled={busy || !canMarkDefect}
                onChange={(e) => onExpectedChange(e.target.value)}
                placeholder="例如：弹出支付成功页面并跳转订单列表"
                rows={2}
                maxLength={500}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                实际表现
              </label>
              <textarea
                className={styles.textarea}
                value={actual}
                disabled={busy || !canMarkDefect}
                onChange={(e) => onActualChange(e.target.value)}
                placeholder="例如：按钮保持 loading 状态，页面未响应"
                rows={2}
                maxLength={500}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !canMarkDefect || !note.trim()}
              onClick={() => { void onMarkDefect(); }}
            >
              {editingDefectId ? '保存缺陷修订' : isDefectMarked ? '更新标记时间窗' : '标记问题时间窗'}
            </Button>

            {editingDefectId && onCancelEditDefectMark ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={onCancelEditDefectMark}
              >
                取消编辑
              </Button>
            ) : null}

            {isDefectMarked && !editingDefectId ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy || !canMarkDefect}
                onClick={() => { void onClearDefect(); }}
              >
                清除标记
              </Button>
            ) : null}

            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={onBuildRepro}
            >
              生成复现步骤
            </Button>

            <Button
              variant="secondary"
              size="sm"
              disabled={busy || !canExportPack}
              onClick={() => { void onExportPack(); }}
            >
              导出缺陷证据包
            </Button>
          </div>

          {defectMarks.length > 0 ? (
            <div className={styles.defectMarksList}>
              <div className={styles.kicker}>已保存缺陷标记（{defectMarks.length} 条）</div>
              {defectMarks.map((mark) => (
                <div key={mark.defectId} className={styles.defectMarkRow}>
                  <div className={styles.defectMarkMeta}>
                    <Badge tone={mark.severity === 'blocker' || mark.severity === 'critical' ? 'danger' : 'warning'}>
                      {mark.severity}
                    </Badge>
                    <span className={styles.operationTitle}>{mark.note || '未命名缺陷'}</span>
                    <span className={styles.operationMeta}>
                      {Math.max(0, Math.round((mark.windowEndMs - mark.windowStartMs) / 1000))}s 窗口
                    </span>
                  </div>
                  <div className={styles.templateTabs}>
                    {onEditDefectMark ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy || !canMarkDefect}
                        icon={<Pencil size={12} aria-hidden="true" />}
                        onClick={() => onEditDefectMark(mark)}
                      >
                        编辑
                      </Button>
                    ) : null}
                    {onDeleteDefectMark ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy || !canMarkDefect}
                        icon={<Trash2 size={12} aria-hidden="true" />}
                        onClick={() => setDeleteTargetId(mark.defectId)}
                      >
                        删除
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={deleteTargetId !== null}
        title="删除缺陷标记？"
        description="删除后将同步移除该标记并重算保护时间区间（与其他标记重叠的片段仍会保留保护）。"
        confirmLabel="删除标记"
        cancelLabel="取消"
        busy={busy}
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={() => {
          const id = deleteTargetId;
          setDeleteTargetId(null);
          if (id && onDeleteDefectMark) {
            void onDeleteDefectMark(id);
          }
        }}
      />
    </section>
  );
}

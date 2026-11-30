import React, { useEffect, useState } from 'react';
import {
  KNOWN_OPERATION_OUTCOME_STATUSES,
  type EditableOperationField,
  type KnownOperationOutcomeStatus,
  type TestSessionOperationRecord,
} from '../../../types/operation-contracts';
import { listManualOutcomeChoices } from '../../lib/operation-adapter';
import { Button } from '../../ui/Button';
import styles from './RecordingReview.module.css';

function toKnownOutcomeStatus(status?: string): KnownOperationOutcomeStatus {
  return (KNOWN_OPERATION_OUTCOME_STATUSES as readonly string[]).includes(status ?? '')
    ? (status as KnownOperationOutcomeStatus)
    : 'incomplete';
}

function formatConfidence(value?: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${Math.round(value * 100)}%`;
}

export type OperationOverridePatch = {
  title?: string;
  resultSummary?: string;
  selectedOutcomeStatus?: KnownOperationOutcomeStatus;
  selectedTransitionId?: string;
  ignored?: boolean;
  businessAlias?: string;
  note?: string;
  reason?: string;
};

export type ReviewInspectorPanelProps = {
  operation: TestSessionOperationRecord | null;
  onSaveStep: (operationId: string, patch: OperationOverridePatch) => Promise<void>;
  /** Empty means the session is read-only; omitted keeps legacy callers editable. */
  editableOperationFields?: EditableOperationField[];
  busy?: boolean;
};

export function ReviewInspectorPanel({
  operation,
  onSaveStep,
  editableOperationFields,
  busy,
}: ReviewInspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<'locators' | 'diff' | 'evidence'>('locators');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftAlias, setDraftAlias] = useState('');
  const [draftNote, setDraftNote] = useState('');

  useEffect(() => {
    setDraftTitle(operation?.title ?? '');
    setDraftAlias(operation?.businessAlias ?? '');
    setDraftNote(operation?.manualNote ?? '');
  }, [operation?.businessAlias, operation?.manualNote, operation?.operationId, operation?.title]);

  if (!operation) {
    return (
      <section className={styles.sectionCard} aria-label="操作检查器">
        <div className={styles.operationMeta}>
          请在左侧列表中点击选择一条操作以检视其详细参数、定位器和状态转变。
        </div>
      </section>
    );
  }

  const target = operation.action?.target;
  const coord = operation.action?.coordinate;
  const rect = target?.boundingRect;
  const parentPath = Array.isArray(target?.parentPath) ? target.parentPath : [];
  const transitions = Array.isArray(operation.transitions) ? operation.transitions : [];
  const outcomeChoices = listManualOutcomeChoices(operation);
  const primaryTransitionId = operation.outcome?.primaryTransitionId;
  const currentStatus = operation.outcome?.status;
  const canEdit = (field: EditableOperationField): boolean =>
    editableOperationFields === undefined || editableOperationFields.includes(field);
  const canEditOutcome = canEdit('selectedOutcomeStatus');
  const canEditTransition = canEdit('selectedTransitionId');
  const canEditTitle = canEdit('title');
  const canEditAlias = canEdit('businessAlias');
  const canEditNote = canEdit('note');
  const canEditIgnored = canEdit('ignored');
  const canSaveMetaFields = canEditTitle || canEditAlias || canEditNote;

  const saveMetaEdits = async () => {
    const patch: OperationOverridePatch = {};
    if (canEditTitle && draftTitle.trim()) patch.title = draftTitle.trim();
    if (canEditAlias) patch.businessAlias = draftAlias.trim();
    if (canEditNote) patch.note = draftNote.trim();
    await onSaveStep(operation.operationId, patch);
  };

  return (
    <section className={styles.sectionCard} aria-label="操作检查器">
      <div className={styles.cardHeader}>
        <div className={styles.titleCol}>
          <h4 className={styles.cardTitle}>{operation.title || '步骤检查器'}</h4>
          <span className={styles.operationMeta}>
            ID: {operation.operationId}
          </span>
        </div>
        <div className={styles.templateTabs}>
          {(['locators', 'diff', 'evidence'] as const).map((tab) => {
            const labels = {
              locators: '控件定位',
              diff: '状态转变',
              evidence: '证据与编辑',
            };
            return (
              <Button
                key={tab}
                variant={activeTab === tab ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => setActiveTab(tab)}
              >
                {labels[tab]}
              </Button>
            );
          })}
        </div>
      </div>

      {activeTab === 'locators' ? (
        <div className={styles.inspectorStack}>
          <div>
            <strong>控件名称：</strong>
            <span>{target?.name || '—'}</span>
          </div>
          <div>
            <strong>控件类型：</strong>
            <span>{[target?.controlType, target?.localizedControlType].filter(Boolean).join(' · ') || '—'}</span>
          </div>
          <div>
            <strong>界面框架：</strong>
            <span>{target?.frameworkId || '—'}</span>
          </div>
          <div>
            <strong>Automation ID：</strong>
            <code className={styles.breadcrumbChip}>
              {target?.automationId || '—'}
            </code>
          </div>
          <div>
            <strong>边界矩形：</strong>
            <span>{rect ? `[${rect.left}, ${rect.top}, ${rect.width}×${rect.height}]` : '—'}</span>
          </div>
          <div>
            <strong>点击坐标：</strong>
            <span>{coord ? `X: ${coord.x}, Y: ${coord.y}${coord.displayId ? ` (${coord.displayId})` : ''}` : '—'}</span>
          </div>
          <div>
            <strong>所属进程/窗口：</strong>
            <span>{[target?.className, target?.processId ? `PID: ${target.processId}` : null].filter(Boolean).join(' · ') || '—'}</span>
          </div>
          <div>
            <strong>置信度：</strong>
            <span>
              目标 {formatConfidence(operation.action?.confidence?.target)} · 时序 {formatConfidence(operation.action?.confidence?.temporal)} · 综合 {formatConfidence(operation.outcome?.confidence?.overall)}
            </span>
          </div>
          {parentPath.length > 0 ? (
            <div>
              <strong>控件路径：</strong>
              <div className={styles.breadcrumbRow}>
                {parentPath.map((entry, idx) => (
                  <span key={`${entry.controlType ?? 'node'}-${idx}`} className={styles.breadcrumbChip}>
                    {[entry.controlType, entry.name || entry.automationId].filter(Boolean).join(': ') || '节点'}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {activeTab === 'diff' ? (
        <div className={styles.inspectorStack}>
          <div>
            <strong>可观察结果判定：</strong>
            <span>{operation.resultSummary || '未观测到明确结果'}</span>
          </div>
          {operation.outcome?.primaryTransitionId ? (
            <div>
              <strong>主转变事件：</strong>
              <span>{operation.outcome.primaryTransitionId}</span>
            </div>
          ) : null}

          {transitions.length > 0 ? (
            <table className={styles.diffTable} aria-label="状态变化前后对比">
              <thead>
                <tr>
                  <th>属性</th>
                  <th>变化前 (Before)</th>
                  <th>变化后 (After)</th>
                </tr>
              </thead>
              <tbody>
                {transitions.map((tr) => (
                  <tr key={tr.transitionId}>
                    <td>{tr.property || tr.kind}</td>
                    <td>{tr.before ?? '—'}</td>
                    <td>{tr.after ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}

          <div>
            <strong>人工修正判定：</strong>
            {outcomeChoices.length > 0 ? (
              <div className={styles.templateTabs}>
                {outcomeChoices.map((choice) => {
                  const isCurrent = choice.transitionId === primaryTransitionId;
                  return (
                    <Button
                      key={choice.transitionId}
                      variant={isCurrent ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={busy || isCurrent || !canEditOutcome || !canEditTransition}
                      title={`${choice.label} (${choice.transitionId})`}
                      onClick={() => {
                        void onSaveStep(operation.operationId, {
                          selectedTransitionId: choice.transitionId,
                          selectedOutcomeStatus: choice.status,
                        });
                      }}
                    >
                      {choice.label}
                    </Button>
                  );
                })}
              </div>
            ) : null}
            <div className={styles.templateTabs}>
              {(
                [
                  { status: 'confirmed', label: '标记为已确认' },
                  { status: 'incomplete', label: '标记为未完成' },
                  { status: 'observerDegraded', label: '标记为观测降级' },
                ] as const
              ).map((item) => (
                <Button
                  key={item.status}
                  variant={currentStatus === item.status ? 'primary' : 'ghost'}
                  size="sm"
                  disabled={busy || !canEditOutcome}
                  onClick={() => {
                    void onSaveStep(operation.operationId, {
                      selectedOutcomeStatus: item.status,
                    });
                  }}
                >
                  {item.label}
                </Button>
              ))}
              {operation.outcomeSelectionSource === 'manual' ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy || !canEditOutcome || !canEditTransition}
                  onClick={() => {
                    void onSaveStep(operation.operationId, {
                      selectedOutcomeStatus: toKnownOutcomeStatus(operation.completionCandidates[0]?.status),
                      selectedTransitionId: operation.completionCandidates[0]?.primaryTransitionId ?? undefined,
                      note: operation.manualNote ?? undefined,
                      reason: 'restore-auto-selection',
                    });
                  }}
                >
                  恢复自动判断
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === 'evidence' ? (
        <div className={styles.inspectorStack}>
          <div>
            <strong>内容预览：</strong>
            <pre className={styles.reproCode}>
              {operation.action?.contentPreview || '无文本快照'}
            </pre>
          </div>
          <div className={styles.formGrid}>
            <div>
              <label className={styles.kicker} htmlFor="inspector-op-title">步骤标题</label>
              <input
                id="inspector-op-title"
                className={styles.input}
                value={draftTitle}
                disabled={busy || !canEditTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                maxLength={120}
              />
            </div>
            <div>
              <label className={styles.kicker} htmlFor="inspector-op-alias">业务别名</label>
              <input
                id="inspector-op-alias"
                className={styles.input}
                value={draftAlias}
                disabled={busy || !canEditAlias}
                onChange={(e) => setDraftAlias(e.target.value)}
                placeholder="例如：提交订单主按钮"
                maxLength={80}
              />
            </div>
            <div>
              <label className={styles.kicker} htmlFor="inspector-op-note">人工备注</label>
              <textarea
                id="inspector-op-note"
                className={styles.textarea}
                rows={2}
                value={draftNote}
                disabled={busy || !canEditNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder="补充操作背景或问题说明…"
                maxLength={400}
              />
            </div>
            <div className={styles.templateTabs}>
              <Button
                variant="primary"
                size="sm"
                disabled={busy || !canSaveMetaFields}
                onClick={() => { void saveMetaEdits(); }}
              >
                保存步骤修订
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy || !canEditIgnored}
                onClick={() => {
                  void onSaveStep(operation.operationId, { ignored: !operation.ignored });
                }}
              >
                {operation.ignored ? '取消忽略此步骤' : '忽略噪声步骤'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';

import type { OperationReplayContext } from '../../../types/contracts';
import type { TestSessionOperationRecord } from '../../../types/operation-contracts';
import { operationStatusPresentation } from '../../lib/operation-adapter';
import { Button } from '../../ui/Button';
import styles from './RecordingReview.module.css';

export type ReproTemplateFormat = 'plain' | 'markdown' | 'zentao' | 'jira';

export type ReviewReproModalProps = {
  isOpen: boolean;
  reproText: string;
  sessionName?: string;
  defectNote?: string;
  expected?: string;
  actual?: string;
  defectSeverity?: 'blocker' | 'critical' | 'major' | 'minor';
  operations?: TestSessionOperationRecord[];
  onClose: () => void;
  onCopy: (text?: string) => void;
};

function formatOperationsList(operations: TestSessionOperationRecord[]): string[] {
  const active = operations.filter((op) => !op.ignored);
  if (active.length === 0) {
    return ['（时间窗内未聚合到可复现操作，请结合录像确认）'];
  }
  return active.map((op) => {
    const label = op.businessAlias?.trim() || op.title;
    const status = operationStatusPresentation(op.outcome?.status);
    const result =
      status.status === 'confirmed' || status.status === 'candidate'
        ? op.resultSummary
        : status.label;
    return result ? `${label} -> ${result}` : label;
  });
}

function buildTemplatedReproText(
  format: ReproTemplateFormat,
  props: Pick<
    ReviewReproModalProps,
    'reproText' | 'sessionName' | 'defectNote' | 'expected' | 'actual' | 'operations'
  >,
): string {
  if (format === 'plain') {
    return props.reproText || '暂无可导出的复现步骤。';
  }
  const steps = formatOperationsList(props.operations ?? []);
  const summary = props.defectNote?.trim() || '（请补充缺陷概要）';
  const expected = props.expected?.trim() || '（请补充预期结果）';
  const actual = props.actual?.trim() || summary;
  const sessionLine = props.sessionName?.trim() || '测试录制会话';

  if (format === 'markdown') {
    return [
      `## 缺陷复现单：${summary}`,
      '',
      `- **来源会话**：${sessionLine}`,
      '',
      '### 复现步骤',
      ...steps.map((line, index) => `${index + 1}. ${line}`),
      '',
      '### 预期结果',
      expected,
      '',
      '### 实际表现',
      actual,
    ].join('\n');
  }

  if (format === 'zentao') {
    return [
      `[摘要] ${summary}`,
      `[来源] ${sessionLine}`,
      '[步骤]',
      ...steps.map((line, index) => `${index + 1}. ${line}`),
      '[结果]',
      actual,
      '[期望]',
      expected,
    ].join('\n');
  }

  return [
    `h3. 缺陷概要`,
    summary,
    '',
    `h3. 复现步骤 (${sessionLine})`,
    ...steps.map((line) => `# ${line}`),
    '',
    `h3. 预期结果`,
    expected,
    '',
    `h3. 实际结果`,
    actual,
  ].join('\n');
}

export function ReviewReproModal({
  isOpen,
  reproText,
  sessionName,
  defectNote,
  expected,
  actual,
  defectSeverity,
  operations,
  onClose,
  onCopy,
}: ReviewReproModalProps) {
  const [format, setFormat] = useState<ReproTemplateFormat>('plain');
  const [privacyConfirmed, setPrivacyConfirmed] = useState(false);
  const [aiPolishing, setAiPolishing] = useState(false);
  const [aiPolishedText, setAiPolishedText] = useState('');
  const [aiError, setAiError] = useState('');
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) {
      triggerRef.current?.focus();
      return;
    }
    triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const renderedText = useMemo(
    () =>
      buildTemplatedReproText(format, {
        reproText,
        sessionName,
        defectNote,
        expected,
        actual,
        operations,
      }),
    [actual, defectNote, expected, format, operations, reproText, sessionName],
  );

  const handleAiPolish = async () => {
    const generateApi = window.reqcaseShadowRecorder?.generateReplaySteps;
    if (!generateApi) {
      setAiError('当前环境不支持 AI 润色接口');
      return;
    }
    if (!privacyConfirmed) {
      setAiError('请先勾选脱敏外发授权确认');
      return;
    }
    setAiPolishing(true);
    setAiError('');
    try {
      const payloadOps: OperationReplayContext[] = (operations ?? [])
        .filter((op) => !op.ignored)
        .map((op) => ({
          operationId: op.operationId,
          sequence: op.sequence,
          title: op.title,
          businessAlias: op.businessAlias ?? undefined,
          actionKind: op.action?.kind ?? 'unknown',
          targetName: op.action?.target?.name ?? undefined,
          resultSummary: op.resultSummary || undefined,
          outcomeStatus: op.outcome?.status ?? undefined,
          manualNote: op.manualNote ?? undefined,
          relativeMsFromSessionStart: op.relativeMsFromSessionStart,
        }));
      const result = await generateApi({
        operations: payloadOps,
        defect: {
          sessionName,
          note: defectNote,
          expected,
          actual,
          severity: defectSeverity,
        },
        templateFormat: format,
        privacyAcknowledgedAt: new Date().toISOString(),
      });
      setAiPolishedText((result.steps ?? []).join('\n'));
    } catch (error) {
      setAiError(error instanceof Error ? error.message : String(error));
    } finally {
      setAiPolishing(false);
    }
  };

  if (!isOpen) return null;

  const displayedText = aiPolishedText || renderedText;

  return (
    <div
      className={styles.modalBackdrop}
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section
        className={styles.modalContent}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className={styles.cardHeader}>
          <h4 id={titleId} className={styles.cardTitle}>缺陷复现步骤文本</h4>
          <Button
            ref={closeBtnRef}
            variant="ghost"
            size="sm"
            aria-label="关闭弹窗"
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
          </Button>
        </div>

        <div className={styles.templateTabs} role="tablist" aria-label="复现步骤模板格式">
          {(
            [
              { id: 'plain', label: '标准文本' },
              { id: 'markdown', label: 'Markdown' },
              { id: 'zentao', label: '禅道' },
              { id: 'jira', label: 'Jira' },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={format === tab.id}
              variant={format === tab.id ? 'primary' : 'ghost'}
              size="sm"
              onClick={() => setFormat(tab.id)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <pre className={styles.reproCode}>{displayedText}</pre>

        <div className={styles.aiPolishBox}>
          <label className={styles.toggleChipRow}>
            <input
              type="checkbox"
              checked={privacyConfirmed}
              onChange={(e) => setPrivacyConfirmed(e.target.checked)}
            />
            <span>确认脱敏外发授权（仅发送已修订操作标题、结果与预期/实际文本，不含图像或密码）</span>
          </label>
          <div className={styles.modalActions}>
            {aiPolishedText ? (
              <Button variant="ghost" size="sm" onClick={() => setAiPolishedText('')}>
                恢复模板原文
              </Button>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              disabled={!privacyConfirmed || aiPolishing}
              icon={<Sparkles size={14} aria-hidden="true" />}
              onClick={() => { void handleAiPolish(); }}
            >
              {aiPolishing ? 'AI 润色中...' : 'AI 润色'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                void navigator.clipboard?.writeText(displayedText).catch(() => undefined);
                onCopy(displayedText);
              }}
            >
              复制全文
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose}>
              关闭
            </Button>
          </div>
          {aiError ? <div className={styles.operationMeta}>{aiError}</div> : null}
        </div>
      </section>
    </div>
  );
}

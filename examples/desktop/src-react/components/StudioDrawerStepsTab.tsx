import clsx from 'clsx';
import { Check, Copy } from 'lucide-react';

import styles from '../features/player/Drawer.module.css';
import type { TestSessionTimelineEvent } from '../../types/contracts';
import type { TestSessionOperationRecord } from '../../types/operation-contracts';
import { ActionKindIcon, OutcomeStatusIcon } from '../ui/icons';
import type { SemanticStepRow } from './StudioDrawer';

const toneClass = {
  success: styles.toneSuccess,
  warning: styles.toneWarning,
  danger: styles.toneDanger,
  muted: styles.toneMuted,
  info: styles.toneInfo,
};

export type StudioDrawerStepsTabProps = {
  semanticSteps: SemanticStepRow[];
  operations: TestSessionOperationRecord[];
  timelineEvents: TestSessionTimelineEvent[];
  copiedKey: string | null;
  onCopyText: (key: string, label: string, text?: string | null) => void;
  formatDateTime: (timestampMs?: number) => string;
  isUserOperationEvent: (event: TestSessionTimelineEvent) => boolean;
  getActionKindMeta: (kind?: string) => { kind: string; label: string };
  getOutcomeChip: (status?: string) => { status: string; tone: string; label: string } | null;
  getPrecisionBadge: (level?: string) => string | null;
  onSelectStep?: (occurredAtMs: number, source: SemanticStepRow | TestSessionTimelineEvent) => void;
};

export function StudioDrawerStepsTab({
  semanticSteps,
  operations,
  timelineEvents,
  copiedKey,
  onCopyText,
  formatDateTime,
  isUserOperationEvent,
  getActionKindMeta,
  getOutcomeChip,
  getPrecisionBadge,
  onSelectStep,
}: StudioDrawerStepsTabProps) {
  const userEvents = timelineEvents.filter(isUserOperationEvent);

  if (semanticSteps.length > 0) {
    return (
      <div className={styles.tabContent}>
        <div className={styles.stepsList}>
          {semanticSteps.map((step, idx) => {
            const matchingOp = operations.find((op) => {
              if (op.operationId === step.stepId) return true;
              const sIds = op.action?.sourceEventIds;
              return Array.isArray(sIds) && Array.isArray(step.sourceEventIds)
                && sIds.some((id) => step.sourceEventIds?.includes(id));
            });
            const actionMeta = getActionKindMeta(matchingOp?.action?.kind || step.stepType);
            const outcome = matchingOp?.outcome?.status ? getOutcomeChip(matchingOp.outcome.status) : null;
            const precision = getPrecisionBadge(step.precisionLevel || matchingOp?.precisionLevel);
            const copyKey = `step_${step.stepId || idx}`;

            return (
              <div
                key={step.stepId || idx}
                role={onSelectStep ? 'button' : undefined}
                tabIndex={onSelectStep ? 0 : undefined}
                className={clsx(styles.stepItem, onSelectStep && styles.stepItemBtn)}
                onClick={() => onSelectStep?.(step.startedAtMs, step)}
                onKeyDown={(e) => {
                  if (onSelectStep && e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectStep(step.startedAtMs, step);
                  }
                }}
              >
                <span className={styles.stepIdx}>{idx + 1}</span>
                <div className={styles.stepCopy}>
                  <div className={styles.stepTopLine}>
                    <span className={styles.stepTag}>
                      <ActionKindIcon kind={actionMeta.kind} size={11} />
                      <span>{actionMeta.label}</span>
                    </span>
                    {outcome ? (
                      <span className={clsx(styles.stepOutcome, toneClass[outcome.tone as keyof typeof toneClass])}>
                        <OutcomeStatusIcon status={outcome.status} size={11} />
                        <span>{outcome.label}</span>
                      </span>
                    ) : null}
                    {precision ? (
                      <span className={styles.stepPrecision}>
                        {precision}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className={styles.stepCopyBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyText(
                          copyKey,
                          `步骤 ${idx + 1}`,
                          `${step.title}${step.windowTitle ? ` (${step.windowTitle})` : ''}`,
                        );
                      }}
                      title="复制步骤描述"
                      aria-label={`复制步骤 ${idx + 1} 描述`}
                    >
                      {copiedKey === copyKey ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                    </button>
                  </div>
                  <strong className={styles.stepTitle}>{step.title}</strong>
                  {step.summary && step.summary !== step.title ? (
                    <span className={styles.stepSummary}>{step.summary}</span>
                  ) : null}
                  <div className={styles.stepFooter}>
                    <small className={styles.stepTime}>{formatDateTime(step.startedAtMs)}</small>
                    {step.windowTitle ? (
                      <small className={styles.stepHint} title={step.windowTitle}>
                        {step.windowTitle}
                      </small>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (userEvents.length > 0) {
    return (
      <div className={styles.tabContent}>
        <div className={styles.stepsList}>
          {userEvents.map((event, idx) => {
            const actionMeta = getActionKindMeta(event.action || event.eventType);
            const copyKey = `ev_${event.eventId || idx}`;
            return (
              <div
                key={event.eventId || idx}
                role={onSelectStep ? 'button' : undefined}
                tabIndex={onSelectStep ? 0 : undefined}
                className={clsx(styles.stepItem, onSelectStep && styles.stepItemBtn)}
                onClick={() => onSelectStep?.(event.occurredAtMs, event)}
                onKeyDown={(e) => {
                  if (onSelectStep && e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectStep(event.occurredAtMs, event);
                  }
                }}
              >
                <span className={styles.stepIdx}>{idx + 1}</span>
                <div className={styles.stepCopy}>
                  <div className={styles.stepTopLine}>
                    <span className={styles.stepTag}>
                      <ActionKindIcon kind={actionMeta.kind} size={11} />
                      <span>{actionMeta.label}</span>
                    </span>
                    <button
                      type="button"
                      className={styles.stepCopyBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyText(
                          copyKey,
                          `步骤 ${idx + 1}`,
                          event.action || event.title || event.message || '用户操作',
                        );
                      }}
                      title="复制步骤描述"
                      aria-label={`复制步骤 ${idx + 1} 描述`}
                    >
                      {copiedKey === copyKey ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                    </button>
                  </div>
                  <strong className={styles.stepTitle}>
                    {event.action || event.title || '用户操作'}
                  </strong>
                  <div className={styles.stepFooter}>
                    <small className={styles.stepTime}>{formatDateTime(event.occurredAtMs)}</small>
                    {event.windowTitle ? (
                      <small className={styles.stepHint} title={event.windowTitle}>
                        {event.windowTitle}
                      </small>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.tabContent}>
      <div className={styles.emptyState}>
        当前会话暂无步骤记录
      </div>
    </div>
  );
}

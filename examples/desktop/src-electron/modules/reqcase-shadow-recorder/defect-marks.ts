import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import type {
  DefectSeverity,
  ReqCaseShadowRecorderTestSessionTimelineEvent,
  StructuredDefectMark,
} from './types';

export type ProtectedRangeRecord = {
  startMs: number;
  endMs: number;
  label?: string;
};

const DEFECT_MARKS_FILENAME = 'defect-marks.v1.json';
const SESSION_MANIFEST_FILENAME = 'session.json';
const VALID_SEVERITIES = new Set<DefectSeverity>(['blocker', 'critical', 'major', 'minor']);

export function normalizeDefectSeverity(value: unknown): DefectSeverity {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase() as DefectSeverity;
    if (VALID_SEVERITIES.has(lower)) {
      return lower;
    }
  }
  return 'major';
}

export function formatDefectMessage(input: {
  note?: string;
  expected?: string;
  actual?: string;
  severity?: DefectSeverity;
}): string {
  const parts: string[] = [];
  if (input.note?.trim()) parts.push(input.note.trim());
  if (input.expected?.trim()) parts.push(`期望: ${input.expected.trim()}`);
  if (input.actual?.trim()) parts.push(`实际: ${input.actual.trim()}`);
  if (input.severity) parts.push(`级别: ${input.severity}`);
  return parts.length > 0 ? parts.join('；') : '已标记缺陷';
}

export function parseLegacyDefectMessage(message?: string | null): {
  note?: string;
  expected?: string;
  actual?: string;
  severity?: DefectSeverity;
} {
  if (typeof message !== 'string' || !message.trim()) {
    return {};
  }
  const tokens = message
    .split(/[；;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const noteParts: string[] = [];
  let expected: string | undefined;
  let actual: string | undefined;
  let severity: DefectSeverity | undefined;

  for (const token of tokens) {
    if (token.startsWith('期望:') || token.startsWith('期望：')) {
      expected = token.slice(3).trim() || undefined;
    } else if (token.startsWith('实际:') || token.startsWith('实际：')) {
      actual = token.slice(3).trim() || undefined;
    } else if (token.startsWith('级别:') || token.startsWith('级别：')) {
      severity = normalizeDefectSeverity(token.slice(3));
    } else if (token !== '已标记缺陷') {
      noteParts.push(token);
    }
  }

  return {
    note: noteParts.length > 0 ? noteParts.join('；') : undefined,
    expected,
    actual,
    severity,
  };
}

/**
 * Recompute merged, sorted, non-overlapping protected time ranges from all active
 * defect marks. Overlapping intervals from multiple marks are combined into one union
 * range so deleting a single overlapping mark never exposes the remaining protected span.
 */
export function recomputeProtectedRangesUnion(
  marks: StructuredDefectMark[],
): ProtectedRangeRecord[] {
  const active = marks
    .filter((mark) => !mark.deleted && mark.windowEndMs >= mark.windowStartMs)
    .slice()
    .sort((left, right) => {
      if (left.windowStartMs !== right.windowStartMs) {
        return left.windowStartMs - right.windowStartMs;
      }
      return left.windowEndMs - right.windowEndMs;
    });

  const merged: ProtectedRangeRecord[] = [];
  for (const mark of active) {
    const label = mark.note?.trim() || undefined;
    const prev = merged.at(-1);
    if (!prev || mark.windowStartMs > prev.endMs) {
      merged.push({
        startMs: mark.windowStartMs,
        endMs: mark.windowEndMs,
        ...(label ? { label } : {}),
      });
      continue;
    }
    prev.endMs = Math.max(prev.endMs, mark.windowEndMs);
    if (label && prev.label && !prev.label.includes(label)) {
      prev.label = `${prev.label}; ${label}`;
    } else if (label && !prev.label) {
      prev.label = label;
    }
  }
  return merged;
}

function writeJsonAtomic(filePath: string, value: unknown): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  writeFileSync(tempPath, JSON.stringify(value, null, 2), 'utf-8');
  renameSync(tempPath, filePath);
}

function syncSessionProtectedRanges(sessionDir: string, marks: StructuredDefectMark[]): void {
  const manifestPath = path.join(sessionDir, SESSION_MANIFEST_FILENAME);
  if (!existsSync(manifestPath)) {
    return;
  }
  try {
    const raw = readFileSync(manifestPath, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return;
    }
    const union = recomputeProtectedRangesUnion(marks);
    parsed.protectedRanges = union;
    parsed.updatedAtMs = Math.max(
      typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : 0,
      Date.now(),
    );
    writeJsonAtomic(manifestPath, parsed);
  } catch {
    // Keep defect-marks.v1.json durable even if session manifest cannot be parsed.
  }
}

export function readSessionDefectMarks(sessionDir: string): StructuredDefectMark[] {
  const sidecarPath = path.join(sessionDir, DEFECT_MARKS_FILENAME);
  if (!existsSync(sidecarPath)) {
    return [];
  }
  try {
    const raw = readFileSync(sidecarPath, 'utf-8');
    const parsed = JSON.parse(raw) as { marks?: unknown };
    const list = Array.isArray(parsed?.marks) ? parsed.marks : Array.isArray(parsed) ? parsed : [];
    return list
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item): StructuredDefectMark => ({
        schemaVersion: 1,
        defectId: typeof item.defectId === 'string' && item.defectId.trim()
          ? item.defectId.trim()
          : `defect-${randomUUID().slice(0, 8)}`,
        sessionId: typeof item.sessionId === 'string' ? item.sessionId : '',
        severity: normalizeDefectSeverity(item.severity),
        note: typeof item.note === 'string' ? item.note : '',
        expected: typeof item.expected === 'string' && item.expected.trim() ? item.expected.trim() : undefined,
        actual: typeof item.actual === 'string' && item.actual.trim() ? item.actual.trim() : undefined,
        markedAtMs: typeof item.markedAtMs === 'number' ? item.markedAtMs : 0,
        windowStartMs: typeof item.windowStartMs === 'number' ? item.windowStartMs : 0,
        windowEndMs: typeof item.windowEndMs === 'number' ? item.windowEndMs : 0,
        preWindowSeconds: typeof item.preWindowSeconds === 'number' ? item.preWindowSeconds : 15,
        postWindowSeconds: typeof item.postWindowSeconds === 'number' ? item.postWindowSeconds : 10,
        stepCount: typeof item.stepCount === 'number' ? item.stepCount : 0,
        createdAtMs: typeof item.createdAtMs === 'number' ? item.createdAtMs : 0,
        updatedAtMs: typeof item.updatedAtMs === 'number' ? item.updatedAtMs : 0,
        deleted: Boolean(item.deleted),
      }));
  } catch {
    return [];
  }
}

export function writeSessionDefectMarksAtomic(
  sessionDir: string,
  marks: StructuredDefectMark[],
): void {
  const sidecarPath = path.join(sessionDir, DEFECT_MARKS_FILENAME);
  writeJsonAtomic(sidecarPath, {
    schemaVersion: 1,
    kind: 'reqcase.defect-marks',
    updatedAtMs: Date.now(),
    marks,
  });
  syncSessionProtectedRanges(sessionDir, marks);
}

export function upsertDefectMarkInSession(
  sessionDir: string,
  mark: StructuredDefectMark,
): StructuredDefectMark {
  const existing = readSessionDefectMarks(sessionDir);
  const idx = existing.findIndex((entry) => entry.defectId === mark.defectId);
  if (idx >= 0) {
    existing[idx] = { ...mark, updatedAtMs: Date.now() };
  } else {
    existing.push(mark);
  }
  writeSessionDefectMarksAtomic(sessionDir, existing);
  return mark;
}

export function updateDefectMarkInSession(
  sessionDir: string,
  defectId: string,
  patch: {
    note?: string;
    expected?: string;
    actual?: string;
    severity?: DefectSeverity;
    windowStartMs?: number;
    windowEndMs?: number;
  },
): StructuredDefectMark {
  const existing = readSessionDefectMarks(sessionDir);
  const idx = existing.findIndex((entry) => entry.defectId === defectId && !entry.deleted);
  if (idx < 0) {
    throw new Error(`Defect mark not found: ${defectId}`);
  }
  const current = existing[idx]!;
  const nextStart =
    typeof patch.windowStartMs === 'number' && Number.isFinite(patch.windowStartMs)
      ? Math.max(0, Math.trunc(patch.windowStartMs))
      : current.windowStartMs;
  const nextEnd =
    typeof patch.windowEndMs === 'number' && Number.isFinite(patch.windowEndMs)
      ? Math.max(nextStart, Math.trunc(patch.windowEndMs))
      : current.windowEndMs;
  const updated: StructuredDefectMark = {
    ...current,
    note: patch.note !== undefined ? patch.note.trim() : current.note,
    expected:
      patch.expected !== undefined
        ? patch.expected.trim() || undefined
        : current.expected,
    actual:
      patch.actual !== undefined
        ? patch.actual.trim() || undefined
        : current.actual,
    severity: patch.severity ? normalizeDefectSeverity(patch.severity) : current.severity,
    windowStartMs: nextStart,
    windowEndMs: nextEnd,
    updatedAtMs: Date.now(),
  };
  existing[idx] = updated;
  writeSessionDefectMarksAtomic(sessionDir, existing);
  return updated;
}

export function deleteDefectMarkInSession(
  sessionDir: string,
  defectId: string,
): { defectId: string; deleted: boolean; protectedRanges: ProtectedRangeRecord[] } {
  const existing = readSessionDefectMarks(sessionDir);
  const idx = existing.findIndex((entry) => entry.defectId === defectId && !entry.deleted);
  if (idx < 0) {
    throw new Error(`Defect mark not found: ${defectId}`);
  }
  existing[idx] = {
    ...existing[idx]!,
    deleted: true,
    updatedAtMs: Date.now(),
  };
  writeSessionDefectMarksAtomic(sessionDir, existing);
  return {
    defectId,
    deleted: true,
    protectedRanges: recomputeProtectedRangesUnion(existing),
  };
}

/**
 * Derive active structured defect marks from sidecar plus backward-compatible
 * legacy `defect_marked` timeline events.
 */
export function listCombinedDefectMarks(
  sessionDir: string | null | undefined,
  sessionId: string,
  events: ReqCaseShadowRecorderTestSessionTimelineEvent[],
): StructuredDefectMark[] {
  const sidecarMarks = sessionDir ? readSessionDefectMarks(sessionDir) : [];
  const byId = new Map<string, StructuredDefectMark>();
  for (const mark of sidecarMarks) {
    byId.set(mark.defectId, mark);
  }

  for (const event of events) {
    if (event.eventType !== 'defect_marked') continue;
    if (byId.has(event.eventId)) continue;
    const parsed = parseLegacyDefectMessage(event.message);
    byId.set(event.eventId, {
      schemaVersion: 1,
      defectId: event.eventId,
      sessionId,
      severity: parsed.severity ?? 'major',
      note: parsed.note ?? event.message ?? '已标记缺陷',
      expected: parsed.expected,
      actual: parsed.actual,
      markedAtMs: event.occurredAtMs,
      windowStartMs: event.occurredAtMs,
      windowEndMs: event.occurredAtMs,
      preWindowSeconds: 15,
      postWindowSeconds: 10,
      stepCount: 0,
      createdAtMs: event.occurredAtMs,
      updatedAtMs: event.occurredAtMs,
      deleted: false,
    });
  }

  return Array.from(byId.values())
    .filter((mark) => !mark.deleted)
    .sort((left, right) => left.markedAtMs - right.markedAtMs);
}

/**
 * Sync timeline `defect_marked` events with structured defect mark edits/deletions
 * before evidence export so exports stay consistent with edited/deleted marks.
 */
export function mergeDefectMarksIntoEvents(
  events: ReqCaseShadowRecorderTestSessionTimelineEvent[],
  sidecarMarks: StructuredDefectMark[],
): ReqCaseShadowRecorderTestSessionTimelineEvent[] {
  if (sidecarMarks.length === 0) {
    return events;
  }
  const byId = new Map(sidecarMarks.map((mark) => [mark.defectId, mark]));
  const result: ReqCaseShadowRecorderTestSessionTimelineEvent[] = [];

  for (const event of events) {
    if (event.eventType !== 'defect_marked') {
      result.push(event);
      continue;
    }
    const mark = byId.get(event.eventId);
    if (!mark) {
      result.push(event);
      continue;
    }
    if (mark.deleted) {
      continue;
    }
    result.push({
      ...event,
      title: `缺陷标记 [${mark.severity}] ${mark.windowStartMs}-${mark.windowEndMs}`,
      message: formatDefectMessage(mark),
    });
  }

  for (const mark of sidecarMarks) {
    if (mark.deleted) continue;
    if (result.some((event) => event.eventId === mark.defectId)) continue;
    result.push({
      schemaVersion: 1,
      kind: 'reqcase.test-session-event',
      eventId: mark.defectId,
      sessionId: mark.sessionId,
      eventType: 'defect_marked',
      logCategory: 'operation',
      occurredAtMs: mark.markedAtMs,
      title: `缺陷标记 [${mark.severity}] ${mark.windowStartMs}-${mark.windowEndMs}`,
      message: formatDefectMessage(mark),
    });
  }

  return result.sort((left, right) => left.occurredAtMs - right.occurredAtMs);
}

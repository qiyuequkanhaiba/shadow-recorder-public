import { createHash } from 'node:crypto';
import {
  accessSync,
  constants,
  existsSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

import type { OperationOutcomeStatus } from '../../../types/contracts';
import type {
  ReqCaseShadowRecorderTestSessionOperationRecord,
  ReqCaseShadowRecorderTestSessionOperationUpdateInput,
} from './types';

export const HISTORICAL_OVERRIDES_FILENAME = 'operation-overrides.v1.json';
const SUPPORTED_OPERATION_SCHEMA_VERSION = 1;

export interface HistoricalOperationOverride {
  title?: string;
  resultSummary?: string;
  ignored?: boolean;
  businessAlias?: string | null;
  manualNote?: string | null;
  selectedOutcomeStatus?: OperationOutcomeStatus;
  selectedTransitionId?: string | null;
  reason?: string;
  updatedAtMs: number;
}

export interface HistoricalOperationOverridesSidecar {
  schemaVersion: 1;
  kind: 'reqcase.historical-operation-overrides';
  sessionId: string;
  updatedAtMs: number;
  checksumSha256: string;
  overrides: Record<string, HistoricalOperationOverride>;
}

function stableOverridesString(overrides: Record<string, HistoricalOperationOverride>): string {
  const orderedKeys = Object.keys(overrides).sort();
  const normalized: Record<string, HistoricalOperationOverride> = {};
  for (const key of orderedKeys) {
    normalized[key] = overrides[key];
  }
  return JSON.stringify(normalized);
}

export function computeOverridesChecksum(overrides: Record<string, HistoricalOperationOverride>): string {
  return createHash('sha256').update(stableOverridesString(overrides), 'utf8').digest('hex');
}

export function getHistoricalOperationOverridesPath(sessionDir: string): string {
  return path.join(path.resolve(sessionDir), HISTORICAL_OVERRIDES_FILENAME);
}

/**
 * Pure read-only loader: validates checksum and schema version, returning an empty map if missing or invalid.
 * Must NEVER write or mutate anything inside sessionDir.
 */
export function readHistoricalOperationOverrides(
  sessionDir: string,
): Record<string, HistoricalOperationOverride> {
  const sidecarPath = getHistoricalOperationOverridesPath(sessionDir);
  if (!existsSync(sidecarPath)) {
    return {};
  }
  try {
    const parsed = JSON.parse(readFileSync(sidecarPath, 'utf8')) as Partial<HistoricalOperationOverridesSidecar>;
    if (
      !parsed
      || parsed.schemaVersion !== 1
      || parsed.kind !== 'reqcase.historical-operation-overrides'
      || !parsed.overrides
      || typeof parsed.overrides !== 'object'
      || Array.isArray(parsed.overrides)
    ) {
      return {};
    }
    const expected = computeOverridesChecksum(parsed.overrides);
    if (parsed.checksumSha256 !== expected) {
      return {};
    }
    return parsed.overrides;
  } catch {
    return {};
  }
}

export function assertHistoricalSessionWritable(sessionDir: string): void {
  const resolved = path.resolve(sessionDir);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw new Error('operation update unavailable: historical session directory is missing.');
  }
  try {
    accessSync(resolved, constants.W_OK);
  } catch {
    throw new Error('operation update unavailable: historical session directory is not writable.');
  }

  const operationsPath = path.join(resolved, 'operations.ndjson');
  if (!existsSync(operationsPath)) {
    return;
  }

  const lines = readFileSync(operationsPath, 'utf8').split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) {
      continue;
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(line) as Record<string, unknown>;
    } catch {
      throw new Error(
        `operation update unavailable: corrupt operation line ${index + 1}; historical session is opened read-only.`,
      );
    }
    const schemaVersion = typeof parsed.schemaVersion === 'number'
      ? parsed.schemaVersion
      : SUPPORTED_OPERATION_SCHEMA_VERSION;
    if (schemaVersion > SUPPORTED_OPERATION_SCHEMA_VERSION) {
      throw new Error(
        `operation update unavailable: future schemaVersion ${schemaVersion} is opened read-only.`,
      );
    }
  }
}

export function applyOverrideToOperationRecord(
  operation: ReqCaseShadowRecorderTestSessionOperationRecord,
  override?: HistoricalOperationOverride,
): ReqCaseShadowRecorderTestSessionOperationRecord {
  if (!override) {
    return operation;
  }

  const title = override.title ?? override.businessAlias ?? operation.title;
  const resultSummary = override.resultSummary ?? operation.resultSummary;
  const ignored = override.ignored ?? operation.ignored;
  const businessAlias = override.businessAlias !== undefined ? override.businessAlias : operation.businessAlias;
  const manualNote = override.manualNote !== undefined ? override.manualNote : operation.manualNote;
  const latencyMs = operation.outcome?.latencyMs;
  const nextDisplaySummary = title === resultSummary
    ? title
    : typeof latencyMs === 'number'
      ? `${title} -> ${resultSummary}，耗时 ${latencyMs}ms`
      : `${title} -> ${resultSummary}`;

  const nextOutcome = {
    ...operation.outcome,
    ...(override.selectedOutcomeStatus ? { status: override.selectedOutcomeStatus } : {}),
    ...(override.resultSummary !== undefined ? { summary: override.resultSummary } : {}),
    ...(override.selectedTransitionId !== undefined
      ? { primaryTransitionId: override.selectedTransitionId }
      : {}),
  };

  return {
    ...operation,
    title,
    resultSummary,
    displaySummary: nextDisplaySummary,
    ignored,
    businessAlias,
    manualNote,
    outcome: nextOutcome,
    outcomeSelectionSource: override.selectedOutcomeStatus || override.selectedTransitionId !== undefined
      ? 'manual'
      : operation.outcomeSelectionSource,
    edited: true,
  };
}

export function applyHistoricalOperationOverrides(
  operations: ReqCaseShadowRecorderTestSessionOperationRecord[],
  overrides: Record<string, HistoricalOperationOverride>,
): ReqCaseShadowRecorderTestSessionOperationRecord[] {
  if (Object.keys(overrides).length === 0) {
    return operations;
  }
  return operations.map((operation) =>
    applyOverrideToOperationRecord(operation, overrides[operation.operationId]),
  );
}

export function writeHistoricalOperationOverride(
  sessionDir: string,
  sessionId: string,
  input: ReqCaseShadowRecorderTestSessionOperationUpdateInput,
  baseOperation: ReqCaseShadowRecorderTestSessionOperationRecord,
): ReqCaseShadowRecorderTestSessionOperationRecord {
  assertHistoricalSessionWritable(sessionDir);

  const existing = readHistoricalOperationOverrides(sessionDir);
  const previous = existing[input.operationId];
  const now = input.occurredAtMs ?? Date.now();
  const nextOverride: HistoricalOperationOverride = {
    ...(previous ?? {}),
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.resultSummary !== undefined ? { resultSummary: input.resultSummary } : {}),
    ...(input.ignored !== undefined ? { ignored: input.ignored } : {}),
    ...(input.businessAlias !== undefined ? { businessAlias: input.businessAlias || null } : {}),
    ...(input.note !== undefined ? { manualNote: input.note || null } : {}),
    ...(input.selectedOutcomeStatus !== undefined
      ? { selectedOutcomeStatus: input.selectedOutcomeStatus }
      : {}),
    ...(input.selectedTransitionId !== undefined
      ? { selectedTransitionId: input.selectedTransitionId || null }
      : {}),
    ...(input.reason !== undefined ? { reason: input.reason } : {}),
    updatedAtMs: now,
  };

  const nextOverrides: Record<string, HistoricalOperationOverride> = {
    ...existing,
    [input.operationId]: nextOverride,
  };

  const sidecar: HistoricalOperationOverridesSidecar = {
    schemaVersion: 1,
    kind: 'reqcase.historical-operation-overrides',
    sessionId,
    updatedAtMs: now,
    checksumSha256: computeOverridesChecksum(nextOverrides),
    overrides: nextOverrides,
  };

  const targetPath = getHistoricalOperationOverridesPath(sessionDir);
  const tempPath = `${targetPath}.${process.pid}.${now}.tmp`;
  writeFileSync(tempPath, JSON.stringify(sidecar, null, 2), 'utf8');
  renameSync(tempPath, targetPath);

  return applyOverrideToOperationRecord(baseOperation, nextOverride);
}

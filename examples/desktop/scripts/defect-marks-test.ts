import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  deleteDefectMarkInSession,
  listCombinedDefectMarks,
  mergeDefectMarksIntoEvents,
  parseLegacyDefectMessage,
  readSessionDefectMarks,
  recomputeProtectedRangesUnion,
  updateDefectMarkInSession,
  upsertDefectMarkInSession,
} from '../src-electron/modules/reqcase-shadow-recorder/defect-marks';
import type { StructuredDefectMark } from '../types/contracts';

function makeMark(overrides: Partial<StructuredDefectMark> & { defectId: string }): StructuredDefectMark {
  return {
    schemaVersion: 1,
    sessionId: 'session-x1',
    severity: 'major',
    note: '默认缺陷',
    markedAtMs: 100_000,
    windowStartMs: 90_000,
    windowEndMs: 110_000,
    preWindowSeconds: 10,
    postWindowSeconds: 10,
    stepCount: 2,
    createdAtMs: 100_000,
    updatedAtMs: 100_000,
    deleted: false,
    ...overrides,
  };
}

function run(): void {
  const tempRoot = mkdtempSync(path.join(tmpdir(), 'shadow-recorder-defect-marks-'));
  try {
    const sessionDir = path.join(tempRoot, 'session-x1');
    mkdirSync(sessionDir, { recursive: true });
    writeFileSync(
      path.join(sessionDir, 'session.json'),
      JSON.stringify({ schemaVersion: 1, sessionId: 'session-x1', protectedRanges: [] }),
      'utf-8',
    );

    // 1. Overlapping intervals union protection: mark A [1000..5000] & mark B [3000..8000].
    const markA = makeMark({
      defectId: 'defect-a',
      severity: 'critical',
      note: '支付点击卡死',
      expected: '跳转到支付成功页',
      actual: '按钮一直转圈',
      markedAtMs: 3000,
      windowStartMs: 1000,
      windowEndMs: 5000,
    });
    const markB = makeMark({
      defectId: 'defect-b',
      severity: 'blocker',
      note: '订单状态异常',
      markedAtMs: 6000,
      windowStartMs: 3000,
      windowEndMs: 8000,
    });
    const markC = makeMark({
      defectId: 'defect-c',
      severity: 'minor',
      note: '远端独立标记',
      markedAtMs: 20_000,
      windowStartMs: 18_000,
      windowEndMs: 22_000,
    });

    upsertDefectMarkInSession(sessionDir, markA);
    upsertDefectMarkInSession(sessionDir, markB);
    upsertDefectMarkInSession(sessionDir, markC);

    const initialUnion = recomputeProtectedRangesUnion(readSessionDefectMarks(sessionDir));
    assert.deepEqual(initialUnion.map((r) => [r.startMs, r.endMs]), [
      [1000, 8000],
      [18_000, 22_000],
    ]);

    // 2. Edit markA (simulating restart by re-reading from disk) & assert persistence.
    const edited = updateDefectMarkInSession(sessionDir, 'defect-a', {
      note: '支付点击 504 超时',
      severity: 'blocker',
      expected: '2 秒内返回成功',
      actual: '接口 504',
    });
    assert.equal(edited.severity, 'blocker');
    const reloaded = readSessionDefectMarks(sessionDir);
    assert.equal(reloaded.find((m) => m.defectId === 'defect-a')?.note, '支付点击 504 超时');

    // 3. Delete markA -> [3000..8000] MUST remain protected for markB (union does NOT unprotect B).
    const deleteRes = deleteDefectMarkInSession(sessionDir, 'defect-a');
    assert.equal(deleteRes.deleted, true);
    assert.deepEqual(deleteRes.protectedRanges.map((r) => [r.startMs, r.endMs]), [
      [3000, 8000],
      [18_000, 22_000],
    ]);

    const manifestAfterDelete = JSON.parse(
      readFileSync(path.join(sessionDir, 'session.json'), 'utf-8'),
    ) as { protectedRanges: Array<{ startMs: number; endMs: number }> };
    assert.deepEqual(
      manifestAfterDelete.protectedRanges.map((r) => [r.startMs, r.endMs]),
      [
        [3000, 8000],
        [18_000, 22_000],
      ],
    );

    // 4. Export sync drops deleted mark-a events & keeps edited/active marks.
    const syncedEvents = mergeDefectMarksIntoEvents(
      [
        {
          schemaVersion: 1,
          kind: 'reqcase.test-session-event',
          eventId: 'defect-a',
          sessionId: 'session-x1',
          eventType: 'defect_marked',
          logCategory: 'operation',
          occurredAtMs: 3000,
          message: 'old',
        },
        {
          schemaVersion: 1,
          kind: 'reqcase.test-session-event',
          eventId: 'defect-b',
          sessionId: 'session-x1',
          eventType: 'defect_marked',
          logCategory: 'operation',
          occurredAtMs: 6000,
          message: 'old-b',
        },
      ],
      readSessionDefectMarks(sessionDir),
    );
    assert.equal(syncedEvents.some((e) => e.eventId === 'defect-a'), false);
    assert.equal(syncedEvents.some((e) => e.eventId === 'defect-b'), true);
    assert.match(syncedEvents[0]?.title ?? '', /blocker/);

    // 5. Legacy defect_marked message parsing & combined listing fallback.
    const parsedLegacy = parseLegacyDefectMessage('按钮无响应；期望: 弹出提示；实际: 无反应；级别: critical');
    assert.equal(parsedLegacy.note, '按钮无响应');
    assert.equal(parsedLegacy.expected, '弹出提示');
    assert.equal(parsedLegacy.actual, '无反应');
    assert.equal(parsedLegacy.severity, 'critical');

    const combined = listCombinedDefectMarks(sessionDir, 'session-x1', [
      {
        schemaVersion: 1,
        kind: 'reqcase.test-session-event',
        eventId: 'legacy-evt-9',
        sessionId: 'session-x1',
        eventType: 'defect_marked',
        logCategory: 'operation',
        occurredAtMs: 50_000,
        message: '旧标记；期望: 正常',
      },
    ]);
    assert.equal(combined.length, 3);
    assert.equal(combined[2]?.defectId, 'legacy-evt-9');

    console.log('[defect-marks-test] PASS');
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

run();

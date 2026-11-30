import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { exportTestSessionEvidence } from '../src-electron/modules/reqcase-shadow-recorder/evidence-export';
import {
  indexExportedEvidence,
  indexManifestV2File,
  searchEvidenceIndex,
  verifyIndexedSessionChecksums,
} from '../src-electron/modules/reqcase-shadow-recorder/evidence-index-sqlite';
import { buildEvidenceManifestV2 } from '../src-electron/modules/reqcase-shadow-recorder/evidence-manifest';
import { readHistoricalSessionOperationsTail } from '../src-electron/modules/reqcase-shadow-recorder/historical-session-reader';
import {
  getHistoricalOperationOverridesPath,
  readHistoricalOperationOverrides,
  writeHistoricalOperationOverride,
} from '../src-electron/modules/reqcase-shadow-recorder/historical-session-writer';
import type { ReqCaseShadowRecorderTestSessionState } from '../src-electron/modules/reqcase-shadow-recorder/types';

function sha256Of(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

async function run(): Promise<void> {
  const tempRoot = mkdtempSync(path.join(tmpdir(), 'shadow-recorder-sqlite-x4-'));
  try {
    const dbPath = path.join(tempRoot, 'reports', 'evidence-index.sqlite');
    const bundleDir = path.join(tempRoot, 'bundle-v2');
    mkdirSync(path.join(bundleDir, 'video'), { recursive: true });

    const opsContent = JSON.stringify({ records: [{ operationId: 'op-1', title: '点击提交' }] });
    const csvContent = 'sequence,title\n1,点击提交\n';
    writeFileSync(path.join(bundleDir, 'operations.json'), opsContent, 'utf8');
    writeFileSync(path.join(bundleDir, 'operations.csv'), csvContent, 'utf8');
    writeFileSync(path.join(bundleDir, 'video', 'clip.mp4'), 'video-payload', 'utf8');

    const manifestV2 = buildEvidenceManifestV2({
      sessionId: 'session-sqlite-1',
      createdAtMs: 1_710_000_000_123,
      appVersion: '0.1.23',
      nativeVersion: '0.1.23',
      os: 'win32-x64',
      captureConfig: { captureBackend: 'dxgi' },
      operationsSchemaVersion: 1,
      operationsBuilderVersion: '1',
      operationsKind: 'reqcase.test-session-operations',
      operationsJsonRelativePath: 'operations.json',
      operationsCsvRelativePath: 'operations.csv',
      checksums: [
        {
          relativePath: 'operations.json',
          sizeBytes: statSync(path.join(bundleDir, 'operations.json')).size,
          sha256: sha256Of(opsContent),
        },
        {
          relativePath: 'operations.csv',
          sizeBytes: statSync(path.join(bundleDir, 'operations.csv')).size,
          sha256: sha256Of(csvContent),
        },
        {
          relativePath: 'video/clip.mp4',
          sizeBytes: statSync(path.join(bundleDir, 'video', 'clip.mp4')).size,
          sha256: sha256Of('video-payload'),
        },
      ],
    });
    const manifestPath = path.join(bundleDir, 'manifest.v2.json');
    writeFileSync(manifestPath, JSON.stringify(manifestV2, null, 2), 'utf8');

    // 1. Ingest manifest.v2.json and verify tables/index exist.
    indexManifestV2File(dbPath, manifestPath);
    const loader = createRequire(path.join(process.cwd(), '__sqlite_test_loader__.js'));
    const { DatabaseSync } = loader('node:sqlite') as {
      DatabaseSync: new (p: string) => {
        prepare(sql: string): { all(...args: unknown[]): Array<Record<string, unknown>> };
        close(): void;
      };
    };
    const rawDb = new DatabaseSync(dbPath);
    try {
      const schemaRows = rawDb
        .prepare("SELECT type, name FROM sqlite_master WHERE name IN ('evidence_sessions', 'evidence_files', 'idx_evidence_files_session_id')")
        .all();
      assert.equal(schemaRows.length, 3);
    } finally {
      rawDb.close();
    }

    // 2. Search filters (sessionId / pathContains / sha256) and upsert idempotency.
    indexManifestV2File(dbPath, manifestPath);
    const bySession = searchEvidenceIndex(dbPath, { sessionId: 'session-sqlite-1' });
    assert.equal(bySession.sessions.length, 1);
    assert.equal(bySession.files.length, 3);

    const byPath = searchEvidenceIndex(dbPath, { pathContains: 'video/' });
    assert.equal(byPath.files.length, 1);
    assert.equal(byPath.files[0]?.relativePath, 'video/clip.mp4');

    const byHash = searchEvidenceIndex(dbPath, { sha256: sha256Of(opsContent).toUpperCase() });
    assert.equal(byHash.files.length, 1);
    assert.equal(byHash.files[0]?.relativePath, 'operations.json');

    // 3. Checksum verification passes & detects tampering / missing file.
    const verifiedClean = verifyIndexedSessionChecksums(dbPath, 'session-sqlite-1', bundleDir);
    assert.equal(verifiedClean.ok, true);
    assert.equal(verifiedClean.checkedCount, 3);
    assert.deepEqual(verifiedClean.mismatches, []);
    assert.deepEqual(verifiedClean.missing, []);

    writeFileSync(path.join(bundleDir, 'operations.csv'), 'tampered', 'utf8');
    const verifiedTampered = verifyIndexedSessionChecksums(dbPath, 'session-sqlite-1', bundleDir);
    assert.equal(verifiedTampered.ok, false);
    assert.equal(verifiedTampered.mismatches[0]?.relativePath, 'operations.csv');

    rmSync(path.join(bundleDir, 'video', 'clip.mp4'));
    const verifiedMissing = verifyIndexedSessionChecksums(dbPath, 'session-sqlite-1', bundleDir);
    assert.equal(verifiedMissing.ok, false);
    assert.deepEqual(verifiedMissing.missing, ['video/clip.mp4']);

    // 4. indexExportedEvidence ingests directory exports without creating manifest.v2.json inside exportDir.
    const sourceSessionDir = path.join(tempRoot, 'source-session');
    mkdirSync(sourceSessionDir, { recursive: true });
    writeFileSync(path.join(sourceSessionDir, 'session.json'), JSON.stringify({ sessionId: 'session-export-2' }), 'utf8');
    const session: ReqCaseShadowRecorderTestSessionState = {
      schemaVersion: 1,
      kind: 'reqcase.test-session',
      sessionId: 'session-export-2',
      name: 'SQLite Export Test',
      status: 'stopped',
      startedAtMs: 1_710_000_000_000,
      updatedAtMs: 1_710_000_010_000,
      endedAtMs: 1_710_000_010_000,
      storageRootDir: tempRoot,
      sessionDir: sourceSessionDir,
      manifestPath: path.join(sourceSessionDir, 'session.json'),
      bufferWindowSeconds: 90,
      segmentDurationSeconds: 5,
      recordingProfile: 'balanced',
      encoderPreference: 'auto',
      targetCaptureMode: 'target_display',
    };
    const exportRes = await exportTestSessionEvidence(
      {
        sessionId: session.sessionId,
        targetDir: path.join(tempRoot, 'exports'),
        bundleName: 'sqlite-export-2',
      },
      {
        session,
        events: [],
        videoStreams: [],
        videoSegments: [],
      },
    );
    indexExportedEvidence(dbPath, exportRes, session);
    assert.equal(existsSync(path.join(exportRes.exportDir!, 'manifest.v2.json')), false);
    const indexedExport = searchEvidenceIndex(dbPath, { sessionId: 'session-export-2' });
    assert.equal(indexedExport.sessions.length, 1);
    assert.equal(indexedExport.files.some((file) => file.relativePath === 'operations.json'), true);

    // 5. Historical sidecar writeback + pure read overlay + futureSchema/corruptTail guards.
    const histSessionDir = path.join(tempRoot, 'reports', 'test-sessions', 'hist-writable');
    mkdirSync(histSessionDir, { recursive: true });
    const baseOp = {
      schemaVersion: 1,
      kind: 'reqcase.test-session-operation',
      operationId: 'op-hist-1',
      sessionId: 'hist-writable',
      sequence: 1,
      startedAtMs: 1_710_000_100_000,
      endedAtMs: 1_710_000_100_250,
      relativeMsFromSessionStart: 100,
      action: {
        actionId: 'act-1',
        kind: 'click',
        occurredAtMs: 1_710_000_100_000,
        endedAtMs: 1_710_000_100_100,
        target: null,
        stateBefore: null,
        coordinate: null,
        sourceEventIds: ['evt-1'],
        targetReasonCodes: [],
        confidence: {},
      },
      outcome: {
        outcomeId: 'out-1',
        status: 'confirmed',
        summary: '原结果',
        observedAtMs: 1_710_000_100_250,
        latencyMs: 250,
        primaryTransitionId: null,
        candidateTransitionIds: [],
        reasonCodes: [],
        confidence: {},
      },
      completionCandidates: [],
      transitions: [],
      evidence: [],
      title: '点击旧按钮',
      resultSummary: '原结果',
      displaySummary: '点击旧按钮 -> 原结果',
      precisionLevel: 'l3',
      outcomeSelectionSource: 'auto',
      edited: false,
      ignored: false,
      businessAlias: null,
      manualNote: null,
    };
    writeFileSync(path.join(histSessionDir, 'session.json'), JSON.stringify({ sessionId: 'hist-writable' }), 'utf8');
    writeFileSync(path.join(histSessionDir, 'operations.ndjson'), `${JSON.stringify(baseOp)}\n`, 'utf8');

    const histState: ReqCaseShadowRecorderTestSessionState = {
      ...session,
      sessionId: 'hist-writable',
      sessionDir: histSessionDir,
      manifestPath: path.join(histSessionDir, 'session.json'),
    };
    // Pure read when sidecar missing must not create sidecar.
    const initialTail = readHistoricalSessionOperationsTail(histState, undefined, 20);
    assert.equal(initialTail.items.length, 1);
    assert.equal(existsSync(getHistoricalOperationOverridesPath(histSessionDir)), false);

    const updatedOp = writeHistoricalOperationOverride(
      histSessionDir,
      'hist-writable',
      {
        sessionId: 'hist-writable',
        operationId: 'op-hist-1',
        businessAlias: '提交审批单',
        note: '人工核对已通过',
        ignored: true,
        resultSummary: '审批单已创建',
      },
      initialTail.items[0]!,
    );
    assert.equal(updatedOp.edited, true);
    assert.equal(updatedOp.title, '提交审批单');
    assert.equal(updatedOp.resultSummary, '审批单已创建');
    assert.equal(updatedOp.ignored, true);
    assert.equal(updatedOp.manualNote, '人工核对已通过');
    assert.equal(existsSync(getHistoricalOperationOverridesPath(histSessionDir)), true);

    const overlaidTail = readHistoricalSessionOperationsTail(histState, undefined, 20);
    assert.equal(overlaidTail.items[0]?.edited, true);
    assert.equal(overlaidTail.items[0]?.title, '提交审批单');
    assert.equal(overlaidTail.items[0]?.manualNote, '人工核对已通过');

    // Tampered sidecar checksum is ignored safely on read.
    const rawSidecar = JSON.parse(readFileSync(getHistoricalOperationOverridesPath(histSessionDir), 'utf8')) as {
      checksumSha256: string;
    };
    rawSidecar.checksumSha256 = '0000';
    writeFileSync(getHistoricalOperationOverridesPath(histSessionDir), JSON.stringify(rawSidecar), 'utf8');
    assert.deepEqual(readHistoricalOperationOverrides(histSessionDir), {});

    // Refuses write on futureSchema (schemaVersion > 1).
    const futureDir = path.join(tempRoot, 'reports', 'test-sessions', 'hist-future');
    mkdirSync(futureDir, { recursive: true });
    writeFileSync(
      path.join(futureDir, 'operations.ndjson'),
      `${JSON.stringify({ ...baseOp, schemaVersion: 2 })}\n`,
      'utf8',
    );
    assert.throws(
      () =>
        writeHistoricalOperationOverride(
          futureDir,
          'hist-future',
          { sessionId: 'hist-future', operationId: 'op-hist-1', note: 'blocked' },
          initialTail.items[0]!,
        ),
      /future schemaVersion 2/i,
    );

    // Refuses write on corruptTail.
    const corruptDir = path.join(tempRoot, 'reports', 'test-sessions', 'hist-corrupt');
    mkdirSync(corruptDir, { recursive: true });
    writeFileSync(path.join(corruptDir, 'operations.ndjson'), `${JSON.stringify(baseOp)}\n{corrupt-json\n`, 'utf8');
    assert.throws(
      () =>
        writeHistoricalOperationOverride(
          corruptDir,
          'hist-corrupt',
          { sessionId: 'hist-corrupt', operationId: 'op-hist-1', note: 'blocked' },
          initialTail.items[0]!,
        ),
      /corrupt operation line/i,
    );

    console.log('[evidence-index-sqlite-test] PASS');
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

void run().catch((error) => {
  console.error('[evidence-index-sqlite-test] FAIL', error);
  process.exitCode = 1;
});

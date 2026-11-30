import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import {
  buildEvidenceManifestV2,
  type EvidenceManifestChecksumEntry,
  type EvidenceManifestV2,
} from './evidence-manifest';
import type {
  ReqCaseShadowRecorderTestSessionEvidenceExportResult,
  ReqCaseShadowRecorderTestSessionState,
} from './types';

interface SqliteStatementSync {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface SqliteDatabaseSync {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatementSync;
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync: new (path: string) => SqliteDatabaseSync;
}

let cachedSqliteModule: NodeSqliteModule | null = null;

function loadNodeSqlite(): NodeSqliteModule {
  if (cachedSqliteModule) {
    return cachedSqliteModule;
  }
  const loader = createRequire(path.join(process.cwd(), '__reqcase_sqlite_loader__.js'));
  cachedSqliteModule = loader('node:sqlite') as NodeSqliteModule;
  return cachedSqliteModule;
}

function openEvidenceDatabase(dbPath: string): SqliteDatabaseSync {
  const resolved = path.resolve(dbPath);
  mkdirSync(path.dirname(resolved), { recursive: true });
  const { DatabaseSync } = loadNodeSqlite();
  const db = new DatabaseSync(resolved);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS evidence_sessions (
      session_id TEXT PRIMARY KEY,
      created_at_ms INTEGER NOT NULL,
      app_version TEXT NOT NULL,
      native_version TEXT NOT NULL,
      manifest_path TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS evidence_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      relative_path TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      FOREIGN KEY(session_id) REFERENCES evidence_sessions(session_id)
    );
    CREATE INDEX IF NOT EXISTS idx_evidence_files_session_id ON evidence_files(session_id);
  `);
  return db;
}

export interface EvidenceIndexSessionRow {
  sessionId: string;
  createdAtMs: number;
  appVersion: string;
  nativeVersion: string;
  manifestPath: string;
}

export interface EvidenceIndexFileRow {
  id: number;
  sessionId: string;
  relativePath: string;
  bytes: number;
  sha256: string;
}

export interface EvidenceIndexSearchQuery {
  sessionId?: string;
  pathContains?: string;
  sha256?: string;
  limit?: number;
}

export interface EvidenceIndexSearchResult {
  sessions: EvidenceIndexSessionRow[];
  files: Array<EvidenceIndexFileRow & { manifestPath: string; createdAtMs: number }>;
}

export interface EvidenceChecksumVerificationResult {
  sessionId: string;
  ok: boolean;
  checkedCount: number;
  mismatches: Array<{
    relativePath: string;
    expectedSha256: string;
    actualSha256: string;
  }>;
  missing: string[];
}

function sha256File(filePath: string): string {
  const content = readFileSync(filePath);
  return createHash('sha256').update(content).digest('hex');
}

function toPosixRelative(value: string): string {
  return value.replace(/\\/g, '/');
}

function collectDirectoryChecksums(rootDir: string, currentDir = rootDir): EvidenceManifestChecksumEntry[] {
  if (!existsSync(currentDir)) {
    return [];
  }
  const entries = readdirSync(currentDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const checksums: EvidenceManifestChecksumEntry[] = [];
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      checksums.push(...collectDirectoryChecksums(rootDir, fullPath));
    } else if (entry.isFile()) {
      const stats = statSync(fullPath);
      checksums.push({
        relativePath: toPosixRelative(path.relative(rootDir, fullPath)),
        sizeBytes: stats.size,
        sha256: sha256File(fullPath),
      });
    }
  }
  return checksums;
}

export function indexManifestV2(
  dbPath: string,
  manifest: EvidenceManifestV2,
  manifestPath: string,
): void {
  const db = openEvidenceDatabase(dbPath);
  try {
    const sessionId = String(manifest.session_id);
    const createdAtMs = Number.isFinite(manifest.created_at_ms)
      ? Math.trunc(manifest.created_at_ms)
      : Date.now();
    const appVersion = String(manifest.app_version || 'unknown');
    const nativeVersion = String(manifest.native_version || 'unknown');
    const normalizedManifestPath = path.resolve(manifestPath);

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`
        INSERT INTO evidence_sessions (session_id, created_at_ms, app_version, native_version, manifest_path)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(session_id) DO UPDATE SET
          created_at_ms = excluded.created_at_ms,
          app_version = excluded.app_version,
          native_version = excluded.native_version,
          manifest_path = excluded.manifest_path
      `).run(sessionId, createdAtMs, appVersion, nativeVersion, normalizedManifestPath);

      db.prepare('DELETE FROM evidence_files WHERE session_id = ?').run(sessionId);

      const insertFile = db.prepare(`
        INSERT INTO evidence_files (session_id, relative_path, bytes, sha256)
        VALUES (?, ?, ?, ?)
      `);
      for (const file of manifest.files ?? []) {
        insertFile.run(
          sessionId,
          toPosixRelative(String(file.relative_path || '')),
          Math.max(0, Math.trunc(Number(file.bytes) || 0)),
          String(file.sha256 || '').toLowerCase(),
        );
      }

      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}

export function indexManifestV2File(dbPath: string, manifestPath: string): EvidenceManifestV2 {
  const resolved = path.resolve(manifestPath);
  const raw = JSON.parse(readFileSync(resolved, 'utf8')) as EvidenceManifestV2;
  if (!raw || raw.version !== 2 || raw.session_id === undefined) {
    throw new Error(`Invalid manifest.v2.json at ${resolved}`);
  }
  indexManifestV2(dbPath, raw, resolved);
  return raw;
}

export function indexExportedEvidence(
  dbPath: string,
  result: ReqCaseShadowRecorderTestSessionEvidenceExportResult,
  session: ReqCaseShadowRecorderTestSessionState,
  versions?: { appVersion?: string; nativeVersion?: string },
): void {
  const candidateManifestV2Paths = [
    typeof result.manifestV2Path === 'string' ? result.manifestV2Path : '',
    result.exportDir ? path.join(result.exportDir, 'manifest.v2.json') : '',
  ].filter(Boolean);

  for (const candidate of candidateManifestV2Paths) {
    if (existsSync(candidate)) {
      indexManifestV2File(dbPath, candidate);
      return;
    }
  }

  let checksums: EvidenceManifestChecksumEntry[] = [];
  if (result.exportDir && existsSync(result.exportDir)) {
    checksums = collectDirectoryChecksums(result.exportDir);
  } else if (result.artifactPath && existsSync(result.artifactPath) && statSync(result.artifactPath).isFile()) {
    const stats = statSync(result.artifactPath);
    checksums = [
      {
        relativePath: path.basename(result.artifactPath),
        sizeBytes: stats.size,
        sha256: result.artifactSha256 || sha256File(result.artifactPath),
      },
    ];
  }

  const manifest = buildEvidenceManifestV2({
    sessionId: result.sessionId || session.sessionId,
    createdAtMs: result.generatedAtMs ?? Date.now(),
    appVersion: versions?.appVersion ?? 'desktop',
    nativeVersion: versions?.nativeVersion ?? 'unknown',
    os: `${process.platform}-${process.arch}`,
    captureConfig: {
      recordingProfile: session.recordingProfile,
      encoderPreference: session.encoderPreference,
      targetCaptureMode: session.targetCaptureMode,
    },
    operationsSchemaVersion: 1,
    operationsBuilderVersion: '1',
    operationsKind: 'reqcase.test-session-operations',
    operationsJsonRelativePath: result.operationsJsonRelativePath ?? 'operations.json',
    operationsCsvRelativePath: result.operationsCsvRelativePath ?? 'operations.csv',
    checksums,
  });

  const referencePath = result.manifestPath || result.eventsLogPath || result.artifactPath;
  indexManifestV2(dbPath, manifest, referencePath);
}

export function searchEvidenceIndex(
  dbPath: string,
  query: EvidenceIndexSearchQuery = {},
): EvidenceIndexSearchResult {
  const resolved = path.resolve(dbPath);
  if (!existsSync(resolved)) {
    return { sessions: [], files: [] };
  }
  const db = openEvidenceDatabase(resolved);
  try {
    const limit = Math.max(1, Math.min(500, Math.trunc(query.limit ?? 100)));
    const sessionConditions: string[] = [];
    const sessionParams: unknown[] = [];

    if (query.sessionId?.trim()) {
      sessionConditions.push('session_id = ?');
      sessionParams.push(query.sessionId.trim());
    }
    const sessionWhere = sessionConditions.length > 0 ? `WHERE ${sessionConditions.join(' AND ')}` : '';
    const sessionRows = db.prepare(`
      SELECT session_id, created_at_ms, app_version, native_version, manifest_path
      FROM evidence_sessions
      ${sessionWhere}
      ORDER BY created_at_ms DESC
      LIMIT ?
    `).all(...sessionParams, limit);

    const fileConditions: string[] = [];
    const fileParams: unknown[] = [];
    if (query.sessionId?.trim()) {
      fileConditions.push('f.session_id = ?');
      fileParams.push(query.sessionId.trim());
    }
    if (query.pathContains?.trim()) {
      fileConditions.push('f.relative_path LIKE ?');
      fileParams.push(`%${query.pathContains.trim()}%`);
    }
    if (query.sha256?.trim()) {
      fileConditions.push('LOWER(f.sha256) = ?');
      fileParams.push(query.sha256.trim().toLowerCase());
    }
    const fileWhere = fileConditions.length > 0 ? `WHERE ${fileConditions.join(' AND ')}` : '';
    const fileRows = db.prepare(`
      SELECT f.id, f.session_id, f.relative_path, f.bytes, f.sha256, s.manifest_path, s.created_at_ms
      FROM evidence_files f
      INNER JOIN evidence_sessions s ON s.session_id = f.session_id
      ${fileWhere}
      ORDER BY s.created_at_ms DESC, f.id ASC
      LIMIT ?
    `).all(...fileParams, limit);

    return {
      sessions: sessionRows.map((row) => ({
        sessionId: String(row.session_id),
        createdAtMs: Number(row.created_at_ms),
        appVersion: String(row.app_version),
        nativeVersion: String(row.native_version),
        manifestPath: String(row.manifest_path),
      })),
      files: fileRows.map((row) => ({
        id: Number(row.id),
        sessionId: String(row.session_id),
        relativePath: String(row.relative_path),
        bytes: Number(row.bytes),
        sha256: String(row.sha256),
        manifestPath: String(row.manifest_path),
        createdAtMs: Number(row.created_at_ms),
      })),
    };
  } finally {
    db.close();
  }
}

export function verifyIndexedSessionChecksums(
  dbPath: string,
  sessionId: string,
  baseDir: string,
): EvidenceChecksumVerificationResult {
  const { files } = searchEvidenceIndex(dbPath, { sessionId, limit: 500 });
  const mismatches: EvidenceChecksumVerificationResult['mismatches'] = [];
  const missing: string[] = [];
  const resolvedBase = path.resolve(baseDir);

  for (const file of files) {
    const candidatePath = path.resolve(resolvedBase, file.relativePath);
    if (!candidatePath.startsWith(resolvedBase) || !existsSync(candidatePath) || !statSync(candidatePath).isFile()) {
      missing.push(file.relativePath);
      continue;
    }
    const actualSha256 = sha256File(candidatePath).toLowerCase();
    if (actualSha256 !== file.sha256.toLowerCase()) {
      mismatches.push({
        relativePath: file.relativePath,
        expectedSha256: file.sha256,
        actualSha256,
      });
    }
  }

  return {
    sessionId,
    ok: files.length > 0 && mismatches.length === 0 && missing.length === 0,
    checkedCount: files.length,
    mismatches,
    missing,
  };
}

import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  assertPrintableHtmlReport,
  exportShadowRecorderReport,
} from '../src-electron/modules/reqcase-shadow-recorder/report-export';
import type {
  ReqCaseShadowRecorderService as ReqCaseShadowRecorderServiceType,
} from '../src-electron/modules/reqcase-shadow-recorder/service';
import type {
  ReqCaseShadowRecorderStep,
} from '../src-electron/modules/reqcase-shadow-recorder/types';

function buildStep(): ReqCaseShadowRecorderStep {
  return {
    id: 'session-step-1',
    timestampMs: 1_735_689_600_000,
    action: 'click',
    x: 20,
    y: 30,
    windowLeft: 0,
    windowTop: 0,
    windowRight: 100,
    windowBottom: 100,
    processName: 'demo.exe',
    windowTitle: 'Session report',
    imageWebpBase64: '',
  };
}

async function run(): Promise<void> {
  const tempRoot = mkdtempSync(path.join(tmpdir(), 'shadow-recorder-pdf-export-contract-'));
  try {
    // 1. Printable HTML validator accepts real HTML and rejects ZIP / missing / non-HTML files.
    const evidenceDir = path.join(tempRoot, 'evidence-session');
    const report = await exportShadowRecorderReport(
      { targetDir: evidenceDir, title: 'session-pdf', generatedAtMs: 1_735_689_600_000 },
      [buildStep()],
    );
    assert.equal(path.extname(report.htmlPath), '.html');
    assert.equal(existsSync(report.htmlPath), true);
    const html = readFileSync(report.htmlPath, 'utf8');
    assert.match(html, /<!DOCTYPE html>/i);
    assert.match(html, /Session report/);
    assert.equal(report.htmlPath.startsWith(path.resolve(evidenceDir)), true);
    await assertPrintableHtmlReport(report.htmlPath);

    const zipPath = path.join(tempRoot, 'evidence-session.zip');
    writeFileSync(zipPath, 'PK\x03\x04dummy-zip', 'utf8');
    assert.notEqual(report.htmlPath, zipPath, 'PDF must never load or overwrite the evidence zip');
    await assert.rejects(() => assertPrintableHtmlReport(zipPath), /HTML report/i);

    const missingHtmlPath = path.join(tempRoot, 'missing-report.html');
    await assert.rejects(() => assertPrintableHtmlReport(missingHtmlPath), /unavailable/i);

    const fakeHtmlPath = path.join(tempRoot, 'not-html.html');
    writeFileSync(fakeHtmlPath, 'plain text payload', 'utf8');
    await assert.rejects(() => assertPrintableHtmlReport(fakeHtmlPath), /not valid HTML/i);

    // 2. Service-level "record B, export A" session isolation and nonexistent sessionId rejection.
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === 'electron') {
          return { url: 'mock:electron', shortCircuit: true };
        }
        return nextResolve(specifier, context);
      },
      load(url, context, nextLoad) {
        if (url === 'mock:electron') {
          return {
            format: 'module',
            shortCircuit: true,
            source: `
              export const app = { getPath: () => ${JSON.stringify(tempRoot)} };
              export class Notification { show() {} }
            `,
          };
        }
        return nextLoad(url, context);
      },
    });

    const { ReqCaseShadowRecorderService } = await import(
      '../src-electron/modules/reqcase-shadow-recorder/service'
    );
    type FakeServiceHandle = Pick<
      ReqCaseShadowRecorderServiceType,
      'exportReport' | 'exportPrintableSessionReport'
    > & {
      listSessions: () => Array<{ sessionId: string; status: string }>;
      getActiveSession: () => { sessionId: string; status: string } | null;
      getSessionEvents: (sessionId: string) => unknown[];
      resolveEvidenceExportDir: (targetDir: string) => string;
      resolveSafeReportDir: (targetDir: string) => string;
      exportSessionEvidence: (input: {
        sessionId?: string;
        targetDir: string;
        bundleName?: string;
        outputMode?: 'directory' | 'zip';
      }) => Promise<{
        sessionId: string;
        outputMode: 'directory' | 'zip';
        bundleRootName: string;
        artifactPath: string;
        exportDir?: string;
        zipPath?: string;
        manifestPath?: string;
        summaryHtmlPath?: string;
        generatedAtMs: number;
        eventCount: number;
        stepEventCount: number;
        videoStreamCount: number;
        videoSegmentCount: number;
        playableVideoSegmentCount: number;
        copiedFileCount: number;
        copiedBytes: number;
      }>;
      getBuffer: () => ReqCaseShadowRecorderStep[];
    };

    const fakeService = Object.create(
      ReqCaseShadowRecorderService.prototype,
    ) as FakeServiceHandle;

    const exportedSessionIds: string[] = [];
    const sessionA = { sessionId: 'session-A', status: 'stopped' };
    const sessionB = { sessionId: 'session-B', status: 'active' };

    fakeService.listSessions = () => [sessionA, sessionB];
    fakeService.getActiveSession = () => sessionB;
    fakeService.getBuffer = () => [buildStep()];
    fakeService.resolveEvidenceExportDir = (targetDir: string) => path.resolve(targetDir);
    fakeService.resolveSafeReportDir = (targetDir: string) => path.resolve(targetDir);
    fakeService.getSessionEvents = (sessionId: string) => [
      {
        eventId: `evt-${sessionId}`,
        stepId: `step-${sessionId}`,
        eventType: 'step_captured',
        occurredAtMs: 1_735_689_600_500,
        action: 'click',
        x: 10,
        y: 20,
        windowLeft: 0,
        windowTop: 0,
        windowRight: 100,
        windowBottom: 100,
        processName: 'demo.exe',
        windowTitle: `Window for ${sessionId}`,
      },
    ];
    fakeService.exportSessionEvidence = async (input: {
      sessionId?: string;
      targetDir: string;
      bundleName?: string;
      outputMode?: 'directory' | 'zip';
    }) => {
      const sid = input.sessionId ?? '';
      exportedSessionIds.push(sid);
      const outDir = path.join(input.targetDir, `${sid}-${input.outputMode ?? 'zip'}`);
      mkdirSync(outDir, { recursive: true });
      const htmlSummary = path.join(outDir, 'summary.html');
      writeFileSync(htmlSummary, `<!doctype html><html><body>${sid}</body></html>`, 'utf8');
      const zipArtifact = path.join(input.targetDir, `${sid}.zip`);
      if (input.outputMode === 'zip') {
        writeFileSync(zipArtifact, 'zip', 'utf8');
      }
      return {
        sessionId: sid,
        outputMode: input.outputMode ?? 'zip',
        bundleRootName: sid,
        artifactPath: input.outputMode === 'directory' ? outDir : zipArtifact,
        exportDir: input.outputMode === 'directory' ? outDir : undefined,
        zipPath: input.outputMode === 'zip' ? zipArtifact : undefined,
        manifestPath: path.join(outDir, 'manifest.json'),
        summaryHtmlPath: htmlSummary,
        generatedAtMs: 1_735_689_601_000,
        eventCount: 1,
        stepEventCount: 1,
        videoStreamCount: 1,
        videoSegmentCount: 1,
        playableVideoSegmentCount: 1,
        copiedFileCount: 1,
        copiedBytes: 64,
      };
    };

    const reportExportA = await fakeService.exportReport({
      sessionId: 'session-A',
      targetDir: path.join(tempRoot, 'exports'),
      title: 'isolation-zip',
    });
    assert.equal(reportExportA.sessionId, 'session-A');
    assert.equal(exportedSessionIds.at(-1), 'session-A');

    const printableA = await fakeService.exportPrintableSessionReport({
      sessionId: 'session-A',
      targetDir: path.join(tempRoot, 'pdf-exports'),
      title: 'isolation-pdf',
    });
    assert.equal(printableA.sessionId, 'session-A');
    assert.equal(exportedSessionIds.at(-1), 'session-A');
    assert.equal(path.extname(printableA.htmlPath), '.html');
    await assertPrintableHtmlReport(printableA.htmlPath);
    assert.match(readFileSync(printableA.htmlPath, 'utf8'), /Window for session-A/);

    await assert.rejects(
      () =>
        fakeService.exportReport({
          sessionId: 'session-nonexistent',
          targetDir: path.join(tempRoot, 'exports'),
        }),
      /Requested export session was not found: session-nonexistent/,
    );
    await assert.rejects(
      () =>
        fakeService.exportPrintableSessionReport({
          sessionId: 'session-nonexistent',
          targetDir: path.join(tempRoot, 'pdf-exports'),
        }),
      /Requested export session was not found: session-nonexistent/,
    );

    console.log('[pdf-export-contract-test] PASS');
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

void run().catch((error) => {
  console.error('[pdf-export-contract-test] FAIL', error);
  process.exitCode = 1;
});

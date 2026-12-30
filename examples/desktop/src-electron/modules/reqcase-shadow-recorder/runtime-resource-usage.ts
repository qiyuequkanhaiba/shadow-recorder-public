import { execFile } from 'node:child_process';
import { cpus } from 'node:os';

import type { ReqCaseShadowRecorderResourceUsage } from './types';

type FfmpegSampleSummary = {
  count: number;
  workingSetBytes: number;
};

type AppMetricLike = {
  pid: number;
  cpu?: { percentCPUUsage?: number };
  memory?: { workingSetSize?: number };
};

const SAMPLE_INTERVAL_MS = 15_000;
const COMMAND_TIMEOUT_MS = 1000;

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function getElectronAppMetrics(): AppMetricLike[] | null {
  try {
    // Lazy require avoids crashing pure Node unit tests that import this module outside Electron.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { app?: { getAppMetrics?: () => AppMetricLike[] } };
    if (typeof electron?.app?.getAppMetrics === 'function') {
      return electron.app.getAppMetrics();
    }
  } catch {
    // ignore outside Electron runtime
  }
  return null;
}

function parseTasklistMemoryBytes(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  const kb = Number.parseInt(digits, 10);
  return Number.isFinite(kb) && kb > 0 ? kb * 1024 : 0;
}

function parseTasklistCsvRow(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === ',' && !inQuotes) {
      fields.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  fields.push(current);
  return fields;
}

function collectFfmpegSampleWin32(): Promise<FfmpegSampleSummary> {
  return new Promise((resolve) => {
    execFile(
      'tasklist.exe',
      ['/FI', 'IMAGENAME eq ffmpeg.exe', '/FO', 'CSV', '/NH'],
      {
        timeout: COMMAND_TIMEOUT_MS,
        windowsHide: true,
        maxBuffer: 256 * 1024,
      },
      (error, stdout) => {
        if (error || !stdout) {
          resolve({ count: 0, workingSetBytes: 0 });
          return;
        }
        let count = 0;
        let workingSetBytes = 0;
        for (const rawLine of stdout.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line || !line.startsWith('"')) {
            continue;
          }
          const cols = parseTasklistCsvRow(line);
          if (cols.length >= 5 && cols[0].toLowerCase() === 'ffmpeg.exe') {
            count += 1;
            workingSetBytes += parseTasklistMemoryBytes(cols[4]);
          }
        }
        resolve({ count, workingSetBytes });
      },
    );
  });
}

export class RecorderResourceUsageMonitor {
  private readonly logicalCpuCount = Math.max(1, cpus().length);
  private lastSnapshot: ReqCaseShadowRecorderResourceUsage | null = null;
  private lastSampleRequestedAtMs = 0;
  private pendingSnapshot: Promise<ReqCaseShadowRecorderResourceUsage | null> | null = null;
  private lastCapturedAtMs = 0;

  public async getSnapshot(recording: boolean): Promise<ReqCaseShadowRecorderResourceUsage | null> {
    if (!recording) {
      this.lastSnapshot = null;
      this.lastSampleRequestedAtMs = 0;
      this.lastCapturedAtMs = 0;
      return null;
    }

    const now = Date.now();
    if (
      this.lastSnapshot
      && now - this.lastSampleRequestedAtMs < SAMPLE_INTERVAL_MS
    ) {
      return this.lastSnapshot;
    }

    if (this.pendingSnapshot) {
      return this.pendingSnapshot;
    }

    this.pendingSnapshot = this.collectSnapshot().finally(() => {
      this.pendingSnapshot = null;
    });
    return this.pendingSnapshot;
  }

  private async collectSnapshot(): Promise<ReqCaseShadowRecorderResourceUsage | null> {
    const now = Date.now();
    this.lastSampleRequestedAtMs = now;

    const appMetrics = getElectronAppMetrics();
    let rootCpuPercent = 0;
    let rootWorkingSetBytes = 0;
    if (appMetrics && appMetrics.length > 0) {
      let totalCpu = 0;
      for (const proc of appMetrics) {
        const cpu = Number(proc.cpu?.percentCPUUsage);
        if (Number.isFinite(cpu) && cpu > 0) {
          totalCpu += cpu;
        }
        const wsKb = Number(proc.memory?.workingSetSize);
        if (Number.isFinite(wsKb) && wsKb > 0) {
          rootWorkingSetBytes += wsKb * 1024;
        }
      }
      rootCpuPercent = round(totalCpu / this.logicalCpuCount);
    } else {
      rootWorkingSetBytes = process.memoryUsage().rss;
    }

    const ffmpeg = process.platform === 'win32'
      ? await collectFfmpegSampleWin32()
      : { count: 0, workingSetBytes: 0 };

    const rootWorkingSetMb = round(rootWorkingSetBytes / (1024 * 1024));
    const ffmpegWorkingSetMb = round(ffmpeg.workingSetBytes / (1024 * 1024));
    const sampleWindowMs = this.lastCapturedAtMs > 0 ? Math.max(0, now - this.lastCapturedAtMs) : 0;
    this.lastCapturedAtMs = now;

    const snapshot: ReqCaseShadowRecorderResourceUsage = {
      capturedAtMs: now,
      sampleWindowMs,
      rootCpuPercent: Math.max(0, rootCpuPercent),
      ffmpegCpuPercent: 0,
      totalCpuPercent: Math.max(0, rootCpuPercent),
      rootWorkingSetMb,
      ffmpegWorkingSetMb,
      totalWorkingSetMb: round(rootWorkingSetMb + ffmpegWorkingSetMb),
      ffmpegProcessCount: ffmpeg.count,
    };

    this.lastSnapshot = snapshot;
    return snapshot;
  }
}

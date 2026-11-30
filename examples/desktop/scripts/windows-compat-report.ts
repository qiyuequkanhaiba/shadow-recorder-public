import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type CaptureModeArg = 'Auto' | 'DXGI' | 'WGC';
type CompatResultArg = 'PASS' | 'FAIL' | 'Not yet validated';

interface ParsedArgs {
  backend: CaptureModeArg;
  result: CompatResultArg;
  gpu: string;
  encoder: string;
  notes: string;
  evidenceDate: string;
  json: boolean;
  dryRun: boolean;
}

function parseArgs(argv: string[]): ParsedArgs {
  const map = new Map<string, string>();
  let json = false;
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] ?? '';
    if (token === '--json') {
      json = true;
      continue;
    }
    if (token === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (token.startsWith('--') && i + 1 < argv.length) {
      map.set(token.slice(2), argv[i + 1] ?? '');
      i += 1;
    }
  }

  const rawBackend = (map.get('backend') ?? 'auto').toLowerCase();
  const backend: CaptureModeArg =
    rawBackend === 'dxgi' ? 'DXGI' : rawBackend === 'wgc' ? 'WGC' : 'Auto';

  const rawResult = (map.get('result') ?? '').toLowerCase();
  const result: CompatResultArg =
    rawResult === 'pass'
      ? 'PASS'
      : rawResult === 'fail'
        ? 'FAIL'
        : 'Not yet validated';

  return {
    backend,
    result,
    gpu: map.get('gpu') ?? (process.platform === 'win32' ? 'Detect via WMI/dxdiag' : 'Non-Windows host (preview)'),
    encoder: map.get('encoder') ?? 'auto',
    notes: map.get('notes') ?? '',
    evidenceDate: map.get('date') ?? new Date().toISOString().slice(0, 10),
    json,
    dryRun,
  };
}

function detectWindowsVersion(): string {
  if (process.platform !== 'win32') {
    return `${process.platform} ${os.release()} (not Windows 11 host)`;
  }
  const probe = spawnSync('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_OperatingSystem).Caption + " (" + [Environment]::OSVersion.Version.ToString() + ")"'], {
    encoding: 'utf8',
    timeout: 4000,
  });
  const text = probe.stdout?.trim();
  return text || `Windows ${os.release()}`;
}

function detectFfmpeg(): { available: boolean; version?: string; source: string } {
  const bundled = path.resolve(__dirname, '../resources/ffmpeg/win32-x64/ffmpeg.exe');
  const candidate = existsSync(bundled) ? bundled : 'ffmpeg';
  const probe = spawnSync(candidate, ['-version'], { encoding: 'utf8', timeout: 3000 });
  if (probe.status === 0 && probe.stdout) {
    return {
      available: true,
      version: probe.stdout.split(/\r?\n/)[0]?.trim(),
      source: existsSync(bundled) ? 'bundled' : 'PATH',
    };
  }
  return { available: false, source: 'missing' };
}

function formatMatrixRow(input: {
  windowsVersion: string;
  arch: string;
  captureMode: CaptureModeArg;
  gpu: string;
  encoder: string;
  result: CompatResultArg;
  evidenceDate: string;
}): string {
  return `| ${input.windowsVersion} | ${input.arch} | \`${input.captureMode}\` | ${input.gpu} | ${input.encoder} | ${input.result} | ${input.evidenceDate} |`;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const windowsVersion = detectWindowsVersion();
  const arch = os.arch();
  const ffmpeg = detectFfmpeg();
  const isWindowsHost = process.platform === 'win32';
  const rowResult: CompatResultArg = isWindowsHost ? args.result : 'Not yet validated';
  const evidenceDate = rowResult === 'Not yet validated' ? 'Not yet validated' : args.evidenceDate;

  const row = formatMatrixRow({
    windowsVersion,
    arch,
    captureMode: args.backend,
    gpu: args.gpu,
    encoder: args.encoder,
    result: rowResult,
    evidenceDate,
  });

  const payload = {
    hostPlatform: process.platform,
    hostRelease: os.release(),
    arch,
    nodeVersion: process.version,
    ffmpeg,
    windowsVersion,
    captureMode: args.backend,
    result: rowResult,
    dryRun: args.dryRun,
    notes: args.notes,
    markdownHeader:
      '| Windows version | Architecture | Capture mode | GPU/driver family | Encoder selected | Result | Evidence date |',
    markdownRow: row,
  };

  if (args.json) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  console.log('# Windows Compatibility Report Row (matches docs/compatibility-matrix.md)');
  console.log('');
  console.log(payload.markdownHeader);
  console.log('| --- | --- | --- | --- | --- | --- | --- |');
  console.log(payload.markdownRow);
  console.log('');
  console.log(
    `[env] host=${process.platform}/${arch} node=${process.version} ffmpeg=${ffmpeg.available ? ffmpeg.source : 'missing'}`,
  );
  if (!isWindowsHost) {
    console.log(
      '[note] Physical Windows 11 hardware validation required before marking docs/compatibility-matrix.md rows PASS.',
    );
  }
}

main();

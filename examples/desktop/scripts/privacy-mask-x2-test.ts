import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';

import { buildScreenshotPrivacyPayload } from '../src-electron/screenshot-capture';
import { RecorderConfigSchema } from '../src-electron/modules/reqcase-shadow-recorder/ipc-validators';

async function run(): Promise<void> {
  // 1. Screenshot privacy payload preserves negative secondary-monitor coordinates & skips enabled=false.
  const payload = buildScreenshotPrivacyPayload({
    privacyEnabled: true,
    maskRegions: [
      { x: -1600, y: -120, width: 300, height: 150, enabled: true, displayId: 'display-left' },
      { x: 100, y: 200, width: 80, height: 60, enabled: false, displayId: 'display-main' },
      { x: 50, y: 50, width: 0, height: 40, enabled: true },
    ],
  });
  assert.equal(payload.privacyEnabled, true);
  assert.deepEqual(payload.masks, [
    { x: -1600, y: -120, width: 300, height: 150, enabled: true, displayId: 'display-left' },
  ]);

  // 2. IPC validator accepts negative mask coordinates, enabled flag, displayId, and coordinateSpace.
  const parsed = RecorderConfigSchema.parse({
    maskRegions: [
      {
        x: -1920,
        y: -50,
        width: 400,
        height: 200,
        label: '左侧副屏密钥窗',
        enabled: false,
        displayId: 'left-1',
        coordinateSpace: 'virtual_desktop',
        dpiScale: 1.25,
      },
    ],
  });
  assert.equal(parsed.maskRegions?.[0]?.x, -1920);
  assert.equal(parsed.maskRegions?.[0]?.y, -50);
  assert.equal(parsed.maskRegions?.[0]?.enabled, false);
  assert.equal(parsed.maskRegions?.[0]?.displayId, 'left-1');

  // 3. Settings sanitization preserves signed integers, enabled=false, and displayId.
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'electron') return { url: 'mock:electron-x2', shortCircuit: true };
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === 'mock:electron-x2') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `export const app = { getPath: () => ${JSON.stringify(tmpdir())} };`,
        };
      }
      return nextLoad(url, context);
    },
  });
  const { sanitizeMaskRegions } = await import(
    '../src-electron/modules/reqcase-shadow-recorder/settings-store'
  );
  const sanitized = sanitizeMaskRegions([
    { x: -1200.6, y: -40.2, width: 250, height: 120, label: '  副屏 ', enabled: false, displayId: 'd-2' },
    { x: 10, y: 20, width: 100, height: 50, label: '主屏' },
  ]);
  assert.deepEqual(sanitized, [
    { x: -1200, y: -40, width: 250, height: 120, label: '副屏', enabled: false, displayId: 'd-2' },
    { x: 10, y: 20, width: 100, height: 50, label: '主屏', enabled: true },
  ]);

  console.log('[privacy-mask-x2-test] PASS');
}

void run().catch((error) => {
  console.error('[privacy-mask-x2-test] FAIL', error);
  process.exitCode = 1;
});

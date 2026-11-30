import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  BrowserWindow,
  Notification as ElectronNotification,
  app,
  clipboard,
  desktopCapturer,
  dialog,
  nativeImage,
  screen,
  shell,
  type WebContents,
} from 'electron';

import { captureScreenshot, windowBoundsAtPoint } from './native-binding';
import { allowExactDataUrl, allowExactFile } from './trusted-entries';
import { fileUrlForPath } from './trusted-sender';
import { installEntryNavigationGuard } from './window-guards';
import {
  annotationFrameOnDisplay,
  buildScreenshotPrivacyPayload,
  chooseAnnotationDisplay,
  localDipSegmentOnDisplay,
  normalizeScreenshotDelaySeconds,
  parseSelectionRect,
  physicalPointOnDisplay,
  physicalRectFromDipCorners,
  physicalRectInsideDisplay,
  physicalSelectionOnDisplay,
  planAreaOverlayWindows,
  selectionSegmentsByDisplay,
  shouldHideScreenshotUiFromCapture,
  trimScreenshotHistory,
  type AreaOverlayPlan,
  type DisplayGeometry,
  type ScreenshotRect,
} from './screenshot-capture';
import {
  createCountdownHtml,
  createPinHtml,
  createScreenshotOverlayHtml,
} from './screenshot-overlay-html';

type PrivacyConfig = {
  privacyEnabled?: boolean;
  maskRegions?: Array<{ x: number; y: number; width: number; height: number; enabled?: boolean; displayId?: string }>;
  screenshotDelaySeconds?: number;
  hideScreenshotUiFromCapture?: boolean;
};

type HistoryItem = {
  id: string;
  fileName: string;
  createdAtMs: number;
  width: number;
  height: number;
};

type FrozenShot = {
  png: Buffer;
  dip: ScreenshotRect;
};

type AreaOverlay = {
  window: BrowserWindow;
  displayId: number;
  scaleFactor: number;
  release: () => void;
};

export type PickedPrivacyMaskRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
  displayId?: string;
  coordinateSpace: 'virtual_desktop';
  dpiScale?: number;
};

let overlays: AreaOverlay[] = [];
let activeOverlay: BrowserWindow | null = null;
let frozen: FrozenShot | null = null;
let pendingMaskPicker: ((region: PickedPrivacyMaskRegion | null) => void) | null = null;
let areaDrag: {
  senderId: number;
  displayId: number;
  start: { x: number; y: number };
  physical: ScreenshotRect | null;
} | null = null;
let readPrivacy: () => PrivacyConfig | undefined = () => undefined;
let readIsRecording: () => boolean = () => false;

export function bindScreenshotRecordingState(isRecording: () => boolean): void {
  readIsRecording = isRecording;
}

function hideScreenshotUiFromCaptureEnabled(): boolean {
  return readPrivacy()?.hideScreenshotUiFromCapture !== false;
}
let captureInFlight = false;
let delayCancelled = false;
const pins = new Map<string, BrowserWindow>();

function notify(title: string, body: string): void {
  if (!ElectronNotification.isSupported()) {
    return;
  }
  new ElectronNotification({ title, body }).show();
}

function privacyPayload(config: PrivacyConfig | undefined) {
  return buildScreenshotPrivacyPayload(config);
}

export async function listVisibleWindowsForExclusion(): Promise<
  Array<{ id: string; windowTitle: string; displayId?: string }>
> {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['window'],
      fetchWindowIcons: false,
      thumbnailSize: { width: 0, height: 0 },
    });
    return sources
      .map((source) => ({
        id: source.id,
        windowTitle: (source.name ?? '').trim(),
        displayId: source.display_id || undefined,
      }))
      .filter((entry) => entry.windowTitle.length > 0 && entry.windowTitle !== '影子录制器');
  } catch {
    return [];
  }
}

function annotationWindow(): BrowserWindow | null {
  if (activeOverlay && !activeOverlay.isDestroyed()) {
    return activeOverlay;
  }
  const alive = overlays.filter((entry) => !entry.window.isDestroyed());
  return alive.length === 1 ? alive[0].window : null;
}

function closeOverlay(): void {
  frozen = null;
  activeOverlay = null;
  areaDrag = null;
  if (pendingMaskPicker) {
    const resolve = pendingMaskPicker;
    pendingMaskPicker = null;
    resolve(null);
  }
  const current = overlays;
  overlays = [];
  for (const entry of current) {
    if (!entry.window.isDestroyed()) {
      entry.window.close();
    }
  }
}

function overlayForSender(sender?: WebContents): AreaOverlay | null {
  const alive = overlays.filter((entry) => !entry.window.isDestroyed());
  if (sender && !sender.isDestroyed()) {
    return alive.find((entry) => entry.window.webContents.id === sender.id) ?? null;
  }
  return alive.length === 1 ? alive[0] : null;
}

function logAreaOverlayDiagnostics(windows: BrowserWindow[], requested: ScreenshotRect[]): void {
  const displays = screen.getAllDisplays().map((display) => ({
    id: display.id,
    bounds: display.bounds,
    workArea: display.workArea,
    scaleFactor: display.scaleFactor,
  }));
  const actual = windows
    .filter((window) => !window.isDestroyed())
    .map((window) => ({
      bounds: window.getBounds(),
      contentBounds: window.getContentBounds(),
    }));
  console.log('[screenshot-overlay] diagnostics', JSON.stringify({
    displays,
    requested,
    actual,
  }));
}

function bindTrustedDataDocument(window: BrowserWindow, html: string): { entryUrl: string; release: () => void } {
  const entryUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  installEntryNavigationGuard(window, () => entryUrl);
  return { entryUrl, release: allowExactDataUrl(entryUrl) };
}

function showExcludedFromCapture(win: BrowserWindow): void {
  if (win.isDestroyed()) {
    return;
  }
  win.setContentProtection(
    shouldHideScreenshotUiFromCapture(readIsRecording(), hideScreenshotUiFromCaptureEnabled()),
  );
  win.show();
}

function createAreaOverlay(plan: AreaOverlayPlan): AreaOverlay {
  const window = new BrowserWindow({
    x: plan.bounds.x,
    y: plan.bounds.y,
    width: plan.bounds.width,
    height: plan.bounds.height,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    enableLargerThanScreen: true,
    webPreferences: {
      preload: path.resolve(__dirname, './preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  window.setBounds(plan.bounds);
  window.setAlwaysOnTop(true, 'screen-saver');
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  const entry: AreaOverlay = {
    window,
    displayId: plan.displayId,
    scaleFactor: plan.scaleFactor,
    release: () => {},
  };
  const senderId = window.webContents.id;
  window.on('closed', () => {
    entry.release();
    overlays = overlays.filter((item) => item.window !== window);
    if (activeOverlay === window) {
      activeOverlay = null;
      frozen = null;
    }
    if (areaDrag?.senderId === senderId) {
      areaDrag = null;
    }
    if (overlays.length === 0 && pendingMaskPicker) {
      const resolve = pendingMaskPicker;
      pendingMaskPicker = null;
      resolve(null);
    }
  });
  const trustedOverlay = bindTrustedDataDocument(
    window,
    `${createScreenshotOverlayHtml()}<!--${randomUUID()}-->`,
  );
  entry.release = trustedOverlay.release;
  void window.loadURL(trustedOverlay.entryUrl);
  return entry;
}

function openAreaOverlays(): { entries: AreaOverlay[]; requested: ScreenshotRect[] } {
  closeOverlay();
  const plans = planAreaOverlayWindows(screen.getAllDisplays().map((display) => ({
    id: display.id,
    bounds: {
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
    },
    scaleFactor: display.scaleFactor,
  })));
  const entries = plans.map((plan) => createAreaOverlay(plan));
  overlays = entries;
  for (const entry of entries) {
    showExcludedFromCapture(entry.window);
  }
  return {
    entries,
    requested: plans.map((plan) => plan.bounds),
  };
}

function hideAreaOverlays(): void {
  for (const entry of overlays) {
    if (!entry.window.isDestroyed()) {
      entry.window.hide();
    }
  }
}

function closeOtherOverlays(keep: BrowserWindow): void {
  for (const entry of [...overlays]) {
    if (entry.window !== keep && !entry.window.isDestroyed()) {
      entry.window.close();
    }
  }
}

async function runCountdown(seconds: 0 | 3 | 5): Promise<boolean> {
  if (seconds === 0) {
    return true;
  }
  delayCancelled = false;
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const width = 140;
  const height = 140;
  const win = new BrowserWindow({
    x: Math.round(display.bounds.x + (display.bounds.width - width) / 2),
    y: Math.round(display.bounds.y + (display.bounds.height - height) / 2),
    width,
    height,
    frame: false,
    transparent: true,
    focusable: true,
    skipTaskbar: true,
    resizable: false,
    alwaysOnTop: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.resolve(__dirname, './preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  const trustedCountdown = bindTrustedDataDocument(win, createCountdownHtml());
  try {
    await win.loadURL(trustedCountdown.entryUrl);
    showExcludedFromCapture(win);
    win.focus();
    for (let remaining = seconds; remaining > 0; remaining -= 1) {
      if (win.isDestroyed() || delayCancelled) {
        return false;
      }
      await win.webContents.executeJavaScript(
        `document.getElementById('n').textContent = ${remaining}`,
        true,
      );
      const started = Date.now();
      while (Date.now() - started < 1000) {
        if (delayCancelled || win.isDestroyed()) {
          return false;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    return !delayCancelled;
  } finally {
    trustedCountdown.release();
    if (!win.isDestroyed()) {
      win.close();
    }
  }
}

function historyDirectory(): string {
  return path.join(app.getPath('userData'), 'screenshot-history');
}

function readHistory(): HistoryItem[] {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path.join(historyDirectory(), 'index.json'), 'utf8'));
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is HistoryItem => {
      if (!item || typeof item !== 'object') {
        return false;
      }
      const record = item as HistoryItem;
      return typeof record.id === 'string' && typeof record.fileName === 'string';
    });
  } catch {
    return [];
  }
}

function rememberScreenshot(png: Buffer): void {
  try {
    const size = nativeImage.createFromBuffer(png).getSize();
    const directory = historyDirectory();
    mkdirSync(directory, { recursive: true });
    const item: HistoryItem = {
      id: `shot-${Date.now()}`,
      fileName: '',
      createdAtMs: Date.now(),
      width: size.width,
      height: size.height,
    };
    item.fileName = `${item.id}.png`;
    writeFileSync(path.join(directory, item.fileName), png);
    const next = trimScreenshotHistory([item, ...readHistory()]);
    for (const removed of next.removed) {
      try {
        unlinkSync(path.join(directory, removed.fileName));
      } catch {
        // The index can mention a file that was already removed.
      }
    }
    writeFileSync(path.join(directory, 'index.json'), JSON.stringify(next.kept));
  } catch (error: unknown) {
    console.warn('Failed to remember screenshot', error);
  }
}

function pngFromOverride(override: unknown): Buffer | null {
  if (typeof override !== 'string' || override.length < 16) {
    return null;
  }
  const png = Buffer.from(override, 'base64');
  return png.length > 8 ? png : null;
}

function currentPng(override: unknown): Buffer | null {
  return pngFromOverride(override) ?? frozen?.png ?? null;
}

const pinDrags = new Map<string, { originX: number; originY: number; screenX: number; screenY: number }>();
const pinHomes = new Map<string, { x: number; y: number; width: number; height: number }>();
const pinPayloads = new Map<string, Buffer>();

function pinAssetDirectory(): string {
  const directory = path.join(app.getPath('userData'), 'screenshot-pins');
  mkdirSync(directory, { recursive: true });
  return directory;
}

function forgetPin(id: string): void {
  pins.delete(id);
  pinDrags.delete(id);
  pinHomes.delete(id);
  pinPayloads.delete(id);
  const directory = path.join(app.getPath('userData'), 'screenshot-pins');
  for (const name of [`${id}.png`, `${id}.html`]) {
    try {
      unlinkSync(path.join(directory, name));
    } catch {
      // The pin file is already gone.
    }
  }
}

function pinWindowSize(size: { width: number; height: number }, scaleFactor: number): { width: number; height: number } {
  const cursor = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(cursor).workAreaSize;
  const factor = scaleFactor > 0 ? scaleFactor : 1;
  const dipWidth = size.width / factor;
  const dipHeight = size.height / factor;
  const maxWidth = Math.max(80, area.width - 48);
  const maxHeight = Math.max(60, area.height - 48);
  const scale = Math.min(1, maxWidth / Math.max(dipWidth, 1), maxHeight / Math.max(dipHeight, 1));
  return {
    width: Math.max(80, Math.round(dipWidth * scale)),
    height: Math.max(60, Math.round(dipHeight * scale)),
  };
}

function openPin(png: Buffer): void {
  const size = nativeImage.createFromBuffer(png).getSize();
  if (!size.width || !size.height) {
    notify('没有可贴上的图片', '这张图片无法显示');
    return;
  }
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { width, height } = pinWindowSize(size, display.scaleFactor || 1);
  const id = `pin-${Date.now()}-${pins.size}`;
  const home = {
    x: Math.round(cursor.x - width / 2),
    y: Math.round(cursor.y - height / 2),
    width,
    height,
  };
  const directory = pinAssetDirectory();
  const imageName = `${id}.png`;
  writeFileSync(path.join(directory, imageName), png);
  writeFileSync(path.join(directory, `${id}.html`), createPinHtml(id, imageName));
  const pinHtmlPath = path.join(directory, `${id}.html`);
  const releasePinTrust = allowExactFile(pinHtmlPath);
  const win = new BrowserWindow({
    x: home.x,
    y: home.y,
    width,
    height,
    show: false,
    frame: false,
    transparent: false,
    thickFrame: false,
    roundedCorners: false,
    focusable: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    autoHideMenuBar: true,
    backgroundColor: '#111111',
    title: '',
    webPreferences: {
      preload: path.resolve(__dirname, './preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  win.setTitle('');
  win.setMenuBarVisibility(false);
  win.setBackgroundColor('#111111');
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  installEntryNavigationGuard(win, () => fileUrlForPath(pinHtmlPath));
  pins.set(id, win);
  pinHomes.set(id, home);
  pinPayloads.set(id, png);
  win.on('closed', () => {
    releasePinTrust();
    forgetPin(id);
  });
  win.once('ready-to-show', () => {
    if (win.isDestroyed()) {
      return;
    }
    win.show();
    win.focus();
  });
  void win.loadFile(pinHtmlPath);
}

export async function copyPinnedScreenshot(id: string): Promise<{ ok: boolean; message: string }> {
  const png = pinPayloads.get(id);
  if (!png) {
    return { ok: false, message: '没有可复制的截图' };
  }
  copyPng(png);
  notify('截图已复制', '图片在剪贴板里');
  return { ok: true, message: '已复制' };
}

export async function savePinnedScreenshot(id: string): Promise<{ ok: boolean; message: string }> {
  const png = pinPayloads.get(id);
  const win = pins.get(id);
  if (!png) {
    return { ok: false, message: '没有可保存的截图' };
  }
  const stamp = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const fileName = `截图-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}.png`;
  const options = {
    defaultPath: path.join(app.getPath('pictures'), fileName),
    filters: [{ name: 'PNG', extensions: ['png'] }],
  };
  const result = win && !win.isDestroyed()
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) {
    return { ok: false, message: '已取消保存' };
  }
  try {
    mkdirSync(path.dirname(result.filePath), { recursive: true });
    writeFileSync(result.filePath, png);
  } catch (error: unknown) {
    return { ok: false, message: error instanceof Error ? error.message : '保存失败' };
  }
  notify('截图已保存', result.filePath);
  return { ok: true, message: '已保存' };
}

export function beginPinnedDrag(id: string, screenX: number, screenY: number): void {
  const win = pins.get(id);
  if (!win || win.isDestroyed() || !Number.isFinite(screenX) || !Number.isFinite(screenY)) {
    return;
  }
  const [originX, originY] = win.getPosition();
  pinDrags.set(id, { originX, originY, screenX, screenY });
}

export function movePinnedScreenshot(id: string, screenX: number, screenY: number): void {
  const win = pins.get(id);
  const drag = pinDrags.get(id);
  if (!win || win.isDestroyed() || !drag || !Number.isFinite(screenX) || !Number.isFinite(screenY)) {
    return;
  }
  win.setPosition(
    Math.round(drag.originX + screenX - drag.screenX),
    Math.round(drag.originY + screenY - drag.screenY),
  );
}

export function endPinnedDrag(id: string): void {
  pinDrags.delete(id);
}

export function scalePinnedScreenshot(id: string, deltaY: number, screenX: number, screenY: number): void {
  const win = pins.get(id);
  const home = pinHomes.get(id);
  if (!win || win.isDestroyed() || !home || !Number.isFinite(deltaY) || !Number.isFinite(screenX) || !Number.isFinite(screenY)) {
    return;
  }
  const bounds = win.getBounds();
  const factor = deltaY > 0 ? 0.9 : 1.1;
  const nextWidth = Math.max(80, Math.min(2400, Math.round(bounds.width * factor)));
  const nextHeight = Math.max(48, Math.round(nextWidth * home.height / Math.max(1, home.width)));
  const ratioX = bounds.width > 0 ? (screenX - bounds.x) / bounds.width : 0.5;
  const ratioY = bounds.height > 0 ? (screenY - bounds.y) / bounds.height : 0.5;
  win.setBounds({
    x: Math.round(screenX - ratioX * nextWidth),
    y: Math.round(screenY - ratioY * nextHeight),
    width: nextWidth,
    height: nextHeight,
  });
}

export function resetPinnedScreenshot(id: string): void {
  const win = pins.get(id);
  const home = pinHomes.get(id);
  if (!win || win.isDestroyed() || !home) {
    return;
  }
  win.setIgnoreMouseEvents(false);
  win.setBounds(home);
}

export function setPinnedClickThrough(id: string, enabled: boolean): void {
  const win = pins.get(id);
  if (!win || win.isDestroyed()) {
    return;
  }
  win.setIgnoreMouseEvents(enabled, { forward: true });
}

export function closeAllPinnedScreenshots(): void {
  for (const win of [...pins.values()]) {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
}

export function pinQuickScreenshot(): void {
  const current = annotationWindow();
  if (current && current.isVisible() && frozen) {
    current.webContents.send('reqcase:screenshot:pin-request');
    return;
  }
  const image = clipboard.readImage();
  if (!image.isEmpty()) {
    const png = image.toPNG();
    if (png.length > 32) {
      rememberScreenshot(png);
      openPin(png);
      return;
    }
  }
  const latest = listScreenshotHistory()[0];
  if (latest) {
    try {
      openPin(readFileSync(latest.filePath));
      return;
    } catch (error: unknown) {
      console.warn('Failed to pin latest screenshot', error);
    }
  }
  notify('没有可贴上的图片', '先截一张图，或复制一张图片后再按贴图快捷键');
}

async function grab(request: {
  mode: 'region' | 'monitor' | 'window';
  x: number;
  y: number;
  width: number;
  height: number;
}): Promise<{ png: Buffer; width: number; height: number }> {
  if (captureInFlight) {
    throw new Error('已有截图正在进行');
  }
  captureInFlight = true;
  try {
    const config = readPrivacy();
    const continued = await runCountdown(normalizeScreenshotDelaySeconds(config?.screenshotDelaySeconds));
    if (!continued) {
      throw new Error('已取消');
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
    const privacy = privacyPayload(config);
    const captured = captureScreenshot({
      ...request,
      privacyEnabled: privacy.privacyEnabled,
      masks: privacy.masks,
    });
    return {
      png: Buffer.from(captured.pngBase64, 'base64'),
      width: captured.width,
      height: captured.height,
    };
  } finally {
    captureInFlight = false;
  }
}

function copyPng(png: Buffer): void {
  clipboard.writeImage(nativeImage.createFromBuffer(png));
}

export async function beginAreaScreenshot(
  readConfig: () => PrivacyConfig | undefined,
): Promise<void> {
  readPrivacy = readConfig;
  const opened = openAreaOverlays();
  const cursor = screen.getCursorScreenPoint();
  const nearest = screen.getDisplayNearestPoint(cursor);
  const focused = opened.entries.find((entry) => entry.displayId === nearest.id) ?? opened.entries[0];
  if (focused && !focused.window.isDestroyed()) {
    focused.window.focus();
  }
  logAreaOverlayDiagnostics(
    opened.entries.map((entry) => entry.window),
    opened.requested,
  );
}

export async function pickPrivacyMaskRegion(
  readConfig: () => PrivacyConfig | undefined,
): Promise<PickedPrivacyMaskRegion | null> {
  closeOverlay();
  readPrivacy = readConfig;
  const opened = openAreaOverlays();
  const cursor = screen.getCursorScreenPoint();
  const nearest = screen.getDisplayNearestPoint(cursor);
  const focused = opened.entries.find((entry) => entry.displayId === nearest.id) ?? opened.entries[0];
  if (!focused || focused.window.isDestroyed()) {
    closeOverlay();
    return null;
  }
  focused.window.focus();
  return new Promise<PickedPrivacyMaskRegion | null>((resolve) => {
    pendingMaskPicker = resolve;
  });
}

export async function captureInstantScreenshot(
  mode: 'monitor' | 'window',
  readConfig: () => PrivacyConfig | undefined,
): Promise<void> {
  readPrivacy = readConfig;
  const dip = screen.getCursorScreenPoint();
  const physical = screen.dipToScreenPoint(dip);
  try {
    const captured = await grab({
      mode,
      x: physical.x,
      y: physical.y,
      width: 0,
      height: 0,
    });
    copyPng(captured.png);
    rememberScreenshot(captured.png);
    notify('截图已复制', mode === 'window' ? '已复制光标下的窗口' : '已复制当前屏幕');
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '截图失败';
    notify(message === '已取消' ? '已取消截图' : '截图失败', message === '已取消' ? '倒计时已取消' : message);
  }
}

function overlayHwnd(window: BrowserWindow): number {
  const handle = window.getNativeWindowHandle();
  if (handle.length >= 8) {
    const value = handle.readBigUInt64LE(0);
    if (value <= BigInt(Number.MAX_SAFE_INTEGER)) {
      return Number(value);
    }
  }
  return handle.length >= 4 ? handle.readUInt32LE(0) : 0;
}

function overlayGeometry(entry: AreaOverlay): DisplayGeometry | null {
  if (entry.window.isDestroyed()) {
    return null;
  }
  const bounds = entry.window.getBounds();
  const physicalOrigin = screen.dipToScreenPoint({ x: bounds.x, y: bounds.y });
  if (!Number.isFinite(physicalOrigin.x) || !Number.isFinite(physicalOrigin.y)) {
    return null;
  }
  return {
    id: entry.displayId,
    bounds,
    scaleFactor: entry.scaleFactor,
    physicalOrigin,
  };
}

function overlayGeometries(): DisplayGeometry[] {
  const geometries: DisplayGeometry[] = [];
  for (const entry of overlays) {
    const geometry = overlayGeometry(entry);
    if (geometry) {
      geometries.push(geometry);
    }
  }
  return geometries;
}

function roundDipRect(rect: ScreenshotRect): ScreenshotRect | null {
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (width < 1 || height < 1) {
    return null;
  }
  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width,
    height,
  };
}

function publishRemoteSegments(
  senderId: number,
  segments: Array<{ displayId: number; local: ScreenshotRect }> | null,
  physical: ScreenshotRect | null,
): void {
  for (const entry of overlays) {
    if (entry.window.isDestroyed() || entry.window.webContents.isDestroyed()) {
      continue;
    }
    if (entry.window.webContents.id === senderId) {
      continue;
    }
    const found = segments?.find((segment) => segment.displayId === entry.displayId)?.local ?? null;
    const local = found ? roundDipRect(found) : null;
    entry.window.webContents.send(
      'reqcase:screenshot:remote-segment',
      local && physical
        ? { ...local, pixelWidth: physical.width, pixelHeight: physical.height }
        : null,
    );
  }
}

export function windowSelectionAtClientPoint(
  clientX: number,
  clientY: number,
  sender?: WebContents,
): ScreenshotRect | null {
  const entry = overlayForSender(sender);
  const window = entry?.window;
  if (!entry || !window || window.isDestroyed() || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
    return null;
  }
  const bounds = window.getBounds();
  const physical = screen.dipToScreenPoint({
    x: bounds.x + clientX,
    y: bounds.y + clientY,
  });
  let found: { x: number; y: number; width: number; height: number } | null = null;
  try {
    found = windowBoundsAtPoint(physical.x, physical.y, overlayHwnd(window));
  } catch (error: unknown) {
    console.warn('Failed to resolve the window under the cursor', error);
    return null;
  }
  if (!found) {
    return null;
  }
  const geometry = overlayGeometry(entry);
  if (geometry && !physicalRectInsideDisplay(geometry, found)) {
    const segment = localDipSegmentOnDisplay(geometry, found);
    if (!segment) {
      return null;
    }
    const clipped = roundDipRect(segment);
    if (!clipped || clipped.width < 2 || clipped.height < 2) {
      return null;
    }
    return clipped;
  }
  const origin = screen.screenToDipPoint({ x: found.x, y: found.y });
  const far = screen.screenToDipPoint({
    x: found.x + found.width,
    y: found.y + found.height,
  });
  const local = {
    x: Math.round(origin.x - bounds.x),
    y: Math.round(origin.y - bounds.y),
    width: Math.round(far.x - origin.x),
    height: Math.round(far.y - origin.y),
  };
  if (local.width < 2 || local.height < 2) {
    return null;
  }
  return local;
}

export async function confirmAreaSelection(value: unknown, sender?: WebContents): Promise<{
  ok: boolean;
  message?: string;
  pngBase64?: string;
  dipX?: number;
  dipY?: number;
  dipWidth?: number;
  dipHeight?: number;
}> {
  const local = parseSelectionRect(value);
  const entry = overlayForSender(sender);
  const window = entry?.window;
  if (!local || !entry || !window || window.isDestroyed()) {
    return { ok: false, message: '选区无效' };
  }
  const bounds = window.getBounds();
  const physical = physicalSelectionOnDisplay(
    {
      bounds,
      scaleFactor: entry.scaleFactor,
      physicalOrigin: screen.dipToScreenPoint({ x: bounds.x, y: bounds.y }),
    },
    local,
  );
  if (!physical) {
    return { ok: false, message: '选区太小' };
  }
  if (pendingMaskPicker) {
    const resolve = pendingMaskPicker;
    pendingMaskPicker = null;
    closeOverlay();
    resolve({
      x: physical.x,
      y: physical.y,
      width: physical.width,
      height: physical.height,
      displayId: String(entry.displayId),
      coordinateSpace: 'virtual_desktop',
      dpiScale: entry.scaleFactor,
    });
    return { ok: true };
  }
  activeOverlay = window;
  hideAreaOverlays();
  window.hide();
  try {
    const captured = await grab({ mode: 'region', ...physical });
    frozen = { png: captured.png, dip: local };
    closeOtherOverlays(window);
    if (!window.isDestroyed()) {
      showExcludedFromCapture(window);
      window.focus();
    }
    return {
      ok: true,
      pngBase64: captured.png.toString('base64'),
      dipX: local.x,
      dipY: local.y,
      dipWidth: local.width,
      dipHeight: local.height,
    };
  } catch (error: unknown) {
    for (const item of overlays) {
      if (!item.window.isDestroyed()) {
        showExcludedFromCapture(item.window);
      }
    }
    if (!window.isDestroyed()) {
      window.focus();
    }
    return { ok: false, message: error instanceof Error ? error.message : '截图失败' };
  }
}

export function beginScreenshotDrag(
  clientX: number,
  clientY: number,
  sender?: WebContents,
): { ok: boolean } {
  const entry = overlayForSender(sender);
  const geometry = entry ? overlayGeometry(entry) : null;
  const start = geometry ? physicalPointOnDisplay(geometry, { x: clientX, y: clientY }) : null;
  if (!entry || !geometry || !start || entry.window.isDestroyed()) {
    areaDrag = null;
    return { ok: false };
  }
  areaDrag = {
    senderId: entry.window.webContents.id,
    displayId: entry.displayId,
    start,
    physical: null,
  };
  return { ok: true };
}

export type ScreenshotDragPreview = {
  cross: boolean;
  local: ScreenshotRect | null;
  pixelWidth?: number;
  pixelHeight?: number;
};

export function previewScreenshotDrag(sender?: WebContents): ScreenshotDragPreview {
  const drag = areaDrag;
  const entry = overlayForSender(sender);
  if (!drag || !entry || entry.window.isDestroyed() || entry.window.webContents.id !== drag.senderId) {
    return { cross: false, local: null };
  }
  const physical = physicalRectFromDipCorners(
    drag.start,
    screen.dipToScreenPoint(screen.getCursorScreenPoint()),
    (point) => point,
  );
  drag.physical = physical;
  if (!physical) {
    publishRemoteSegments(drag.senderId, null, null);
    return { cross: false, local: null };
  }
  const segments = selectionSegmentsByDisplay(physical, overlayGeometries());
  const hitsAnother = segments.some((segment) => segment.displayId !== drag.displayId);
  if (!hitsAnother) {
    publishRemoteSegments(drag.senderId, null, null);
    return { cross: false, local: null };
  }
  publishRemoteSegments(drag.senderId, segments, physical);
  const mine = segments.find((segment) => segment.displayId === entry.displayId)?.local ?? null;
  return {
    cross: true,
    local: mine ? roundDipRect(mine) : null,
    pixelWidth: physical.width,
    pixelHeight: physical.height,
  };
}

export async function confirmCrossDisplaySelection(sender?: WebContents): Promise<{
  ok: boolean;
  cross?: boolean;
  showHere?: boolean;
  message?: string;
  pngBase64?: string;
  dipX?: number;
  dipY?: number;
  dipWidth?: number;
  dipHeight?: number;
  pixelWidth?: number;
  pixelHeight?: number;
}> {
  const drag = areaDrag;
  const entry = overlayForSender(sender);
  const physical = drag?.physical ?? null;
  areaDrag = null;
  if (!drag || !entry || entry.window.isDestroyed() || entry.window.webContents.id !== drag.senderId || !physical) {
    publishRemoteSegments(drag?.senderId ?? -1, null, null);
    return { ok: false, cross: false, message: '选区无效' };
  }
  const geometries = overlayGeometries();
  const segments = selectionSegmentsByDisplay(physical, geometries);
  if (!segments.some((segment) => segment.displayId !== drag.displayId)) {
    publishRemoteSegments(drag.senderId, null, null);
    return { ok: false, cross: false };
  }
  const hostId = chooseAnnotationDisplay(physical, geometries);
  const host = overlays.find((item) => item.displayId === hostId && !item.window.isDestroyed()) ?? null;
  const hostGeometry = host ? overlayGeometry(host) : null;
  const frame = hostGeometry ? annotationFrameOnDisplay(physical, hostGeometry) : null;
  const rounded = frame ? roundDipRect(frame) : null;
  if (!host || !rounded) {
    publishRemoteSegments(drag.senderId, null, null);
    return { ok: false, message: '选区无效' };
  }
  publishRemoteSegments(drag.senderId, null, null);
  if (pendingMaskPicker) {
    const resolve = pendingMaskPicker;
    pendingMaskPicker = null;
    closeOverlay();
    resolve({
      x: physical.x,
      y: physical.y,
      width: physical.width,
      height: physical.height,
      displayId: String(host.displayId),
      coordinateSpace: 'virtual_desktop',
      dpiScale: host.scaleFactor,
    });
    return { ok: true, showHere: false };
  }
  activeOverlay = host.window;
  hideAreaOverlays();
  try {
    const captured = await grab({ mode: 'region', ...physical });
    frozen = { png: captured.png, dip: rounded };
    for (const item of [...overlays]) {
      if (item.window === host.window || item.window === entry.window) {
        continue;
      }
      if (!item.window.isDestroyed()) {
        item.window.close();
      }
    }
    if (!host.window.isDestroyed()) {
      showExcludedFromCapture(host.window);
      host.window.focus();
    }
    const payload = {
      ok: true,
      pngBase64: captured.png.toString('base64'),
      dipX: rounded.x,
      dipY: rounded.y,
      dipWidth: rounded.width,
      dipHeight: rounded.height,
      pixelWidth: physical.width,
      pixelHeight: physical.height,
    };
    if (entry.window === host.window) {
      return { ...payload, showHere: true };
    }
    if (!host.window.isDestroyed()) {
      host.window.webContents.send('reqcase:screenshot:show-frozen', payload);
    }
    const leaving = entry.window;
    setImmediate(() => {
      if (!leaving.isDestroyed()) {
        leaving.close();
      }
    });
    return { ok: true, showHere: false };
  } catch (error: unknown) {
    for (const item of overlays) {
      if (!item.window.isDestroyed()) {
        showExcludedFromCapture(item.window);
      }
    }
    if (!entry.window.isDestroyed()) {
      entry.window.focus();
    }
    return { ok: false, message: error instanceof Error ? error.message : '截图失败' };
  }
}

export function cancelAreaScreenshot(): void {
  closeOverlay();
}

export function cancelScreenshotDelay(): void {
  delayCancelled = true;
}

export async function copyFrozenScreenshot(override?: unknown): Promise<{ ok: boolean; message: string }> {
  const png = currentPng(override);
  if (!png) {
    return { ok: false, message: '没有可复制的截图' };
  }
  copyPng(png);
  rememberScreenshot(png);
  closeOverlay();
  notify('截图已复制', '图片在剪贴板里');
  return { ok: true, message: '已复制' };
}

export async function pinFrozenScreenshot(override?: unknown): Promise<{ ok: boolean; message: string }> {
  const png = currentPng(override);
  if (!png) {
    return { ok: false, message: '没有可贴上的截图' };
  }
  rememberScreenshot(png);
  openPin(png);
  closeOverlay();
  return { ok: true, message: '已贴上' };
}

export function closePinnedScreenshot(id: string): void {
  const win = pins.get(id);
  if (win && !win.isDestroyed()) {
    win.close();
  }
}

export function listScreenshotHistory(): Array<HistoryItem & { filePath: string; thumbnailDataUrl?: string }> {
  const directory = historyDirectory();
  return readHistory()
    .filter((item) => existsSync(path.join(directory, item.fileName)))
    .map((item) => {
      const filePath = path.join(directory, item.fileName);
      let thumbnailDataUrl: string | undefined;
      try {
        const img = nativeImage.createFromPath(filePath);
        if (!img.isEmpty()) {
          thumbnailDataUrl = img.resize({ width: 96 }).toDataURL();
        }
      } catch {
        thumbnailDataUrl = undefined;
      }
      return {
        ...item,
        filePath,
        thumbnailDataUrl,
      };
    });
}

export function pinScreenshotHistory(id: string): { ok: boolean; message: string } {
  const item = listScreenshotHistory().find((entry) => entry.id === id);
  if (!item) {
    return { ok: false, message: '找不到这张截图' };
  }
  openPin(readFileSync(item.filePath));
  return { ok: true, message: '已贴上' };
}

export function revealScreenshotHistory(): void {
  const directory = historyDirectory();
  mkdirSync(directory, { recursive: true });
  void shell.openPath(directory);
}

export async function saveFrozenScreenshot(override?: unknown): Promise<{ ok: boolean; message: string }> {
  const png = currentPng(override);
  if (!png) {
    return { ok: false, message: '没有可保存的截图' };
  }
  const current = annotationWindow();
  if (current) {
    current.hide();
  }
  const stamp = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const fileName = `截图-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}.png`;
  const result = await dialog.showSaveDialog({
    defaultPath: path.join(app.getPath('pictures'), fileName),
    filters: [{ name: 'PNG', extensions: ['png'] }],
  });
  if (result.canceled || !result.filePath) {
    if (current && !current.isDestroyed()) {
      showExcludedFromCapture(current);
      current.focus();
    }
    return { ok: false, message: '已取消保存' };
  }
  try {
    mkdirSync(path.dirname(result.filePath), { recursive: true });
    writeFileSync(result.filePath, png);
  } catch (error: unknown) {
    if (current && !current.isDestroyed()) {
      showExcludedFromCapture(current);
      current.focus();
    }
    return { ok: false, message: error instanceof Error ? error.message : '保存失败' };
  }
  rememberScreenshot(png);
  closeOverlay();
  notify('截图已保存', result.filePath);
  return { ok: true, message: '已保存' };
}

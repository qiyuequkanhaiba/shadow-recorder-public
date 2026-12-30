export const DEFAULT_SCREENSHOT_SHORTCUTS = {
  area: 'CommandOrControl+Shift+A',
  monitor: 'CommandOrControl+Shift+F',
  window: 'CommandOrControl+Shift+W',
  pin: 'F3',
} as const;

export type ScreenshotShortcutKind = keyof typeof DEFAULT_SCREENSHOT_SHORTCUTS;

/** Hide the screenshot UI from screen capture only while this app is recording and the setting is on. */
export function shouldHideScreenshotUiFromCapture(
  isRecording: boolean,
  hideScreenshotUiFromCapture: boolean,
): boolean {
  return isRecording && hideScreenshotUiFromCapture;
}

export type ScreenshotShortcutConfig = {
  shortcutStartRecording?: string;
  shortcutStopRecording?: string;
  shortcutPauseRecording?: string;
  shortcutMarkDefect?: string;
  shortcutCaptureArea?: string;
  shortcutCaptureMonitor?: string;
  shortcutCaptureWindow?: string;
  shortcutCapturePin?: string;
};

export type ResolvedScreenshotShortcuts = {
  area: string | null;
  monitor: string | null;
  window: string | null;
  pin: string | null;
  rejected: string[];
};

export type DipPoint = { x: number; y: number };

export type ScreenshotRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

function normalizeAccelerator(value: string | undefined, fallback: string | null): string | null {
  if (value === undefined) {
    return fallback;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export type ShortcutKeyEvent = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat?: boolean;
};

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS']);

const KEY_NAMES: Record<string, string> = {
  ' ': 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  '+': 'Plus',
  '-': 'Minus',
};

export function acceleratorFromKeyboardEvent(event: ShortcutKeyEvent): string | null {
  if (event.repeat) {
    return null;
  }
  if (event.key === 'Backspace' || event.key === 'Escape') {
    return '';
  }
  if (MODIFIER_KEYS.has(event.key)) {
    return null;
  }
  const bareFunctionKey = /^F(?:[1-9]|1\d|2[0-4])$/.test(event.key);
  if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !bareFunctionKey) {
    return null;
  }
  const token = KEY_NAMES[event.key]
    ?? (/^[a-z]$/i.test(event.key) ? event.key.toUpperCase() : null)
    ?? (/^F\d{1,2}$/.test(event.key) ? event.key : null);
  if (!token) {
    return null;
  }
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) {
    parts.push('CommandOrControl');
  }
  if (event.altKey) {
    parts.push('Alt');
  }
  if (event.shiftKey) {
    parts.push('Shift');
  }
  parts.push(token);
  return parts.join('+');
}

export function formatScreenshotAccelerator(accelerator: string): string {
  return accelerator.replaceAll('CommandOrControl', 'Ctrl');
}

export function canAssignScreenshotShortcut(
  kind: ScreenshotShortcutKind,
  accelerator: string,
  config: ScreenshotShortcutConfig,
): boolean {
  const resolved = resolveScreenshotShortcuts(config);
  const taken = (['area', 'monitor', 'window', 'pin'] as const)
    .filter((item) => item !== kind)
    .map((item) => resolved[item])
    .filter((item): item is string => Boolean(item));
  const reserved = [
    config.shortcutStartRecording,
    config.shortcutStopRecording,
    config.shortcutPauseRecording,
    config.shortcutMarkDefect,
  ]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));
  return ![...reserved, ...taken].includes(accelerator);
}

export function resolveScreenshotShortcuts(
  config: ScreenshotShortcutConfig,
): ResolvedScreenshotShortcuts {
  const reserved = new Set(
    [
      config.shortcutStartRecording,
      config.shortcutStopRecording,
      config.shortcutPauseRecording,
      config.shortcutMarkDefect,
    ]
      .map((value) => value?.trim())
      .filter((value): value is string => Boolean(value)),
  );
  const rejected: string[] = [];
  const used = new Set<string>();
  const take = (value: string | undefined, fallback: string): string | null => {
    const accelerator = normalizeAccelerator(value, fallback);
    if (!accelerator) {
      return null;
    }
    if (reserved.has(accelerator) || used.has(accelerator)) {
      rejected.push(accelerator);
      return null;
    }
    used.add(accelerator);
    return accelerator;
  };

  return {
    area: take(config.shortcutCaptureArea, DEFAULT_SCREENSHOT_SHORTCUTS.area),
    monitor: take(config.shortcutCaptureMonitor, DEFAULT_SCREENSHOT_SHORTCUTS.monitor),
    window: take(config.shortcutCaptureWindow, DEFAULT_SCREENSHOT_SHORTCUTS.window),
    pin: take(config.shortcutCapturePin, DEFAULT_SCREENSHOT_SHORTCUTS.pin),
    rejected,
  };
}

export function physicalRectFromDipCorners(
  start: DipPoint,
  end: DipPoint,
  toPhysical: (point: DipPoint) => DipPoint,
): ScreenshotRect | null {
  const first = toPhysical(start);
  const second = toPhysical(end);
  if (![first.x, first.y, second.x, second.y].every((value) => Number.isFinite(value))) {
    return null;
  }
  const left = Math.min(first.x, second.x);
  const top = Math.min(first.y, second.y);
  const right = Math.max(first.x, second.x);
  const bottom = Math.max(first.y, second.y);
  const width = Math.round(right - left);
  const height = Math.round(bottom - top);
  if (width < 1 || height < 1) {
    return null;
  }
  return {
    x: Math.round(left),
    y: Math.round(top),
    width,
    height,
  };
}

export type AreaDisplayLayout = {
  id: number;
  bounds: ScreenshotRect;
  scaleFactor: number;
};

export type AreaOverlayPlan = {
  displayId: number;
  bounds: ScreenshotRect;
  scaleFactor: number;
};

export function planAreaOverlayWindows(displays: AreaDisplayLayout[]): AreaOverlayPlan[] {
  if (!Array.isArray(displays)) {
    return [];
  }
  return displays.flatMap((display) => {
    const bounds = display?.bounds;
    if (!bounds) {
      return [];
    }
    const { x, y, width, height } = bounds;
    if (![display.id, x, y, width, height].every((value) => Number.isFinite(value))) {
      return [];
    }
    if (width <= 0 || height <= 0) {
      return [];
    }
    const scaleFactor = Number.isFinite(display.scaleFactor) && display.scaleFactor > 0
      ? display.scaleFactor
      : 1;
    return [{
      displayId: display.id,
      bounds: {
        x: Math.round(x),
        y: Math.round(y),
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height)),
      },
      scaleFactor,
    }];
  });
}

export function physicalSelectionOnDisplay(
  display: {
    bounds: ScreenshotRect;
    scaleFactor: number;
    physicalOrigin: DipPoint;
  },
  local: ScreenshotRect,
): ScreenshotRect | null {
  const scale = display?.scaleFactor;
  const origin = display?.physicalOrigin;
  const bounds = display?.bounds;
  if (!bounds || !origin || !local) {
    return null;
  }
  if (![scale, origin.x, origin.y, bounds.x, bounds.y, local.x, local.y, local.width, local.height]
    .every((value) => Number.isFinite(value))) {
    return null;
  }
  if (scale <= 0 || local.width <= 0 || local.height <= 0) {
    return null;
  }
  return physicalRectFromDipCorners(
    { x: local.x, y: local.y },
    { x: local.x + local.width, y: local.y + local.height },
    (point) => ({
      x: origin.x + point.x * scale,
      y: origin.y + point.y * scale,
    }),
  );
}

export type DisplayGeometry = {
  id: number;
  bounds: ScreenshotRect;
  scaleFactor: number;
  physicalOrigin: DipPoint;
};

function positiveScale(scaleFactor: number): number | null {
  return Number.isFinite(scaleFactor) && scaleFactor > 0 ? scaleFactor : null;
}

export function physicalPointOnDisplay(
  display: { scaleFactor: number; physicalOrigin: DipPoint },
  local: DipPoint,
): DipPoint | null {
  const scale = positiveScale(display?.scaleFactor);
  const origin = display?.physicalOrigin;
  if (scale === null || !origin || !local) {
    return null;
  }
  if (![origin.x, origin.y, local.x, local.y].every((value) => Number.isFinite(value))) {
    return null;
  }
  return {
    x: origin.x + local.x * scale,
    y: origin.y + local.y * scale,
  };
}

function displayPhysicalBounds(
  display: { bounds: ScreenshotRect; scaleFactor: number; physicalOrigin: DipPoint },
): ScreenshotRect | null {
  const scale = positiveScale(display?.scaleFactor);
  const origin = display?.physicalOrigin;
  const bounds = display?.bounds;
  if (scale === null || !origin || !bounds) {
    return null;
  }
  if (![origin.x, origin.y, bounds.width, bounds.height].every((value) => Number.isFinite(value))) {
    return null;
  }
  if (bounds.width <= 0 || bounds.height <= 0) {
    return null;
  }
  return {
    x: origin.x,
    y: origin.y,
    width: bounds.width * scale,
    height: bounds.height * scale,
  };
}

function intersectPhysicalRects(left: ScreenshotRect, right: ScreenshotRect): ScreenshotRect | null {
  const x = Math.max(left.x, right.x);
  const y = Math.max(left.y, right.y);
  const width = Math.min(left.x + left.width, right.x + right.width) - x;
  const height = Math.min(left.y + left.height, right.y + right.height) - y;
  if (!(width > 0) || !(height > 0)) {
    return null;
  }
  return { x, y, width, height };
}

/** Physical rectangle clipped to one display, in that display's local DIP. */
export function localDipSegmentOnDisplay(
  display: { bounds: ScreenshotRect; scaleFactor: number; physicalOrigin: DipPoint },
  physical: ScreenshotRect,
): ScreenshotRect | null {
  const scale = positiveScale(display?.scaleFactor);
  const origin = display?.physicalOrigin;
  const screenBounds = displayPhysicalBounds(display);
  if (scale === null || !origin || !screenBounds || !physical) {
    return null;
  }
  if (![physical.x, physical.y, physical.width, physical.height].every((value) => Number.isFinite(value))) {
    return null;
  }
  if (physical.width <= 0 || physical.height <= 0) {
    return null;
  }
  const hit = intersectPhysicalRects(physical, screenBounds);
  if (!hit) {
    return null;
  }
  return {
    x: (hit.x - origin.x) / scale,
    y: (hit.y - origin.y) / scale,
    width: hit.width / scale,
    height: hit.height / scale,
  };
}

export function physicalRectInsideDisplay(
  display: { bounds: ScreenshotRect; scaleFactor: number; physicalOrigin: DipPoint },
  physical: ScreenshotRect,
): boolean {
  const screenBounds = displayPhysicalBounds(display);
  if (!screenBounds || !physical) {
    return false;
  }
  if (![physical.x, physical.y, physical.width, physical.height].every((value) => Number.isFinite(value))) {
    return false;
  }
  const epsilon = 1e-6;
  return physical.x >= screenBounds.x - epsilon
    && physical.y >= screenBounds.y - epsilon
    && physical.x + physical.width <= screenBounds.x + screenBounds.width + epsilon
    && physical.y + physical.height <= screenBounds.y + screenBounds.height + epsilon;
}

export function selectionSegmentsByDisplay(
  physical: ScreenshotRect,
  displays: DisplayGeometry[],
): Array<{ displayId: number; local: ScreenshotRect }> {
  if (!physical || !Array.isArray(displays)) {
    return [];
  }
  const segments: Array<{ displayId: number; local: ScreenshotRect }> = [];
  for (const display of displays) {
    if (!display || !Number.isFinite(display.id)) {
      continue;
    }
    const local = localDipSegmentOnDisplay(display, physical);
    if (!local) {
      continue;
    }
    segments.push({ displayId: display.id, local });
  }
  return segments;
}

export function chooseAnnotationDisplay(
  physical: ScreenshotRect,
  displays: DisplayGeometry[],
): number | null {
  if (!physical || !Array.isArray(displays)) {
    return null;
  }
  let bestId: number | null = null;
  let bestArea = 0;
  for (const display of displays) {
    if (!display || !Number.isFinite(display.id)) {
      continue;
    }
    const scale = positiveScale(display.scaleFactor);
    const local = localDipSegmentOnDisplay(display, physical);
    if (!local || scale === null) {
      continue;
    }
    const area = local.width * scale * (local.height * scale);
    if (area > bestArea) {
      bestArea = area;
      bestId = display.id;
    }
  }
  return bestId;
}

export function annotationFrameOnDisplay(
  image: ScreenshotRect,
  display: { bounds: ScreenshotRect; scaleFactor: number; physicalOrigin: DipPoint },
): ScreenshotRect | null {
  const scale = positiveScale(display?.scaleFactor);
  const origin = display?.physicalOrigin;
  const bounds = display?.bounds;
  if (scale === null || !origin || !bounds || !image) {
    return null;
  }
  if (![
    origin.x,
    origin.y,
    bounds.width,
    bounds.height,
    image.x,
    image.y,
    image.width,
    image.height,
  ].every((value) => Number.isFinite(value))) {
    return null;
  }
  if (image.width <= 0 || image.height <= 0 || bounds.width <= 0 || bounds.height <= 0) {
    return null;
  }
  const naturalWidth = image.width / scale;
  const naturalHeight = image.height / scale;
  const fit = Math.min(1, bounds.width / naturalWidth, bounds.height / naturalHeight);
  if (!(fit > 0)) {
    return null;
  }
  if (fit < 1) {
    const width = Math.min(bounds.width, naturalWidth * fit);
    const height = Math.min(bounds.height, naturalHeight * fit);
    return {
      x: Math.max(0, (bounds.width - width) / 2),
      y: Math.max(0, (bounds.height - height) / 2),
      width,
      height,
    };
  }
  let x = (image.x - origin.x) / scale;
  let y = (image.y - origin.y) / scale;
  if (x < 0) {
    x = 0;
  }
  if (y < 0) {
    y = 0;
  }
  if (x + naturalWidth > bounds.width) {
    x = bounds.width - naturalWidth;
  }
  if (y + naturalHeight > bounds.height) {
    y = bounds.height - naturalHeight;
  }
  return {
    x,
    y,
    width: naturalWidth,
    height: naturalHeight,
  };
}

export function unionDisplayBounds(
  displays: ScreenshotRect[],
): ScreenshotRect {
  if (displays.length === 0) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const left = Math.min(...displays.map((display) => display.x));
  const top = Math.min(...displays.map((display) => display.y));
  const right = Math.max(...displays.map((display) => display.x + display.width));
  const bottom = Math.max(...displays.map((display) => display.y + display.height));
  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.max(1, Math.round(right - left)),
    height: Math.max(1, Math.round(bottom - top)),
  };
}

export function normalizeScreenshotDelaySeconds(value: unknown): 0 | 3 | 5 {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (parsed === 3 || parsed === 5) {
    return parsed;
  }
  return 0;
}

export const SCREENSHOT_HISTORY_LIMIT = 30;

export function trimScreenshotHistory<T extends { createdAtMs: number }>(
  items: T[],
  limit = SCREENSHOT_HISTORY_LIMIT,
): { kept: T[]; removed: T[] } {
  const sorted = [...items].sort((left, right) => right.createdAtMs - left.createdAtMs);
  const cap = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : SCREENSHOT_HISTORY_LIMIT;
  return {
    kept: sorted.slice(0, cap),
    removed: sorted.slice(cap),
  };
}

export const AREA_DRAG_THRESHOLD_PX = 6;

export function chooseAreaSelection(input: {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  hover: ScreenshotRect | null;
}): ScreenshotRect | null {
  const dragged = Math.hypot(input.endX - input.startX, input.endY - input.startY);
  if (dragged >= AREA_DRAG_THRESHOLD_PX) {
    const x = Math.min(input.startX, input.endX);
    const y = Math.min(input.startY, input.endY);
    const width = Math.abs(input.endX - input.startX);
    const height = Math.abs(input.endY - input.startY);
    if (width < 2 || height < 2) {
      return null;
    }
    return { x, y, width, height };
  }
  if (!input.hover || input.hover.width < 2 || input.hover.height < 2) {
    return null;
  }
  return input.hover;
}

export function parseSelectionRect(value: unknown): ScreenshotRect | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const record = value as Record<string, unknown>;
  const numbers = ['x', 'y', 'width', 'height'].map((key) => Number(record[key]));
  if (numbers.some((item) => !Number.isFinite(item))) {
    return null;
  }
  const [x, y, width, height] = numbers.map((item) => Math.round(item));
  if (width < 1 || height < 1 || width > 20000 || height > 20000) {
    return null;
  }
  return { x, y, width, height };
}

export type ScreenshotPrivacyRegionInput = {
  x: number;
  y: number;
  width: number;
  height: number;
  enabled?: boolean;
  displayId?: string;
};

/**
 * Normalize configured privacy mask regions for native screenshot capture.
 * Preserves signed negative secondary-display coordinates and skips disabled rules.
 */
export function buildScreenshotPrivacyPayload(config?: {
  privacyEnabled?: boolean;
  maskRegions?: ScreenshotPrivacyRegionInput[];
}): {
  privacyEnabled: boolean;
  masks: Array<{ x: number; y: number; width: number; height: number; enabled: boolean; displayId?: string }>;
} {
  const masks = (config?.maskRegions ?? [])
    .filter((region) => region.enabled !== false)
    .map((region) => ({
      x: Math.round(region.x),
      y: Math.round(region.y),
      width: Math.max(0, Math.round(region.width)),
      height: Math.max(0, Math.round(region.height)),
      enabled: true,
      ...(region.displayId?.trim() ? { displayId: region.displayId.trim() } : {}),
    }))
    .filter((region) => region.width > 0 && region.height > 0);
  return {
    privacyEnabled: Boolean(config?.privacyEnabled),
    masks,
  };
}

export type SelectionAdjustKind =
  | 'move'
  | 'n'
  | 's'
  | 'e'
  | 'w'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se';

export function clampPinOpacity(current: number, deltaY: number): number {
  const base = Number.isFinite(current) ? current : 1;
  const step = deltaY > 0 ? -0.1 : 0.1;
  const next = Math.min(1, Math.max(0.2, base + step));
  return Math.round(next * 100) / 100;
}

export function nudgeSelectionRect(
  rect: ScreenshotRect,
  dx: number,
  dy: number,
  bounds: { width: number; height: number },
): ScreenshotRect {
  const maxW = Math.max(1, Math.round(bounds.width));
  const maxH = Math.max(1, Math.round(bounds.height));
  const width = Math.min(maxW, Math.max(4, Math.round(rect.width)));
  const height = Math.min(maxH, Math.max(4, Math.round(rect.height)));
  const x = Math.min(Math.max(0, maxW - width), Math.max(0, Math.round(rect.x + dx)));
  const y = Math.min(Math.max(0, maxH - height), Math.max(0, Math.round(rect.y + dy)));
  return { x, y, width, height };
}

export function adjustSelectionRect(
  rect: ScreenshotRect,
  action: { kind: SelectionAdjustKind; dx: number; dy: number; lockSquare?: boolean },
  bounds: { width: number; height: number },
): ScreenshotRect {
  const maxW = Math.max(4, Math.round(bounds.width));
  const maxH = Math.max(4, Math.round(bounds.height));
  const minSize = 4;
  if (action.kind === 'move') {
    return nudgeSelectionRect(rect, action.dx, action.dy, bounds);
  }
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.width;
  let bottom = rect.y + rect.height;
  const { kind, dx, dy } = action;
  if (kind.includes('w')) left = Math.max(0, Math.min(right - minSize, left + dx));
  if (kind.includes('e')) right = Math.min(maxW, Math.max(left + minSize, right + dx));
  if (kind.includes('n')) top = Math.max(0, Math.min(bottom - minSize, top + dy));
  if (kind.includes('s')) bottom = Math.min(maxH, Math.max(top + minSize, bottom + dy));

  const isCorner = kind === 'nw' || kind === 'ne' || kind === 'sw' || kind === 'se';
  if (action.lockSquare && isCorner) {
    let side = Math.max(minSize, Math.max(right - left, bottom - top));
    const availW = kind.includes('w') ? right : maxW - left;
    const availH = kind.includes('n') ? bottom : maxH - top;
    side = Math.min(side, availW, availH);
    if (kind.includes('w')) left = right - side;
    else right = left + side;
    if (kind.includes('n')) top = bottom - side;
    else bottom = top + side;
  }

  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.max(minSize, Math.round(right - left)),
    height: Math.max(minSize, Math.round(bottom - top)),
  };
}

export function computeNextStepNumber(items: Array<{ type: string }>): number {
  let count = 0;
  for (const item of items) {
    if (item && item.type === 'step') {
      count += 1;
    }
  }
  return count + 1;
}

export function clampBoundsToWorkArea(
  bounds: ScreenshotRect,
  workArea: ScreenshotRect,
): ScreenshotRect {
  const width = Math.max(1, Math.round(bounds.width));
  const height = Math.max(1, Math.round(bounds.height));
  const maxX = workArea.x + Math.max(0, workArea.width - width);
  const maxY = workArea.y + Math.max(0, workArea.height - height);
  return {
    x: Math.min(Math.max(Math.round(bounds.x), workArea.x), maxX),
    y: Math.min(Math.max(Math.round(bounds.y), workArea.y), maxY),
    width,
    height,
  };
}

export function computeScaledPinBounds(input: {
  home: { width: number; height: number };
  bounds: ScreenshotRect;
  rotation: number;
  deltaY: number;
  screenX: number;
  screenY: number;
  folded: boolean;
}): ScreenshotRect | null {
  if (input.folded) {
    return null;
  }
  const { home, bounds, deltaY, screenX, screenY } = input;
  if (![deltaY, screenX, screenY].every((value) => Number.isFinite(value))) {
    return null;
  }
  const normalizedRot = ((Math.round(input.rotation) % 360) + 360) % 360;
  const swapped = normalizedRot === 90 || normalizedRot === 270;
  const aspectWidth = Math.max(1, swapped ? home.height : home.width);
  const aspectHeight = Math.max(1, swapped ? home.width : home.height);
  const factor = deltaY > 0 ? 0.9 : 1.1;
  const nextWidth = Math.max(80, Math.min(2400, Math.round(bounds.width * factor)));
  const nextHeight = Math.max(48, Math.round((nextWidth * aspectHeight) / aspectWidth));
  const ratioX = bounds.width > 0 ? (screenX - bounds.x) / bounds.width : 0.5;
  const ratioY = bounds.height > 0 ? (screenY - bounds.y) / bounds.height : 0.5;
  return {
    x: Math.round(screenX - ratioX * nextWidth),
    y: Math.round(screenY - ratioY * nextHeight),
    width: nextWidth,
    height: nextHeight,
  };
}

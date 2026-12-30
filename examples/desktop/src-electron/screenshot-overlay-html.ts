import { OVERLAY_THEME_CSS } from './generated/overlay-theme';

export function createScreenshotOverlayHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <style>
${OVERLAY_THEME_CSS}
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; cursor: crosshair; user-select: none; -webkit-user-select: none; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif; }
    #dim { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.28); pointer-events: none; }
    #dim[hidden] { display: none; }
    #start-hint { position: fixed; left: 50%; top: 18px; transform: translateX(-50%); z-index: 20; pointer-events: none; padding: 6px 14px; border-radius: 999px; background: rgba(15, 23, 42, 0.86); color: #f8fafc; border: 1px solid rgba(255, 255, 255, 0.16); font: 500 12px/1.4 sans-serif; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.32); white-space: nowrap; }
    #start-hint[hidden] { display: none; }
    #box { position: fixed; display: none; border: 1.5px solid #fff; box-shadow: 0 0 0 100vmax rgba(15, 23, 42, 0.28), 0 0 0 1px var(--accent-default, rgba(14, 165, 233, 0.88)); box-sizing: border-box; }
    #box.is-adjusting { cursor: move; }
    #draw { display: none; width: 100%; height: 100%; touch-action: none; -webkit-user-drag: none; }
    #size { position: absolute; left: 0; bottom: calc(100% + 6px); padding: 2px 7px; border-radius: 6px; color: var(--text-primary, #fff); background: var(--bg-glass, rgba(15, 23, 42, 0.86)); font: 600 11px/1.4 monospace; letter-spacing: 0.02em; pointer-events: none; white-space: nowrap; }
    .sel-handle { position: absolute; display: none; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; background: #ffffff; border: 1.5px solid var(--accent-default, #0284c7); box-sizing: border-box; z-index: 6; }
    #box.is-adjusting .sel-handle { display: block; }
    .sel-handle[data-handle="nw"] { left: 0; top: 0; cursor: nwse-resize; }
    .sel-handle[data-handle="n"]  { left: 50%; top: 0; cursor: ns-resize; }
    .sel-handle[data-handle="ne"] { left: 100%; top: 0; cursor: nesw-resize; }
    .sel-handle[data-handle="e"]  { left: 100%; top: 50%; cursor: ew-resize; }
    .sel-handle[data-handle="se"] { left: 100%; top: 100%; cursor: nwse-resize; }
    .sel-handle[data-handle="s"]  { left: 50%; top: 100%; cursor: ns-resize; }
    .sel-handle[data-handle="sw"] { left: 0; top: 100%; cursor: nesw-resize; }
    .sel-handle[data-handle="w"]  { left: 0; top: 50%; cursor: ew-resize; }
    #editor { position: absolute; z-index: 8; display: none; min-width: 120px; max-width: 340px; min-height: 28px; max-height: 220px; padding: 4px 8px; border: 1.5px solid var(--accent-default, #0ea5e9); border-radius: 6px; background: var(--bg-glass, rgba(15, 23, 42, 0.94)); color: var(--text-primary, #fff); caret-color: var(--accent-default, #fff); font: 15px/1.4 sans-serif; outline: none; cursor: text; user-select: text; -webkit-user-select: text; resize: none; overflow: hidden; box-sizing: border-box; }
    #chrome { position: absolute; left: 0; top: calc(100% + 10px); display: flex; flex-direction: column; align-items: flex-start; gap: 5px; z-index: 12; }
    #tools { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; width: max-content; max-width: calc(100vw - 16px); padding: 4px 6px; border-radius: 10px; border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.14)); background: var(--bg-glass, rgba(15, 23, 42, 0.92)); box-shadow: var(--shadow-md, 0 10px 30px rgba(0, 0, 0, 0.34)); box-sizing: border-box; }
    #tools button { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; color: var(--text-secondary, #e2e8f0); background: transparent; border: 0; border-radius: 6px; padding: 0; font: 12px/1 sans-serif; cursor: pointer; white-space: nowrap; }
    #tools button svg { width: 15px; height: 15px; pointer-events: none; }
    #tools button:hover { background: var(--bg-surface-3, rgba(255, 255, 255, 0.12)); color: #fff; }
    #tools button[data-active="true"] { color: #fff; background: var(--accent-default, #0284c7); }
    .tool-sep { width: 1px; height: 18px; margin: 0 3px; background: var(--border-subtle, rgba(255, 255, 255, 0.16)); flex-shrink: 0; }
    #sizes { display: inline-flex; align-items: center; gap: 2px; }
    #sizes button { width: 22px; height: 24px; font: 600 10px/1 monospace; }
    #colors { display: flex; align-items: center; flex: 0 0 auto; flex-wrap: nowrap; gap: 4px; margin: 0 2px; }
    #colors button { width: 16px; height: 16px; padding: 0; border-radius: 50%; border: 2px solid transparent; }
    #colors button[data-active="true"] { border-color: #fff; transform: scale(1.1); }
    #save { color: var(--text-primary, #f8fafc); }
    #accept, #dismiss { font: 700 15px/1 sans-serif; width: 28px; }
    #accept { color: var(--status-ok, #4ade80); }
    #dismiss { color: var(--status-danger, #f87171); }
    #hint { padding: 3px 8px; border-radius: 999px; color: var(--text-muted, #cbd5e1); background: var(--bg-glass, rgba(15, 23, 42, 0.85)); font: 11px/1.4 sans-serif; white-space: nowrap; }
    #loupe { position: fixed; z-index: 25; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 5px; border-radius: 10px; border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.25)); background: var(--bg-glass, rgba(15, 23, 42, 0.94)); box-shadow: var(--shadow-md, 0 10px 30px rgba(0, 0, 0, 0.4)); }
    #loupe[hidden] { display: none; }
    #loupe-canvas { width: 99px; height: 99px; border-radius: 6px; border: 1px solid rgba(255, 255, 255, 0.22); image-rendering: pixelated; }
    #loupe-pos { font: 500 10px/1.2 monospace; color: var(--text-muted, #cbd5e1); }
    #loupe-hex { font: 700 11px/1.2 monospace; color: var(--text-primary, #f8fafc); }
    #loupe-tip { font: 500 10px/1.2 sans-serif; color: var(--text-muted, #94a3b8); }
  </style>
</head>
<body>
  <div id="dim"></div>
  <div id="start-hint">拖拽框选 · 单击识别窗口 · C 复制色值 · 右键 / Esc 取消</div>
  <div id="box" role="img" aria-label="截图选区">
    <canvas id="draw"></canvas>
    <div id="size" hidden></div>
    <div class="sel-handle" data-handle="nw"></div>
    <div class="sel-handle" data-handle="n"></div>
    <div class="sel-handle" data-handle="ne"></div>
    <div class="sel-handle" data-handle="e"></div>
    <div class="sel-handle" data-handle="se"></div>
    <div class="sel-handle" data-handle="s"></div>
    <div class="sel-handle" data-handle="sw"></div>
    <div class="sel-handle" data-handle="w"></div>
    <textarea id="editor" rows="1" aria-label="输入文字" placeholder="输入文字，Enter 确认 / Shift+Enter 换行"></textarea>
    <div id="chrome" hidden>
      <div id="tools">
        <button type="button" data-tool="select" title="选择/移动 (V)" aria-label="选择"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 4 7 16 2.5-6.5L20 11z"/></svg></button>
        <button type="button" data-tool="rect" data-active="true" title="矩形 (1)" aria-label="矩形"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="5" width="16" height="14" rx="2"/></svg></button>
        <button type="button" data-tool="ellipse" title="椭圆 (2)" aria-label="椭圆"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="12" rx="8" ry="6"/></svg></button>
        <button type="button" data-tool="line" title="直线 (3)" aria-label="直线"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 19 19 5"/></svg></button>
        <button type="button" data-tool="arrow" title="箭头 (4)" aria-label="箭头"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5M11 5h8v8"/></svg></button>
        <button type="button" data-tool="pen" title="画笔 (5)" aria-label="画笔"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>
        <button type="button" data-tool="highlighter" title="荧光笔 (6)" aria-label="荧光笔"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 11-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/></svg></button>
        <button type="button" data-tool="text" title="文字 (7)" aria-label="文字"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 6h14M12 6v13M9 19h6"/></svg></button>
        <button type="button" data-tool="step" title="序号 (8)" aria-label="序号"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M11 9h1.5v6M10.5 15h4" stroke-linecap="round"/></svg></button>
        <button type="button" data-tool="spotlight" title="聚光灯 (9)" aria-label="聚光灯"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2" stroke-linecap="round"/></svg></button>
        <button type="button" data-tool="mosaic" title="马赛克 (M)" aria-label="马赛克"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/></svg></button>
        <button type="button" data-tool="blur" title="模糊 (B)" aria-label="模糊"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 3"><circle cx="12" cy="12" r="8"/></svg></button>
        <button type="button" data-tool="censor" title="打码 (X)" aria-label="打码"><svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="7" width="16" height="10" rx="2"/></svg></button>
        <button type="button" data-tool="eyedropper" title="取色 (I)" aria-label="取色"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14 7 3 3M5 19l4-1 9.5-9.5a2.1 2.1 0 0 0-3-3L6 15l-1 4Z"/></svg></button>
        <span class="tool-sep" aria-hidden="true"></span>
        <div id="sizes" aria-label="粗细">
          <button type="button" data-size="sm" title="细">S</button>
          <button type="button" data-size="md" data-active="true" title="中">M</button>
          <button type="button" data-size="lg" title="粗">L</button>
        </div>
        <div id="colors">
          <button type="button" data-color="#ff3b30" data-active="true" style="background:#ff3b30" aria-label="红色"></button>
          <button type="button" data-color="#ff9500" style="background:#ff9500" aria-label="橙色"></button>
          <button type="button" data-color="#ffcc00" style="background:#ffcc00" aria-label="黄色"></button>
          <button type="button" data-color="#34c759" style="background:#34c759" aria-label="绿色"></button>
          <button type="button" data-color="#0a84ff" style="background:#0a84ff" aria-label="蓝色"></button>
          <button type="button" data-color="#ffffff" style="background:#ffffff" aria-label="白色"></button>
        </div>
        <span class="tool-sep" aria-hidden="true"></span>
        <button type="button" id="undo" title="撤销 (Ctrl+Z)" aria-label="撤销"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg></button>
        <button type="button" id="redo" title="重做 (Ctrl+Y)" aria-label="重做"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg></button>
        <button type="button" id="pin" title="贴在屏幕上 (F3)" aria-label="贴在屏幕上"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 17 5-5V4H7v8Z"/><path d="M12 17v5M9 4h6"/></svg></button>
        <button type="button" id="save" title="保存 (Ctrl+S)" aria-label="保存"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg></button>
        <button type="button" id="accept" title="复制 (Enter / 双击)" aria-label="复制">✓</button>
        <button type="button" id="dismiss" title="取消 (Esc / 右键)" aria-label="取消">✕</button>
      </div>
      <div id="hint">Enter 复制 · Ctrl+S 保存 · C 取色 · Ctrl+Z 撤销 · Esc 取消</div>
    </div>
  </div>
  <div id="loupe" hidden>
    <canvas id="loupe-canvas" width="99" height="99"></canvas>
    <span id="loupe-pos">0, 0</span>
    <span id="loupe-hex">#000000</span>
    <span id="loupe-tip">C 复制色值</span>
  </div>
  <script>
    const api = window.screenshotOverlay;
    const dim = document.getElementById('dim');
    const startHint = document.getElementById('start-hint');
    const box = document.getElementById('box');
    const hint = document.getElementById('hint');
    const chrome = document.getElementById('chrome');
    const tools = document.getElementById('tools');
    const sizes = document.getElementById('sizes');
    const colors = document.getElementById('colors');
    const size = document.getElementById('size');
    const editor = document.getElementById('editor');
    const canvas = document.getElementById('draw');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const loupe = document.getElementById('loupe');
    const loupeCanvas = document.getElementById('loupe-canvas');
    const loupeCtx = loupeCanvas ? loupeCanvas.getContext('2d') : null;
    const loupePos = document.getElementById('loupe-pos');
    const loupeHex = document.getElementById('loupe-hex');
    const loupeTip = document.getElementById('loupe-tip');

    const backdropCanvas = document.createElement('canvas');
    const backdropCtx = backdropCanvas.getContext('2d', { willReadFrequently: true });
    const baseCanvas = document.createElement('canvas');
    const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
    const committedCanvas = document.createElement('canvas');
    const committedCtx = committedCanvas.getContext('2d', { willReadFrequently: true });
    let backdropReady = false;
    let committedDirty = true;
    let cachedCanvasRect = null;
    let moveRafId = null;
    let pendingMoveEvent = null;
    let lastShiftKey = false;

    const DRAG_THRESHOLD = 6;
    let drag = null;
    let adjustDrag = null;
    let adjustedRect = null;
    let adjusting = false;
    let freeDrag = false;
    let hoverRect = null;
    let hoverToken = 0;
    let hoverPending = false;
    let hoverQueued = null;
    let dragToken = 0;
    let remoteHold = false;
    let drawStart = null;
    let drawCurrent = null;
    let drawHeld = false;
    let frozen = false;
    let pending = false;
    let baseReady = false;
    let lastHoverHex = null;
    let tool = 'rect';
    let color = '#ff3b30';
    let sizeKey = 'md';
    let annotations = [];
    let undoStack = [];
    let redoStack = [];
    let selectedIndex = -1;
    let moveItemState = null;
    let currentPenPoints = null;
    let editing = null;
    let pendingEditor = null;

    const SIZE_MULT = { sm: 0.7, md: 1, lg: 1.65 };

    function cloneAnnotations(list) {
      return JSON.parse(JSON.stringify(list));
    }

    function snapshotForUndo(list) {
      undoStack.push(cloneAnnotations(list === undefined ? annotations : list));
      if (undoStack.length > 50) undoStack.shift();
      redoStack = [];
    }

    function refreshCanvasRect() {
      cachedCanvasRect = canvas.getBoundingClientRect();
      return cachedCanvasRect;
    }

    function getCanvasRect() {
      if (!cachedCanvasRect || cachedCanvasRect.width <= 0 || cachedCanvasRect.height <= 0) {
        return refreshCanvasRect();
      }
      return cachedCanvasRect;
    }

    function constrainEndPoint(activeTool, start, end, shiftKey) {
      if (!shiftKey || !start || !end) return end;
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      if (activeTool === 'rect' || activeTool === 'ellipse') {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        return {
          x: start.x + (dx >= 0 ? side : -side),
          y: start.y + (dy >= 0 ? side : -side),
        };
      }
      if (activeTool === 'line' || activeTool === 'arrow') {
        const dist = Math.hypot(dx, dy);
        if (dist < 1) return end;
        const snapped = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        return {
          x: start.x + Math.cos(snapped) * dist,
          y: start.y + Math.sin(snapped) * dist,
        };
      }
      return end;
    }

    function clearActiveToolUi() {
      for (const item of tools.querySelectorAll('[data-tool]')) {
        item.dataset.active = 'false';
      }
    }

    function setActiveToolUi(nextTool) {
      tool = nextTool;
      if (loupe && frozen && tool !== 'eyedropper') {
        loupe.hidden = true;
      }
      if (tool !== 'select') {
        selectedIndex = -1;
      }
      for (const item of tools.querySelectorAll('[data-tool]')) {
        item.dataset.active = item.dataset.tool === nextTool ? 'true' : 'false';
      }
      if (frozen && baseReady) renderAll();
    }

    function setActiveSizeUi(nextSize) {
      sizeKey = nextSize;
      for (const item of sizes.querySelectorAll('[data-size]')) {
        item.dataset.active = item.dataset.size === nextSize ? 'true' : 'false';
      }
      if (selectedIndex >= 0 && annotations[selectedIndex]) {
        snapshotForUndo();
        annotations[selectedIndex].sizeKey = nextSize;
        committedDirty = true;
        renderAll();
      }
    }

    function setActiveColorUi(nextColor) {
      color = nextColor;
      for (const item of colors.querySelectorAll('[data-color]')) {
        item.dataset.active = item.dataset.color.toLowerCase() === nextColor.toLowerCase() ? 'true' : 'false';
      }
      if (selectedIndex >= 0 && annotations[selectedIndex]) {
        snapshotForUndo();
        annotations[selectedIndex].color = nextColor;
        committedDirty = true;
        renderAll();
      }
    }

    function placeChrome() {
      const rect = box.getBoundingClientRect();
      if (!chrome.hidden) {
        tools.style.width = 'max-content';
        const contentWidth = tools.offsetWidth;
        const limit = Math.max(220, Math.min(window.innerWidth - 16, Math.max(contentWidth, Math.round(rect.width))));
        tools.style.width = contentWidth > limit ? limit + 'px' : 'max-content';
      }
      const chromeHeight = chrome.offsetHeight || 68;
      const chromeWidth = chrome.offsetWidth || Math.round(rect.width) || 360;
      const below = window.innerHeight - rect.bottom;
      if (below < chromeHeight + 12 && rect.top > chromeHeight + 12) {
        chrome.style.top = 'auto';
        chrome.style.bottom = 'calc(100% + 10px)';
      } else {
        chrome.style.top = 'calc(100% + 10px)';
        chrome.style.bottom = 'auto';
      }
      if (rect.left + chromeWidth > window.innerWidth - 8) {
        chrome.style.left = 'auto';
        chrome.style.right = '0';
        chrome.style.alignItems = 'flex-end';
      } else {
        chrome.style.left = '0';
        chrome.style.right = 'auto';
        chrome.style.alignItems = 'flex-start';
      }
    }

    function syncStartHint() {
      if (!startHint) return;
      startHint.hidden = Boolean(frozen || adjusting || drag || !chrome.hidden);
    }

    function paint(rect) {
      if (!rect) {
        box.style.display = 'none';
        box.classList.remove('is-adjusting');
        dim.hidden = false;
        size.hidden = true;
        syncStartHint();
        return;
      }
      dim.hidden = true;
      box.style.display = 'block';
      box.classList.toggle('is-adjusting', adjusting && !frozen);
      box.style.left = rect.x + 'px';
      box.style.top = rect.y + 'px';
      box.style.width = rect.width + 'px';
      box.style.height = rect.height + 'px';
      size.hidden = false;
      if (rect.pixelWidth && rect.pixelHeight) {
        size.textContent = Math.round(rect.pixelWidth) + ' × ' + Math.round(rect.pixelHeight);
      } else {
        const dpr = window.devicePixelRatio || 1;
        size.textContent = Math.round(rect.width * dpr) + ' × ' + Math.round(rect.height * dpr);
      }
      cachedCanvasRect = null;
      syncStartHint();
      placeChrome();
    }

    function normalize(x1, y1, x2, y2, lockSquare) {
      let dx = x2 - x1;
      let dy = y2 - y1;
      if (lockSquare) {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        dx = dx >= 0 ? side : -side;
        dy = dy >= 0 ? side : -side;
      }
      const x = Math.min(x1, x1 + dx);
      const y = Math.min(y1, y1 + dy);
      const width = Math.abs(dx);
      const height = Math.abs(dy);
      if (width < 2 || height < 2) return null;
      return {
        x: Math.max(0, x),
        y: Math.max(0, y),
        width: Math.min(window.innerWidth - Math.max(0, x), width),
        height: Math.min(window.innerHeight - Math.max(0, y), height),
      };
    }

    function applyAdjust(rect, kind, dx, dy, lockSquare) {
      const minSize = 4;
      const maxW = window.innerWidth;
      const maxH = window.innerHeight;
      if (kind === 'move') {
        const x = Math.max(0, Math.min(maxW - rect.width, rect.x + dx));
        const y = Math.max(0, Math.min(maxH - rect.height, rect.y + dy));
        return { x, y, width: rect.width, height: rect.height };
      }
      let left = rect.x;
      let top = rect.y;
      let right = rect.x + rect.width;
      let bottom = rect.y + rect.height;
      if (kind.includes('w')) left = Math.max(0, Math.min(right - minSize, left + dx));
      if (kind.includes('e')) right = Math.min(maxW, Math.max(left + minSize, right + dx));
      if (kind.includes('n')) top = Math.max(0, Math.min(bottom - minSize, top + dy));
      if (kind.includes('s')) bottom = Math.min(maxH, Math.max(top + minSize, bottom + dy));
      if (lockSquare && (kind === 'nw' || kind === 'ne' || kind === 'sw' || kind === 'se')) {
        let side = Math.max(minSize, Math.max(right - left, bottom - top));
        const availW = kind.includes('w') ? right : maxW - left;
        const availH = kind.includes('n') ? bottom : maxH - top;
        side = Math.min(side, availW, availH);
        if (kind.includes('w')) left = right - side; else right = left + side;
        if (kind.includes('n')) top = bottom - side; else bottom = top + side;
      }
      return {
        x: Math.round(left),
        y: Math.round(top),
        width: Math.max(minSize, Math.round(right - left)),
        height: Math.max(minSize, Math.round(bottom - top)),
      };
    }

    async function refreshHover(x, y) {
      if (!api.windowAtPoint || frozen || adjusting || drag || remoteHold) return;
      hoverQueued = { x, y };
      if (hoverPending) return;
      hoverPending = true;
      while (hoverQueued && !frozen && !adjusting && !drag && !remoteHold) {
        const point = hoverQueued;
        hoverQueued = null;
        const token = ++hoverToken;
        let rect = null;
        try {
          rect = await api.windowAtPoint(point.x, point.y);
        } catch (error) {
          rect = null;
        }
        if (token !== hoverToken || frozen || adjusting || drag) break;
        hoverRect = rect && rect.width >= 2 && rect.height >= 2 ? rect : null;
        if (!drag) paint(hoverRect);
      }
      hoverPending = false;
    }

    function bitmapPoint(event) {
      const bounds = getCanvasRect();
      return {
        x: (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width),
        y: (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height),
      };
    }

    function sampleHexFromContext(targetCtx, w, h, px, py) {
      const cx = Math.max(0, Math.min(w - 1, Math.floor(px)));
      const cy = Math.max(0, Math.min(h - 1, Math.floor(py)));
      const data = targetCtx.getImageData(cx, cy, 1, 1).data;
      const toHex = (value) => value.toString(16).padStart(2, '0');
      return ('#' + toHex(data[0]) + toHex(data[1]) + toHex(data[2])).toUpperCase();
    }

    function updateLoupe(clientX, clientY, sourceCanvas, sourceCtx, px, py, tipText) {
      if (!loupe || !loupeCtx || !loupeHex || !sourceCanvas.width || !sourceCanvas.height) {
        if (loupe) loupe.hidden = true;
        return;
      }
      const patchSize = 11;
      const half = Math.floor(patchSize / 2);
      const cx = Math.max(0, Math.min(sourceCanvas.width - 1, Math.floor(px)));
      const cy = Math.max(0, Math.min(sourceCanvas.height - 1, Math.floor(py)));
      const sx = Math.max(0, Math.min(sourceCanvas.width - patchSize, cx - half));
      const sy = Math.max(0, Math.min(sourceCanvas.height - patchSize, cy - half));
      const sw = Math.min(patchSize, sourceCanvas.width);
      const sh = Math.min(patchSize, sourceCanvas.height);
      loupeCtx.imageSmoothingEnabled = false;
      loupeCtx.fillStyle = '#090b10';
      loupeCtx.fillRect(0, 0, loupeCanvas.width, loupeCanvas.height);
      loupeCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, loupeCanvas.width, loupeCanvas.height);
      const cell = loupeCanvas.width / Math.max(1, sw);
      loupeCtx.strokeStyle = '#ffffff';
      loupeCtx.lineWidth = 1.5;
      loupeCtx.strokeRect((cx - sx) * cell, (cy - sy) * cell, cell, cell);
      const hex = sampleHexFromContext(sourceCtx, sourceCanvas.width, sourceCanvas.height, cx, cy);
      lastHoverHex = hex;
      loupeHex.textContent = hex;
      if (loupePos) loupePos.textContent = cx + ', ' + cy;
      if (loupeTip) loupeTip.textContent = tipText || 'C 复制色值';
      const left = clientX + 20 + 114 > window.innerWidth ? clientX - 126 : clientX + 20;
      const top = clientY + 20 + 150 > window.innerHeight ? clientY - 156 : clientY + 20;
      loupe.style.left = Math.max(8, left) + 'px';
      loupe.style.top = Math.max(8, top) + 'px';
      loupe.hidden = false;
    }

    function pixelate(start, end, targetCtx) {
      const g = targetCtx || ctx;
      const x = Math.max(0, Math.floor(Math.min(start.x, end.x)));
      const y = Math.max(0, Math.floor(Math.min(start.y, end.y)));
      const width = Math.min(canvas.width - x, Math.ceil(Math.abs(end.x - start.x)));
      const height = Math.min(canvas.height - y, Math.ceil(Math.abs(end.y - start.y)));
      if (width < 4 || height < 4) return false;
      const block = Math.max(8, Math.round(Math.min(width, height) / 12));
      const image = g.getImageData(x, y, width, height);
      const data = image.data;
      for (let by = 0; by < height; by += block) {
        for (let bx = 0; bx < width; bx += block) {
          const origin = (by * width + bx) * 4;
          const red = data[origin];
          const green = data[origin + 1];
          const blue = data[origin + 2];
          const alpha = data[origin + 3];
          for (let iy = 0; iy < block && by + iy < height; iy += 1) {
            for (let ix = 0; ix < block && bx + ix < width; ix += 1) {
              const pixel = ((by + iy) * width + (bx + ix)) * 4;
              data[pixel] = red;
              data[pixel + 1] = green;
              data[pixel + 2] = blue;
              data[pixel + 3] = alpha;
            }
          }
        }
      }
      g.putImageData(image, x, y);
      return true;
    }

    function applyBlur(start, end, targetCtx) {
      const g = targetCtx || ctx;
      const x = Math.max(0, Math.floor(Math.min(start.x, end.x)));
      const y = Math.max(0, Math.floor(Math.min(start.y, end.y)));
      const width = Math.min(canvas.width - x, Math.ceil(Math.abs(end.x - start.x)));
      const height = Math.min(canvas.height - y, Math.ceil(Math.abs(end.y - start.y)));
      if (width < 4 || height < 4) return false;
      g.save();
      g.beginPath();
      g.rect(x, y, width, height);
      g.clip();
      g.filter = 'blur(8px)';
      g.drawImage(baseCanvas, 0, 0);
      g.filter = 'none';
      g.restore();
      return true;
    }

    function strokeScale(itemSizeKey) {
      const base = Math.max(2, canvas.width / 400);
      return base * (SIZE_MULT[itemSizeKey || sizeKey] || 1);
    }

    function itemBounds(item) {
      if (item.type === 'pen' || item.type === 'highlighter') {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of item.points) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        return { x: minX - 8, y: minY - 8, w: Math.max(16, maxX - minX + 16), h: Math.max(16, maxY - minY + 16) };
      }
      if (item.type === 'step') {
        const r = Math.max(13, Math.round(14 * strokeScale(item.sizeKey) / 2));
        return { x: item.x - r, y: item.y - r, w: r * 2, h: r * 2 };
      }
      if (item.type === 'text') {
        const lines = String(item.text || '').split('\\n');
        const fontPx = Math.max(15, Math.round(15 * (Math.max(1, canvas.width / Math.max(1, getCanvasRect().width))) * (SIZE_MULT[item.sizeKey || sizeKey] || 1)));
        const maxLen = lines.reduce((m, l) => Math.max(m, l.length), 2);
        return { x: item.x - 4, y: item.y - 4, w: maxLen * fontPx * 0.72 + 16, h: lines.length * fontPx * 1.4 + 12 };
      }
      const x = Math.min(item.start.x, item.end.x);
      const y = Math.min(item.start.y, item.end.y);
      return { x: x - 4, y: y - 4, w: Math.max(12, Math.abs(item.end.x - item.start.x) + 8), h: Math.max(12, Math.abs(item.end.y - item.start.y) + 8) };
    }

    function drawItem(item, stepIndex, targetCtx) {
      const g = targetCtx || ctx;
      const lw = strokeScale(item.sizeKey);
      g.save();
      g.strokeStyle = item.color;
      g.fillStyle = item.color;
      g.lineWidth = lw;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      if (item.type === 'rect') {
        g.strokeRect(Math.min(item.start.x, item.end.x), Math.min(item.start.y, item.end.y), Math.abs(item.end.x - item.start.x), Math.abs(item.end.y - item.start.y));
      } else if (item.type === 'ellipse') {
        const w = Math.abs(item.end.x - item.start.x);
        const h = Math.abs(item.end.y - item.start.y);
        g.beginPath();
        g.ellipse(Math.min(item.start.x, item.end.x) + w / 2, Math.min(item.start.y, item.end.y) + h / 2, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
        g.stroke();
      } else if (item.type === 'line') {
        g.beginPath();
        g.moveTo(item.start.x, item.start.y);
        g.lineTo(item.end.x, item.end.y);
        g.stroke();
      } else if (item.type === 'arrow') {
        const angle = Math.atan2(item.end.y - item.start.y, item.end.x - item.start.x);
        const head = Math.max(10, Math.hypot(item.end.x - item.start.x, item.end.y - item.start.y) * 0.18);
        g.beginPath();
        g.moveTo(item.start.x, item.start.y);
        g.lineTo(item.end.x, item.end.y);
        g.stroke();
        g.beginPath();
        g.moveTo(item.end.x, item.end.y);
        g.lineTo(item.end.x - head * Math.cos(angle - 0.45), item.end.y - head * Math.sin(angle - 0.45));
        g.lineTo(item.end.x - head * Math.cos(angle + 0.45), item.end.y - head * Math.sin(angle + 0.45));
        g.closePath();
        g.fill();
      } else if ((item.type === 'pen' || item.type === 'highlighter') && item.points.length > 0) {
        if (item.type === 'highlighter') {
          g.globalAlpha = 0.35;
          g.lineWidth = lw * 5;
        }
        g.beginPath();
        g.moveTo(item.points[0].x, item.points[0].y);
        for (let i = 1; i < item.points.length; i += 1) {
          g.lineTo(item.points[i].x, item.points[i].y);
        }
        g.stroke();
      } else if (item.type === 'censor') {
        g.fillStyle = '#000000';
        g.fillRect(Math.min(item.start.x, item.end.x), Math.min(item.start.y, item.end.y), Math.abs(item.end.x - item.start.x), Math.abs(item.end.y - item.start.y));
      } else if (item.type === 'mosaic') {
        pixelate(item.start, item.end, g);
      } else if (item.type === 'blur') {
        applyBlur(item.start, item.end, g);
      } else if (item.type === 'step') {
        const displayScale = Math.max(1, canvas.width / Math.max(1, getCanvasRect().width));
        const radius = Math.max(13, Math.round(13 * displayScale * (SIZE_MULT[item.sizeKey || sizeKey] || 1)));
        g.fillStyle = item.color;
        g.beginPath();
        g.arc(item.x, item.y, radius, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = Math.max(2, Math.round(2 * displayScale));
        g.strokeStyle = '#ffffff';
        g.stroke();
        g.fillStyle = item.color.toLowerCase() === '#ffffff' ? '#090b10' : '#ffffff';
        g.font = '700 ' + Math.max(13, Math.round(13 * displayScale * (SIZE_MULT[item.sizeKey || sizeKey] || 1))) + 'px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(stepIndex), item.x, item.y + 1);
      } else if (item.type === 'text') {
        const displayScale = Math.max(1, canvas.width / Math.max(1, getCanvasRect().width));
        const fontPx = Math.max(15, Math.round(15 * displayScale * (SIZE_MULT[item.sizeKey || sizeKey] || 1)));
        const lines = String(item.text || '').split('\\n');
        g.font = '600 ' + fontPx + 'px sans-serif';
        g.textBaseline = 'top';
        const lineH = fontPx * 1.38;
        let maxW = 0;
        for (const line of lines) maxW = Math.max(maxW, g.measureText(line).width);
        g.fillStyle = item.color.toLowerCase() === '#ffffff' ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.82)';
        const padX = Math.round(6 * displayScale);
        const padY = Math.round(3 * displayScale);
        g.fillRect(item.x - padX, item.y - padY, maxW + padX * 2, lines.length * lineH + padY * 2);
        g.fillStyle = item.color;
        for (let i = 0; i < lines.length; i += 1) {
          g.fillText(lines[i], item.x, item.y + i * lineH);
        }
      }
      g.restore();
    }

    let committedStepCount = 0;

    function rebuildCommittedLayer() {
      if (!baseReady || !canvas.width || !committedCtx) return;
      if (committedCanvas.width !== canvas.width || committedCanvas.height !== canvas.height) {
        committedCanvas.width = canvas.width;
        committedCanvas.height = canvas.height;
      }
      committedCtx.clearRect(0, 0, committedCanvas.width, committedCanvas.height);
      committedCtx.drawImage(baseCanvas, 0, 0);

      const spotlights = annotations.filter((it) => it.type === 'spotlight');
      if (spotlights.length > 0) {
        committedCtx.save();
        committedCtx.beginPath();
        committedCtx.rect(0, 0, committedCanvas.width, committedCanvas.height);
        for (const sp of spotlights) {
          const x = Math.min(sp.start.x, sp.end.x);
          const y = Math.min(sp.start.y, sp.end.y);
          const w = Math.abs(sp.end.x - sp.start.x);
          const h = Math.abs(sp.end.y - sp.start.y);
          if (w > 2 && h > 2) committedCtx.rect(x, y, w, h);
        }
        committedCtx.fillStyle = 'rgba(0, 0, 0, 0.52)';
        committedCtx.fill('evenodd');
        committedCtx.restore();
      }

      let stepIdx = 0;
      for (const item of annotations) {
        if (item.type === 'spotlight') continue;
        if (item.type === 'step') {
          stepIdx += 1;
          drawItem(item, stepIdx, committedCtx);
        } else {
          drawItem(item, 0, committedCtx);
        }
      }
      committedStepCount = stepIdx;
      committedDirty = false;
    }

    function renderAll(previewItem, hideSelectionBox) {
      if (!baseReady || !canvas.width) return;
      if (previewItem && previewItem.type === 'spotlight') {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(baseCanvas, 0, 0);
        const allItems = annotations.concat([previewItem]);
        const spotlights = allItems.filter((it) => it.type === 'spotlight');
        if (spotlights.length > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, canvas.width, canvas.height);
          for (const sp of spotlights) {
            const x = Math.min(sp.start.x, sp.end.x);
            const y = Math.min(sp.start.y, sp.end.y);
            const w = Math.abs(sp.end.x - sp.start.x);
            const h = Math.abs(sp.end.y - sp.start.y);
            if (w > 2 && h > 2) ctx.rect(x, y, w, h);
          }
          ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
          ctx.fill('evenodd');
          ctx.restore();
        }
        let stepIdx = 0;
        for (const item of allItems) {
          if (item.type === 'spotlight') continue;
          if (item.type === 'step') {
            stepIdx += 1;
            drawItem(item, stepIdx, ctx);
          } else {
            drawItem(item, 0, ctx);
          }
        }
        return;
      }

      if (committedDirty) rebuildCommittedLayer();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(committedCanvas, 0, 0);
      if (previewItem) {
        drawItem(previewItem, previewItem.type === 'step' ? committedStepCount + 1 : 0, ctx);
      }

      if (!hideSelectionBox && selectedIndex >= 0 && annotations[selectedIndex]) {
        const b = itemBounds(annotations[selectedIndex]);
        ctx.save();
        ctx.strokeStyle = '#0ea5e9';
        ctx.lineWidth = Math.max(1.5, canvas.width / 600);
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.restore();
      }
    }

    function pushAnnotation(item) {
      snapshotForUndo();
      annotations.push(item);
      if (annotations.length > 100) annotations.shift();
      committedDirty = true;
      renderAll();
    }

    function undo() {
      if (undoStack.length === 0) return;
      redoStack.push(cloneAnnotations(annotations));
      annotations = undoStack.pop() || [];
      selectedIndex = -1;
      committedDirty = true;
      renderAll();
    }

    function redo() {
      if (redoStack.length === 0) return;
      undoStack.push(cloneAnnotations(annotations));
      annotations = redoStack.pop() || [];
      selectedIndex = -1;
      committedDirty = true;
      renderAll();
    }

    function strokeShape(start, rawEnd, commit, shiftKey) {
      const end = constrainEndPoint(tool, start, rawEnd, shiftKey ?? lastShiftKey);
      if (tool === 'mosaic') {
        if (committedDirty) rebuildCommittedLayer();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(committedCanvas, 0, 0);
      }
      if (tool === 'censor') {
        const preview = { type: 'censor', start, end, color, sizeKey };
        if (commit) pushAnnotation(preview);
        else renderAll(preview);
        return;
      } else if (tool === 'mosaic') {
        if (!pixelate(start, end)) return;
        if (commit) pushAnnotation({ type: 'mosaic', start, end, color, sizeKey });
        return;
      }
      const preview = { type: tool, start, end, color, sizeKey };
      if (commit) pushAnnotation(preview);
      else renderAll(preview);
    }

    function commitText() {
      if (!editing) return;
      const value = editor.value.trim();
      const point = editing;
      editing = null;
      editor.style.display = 'none';
      editor.value = '';
      if (!value || !canvas.width) return;
      pushAnnotation({ type: 'text', x: point.x, y: point.y, text: value, color, sizeKey });
    }

    function openTextEditor(point) {
      const canvasRect = canvas.getBoundingClientRect();
      const boxRect = box.getBoundingClientRect();
      const scaleX = canvasRect.width / Math.max(1, canvas.width);
      const scaleY = canvasRect.height / Math.max(1, canvas.height);
      editing = point;
      editor.value = '';
      editor.style.display = 'block';
      editor.style.left = Math.max(0, Math.min(boxRect.width - 130, canvasRect.left - boxRect.left + point.x * scaleX)) + 'px';
      editor.style.top = Math.max(0, Math.min(boxRect.height - 34, canvasRect.top - boxRect.top + point.y * scaleY)) + 'px';
      editor.focus();
      setTimeout(() => editor.focus(), 0);
    }

    function hitTestAnnotation(point) {
      for (let i = annotations.length - 1; i >= 0; i -= 1) {
        const b = itemBounds(annotations[i]);
        if (point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h) {
          return i;
        }
      }
      return -1;
    }

    function translateAnnotation(item, dx, dy) {
      if (item.type === 'pen' || item.type === 'highlighter') {
        for (const p of item.points) { p.x += dx; p.y += dy; }
      } else if (item.type === 'step' || item.type === 'text') {
        item.x += dx;
        item.y += dy;
      } else {
        item.start.x += dx; item.start.y += dy;
        item.end.x += dx; item.end.y += dy;
      }
    }

    function cancelPendingMoveRaf() {
      if (moveRafId !== null) {
        cancelAnimationFrame(moveRafId);
        moveRafId = null;
      }
      pendingMoveEvent = null;
    }

    function finishAnnotate(end, shiftKey) {
      cancelPendingMoveRaf();
      if (!drawStart) return;
      const start = drawStart;
      const point = end || drawCurrent || start;
      const activeTool = tool;
      drawStart = null;
      drawCurrent = null;
      drawHeld = false;
      if (activeTool === 'select') {
        if (moveItemState && moveItemState.moved) {
          undoStack.push(moveItemState.before);
          if (undoStack.length > 50) undoStack.shift();
          redoStack = [];
        }
        moveItemState = null;
        return;
      }
      if (activeTool === 'eyedropper') {
        if (baseReady) {
          const picked = sampleHexFromContext(ctx, canvas.width, canvas.height, point.x, point.y);
          setActiveColorUi(picked);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            void navigator.clipboard.writeText(picked).catch(() => {});
          }
          hint.textContent = '已取色 ' + picked + '（已复制并设为画笔颜色）';
        }
        return;
      }
      if (activeTool === 'text') {
        if (baseReady) openTextEditor(point);
        else pendingEditor = point;
        return;
      }
      if (activeTool === 'step') {
        if (baseReady) pushAnnotation({ type: 'step', x: point.x, y: point.y, color, sizeKey });
        return;
      }
      if (activeTool === 'pen' || activeTool === 'highlighter') {
        const pts = currentPenPoints;
        currentPenPoints = null;
        if (pts && pts.length > 0) pushAnnotation({ type: activeTool, points: pts, color, sizeKey });
        return;
      }
      strokeShape(start, point, true, shiftKey);
    }

    function beginAnnotate(event) {
      lastShiftKey = Boolean(event.shiftKey);
      if (drawStart) {
        finishAnnotate(drawCurrent);
        return;
      }
      event.preventDefault();
      drawHeld = false;
      const pt = bitmapPoint(event);
      drawStart = pt;
      drawCurrent = pt;
      if (tool === 'select') {
        const hit = hitTestAnnotation(pt);
        selectedIndex = hit;
        if (hit >= 0) {
          moveItemState = {
            index: hit,
            lastX: pt.x,
            lastY: pt.y,
            moved: false,
            before: cloneAnnotations(annotations),
          };
        }
        renderAll();
        return;
      }
      if (tool === 'pen' || tool === 'highlighter') {
        currentPenPoints = [pt];
      }
    }

    function previewAnnotate(point, shiftKey) {
      drawCurrent = point;
      if (tool === 'select' && moveItemState) {
        const dx = point.x - moveItemState.lastX;
        const dy = point.y - moveItemState.lastY;
        if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
          moveItemState.moved = true;
        }
        moveItemState.lastX = point.x;
        moveItemState.lastY = point.y;
        translateAnnotation(annotations[moveItemState.index], dx, dy);
        committedDirty = true;
        renderAll();
        return;
      }
      if ((tool === 'pen' || tool === 'highlighter') && currentPenPoints) {
        currentPenPoints.push(point);
        renderAll({ type: tool, points: currentPenPoints, color, sizeKey });
        return;
      }
      if (tool !== 'text' && tool !== 'step' && tool !== 'eyedropper' && tool !== 'select') {
        strokeShape(drawStart, point, false, shiftKey);
      }
    }

    function showFrozen(result) {
      adjusting = false;
      adjustedRect = null;
      frozen = true;
      if (loupe) loupe.hidden = true;
      paint({
        x: result.dipX,
        y: result.dipY,
        width: result.dipWidth,
        height: result.dipHeight,
        pixelWidth: result.pixelWidth,
        pixelHeight: result.pixelHeight,
      });
      chrome.hidden = false;
      setActiveToolUi(tool);
      hint.textContent = 'Enter 复制 · Ctrl+S 保存 · 双击复制 · Ctrl+Z 撤销 · Esc 取消';
      placeChrome();
      return new Promise((resolve) => {
        const image = new Image();
        image.onload = () => {
          if (baseReady) {
            resolve(true);
            return;
          }
          baseCanvas.width = image.naturalWidth;
          baseCanvas.height = image.naturalHeight;
          baseCtx.drawImage(image, 0, 0);
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          canvas.style.display = 'block';
          annotations = [];
          undoStack = [];
          redoStack = [];
          selectedIndex = -1;
          baseReady = true;
          committedDirty = true;
          refreshCanvasRect();
          renderAll();
          if (pendingEditor) {
            openTextEditor(pendingEditor);
            pendingEditor = null;
          }
          resolve(true);
        };
        image.onerror = () => {
          hint.textContent = '截图解码失败';
          resolve(false);
        };
        image.src = 'data:image/png;base64,' + result.pngBase64;
      });
    }

    async function ensureFrozenForAction() {
      if (frozen) return baseReady || true;
      if (!adjusting || !adjustedRect) return false;
      pending = true;
      const result = await api.confirmSelection(adjustedRect);
      pending = false;
      if (!result || !result.ok) {
        hint.textContent = (result && result.message) || '截图失败';
        return false;
      }
      return await showFrozen(result);
    }

    async function pngBase64() {
      if (!frozen || !canvas.width) return undefined;
      renderAll(undefined, true);
      const url = canvas.toDataURL('image/png');
      renderAll();
      return url.slice(url.indexOf(',') + 1);
    }

    chrome.addEventListener('click', async (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      event.stopPropagation();
      if (editing) commitText();
      if (button.id === 'accept') {
        if (editing) commitText();
        if (!frozen && !(await ensureFrozenForAction())) return;
        await api.copyFrozen(await pngBase64());
        return;
      }
      if (button.id === 'save') {
        if (!frozen && !(await ensureFrozenForAction())) return;
        await api.saveFrozen(await pngBase64());
        return;
      }
      if (button.id === 'dismiss') {
        await api.cancel();
        return;
      }
      if (button.id === 'pin') {
        if (!frozen && !(await ensureFrozenForAction())) return;
        await api.pinFrozen(await pngBase64());
        return;
      }
      if (button.id === 'undo') {
        undo();
        return;
      }
      if (button.id === 'redo') {
        redo();
        return;
      }
      if (button.dataset.size) {
        setActiveSizeUi(button.dataset.size);
        return;
      }
      if (button.dataset.color) {
        setActiveColorUi(button.dataset.color);
        return;
      }
      if (!button.dataset.tool) return;
      if (!frozen && adjusting) {
        if (!(await ensureFrozenForAction())) return;
      }
      setActiveToolUi(button.dataset.tool);
    });

    function annotationHost(event) {
      const target = event.target;
      if (!target || target === editor) return null;
      if (target.closest && target.closest('#chrome')) return null;
      return target.closest ? target : canvas;
    }

    window.addEventListener('pointerdown', (event) => {
      if (!frozen || pending || event.button !== 0) return;
      const host = annotationHost(event);
      if (!host || !host.setPointerCapture) return;
      try { host.setPointerCapture(event.pointerId); } catch { /* The pointer can already be gone. */ }
    }, true);
    window.addEventListener('pointerup', (event) => {
      if (!frozen || !drawStart) return;
      if (event.button !== 0 && (event.buttons & 1) !== 0) return;
      finishAnnotate(bitmapPoint(event), event.shiftKey);
    }, true);
    window.addEventListener('pointercancel', (event) => {
      if (!frozen || !drawStart) return;
      finishAnnotate(bitmapPoint(event), event.shiftKey);
    }, true);
    window.addEventListener('resize', () => {
      cachedCanvasRect = null;
    });
    window.addEventListener('dragstart', (event) => {
      if (frozen) event.preventDefault();
    });
    window.addEventListener('blur', () => {
      if (frozen && drawStart) finishAnnotate(drawCurrent);
    });

    window.addEventListener('contextmenu', async (event) => {
      event.preventDefault();
      if (editing) {
        editing = null;
        editor.style.display = 'none';
        editor.value = '';
        return;
      }
      if (adjusting && !frozen) {
        adjusting = false;
        adjustedRect = null;
        chrome.hidden = true;
        paint(null);
        return;
      }
      await api.cancel();
    });

    window.addEventListener('dblclick', async (event) => {
      if (editing || event.target === editor) return;
      if (event.target.closest && event.target.closest('#chrome')) return;
      if (tool === 'step' && frozen) return;
      if (!box.contains(event.target)) return;
      if (!frozen && !(await ensureFrozenForAction())) return;
      await api.copyFrozen(await pngBase64());
    });

    window.addEventListener('wheel', (event) => {
      if (!frozen || editing) return;
      const order = ['sm', 'md', 'lg'];
      const idx = order.indexOf(sizeKey);
      const next = event.deltaY < 0 ? Math.min(2, idx + 1) : Math.max(0, idx - 1);
      if (next !== idx) setActiveSizeUi(order[next]);
    }, { passive: true });

    window.addEventListener('mousedown', (event) => {
      if (pending || event.button !== 0 || event.target === editor) return;
      if (editing) commitText();
      if (event.target.closest('#chrome')) return;
      if (frozen) {
        beginAnnotate(event);
        return;
      }
      if (adjusting && adjustedRect) {
        const handleEl = event.target.closest ? event.target.closest('.sel-handle') : null;
        if (handleEl && handleEl.dataset.handle) {
          event.preventDefault();
          adjustDrag = { kind: handleEl.dataset.handle, startX: event.clientX, startY: event.clientY, origin: Object.assign({}, adjustedRect) };
          return;
        }
        if (box.contains(event.target)) {
          event.preventDefault();
          adjustDrag = { kind: 'move', startX: event.clientX, startY: event.clientY, origin: Object.assign({}, adjustedRect) };
          return;
        }
        adjusting = false;
        adjustedRect = null;
        chrome.hidden = true;
      }
      drag = { x: event.clientX, y: event.clientY, cx: event.clientX, cy: event.clientY };
      freeDrag = false;
      remoteHold = false;
      chrome.hidden = true;
      syncStartHint();
      if (api.dragStart) void api.dragStart(event.clientX, event.clientY);
    });

    window.addEventListener('pointerenter', (event) => {
      if (!frozen && !adjusting && !drag && !remoteHold) {
        void refreshHover(event.clientX, event.clientY);
      }
    });

    function processMouseMove(event) {
      lastShiftKey = Boolean(event.shiftKey);
      if (frozen && baseReady) {
        if (tool === 'eyedropper') {
          const pt = bitmapPoint(event);
          updateLoupe(event.clientX, event.clientY, canvas, ctx, pt.x, pt.y, '点击取色并复制');
        } else if (loupe) {
          loupe.hidden = true;
        }
      } else if (!frozen && backdropReady && backdropCtx) {
        const allowAdjustLoupe = !adjusting || (adjustDrag && adjustDrag.kind !== 'move');
        if (allowAdjustLoupe && !event.overChrome) {
          const scaleX = backdropCanvas.width / Math.max(1, window.innerWidth);
          const scaleY = backdropCanvas.height / Math.max(1, window.innerHeight);
          updateLoupe(event.clientX, event.clientY, backdropCanvas, backdropCtx, event.clientX * scaleX, event.clientY * scaleY, 'C 复制色值 · 方向键微调');
        } else if (loupe) {
          loupe.hidden = true;
        }
      }

      if (frozen && drawStart) {
        const point = bitmapPoint(event);
        if ((event.buttons & 1) === 1) {
          drawHeld = true;
          previewAnnotate(point, event.shiftKey);
          return;
        }
        if ((event.buttons & 1) === 0 && drawHeld) {
          if (tool === 'pen' || tool === 'highlighter') previewAnnotate(point, event.shiftKey);
          finishAnnotate(point, event.shiftKey);
        }
        return;
      }

      if (adjustDrag && adjusting) {
        adjustedRect = applyAdjust(adjustDrag.origin, adjustDrag.kind, event.clientX - adjustDrag.startX, event.clientY - adjustDrag.startY, event.shiftKey);
        paint(adjustedRect);
        return;
      }

      if (!drag || frozen) {
        if (!frozen && !adjusting && !drag && !remoteHold) void refreshHover(event.clientX, event.clientY);
        return;
      }
      drag.cx = event.clientX;
      drag.cy = event.clientY;
      if (!freeDrag && Math.hypot(drag.cx - drag.x, drag.cy - drag.y) >= DRAG_THRESHOLD) {
        freeDrag = true;
      }
      if (!freeDrag) return;
      const local = normalize(drag.x, drag.y, drag.cx, drag.cy, event.shiftKey);
      if (!api.dragMove) {
        paint(local);
        return;
      }
      const token = ++dragToken;
      void api.dragMove().then((preview) => {
        if (token !== dragToken || !drag || frozen) return;
        if (preview && preview.cross) {
          paint(preview.local
            ? Object.assign({}, preview.local, {
              pixelWidth: preview.pixelWidth,
              pixelHeight: preview.pixelHeight,
            })
            : null);
          return;
        }
        paint(local);
      }).catch(() => {});
    }

    window.addEventListener('mousemove', (event) => {
      pendingMoveEvent = {
        clientX: event.clientX,
        clientY: event.clientY,
        buttons: event.buttons,
        shiftKey: event.shiftKey,
        overChrome: Boolean(event.target && event.target.closest && event.target.closest('#chrome')),
      };
      if (moveRafId !== null) return;
      moveRafId = requestAnimationFrame(() => {
        moveRafId = null;
        const latest = pendingMoveEvent;
        pendingMoveEvent = null;
        if (latest) processMouseMove(latest);
      });
    });

    window.addEventListener('mouseup', async (event) => {
      cancelPendingMoveRaf();
      if (frozen && drawStart && (event.button === 0 || (event.buttons & 1) === 0)) {
        finishAnnotate(bitmapPoint(event), event.shiftKey);
        return;
      }
      if (adjustDrag) {
        adjustDrag = null;
        return;
      }
      if (!drag || frozen || pending || event.button !== 0) return;
      const wasFree = freeDrag;
      const origin = drag;
      const endX = event.clientX;
      const endY = event.clientY;
      const shiftHeld = event.shiftKey;
      drag = null;
      freeDrag = false;
      dragToken += 1;
      const rect = wasFree ? normalize(origin.x, origin.y, endX, endY, shiftHeld) : hoverRect;
      if (wasFree && api.dragMove && api.confirmCross) {
        pending = true;
        let preview = null;
        try {
          preview = await api.dragMove();
        } catch (error) {
          preview = null;
        }
        if (preview && preview.cross) {
          let crossed = null;
          try {
            crossed = await api.confirmCross();
          } catch (error) {
            pending = false;
            paint(rect);
            chrome.hidden = false;
            hint.textContent = '截图失败';
            placeChrome();
            return;
          }
          if (crossed && crossed.ok) {
            pending = false;
            if (crossed.showHere === false) {
              paint(null);
              return;
            }
            showFrozen(crossed);
            return;
          }
          if (crossed && crossed.cross !== false) {
            pending = false;
            paint(rect || (preview.local
              ? Object.assign({}, preview.local, {
                pixelWidth: preview.pixelWidth,
                pixelHeight: preview.pixelHeight,
              })
              : null));
            chrome.hidden = false;
            hint.textContent = (crossed && crossed.message) || '截图失败';
            placeChrome();
            return;
          }
        }
        pending = false;
      }
      if (!rect) {
        paint(hoverRect);
        return;
      }
      if (backdropReady && !pending) {
        adjusting = true;
        adjustedRect = Object.assign({}, rect);
        if (loupe) loupe.hidden = true;
        clearActiveToolUi();
        paint(adjustedRect);
        chrome.hidden = false;
        hint.textContent = '拖拽边框调整选区 · 方向键 1px 微调 · 按 1-9 直接标注 · 双击或 Enter 复制 · Esc 取消';
        placeChrome();
        return;
      }
      pending = true;
      const result = await api.confirmSelection(rect);
      pending = false;
      if (!result || !result.ok) {
        paint(rect);
        chrome.hidden = false;
        hint.textContent = (result && result.message) || '截图失败';
        placeChrome();
        return;
      }
      showFrozen(result);
    });

    editor.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      event.stopPropagation();
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        commitText();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        editing = null;
        editor.style.display = 'none';
        editor.value = '';
      }
    });

    window.addEventListener('keydown', async (event) => {
      if (editing || event.target === editor) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        await api.cancel();
        return;
      }
      if (!frozen && (event.key === 'c' || event.key === 'C') && lastHoverHex && api.copyColor) {
        event.preventDefault();
        await api.copyColor(lastHoverHex);
        return;
      }
      const keyMap = {
        v: 'select', V: 'select',
        '1': 'rect', '2': 'ellipse', '3': 'line', '4': 'arrow', '5': 'pen',
        '6': 'highlighter', '7': 'text', '8': 'step', '9': 'spotlight',
        m: 'mosaic', M: 'mosaic', b: 'blur', B: 'blur', x: 'censor', X: 'censor',
        i: 'eyedropper', I: 'eyedropper',
      };
      if (adjusting && !frozen && adjustedRect) {
        if (!event.ctrlKey && !event.metaKey && !event.altKey && keyMap[event.key]) {
          event.preventDefault();
          const nextTool = keyMap[event.key];
          if (!(await ensureFrozenForAction())) return;
          setActiveToolUi(nextTool);
          return;
        }
        const step = event.shiftKey ? 10 : 1;
        if (event.key === 'ArrowLeft') { event.preventDefault(); adjustedRect = applyAdjust(adjustedRect, 'move', -step, 0, false); paint(adjustedRect); return; }
        if (event.key === 'ArrowRight') { event.preventDefault(); adjustedRect = applyAdjust(adjustedRect, 'move', step, 0, false); paint(adjustedRect); return; }
        if (event.key === 'ArrowUp') { event.preventDefault(); adjustedRect = applyAdjust(adjustedRect, 'move', 0, -step, false); paint(adjustedRect); return; }
        if (event.key === 'ArrowDown') { event.preventDefault(); adjustedRect = applyAdjust(adjustedRect, 'move', 0, step, false); paint(adjustedRect); return; }
        if (event.key === 'Enter') {
          event.preventDefault();
          if (!(await ensureFrozenForAction())) return;
          await api.copyFrozen(await pngBase64());
          return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
          event.preventDefault();
          if (!(await ensureFrozenForAction())) return;
          await api.saveFrozen(await pngBase64());
          return;
        }
      }
      if (!frozen) return;
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedIndex >= 0) {
        event.preventDefault();
        snapshotForUndo();
        annotations.splice(selectedIndex, 1);
        selectedIndex = -1;
        committedDirty = true;
        renderAll();
        return;
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey && keyMap[event.key]) {
        event.preventDefault();
        setActiveToolUi(keyMap[event.key]);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
        return;
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        (event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey))
      ) {
        event.preventDefault();
        redo();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        await api.copyFrozen(await pngBase64());
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        await api.saveFrozen(await pngBase64());
      }
    });

    if (api.onBackdrop) {
      api.onBackdrop((payload) => {
        if (!payload || !payload.pngBase64 || frozen) return;
        const img = new Image();
        img.onload = () => {
          backdropCanvas.width = img.naturalWidth;
          backdropCanvas.height = img.naturalHeight;
          backdropCtx.drawImage(img, 0, 0);
          backdropReady = true;
        };
        img.src = 'data:image/png;base64,' + payload.pngBase64;
      });
    }
    if (api.onResetAdjust) {
      api.onResetAdjust(() => {
        if (frozen || !adjusting) return;
        adjusting = false;
        adjustedRect = null;
        adjustDrag = null;
        chrome.hidden = true;
        paint(null);
      });
    }
    if (api.onPinRequest) {
      api.onPinRequest(async () => {
        if (!frozen && !(await ensureFrozenForAction())) return;
        await api.pinFrozen(await pngBase64());
      });
    }
    if (api.onRemoteSegment) {
      api.onRemoteSegment((segment) => {
        if (drag || frozen || pending || adjusting) return;
        remoteHold = Boolean(segment);
        paint(segment);
      });
    }
    if (api.onShowFrozen) {
      api.onShowFrozen((result) => {
        if (!result || !result.ok || frozen) return;
        remoteHold = false;
        showFrozen(result);
      });
    }
  </script>
</body>
</html>`;
}

export function createCountdownHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <style>
    html, body { margin: 0; width: 100%; height: 100%; background: transparent; }
    #n { width: 140px; height: 140px; display: flex; align-items: center; justify-content: center; color: #fff; background: rgba(15, 23, 42, 0.88); border-radius: 28px; box-shadow: 0 0 0 8px rgba(2, 132, 199, 0.28), 0 16px 40px rgba(0, 0, 0, 0.28); font: 64px/1 sans-serif; }
  </style>
</head>
<body>
  <div id="n" aria-label="截图倒计时">3</div>
  <script>
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        window.screenshotOverlay.cancelDelay();
      }
    });
  </script>
</body>
</html>`;
}

export function createPinHtml(id: string, imageName: string): string {
  const pinId = JSON.stringify(id);
  const imageSrc = imageName.replace(/[^A-Za-z0-9._-]/g, '');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <style>
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #111111; cursor: grab; user-select: none; box-sizing: border-box; }
    body::after { content: ""; position: fixed; inset: 0; border: 1px solid rgba(255, 255, 255, 0.28); pointer-events: none; z-index: 3; }
    body.is-through::after { border: 1.5px dashed rgba(56, 189, 248, 0.85); }
    body.is-dragging { cursor: grabbing; }
    #shot { position: absolute; left: 50%; top: 50%; display: block; width: 100%; height: 100%; object-fit: fill; pointer-events: none; transform: translate(-50%, -50%); transform-origin: center center; }
    #hud { position: fixed; left: 50%; bottom: 8px; transform: translateX(-50%); padding: 2px 8px; border-radius: 999px; background: rgba(15, 23, 42, 0.88); color: #f8fafc; font: 600 11px/1.4 monospace; pointer-events: none; z-index: 4; }
    #hud[hidden] { display: none; }
    #menu { position: fixed; z-index: 5; min-width: 156px; padding: 4px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(15, 23, 42, 0.96); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.36); }
    #menu button { display: block; width: 100%; text-align: left; color: #e2e8f0; background: transparent; border: 0; border-radius: 6px; padding: 6px 8px; font: 12px/1.4 sans-serif; cursor: pointer; }
    #menu button:hover { background: rgba(255, 255, 255, 0.1); }
    .sep { height: 1px; margin: 3px 4px; background: rgba(255, 255, 255, 0.12); }
  </style>
</head>
<body>
  <img id="shot" src="${imageSrc}" alt="贴在屏幕上的截图" title="拖动移动，滚轮缩放，Ctrl+滚轮调透明度，双击折叠，右键菜单" />
  <div id="hud" hidden></div>
  <div id="menu" hidden>
    <button type="button" data-act="copy">复制</button>
    <button type="button" data-act="save">另存为</button>
    <button type="button" data-act="annotate">继续标注</button>
    <div class="sep"></div>
    <button type="button" data-act="rotate">旋转 90°</button>
    <button type="button" data-act="fold">折叠 / 展开</button>
    <button type="button" data-act="reset">还原大小</button>
    <button type="button" data-act="through">鼠标穿透</button>
    <div class="sep"></div>
    <button type="button" data-act="close">关闭</button>
    <button type="button" data-act="close-all">关闭全部</button>
  </div>
  <script>
    const api = window.screenshotOverlay;
    const id = ${pinId};
    const img = document.getElementById('shot');
    const hud = document.getElementById('hud');
    const menu = document.getElementById('menu');
    let dragging = false;
    let angle = 0;
    let hudTimer = null;

    function showHud(text) {
      if (!hud) return;
      hud.textContent = text;
      hud.hidden = false;
      if (hudTimer) clearTimeout(hudTimer);
      hudTimer = setTimeout(() => { hud.hidden = true; }, 1100);
    }

    function applyRotation() {
      const swap = angle === 90 || angle === 270;
      img.style.width = swap ? '100vh' : '100vw';
      img.style.height = swap ? '100vw' : '100vh';
      img.style.transform = 'translate(-50%, -50%) rotate(' + angle + 'deg)';
    }

    function exportRotatedBase64() {
      if (angle === 0 || !img.naturalWidth || !img.naturalHeight) return undefined;
      const c = document.createElement('canvas');
      const swap = angle === 90 || angle === 270;
      c.width = swap ? img.naturalHeight : img.naturalWidth;
      c.height = swap ? img.naturalWidth : img.naturalHeight;
      const g = c.getContext('2d');
      g.translate(c.width / 2, c.height / 2);
      g.rotate((angle * Math.PI) / 180);
      g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      const url = c.toDataURL('image/png');
      return url.slice(url.indexOf(',') + 1);
    }

    function hideMenu() {
      menu.hidden = true;
    }
    function showMenu(x, y) {
      menu.hidden = false;
      menu.style.left = '0px';
      menu.style.top = '0px';
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      menu.style.left = Math.max(0, Math.min(x, window.innerWidth - width)) + 'px';
      menu.style.top = Math.max(0, Math.min(y, window.innerHeight - height)) + 'px';
    }
    window.addEventListener('mousedown', (event) => {
      if (event.button === 2) {
        event.preventDefault();
        return;
      }
      if (menu.contains(event.target)) return;
      hideMenu();
      if (event.button !== 0) return;
      dragging = true;
      document.body.classList.add('is-dragging');
      api.beginPinDrag(id, event.screenX, event.screenY);
    });
    window.addEventListener('mousemove', (event) => {
      if (event.ctrlKey && document.body.classList.contains('is-through')) {
        document.body.classList.remove('is-through');
        api.setPinClickThrough(id, false);
        showHud('已恢复操作');
      }
      if (!dragging) return;
      api.movePin(id, event.screenX, event.screenY);
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('is-dragging');
      api.endPinDrag(id);
    });
    window.addEventListener('dblclick', async () => {
      if (api.togglePinFold) {
        const folded = await api.togglePinFold(id);
        showHud(folded ? '已折叠' : '已展开');
      }
    });
    window.addEventListener('wheel', async (event) => {
      event.preventDefault();
      if (event.ctrlKey && api.setPinOpacity) {
        const pct = await api.setPinOpacity(id, event.deltaY);
        showHud('透明度 ' + pct + '%');
        return;
      }
      api.scalePin(id, event.deltaY, event.screenX, event.screenY);
    }, { passive: false });
    window.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      showMenu(event.clientX, event.clientY);
    });
    menu.addEventListener('click', async (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      const action = button.dataset.act;
      hideMenu();
      if (action === 'copy') await api.copyPin(id, exportRotatedBase64());
      else if (action === 'save') await api.savePin(id, exportRotatedBase64());
      else if (action === 'annotate' && api.annotatePin) await api.annotatePin(id, exportRotatedBase64());
      else if (action === 'rotate' && api.rotatePin) {
        angle = await api.rotatePin(id);
        applyRotation();
        showHud(angle + '°');
      } else if (action === 'fold' && api.togglePinFold) {
        const folded = await api.togglePinFold(id);
        showHud(folded ? '已折叠' : '已展开');
      } else if (action === 'reset') {
        angle = 0;
        applyRotation();
        document.body.classList.remove('is-through');
        api.resetPin(id);
        showHud('已还原');
      } else if (action === 'through') {
        document.body.classList.add('is-through');
        api.setPinClickThrough(id, true);
        showHud('Ctrl + 悬停恢复');
      } else if (action === 'close') api.closePin(id);
      else if (action === 'close-all') api.closeAllPins();
    });
    window.addEventListener('keydown', async (event) => {
      if (event.key === 'Escape' && !menu.hidden) {
        event.preventDefault();
        hideMenu();
        return;
      }
      if (event.key === 'Escape' || event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        api.closePin(id);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        await api.copyPin(id, exportRotatedBase64());
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        await api.savePin(id, exportRotatedBase64());
      }
    });
  </script>
</body>
</html>`;
}

export function createTextPinHtml(id: string, text: string): string {
  const pinId = JSON.stringify(id).replace(/</g, '\\u003c');
  const safeText = JSON.stringify(text).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <style>
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #1e293b; color: #f8fafc; box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif; }
    body::after { content: ""; position: fixed; inset: 0; border: 1px solid rgba(148, 163, 184, 0.35); pointer-events: none; z-index: 3; }
    body.is-through::after { border: 1.5px dashed rgba(56, 189, 248, 0.85); }
    body.is-dragging, body.is-dragging #bar { cursor: grabbing; }
    #bar { height: 24px; padding: 0 10px; display: flex; align-items: center; justify-content: space-between; background: rgba(15, 23, 42, 0.85); border-bottom: 1px solid rgba(148, 163, 184, 0.22); color: #94a3b8; font: 500 11px/1 sans-serif; cursor: grab; user-select: none; -webkit-user-select: none; box-sizing: border-box; }
    #note { width: 100%; height: calc(100% - 24px); box-sizing: border-box; padding: 10px 14px 12px; margin: 0; overflow: auto; white-space: pre-wrap; word-break: break-word; font: 13px/1.55 "SFMono-Regular", Consolas, monospace; user-select: text; -webkit-user-select: text; cursor: text; }
    #hud { position: fixed; left: 50%; bottom: 8px; transform: translateX(-50%); padding: 2px 8px; border-radius: 999px; background: rgba(15, 23, 42, 0.9); color: #f8fafc; font: 600 11px/1.4 monospace; pointer-events: none; z-index: 4; }
    #hud[hidden] { display: none; }
    #menu { position: fixed; z-index: 5; min-width: 148px; padding: 4px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(15, 23, 42, 0.96); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.36); }
    #menu button { display: block; width: 100%; text-align: left; color: #e2e8f0; background: transparent; border: 0; border-radius: 6px; padding: 6px 8px; font: 12px/1.4 sans-serif; cursor: pointer; }
    #menu button:hover { background: rgba(255, 255, 255, 0.1); }
  </style>
</head>
<body>
  <div id="bar"><span>便签</span><span>拖此移动 · 右键菜单</span></div>
  <pre id="note"></pre>
  <div id="hud" hidden></div>
  <div id="menu" hidden>
    <button type="button" data-act="copy">复制文字</button>
    <button type="button" data-act="save">另存为 TXT</button>
    <button type="button" data-act="reset">还原大小</button>
    <button type="button" data-act="through">鼠标穿透</button>
    <button type="button" data-act="close">关闭</button>
    <button type="button" data-act="close-all">关闭全部</button>
  </div>
  <script>
    const api = window.screenshotOverlay;
    const id = ${pinId};
    const bar = document.getElementById('bar');
    const note = document.getElementById('note');
    note.textContent = ${safeText};
    const hud = document.getElementById('hud');
    const menu = document.getElementById('menu');
    let dragging = false;
    let hudTimer = null;
    function showHud(text) {
      hud.textContent = text;
      hud.hidden = false;
      if (hudTimer) clearTimeout(hudTimer);
      hudTimer = setTimeout(() => { hud.hidden = true; }, 1100);
    }
    function hideMenu() { menu.hidden = true; }
    function showMenu(x, y) {
      menu.hidden = false;
      menu.style.left = Math.max(0, Math.min(x, window.innerWidth - menu.offsetWidth)) + 'px';
      menu.style.top = Math.max(0, Math.min(y, window.innerHeight - menu.offsetHeight)) + 'px';
    }
    window.addEventListener('mousedown', (event) => {
      if (event.button === 2) { event.preventDefault(); return; }
      if (menu.contains(event.target)) return;
      hideMenu();
      if (event.button !== 0) return;
      const canDrag = (bar && bar.contains(event.target)) || event.altKey;
      if (!canDrag) return;
      event.preventDefault();
      dragging = true;
      document.body.classList.add('is-dragging');
      api.beginPinDrag(id, event.screenX, event.screenY);
    });
    window.addEventListener('mousemove', (event) => {
      if (event.ctrlKey && document.body.classList.contains('is-through')) {
        document.body.classList.remove('is-through');
        api.setPinClickThrough(id, false);
        showHud('已恢复操作');
      }
      if (!dragging) return;
      api.movePin(id, event.screenX, event.screenY);
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('is-dragging');
      api.endPinDrag(id);
    });
    window.addEventListener('wheel', async (event) => {
      event.preventDefault();
      if (event.ctrlKey && api.setPinOpacity) {
        const pct = await api.setPinOpacity(id, event.deltaY);
        showHud('透明度 ' + pct + '%');
        return;
      }
      api.scalePin(id, event.deltaY, event.screenX, event.screenY);
    }, { passive: false });
    window.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      showMenu(event.clientX, event.clientY);
    });
    menu.addEventListener('click', async (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      const action = button.dataset.act;
      hideMenu();
      if (action === 'copy' && api.copyTextPin) await api.copyTextPin(id);
      else if (action === 'save' && api.saveTextPin) await api.saveTextPin(id);
      else if (action === 'reset') { document.body.classList.remove('is-through'); api.resetPin(id); }
      else if (action === 'through') { document.body.classList.add('is-through'); api.setPinClickThrough(id, true); showHud('Ctrl + 悬停恢复'); }
      else if (action === 'close') api.closePin(id);
      else if (action === 'close-all') api.closeAllPins();
    });
    window.addEventListener('keydown', async (event) => {
      if (event.key === 'Escape' && !menu.hidden) { event.preventDefault(); hideMenu(); return; }
      if (event.key === 'Escape' || event.key === 'Delete') { event.preventDefault(); api.closePin(id); return; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && api.copyTextPin) {
        const selected = window.getSelection ? String(window.getSelection()) : '';
        if (selected.length > 0) return;
        event.preventDefault();
        await api.copyTextPin(id);
      }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && api.saveTextPin) { event.preventDefault(); await api.saveTextPin(id); }
    });
  </script>
</body>
</html>`;
}

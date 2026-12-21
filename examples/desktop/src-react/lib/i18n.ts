export type Language = 'zh-CN' | 'en-US';

let currentLanguage: Language = 'zh-CN';

export function setLanguage(lang: Language): void {
  currentLanguage = lang;
}

export function getLanguage(): Language {
  return currentLanguage;
}

type TranslationKey =
  | 'config.recordingWindowSeconds'
  | 'config.segmentDurationSeconds'
  | 'config.showMouseInVideo'
  | 'config.maxBuffer'
  | 'config.debounce'
  | 'config.shortcutStart'
  | 'config.shortcutStop'
  | 'config.shortcutPause'
  | 'config.shortcutMarkDefect'
  | 'config.shortcutCaptureArea'
  | 'config.shortcutCaptureMonitor'
  | 'config.shortcutCaptureWindow'
  | 'config.shortcutCapturePin'
  | 'config.screenshotDelay'
  | 'config.hideScreenshotUiFromCapture'
  | 'config.hideScreenshotUiFromCaptureHint'
  | 'config.floatingToolbarEnabled'
  | 'config.floatingToolbarEnabledHint'
  | 'config.systemNotificationsEnabled'
  | 'config.systemNotificationsEnabledHint'
  | 'config.floatingToolbarPauseHint'
  | 'config.openMainWindowOnShortcutStop'
  | 'config.openMainWindowOnShortcutStopHint'
  | 'config.minFreeGiBToStart'
  | 'config.minFreeGiBWhileRecording'
  | 'config.captureBackend'
  | 'config.transportMode'
  | 'config.captureReuse'
  | 'config.webpQuality'
  | 'config.targetImage'
  | 'config.backend.auto'
  | 'config.backend.dxgi'
  | 'config.backend.wgc'
  | 'config.transport.poll'
  | 'config.transport.push'
  | 'config.reuse.enabled'
  | 'config.reuse.disabled'
  | 'preset.recommendation'
  | 'preset.autoApply'
  | 'preset.stability'
  | 'preset.latency'
  | 'preset.size'
  | 'preset.apply'
  | 'preset.applyRecommended'
  | 'action.applyConfig'
  | 'action.startRecording'
  | 'action.stopRecording'
  | 'action.pauseRecording'
  | 'action.resumeRecording'
  | 'action.clearRecording'
  | 'action.minimizeTray'
  | 'timeline.noSteps';

const translations: Record<Language, Record<TranslationKey, string>> = {
  'zh-CN': {
    'config.recordingWindowSeconds': '最大录制时长 (秒)',
    'config.segmentDurationSeconds': '视频分段时长 (秒)',
    'config.showMouseInVideo': '在视频中显示鼠标',
    'config.maxBuffer': '最大缓冲 (MB)',
    'config.debounce': '防抖 (ms)',
    'config.shortcutStart': '全局快捷键: 开始录制',
    'config.shortcutStop': '全局快捷键: 停止录制',
    'config.shortcutPause': '全局快捷键: 暂停 / 继续录制',
    'config.shortcutMarkDefect': '全局快捷键: 标记缺陷片段',
    'config.shortcutCaptureArea': '全局快捷键: 区域截图',
    'config.shortcutCaptureMonitor': '全局快捷键: 截取当前屏幕',
    'config.shortcutCaptureWindow': '全局快捷键: 截取光标下的窗口',
    'config.shortcutCapturePin': '全局快捷键: 一键贴图',
    'config.screenshotDelay': '截图倒计时',
    'config.hideScreenshotUiFromCapture': '截图界面不进录像',
    'config.hideScreenshotUiFromCaptureHint': '用远程桌面时，如果看不到截图框，请关掉',
    'config.floatingToolbarEnabled': '显示桌面悬浮窗',
    'config.floatingToolbarEnabledHint': '关闭后不再在桌面上悬浮。开始、暂停和停止仍用下面的快捷键，托盘菜单也始终可用。',
    'config.systemNotificationsEnabled': 'Windows 系统通知',
    'config.systemNotificationsEnabledHint': '关闭后不再弹出系统通知。主窗口里的提示和悬浮窗里的状态不受影响。',
    'config.floatingToolbarPauseHint': '暂停和继续还没有快捷键。关掉悬浮窗后，请在下面设置，或使用托盘菜单。',
    'config.openMainWindowOnShortcutStop': '快捷键停止后打开主页面',
    'config.openMainWindowOnShortcutStopHint': '影响全局停止快捷键和托盘里的停止。关闭时主页面保持原样；打开时，停止后会打开主页面。主页面和悬浮窗上的停止按钮不受影响。',
    'config.minFreeGiBToStart': '开始录制所需剩余空间 (GiB)',
    'config.minFreeGiBWhileRecording': '录制中停止阈值 (GiB)',
    'config.captureBackend': '捕获后端',
    'config.transportMode': '传输模式',
    'config.captureReuse': '捕获上下文复用',
    'config.webpQuality': 'WebP 质量',
    'config.targetImage': '目标图片大小 (KB)',
    'config.backend.auto': '自动',
    'config.backend.dxgi': 'DXGI',
    'config.backend.wgc': 'WGC',
    'config.transport.poll': '轮询',
    'config.transport.push': '推送',
    'config.reuse.enabled': '启用 (推荐)',
    'config.reuse.disabled': '禁用 (安全回退)',
    'preset.recommendation': '推荐配置',
    'preset.autoApply': '启动时自动应用上次推荐配置',
    'preset.stability': '稳定性优先',
    'preset.latency': '低延迟优先',
    'preset.size': '小体积优先',
    'preset.apply': '应用',
    'preset.applyRecommended': '应用推荐配置',
    'action.applyConfig': '应用配置',
    'action.startRecording': '开始录制',
    'action.stopRecording': '停止录制',
    'action.pauseRecording': '暂停录制',
    'action.resumeRecording': '恢复录制',
    'action.clearRecording': '清除记录',
    'action.minimizeTray': '最小化到托盘',
    'timeline.noSteps': '暂无步骤',
  },
  'en-US': {
    'config.recordingWindowSeconds': 'Max Recording Window (s)',
    'config.segmentDurationSeconds': 'Video Segment Duration (s)',
    'config.showMouseInVideo': 'Show mouse in video',
    'config.maxBuffer': 'Max Buffer (MB)',
    'config.debounce': 'Debounce (ms)',
    'config.shortcutStart': 'Global Shortcut: Start',
    'config.shortcutStop': 'Global Shortcut: Stop',
    'config.shortcutPause': 'Global Shortcut: Pause / Resume',
    'config.shortcutMarkDefect': 'Global Shortcut: Mark Defect',
    'config.shortcutCaptureArea': 'Global Shortcut: Capture Area',
    'config.shortcutCaptureMonitor': 'Global Shortcut: Capture Screen',
    'config.shortcutCaptureWindow': 'Global Shortcut: Capture Window',
    'config.shortcutCapturePin': 'Global Shortcut: Pin Image',
    'config.screenshotDelay': 'Screenshot Delay',
    'config.hideScreenshotUiFromCapture': 'Keep screenshot UI out of recordings',
    'config.hideScreenshotUiFromCaptureHint': 'If a remote desktop cannot see the selection box, turn this off',
    'config.floatingToolbarEnabled': 'Show the desktop toolbar',
    'config.floatingToolbarEnabledHint': 'When off, the toolbar stays off the desktop. Start, pause, and stop still use the shortcuts below, and the tray menu stays available.',
    'config.systemNotificationsEnabled': 'Windows system notifications',
    'config.systemNotificationsEnabledHint': 'When off, system notifications are not shown. Messages inside the main window and the toolbar stay.',
    'config.floatingToolbarPauseHint': 'Pause and resume have no shortcut yet. Set one below, or use the tray menu.',
    'config.openMainWindowOnShortcutStop': 'Open the main window after the stop shortcut',
    'config.openMainWindowOnShortcutStopHint': 'Affects the global stop shortcut and the tray Stop item. Off leaves the main window as it is. On opens it after stopping. The stop buttons on the main page and the toolbar are unchanged.',
    'config.minFreeGiBToStart': 'Free space required to start (GiB)',
    'config.minFreeGiBWhileRecording': 'Stop recording below (GiB)',
    'config.captureBackend': 'Capture Backend',
    'config.transportMode': 'Transport Mode',
    'config.captureReuse': 'Capture Context Reuse',
    'config.webpQuality': 'WebP Quality',
    'config.targetImage': 'Target Image (KB)',
    'config.backend.auto': 'auto',
    'config.backend.dxgi': 'dxgi',
    'config.backend.wgc': 'wgc',
    'config.transport.poll': 'poll',
    'config.transport.push': 'push',
    'config.reuse.enabled': 'enabled (recommended)',
    'config.reuse.disabled': 'disabled (fallback-safe)',
    'preset.recommendation': 'Recommendation',
    'preset.autoApply': 'Auto-apply last recommended profile at startup',
    'preset.stability': 'Stability',
    'preset.latency': 'Latency',
    'preset.size': 'Size',
    'preset.apply': 'Apply',
    'preset.applyRecommended': 'Apply Recommended',
    'action.applyConfig': 'Apply config',
    'action.startRecording': 'Start recording',
    'action.stopRecording': 'Stop recording',
    'action.pauseRecording': 'Pause recording',
    'action.resumeRecording': 'Resume recording',
    'action.clearRecording': 'Clear recording',
    'action.minimizeTray': 'Minimize to tray',
    'timeline.noSteps': 'No steps yet',
  },
};

export function t(key: TranslationKey): string {
  return translations[currentLanguage][key] || key;
}

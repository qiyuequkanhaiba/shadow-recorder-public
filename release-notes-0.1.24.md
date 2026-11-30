安装包在本地 Windows 11 虚拟机中从这份公开源码编译打包（纯 `win32-x64` Electron `37.1.0` 与 `x86_64-pc-windows-msvc` 原生模块），没有通过 GitHub Actions。两个安装包都未做 Authenticode 签名。SHA-256 见 Release 附带的 `SHA256SUMS-public-0.1.24.txt`。

> [!NOTE]
> 本次版本为 **Beta / Pre-release 预发布版本**，用于交付桌面端 UI 与功能全面优化方案（Batch 1–3 及专项 X1–X5 软件侧实现）并开展真实物理机验收。未签名的安装包在 Windows 上首次运行时会触发 SmartScreen 提示，点击「更多信息」→「仍要运行」即可正常启动。
> 物理机多 GPU（NVIDIA / Intel / AMD / RDP）、混合 DPI（如 125%、150%）及长时稳定性仍需实机回归验证并回填兼容性矩阵。

## 核心体验、稳定性与交互修复（Batch 1–3）

• **错误与热键闭环**：新增顶栏下方全局错误横幅 `GlobalErrorBanner`（支持关闭与一键复制）；修复主进程全局热键注册校验、冲突反馈与隐藏主窗口时的托盘/悬浮岛提示；快捷键直录期间自动暂停全局热键防误触，新增「暂停/继续录制」「全局瞬时打标」热键
• **表单与无障碍弹窗**：封装支持草稿态编辑与失焦校验的 `NumericField`、符合生产 CSP（`style-src 'self'`）的 `ConfirmDialog`；修复遮罩数组编辑截断尾部条目、按钮浅色主题对比度及录制中双击时间轴切片锁
• **视觉统一与高频能力补全**：全量清理 `src-react` Emoji 与手写播放 SVG 改用 `lucide-react`；顶栏新增快速截图 + 历史缩略图菜单与低磁盘余量预警胶囊；截图工具新增序号标注（①②③）、重做（`Ctrl+Y`）与放大镜取色（HEX 复制）；设置页开放健康刷新与诊断包导出，新增多显示器 SVG 拓扑图
• **前端性能与事件推送**：`RecordingClock` 整秒计时器下沉；`StudioTimelineDock` 播放头采用 `requestAnimationFrame + translate3d`；`ReviewOperationsList` 接入长列表窗口虚拟滚动（`> 100` 项）；通过主进程 `sessionsChanged` 推送事件替换 7s 空闲轮询

## 回顾工作流与导出一致性

• **会话能力边界与时间窗加载**：新增 `SessionCapabilities` 与 `getTestSessionCapabilities` 区分只读/可写边界；操作查询支持 `aroundTimestampMs` / `windowStartMs` / `windowEndMs` 按需时间窗加载
• **显式 `sessionId` 统一导出**：重构 ZIP / 缺陷包 / HTML / PDF 导出链路，严格按显式 `sessionId + range` 导出目标会话，消除活动会话与内存缓冲区串台风险；优化历史回放按 `streamId` 过滤与双栏联动审查体验

## 独立专项（X1–X5）

• **X1 结构化缺陷标记**：支持严重级别（`blocker / critical / major / minor`）、预期/实际与备注编辑、二次确认删除及重叠保护区间（`protected_ranges`）并集重算，联动原生接口与导出事件同步
• **X2 跨屏负坐标隐私遮罩与窗口排除**：Rust `MaskRegion` / `JsScreenshotMask` 全面支持有符号 `i32` 负坐标、`enabled` 与 `display_id`；隐私规则面板支持新增/删除多遮罩、单条开关、交互式「屏幕框选遮罩」及可见窗口快捷勾选排除
• **X3 复现模板与 AI 润色**：回顾页支持标准文本 / Markdown / 禅道 / Jira 模板切换复制；扩展 `OperationReplayContext` 在脱敏外发同意门禁下保留人工别名、备注及预期/实际进行 AI 润色
• **X4 SQLite 证据索引、磁盘历史安全写回与模块化**：基于 `node:sqlite` 落地 `evidence-index.sqlite`（兼容 `manifest.v2.json`）并暴露 `searchEvidenceIndex`；支持历史磁盘会话 `operation-overrides.v1.json` 原子侧车写回及只读读侧叠加（严格拒绝 `futureSchema` 与损坏尾部）；完成 `floating-toolbar-html.ts`、`ipc-shortcuts.ts`、`ipc-pdf-export.ts`、`uia_observer_helpers.rs` 拆分
• **X5 可选音频隐私门禁与兼容性报告工具**：全链路新增默认关闭的音频配置与显式隐私同意门禁（`CaptureSettingsSection` / `settings-store.ts` / Rust `RecorderConfig`），新增设计文档与 Windows 兼容性报告脚本 `report:windows-compat`

## 待物理机实机验证

• 真实 Windows 11 物理机环境下的 `Auto / DXGI / WGC`、多 GPU（NVIDIA / Intel / AMD / RDP）与混合 DPI（125% / 150%）实机回归及 `docs/compatibility-matrix.md` 回填

# ReqCase Shadow Recorder 软件 UI 与功能全面优化方案与实施清单

> **文档版本**：`v0.2`（采纳源码评审结论并修正数据契约、持久化与调用链边界）  
> **基线版本**：`v0.1.23`（提交 `39b7a2e`，分支 `cursor/desktop-ui-refactor-plan`）  
> **编制日期**：2026-11-30  
> **编制依据**：基于当前仓库前端（`examples/desktop/src-react`）、Electron 主进程/预加载层（`examples/desktop/src-electron`）与 Rust 录制内核（`src/`）最新实现实查及专项评审结果  
> **目标**：严格区分**纯渲染层改进**、**前置契约/数据源补齐**与**后端/持久化独立专项**，避免将需要跨层契约改造的工作低估为“接通 UI”

---

## 一、相对于 v0.1 的评审修订对照表

| 评审序号 | v0.1 原方案问题 | 源码核验依据 | v0.2 修订决策 |
|---|---|---|---|
| **#1 [P1]** | 仅要求在 `RecorderPage` 用 `useRef` 修复 `onActionStart/Stop` 闭包 | 全局快捷键真实入口在 [ipc.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc.ts#L602) 直接调用 `service.start()/stop()`；全仓无向 `onActionStart/Stop` 发送事件的生产代码 | 明确热键使用**已保存并生效的运行时配置**；修复主进程注册校验、冲突反馈、隐藏主窗口状态同步，再决策清理或接通 `onActionStart/Stop` |
| **#2 [P1]** | 将多屏可视化遮罩列入常规 UI 接通，未处理负坐标与 `enabled` 持久化；未止血第 1 条覆写问题 | [PrivacySettingsPanel.tsx](../examples/desktop/src-react/features/privacy/PrivacySettingsPanel.tsx#L62) 会将数组覆写为 `[nextRegion]`；Rust [MaskRegion](../src/privacy.rs#L5) 为 `u32` 且 [screenshot-session.ts](../examples/desktop/src-electron/screenshot-session.ts#L102) 把负坐标截零，且无 `enabled` 清洗字段 | **第一批立即止血**：保留 `maskRegions` 其余元素；**多屏可视化遮罩与 `enabled` 独立为专项 X2**，先定坐标空间/负坐标/`displayId`/DPI 转换与持久化契约 |
| **#3 [P1]** | 承诺在 P2 直接支持缺陷标记就地编辑、删除和严重级别 | [mark_defect](../src/session/manager/mod.rs#L536) 仅支持追加事件和 `protected_ranges`，[models.rs](../src/session/models.rs#L883) 将预期/实际拼入 `message` 且无严重级别与按 ID 改删接口 | 常规批次仅保留“立即落盘 + 抽屉/轻气泡新建时补充备注与预期/实际”；**标记编辑/删除/严重级别与保护区间语义独立为专项 X1** |
| **#4 [P1]** | 仅合并导出菜单与更新样式，未统一 HTML/PDF 与 ZIP 数据源 | [ipc.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc.ts#L1018) 公共路径读 `service.getBuffer()`，失败回退 [service.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/service.ts#L1539) 取 `getActiveSession() ?? sessions[0]` 并导 ZIP | 列为**第二批前置契约**：统一以显式 `sessionId` + 毫秒 `range` + 已修订操作 + 隐私规则为唯一数据源；增加“**录 B 导 A**”强制验收用例 |
| **#5 [P1]** | 假定检查器直接调用 `updateTestSessionOperation` 即可全量编辑历史步骤 | [service.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/service.ts#L997) 明确对未识别的磁盘历史会话抛只读错误；旧版适配器仅支持 `title`/`resultSummary`/`note` | 列为**第二批前置契约**：增加 `SessionCapabilities` 能力判定，UI 对只读会话与受限字段禁用编辑并说明原因；扩大磁盘历史写回单列**专项 X4** |
| **#6 [P2]** | 计划直接调用 `generateReplaySteps` 润色已审查语义步骤 | `generateReplaySteps` 使用旧版 [StructuredStepContext](../examples/desktop/types/contracts.ts#L48)，[ai-provider.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ai-provider.ts#L163) 会剥离操作标题、结果、人工修订及预期/实际 | **Markdown / 禅道 / Jira 模板复制**在第二批独立先做；**AI 语义润色单列专项 X3**，先扩展语义输入契约与脱敏授权边界 |
| **#7 [P2]** | 将突破 80 条上限推迟到 P4，且历史页接入连续播放未显式强调按流过滤 | [RecordingReviewPanel.tsx](../examples/desktop/src-react/features/evidence/RecordingReviewPanel.tsx#L167) 每次取 80 条且 [operation-contracts.ts](../examples/desktop/types/operation-contracts.ts#L267) 仅支持游标/数量；[usePlaybackStreams.ts](../examples/desktop/src-react/features/player/usePlaybackStreams.ts#L79) 已按 `streamId` 过滤 | 将“**按时间查找 / 时间窗加载操作**”提前为**第二批前置契约**（虚拟滚动保留在后批）；历史页连续播放严格保留按 `streamId` 过滤与墙钟/累计时长换算 |

---

## 二、现状评估与设计边界

### 2.1 当前基线（实测数据）
- **样式与组件结构**：`examples/desktop/src-react` 下 CSS 总计 **4,116 行**，`!important` 仅 **8 处**（均在 `prefers-reduced-motion` 内），`tokens.css` 之外硬编码颜色为 **0**；新建组件均控制在 500 行以内。
- **既有质量门禁**：在 `examples/desktop` 实测通过 `typecheck:react`、`typecheck:electron`、`check:overlay-theme`、`test:ui-behavior`（`recorder-actions` + `player-states`）等核心门禁；但 [recording-review-interaction-test.ts](../examples/desktop/scripts/recording-review-interaction-test.ts#L155) 当前对页面仅校验源码是否包含 `RecordingReviewPanel` 字符串，**不能证明双栏联动、热键或导出隔离行为正确**。
- **核心问题重归类**：
  - **可直接修复的渲染与主进程缺陷**：全局错误无展示、全局热键主进程链路缺失注册校验与反馈、遮罩数组覆写丢数据、异常枚举错误、控件字段错配与高亮滞后、数字输入退格回弹、删除无确认等；
  - **必须先补数据契约再改 UI 的项目**：回顾工作流的按时间加载操作、会话只读能力判定、统一导出 `sessionId` 数据源、按 `streamId` 连续回放；
  - **必须单独评估后端/持久化/兼容成本的专项**：缺陷标记编辑删除与保护区间管理（X1）、多屏负坐标遮罩与 `enabled`（X2）、AI 语义步骤润色契约（X3）、磁盘历史会话写回与 SQLite 索引（X4）、物理机多 GPU/混合 DPI 与可选音频（X5）。

### 2.2 架构约束与明确不做
- **保持生产 CSP 兼容**：[index.html](../examples/desktop/index.html) 为 `style-src 'self'`，禁止引入会在运行时注入 `<style>` 的第三方浮层库（如 Radix Dialog）；确认弹窗与模态框统一基于受控 React 组件 + CSS Modules（或原生 `<dialog>`）实现。
- **保持悬浮岛稳定约束**：遵循 [floating-toolbar.ts](../examples/desktop/src-electron/floating-toolbar.ts#L180-L183) 约束，不添加 `translateZ(0)` / `backface-visibility` / `will-change`，保留透明窗口防闪烁 `color-scheme: only light`；截图标注画笔 5 色保持字面量不随主题变化。
- **契约向后兼容**：新增契约字段必须向后兼容旧版会话与旧版适配器；不默认开启自动云端上传或默认开启语义明文采集（延续隐私显式授权原则）。
- **本轮暂不做**：不引入跨平台（macOS/Linux）采集后端；不在未完成独立专项评审前把 X1–X5 混入常规 UI 工期。

---

## 三、重构后的核心设计方案

### 3.1 第一批：已确认缺陷与数据保护止血

1. **真实全局热键调用链修复（[ipc.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc.ts#L589-L645) + [RecorderPage.tsx](../examples/desktop/src-react/pages/RecorderPage.tsx#L214-L225)）**
   - **配置来源明确**：全局快捷键触发录制时，明确使用**已保存并生效的运行时配置**（`runtimeSettings.config` / 原生已提交配置），不隐式吞入设置页未保存草稿。
   - **主进程链路补齐**：在 `updateShortcuts` 中校验 `globalShortcut.register` 的布尔返回值，记录并返回开始/停止热键的注册失败与冲突列表（对齐 `syncScreenshotHotkeys` 的 `rejected` 机制），将状态/错误推送至渲染层提示；触发开始/停止后同步推送指标与托盘/悬浮岛状态、在隐藏主窗口时补齐通知反馈。
   - **清理或接通渲染层监听器**：决策 `onActionStart` / `onActionStop` 通道——若无跨进程 UI 通知用途则从 `preload.ts` / `ipc-channels.ts` / `RecorderPage.tsx` 清理死链路；若保留作快捷键触发提示/草稿同步通知，则主进程真实发送且渲染层改用 `useRef` 持有最新处理函数，消除陈旧闭包。
2. **遮罩数组多条保留止血（[PrivacySettingsPanel.tsx](../examples/desktop/src-react/features/privacy/PrivacySettingsPanel.tsx#L62-L66)）**
   - 立即修复 `updateMaskRegion` 直接将 `maskRegions` 替换为 `[nextRegion]` 的逻辑，改为**仅原地替换 `maskRegions[0]`，完整保留 `maskRegions.slice(1)` 中的既有遮罩规则**，防止多条遮罩配置在保存时被静默截断。
3. **全局错误反馈闭环（[RecorderPage.tsx](../examples/desktop/src-react/pages/RecorderPage.tsx#L52)）**
   - 在 `AppShell` 顶栏下方引入可关闭的 `GlobalErrorBanner`（支持一键复制完整错误栈/消息），解决工作台与回顾页触发启动失败、磁盘不足、删除异常时仅写入 `SettingsWorkspace` 状态而当前页面完全不可见的问题。
4. **异常操作筛选与控件检视修复**
   - 修正 [RecordingReviewPanel.tsx](../examples/desktop/src-react/features/evidence/RecordingReviewPanel.tsx#L121-L124) 中 `filterKind === 'issue'` 的筛选枚举，严格匹配 [operation-contracts.ts](../examples/desktop/types/operation-contracts.ts#L20-L27) 定义的 `candidate | ambiguous | incomplete | observerDegraded`；
   - 修正 [StudioDrawer.tsx](../examples/desktop/src-react/components/StudioDrawer.tsx#L180-L192) 中 `frameworkId` 错取 `processName` 及 `matchedStep` 漏查 `source_event_ids` 的缺陷；
   - 在 [RecorderPlaybackStage.tsx](../examples/desktop/src-react/components/RecorderPlaybackStage.tsx#L347-L358) 中跟踪视频 `naturalSize`（随 `onLoadedMetadata` 更新），触发 `computeCoordinateMapping` 在视频加载后重算高亮框。
5. **通用 `NumericField` 与受控 `Dialog` / `ConfirmDialog`**
   - 在 `examples/desktop/src-react/ui/` 新增 `NumericField`（编辑态保留字符串草稿，支持退格清空重输；`onBlur`/提交时归一化至合法范围）；
   - 新增符合生产 CSP 的 `Dialog` / `ConfirmDialog`（原生 `<dialog>` 或纯 CSS Modules 受控浮层，`role="dialog"`、`aria-modal="true"`、`Esc` 关闭、关闭后焦点返回触发按钮），为「批量删除历史会话」「移除/清空语义画像」接入二次确认，并升级 [ReviewReproModal.tsx](../examples/desktop/src-react/features/evidence/ReviewReproModal.tsx)。
6. **其余已确认边界缺陷**
   - 修复 [components.css](../examples/desktop/src-react/styles/components.css#L74-L76) `.root-error-panel button` 浅色主题黑字蓝底对比度问题（改用 `var(--text-on-accent)`）；
   - 修复 [StudioTimelineDock.tsx](../examples/desktop/src-react/components/StudioTimelineDock.tsx#L338-L347) 录制写入中双击切片未触发回放锁的漏洞；
   - 修复 [RecorderPage.tsx](../examples/desktop/src-react/pages/RecorderPage.tsx#L332-L335) 唤起悬浮岛先弹成功 Toast 再异步调用 `hideToTray` 的顺序错误。

---

### 3.2 第二批：回顾工作流及其前置数据契约

在渲染「回放 + 语义审查」双栏联动与统一导出前，**必须先落地以下四项前置契约**：

1. **前置契约 1 — 会话只读边界与 `SessionCapabilities` 能力判定**
   - 依据 [service.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/service.ts#L997-L1030) 与兼容性基线，为每条会话派生明确的能力描述：
     - `sourceKind`：`active`（当前录制/暂停会话）| `nativeHistorical`（原生层已知历史）| `diskReadOnly`（未被原生层识别的磁盘历史）| `legacyStep`（旧版步骤适配器）| `futureSchema`（高版本只读兼容）
     - `canEditMeta`、`canMarkDefect`、`canRebuildOperations`、`editableOperationFields`（例如：原生会话支持全部操作字段与结果判定，旧版适配器仅支持 `title`/`resultSummary`/`note`，磁盘只读会话与未来 Schema 禁止写入并在检查器禁用控件、给出明确只读原因提示）。
2. **前置契约 2 — 按时间查找与时间窗加载操作（解除 80 条限制对联动的阻断）**
   - 扩展 [operation-contracts.ts](../examples/desktop/types/operation-contracts.ts#L267-L271) 及对应 IPC/服务层：在原有 `cursor + limit` 基础上，新增 `aroundTimestampMs` / `windowStartMs` / `windowEndMs` 查询或按时间戳定位页游标接口；
   - 确保播放头跳转到长会话任意时刻（如第 500 条操作所在时间点）时，系统能按时间加载对应窗口的操作并完成双向定位与高亮，不再因前 80 条未包含而定位失败。
3. **前置契约 3 — 统一导出数据源（消除缓冲与选中会话错位）**
   - 改造 [ipc.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc.ts#L1018-L1030) 与 [service.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/service.ts#L1539-L1580) 的 HTML / PDF / 报告导出入口：废除读取全局 `service.getBuffer()` 与回退 `getActiveSession() ?? sessions[0]` 的旧路径；
   - 所有导出格式（证据 ZIP、缺陷包 Defect Pack、单页 HTML、PDF）统一接受显式 `sessionId`、可选毫秒 `range`（`startMs`/`endMs`）、当前会话已修订操作与隐私规则，严格只导出目标会话。
   - **强制验收用例**：正在录制会话 B，同时在历史页查看并操作会话 A（含选区导出），点击 ZIP / Defect Pack / HTML / PDF 四种导出，**全部产物的会话 ID、视频切片、事件步骤与时间范围均必须严格属于 A，不得混入 B 的缓冲数据**。
4. **前置契约 4 — 历史页按流连续播放与时间映射**
   - 历史回放接入 [usePlaybackStreams.ts](../examples/desktop/src-react/features/player/usePlaybackStreams.ts#L79) 的按 `streamId` 过滤与多流切换能力，并统一维护**录像累计播放毫秒 ↔ 会话墙钟绝对时间戳**双向换算，确保多显示器会话下的事件定位与控件坐标映射准确无误。

**基于上述契约，完成回顾工作流与交互升级**：
- **双栏联动工作区**：取消 [RecorderPage.tsx](../examples/desktop/src-react/pages/RecorderPage.tsx#L404-L441) 中 `HistorySessionPanel` 与 `RecordingReviewPanel` 的互斥渲染，支持「纯回放模式」与「回放 + 语义审查分栏模式」平滑切换而不卸载 `<video>`；透传 `onOpenSettings`；解除 `operationCount === 0` 时隐藏入口的限制；归档会话不再每次挂载强制 `rebuild: true`。
- **操作 ↔ 视频双向定位**：点击操作步骤自动 seek 对应 `streamId` 画面并绘制控件高亮框；播放/拖动播放头自动按时间窗拉取并高亮当前对应操作。
- **历史连续时间轴与快捷键**：历史播放器支持 `In / Out` 毫秒选区裁切导出及 Space / 左右方向 / `,` `.` / `I` `O` / `F` 快捷键；[StudioTimelineDock.tsx](../examples/desktop/src-react/components/StudioTimelineDock.tsx) 增加 `Ctrl + 滚轮` 缩放、`Shift + 滚轮` 横移、缩放自动跟随及悬停时间气泡；[StudioDrawerStepsTab.tsx](../examples/desktop/src-react/components/StudioDrawerStepsTab.tsx) 支持点击步骤联动跳转。
- **检查器开放合法可编辑字段 + 模板复制**：基于 `SessionCapabilities` 开放当前会话可持久化字段（`title`、`businessAlias`、`manualNote`、`ignored` 及结果修订），展示 `parentPath` 面包屑、`frameworkId`、`boundingRect`、置信度分项与 `transitions` Before/After 差异表；在 [ReviewReproModal.tsx](../examples/desktop/src-react/features/evidence/ReviewReproModal.tsx) 先行独立交付 **通用 Markdown / 禅道 / Jira** 模板复制（不依赖 AI 接口改造）。
- **前置性能止血（计时器下沉）**：将 [recorder-page-effects.ts](../examples/desktop/src-react/app/recorder-page-effects.ts#L17-L60) 的 `useElapsedRecordingClock` 下沉至独立 `<RecordingClock />` 叶子组件（整秒更新），消除录制期 4Hz 整页 `RecorderPage` 重渲染。

---

### 3.3 第三批：视觉一致性、低风险入口与前端渲染优化

1. **全量矢量图标替换（清零 Emoji 与手写播放 SVG）**：建立统一图标映射组件，替换工作台、时间轴、抽屉、历史面板与会话列表中的 40+ 处 Emoji 与手写 `<svg>`，确保 Windows 125% / 150% DPI 下像素锐利。
2. **顶栏与设置外壳精修**：
   - [TopBar.tsx](../examples/desktop/src-react/app/TopBar.tsx) 增加「快速截图 + 最近截图贴图」入口、「偏好设置」未保存角标、低磁盘余量状态胶囊；
   - `activeNav` 提升至 `RecorderPage` 保持记忆；设置页支持 `Ctrl+S` 快捷保存与恢复默认配置（带二次确认）；[PerformanceSettingsSection.tsx](../examples/desktop/src-react/features/settings/PerformanceSettingsSection.tsx) 全量中文化；清理 `RecorderPage.tsx` 残留内联 `style`。
3. **全局快捷键录入与扩展**：将开始/停止录制快捷键升级为按键直录，并新增「暂停/继续录制」「全局瞬时打标」快捷键与冲突提示。
4. **浅色主题与浮层 Token 校准**：修正 [tokens.css](../examples/desktop/src-react/ui/tokens.css#L142-L169) 浅色 glass 文字与边框变量，同步刷新 [generate-overlay-theme.ts](../examples/desktop/scripts/generate-overlay-theme.ts) 与 [floating-toolbar.ts](../examples/desktop/src-electron/floating-toolbar.ts)。
5. **低风险能力入口补全**：
   - 将 [ipc-channels.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc-channels.ts#L67) 既有的 `exportDiagnostics` 暴露到 [preload.ts](../examples/desktop/src-electron/preload.ts)，在设置页新增「运行健康与诊断」卡片（`getRuntimeHealth` 状态、存储目录体积、打开目录、导出脱敏诊断包、导出调优快照）；
   - [CaptureSettingsSection.tsx](../examples/desktop/src-react/features/settings/CaptureSettingsSection.tsx) 增加多显示器相对拓扑小地图与手动「刷新显示器」；
   - [screenshot-overlay-html.ts](../examples/desktop/src-electron/screenshot-overlay-html.ts) 增加序号标注（①②③）、重做（`Ctrl+Y`）与放大镜取色，截图历史展示缩略图；
   - 统一 [evidence-html.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/evidence-html.ts) 离线回放页视觉样式。
6. **前端渲染流畅度优化**：
   - [useContinuousPlayback.ts](../examples/desktop/src-react/features/player/useContinuousPlayback.ts) 播放头改用 `requestAnimationFrame + transform` 60fps 推进，React 状态同步降频；
   - 长操作列表接入虚拟滚动；空闲态 7s 轮询逐步替换为事件增量推送；清理渲染层 `(window as any).reqcaseShadowRecorder` 弱类型转换。

---

### 3.4 独立专项（X1–X5）：需单独评估后端、持久化与兼容成本

以下五项涉及 Rust 原生结构变更、磁盘格式演化、坐标空间转换或外部实机验证，**不混入上述三批 UI 工期**，需单独评审契约并排期交付：

- **专项 X1：结构化缺陷标记全生命周期（编辑 / 删除 / 严重级别）**
  - **缺口**：当前 [mark_defect](../src/session/manager/mod.rs#L536) 仅追加事件与 `protected_ranges`，[models.rs](../src/session/models.rs#L883) 将预期/实际拼入 `message`，无 `severity` 字段与按 ID 修改/删除接口。
  - **设计要点**：扩展结构化缺陷记录（保留对旧 `message` 字符串事件的向后解析）、新增 `update_defect_mark` / `delete_defect_mark` 原生接口与事件重写/墓碑机制；删除标记时**重新计算所有剩余标记的保护区间并集**，严禁误删其他标记重叠的 `protected_ranges`；验收覆盖**应用重启后保持 + 导出内容同步 + 重叠保护区间不误解除**。
- **专项 X2：跨屏负坐标可视化隐私遮罩与 `enabled` 开关**
  - **缺口**：Rust [MaskRegion](../src/privacy.rs#L5) 为 `u32` 坐标、无 `enabled` 字段，[screenshot-session.ts](../examples/desktop/src-electron/screenshot-session.ts#L102) 把负坐标截断为 0，左侧/上方副屏无法正确遮罩；[settings-store.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/settings-store.ts#L43) 也会丢弃未定义字段。
  - **设计要点**：明确坐标空间（绑定 `displayId` + 显示器内物理/逻辑相对坐标，或主坐标系有符号 `i32` + DPI 缩放换算），全链路支持负坐标与 `enabled` 开关（[privacy.rs](../src/privacy.rs)、`settings-store.ts`、[config-baseline.ts](../examples/desktop/src-react/app/config-baseline.ts)），在此基础上交付「屏幕框选遮罩」与「当前可见窗口快速勾选排除」。
- **专项 X3：基于已审查操作的 AI 缺陷单润色**
  - **缺口**：当前 `generateReplaySteps` 消费旧版 [StructuredStepContext](../examples/desktop/types/contracts.ts#L48)，且 [stripContextForAi](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ai-provider.ts#L163) 会丢弃操作标题、结果、人工修订与预期/实际。
  - **设计要点**：新增受控的语义操作 AI 输入契约（`OperationReplayContext`，支持传递标题、动作、结果摘要、人工别名/备注、预期/实际与缺陷说明），在隐私授权与明文脱敏门禁下调用 Provider；验收重点检查**人工修订内容是否被完整保留、外发载荷字段是否严格受控**。
- **专项 X4：磁盘只读历史写回扩展与 SQLite 检索索引**
  - **设计要点**：评估是否开放非原生已知磁盘历史会话的写回（加锁、校验和、版本迁移）；结合 [evidence-index-sqlite-schema.md](./spikes/evidence-index-sqlite-schema.md) 落地轻量 SQLite 索引，支持跨会话按进程、窗口、缺陷备注毫秒级检索及磁盘空间配额治理；同步推进超大文件拆分（`src/session/uia_observer.rs`、`ipc.ts`、`floating-toolbar.ts`）。
- **专项 X5：Windows 物理机兼容性矩阵与可选音频录制**
  - **设计要点**：在物理机 Windows 11 补齐 NVIDIA / Intel / AMD / RDP 及 125% / 150% 混合 DPI 实机回归并回填 [compatibility-matrix.md](./compatibility-matrix.md)；基于 `tools/windows-record-fork` 评估“可选系统音/麦克风录制（默认关闭 + 显式隐私提示）”方案。

---

## 四、修订后分批实施清单（Checklist）

### 第一批：已确认缺陷与数据保护止血（已完成）
- [x] **全局热键主进程链路修复**：明确采用已保存运行时配置；在 [ipc.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc.ts#L589-L628) 校验 `globalShortcut.register` 返回值并反馈冲突/失败，隐藏主窗口时同步通知与托盘状态；用 `useRef` 修复 [RecorderPage.tsx](../examples/desktop/src-react/pages/RecorderPage.tsx) 的 `onActionStart`/`onActionStop`。
- [x] **遮罩数组防截断止血**：修复 [PrivacySettingsPanel.tsx](../examples/desktop/src-react/features/privacy/PrivacySettingsPanel.tsx#L62-L72) 编辑第 1 条遮罩时覆写整数组的问题，完整保留 `maskRegions.slice(1)`，补充测试。
- [x] **全局错误横幅**：在 `examples/desktop/src-react/app/` 新增 `GlobalErrorBanner.tsx` 挂载至 [RecorderPage.tsx](../examples/desktop/src-react/pages/RecorderPage.tsx) 顶栏下方，支持关闭与复制错误，确保工作台/回顾页报错可见。
- [x] **修复异常步骤筛选枚举**：修正 [RecordingReviewPanel.tsx](../examples/desktop/src-react/features/evidence/RecordingReviewPanel.tsx) 为 `candidate | ambiguous | incomplete | observerDegraded`，补充单元测试。
- [x] **修复控件检视与高亮滞后**：修正 [StudioDrawer.tsx](../examples/desktop/src-react/components/StudioDrawer.tsx) `frameworkId` 与 `source_event_ids`；[RecorderPlaybackStage.tsx](../examples/desktop/src-react/components/RecorderPlaybackStage.tsx) 监听视频尺寸就绪重算高亮。
- [x] **封装 `NumericField`**：支持草稿态自由退格清空、`onBlur`/Enter 归一化校验，替换录制、性能、步骤设置数值框并测试。
- [x] **封装无障碍 `Dialog` / `ConfirmDialog`**：基于 CSP 安全方案实现 `role="dialog"`、`Esc` 关闭与焦点恢复；接入批量删除会话、移除/清空画像与恢复默认确认；升级 [ReviewReproModal.tsx](../examples/desktop/src-react/features/evidence/ReviewReproModal.tsx)。
- [x] **其余边界修补**：修复 [components.css](../examples/desktop/src-react/styles/components.css#L74-L76) 按钮对比度；[StudioTimelineDock.tsx](../examples/desktop/src-react/components/StudioTimelineDock.tsx) 双击切片补齐录制锁；[RecorderPage.tsx](../examples/desktop/src-react/pages/RecorderPage.tsx) 悬浮岛 Toast 改为成功后触发。

### 第二批：回顾工作流及其前置契约 + 计时器优化（已完成）
- [x] **前置契约 1 — 会话读写能力判定**：实现 `SessionCapabilities` 与 `getTestSessionCapabilities`（区分活动会话、原生可识别历史、磁盘只读历史、旧版适配器、未来 Schema），检查器与编辑表单按能力禁用只读项并保留只读包导出。
- [x] **前置契约 2 — 按时间窗/时间戳加载操作**：扩展 [operation-contracts.ts](../examples/desktop/types/operation-contracts.ts) 与后端查询接口，支持 `aroundTimestampMs` / `windowStartMs` / `windowEndMs` 按播放时间点按需加载对应窗口操作。
- [x] **前置契约 3 — 统一导出数据源**：重构 [ipc.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc.ts) 与 [service.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/service.ts)，显式指定 `sessionId` 时严格按 `sessionId + range` 导出（ZIP / Defect Pack / HTML / 目录 HTML 转 PDF），不存在时报错且不回退活动会话或 `getBuffer()`。
- [x] **前置契约 4 — 历史页按流连续播放**：保留 [usePlaybackStreams.ts](../examples/desktop/src-react/features/player/usePlaybackStreams.ts#L79) 的 `streamId` 过滤与流切换，建立累计时长与绝对时间戳双向换算。
- [x] **双栏联动工作区重构**：取消 `HistorySessionPanel` 与 `RecordingReviewPanel` 互斥切换，支持保留 `<video>` 的联动双栏；透传 `onOpenSettings`；解除 `operationCount === 0` 入口隐藏；移除归档会话挂载即强制 `rebuild: true`（保留录制停止 `true -> false` 封口重建）。
- [x] **时间轴与抽屉交互增强**：历史页接入 `In / Out` 选区导出与快捷键；工作台时间轴支持 `Ctrl + 滚轮` 缩放、`Shift + 滚轮` 横移、自动跟随与悬停气泡；`StudioDrawerStepsTab` 支持点击步骤跳转定位。
- [x] **检查器合法字段编辑与模板复制**：开放当前会话支持的 `title`/`businessAlias`/`manualNote`/`ignored` 修订与 `transitions` Before/After 差异表；`ReviewReproModal` 独立交付标准文本 / Markdown / 禅道 / Jira 模板复制。
- [x] **前置性能止血**：将 [recorder-page-effects.ts](../examples/desktop/src-react/app/recorder-page-effects.ts) 录制计时器下沉至独立 `<RecordingClock />` 叶子组件（整秒更新），消除 4Hz 整页重渲染。

### 第三批：视觉一致性、低风险入口与渲染优化（已完成）
- [x] **图标 100% 矢量统一**：清零 `examples/desktop/src-react` 残留 Emoji 与手写播放 SVG，统一使用 `lucide-react`（含静态门禁扫描）。
- [x] **顶栏与设置外壳增强（含低磁盘状态胶囊）**：顶栏增加快速截图与最近截图贴图 Popover、设置未保存角标、低磁盘余量预警胶囊（链接至存储设置）；`activeNav` 状态提升；支持 `Ctrl+S` 快捷保存与恢复默认配置（二次确认）；[PerformanceSettingsSection.tsx](../examples/desktop/src-react/features/settings/PerformanceSettingsSection.tsx) 全量中文化；清理 `RecorderPage.tsx` 内联 `style`。
- [x] **快捷键直录与扩展**：开始/停止快捷键改为按键直录，新增「暂停/继续录制」「全局瞬时打标」热键、暂停保护及冲突校验。
- [x] **浅色主题与浮层 Token 校准**：修复 [tokens.css](../examples/desktop/src-react/ui/tokens.css) 浅色 glass 文字对比度，同步生成 `overlay-theme.ts` 并更新 [floating-toolbar.ts](../examples/desktop/src-electron/floating-toolbar.ts)。
- [x] **低风险已有能力入口补全**：暴露 `exportDiagnostics` 至 `preload.ts`，在设置页新增运行健康刷新与诊断包导出；[CaptureSettingsSection.tsx](../examples/desktop/src-react/features/settings/CaptureSettingsSection.tsx) 增加多显示器 SVG 拓扑图与「刷新显示器」；[screenshot-overlay-html.ts](../examples/desktop/src-electron/screenshot-overlay-html.ts) 新增序号标注（①②③）、重做（`Ctrl+Y`）与像素放大镜取色（HEX 复制），截图历史展示缩略图；统一 [evidence-html.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/evidence-html.ts) 深色样式。
- [x] **播放头流畅度、长列表虚拟滚动与事件推送刷新**：`useContinuousPlayback` / `StudioTimelineDock` 播放头改用 `rAF` 与 `translate3d`；清除 `examples/desktop/src-react` 中 `(window as any)` 弱类型转换；[ReviewOperationsList.tsx](../examples/desktop/src-react/features/evidence/ReviewOperationsList.tsx) 接入长列表窗口虚拟滚动（`> 100` 项）；通过主进程 `sessionsChanged` 推送事件取代空闲态 7s 轮询，并联动刷新运行健康/磁盘状态。

### 独立专项（X1–X5）
- [x] **专项 X1（缺陷标记编辑/删除/严重级别）**：实现 [defect-marks.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/defect-marks.ts) 结构化缺陷标记侧车存储与 `protected_ranges` 并集重算（同步更新 [src/session/manager/mod.rs](../src/session/manager/mod.rs)、[src/session/models.rs](../src/session/models.rs)、[native-binding.ts](../examples/desktop/src-electron/native-binding.ts) 与 `deleteTestDefectMarkRange` 原生联动），支持严重级别、编辑、带 `ConfirmDialog` 的删除确认与导出事件同步（`test:defect-marks`、`test:ui-behavior` 覆盖）。
- [x] **专项 X2（多屏负坐标隐私遮罩与 `enabled`）**：Rust [MaskRegion](../src/privacy.rs) 与 `JsScreenshotMask`（[src/lib.rs](../src/lib.rs)）支持有符号 `i32` 负坐标、`enabled` 与 `display_id`；[screenshot-capture.ts](../examples/desktop/src-electron/screenshot-capture.ts)、[settings-store.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/settings-store.ts) 与 [native-binding.ts](../examples/desktop/src-electron/native-binding.ts) 全链路透传；[PrivacySettingsPanel.tsx](../examples/desktop/src-react/features/privacy/PrivacySettingsPanel.tsx) 支持「屏幕框选遮罩」（[screenshot-session.ts](../examples/desktop/src-electron/screenshot-session.ts) `pickPrivacyMaskRegion`）、新增/删除遮罩、单条开关、负坐标与可见窗口快捷勾选排除（`test:privacy-mask-x2`、`test:ui-behavior` 覆盖）。
- [x] **专项 X3（AI 语义步骤润色）**：扩展 `OperationReplayContext` / `OperationReplayDefectContext`（[contracts.ts](../examples/desktop/types/contracts.ts)、[ai-provider.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ai-provider.ts)），在脱敏门禁与显式同意勾选下（[ReviewReproModal.tsx](../examples/desktop/src-react/features/evidence/ReviewReproModal.tsx)）保留操作标题、结果、人工别名/备注与预期/实际进行 AI 润色（`test:ai-provider` 覆盖）。
- [x] **专项 X4（磁盘历史安全写回、SQLite 索引与大文件拆分）**：落地 [evidence-index-sqlite.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/evidence-index-sqlite.ts)（`node:sqlite`，严格对应 [evidence-index-sqlite-schema.md](./spikes/evidence-index-sqlite-schema.md) 与 `searchEvidenceIndex` IPC）；实现 [historical-session-writer.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/historical-session-writer.ts) `operation-overrides.v1.json` 原子侧车写回及只读读侧叠加（拒绝 `futureSchema` 与损坏尾部）；拆分 [floating-toolbar-html.ts](../examples/desktop/src-electron/floating-toolbar-html.ts)、[ipc-shortcuts.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc-shortcuts.ts)、[ipc-pdf-export.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc-pdf-export.ts) 与 [uia_observer_helpers.rs](../src/session/uia_observer_helpers.rs)（`test:evidence-index-sqlite`、`test:historical-session-matrix` 覆盖）。
- [ ] **专项 X5（物理机多 GPU/混合 DPI 与可选音频 — 软件侧与 VM x64 打包已完成，待物理机实测）**：
  - [x] 已完成：全链路默认关闭的可选音频配置与隐私同意门禁（[contracts.ts](../examples/desktop/types/contracts.ts)、[settings-store.ts](../examples/desktop/src-electron/modules/reqcase-shadow-recorder/settings-store.ts)、[src/config.rs](../src/config.rs)、[src/types.rs](../src/types.rs)、[CaptureSettingsSection.tsx](../examples/desktop/src-react/features/settings/CaptureSettingsSection.tsx)）、架构设计文档 [optional-audio-recording-design.md](./spikes/optional-audio-recording-design.md)、Windows 兼容性采集报告脚本 [windows-compat-report.ts](../examples/desktop/scripts/windows-compat-report.ts)，以及 Parallels Windows 11 虚拟机 `cargo test --target x86_64-pc-windows-msvc`（271 passed；1 条既有子进程超时计时阈值 `ffmpeg_concat_timeout_reaps_spawned_child` 在 ARM64 虚拟机转译下超时未过，2 ignored）与 `v0.1.24` 纯 x64 NSIS/MSI 安装包构建与包体校验（`test:package-artifact`、`test:native-declaration`）。
  - [ ] 待真实物理机执行：使用 `v0.1.24` x64 安装包在 Windows 11 物理机完成 `Auto / DXGI / WGC` 多 GPU（NVIDIA / Intel / AMD / RDP）与混合 DPI 实机回归，再回填 [compatibility-matrix.md](./compatibility-matrix.md)。

---

## 五、行为测试护栏补齐与验收标准

### 5.1 必须补齐的真实行为与集成测试（弥补现有测试盲区）
当前 [recording-review-interaction-test.ts](../examples/desktop/scripts/recording-review-interaction-test.ts#L155) 仅断言源码包含 `RecordingReviewPanel` 字符，无法护航上述重构。每批必须同步落地真实行为测试：

1. **第一批护栏**：
   - 全局快捷键主进程测试：校验使用已保存配置启动/停止、注册失败返回拒绝列表、隐藏主窗口时行为正常；
   - 遮罩数组保留测试：存在 2+ 条 `maskRegions` 时编辑第 1 条不得丢失第 2 条；
   - 表单与弹窗测试：`NumericField` 退格清空再输入不回弹；`Dialog` `Esc` 关闭与焦点恢复；批量删除二次确认；工作台/回顾页触发错误时全局横幅可见；`filterKind === 'issue'` 命中四种非确认枚举。
2. **第二批护栏**：
   - **“录 B 导 A”导出隔离集成测试**：活动录制为 B、当前浏览历史为 A 时，分别调用 ZIP、Defect Pack、HTML、PDF 导出并校验全部产物仅含 A；
   - **四类会话读写边界测试**：分别验证活动会话、原生历史、磁盘只读历史、旧版/未来 Schema 的可编辑字段与禁用提示；
   - **多流跨页双栏联动测试**：长会话（> 80 条操作）在多显示器流下切换 `streamId`，播放头跳转到未加载区间时验证按时间窗自动加载、操作高亮与视频坐标高亮一致。
3. **第三批与专项护栏**：
   - Emoji 零残留静态扫描；浅色/深色玻璃对比度与 `check:overlay-theme`；
   - X1 重启持久化与重叠 `protected_ranges` 不误解除测试；X2 负坐标副屏遮罩坐标换算与 `enabled=false` 跳过测试；X3 AI 载荷含人工修订且无敏感未授权字段测试。

### 5.2 自动化门禁与 Windows 实机红线

```bash
# 在 examples/desktop 下运行
npm run check:overlay-theme
npm run typecheck:react
npm run typecheck:electron
npm run test:ui-behavior
npm run test:recorder-page-bindings
npm run test:recording-review-interaction
npm run test:operation-compatibility
npm run test:playback-review
npm run test:export-range
npm run test:studio-segment-window
npm run test:floating-toolbar
npm run test:screenshot-capture
npm run test:ai-provider
npm run test:diagnostics

# Windows 完整构建与门禁
npm run check:quality
npm run release:preflight
```

**Windows 11 实机验收红线**：
1. **1080×760** 最小窗口 + **100% / 125% / 150%** 缩放下深浅主题无截断、无遮挡、无对比度缺陷，全键盘可完成导航与弹窗聚焦；
2. 录制 → 隐藏主窗口全局热键停止 → 历史双栏联动审查（跨流 + 跨页）→ 修改合法字段 → **录 B 导 A** 全格式导出 → 导出诊断包，全链路零静默报错；
3. 15~30 分钟长会话时间轴事件完整、60fps 播放头无明显掉帧，5 秒磁盘空间熔断与隐私脱敏边界保持生效。

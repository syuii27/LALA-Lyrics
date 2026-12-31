# 决策记录

## 记录规则

- 准入：只记录会影响后续取舍、以后可能被质疑或重新讨论的决定（例如技术栈选型、架构边界、外部依赖、关键规范与明确不做项）；常规实现与临时尝试不记。
- 格式：按 D-001 顺延编号追加。每条写明标题、日期、状态（生效 / 已替代，被替代时标明新编号）、决定、理由与依据、被放弃的备选及影响。
- 维护：只追加不改写旧记录的经过；决定变更时更新旧条目的状态并指向新编号，同时更新对应正文文档中的当前事实。

## 记录

### D-001：首阶段仅支持 Windows + Apple Music 网页版，目标能力保持通用

- 日期：2026-11-30
- 状态：生效
- 决定：最小版本仅针对 Windows 上的 Apple Music 网页版开发；但需求与能力定义面向通用曲目（重点解决冷门曲目及跨平台、跨语言命名差异下的匹配问题），不将目标局限在特定语种或曲风。
- 理由与依据：目标场景聚焦于 Windows + Apple Music 网页版，聚焦单一平台可明显缩短 MVP 路径；具体语种或曲风（如外语独立乐队曲目）只作为后续匹配验证样本，不应写进项目目标以免人为收窄产品能力。
- 被放弃的备选及影响：放弃首阶段同时覆盖移动端或其他播放器，避免多端适配与权限兼容分散精力；跨平台扩展留待后续阶段。

### D-002：主歌词源定为网易云，自动翻译延后扩展

- 日期：2026-11-30
- 状态：部分替代（原本地 LRC 兜底范围已由 D-005 收窄为无状态纯自动）
- 决定：最小版本主歌词源定为网易云音乐（同步原文与简体中文译文），架构保留后续扩展其他源的能力；自动翻译（机翻或大模型翻译）不进最小版本，具体兜底与边界见 REQUIREMENTS.md。
- 理由与依据：重启本项目的核心痛点是现有工具对冷门曲目匹配差导致无法显示，而网易云已有歌词与翻译能满足绝大部分场景；首阶段集中把匹配、缓存与同步做稳，比引入自动翻译链路更直接有效。
- 被放弃的备选及影响：放弃在最小版本内置本地机翻或云端翻译接口，减少外部依赖与质量调优负担；代价是网易云缺少译文的曲目在首阶段只能看原文或靠本地 LRC 补充。

### D-003：需求文档独立于 README.md，明确人类与 agent 读者分工

- 日期：2026-11-30
- 状态：生效
- 决定：README.md 面向人类使用者，只保留项目做什么、为什么以及安装、运行、验证说明；最小需求、暂不做项与验收标准独立写入 REQUIREMENTS.md，并在 AGENTS.md 中登记职责与阅读时机，不把开发规格放在 README.md。
- 理由与依据：agent 按工作规则不会每次都读 README.md，把规格只放在 README.md 容易漏读，同时也会让 README.md 变杂、影响人类快速理解项目。
- 被放弃的备选及影响：放弃将详细需求直接写进 README.md 或复制到 AGENTS.md，避免职责混淆与多处维护漂移；代价是多维护一份 REQUIREMENTS.md。

### D-004：MVP 采用三层解耦的 Edge MV3 扩展 + 纯 TypeScript 核心 + 可替换 Document PiP 展示层

- 日期：2026-11-30
- 状态：部分替代（原预留的 WPF 原生展示层方向已由 D-008 替代）
- 决定：MVP 采用单一仓库内的 Microsoft Edge Manifest V3 扩展，按“采集层（MusicKit MAIN world）— 匹配与同步核心（纯 TypeScript 模块，可在 Node.js v24 下离线回归测试）— 可插拔展示层（首版 Document PiP）”三层解耦实现；暂不新建独立 PLAN.md，Phase 0 实测依据归本条目，分步实施清单归 PROGRESS.md。
- 理由与依据：
  - Phase 0 实测结果（2026-11-30，本机 Windows + Edge + 22 首基准样本）：
    - Edge 控制台已验证存在 window.MusicKit.getInstance() 与 documentPictureInPicture；资料库曲目 item.id 以 i. 开头，真实 catalogId 位于 item.attributes.playParams.catalogId，durationInMillis 精确到毫秒，isrc 为 undefined。
    - itunes.apple.com/lookup 单次批量请求在日区返回 20/22 首，自动还原 9 首标题与 13 位歌手原名。
    - 本机匿名直连网易云 /api/cloudsearch/pc 与 /api/song/lyric 全程 HTTP 200 / code 200、0 次 -460 风控（/api/search/get/web 返回 0 条不可用）；22 首中实测网易云收录 21 首（#2 金盞花は遥か遠く / anone 未收录），已收录曲目 100% 含同步原文与中文译文。相对基线（国区字面 top1：精确命中 11/22、错版或无词 5/22、错配 6/22），首版多区补名加时长原型精确命中 19/22，结合 #18 按歌手加专辑与精确时长（误差 1ms）定向实测，已收录曲目可达 21/21 命中且全量 0 错配。
  - 架构取舍：项目核心价值在精准采集与跨区冷门匹配而非窗口外壳；MV3 扩展声明 host_permissions 后 service worker 跨域请求不受 CORS 限制，零本地进程、无 localhost 鉴权与注册表迁移负担；三层解耦后，若日后需无边框透明穿透桌面窗，可单独追加只做渲染的本地 WPF 窗而不改动采集与匹配核心。
- 被放弃的备选及影响：
  - 放弃 MVP 阶段直接做扩展加 C# WPF 双端：首阶段增加跨进程通信与双语言维护成本，且开源库 Lyricify.Lyrics.Helper（Apache-2.0）仅可复用接口与解析，无法解决跨区冷门匹配问题；保留 WPF 作为后续可插拔原生展示层。
  - 放弃 Node 服务加 WebView2 壳：WebView2 宿主仍需 C# 或 C++，并非纯 TypeScript 单栈。
  - 放弃纯 Windows SMTC 桌面端：SMTC 缺少 Apple Music catalogId 且网页版时间轴精度受限。
  - 放弃新建独立 PLAN.md：避免与 REQUIREMENTS.md、PROGRESS.md 职责重叠并在编码完成后过期。
- 未决风险与退路：Edge 扩展 service worker 侧直连网易云 /api/cloudsearch/pc 尚未实测（Node 侧已验证可用），列为 Step 1 首个验证项；若扩展侧受限，因匹配核心为纯 TypeScript 模块，可平移至本地 Node 进程而不重写算法。（已于 Step 1 实机验证畅通，详见 D-006，无需触发退路。）

### D-005：采用零本地持久化与无状态纯自动架构，关闭手动配置

- 日期：2026-11-30
- 状态：生效（替代 D-002 及早期 REQUIREMENTS.md 中的本地 LRC 与持久化兜底要求；与可选原生模式一次性 HKCU 安装足迹的边界见 D-008）
- 决定：关闭全部本地持久化与手动曲目配置（不做手动绑定、手动搜索覆盖、本地 LRC 导入、持久化偏移与 JSON 导出导入）；扩展全程零本地落盘（不写入 chrome.storage.local 或 IndexedDB），仅使用浏览器会话级内存缓存 chrome.storage.session 避免同会话重复请求并抵御 MV3 Service Worker 休眠。覆盖率与质量问题通过确定性自动流水线提升（MVP 先做同歌 Top-3 候选歌词质量自动优选与标准 [offset:] 标签解析；后续按需扩展非日区补名、第二公共源自动回退及跨源原文时间轴锚点对齐）。
- 理由与依据：产品定位不提供跨设备同步功能，任何只在单机生效的本地持久化手动设置都会导致换设备后体验漂移且占用本地空间。四方独立审查同时核实：(a) MV3 Service Worker 闲置约 30 秒会被回收，纯 JS 内存缓存会频繁蒸发，因此必须改用纯 RAM 态且随浏览器关闭清空的 chrome.storage.session；(b) Apple Music 网页音频流受 EME DRM 保护，Web Audio API 仅输出全零静音，无法靠音频波形自动计算偏移。
- 被放弃的备选及影响：
  - 放弃 chrome.storage.local 持久化加手动设置：破坏多设备一致预期。
  - 放弃 chrome.storage.sync：依赖登录 Edge 微软账号同步、未上架解压缩扩展跨机 ID 不通且 100KB 配额装不下 LRC，且与不提供跨设备同步的定位冲突。
  - 放弃仓库内置逐歌覆盖表 overrides.json 与当次临时重型手动流：前者每次改单曲都需改仓库重构建并留存个人听歌 ID，后者重操作不落盘易产生重复挫败感。
  - 代价：单源 MVP 阶段对网易云确实未收录曲目（如 #2）与存在固定前奏时长差的曲目（如 #14）暂无人工覆写入口，需待后续多源自动回退或按实机体感再决定是否补极轻的会话临时偏移按钮。

### D-006：零外部依赖构建链与 Step 1 Edge 实机采集结论固化

- 日期：2026-11-30
- 状态：生效
- 决定：
  - 构建与测试采用零外部 npm 依赖方案：直接使用 Node.js 24 内置 module.stripTypeScriptTypes 配合 scripts/build.mjs 输出 dist/，并用内置 node:test 直接运行 TypeScript 单元测试。
  - 固化 Step 1 Edge 实机采集结论：Edge 上 MusicKit.currentPlaybackTime 为整秒粒度，同步引擎（Step 4）采用页面内 <audio>.currentTime 毫秒浮点时间加本地单调时钟插值，并优先从 playParams.catalogId 提取目录 ID；Edge MV3 service worker 侧直连 iTunes Lookup 与网易云 /api/cloudsearch/pc、/api/song/lyric 均已实测 HTTP 200 / code 200 且无 -460 风控，确认沿用纯扩展架构不启用本地 Node 进程退路。
- 理由与依据：零依赖方案使仓库复制到任意装有 Node 24+ 的 Windows 机器即可直接构建测试（满足迁移规则），构建耗时低于 100ms；Step 1 实机采集（目录与资料库曲目）已验证 audioCurrentTimeSec 可精确到微秒级浮点且扩展侧直连网易云畅通。
- 被放弃的备选及影响：放弃在首阶段引入 typescript（tsc）与 esbuild/vite 等打包依赖。代价与长期约束：无构建期静态类型检查、源码须保持可剥离 TypeScript 语法（不用 enum/namespace）、content scripts 采用无静态导入的 IIFE，且暂无法直接打包第三方 npm 库进 dist/；若未来代码规模或依赖增长，可平滑补入 tsc --noEmit 或打包器而无需重写业务模块。

### D-007：匹配三道防错配门禁与 version_warning 自动展示边界

- 日期：2026-11-30
- 状态：部分替代（Gate 3 版本时长差提示的展示位置已由 D-009 收口至诊断弹窗；Gate 2 同专辑分支的跨文字与唯一性约束及防错配惩罚细则已由 D-010 修订）
- 决定：核心匹配器（src/core/matcher.ts）统一执行三道确定性自动命中门禁，凡 penalty > 0 或 artistSim < 0.35 一律硬拒为 unmatched：
  - Gate 1（strong）：titleSim >= 0.60、artistSim >= 0.50 且时长差 <= 3500ms（或时长缺省）。
  - Gate 2（artist_duration，跨语言标题补救）：artistSim >= 0.90 且满足“专辑匹配 >= 0.80 且时长差 <= 1500ms”或“跨文字体系标题、时长差 <= 500ms 且窗口内唯一去重标题”。
  - Gate 3（version_warning，同歌异版本软命中）：titleSim >= 0.95、artistSim >= 0.90 且时长差 <= 20000ms，允许自动展示歌词但强制附带 duration_mismatch 版本差异提示。
  - 排序保持严格弱序（可传递），仅在最终选优时对最高置信度内分差 <= 0.03 的候选按时长差升序决胜。
- 理由与依据：相对纯字面匹配，三道门禁在 22 首离线回归样本上实现网易云已收录 21/21（100%）命中与全量 0/22 错配；放宽 Gate 3 自动展示 #14 这类同歌异版本比直接静默无词更实用，但必须显式提示版本时长差以避免用户误以为同步故障；限制 Gate 2 跨脚本加 500ms 窗口可防止高产歌手未收录曲目随机撞中同歌手其他曲目。
- 被放弃的备选及影响：放弃直接拒判所有时长差 > 3.5s 的同歌候选（会导致 #14 等单曲/专辑尾奏差版本完全无词），也放弃自动按总时长差拉伸或平推时间轴（尾奏差异下会推歪原本对齐的歌词）。

### D-008：可选纯透明鼠标穿透桌面歌词采用系统内置 csc.exe + 纯 Win32 Layered Window + 零托盘 Edge Native Messaging（方案 2B）

- 日期：2026-12-01
- 状态：生效（替代 D-004 中原预留的 WPF 展示层方向，并界定与 D-005 零运行期落盘的边界）
- 决定：
  - 在保留纯扩展 Document PiP 作为免注册即用展示层的前提下，新增可选的纯透明（背景 `alpha = 0`，仅歌词不透明）与鼠标全穿透原生桌面歌词展示层，两者共享 `src/display/session.ts` 且运行期互斥。
  - 原生渲染端（`src/native/lyrics-overlay.cs`）采用方案 2B：纯文本单文件 C#（仅引用 Windows 10/11 预装 `System.Drawing.dll`，绝不引入 WinForms、WPF 或硬件 D3D11/Direct2D-WARP），使用 `WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT` 与 `UpdateLayeredWindow`、GDI+ `DrawString`（利用系统 Font Linking 避免中日英混排缺字）加纯 CPU 双层柔和暗影（紧贴柔接触影与宽幅环境投影，配 0.76 gamma LUT）合成 32bpp 预乘 BGRA，并启用 Per-Monitor V2 DPI 感知。
  - 通信与生命周期：采用零托盘 Edge Native Messaging（`chrome.runtime.connectNative` 匿名 stdio 管道、GUI 子系统直连 `.exe`），在 `src/manifest.json` 固定 RSA 公钥 `key`（私钥不留存）锁定跨机扩展 ID；提供由用户显式执行的幂等脚本 `scripts/install-native-host.ps1`（用系统内置 `$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe` 并支持 32 位回退与 `/codepage:65001` 现场编出 `dist/native/lyrics-overlay.exe`，写入单条免管理员权限的 `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\com.amlyrics.desktop_overlay`）与 `scripts/uninstall-native-host.ps1`（彻底清理）。同步仍由扩展侧 `session.ts` 驱动（薄渲染端，每句推一条精简帧 JSON），关窗或断连遇 `stdin` EOF 立即退出进程。
  - 零落盘边界：D-005 约束的是运行期用户数据落盘；一次性 `HKCU` 注册与 `dist/native/` 属于操作系统 IPC 安装足迹，原生进程运行期不写配置、缓存或日志，拖动坐标仅经 Native Messaging 暂存于浏览器会话内存 `chrome.storage.session`。
- 理由与依据：
  - 浏览器内核物理边界：Edge/Chromium 扩展与 Document PiP 无法实现窗口级纯透明露桌面与鼠标穿透，必须在外部引入极薄原生 Win32 窗口。
  - 跨机零外部依赖优先：设计上需支持免配置迁移至全新 Windows 10/11 电脑且尽量少偏离纯扩展；方案 2B 编译期与运行期均为零外部安装依赖（无需装 `.NET 10 Runtime`、`VC++ Redistributable`、C++ 编译器、Python 或 WebView2），且本机现场用微软内置 `csc.exe` 编译可显著降低未签名跨机二进制的 Windows Defender 误报。
  - 本机 Windows 11 (`10.0.26200`) Spike 实测数据（2026-12-01）：编译耗时 `409 ms`，产物体积 `25.0 KB`（`25,600 bytes`），冷启就绪 `121 ms`，渲染双语与解锁框后 `PrivateMemorySize64 = 16.77 MB`（`WorkingSet64 = 26.07 MB`），加载模块中 `d3d11`/`dxgi`/`d2d1`/`d3d10warp`/显卡驱动/WinForms/WPF 均为零（0 MB 显存），1.5 秒空闲 CPU 增量 `0.0 ms`，关闭/EOF 后 `15–24 ms` 退出码 0 干净结束（完成多屏 DPI 与超长行缩放加固后实测 `30.0 KB`、`PrivateMemorySize64 = 17.6 MB`，仍为 0 GPU/框架 DLL）。
- 被放弃的备选及影响：
  - 放弃 WPF / WinUI 3 / WebView2 / Electron：内存与框架依赖过重（35–200+ MB）。
  - 放弃硬件 DirectComposition + D3D11 与 Direct2D WIC 软件模式：前者拉入 30–100 MB 显卡驱动 DLL，后者在 Windows 上底层仍拉起 `d2d1.dll` + `d3d10warp.dll` 导致内存与方案 2B 相当却增加大量 COM 代码复杂度。
  - 放弃本地 `127.0.0.1` WebSocket 与系统托盘常驻：违背“不开歌词 0 进程、全部在扩展内控制”的目标。
  - 保留方案 2A（纯 C++ 静态/UCRT + 仅 `dwrite.dll` 蒙版描边，预估约 3–6 MB）作为后续可选极限省内存替代项：因 Native Messaging 帧协议语言无关，将来可原地替换 `lyrics-overlay.exe` 而不改动扩展代码。

### D-009：原生透明歌词新增可选零 GPU 哑光贴字底板开关（默认保持纯透明无底）

- 日期：2026-12-16
- 状态：生效（补充 D-008 的可读性增强选项，保持零 GPU 与零运行期落盘边界不变）
- 决定：
  - 原生桌面歌词默认仍保持 `0.1.0` 的纯透明无底渲染（`showBackdrop = false`，双层软暗影 + DWM 整窗 `85%` 不透明度）。
  - 在 Apple Music 页面右下角胶囊新增单按钮开关（`底`），可按需切换至贴字动态伸缩的哑光圆角底板（`showBackdrop = true`）：仅采用纯 GDI+ 零 GPU 合成（纯外缘 2 趟 `BoxBlurRegion` 柔和悬浮影 + `85%` 不透明度纵向微渐变填充 + `1px` 顶亮底暗渐变细高光边 + 实色前景字），单行自动收紧高度、空句全透明消失，字体字号与默认位置不变。
  - 底板开关状态仅存浏览器会话内存 `chrome.storage.session`，关浏览器自动重置，不落盘且不在弹窗重复堆叠控件。
  - 同时将 `D-007` Gate 3（`version_warning`）的版本时长差提示统一收口至工具栏扩展诊断弹窗，原生桌面浮层与 Document PiP 均不再叠加右上角 `版本差` 角标，避免母带尾奏几秒静音差在桌面上悬空产生干扰。
- 理由与依据：
  - 视觉实测表明，纯透明悬浮白字及 `~50%` 无模糊半透明底在纯白密排网页与高对比复杂界面上均易与底层锐利文字争抢视觉焦点；提高底板遮蔽度至 `85%` 可直接压制底层干扰，同时配合外投影与 `1px` 渐变细边在纯白网页与纯黑桌面均保持清晰边界。
  - 实机 A/B 对比后，L3 哑光渐变胶囊较 L1 纯平无边胶囊在纯黑桌面防融底与整体悬浮质感上更优，且复用现有 CPU 缓冲保持 `0 MB` 显存与 `0%` 静止 CPU。
- 被放弃的备选及影响：
  - 放弃 Windows Acrylic / Mica 实时背景模糊：会引入持续 GPU/DWM 合成开销，且与动态伸缩大圆角全穿透分层窗口存在矩形边界伪影冲突。
  - 放弃定时截屏采样桌面亮度自动反色：持续消耗 CPU/GPU 且在部分安全环境下敏感。
  - 放弃多底色循环切换：仅保留单一中性哑光底板开关，交互精简为与 `译` 对称的单字布尔按钮，降低维护与心智负担。

### D-010：收紧 Gate 2 同专辑补救边界并补齐跨语言双语标题与版本防错配规则

- 日期：2026-12-31
- 状态：生效（修订 D-007 的 Gate 2 同专辑分支与版本防错配惩罚细则）
- 决定：
  - Gate 2（`artist_duration`）统一要求 `artistSim >= 0.90`、跨文字体系标题（`hasCrossScriptTitles`）且 1500ms 窗口内去重标题唯一；在此基础上，同专辑匹配（`albumSim >= 0.80`）放宽时长窗口至 `<= 1500ms`，否则维持 `<= 500ms`。
  - 标题归一化（`src/core/text-normalize.ts`）与匹配器（`src/core/matcher.ts`）补齐实测暴露的 6 类命名与防错配边界：
    - 跨文字连字符双语标题（如 `ピースサイン - Peace Sign`）在排除版本后缀（如 `- From THE FIRST TAKE`、`- Live`、`- Japanese Ver.`）后双向拆段参与打分（上限 `0.95`），并在首轮未强早退时补充主段检索（`bilingual_core`）。
    - 扩展括号装饰清理覆盖 `( + 合作者 )`、`(Prod.&Feat. ...)`、`(From ...)`（显式排除 `From THE FIRST TAKE`）、中文影视主题曲括号与 `(唱片版)`/`(专辑版)`/`(单曲版)`；不再无条件剥离 `Japanese`/`English Version`。
    - 修正日文 `live` 正则为 `(?<!ラブ)ライブ` 消除 Love Live! 专辑误杀；补齐伴奏缩写 `(Inst.)`/`[Inst]`、外语重填词版本单向惩罚（按规范语种分组，如 `Japan Version` 与 `JP Ver.` 不互罚）以及精确交响/爱乐乐团翻奏惩罚（限定 `symphony orchestra`/`philharmonic`/交响乐团等，不裸匹配 `orchestra`）。
    - 艺人拆分补齐括号内别名（如 `BTS (防弹少年团)`），并对“单语素艺名对 2 词全名首词”（如 `Sia` 对 `Sia Furler`）提供停用词过滤且封顶 `0.75` 的前缀匹配（仅可过 Gate 1，不解锁 Gate 2/3）。
- 理由与依据：
  - 基于 77 首真实 Apple Music 曲目（`BOOTLEG` 全辑 14 首 + 跨日/欧美/韩/华语 63 首）实测复现了 3 起匹配失败（`ピースサイン - Peace Sign`、`Snow halation`、`Chandelier / Sia Furler`）、3 起静默错配（`What Was I Made For?` 错配大提琴交响纯音乐版、`You Were Beautiful` 错配英文版错失 0ms 韩语原版、`Spring Day` 错配日文版）及多起同专辑相近时长邻近曲目隐患（如 `Abbey Road` 826ms 差、`BOOTLEG` 483ms 差）。
  - 修订后 22 首离线基准仍保持 21/21 命中、0/22 错配且零新增未录制查询词，上述 6 首问题曲目及 12 首边界/反例曲目实机复测全部通过。
- 被放弃的备选及影响：
  - 放弃“JP Lookup 返回纯片假名艺人时切回原艺人名”：实查 `singles-22.json` 确认 `Hachi -> ハチ`、`hitorie -> ヒトリエ`、`Yorushika -> ヨルシカ`、`Yuika -> 『ユイカ』` 等原生日本艺人即为拉丁转纯片假名，启发式切换会误伤并破坏离线回归。
  - 放弃“按多艺人列表顺序对靠后艺人降权”：Apple Music 与网易云多艺人排序常不一致，剥离 `(From ...)` 加精确交响乐团惩罚已足够处理翻奏抢排且无排序副作用。
  - 代价：收紧 Gate 2 后不再尝试对“同专辑同文字但简繁全异”曲目走无标题补救（繁简转换仍按 `REQUIREMENTS.md` 留待后续决定）。

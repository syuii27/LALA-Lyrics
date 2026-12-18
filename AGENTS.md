# 工作规则

## 文件

- README.md：面向人类使用者，写项目做什么、为什么，以及怎样装好、运行和验证。装环境或第一次运行时读；不把开发规格或 agent 规则放在这里。
- AGENTS.md：面向 agent，工作规则的唯一来源和各文件的职责。每次开始读。
- CLAUDE.md：Claude Code 的入口，只写 @AGENTS.md；其他 agent 的入口文件也只导入 AGENTS.md，不复制规则。
- REQUIREMENTS.md：当前最小需求、暂不做项与验收标准的唯一来源。做方案设计、判断功能是否在范围或修改需求前读。
- PROGRESS.md：现在在哪，记录规则在它开头。每次开始读，结束时覆盖更新。
- DECISIONS.md：为什么这样定，记录规则在它开头。要改相关做法前读。
- LICENSE：开源协议（MIT）。
- .gitattributes：跨端统一换行符为 LF（保留 `.ps1` UTF-8 BOM）。
- package.json：项目脚本（`build`、`test`、`package`）与 Node.js 24+ 运行时要求声明，零外部依赖。
- src/：扩展与可选原生展示层源码。`manifest.json` 声明 Edge MV3 权限、固定公钥 `key` 与脚本；`core/` 为无 DOM 依赖的纯 TypeScript 核心模块，`collector/` 负责 Apple Music 网页状态采集，`background/` 为 MV3 service worker（含原生展示层 Native Messaging 单例桥），`display/` 为页面入口、渲染器无关同步会话及可插拔展示层（Document PiP 与原生透明桥），`popup/` 为诊断与原生透明歌词控制弹窗，`native/` 为零外部依赖的 Windows 纯 Win32 透明歌词渲染器 C# 源码。
- scripts/：本地构建与辅助脚本（`build.mjs` 使用 Node 24 内置类型剥离生成 `dist/`，零外部依赖且不触碰系统注册表；`package-release.mjs` 将纯净 `dist/`、原生源码与安装脚本打包至 `tmp/` 供 GitHub Release 分发；`install-native-host.ps1` 与 `uninstall-native-host.ps1` 供用户显式执行，负责用 Windows 内置 `csc.exe` 现场编译 `dist/native/lyrics-overlay.exe` 并增删单条用户级 `HKCU` Native Messaging 注册项；`record-fixtures.mjs` 用于按需重录 22 首离线回归夹具）。
- tests/：基于 `node:test` 的本地离线回归测试，直接运行 TypeScript 核心模块；`tests/fixtures/singles-22.json` 为 22 首跨语言基准曲目的离线接口快照。
- docs/：供 `README.md` 引用的无隐私实机预览截图（纯透明、哑光底板、画中画与页面控制胶囊），增删截图时同步核对引用与隐私边界。
- dist/：构建生成的 Edge 解压缩扩展目录，不进 git，可由 `npm.cmd run build` 重新生成；其中 `dist/native/` 由 `build.mjs` 跳过并保留，由 `scripts/install-native-host.ps1` 与 `scripts/uninstall-native-host.ps1` 按需生成或清理。
- tmp/：可重新生成的输出，不进 git，可以随时整个删掉。

## 规则

开始：读 AGENTS.md 与 PROGRESS.md，看未提交的改动，一句话说明本次目标与验收方式；其他文档与决策按需读。

范围：每次只推进一个明确、可验证的目标；目标不明确时指出缺项并等待，不自行推断或扩大。改动小到能逐行审阅，不夹带无关的清理或扩展，达到验收即停。

确认：改变范围、验收或主要方案，新增依赖或费用，难以撤销的删除或覆盖，push 或对外发布，未经明确授权时先说明影响并等确认；已授权的操作与其余常规操作直接做。

复用：写新代码前先查项目已有的代码与依赖、标准库和官方文档，能用就不自己写；新依赖须真正替代要自己写和维护的代码与测试。

实现：只写当前需要的代码、配置与文档；有真实重复或明确需求，才引入抽象或新机制。注释只写代码表达不了的契约与理由。

验证：跑与改动相关的检查。只有实际运行并核对过的才写"已验证"，其余标"未验证："；数字附适用范围，结论写明限制；不靠削弱检查宣称完成。

文档：一个解释只有一个家，别处引用。正文只写当前事实：进度归 PROGRESS.md，理由归 DECISIONS.md，经过归版本历史。删减须保留条件、例外与后果，单纯变短不算改进。

留存：以后还要用的结论写进文档，文档引用的文件进版本库或写明来源与生成方法，都不只留在版本历史或临时文件里；没有合适的文档就新建并在 AGENTS.md 登记职责与何时读。

结束：更新受影响的文档，覆盖更新 PROGRESS.md，符合 DECISIONS.md 准入的才追加决策；提交全部改动，未完成的也提交，并在 PROGRESS.md 写明做到哪、还差什么，收尾后工作区干净；报告结果、验证与剩余限制。

只读：审查、讨论类任务只给结果，不改文件、不建记录、不提交。

审查：交一个新上下文的子代理按 AGENTS.md、REQUIREMENTS.md 和 DECISIONS.md 审查指定的范围，只回清单；主会话逐条核实，用户选定后每条或每组作为一个目标单独改。代码正确性另用 agent 自带的代码审查。

格式：纯文本优先，不用装饰符号，表格只放表格数据。对话与文档用中文，代码、注释与提交说明用英文，术语保留原文。

迁移：路径与依赖可迁移，复制目录到另一台机器，按 README 装好外部依赖即可恢复开发。

禁止：不改用户级或系统级配置，也不往 agent 自己的目录里放项目文件；项目知识不存进 agent 私有记忆；不提交凭证、本地环境、缓存与可再生成的产物，按目录或类型写进 .gitignore。

改进：重复出现的问题优先用代码或检查解决；只有长期必要的规则才写进 AGENTS.md，失效即删。项目特有的规则放在最后。

## 项目特有的规则

接口边界：调用网易云等第三方非公开接口时，仅在用户本机网络下常规请求并控制频率，不做 IP 伪装（如伪造 X-Real-IP）或绕过地域风控；若后续使用登录态 Cookie 或凭证，严禁写入仓库或明文留存进日志。

分层解耦：采集层、匹配与同步核心、展示层保持解耦，核心匹配与同步逻辑保持无 DOM 依赖以便在本地离线回归测试。

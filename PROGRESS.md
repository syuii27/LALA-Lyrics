# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成阶段 1 全面复核与阶段 2（方案 2B：纯透明鼠标穿透原生桌面歌词 + 零托盘 Edge Native Messaging 集成）全部代码、脚本、单测与文档更新；35/35 离线单测、19 产物构建校验及本机 Windows 11 原生渲染 Spike 实测全部通过，待用户显式运行一次性 `HKCU` 注册脚本并在 Edge 实机验收。

## 最近完成

- 阶段 1 全面复核与微修：
  - 核查阶段 1 累计改动确认无阻塞缺陷，并在 `src/display/pip-renderer.ts` 补齐 `pipWindow` `pagehide` 时的 `clearHoverTimer` 清理。
- 阶段 2 方案 2B 实现与文档落地：
  - 决策与需求文档：在 `DECISIONS.md` 追加 `D-008`（固化方案 2B、Spike 实测数据、`D-005` 零运行期落盘边界与 2A 预留退路），同步更新 `REQUIREMENTS.md`、`AGENTS.md` 与 `README.md`。
  - 原生纯透明渲染端（`src/native/lyrics-overlay.cs`）：纯文本单文件 C#（仅依赖系统预装 `System.Drawing.dll`，零 WinForms/WPF/D2D-WARP），基于 `WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE` 与 `UpdateLayeredWindow`，实现 1-pass GDI+ `DrawString`（系统 Font Linking 防中日英缺字）+ 纯 CPU 圆形膨胀描边与盒式柔暗影、Per-Monitor V2 DPI 感知、解锁半透明定位框（左键拖动、右键/`Esc`/点“锁定”锁回穿透、点 `×` 关闭）及 `stdin` EOF 自动退出。
  - 协议与跨机安装脚本：`src/core/native-protocol.ts`（纯帧构建与零重复差分，`tests/native-protocol.test.ts` 单测）；`scripts/install-native-host.ps1` 与 `scripts/uninstall-native-host.ps1`（动态由 `manifest.json` 固定公钥推导扩展 ID，用内置 `csc.exe` 现场编至 `dist/native/lyrics-overlay.exe`，写无 BOM UTF-8 清单与单条用户级 `HKCU` 注册项）；`scripts/build.mjs` 跳过 `src/native` 并在重构建时保留 `dist/native/`。
  - 扩展零托盘集成：`src/manifest.json` 加入 `nativeMessaging` 与固定 RSA 公钥 `key`（推导扩展 ID：`mbbfdejkcoekbfpchmlmpmdhooaacjha`）；`src/background/service-worker.ts` 实现单例 `nativePort`、泛化活跃展示门禁、会话内存暂存拖动坐标 `nativeOverlayPos`、`NATIVE_OPEN/FRAME/CONTROL/CLOSE` 及关页即杀进程；`src/display/native-renderer.ts` 复用 `display/session.ts` 接入；`src/display/loader.ts` 提供统一极简胶囊（`歌词 | 透明` -> 激活态 `拖动 | 译 | 关闭`）；`src/popup/` 在透明窗开启时提供工具栏解锁/切换译文/关闭控制。
- 已验证：
  - 本机 Windows 11 (`10.0.26200`) 原生渲染端 Spike 实测：系统内置 `csc.exe` 编译耗时 `409 ms`、单文件 `25.0 KB`（`25,600 bytes`）；冷启就绪 `121 ms`；全命令协议测试（双语日语+中文、转义引号、版本差、解锁框、锁回、译文开关、`close`）通过；`PrivateMemorySize64 = 16.77 MB`（`WorkingSet64 = 26.07 MB`），加载模块中无任何 D3D/DXGI/D2D/WARP/显卡驱动/WinForms/WPF；1.5 秒空闲 CPU 增量 `0.0 ms`；`stdin` EOF / `close` 后 `15–24 ms` 以退出码 `0` 干净结束。
  - `npm.cmd test`：35/35 离线单测全部通过（含新增 `native-protocol.test.ts` 与 22 首 Singles 基准）。
  - `npm.cmd run build`：生成 19 个扩展文件到 `dist/`（无 `.cs` 泄漏，无 `dist/core/types.js`）；17 个 `.js` 文件通过 `node --check`；`dist/manifest.json` 12 处资源引用存在；全部 12 个 ESM 模块在 Node 24 加载通过。
  - 递归核查 `src/`（含 `src/native/lyrics-overlay.cs`）：零引用 `storage.local`、`storage.sync`、`localStorage`、`indexedDB`、`File.Write`、`StreamWriter` 或 `Registry.`。
  - PowerShell AST 语法检查 `install-native-host.ps1` 与 `uninstall-native-host.ps1` 均通过，且推导扩展 ID 与 Node 校验一致（`mbbfdejkcoekbfpchmlmpmdhooaacjha`）。
- 未验证：
  - 因 `AGENTS.md` 禁止 Agent 擅自修改用户级注册表，本机尚未执行 `scripts\install-native-host.ps1` 写入 `HKCU`，因此 Edge 实机经 `connectNative` 拉起 `lyrics-overlay.exe` 的全链路（含纯白/纯黑屏幕视觉观感、多屏/高 DPI 实际拖动手感、穿透点击、扩展弹窗远程解锁与关页退出）待用户运行安装脚本后实机验收。

## 下一步

1. 用户显式运行 `powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1` 编译并注册本机 `HKCU` Native Messaging Host，随后在 `edge://extensions/` 重新加载 `dist/`（因新增固定 `key`，本次重载扩展 ID 会变为固定值 `mbbfdejkcoekbfpchmlmpmdhooaacjha`）。
2. 在 Apple Music 网页版实机测试“透明”桌面歌词的视觉清晰度（纯白与纯黑背景）、鼠标全穿透、解锁拖动、扩展弹窗控制与关窗退进程表现；若发现视觉或交互微调点再按需收口。

## 阻塞项

无。

# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成播放中歌词大跨度提前跳句故障的根因修复，以及第 2 阶段双路审查暴露的全部 4 组代码、脚本与文档加固（共 5 组独立提交）；本地 35/35 离线单测、20 文件 `dist/` 构建、原生端 `dist/native/lyrics-overlay.exe` 重编与协议基准、PowerShell AST 检查及全量零落盘扫描均已通过，等待用户在 Edge 实机刷新扩展复核。

## 最近完成

- 第 0 组（`2671b0c`）：修复 Apple Music Web（MusicKit JS + MSE 无缝连播）中 `<audio>.currentTime` 跨曲累计或切歌后残留旧 `<audio>` 导致歌词大幅跳到后面句子的根因。`reconcileClockAnchor` 增加 `audioCurrentTimeSec` 与 `musicKitCurrentTimeSec` 偏差上限（`2.5s`）及曲目时长溢出守卫（`duration + 2.0s`），超界立即回退 `musicKitCurrentTimeSec`；`session.ts` 拆分 `seeked` 与 `durationchange`/`loadedmetadata`，切歌及发生时钟偏离时重扫 `<audio>` 并选取最贴近 MusicKit 进度的元素；`main-world.ts` 新增仅本页回传的 `REQUEST_LOCAL_SNAPSHOT`。
- 第 1 组（`9f233ea`）：加固原生 Win32 渲染端 `src/native/lyrics-overlay.cs`——拖动期间改用 `WM_ENTERSIZEMOVE`/`WM_MOVE`/`WM_EXITSIZEMOVE` + `UpdateLayeredWindow(..., IntPtr.Zero, ...)` 消除切句回弹；补齐多显示器与每屏 DPI 感知、`WM_DISPLAYCHANGE` 与全窗工作区夹紧；坐标 JSON 序列化改用 `CultureInfo.InvariantCulture` 避免负坐标异常；补齐顶层异常守卫、显式 `ReleaseMutex`、`SendJson` 完整写循环与 `_dibBitmap` 清理；解锁态增加 `SetForegroundWindow` 使 `Esc` 立即可用；缓存字体/`StringFormat`/解锁底板并加入超长行自动缩字防截断。已同步重编工作区 `dist/native/lyrics-overlay.exe`（未改注册表）。
- 第 2 组（`f22acbe`）：加固 MV3 原生桥与会话竞态——`service-worker.ts` 权威覆写 `showTrans`、校验标签页仍处于 `music.apple.com` 并在失活时清理原生持有态（零 `chrome.tabs.onUpdated`）、替换待决 `NATIVE_OPEN` 时立即结算、开启原生或 PiP 时通过 `FORCE_CLOSE_PIP` 跨标签互斥、移除展示路径的全局活跃快照回落；`loader.ts` 增加 `pagehide`/`pageshow` 跨 `await` 孤儿防护并在断连时展示原因提示；`native-renderer.ts` 提前注册 `NATIVE_STATUS_PUSH`、将就绪超时提高至 `2500ms` 并在发送失败/失效时清理会话；修正 `native-protocol.ts` 冗余分支。
- 第 3 组（`58ceddd`）：加固 `scripts/install-native-host.ps1` 与 `scripts/uninstall-native-host.ps1`——编译加 `/codepage:65001`、按 `$env:SystemRoot` 查找 64/32 位 `csc.exe`、优先读 `src\manifest.json`（兼容缺省 `src/` 的迁移目录）并做 StrictMode 安全属性检查、统一使用 `-LiteralPath` 与 `WaitForExit(3000)`、卸载脚本核对 `HKCU` 注册路径防止误删迁移后的新目录注册项（支持 `-ForceRegistry`）。
- 第 4 组（本次提交）：提取公共文案模块 `src/display/status-text.ts` 消除 `pip-renderer.ts` 与 `native-renderer.ts` 重复实现并登记进 `src/manifest.json`；同步 `REQUIREMENTS.md`、`DECISIONS.md`、`README.md`、`AGENTS.md` 与当前实现一致（柔暗影文案、运行期零落盘与安装足迹边界、迁移文件清单、页面胶囊与弹窗按钮名称区分、`dist/native/` 职责）。

### 验证状态

- 已验证：
  - `npm.cmd test`：35/35 离线单元测试与 22 首 Singles 回归基准全部通过（含 `<audio>` 跨曲偏离回退与 `native-protocol` 回归用例）。
  - `npm.cmd run build`：零依赖构建 20 个文件到 `dist/`，保留已有 `dist/native/`（`lyrics-overlay.exe` 30,720 字节与主机清单），无 `.cs` 或 `core/types.js` 混入。
  - 全量产物完整性校验：`dist/manifest.json` 引用的 13/13 资源全部存在，全部 18 个 `dist/**/*.js` 通过 `node --check`，13/13 核心与展示 ESM 模块可直接加载。
  - 原生 Win32 渲染端实测（本机 Windows 11 `10.0.26200`）：`/codepage:65001` 编出 `30.0 KB`，`PrivateMemorySize64 = 17.6 MB`（`WorkingSet64 = 26.5 MB`），`HeavyOrGpu = NONE`（0 显存/GPU/框架 DLL），`close`/EOF `30 ms` 内退出码 `0`。
  - PowerShell 脚本检查：`install-native-host.ps1` 与 `uninstall-native-host.ps1` 均保留 UTF-8 BOM、PowerShell AST 零语法错误、扩展 ID 推导值为 `mbbfdejkcoekbfpchmlmpmdhooaacjha`。
  - 零运行期落盘审计：扫描 `src/` 全部 22 个文件，`storage.local`/`storage.sync`/`localStorage`/`indexedDB`/`File.Write`/`StreamWriter`/`Registry.` 匹配数为 0。
- 未验证：
  - Edge 实机连续自然播放多首切歌（验证跨曲 MSE 时间轴不再跳句）、解锁拖动切句不回弹、超长句自动缩字、多屏 DPI 与跨标签 PiP/透明互斥。

## 下一步

1. 用户在 `edge://extensions/` 点击刷新 `dist/` 并重新加载 `music.apple.com` 页面（无需重跑 `install-native-host.ps1`，工作区 `dist/native/lyrics-overlay.exe` 已同步重编）。
2. 在 Edge 实机连续自动播放切歌、尝试解锁拖动与超长句显示，确认时间同步与透明展示符合预期。

## 阻塞项

无。

# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

LALA `v0.2.0` 已在本地 `main` 分支定稿（保留 `v0.1.0` 标签 `f0fc4b1` 可随时回退，尚未推送）：原生透明歌词新增网页胶囊单按钮 `底` 开关，可在默认纯透明无底与零 GPU 哑光圆角底板（L3）间即时切换；全量离线测试、扩展构建、原生端管道实测与 `v0.2.0` 分发包打包均已通过。

## 最近完成

- 原生透明歌词底板开关与 L3 哑光胶囊定稿：
  - 协议与状态（`src/core/native-protocol.ts`、`src/background/service-worker.ts`、`src/display/native-renderer.ts`、`src/display/loader.ts`）：精简为布尔开关 `showBackdrop`（默认 `false` 保持 `0.1.0` 纯透明无底），仅在 Apple Music 页面右下角胶囊提供 `底` 按钮切换，状态仅存 `chrome.storage.session` 内存。
  - 原生渲染（`src/native/lyrics-overlay.cs`）：开启底板时绘制贴字动态伸缩的 L3 哑光圆角胶囊（纯外缘 2 趟 `BoxBlurRegion` 柔和悬浮影 + `85%` 纵向微渐变填充 + `1px` 渐变细高光边 + 实色前景字），单行自动收紧高度、空句全透明消失，现行字号与默认位置不变。
- 移除展示层版本差角标：从原生桌面端与 Document PiP 移除右上角 `版本差` 角标与死代码 `formatDiffSec`，仅保留在工具栏扩展诊断弹窗中展示，避免跨平台尾奏静音差在桌面上产生悬空视觉干扰。
- 版本与文档同步：升级 `package.json` 与 `src/manifest.json` 至 `0.2.0`，补齐协议单测，同步更新 `README.md`、`REQUIREMENTS.md`、`DECISIONS.md`（`D-007` 状态与 `D-009`）。

### 验证状态

- 已验证：
  - `npm.cmd test`：36/36 离线单元测试与 22 首基准回归全部通过。
  - `npm.cmd run package` 与全量完整性/零落盘审计：构建 20 文件至 `dist/`，生成 `tmp/lala-lyrics-v0.2.0-win-edge.zip`（`80.8 KB`，25 文件不含 `dist/native/`），零运行期磁盘写入。
  - 原生端编译与管道实测：`csc.exe` 编出 `32,256` 字节（`31.5 KB`），`/target:winexe` 重定向管道测试底板/无底/解锁与关闭通过（`readyMs = 58`，`closeMs = 19`，`exitCode = 0`）。
- 未验证：
  - 用户本机重编 `dist/native/lyrics-overlay.exe` 并在 Edge 刷新 `dist/` 后的最终版复核。
  - 推送 `main` 至 GitHub 与发布 `v0.2.0` Release（待用户确认后执行）。

## 下一步

1. 用户运行 `powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1` 并在 Edge 刷新扩展复核最终 `0.2.0` 版本（页面胶囊 `底` 按钮与无底/哑光底板切换）。
2. 确认无误后推送 `main` 分支并在 GitHub 发布 `v0.2.0` Release（上传 `tmp/lala-lyrics-v0.2.0-win-edge.zip`）。

## 阻塞项

无。

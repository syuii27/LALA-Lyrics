# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成纯扩展阶段 1（Document PiP 极简优化与展示会话解耦），33/33 本地离线测试与 17 产物构建校验全部通过；准备在 Edge 实机复测，随后按用户确认推进阶段 2“最少偏离纯扩展”的纯透明与鼠标穿透桌面歌词方案。

## 最近完成

- 核心语种判定（`src/core/sync-engine.ts`、`tests/sync-engine.test.ts`）：
  - 新增纯函数 `detectLyricsLanguage`（按整曲原文自动判定 `ja` / `ko` / `zh` / `other`，并用 `WeakMap` 按歌词数组引用缓存），在 `DisplayViewState` 暴露 `hasTranslation` 与 `lyricsLang`，避免日语汉字按中文字形渲染并为后续原生透明层复用语种信息。
- 展示层解耦与 Document PiP 极简优化（`src/display/`、`src/manifest.json`）：
  - 将原 `pip-controller.ts` 拆为与展示形态无关的 `display/session.ts`（时钟锚点、事件驱动按句调度、SW 同步、冷却重试）与 `display/pip-renderer.ts`（纯 Document PiP 渲染器），`pip-controller.ts` 收敛为轻薄胶水入口；同步补齐 `manifest.json` 的 `web_accessible_resources`。
  - 去掉 PiP 窗口内部重复顶栏与多余 `×` 按钮，打开时渐进传入 `disallowReturnToOpener: true`（保留浏览器记忆尺寸位置）；常态仅显示纯净歌词（`version_warning` 版本差保持极细常驻角标满足 `D-007`），鼠标悬停淡入歌名与单个“译”开关（无译文自动隐藏，点击后 `.blur()` 防焦点粘滞）。
  - 优化中日英排版（`:lang(ja)` 优先 `Yu Gothic UI` 与 `word-break: auto-phrase`、`:lang(zh-CN)` 优先 `Microsoft YaHei UI`、`text-wrap: balance`）、`clamp()` 随窗平滑字号、静态前奏点 `· · ·`、150ms 换句轻量过渡（尊重 `prefers-reduced-motion`），并避免每次切句重建曲目 DOM。
  - 精简 `display/loader.ts` 右下角入口为低不透明度小角标“歌词”（悬停或开窗亮起，保持零启动开销与点击手势同步 `requestWindow()`），保持现有 50 首会话内存缓存不变。
  - 更新 `README.md` 中的入口按钮文案与悬停译文开关说明。
- 已验证：
  - `npm.cmd test` 33/33 离线单元测试与 22 首 Singles 基准全部通过（含新增 `detectLyricsLanguage` 及 `hasTranslation`/`lyricsLang` 断言）。
  - `npm.cmd run build` 生成 17 个文件到 `dist/`（无 `dist/core/types.js`）；全部 15 个 `.js` 文件通过 `node --check`；`dist/manifest.json` 全部 10 项文件引用存在；`dist/core/`（7 个）与 `dist/display/`（3 个）全部 10 个运行期 ESM 模块在 Node 24 加载通过。
  - 递归检索 `src/` 确认零引用 `storage.local`、`storage.sync`、`localStorage` 或 `indexedDB`。
- 未验证：
  - Edge 实机 UI 与交互效果：去双顶栏与 `disallowReturnToOpener: true` 实际表现、悬停浮层与“译”开关响应、日语与中文双语混排字形、不同 Windows DPI 与压扁窗口下的 `clamp()` 排版，以及前期四阶段轻量化的 SW 休眠与 session 缓存复测。

## 下一步

1. 在 Windows Edge `edge://extensions/` 刷新 `dist/` 实机核验优化后的 Document PiP 效果。
2. 待确认阶段 2“最少偏离纯扩展”纯透明与鼠标穿透方案（方案 2B 系统内置 `csc.exe` + 零托盘 Edge Native Messaging + `D-008` 与 `REQUIREMENTS.md` 更新）后，先做本机最小透明窗口 Spike 实测真实内存与渲染效果，再正式接入 `display/session.ts`。

## 阻塞项

无。

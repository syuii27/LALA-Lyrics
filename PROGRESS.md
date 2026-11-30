# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成 MVP 全部编码（Step 1–4：采集层、多策略匹配器、LRC/译文解析与质量优选、零落盘会话缓存、毫秒同步核心、可插拔 Document PiP 双语置顶窗与 `README.md`），本地离线测试与构建全量通过，待在 Windows Edge 实机完成最后一项端到端验收。

## 最近完成

- Step 4（同步引擎、可插拔 Document PiP 双语展示与文档收口）：
  - 新增 `src/core/sync-engine.ts`：纯 TypeScript 毫秒同步核心（无 DOM 依赖），实现基于 `<audio>.currentTime` 与 `performance.now()` 的单调时钟插值、纯参数 `offsetMs`（MVP 默认 0，不落盘）、切歌瞬间残留 `<audio>.currentTime` 防护、二分法当前句定位、`DisplayViewState` 全边界视图推导以及可插拔 `LyricsRenderer` 展示层契约。
  - 更新 `src/manifest.json` 与 `src/background/service-worker.ts`：新增 `display/loader.js`（ISOLATED）与仅限 `music.apple.com` 的 `web_accessible_resources`；补齐扩展重载时自动重注 `display/loader.js`、SW 主动广播 `LYRICS_STATE_PUSH` 与页面拉取 `GET_PAGE_LYRICS_STATE` 消息通道。
  - 新增 `src/display/loader.ts` 与 `src/display/pip-controller.ts`：在 `music.apple.com` 注入 Shadow DOM 轻入口“双语歌词”按钮，用户手势直接触发 Document PiP 桌面置顶双语窗口；复用 `normalizePlaybackPayload` 统一 `trackKey`；通过 `<audio>` 事件监听 + `pipWindow.requestAnimationFrame` + 100ms 备用定时器驱动毫秒同步；展示上一句/当前句（原文+简体中文译文）/下一句、`version_warning` 版本时长差徽标、暂停指示，并在切歌/无曲目/纯音乐/无词/未命中/异常时立即清屏，页面刷新或关闭时自动清理资源。
  - 新增 `tests/sync-engine.test.ts`，更新 `AGENTS.md` 文件索引与 `README.md` 安装、运行及端到端验证指南。
- 已验证：
  - `npm.cmd test` 29/29 离线单元测试全部通过（含 `sync-engine` 4 组、`lrc-parser` 4 组、`lyrics-resolver` 4 组、`matcher` 含 22 首 Singles 离线回归 8 组、`normalize-snapshot` 6 组、`providers` 3 组；22 首回归基准保持网易云已收录 21/21 命中、精确版本 20/21、全量 0/22 错配）。
  - `npm.cmd run build` 生成 16 个产物文件到 `dist/`；全部 14 个生成 `.js` 文件通过 `node --check`；`dist/manifest.json` JSON 校验通过；`dist/core/` 全部 8 个模块通过 Node 24 原生 ESM 导入校验。
  - 递归检索 `src/` 全目录确认零引用 `storage.local`、`storage.sync`、`localStorage` 或 `indexedDB`，仅使用 `chrome.storage.session`。
  - Edge 实机已验证（Step 1–3 采样，样本外新曲 `風、光る。 / Sangatsu no Phantasia` 等）：采集、跨区补名、Top-3 质量优选、32 行双语解析对齐与 `chrome.storage.session` 缓存计数均正常。
- 未验证：
  - Step 4 在 Windows Edge 实机的 Document PiP 置顶显示、跨应用切换保活、正常播放/暂停/恢复/拖动进度同步精度（<= 500ms）、各类边界清屏与 `version_warning` 徽标、页面刷新关闭重开、`chrome.storage.local` 为空核验以及 SW 休眠后 `chrome.storage.session` 命中验证，待用户实机验收反馈。

## 下一步

1. 在 Windows Edge 上重新加载 `dist/`，按 `README.md` 与 `REQUIREMENTS.md` 逐项完成实机端到端验收；如实机发现体验或同步细节问题，按单目标逐项修复并补离线回归单测。

## 阻塞项

无。

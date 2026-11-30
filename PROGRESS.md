# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成 MVP 全量开发（Step 1–4）及 Step 3–4 双代理只读审查后全部三组问题修复（高优先级 #1–#5、中优先级 #6–#9、低优先级 #10–#12），本地 31/31 离线测试与构建校验全部通过，准备在 Windows Edge 实机复测边界项并按需迭代。

## 最近完成

- 第 1 组高优先级修复（#1–#5，提交 `2c63a5a`）：
  - `matcher.ts` 与 `lyrics-resolver.ts` 在搜索阶段限流或网络不可达/超时发生时立即中止后续轮次及歌词探测；`service-worker.ts` 区分限流（60s）与不可达/超时（15s）冷却期并持久化到 `chrome.storage.session`。
  - `service-worker.ts` 新增 `tabs.onUpdated` 离开 `music.apple.com` 的快照清理及存活标签页剪枝，并改为按 tabId 独立组装和推送 `LYRICS_STATE_PUSH` / `GET_PAGE_LYRICS_STATE`，避免多标签页与本地 `<audio>` 互相污染。
  - `pip-controller.ts` 补齐 `applySwState` 的 `observedAtMs` 时间单调性校验、扩展重载后 `!chrome.runtime?.id` 自清理卸载，以及 `openingPip` 并发锁、`loopWindow` 句柄隔离与 `requestWindow` 异步返回后的 `disposed` 校验。
- 第 2 组中优先级修复（#6–#9，提交 `567a455`）：
  - `sync-engine.ts` 与 `pip-controller.ts` 补齐切歌重置 `musicKitTimeSec`、基于 `outgoingAudioTimeSec` 与媒体切换事件（`loadedmetadata`/`emptied`/`durationchange`）精准解除切歌保护、`effectivePlaying` 统一源自 `clockAnchor`，以及 MusicKit 回退模式使用 `maxTimeMs` 封顶防止向后回跳。
  - `lyrics-resolver.ts` 与 `service-worker.ts` 实现冷却期结束后同曲自动恢复解析，且不再将瞬时/冷却错误状态写入 `activeResolved` 会话存储。
  - `pip-controller.ts` 保持现有窗口形态不变，仅加固 `.header` 层级、`.stage` `overflow: hidden` / `justify-content: safe center`、当前双语 2 行截断与矮窗自动隐藏上下句，避免缩窗或长句溢盖顶栏。
  - `lrc-parser.ts` 扩展 `CREDIT_LINE_RE` 致谢前缀、过滤全 `00:00`/偏移全归零伪同步壳、统一 `hasTranslation` 与 `qualityTier` 口径并让正文句在同 `00:00` 优先匹配译文。
- 第 3 组低优先级修复（#10–#12，本次提交）：
  - `lyrics-resolver.ts` 与 `service-worker.ts` 修复 `bypassCache` 转未命中时清旧正向缓存、探针瞬时错误不覆写正常在播歌词、`generation`/`disposed` 防止晚到在途请求覆盖外部结果或卸载后回调，以及切到已缓存曲目单次推送去重。
  - `pip-controller.ts` 脏检查签名补齐 `prevLine.text`，并将 `sync-engine.ts` 与 `service-worker.ts` 的中文 UI 文案下沉至展示层与弹窗，保持核心与后台代码英文解耦。
  - 补齐 `tests/matcher.test.ts`、`tests/lrc-parser.test.ts`、`tests/lyrics-resolver.test.ts` 与 `tests/sync-engine.test.ts` 回归单测。
- 已验证：
  - `npm.cmd test` 31/31 离线单元测试全部通过（含 22 首 Singles 离线回归基准：网易云已收录 21/21 命中、精确版本 20/21、全量 0/22 错配）。
  - `npm.cmd run build` 生成 16 个文件到 `dist/`；全部 14 个生成 `.js` 文件通过 `node --check`；`dist/manifest.json` 与 `dist/core/` 全部 8 个 ESM 模块加载校验通过。
  - 递归检索 `src/` 全目录确认零引用 `storage.local`、`storage.sync`、`localStorage` 或 `indexedDB`，仅使用 `chrome.storage.session`。
  - Edge 实机已验证（Step 1–3 与 Step 4 初步体验）：采集、跨区补名、Top-3 质量优选、双语解析与 Document PiP 基本播放同步初步可用。
- 未验证：
  - 本次三组审查修复后的边界场景（扩展重载自动关闭旧 PiP、多标签页与离开 Apple Music 跳转清理、快速切歌与缩窗防溢出、`chrome.storage.local` 为空核验及 SW 休眠后 `chrome.storage.session` 命中）尚未在 Edge 实机复测。

## 下一步

1. 在 Windows Edge `edge://extensions/` 重新加载最新 `dist/` 后做实机边界复测；后续按需决定是否调整 Document PiP 窗口形态或进入后 MVP 增强项（如多源回退、非日区补名或原生 WPF 展示层）。

## 阻塞项

无。

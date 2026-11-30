# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成 MVP（Step 1–4）、双代理审查三组加固及全部四阶段轻量化与代码精简（按用户确认的 1B 按需匹配 + 2A 保留探针轻改 + 3 同意去启动按钮 `backdrop-filter`），32/32 本地离线测试与 15 产物构建校验全部通过，准备在 Edge 实机复核轻量化与按需休眠表现。

## 最近完成

- 阶段 1（提交 `2f6c655`）：
  - `main-world.ts` 延后 DOM/MediaSession 读取、将永续 3s `fallbackPoll` 改为有限退避加 `play`/`visibilitychange` 唤醒，并在 PiP 关闭期间停发稳态 `playbackTimeDidChange`；`bridge.ts` 仅转发状态跃迁并监听 `pagehide`/`pageshow` 上报 `TAB_UNLOADING`。
  - `service-worker.ts` 移除无 `"tabs"` 权限反成全网唤醒源的 `chrome.tabs.onUpdated`、优化 `tabs.onRemoved` 无关标签快速返回不水合整表、落地 1B 按需匹配（仅 `pipOpenTabIds` 非空或弹窗打开时联网匹配），并配合 `lyrics-resolver.ts` 透传 `retryAtMs` 在页面侧单次 `setTimeout` 实现冷却到期自动重试。
- 阶段 2（提交 `967638e`）：
  - `sync-engine.ts` 新增纯函数 `computeNextWakeDelayMs`（按下一句时间戳动态单次 `setTimeout`，播放态 1.5s 校漂封顶，暂停/非 `ready`/末句后返回 `null` 即 0 定时器）与对应单测。
  - `pip-controller.ts` 移除 60fps `rAF` 与 100ms 轮询，改为解耦的事件驱动调度（挂在音频播放免节流页面侧，正向复用至未来原生展示层）、缓存 `boundAudio` 节点并改为零分配标量/引用脏检查。
- 阶段 3（提交 `e7e0e4d`）：
  - `display/loader.ts` 仅留无 `backdrop-filter` 的轻入口按钮（5.3 KB，零启动 import/监听/IPC），用户点击 `requestWindow()` 后懒加载 `pip-controller.js`，关窗立即卸载全部监听并释放歌词引用。
  - `service-worker.ts` 将 `chrome.storage.session` 改为按曲分键 `lc:<trackKey>` + `lcKeys` 索引、删除 `activeResolved` 副本与 `recentEvents` 落盘、读缓存命中不写盘，并合并 `manifest.json` 与 `executeScript` 的 `ISOLATED` 条目。
- 阶段 4（本次提交）：
  - `scripts/build.mjs` 跳过全空白纯类型产物（消除死文件 `dist/core/types.js`，产物 16 -> 15 个）。
  - 抽离 `createEmptyResolvedResult`、`makeFailedAlternateTrace`、`buildMatchResult` 与 `sync-engine` base 对象，移除 `providers.ts` 冗余 `buildTimeoutSignal` 回退与旧 `getRateLimitUntilMs` 兼容路径。
  - 按 2A 优化 `popup.ts`（轮询 800ms -> 2000ms、紧凑字段签名取代对全量 `lines` 的 `JSON.stringify`、选择性重绘事件日志、移除冗余 250ms 刷新定时器），并同步更新 `REQUIREMENTS.md`、`README.md` 与 `PROGRESS.md`。
- 已验证：
  - `npm.cmd test` 32/32 离线单元测试全部通过（含新增 `computeNextWakeDelayMs`、`retryAtMs` 及原有 22 首 Singles 基准：网易云已收录 21/21 命中、精确版本 20/21、全量 0/22 错配）。
  - `npm.cmd run build` 生成 15 个文件到 `dist/`（已确认无 `dist/core/types.js`）；全部 13 个 `.js` 文件通过 `node --check`；`dist/manifest.json` 与 `dist/core/` 全部 7 个运行期 ESM 模块加载通过。
  - 递归检索 `src/` 全目录确认零引用 `storage.local`、`storage.sync`、`localStorage` 或 `indexedDB`，仅使用 `chrome.storage.session`。
- 未验证：
  - 四阶段轻量化改造在 Windows Edge 实机的运行表现尚未复测，包括：稳态播放约 30–40s 后 `edge://extensions/` 中 Service Worker 自动休眠、未开 PiP 听歌时零匹配请求且点击按钮后懒加载瞬开 PiP、关闭 PiP 停止监听、PiP DevTools Performance 中播放态唤醒 <=2 次/秒与暂停态 0 唤醒、按曲分键 session 缓存在 SW 重启后命中及 `chrome.storage.local` 为空。

## 下一步

1. 在 Windows Edge `edge://extensions/` 重新加载最新 `dist/`，按上述未验证清单实机复测；确认满意后即可长期使用，或按需规划 Document PiP 窗口形态定制 / 后期原生 Win32 透明穿透展示层。

## 阻塞项

无。

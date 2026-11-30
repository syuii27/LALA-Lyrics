# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成 Step 1–2 编码、多代理审查后的代码质量加固（提交 `71179f0`）以及按选项 1A（零本地持久化、无状态纯自动）的文档与决策对齐（`D-005`～`D-007`），准备进入瘦身后的 Step 3。

## 最近完成

- 目标 1（代码质量加固，提交 `71179f0`）：
  - 修复 `src/core/text-normalize.ts` 正则词边界误伤（`The Feather`、`Song (Vertigo)`）、`feat.` 与逗号多歌手拆分、单字相似度击穿及专辑名误罚问题，补齐 `カバー`/`翻自`/`原唱` 翻唱检测与跨文字体系判定。
  - 修复 `src/core/matcher.ts` 排序非传递性、收紧 Gate 2 同脚本防错配、移除死代码第 4 查询、接入全量限流中止（`-460`/`405`/`429`）与有界负结果缓存。
  - 修复 `src/core/normalize-snapshot.ts` 停播清空队列时残留 `mediaSession` 旧歌、`playParams.id` 来源误标与 `observedAtMs` 越界问题。
  - 加固 `src/core/providers.ts`（统一超时、`credentials: 'omit'`、非 JSON 429 安全解析、非法 ID/`null` 别名清洗，并收拢 `createNeteaseLyricClient` 含 `pureMusic`/`nolyric` 与扩展纯音乐文案检测）。
  - 加固 `src/collector/`、`src/manifest.json`（`minimum_chrome_version: "116"`、先注 `bridge.js` 后注 `main-world.js`、扣墙钟时间防后台节流误报 seek、清理旧监听）与 `src/background/service-worker.ts`（水合/写入串行化、按 tabId 隔离多标签页、会话存储负缓存与 60s 风控冷却、移除误导性默认探针曲目、真实 `httpStatus`、sender 校验）。
  - 加固 `src/popup/popup.ts`、`scripts/build.mjs`（不依赖 CWD、改写检查）与 `scripts/record-fixtures.mjs`（去 `Referer`、`res.ok` 校验、记录 limit）；新增 `tests/providers.test.ts` 并补齐边界单测。
- 目标 2（文档与决策按选项 1A 对齐）：
  - 更新 `REQUIREMENTS.md`（收紧为无状态纯自动、关闭本地持久化/手动绑定/本地 LRC/JSON 备份、如实收缩为日区补名 + NFKC、补齐无状态与 `chrome.storage.session` 验收标准）。
  - 更新 `DECISIONS.md`（标注 `D-002`/`D-004` 状态并新增 `D-005` 无状态决策、`D-006` 零依赖构建与 Step 1 `<audio>`/SW 实机结论、`D-007` 三道防错配门禁与 `version_warning` 规则）。
  - 更新 `AGENTS.md` 文件索引与 `README.md` 当前事实表述。
- 已验证：
  - `npm.cmd test` 17/17 离线单元测试全部通过（含 `tests/fixtures/singles-22.json` 79 个查询键的 22 首回归基准：网易云已收录 21/21 命中、精确版本 20/21、全量 0/22 错配；以及 `providers`、排序顺序无关性、停播不残留、正则与 Gate 2 边界单测）。
  - `npm.cmd run build` 生成 11 个产物文件到 `dist/`，全部生成 JS 通过 `node --check`，`dist/core/*` 可作为 ESM 加载，且在非仓库根目录执行构建脚本通过。
  - Edge 实机已验证（提交 `3797277` 实机采样，适用范围：国区目录曲目 `風の中は走るっきゃないっ! / Sangatsu no Phantasia` 与资料库曲目 `Beyond the Clouds, Only Me Downwind / Yorushika`）：`MusicKit` 采集、`playParams.catalogId`、`<audio>.currentTime` 毫秒浮点、自动重注采集脚本与 SW 直连 iTunes/网易云全链畅通。
- 未验证：目标 1（`71179f0`）加固后的多标签页切换、空曲目探针提示与风控冷却路径尚未在 Edge 实机复测（将在 Step 4 端到端实机验收时一并覆盖）。

## 下一步

瘦身后的 MVP 仅剩 2 步，每步作为独立可验证目标推进：

1. Step 3（歌词解析合并、质量感知自动优选与会话缓存）：
   - 纯 TypeScript 核心：LRC 与 `tlyric` 解析（支持一行多时间戳、`[offset:]`、`[mm:ss:xx]`、元信息标签与网易云 JSON 制作人员行过滤）、`±50ms` 容差时间戳对齐合并、纯音乐/无译文边界、末句时长自洽检查与离线单元测试。
   - Top-3 同歌候选懒加载质量优选（优先同步双语完整版，自动跳过空壳无词版）。
   - Service Worker 接入 `chrome.storage.session` 存匹配与解析后歌词缓存（设条数上限，零写入 `chrome.storage.local`），补切歌防抖与在途请求去重。
2. Step 4（同步引擎、可插拔 Document PiP 双语展示与端到端验收）：
   - 在页面侧实现基于 `<audio>.currentTime` 加 `performance.now()` 插值的毫秒同步引擎（预留纯参数 `offsetMs`，MVP 默认 0）。
   - 在 `music.apple.com` 页面注入轻入口按钮经用户手势打开 Document PiP 置顶双语窗口，处理切歌/暂停/纯音乐/未命中清屏、页面刷新关闭与 `version_warning` 版本提示徽标。
   - 在 Edge 实机逐条完成 `REQUIREMENTS.md` 验收（含验证 `chrome.storage.local` 为空及 SW 休眠后会话缓存行为），并补齐 `README.md` 使用与验收指南。

## 阻塞项

无。

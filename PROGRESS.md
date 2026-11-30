# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成 Step 1–3（采集层、多策略匹配器、无 DOM 的 LRC/译文解析合并、Top-3 质量感知自动优选、切歌防抖去重与零本地落盘的 `chrome.storage.session` 缓存），准备进入 MVP 最后一步 Step 4（毫秒同步引擎、Document PiP 双语置顶窗与 Edge 实机端到端验收）。

## 最近完成

- Step 3（歌词解析合并、质量感知自动优选与会话缓存）：
  - 扩展 `src/core/types.ts`：定义可序列化的 `LrcLine`、`ParsedLrcTrack`、`LyricQualityAssessment`、`AlternateLyricTrace`、`ResolvedLyricsResult` 等契约类型，并在 `DiagnosticProbeReport` 中附带 `resolvedLyrics`。
  - 新增 `src/core/lrc-parser.ts`：纯 TypeScript 解析标准 `[mm:ss.xx]`、`[mm:ss.xxx]`、`[mm:ss:xx]`、三位分钟、一行多时间戳与元信息标签；按标准 LRC 约定应用 `[offset:±ms]`（`tlyric` 无显式 `[offset:]` 时继承原文偏移并在对齐后钳制负时间到 0）；过滤网易云 JSON 制作人员行、空行与 `tlyric` 的 `//` 占位；基于 `±50ms` 容差执行最近优先时间戳对齐合并（避免相邻行抢占，绝不按行号强行配对）；识别纯音乐与纯制作人员空壳，并按 `bilingual_coherent > original_coherent > bilingual_incoherent > original_incoherent > instrumental > empty` 评估歌词质量与末句时长自洽性。
  - 新增 `src/core/lyrics-resolver.ts`：实现 Top-3 同歌候选懒加载质量优选（首候选已为 `bilingual_coherent` 时仅发 1 次歌词请求即早停；自动跳过空壳无词版；精确时长原文不被 `version_warning` 降级，但空壳可由 `version_warning` 兜底并传递版本提示；遇风控立即中止且不缓存部分/失败结果）、有界会话 LRU 缓存（上限 50 首，含序列化/水合函数）以及纯逻辑切歌防抖（400ms）与在途请求去重协调器（缓存命中绕过防抖与风控冷却，陈旧请求回包不覆盖新曲目，停播 `null` 立即清屏）。
  - 更新 `src/background/service-worker.ts` 与 `src/popup/`：在 SW 中接入自动解析协调器与分片脏标记持久化的 `chrome.storage.session` 缓存（全量源码零引用 `chrome.storage.local` / `IndexedDB`），`GET_STATE` 返回当前曲目解析状态与会话缓存统计，`RUN_CONNECTIVITY_PROBE` 复用同一条 Top-3 解析流水线；诊断弹窗新增“自动歌词解析与会话缓存”状态卡片与前两句双语预览。
  - 新增 `tests/lrc-parser.test.ts` 与 `tests/lyrics-resolver.test.ts` 离线单测。
- 已验证：
  - `npm.cmd test` 25/25 离线单元测试全部通过（涵盖 `lrc-parser` 4 组、`lyrics-resolver` 4 组、`matcher` 含 22 首 Singles 离线回归 8 组、`normalize-snapshot` 6 组、`providers` 3 组；22 首回归基准仍保持网易云已收录 21/21 命中、精确版本 20/21、全量 0/22 错配）。
  - `npm.cmd run build` 生成 13 个产物文件到 `dist/`；`dist/` 下全部 11 个生成 `.js` 文件通过 `node --check`；`dist/core/` 全部 7 个模块通过 Node 24 原生 ESM 导入校验。
  - 递归检索 `src/` 全目录确认零引用 `storage.local`、`storage.sync`、`localStorage` 或 `indexedDB`，仅使用 `chrome.storage.session`。
- 未验证：
  - Step 3 自动切歌解析、弹窗“自动歌词解析与会话缓存”展示及 SW 休眠后 `chrome.storage.session` 水合行为，以及目标 1（`71179f0`）加固后的多标签页切换与风控冷却路径，尚未在 Edge 实机复测（将在 Step 4 端到端实机验收时一并覆盖）。

## 下一步

1. Step 4（同步引擎、可插拔 Document PiP 双语展示与端到端验收）：
   - 在纯核心与页面侧实现基于 `<audio>.currentTime` 加 `performance.now()` 插值的毫秒同步引擎（预留纯参数 `offsetMs`，MVP 默认 0，切歌/暂停/恢复/拖动进度自动重锚）。
   - 在 `music.apple.com` 页面注入轻入口按钮经用户手势打开 Document PiP 置顶双语窗口，展示当前句与相邻句、处理切歌/暂停/纯音乐/无词/未命中/异常清屏与提示、处理页面刷新关闭与 `version_warning` 版本时长差徽标。
   - 在 Edge 实机逐条完成 `REQUIREMENTS.md` 全部验收标准（含验证 `chrome.storage.local` 为空及 SW 休眠重启后 `chrome.storage.session` 命中），并补齐 `README.md` 使用与验收指南。

## 阻塞项

无。

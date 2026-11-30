# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

Step 2（纯 TypeScript 匹配核心与 22 首离线回归测试）已完成并通过全部离线验收标准，准备进入 Step 3（歌词解析合并与本地持久化）。

## 最近完成

- 编写可复现的夹具录制脚本（scripts/record-fixtures.mjs）并固化 22 首真实歌单离线快照（tests/fixtures/singles-22.json，含 20/22 iTunes JP 补名与 77 组网易云 /api/cloudsearch/pc 查询响应）。
- 实现无 DOM 依赖的纯 TypeScript 匹配核心与薄接口层：
  - src/core/text-normalize.ts（NFKC 规范化、去标题/专辑装饰后缀、多歌手拆分、Bigram 相似度与翻唱/伴奏/Live/Remix/钢琴版惩罚）。
  - src/core/matcher.ts（JP 补名、最多 4 轮受控回退含早停与按歌手加专辑/精确时长补救、同分按时长差决胜、三条防错配门禁、同歌 Top-3 备选列表与负结果缓存）。
  - src/core/providers.ts（薄 iTunes Lookup 与网易云 /api/cloudsearch/pc 适配层，便于后续单独替换接口）。
- 将匹配核心接入 src/background/service-worker.ts 与诊断弹窗（src/popup/），更新 AGENTS.md 与 README.md。
- 已验证：
  - `npm.cmd test` 11/11 离线测试全部通过（耗时约 200ms）：22 首回归样本中网易云已收录曲目命中 21/21（100%），精确版本 20/21（全部误差 <= 171ms，其中 18 首 <= 1ms），#14 命中并标记 `version_warning: duration_mismatch`，#2 未收录曲目正确拦截为 `unmatched`，全量错配 0/22（0%），平均每首仅 1.32 次网易云查询；边界单测覆盖无 catalogId 上传曲目、翻唱/伴奏拦截、同歌手同窗唯一性防错配、负结果缓存与 `-460` 不缓存。
  - `npm.cmd run build` 生成 11 个产物文件到 `dist/`，全部生成 JS 通过 `node --check`，无 `.ts` 残留导入，且 `dist/core/matcher.js` 与 `dist/core/providers.js` 已验证可作为 ESM 直接加载。
- 已修复扩展刷新后无法自动重连已打开 `music.apple.com` 标签页的问题：新增 `scripting` 权限并在 `service-worker.ts` 中于 `onInstalled` 及采集失联时自动重注桥接脚本，同时在弹窗显示检测到的标签页数量。
- 已验证（Edge 实机）：Step 2 匹配核心在 Edge `service worker` 侧已跑通（`マリーゴールド` 1 轮早停、1ms 误差、Live/Instrumental 正确拦截为 `unmatched`）；自动重连修复已构建并待用户在 Edge 刷新扩展后复测。

## 下一步

1. Step 3（歌词解析合并与本地持久化）：实现 LRC 与 tlyric 按时间戳对齐合并、Top-3 同歌候选懒加载兜底（避开空壳无词版）、无译文回退、纯音乐提示、曲目映射/时间偏移/歌词本地存储及 JSON 导出导入备份。
2. Step 4（同步引擎与可插拔 Document PiP 展示层）：实现基于 `<audio>.currentTime` 与事件对齐的毫秒同步引擎、Document PiP 双语展示、切歌/暂停清屏与偏移微调。
3. Step 5（手动兜底与端到端验收）：实现候选切换、手动搜索、粘贴网易云链接/ID 永久绑定与导入本地 LRC；在 Edge 实际播放中逐条完成 REQUIREMENTS.md 验收并完善 README.md。

## 阻塞项

无。

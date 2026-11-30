# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成 Phase 0 核心实测、双模型审查修订、量化验收标准定稿（见 REQUIREMENTS.md）与技术路线选型（见 DECISIONS.md D-004），准备进入 MVP 编码 Step 1。

## 最近完成

- 完成 Phase 0 实测：Edge MusicKit 与 Document PiP 控制台探针、itunes.apple.com/lookup 批量多区补名、本机网易云 /api/cloudsearch/pc 匿名可达性与 22 首样本定向核查（数据留存见 DECISIONS.md D-004）。
- 按双模型审查与实测结果更新 REQUIREMENTS.md（补齐边界行为与 100% 已收录命中 / 0% 错配量化验收标准）、AGENTS.md（收紧文档分工口径并新增项目特有规则）与 DECISIONS.md（新增 D-004）。
- 决定不新建独立 PLAN.md，避免与 REQUIREMENTS.md、PROGRESS.md 重复。

## 下一步

按以下 5 步推进 MVP，每步作为独立可验证目标单独交付：

1. Step 1（采集骨架与扩展侧连通性）：搭建 Edge MV3 扩展骨架，在 MAIN world 读取 MusicKit（含 playParams.catalogId、durationInMillis、播放状态与事件），并在扩展 service worker 侧实测直连网易云 /api/cloudsearch/pc 与 /api/song/lyric 是否无风控。
2. Step 2（纯 TypeScript 匹配核心与离线回归测试）：实现多区补名、文本归一化、多轮回退（含按歌手加专辑与精确时长窗口）、同分时长决胜、防错配门槛与负结果缓存；固化 22 首回归测试夹具并在 Node v24 下验证达标（已收录 21/21 命中、全量 0/22 错配）。
3. Step 3（歌词解析合并与本地持久化）：实现 LRC 与 tlyric 按时间戳对齐合并、无译文回退、纯音乐提示、曲目映射/时间偏移/歌词本地存储及 JSON 导出导入备份。
4. Step 4（同步引擎与可插拔 Document PiP 展示层）：实现事件对齐加本地单调时钟毫秒插值同步、Document PiP 双语展示、切歌/暂停清屏与偏移微调。
5. Step 5（手动兜底与端到端验收）：实现候选切换、手动搜索、粘贴网易云链接/ID 永久绑定与导入本地 LRC；在 Edge 实际播放中逐条完成 REQUIREMENTS.md 验收，并补齐 README.md 安装、运行与验证说明。

## 阻塞项

无（Step 1 首个验证点为 Edge 扩展 service worker 侧直连网易云的可达性；若受限则按 D-004 退路平移核心至本地 Node 进程）。

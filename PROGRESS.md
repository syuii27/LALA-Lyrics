# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

Step 1（Edge MV3 扩展采集骨架与连通性探针）已完成本地编码、零依赖构建与单元测试；尚待用户在 Edge 实机加载 `dist/` 核验实际采集日志与 service worker 侧网易云连通性。

## 最近完成

- 建立零外部依赖的 TypeScript 工程与构建脚本（package.json、scripts/build.mjs、.gitignore 忽略 dist/），已验证 `npm.cmd run build` 生成 8 个产物文件且全部 JS 通过 `node --check`。
- 实现无 DOM 依赖的核心快照归一化模块（src/core/types.ts、src/core/normalize-snapshot.ts），已验证 `npm.cmd test` 5/5 离线单测通过（覆盖目录曲目、i. 资料库曲目提取 playParams.catalogId、无 catalogId 上传曲目、mediaSession 降级与空曲目清屏）。
- 实现 Apple Music 网页 MAIN world 采集脚本、ISOLATED 桥接、MV3 service worker（含 session 持久化与 iTunes/网易云连通性探针）以及诊断弹窗（src/collector/、src/background/、src/popup/）。
- 更新 AGENTS.md 文件索引与 README.md 安装运行与验证指南。

## 未验证项（Step 1 收尾前需实机核对）

- 未验证：在 Edge 加载 `dist/` 打开 `music.apple.com` 播放目录与资料库曲目时，切歌、暂停、恢复、拖动进度四类事件与 `currentPlaybackTime` 实际粒度。
- 未验证：Edge 扩展 service worker 侧直连 `https://music.163.com/api/cloudsearch/pc` 与 `/api/song/lyric` 是否返回 HTTP 200 / code 200 且无 `-460` 风控。

## 下一步

1. 完成上述 Step 1 的 Edge 实机核对（若 service worker 侧被网易云风控，按 D-004 退路将匹配核心迁移至本地 Node 进程）。
2. Step 2（纯 TypeScript 匹配核心与离线回归测试）：实现多区补名、文本归一化、多轮回退（含按歌手加专辑与精确时长窗口）、同分时长决胜、防错配门槛与负结果缓存；固化 22 首回归测试夹具并在 Node v24 下验证达标（已收录 21/21 命中、全量 0/22 错配）。
3. Step 3（歌词解析合并与本地持久化）：实现 LRC 与 tlyric 按时间戳对齐合并、无译文回退、纯音乐提示、曲目映射/时间偏移/歌词本地存储及 JSON 导出导入备份。
4. Step 4（同步引擎与可插拔 Document PiP 展示层）：实现事件对齐加本地单调时钟毫秒插值同步、Document PiP 双语展示、切歌/暂停清屏与偏移微调。
5. Step 5（手动兜底与端到端验收）：实现候选切换、手动搜索、粘贴网易云链接/ID 永久绑定与导入本地 LRC；在 Edge 实际播放中逐条完成 REQUIREMENTS.md 验收并完善 README.md。

## 阻塞项

无（等待用户在 Edge 实机加载 `dist/` 反馈 Step 1 探针结果）。

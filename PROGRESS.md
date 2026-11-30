# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

Step 1（Edge MV3 扩展采集骨架与连通性探针）已全部完成并通过 Edge 实机验证，准备进入 Step 2（纯 TypeScript 匹配核心与 22 首离线回归测试）。

## 最近完成

- 已验证（Edge 实机加载 `dist/` 播放资料库曲目 `Beyond the Clouds, Only Me Downwind / Yorushika`）：
  - `MAIN` world 采集成功读取 `MusicKit` 事件流（`musickitAttached`、`nowPlayingItemDidChange`、`playbackStateDidChange`、`playbackTimeDidChange`），正确从 `playParams.catalogId` 提取 `6817316271`（`libraryId: i.aJG7pOXF3p5PV4a`、`durationMs: 238398`、`hasDocPiP: true`）。
  - 实测发现 `MusicKit.currentPlaybackTime` 为整秒粒度（如 `46`），而页面 `<audio>.currentTime` 可直接读取毫秒级浮点进度（如 `45.953344`），可直接用于 Step 4 高精度同步。
  - Edge 扩展 `service worker` 侧直连 `itunes.apple.com/lookup`（JP 还原为 `雲を抜け風下へ私だけ / ヨルシカ`）、网易云 `/api/cloudsearch/pc`（HTTP 200 / code 200，无 `-460`，top1 时长差 0ms）与 `/api/song/lyric`（61 行同步原文 + 59 行同步译文）全部畅通，无需触发 D-004 的本地 Node 退路。
- 已验证本地构建与测试：`npm.cmd run build`、`node --check` 全部产物 JS、`npm.cmd test` 5/5 单测通过。

## 下一步

1. Step 2（纯 TypeScript 匹配核心与离线回归测试）：实现多区补名、文本归一化、多轮回退（含按歌手加专辑与精确时长窗口）、同分时长决胜、防错配门槛与负结果缓存；固化 22 首离线回归测试夹具并在 Node v24 下验证达标（已收录 21/21 命中、全量 0/22 错配）。
2. Step 3（歌词解析合并与本地持久化）：实现 LRC 与 tlyric 按时间戳对齐合并、无译文回退、纯音乐提示、曲目映射/时间偏移/歌词本地存储及 JSON 导出导入备份。
3. Step 4（同步引擎与可插拔 Document PiP 展示层）：实现基于 `<audio>.currentTime` 与事件对齐的毫秒同步引擎、Document PiP 双语展示、切歌/暂停清屏与偏移微调。
4. Step 5（手动兜底与端到端验收）：实现候选切换、手动搜索、粘贴网易云链接/ID 永久绑定与导入本地 LRC；在 Edge 实际播放中逐条完成 REQUIREMENTS.md 验收并完善 README.md。

## 阻塞项

无。

# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已修复 `src/collector/main-world.ts` 中 `MusicKit` 整秒跳变边沿可能被 `500ms` 节流延迟导致回退时钟偏慢的问题，并已重编 `dist/`（20 文件）与通过 35/35 离线单测；工作区待用户在 `edge://extensions/` 刷新 `dist/`（并按需执行 `scripts\install-native-host.ps1` 更新运行中的 `lyrics-overlay.exe`）后实机验证。

## 最近完成

- 修复 `MusicKit` 整秒跳变边沿节流滞后（`src/collector/main-world.ts`）：
  - 在展示层开启时，计算 `wholeSecChanged = Math.floor(currentTimeSec) !== Math.floor(lastTimeSec)`；整秒跳变边沿立即放行，不再被 `TIME_THROTTLE_MS = 500` 丢弃导致 `musickit` 回退锚点晚 `250–500ms`。
  - 同秒内重复的 `playbackTimeDidChange` 滴答直接丢弃，在零 Service Worker 唤醒前提下还将稳态页内消息频率从约 `2 次/秒` 降到 `1 次/秒`；未打开展示层时仍维持零稳态滴答与零 DOM 扫描。

### 验证状态

- 已验证：
  - `npm.cmd run build`：零依赖构建 20 个文件到 `dist/`，保留 `dist/native/`。
  - `node --check dist/collector/main-world.js`：语法校验通过。
  - `npm.cmd test`：35/35 离线单测与 22 首 Singles 回归样本全部通过。
- 未验证：
  - Edge 实机连续自动连播切歌时的同步紧密度，以及通过控制台 `diff` 确认剩余快慢是否为网易云歌词时间轴/跨平台片头静音差本身。

## 下一步

1. 用户在 `edge://extensions/` 点击刷新 `dist/` 并重新加载 `music.apple.com` 标签页（若尚未重编前一条的 `16.5%` 高度 / `56%` 宽度 / `85%` 透明度原生端，可一并运行 `powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1`）。
2. 如刷新后仍有单曲略快或略慢，用 F12 控制台查看 `audio - mk` 差值确认是否为网易云自身时间轴误差，再决定是否按需补弹窗级临时偏移。

## 阻塞项

无。

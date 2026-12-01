# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成纯扩展阶段 1（Document PiP 极简两行双语条、蓝青点缀及悬停浮层卡滞修复），33/33 本地离线测试与 17 产物构建校验通过；待用户实机确认后，推进阶段 2（方案 2B 纯透明与鼠标穿透桌面歌词）。

## 最近完成

- 修复 Windows Edge Document PiP 鼠标移出后悬停顶栏卡滞不淡出的 Bug（`src/display/pip-renderer.ts`）：
  - 移除依赖易在 Windows 置顶小窗丢失的 CSS `body:hover`，改为事件驱动的 `.shell.is-hovered` 控制。
  - 在 `pointerleave`、`pointerout`（`relatedTarget === null`，捕获快速滑入系统标题栏或其他应用窗口）与 `pipWindow` `blur` 时立即隐藏；并补充 2.2s 单次无操作自动淡出兜底（常态零定时器，仅鼠标进入后开启单次定时器，200ms 移动节流），彻底杜绝非聚焦窗口丢 `mouseleave` 导致顶栏常驻。
- 已验证：
  - `npm.cmd test`：33/33 离线单元测试通过。
  - `npm.cmd run build`：构建 17 个文件到 `dist/`；`dist/display/pip-renderer.js` 通过 `node --check` 与 Node 24 ESM 加载。
- 未验证：
  - Edge 实机中鼠标快速划过/移入原生标题栏/移出到其他窗口时，悬停歌名与“译”开关的淡出表现。

## 下一步

1. 用户在 Edge 刷新 `dist/` 验证悬停淡出修复与整体观感。
2. 确认后启动阶段 2（方案 2B）：更新 `REQUIREMENTS.md` 与 `DECISIONS.md`（新增 `D-008`），用系统自带 `csc.exe` 做最小纯透明双语窗口 Spike 实测真实内存、CPU 与白底/黑底可读性，再接入零托盘 Native Messaging 与 `display/session.ts`。

## 阻塞项

无。

# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成纯扩展阶段 1（Document PiP 极简双语单行条与蓝青主题点缀），33/33 本地离线测试与 17 产物构建校验通过；待用户在 Edge 实机复核观感后，推进阶段 2（方案 2B 纯透明与鼠标穿透桌面歌词）。

## 最近完成

- 按用户反馈完成 Document PiP 精简与主题色对齐（`src/display/loader.ts`、`src/display/pip-renderer.ts`）：
  - 直接删除 PiP 渲染层中的上下句 DOM、样式与高度断点逻辑（保留核心 `sync-engine.ts` 的 `nextLine` 供按句调度使用），窗口默认尺寸收紧为紧凑双语条 `500×116`（仅当前一句原文 + 一句译文）。
  - 主题点缀色对齐 Apple Music 网页左侧栏的蓝青色：入口按钮激活状态点改为 `#34aadc`，悬停“译”开关开启态改为无边框极淡蓝青底（`rgba(52, 170, 220, 0.16)` + `#7dd3f5`）。
- 已验证：
  - `npm.cmd test`：33/33 离线单元测试全部通过。
  - `npm.cmd run build`：构建 17 个文件到 `dist/`；`dist/display/loader.js` 与 `dist/display/pip-renderer.js` 通过 `node --check`，`dist/display/pip-renderer.js` ESM 加载通过。
- 未验证：
  - 本次蓝青点缀色与默认 `500×116` 纯两行双语窗在 Edge 实机上的观感（注意：若 Edge 已记忆旧窗口尺寸，手动拉矮一次或重开即可看到矮条效果）。

## 下一步

1. 用户在 Edge 刷新 `dist/` 复核本次蓝青点缀与双语单行条观感。
2. 正式启动阶段 2（方案 2B）：先更新 `REQUIREMENTS.md` 与 `DECISIONS.md`（新增 `D-008`），随后在本机用系统内置 `csc.exe` 做最小纯透明双语窗口 Spike，实测真实内存、CPU 与白底/黑底可读性后再接入零托盘 Native Messaging 与 `display/session.ts`。

## 阻塞项

无。

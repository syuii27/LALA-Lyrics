# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成纯扩展阶段 1（Document PiP 极简优化与基于实机截图的视觉微调），33/33 本地离线测试与 17 产物构建校验通过；用户已确认阶段 2 下一步采用方案 2B（系统内置 `csc.exe` + 零托盘 Edge Native Messaging，2A 纯 C++ 作为后续可选省内存替代项）。

## 最近完成

- 基于 Edge 实机截图完成 Document PiP 与入口按钮视觉微调（`src/display/loader.ts`、`src/display/pip-renderer.ts`）：
  - 页面右下角入口按钮微调至 `height: 34px; bottom: 22px; right: 18px`，底色对齐 Apple Music 底部悬浮播放条中性深灰，激活态状态点改为 Apple Music 暖红 `#fa2d48`。
  - 修复短窗口下 `11.2vh` 压扁字号以及 `Yu Gothic UI` 窄体字距过挤的问题：日文字体改为标准宽度的 `Yu Gothic` / `Meiryo`，字号改按宽度自然缩放（`clamp(18px, 4.4vw, 24px)` / `clamp(14px, 3.3vw, 18px)`），行距与句间距简化为固定自然值（`line-height: 1.42–1.45`、`gap: 6px`、`letter-spacing: 0.02em`）。
  - 统一为 Apple Music 中性暗色单色层级（`#1c1c1e` 与 Edge 暗色 PiP 标题栏自然衔接，原文 95% 白、译文 68% 白，去掉突兀浅蓝）；“译”按钮改为无边框极简浅底切换块。
- 已验证：
  - `npm.cmd test`：33/33 离线测试全部通过。
  - `npm.cmd run build`：构建 17 个文件到 `dist/`；`dist/display/loader.js` 与 `dist/display/pip-renderer.js` 通过 `node --check`。
- 未验证：
  - 本次视觉微调在 Edge 实机上的观感（按钮与底部播放条比例、日语/中文实机字号与间距、无边框“译”按钮效果）待用户刷新 `dist/` 复核。

## 下一步

1. 用户在 Edge 刷新 `dist/` 复核本次 Document PiP 观感。
2. 正式启动阶段 2（方案 2B）：先更新 `REQUIREMENTS.md` 与 `DECISIONS.md`（新增 `D-008`），随后在本机做最小纯透明双语窗口 Spike（系统内置 `csc.exe` + `UpdateLayeredWindow` + GDI+ `DrawString` 1-pass 蒙版描边），实测真实内存、CPU 与纯白/纯黑背景可读性后再接入零托盘 Native Messaging 与 `display/session.ts`。

## 阻塞项

无。

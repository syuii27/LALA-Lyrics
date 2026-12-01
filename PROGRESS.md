# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已修复原生透明歌词在 `Yu Gothic` 下的顶部截断缺陷，并重做解锁拖动界面的极简暗色玻璃外观；35/35 离线测试、视觉预览校验与工作区 `dist/native/lyrics-overlay.exe` 重编全部通过，等待用户在 Edge 实机复核并确认字体策略。

## 最近完成

- 修复透明桌面歌词顶部截断并重做解锁拖动界面（`src/native/lyrics-overlay.cs`）：
  - **修复顶部截断**：`Yu Gothic` 在 GDI+ 下的行高内边距远大于常规 `1.24×fontSize`，导致旧版布局盒切掉字形上沿。现将默认逻辑高度略增至 `124 DIP`，改用 `StringFormat.GenericTypographic` 加 `NoWrap | NoClip` 与基于字体真实 `GetCellAscent`/`GetEmHeight` 的 `DrawCenteredVisualLine` 视觉中心对齐，确保所有字体上下沿零截断且双语行距保持紧凑。
  - **重做解锁拖动界面**：去掉此前刺眼的蓝青调试线框、不透明大块按钮与左上角长提示；改为贴近 Apple Music 底部悬浮条的半透明暗色圆角底板（16 DIP 圆角 + 极细浅白描边）、顶部居中极简拖动手柄条、右上角无边框半透明“锁定”与矢量居中 `×` 按钮，以及右下角低存在感“右键或 Esc 锁回穿透”微提示。
- 已验证：
  - 本机视觉预览图实渲染 `あの子の心象は読めますか / 能解读那个孩子心情吗`（解锁拖动框与纯透明态）目视确认：顶部零截断、视觉居中、解锁框简洁克制。
  - `npm.cmd test`：35/35 离线单测全部通过。
  - 新版 `lyrics-overlay.cs` 编译与协议基准通过（`26.5 KB`、`PrivateMemorySize64 = 17.05 MB`、`HeavyOrGpu = NONE`、`close` 后 `12 ms` 退出码 `0`），并已同步重编工作区 `dist/native/lyrics-overlay.exe`（未改动注册表）。
- 未验证：
  - Edge 实机关闭再重开“透明”后的真实桌面观感与拖动锁定体验。

## 下一步

1. 用户在 Apple Music 页面点击关闭再重开“透明”复核修复后的零截断效果与新版解锁拖动框（因 `dist/native/lyrics-overlay.exe` 已更新，无需重跑安装脚本或刷新扩展）。
2. 根据用户对字体方案的确认（保持全 Windows 预装 `Yu Gothic / Microsoft YaHei`，还是采用零依赖系统字体回退栈优先匹配本机已有的现代黑体如 `Noto Sans JP / Noto Sans SC` 或苹果字体并自动回退系统自带字体），按需做最后一步统一微调。

## 阻塞项

无。

# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已按方案 B 完成原生透明歌词默认布局与锁定态透明度调整（显示器完整高度 `16.5%` 视觉居中、最大宽度收敛在 `56%` 屏宽、锁定态默认 `85%` 不透明度且解锁拖动框仍为 `100%`）；源码编译与 35/35 离线单测均已通过。由于当前用户桌面正运行旧版 `dist/native/lyrics-overlay.exe` 导致文件被占用，未强制终止进程，待用户执行一次安装脚本重编并在游戏/桌面实测反馈。

## 最近完成

- 兼顾 1080p 游戏顶部 HUD（CS2/Apex/Valorant）与桌面浏览场景的默认布局与静态微淡（`src/native/lyrics-overlay.cs`）：
  - **默认位置（完整屏高 16.5% 视觉居中）**：改为通过 `MONITORINFO` 同时读取显示器完整区域 `rcMonitor` 与工作区 `rcWork`，`ComputeDefaultPosition` 以显示器完整高度 `16.5%` 作为歌词视觉中心（1080p 上 `y = 178 px`）并按工作区夹紧。
  - **宽度上限（56% 屏宽）**：`ComputeTargetSize` 统一约束最大宽度为 `Math.Min(ScalePx(920), Math.Min(workW - ScalePx(32), round(monW * 0.56)))`，供 `ComputeDefaultPosition`、`EnsureSurfaceBuffers` 与 `WM_EXITSIZEMOVE` 共用（1080p 100% 保持 `920 px`，125% 收敛至 `1075 px`）。
  - **锁定态 85% 不透明度**：在 `UpdateLayeredWindow` 的 `BLENDFUNCTION.SourceConstantAlpha` 中对锁定穿透态应用 `217`（约 `85%`），解锁拖动框保持 `255`（`100%`），由 Windows DWM 合成器直接缩放，零新增 UI 开关与零额外 CPU 像素计算。

### 验证状态

- 已验证：
  - 使用本机 `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /codepage:65001` 编译 `src/native/lyrics-overlay.cs` 至临时验证产物：退出码 0，产物 `31,232` 字节，无警告无报错。
  - `npm.cmd test`：35/35 离线单测与 22 首 Singles 回归样本全部通过。
- 未验证：
  - 未覆盖写入工作区 `dist/native/lyrics-overlay.exe`（当前运行中的旧版进程占用该文件，未强制结束用户运行中的桌面歌词）。
  - 游戏（无边框窗口化）与桌面实机观感（16.5% 高度、56% 宽度、85% 透明度是否合适或需要改多档）。

## 下一步

1. 用户运行 `powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1` 自动停止旧进程并现场重编 `dist/native/lyrics-overlay.exe`（若此前在当前会话拖动过位置，需在 `edge://extensions/` 刷新一次扩展以清空会话记忆坐标，直接按新默认位置打开）。
2. 在桌面和无边框窗口化游戏中实测 `16.5%` 高度、`56%` 宽度与 `85%` 透明度的观感；若需要针对桌面/游戏切换不同透明度，再按方案 C 扩展弹窗多档切换。

## 阻塞项

无。

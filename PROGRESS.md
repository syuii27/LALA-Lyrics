# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已修复原生透明歌词在切换“拖动”与“锁定”时歌词纵向跳动的问题，并将默认停靠位置调整为屏幕上方居中；源码编译与 35/35 离线单测均已通过。由于用户当前正运行旧版 `dist/native/lyrics-overlay.exe` 导致文件占用，本次未强制结束运行中进程，需由用户执行一次安装脚本重编生效。

## 最近完成

- 修复切换拖动/锁定时歌词上下跳动并调整默认停靠位置（`src/native/lyrics-overlay.cs`、`README.md`）：
  - **消除纵向跳动**：移除 `RenderAndPresent` 中依据 `_state.Unlocked` 与 `hasWarn` 追加的 `ScalePx(2)`/`ScalePx(3)`/`ScalePx(6)` 纵向偏移，双行与单行模式统一固定 `midY = h * 0.5f` / `centerY = h * 0.5f`；在 `124 DIP` 高度下仍与顶部拖动手柄（`y = 8..11`）、右上角按钮（`y = 7..29`）及右下角提示（`y = 105..119`）保持充足间距，切换解锁/锁定时歌词像素纵坐标完全不变。
  - **默认上方居中**：`ComputeDefaultPosition` 由底部 `workArea.Bottom - _bufHeight - ScalePx(24)` 改为上方居中 `Clamp(workArea.Top + ScalePx(24), workArea.Top, maxTop)`，并同步更新 `README.md` 说明。

### 验证状态

- 已验证：
  - 使用本机 `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /codepage:65001` 编译 `src/native/lyrics-overlay.cs` 至临时验证产物：退出码 0，产物 `30,720` 字节，无警告无报错。
  - `npm.cmd test`：35/35 离线单元测试与 22 首 Singles 回归样本全部通过。
- 未验证：
  - 未覆盖写入工作区 `dist/native/lyrics-overlay.exe`（当前进程运行中被系统锁住，未强制结束用户运行中的桌面歌词）。
  - Edge 实机点击“拖动”/“锁定”零上下位移及新会话默认上方居中位置。

## 下一步

1. 用户运行 `powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1` 自动结束旧进程并重编 `dist/native/lyrics-overlay.exe`（无需改扩展代码；若当前会话内曾拖动过位置、想立即复核默认上方居中位置，可在 `edge://extensions/` 刷新一次扩展以清空会话记忆坐标）。
2. 在 Edge 实机点击“透明”确认默认出现在屏幕上方居中，并反复切换“拖动”与“锁定”确认歌词位置纹丝不动。

## 阻塞项

无。

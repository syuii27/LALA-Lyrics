# 双语歌词工具

适用于 Windows 上 Apple Music 网页版的桌面双语同步歌词工具。

## 为什么做

现有同类工具（如 Lyricify Lite）在面对冷门曲目及跨平台、跨语言命名差异时匹配效果较差，容易漏配或错配。本项目优先接入网易云歌词与中文翻译，重点提升冷门曲目的匹配准确度，并在桌面置顶同步显示。

## 支持范围

- 操作系统：Windows
- 浏览器与播放器：Microsoft Edge 上的 Apple Music 网页版（`music.apple.com`）

## 安装与运行

环境要求：Node.js 24+（零外部 npm 依赖，无需 `npm install`）。

1. 构建扩展目录 `dist/`：

```powershell
npm.cmd run build
```

2. 在 Edge 地址栏打开 `edge://extensions/`，开启“开发人员模式”。
3. 点击“加载解压缩的扩展”，选择本仓库下的 `dist/` 目录。
4. 打开 `https://music.apple.com/` 播放曲目，点击浏览器工具栏中的扩展图标可查看实时采集状态并测试当前曲目的网易云自动匹配与歌词获取（置顶悬浮展示窗口将在后续步骤补齐）。

## 验证

运行本地离线单元测试与 22 首回归基准测试（无需联网）：

```powershell
npm.cmd test
```

在 Edge 加载或刷新 `dist/` 后，于 `music.apple.com` 播放曲目并打开扩展弹窗，点击“运行当前曲目匹配测试”核验实机采集与匹配结果。

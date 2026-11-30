# 双语歌词工具

适用于 Windows 上 Apple Music 网页版的桌面双语同步歌词工具（无状态纯自动，零本地落盘）。

## 为什么做

现有同类工具（如 Lyricify Lite）在面对冷门曲目及跨平台、跨语言命名差异时匹配效果较差，容易漏配或错配。本项目优先接入网易云音乐原文歌词与简体中文译文，通过跨区元数据补名、多轮回退检索与时长/质量筛选提升冷门曲目匹配准确度，并通过置顶窗口实时同步显示。

## 支持范围

- 操作系统：Windows
- 浏览器与播放器：Microsoft Edge 116+ 上的 Apple Music 网页版（`music.apple.com`）

## 安装与运行

环境要求：Node.js 24+（零外部 npm 依赖，无需 `npm install`）。

1. 构建扩展目录 `dist/`：

```powershell
npm.cmd run build
```

2. 在 Edge 地址栏打开 `edge://extensions/`，开启“开发人员模式”。
3. 点击“加载解压缩的扩展”，选择本仓库下的 `dist/` 目录。
4. 打开 `https://music.apple.com/` 并播放任意曲目。
5. 点击页面右下角的“双语歌词”按钮，即可打开桌面置顶双语同步歌词窗口（支持拖动位置、调整窗口大小与手动关闭，切换到其他 Windows 应用时保持置顶可见）。
   - 说明：置顶窗基于浏览器 Document Picture-in-Picture，若刷新或关闭 `music.apple.com` 标签页，歌词窗会随之关闭；重新进入页面后点击“双语歌词”即可再次打开。
   - 点击浏览器工具栏的扩展图标，可查看当前采集状态、自动匹配与会话缓存统计，以及手动触发当前曲目诊断探针。

## 验证

### 1. 本地离线测试

运行全部单元测试与 22 首离线回归基准测试（无需联网）：

```powershell
npm.cmd test
```

如需在联网环境下按需重录 22 首离线回归夹具（控制频率，仅维护样本时使用）：

```powershell
node scripts/record-fixtures.mjs --fresh
```

### 2. Edge 实机端到端检查

1. 在 `edge://extensions/` 加载或刷新 `dist/`，进入 `https://music.apple.com/` 播放曲目并点击右下角“双语歌词”按钮打开置顶窗。
2. 播放与同步检查：观察正常播放、暂停/恢复、拖动进度条与切歌时的歌词对齐与清屏表现；切换到其他桌面应用窗口确认置顶、拖动与关闭正常。
3. 边界状态检查：测试含中文译文曲目、无译文曲目、纯音乐、网易云未收录曲目（应显示未命中且不残留旧歌词）以及同歌异版本曲目（应显示版本时长差提示徽标）。
4. 零落盘与会话缓存检查：
   - 切回本会话内已播曲目，在扩展弹窗中确认“会话缓存命中”为“是（session RAM）”。
   - 在 `edge://extensions/` 打开本扩展的“检查视图：Service Worker”控制台，运行 `await chrome.storage.local.get(null)` 确认返回空对象 `{}`；等待 Service Worker 闲置休眠后重播已播曲目，确认 `chrome.storage.session` 缓存仍生效。

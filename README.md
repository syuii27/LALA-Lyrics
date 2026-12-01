# 双语歌词工具

适用于 Windows 上 Apple Music 网页版的桌面双语同步歌词工具（无状态纯自动，零运行期落盘），提供免安装画中画（Document PiP）与可选纯透明鼠标穿透桌面歌词两种模式。

## 为什么做

现有同类工具（如 Lyricify Lite）在面对冷门曲目及跨平台、跨语言命名差异时匹配效果较差，容易漏配或错配。本项目优先接入网易云音乐原文歌词与简体中文译文，通过跨区元数据补名、多轮回退检索与时长/质量筛选提升冷门曲目匹配准确度，并通过轻量化置顶窗口实时同步显示。

## 支持范围

- 操作系统：Windows 10 / Windows 11
- 浏览器与播放器：Microsoft Edge 116+ 上的 Apple Music 网页版（`music.apple.com`）

## 安装与运行

### 1. 基础模式：纯扩展画中画（免注册，开箱即用）

开发/构建环境要求：仅需 Node.js 24+（零外部 npm 依赖，无需 `npm install`）。仅使用纯扩展画中画时，直接复制已构建好的 `dist/` 目录到其他 Windows 电脑即可，目标机无需安装 Node.js。

1. 构建扩展目录 `dist/`：

```powershell
npm.cmd run build
```

2. 在 Edge 地址栏打开 `edge://extensions/`，开启“开发人员模式”。
3. 点击“加载解压缩的扩展”，选择本仓库下的 `dist/` 目录。
4. 打开 `https://music.apple.com/` 并播放任意曲目。
5. 点击页面右下角的“歌词”按钮，即可打开紧凑双语同步画中画窗口（支持拖动、关闭，鼠标移入顶部可查看歌名并切换中文译文显示）。
   - 未打开歌词窗或诊断弹窗时，扩展不会主动联网拉取歌词，保持低资源占用。
   - 点击浏览器工具栏的扩展图标，可查看当前采集状态、自动匹配与会话缓存统计，以及手动运行当前曲目诊断探针。

### 2. 可选模式：纯透明与鼠标穿透桌面歌词（零外部运行依赖，零系统托盘）

浏览器扩展本身无法突破系统窗口透明与鼠标穿透限制；如需背景纯透明（仅歌词不透明且带双层柔和暗影）与全鼠标穿透，可运行一次用户级安装脚本（无需管理员权限，无需安装 `.NET`、`VC++` 或其他任何运行库，直接调用 Windows 系统自带的 `csc.exe` 在 1 秒内现场编译）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1
```

随后在 `edge://extensions/` 刷新扩展并重新加载 `music.apple.com` 页面：
- 点击页面右下角胶囊中的“透明”即可开启纯透明桌面歌词（默认全鼠标穿透、置顶停靠在屏幕上方居中）。
- 全部控制均在 Edge 扩展内完成（无系统托盘图标）：点击页面右下角胶囊中的“拖动”（或工具栏扩展弹窗中的“解锁拖动”）可解锁拖动位置，右键窗体、按 `Esc` 或点击“锁定”/“锁定穿透”即可恢复全穿透；点击“译”（或弹窗“隐藏译文”/“显示译文”）可切换中文译文；点击“关闭”（或弹窗“关闭透明歌词”）或关闭标签页后原生渲染进程立即退出（0 后台常驻）。
- 换目录或迁移到另一台 Windows 电脑时，按原相对路径携带 `dist/`（勿带旧机生成的 `dist/native/`）、`scripts/install-native-host.ps1`、`scripts/uninstall-native-host.ps1` 与 `src/native/lyrics-overlay.cs`，在新位置重新运行一次上述脚本即可；固定公钥 `key` 保证扩展 ID 跨机不变。

如需彻底卸载并清理本地原生程序与注册表项（纯扩展画中画模式不受影响）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\uninstall-native-host.ps1
```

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

1. 在 `edge://extensions/` 加载或刷新 `dist/`，进入 `https://music.apple.com/` 播放曲目。
2. 画中画检查：点击右下角“歌词”，确认两行双语同步、悬停歌名与“译”开关正常且鼠标移出稳定淡出、切歌/纯音乐/未命中及时清屏、同歌异版本显示时长差角标。
3. 纯透明穿透检查（运行一次 `install-native-host.ps1` 后）：
   - 点击右下角“透明”，确认背景全透明、仅歌词不透明，在纯白网页/文档与纯黑终端上均清晰可读，且鼠标点击直接穿透到底层应用。
   - 点击右下角胶囊中的“拖动”（或扩展弹窗中的“解锁拖动”），拖拽调整位置后右键/`Esc`/点“锁定”恢复全穿透；同会话关闭再开应回到刚拖动的位置。
   - 点击“关闭”或关闭 Apple Music 标签页，在任务管理器确认 `lyrics-overlay.exe` 立即退出无残留。
4. 零落盘与会话缓存检查：
   - 切回本会话内已播曲目，在扩展弹窗中确认“会话缓存命中”为“是（session RAM）”。
   - 在 `edge://extensions/` 打开本扩展的“检查视图：Service Worker”控制台，运行 `await chrome.storage.local.get(null)` 确认返回空对象 `{}`。

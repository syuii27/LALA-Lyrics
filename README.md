# LALA

**Lightweight Auto Lyrics for Apple Music**

适用于 Windows Edge 上 Apple Music 网页版的轻量双语同步歌词工具，支持自动跨区匹配与纯透明鼠标穿透桌面歌词。

| 纯透明 | 哑光底板 | 画中画 |
| :---: | :---: | :---: |
| ![纯透明](docs/preview-transparent.png) | ![哑光底板](docs/preview-backdrop.png) | ![画中画](docs/preview-pip.png) |

| 页面控制条 |
| :---: |
| ![页面控制条](docs/preview-controls.png) |

## 特点

- 自动匹配：接入网易云音乐同步原文与简体中文译文，结合日区元数据补名、多轮回退检索与防错配门禁，提升冷门及跨语言曲目命中率。
- 两种显示模式：内置开箱即用的画中画（Document PiP）与可选纯透明鼠标穿透桌面歌词，按需切换且互不干扰。
- 极轻无残留：零运行期磁盘写入、零系统托盘、零外部运行库依赖，关闭歌词或标签页后进程立即退出。

## 环境要求

- Windows 10 / Windows 11
- Microsoft Edge 116+（访问 `https://music.apple.com/`）

## 快速开始

### 方式一：直接下载发布包（推荐，无需 Node.js）

1. 前往 GitHub Releases 下载最新 `lala-lyrics-v*-win-edge.zip`，将其中的 `lala-lyrics` 文件夹解压到固定位置。
2. 在 Edge 打开 `edge://extensions/`，开启“开发人员模式”。
3. 点击“加载解压缩的扩展”，选择解压目录中的 `dist/` 文件夹。
4. 打开 `https://music.apple.com/` 播放曲目，点击页面右下角“歌词”即可使用画中画模式。

### 升级旧版本（发布包）

1. 下载新版 `lala-lyrics-v*-win-edge.zip`，将其中的 `lala-lyrics` 文件夹直接覆盖到原解压位置（不会覆盖本机已生成的 `dist/native/`，无需更改 Edge 扩展路径）。
2. 在 `edge://extensions/` 点击该扩展的刷新图标即可生效。
3. 仅当新版发布说明注明更新了原生透明端时，再重新运行一次 `scripts\install-native-host.ps1`。

### 方式二：从源码构建

仅需 Node.js 24+（零外部 npm 依赖，无需 `npm install`）：

```powershell
git clone https://github.com/syuii27/LALA-Lyrics.git
cd LALA-Lyrics
npm.cmd run build
```

随后按方式一的步骤 2-4 加载 `dist/` 目录即可。

## 可选：纯透明鼠标穿透桌面歌词

浏览器扩展受限于系统窗口权限，如需背景完全透明且鼠标全穿透的置顶歌词，在项目（或发布包解压）根目录执行一次用户级安装脚本即可（无需管理员权限，调用 Windows 内置 `csc.exe` 现场编译，无外部运行库依赖）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1
```

在 `edge://extensions/` 刷新扩展并重新加载 Apple Music 页面后，点击右下角“透明”即可开启：

- 全部控制均在页面右下角胶囊与工具栏扩展弹窗内完成（拖动位置、锁回穿透、切换译文、在页面胶囊切换底板、关闭）。
- 解锁拖动时靠近屏幕正中自动吸附居中，可随时点击解锁框“复位”回到默认位置；右键窗体、按 `Esc` 或点击“锁定”即可恢复鼠标穿透。
- 置顶支持常规桌面与无边框窗口化全屏画面；换目录或换机器时勿携带旧 `dist/native/`，在新路径重新运行一次安装脚本即可。

彻底卸载原生桌面端（不影响画中画模式）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\uninstall-native-host.ps1
```

## 开发与文档

```powershell
npm.cmd run build    # 构建 dist/
npm.cmd test         # 运行离线单元测试与 22 首基准回归
npm.cmd run package  # 在 tmp/ 生成免 Node.js 的 Release 分发 zip
```

- 功能范围与验收标准见 [REQUIREMENTS.md](REQUIREMENTS.md)
- 架构取舍与设计决策见 [DECISIONS.md](DECISIONS.md)

## 声明

- 本项目为非官方开源工具，与 Apple Inc. 及网易云音乐无隶属关系；歌词版权归原版权方及对应平台所有，仅限学习与个人使用。
- 本项目由 Gemini 4 Neon 在单个对话内完成。

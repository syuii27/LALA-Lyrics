# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成 8 代理交叉简化审查暴露的全部 6 组修复与精简并分 6 次独立提交（工作区净简超过 200 行代码同时修复全部 P0 隐患）；36/36 离线单测、20 文件 `dist/` 构建、原生端重定向管道实测与全量零落盘扫描均已通过，待用户在 Edge 刷新扩展并重编原生 `.exe` 实机复核。

## 最近完成

- 第 1 组（`94b2ed0`，同步与采集时钟）：修复 `justSwitchedTrack` 无超时与暂停/非同步态永久 `120ms` 轮询、`positionMs` 触达 `durationMs`/`maxTimeMs` 钳位上限 `20ms` 忙等、`mediaSession` 降级模式 `2.5s` 后卡死在 `1.5s`，以及 `REQUEST_LOCAL_SNAPSHOT` 覆写 `lastTrackKey`/`lastIsPlaying` 吞变更；合并 `main-world.ts` 载荷双分支与 `session.ts` 监听/收口样板。
- 第 2 组（`487e3c7`，原生 Win32 透明端）：修复 `HandleDisplayChange` 先改 `_bufWidth`/`_bufHeight` 致 `EnsureSurfaceBuffers` 跳过重建 DIB、`GetCachedFont` 帧内 `Dispose` 致 use-after-dispose 与解锁框全零缓存投毒、`ApplyValidatedPosition`/`WM_DPICHANGED`/`WM_EXITSIZEMOVE` 多屏与仅高度变化缺陷，补齐 Unicode 窗口消息 `CharSet.Unicode`；清理协议/C# 死字段 `hasTranslation` 与多余模糊缓冲，改用 `Console.OpenStandardInput`/`Output`、`GetWindowLongW`/`SetWindowLongW` 与无屏幕 DC 的单签名 `UpdateLayeredWindow`（产物缩至 `29.5 KB`）。
- 第 3 组（`0643bf7`，MV3 后台与展示/弹窗）：`isAppleMusicSender` 优先校验 `sender.url` 修复跨源导航离开 Apple Music 导致透明进程滞留；多标签下弹窗轮询/探针优先活跃展示层标签防止劫持全局 `coordinator`；修正 `openNativeOverlay` 超时/切页报错被吞；修复 `loader.ts` 提示期文案卡死、`native-renderer.ts` 提前置 `mounted` 致首帧断连泄漏、`popup.ts` 吞控制报错与手写签名漏字段；压缩 `service-worker.ts`（单次 `storage.session.get(null)`、`resolveAndPersistTrack`、`replyAsync`）与 `pip-renderer.ts` 样板。
- 第 4 组（`c268c04`，匹配、LRC 与接口容错）：修复括号后缀正则误用 `$` 锚点使 `(Live)`/`(ver.)`/`(ver)` 无法剥离；收紧 JP 补名后 `hasCrossScriptTitles` 防 Gate 2 错配；修复搜索/拉词部分网络错误被吞与跳过冷却；修复协调器跨曲目僵尸 `inFlight` 及异常误判冷却；过滤 `tlyric` 制作人员/译者署名行；加固 `providers.ts` 非对象 JSON 与非 JSON HTTP `405` 风控并抽公共请求函数；清理零调用导出与死字段。
- 第 5 组（`85d4c0c`，脚本复用与测试套件）：`scripts/record-fixtures.mjs` 直接复用 `createNeteaseSearchClient`；抽取测试 `makeSearchRes` 消除 18 处重复样板，补齐 `status-text.ts` 与 `providers.ts`（`-460`/`405`/`nolyric`/非对象 JSON/异常）离线单测。
- 第 6 组（本次提交，文档与注释对齐）：补正 `AGENTS.md` 第 15 行 `dist/native/` 清理职责；收口 `REQUIREMENTS.md` 排除项与实现细节、单列 Top-3 优选；收口 `README.md` 跨机迁移清单与相对路径约束；清理 `sync-engine.ts` 与 `service-worker.ts` 过期注释。

### 验证状态

- 已验证：
  - `npm.cmd test`：36/36 离线单元测试与 22 首 Singles 回归样本全部通过。
  - `npm.cmd run build`：零依赖构建 20 个文件到 `dist/`，保留 `dist/native/`。
  - 全量产物与合规审计：`dist/manifest.json` 13/13 资源存在、18/18 `dist/**/*.js` 通过 `node --check`、13/13 核心与展示 ESM 模块可正常加载、`src/` 全部 22 文件零运行期磁盘/注册表写入。
  - 原生 Win32 端实测（本机 Windows 11 `10.0.26200`）：`/codepage:65001` 编出 `30,208` 字节（`29.5 KB`）；`/target:winexe` 重定向管道实测 `ready`（`228 ms`）、渲染双语帧、切换解锁/锁定并在 `close` 后 `21 ms` 以退出码 `0` 干净退出。
  - `node --check scripts/record-fixtures.mjs`：通过。
- 未验证：
  - 工作区 `dist/native/lyrics-overlay.exe` 仍为上一版 `31,232` 字节（未强制结束用户运行中的桌面歌词进程）。
  - Edge 实机刷新扩展并重编原生端后的日常播放、跨源导航回收、多标签与多屏 DPI 表现。

## 下一步

1. 用户在 `edge://extensions/` 刷新 `dist/` 并重新加载 `music.apple.com` 标签页。
2. 用户运行一次 `powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1` 自动替换并重编第 2 组新版 `dist/native/lyrics-overlay.exe`（`29.5 KB`）。

## 阻塞项

无。

# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

LALA（`v0.1.0`，GitHub 仓库 `LALA-Lyrics`，`main` 分支）已完成 MVP 全部核心功能与公开发布准备；离线测试、扩展构建与 Release 分发包打包均已通过，待推送至 GitHub 并发布首个 Release。

## 最近完成

- 统一项目命名为 `LALA`（`Lightweight Auto Lyrics for Apple Music`，仓库 `LALA-Lyrics`，包名 `lala-lyrics`），更新 `README.md` 门户说明与 `## 声明`、扩展清单标题、弹窗标题及项目文档。
- 新增 MIT `LICENSE`、`.gitattributes` 与免 Node.js Release 打包脚本 `scripts/package-release.mjs`（`npm.cmd run package`）。

### 验证状态

- 已验证：
  - `npm.cmd test`：36/36 离线单元测试与 22 首基准回归全部通过。
  - `npm.cmd run package`：构建 20 个扩展文件至 `dist/`（保留本地 `dist/native/`）并生成 `tmp/lala-lyrics-v0.1.0-win-edge.zip`（25 个文件，不含 `dist/native/`）。
- 未验证：
  - 推送至 GitHub 及 Release 压缩包在新机器上的解压实机验证。

## 下一步

1. 推送 `main` 分支至 `syuii27/LALA-Lyrics` 并发布 `v0.1.0` Release（附 `tmp/lala-lyrics-v0.1.0-win-edge.zip`）。
2. 按需为 `README.md` 补充桌面实机效果图。

## 阻塞项

无。

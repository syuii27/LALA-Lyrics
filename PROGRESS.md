# 进度

## 记录规则

- 只写当前状态、最近一次完成的工作、下一步与阻塞项；每次任务结束时覆盖更新，不追加流水账（经过归版本历史）。
- 未完成的工作写明做到哪、还差什么，以及各检查项的已验证/未验证状态。
- 长期结论归所属文档，决策理由归 DECISIONS.md，不在此重复。

## 当前状态

已完成 LALA（`lala-lyrics`）GitHub 公开仓库发布准备：统一项目命名与扩展标题、清理当前文件中的个人链接与样本 ID、精简门户 `README.md`、补齐 `LICENSE`（MIT）与 `.gitattributes`、新增免 Node.js Release 打包脚本 `scripts/package-release.mjs`；本地分支已切换为 `main`，仓库级提交邮箱已设为 GitHub noreply 且全部历史提交邮箱已完成清洗（方案 A），全量离线测试、构建与 Release 压缩包验证均已通过，待用户推送至 GitHub 并发布 Release。

## 最近完成

- 命名与标识统一：定名为 `LALA`（`Lightweight Auto Lyrics for Apple Music`，仓库与包名 `lala-lyrics`），同步更新 `package.json`、`src/manifest.json`（保留固定公钥 `key`）、`src/popup/popup.html` 与 `README.md`。
- 隐私与个人痕迹清理：移除 `scripts/record-fixtures.mjs` 与 `tests/fixtures/singles-22.json` 中的个人歌单链接 `sourcePlaylist`，替换 `tests/normalize-snapshot.test.ts` 样本 ID 为占位符 `i.SAMPLE00000001`，并中性化 `DECISIONS.md`、`REQUIREMENTS.md` 与 `AGENTS.md` 中的少量措辞。
- 文档与分发准备：重构 `README.md` 为简洁门户页，新增 `LICENSE`（MIT）、`.gitattributes`（统一 LF）与零依赖打包脚本 `scripts/package-release.mjs`（`npm.cmd run package` 输出 `tmp/lala-lyrics-v0.1.0-win-edge.zip`，自动跳过本机 `dist/native/`）。

- 仓库与历史准备：仅在项目级 `.git/config` 配置提交邮箱为 `132572560+syuii27@users.noreply.github.com`（未改动用户级配置），分支统一重命名为 `main`，按方案 A 将全部历史提交的作者与提交者邮箱统一清洗为 noreply 邮箱。

### 验证状态

- 已验证：
  - `npm.cmd test`：36/36 离线单元测试与 22 首基准回归全部通过。
  - `npm.cmd run package`：构建 20 个扩展文件至 `dist/`（保留本地 `dist/native/`）并生成 `tmp/lala-lyrics-v0.1.0-win-edge.zip`（`79.5 KB`，25 个打包文件，不含 `dist/native/`）。
  - 全仓 45 文件隐私关键词扫描：0 命中；构建完整性与零运行期落盘扫描通过。
  - Git 历史邮箱校验：全部分支提交邮箱均为 `132572560+syuii27@users.noreply.github.com`（原邮箱 0 命中）。
- 未验证：
  - 首次 `git push` 至 GitHub 远端及创建 GitHub Release（由用户确认并在远端仓库就绪后执行）。

## 下一步

1. 在 GitHub 新建空仓库 `syuii27/lala-lyrics`（不勾选自动生成 README / LICENSE）。
2. 添加远端并推送 `main` 分支，创建 `v0.1.0` Release 上传 `tmp/lala-lyrics-v0.1.0-win-edge.zip`。
3. 后续按需补充 1 张无隐私信息的桌面实机效果图至 `README.md`。

## 阻塞项

无。

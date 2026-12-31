# Codex 工作台 · 单机受管版

VELIR5 独立开发的第三方应用，与 OpenAI 无隶属关系，未获其官方背书。适合在一台受控电脑上，由一名操作员执行已获批准的任务，另一人复核结果，审计员另行留存证据。操作员需具备企业批准的 ChatGPT 工作区和本人的 Codex 使用权限。

[英文指南](managed.md) · [验收记录](acceptance.md) · [下载版本](https://github.com/VELIR5/codex-work-platform/releases/tag/v1.2.1)

[试点交付范围](pilot.zh-CN.md)

## 第一次演示

1. 下载 `codex-work-platform-v1.2.1-managed.zip` 和同名 `.sha256`。按下节校验并完整解压到独立目录。
2. 准备受支持的 Node.js 22.17+ 或 24.x、Git 和现代浏览器。无需 npm install。进入解压目录运行以下命令。

```text
node managed/verify.mjs
node --experimental-sqlite managed/demo.mjs
```

3. 打开终端打印的回环网址。按终端提示在临时目录读取各身份对应的 `.key` 文件。演示只用合成数据，屏幕标注“离线演示”，不调用模型。三把演示密钥同处一地，仅用于演示。
4. 用 `operator` 登记相对目录 `sample`，选择“发布前检查”模板。可切换到工作区写入来演练补丁流程。提交后点击“锁定并切换”。
5. 切到 `reviewer`，核对授权范围、文件快照和指令，选择批准并写明理由。切回 `operator`，打开待执行任务并点击执行。
6. 等待待验收状态，必要时点击刷新。交给 `reviewer` 核对结果、文件列表和差异。验收后仅申请人可以从界面下载补丁。
7. 切到 `auditor`，搜索“验收结果”或 `REVIEWED`，查看“试点统计”，校验记录并导出。点击“保存回执”，将 JSON 回执独立保管。导出包含全部事件。
8. 终端按 Ctrl+C 清理临时数据。下载文件另由浏览器管理。异常中断时管理员需检查临时目录残留。

## 下载校验

在下载目录打开 PowerShell，比较两个 SHA-256 值。与发布页摘要不一致时停止。

```powershell
(Get-FileHash -LiteralPath .\codex-work-platform-v1.2.1-managed.zip -Algorithm SHA256).Hash.ToLower()
Get-Content -LiteralPath .\codex-work-platform-v1.2.1-managed.zip.sha256
```

在 macOS 或 Linux 上执行以下命令。

```sh
shasum -a 256 -c codex-work-platform-v1.2.1-managed.zip.sha256
```

如已配置 GitHub CLI，可另核对发布来源。此操作需要访问 GitHub。

```text
gh attestation verify codex-work-platform-v1.2.1-managed.zip --repo VELIR5/codex-work-platform
```

包内 `managed-manifest.json` 用于检查解压文件的完整性，`sbom.cdx.json` 列出交付文件。外部 Node、Git、浏览器、操作系统与 Codex CLI 需要客户另行管理。包中没有个人版兼容运行时。GitHub 来源证明和包内清单均不能替代 Windows 或 macOS 的系统签名。

## 管理员部署

建议给每个保密范围使用单独实例。每个实例的所有审批人能阅读全部任务，审计员能查看全部审计元数据。只在同一台受控电脑交接，不转发端口。用受限服务账户和受控浏览器或系统账户隔离普通操作、服务控制、密钥目录、模型登录和备份。能访问服务账户、终端或数据库的人可以直接改变本机状态，应用角色无法约束系统管理员。

从解压目录运行。以下示例中相邻的 `pilot` 目录应为新建、仅管理员能配置的本机目录，不放在下载包、项目、云同步目录或共享盘内。数据、密钥、备份、工作区四个目录必须分开。Windows 先按公司策略设置 NTFS 权限。POSIX 先执行 `umask 077`。

```text
node managed/verify.mjs
git --version
codex --version
codex login status
```

使用 Codex CLI 0.180.0 或更高版本。若未登录，操作员通过 `codex login` 登录自己的企业账号。不要把登录凭证分发给审批人或审计员。

Windows PowerShell 创建目录和策略副本。

```powershell
New-Item -ItemType Directory -Path ../pilot/data,../pilot/keys,../pilot/backups,../pilot/workspace
Copy-Item -LiteralPath policy.example.json -Destination ../pilot/managed-policy.json
```

macOS 或 Linux 创建目录和策略副本。

```sh
umask 077
mkdir -p ../pilot/data ../pilot/keys ../pilot/backups ../pilot/workspace
cp -n policy.example.json ../pilot/managed-policy.json
```

在外部策略副本中填入 IT 确认的 `workspaceId`。空值只允许登记和审批，不允许运行真实任务。错误的工作区限制可能导致 Codex 退出登录，请先在专用账户核对。[官方身份说明](https://learn.chatgpt.com/docs/auth)

| 设置            | 默认值 | 含义                                                           |
| --------------- | ------ | -------------------------------------------------------------- |
| workspaceId     | 空     | 允许的 ChatGPT 工作区 UUID                                     |
| allowEdits      | false  | true 时可申请编辑临时副本                                      |
| models          | []     | 空列表只允许默认模型，也可填入明确的模型 ID 列表               |
| maxMinutes      | 30     | 每次模型进程的分钟上限，最大 240                               |
| approvalMinutes | 30     | 申请与批准各自有效分钟数，最大 1440                            |
| sessionMinutes  | 30     | 服务端会话最长分钟数，最大 480                                 |
| dailyRuns       | 20     | 每个实例每天启动次数，按 UTC 日计，失败和取消也计入，最大 1000 |

以下身份名仅作示例。管理员采用内部不含个人信息的标识，并将每把密钥分别交付给对应人员。将示例路径替换成各持有人的受保护位置。避免把三把密钥留在任何共用的浏览器、剪贴板、终端历史或账户下。

```text
node --experimental-sqlite managed/cli.mjs init --data ../pilot/data --workspace ../pilot/workspace --policy ../pilot/managed-policy.json
node --experimental-sqlite managed/cli.mjs issue --data ../pilot/data --id worker01 --role operator --out ../pilot/keys/worker01.key
node --experimental-sqlite managed/cli.mjs issue --data ../pilot/data --id review01 --role reviewer --out ../pilot/keys/review01.key
node --experimental-sqlite managed/cli.mjs issue --data ../pilot/data --id audit01 --role auditor --out ../pilot/keys/audit01.key
node --experimental-sqlite managed/cli.mjs doctor --data ../pilot/data
node --experimental-sqlite managed/cli.mjs serve --data ../pilot/data
```

检查 `doctor` 输出的 `result.preflight`、`integrity`、`roles`、`workspaceBound` 和 `cli`。默认顶层 `ok` 表示检查命令运行成功。给 `doctor` 加上 `--strict true` 后，预检未通过会返回非零退出码。预检不调用模型，工作区权限在实际执行时由 Codex 校验。

默认访问 `http://127.0.0.1:19838`，也可用 `--port 19839` 指定其他端口。保持服务窗口打开。每个实例只允许一个有效会话，下一人成功登录会撤销旧会话。交接前务必锁定并确认屏幕返回登录页。服务端在闲置 5 分钟或策略时限到达时使会话失效，后台刷新不延长时限。浏览器挂起可能延迟清屏。锁定不会中止在途任务，操作员可从详情停止运行。

## 查找任务和保管审计

在任务页点击状态计数可快速筛选。可同时选择项目、状态，输入标题、申请人或任务编号。审计页支持中英文操作名、编号、摘要和日期范围。日期筛选使用 UTC，列表时间按浏览器本地时区显示，点开单条记录可查看完整时间。

“校验记录”核对事件链、身份角色、任务、决策及仍保留的结果。发现不一致时保留原件、备份和独立回执，先查清差异。已按保留策略删除的正文无法复原或重新校验。审计员导出的 NDJSON 始终包含完整事件，JSON 回执记录实例、条数、末条摘要与文件 SHA-256。请在独立受控位置另存回执。不要把导出、回执或统计文件放入项目或安装包目录。

“试点统计”按提交日期选择申请，计入截至当前审计序号的后续决定。关键词和操作筛选不影响统计。等待时间取提交至批准或拒绝的中位数，时钟回拨造成的负值单列。通过率分母为通过和退回的结果总数。没有样本时显示横线，JSON 中为 `null`。用相同的日期和审核过的导出文件可以离线复算。导出动作也会写入审计，因此不同时刻的报告序号可能不同。

## 执行边界

- 将获得授权、完成脱敏的工作副本放入工作区子目录，例如 `../pilot/workspace/sample`，在界面只填 `sample`。只使用本地普通文件，最多 15,000 个条目、40 层目录、256 MiB。检查包含被 Git 忽略和未跟踪的文件，跳过 .git，不复制空目录。链接、常见密钥文件和部分私有配置会被拒绝。自动检查可能漏掉敏感信息。
- 执行前重新核对申请、策略和文件内容。应用将普通文件复制到本机临时目录并初始化独立 Git 库，不带原历史和远端。执行器只接收这份副本作为工作目录。批准范围涵盖整项任务，工具不会逐条弹出应用审批。只读任务检测到副本有变化时按失败处理。
- 应用通过 CLI 请求限制工作区读写，关闭命令网络、网页搜索、插件、应用、浏览器和自动委派。组织策略、工具配置和操作系统能力会影响实际权限。请由管理员限制本机工具、MCP、钩子和出口，禁止访问真实凭证。使用受控账户、加密磁盘和单独的临时目录。参阅[权限说明](https://learn.chatgpt.com/docs/permissions)和[组织配置](https://learn.chatgpt.com/docs/enterprise/managed-configuration)。
- 项目、审批、结果、补丁和审计保存在客户电脑。联网运行时，指令及模型所需上下文可能发送给 OpenAI。工作台没有自建云端遥测。客户仍需审核模型服务条款、组织的数据策略、浏览器下载与系统备份。仅在企业批准这个数据流后接入真实项目。
- 只发放通过验收的文本补丁，限 100 个文件、2 MiB 与有效 UTF-8。程序先在临时基线副本回放补丁，再核对文件摘要。超过 32,000 字符的结果需退回。二进制或无法完整复现的修改不能交付。客户应另在独立分支运行 `git apply --check 文件路径`，核对差异和测试结果后再决定是否应用。

## 停机管理

等待在途任务结束后按 Ctrl+C，确认终端已停止。若意外退出，先确认旧服务和子进程已结束，再运行 `recover-lock --data ../pilot/data`。遇到 `LOCK_STILL_ACTIVE` 请先核对进程。中断任务保留记录且不自动重跑。

管理命令使用同一前缀 `node --experimental-sqlite managed/cli.mjs`。下表参数中的示例名和摘要请替换为实际值。

| 目的                                 | 命令参数                                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| 查看授权                             | `users --data ../pilot/data`                                                                   |
| 轮换审批人密钥                       | `issue --data ../pilot/data --id review01 --role reviewer --out ../pilot/keys/review01-v2.key` |
| 撤销身份及相关未执行授权             | `revoke --data ../pilot/data --id review01`                                                    |
| 应用策略并使在途申请和未执行批准失效 | `policy --data ../pilot/data --policy ../pilot/managed-policy.json`                            |
| 备份                                 | `backup --data ../pilot/data --out ../pilot/backups/first.sqlite`                              |
| 校验备份                             | `verify-backup --file ../pilot/backups/first.sqlite --sha256 BACKUP_SHA256`                    |
| 恢复至已建的空目录                   | `restore --data ../pilot/restored --file ../pilot/backups/first.sqlite --sha256 BACKUP_SHA256` |
| 预览 90 天前已结束任务的清理范围     | `retention --data ../pilot/data --days 90`                                                     |
| 按预览回执清理                       | `retention --data ../pilot/data --days 90 --confirm PREVIEW_DIGEST`                            |
| 校验审计文件及回执                   | `verify-audit --file events.ndjson --receipt events.receipt.json`                              |
| 复算试点统计（起止日期可选）         | `report --file events.ndjson --receipt events.receipt.json --from 2026-12-01 --to 2026-12-31`  |
| 仅核对旧版末条摘要与事件链           | `verify-audit --file events.ndjson --sha256 LAST_RECORD_DIGEST`                                |
| 核对历史回执                         | `verify-anchor --data ../pilot/data --sequence N --sha256 LAST_RECORD_DIGEST`                  |

将导出时的记录数作为 N，将该次回执的末条摘要作为 LAST_RECORD_DIGEST。每次恢复后用最近一次独立留存的回执核对。若出现 `AUDIT_ANCHOR_MISMATCH`，可能恢复到了更早的记录或另一个分支。请先保留双方证据并核对恢复点，确认缺失范围后再投入使用。

备份包含工作台数据库中的任务内容、补丁、历史决策、权限摘要与审计记录。项目源文件、外部密钥、Codex 登录与策略副本需分开管理。仅用受信任的备份及另行保管的校验值恢复到同一工作区路径，恢复后全部身份需重新签发密钥。不要让新旧实例同时操作同一工作区。升级时先备份，验证新包，在新目录运行 `doctor`，再启动。回退时停机并用上一版及其备份在空目录恢复。

清理命令移除已结束任务的正文、标题、输出、补丁、用量和审批理由，保留任务元数据、项目和审计。不清理旧备份、日志、工作副本、浏览器下载或磁盘残留。按客户保留制度分开管理。审计用 SHA-256 串联事件，摘要需独立留存。具备数据库和系统控制权的人可能重写整条链。用已保管的回执做离线比对，不应宣称不可篡改或具备合规认证。

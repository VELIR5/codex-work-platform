# 受管工作台交付验收 · Managed workstation acceptance

一台受控电脑，一个保密范围，一个获授权的执行身份。请由客户分别指定操作员、审批人和审计员。记录通过、失败、未测以及证据编号。以下是空白验收清单，不代表已完成客户验收。

One controlled device, one trust domain, one authorized operator. Use separate people for execution, approval and audit. Record pass, fail or untested and the evidence reference.

| 验收项 / Check           | 预期结果 / Expected result                                                                                                    | 结果与证据 / Record |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 版本与来源 / Provenance  | ZIP、GitHub 来源证明、清单及 SBOM 可核对 / Archive, attestation, manifest and inventory match                                 | —                   |
| 隔离 / Boundaries        | 浏览器只能访问回环地址，数据、密钥、备份、临时目录与项目按用户权限隔离 / Loopback only, restricted directories                | —                   |
| 登录 / Sign-in           | 企业工作区 UUID、操作员身份与 IT 确认一致，doctor 预检通过 / Authorized workspace, named operator and successful preflight    | —                   |
| 同机交接 / Handoff       | 退出或切换身份后旧会话失效，正文清空 / Previous access ends, views clear                                                      | —                   |
| 空闲锁定 / Idle lock     | 静置 5 分钟后旧会话失效，后台刷新不会续期 / Idle access ends despite polling                                                  | —                   |
| 分权 / Separation        | 申请人不能自批，审计员不能读正文或派发 / No self-approval or auditor execution                                                | —                   |
| 过期 / Staleness         | 审批后改变示例文件、撤销审批人、更新策略或超时，原授权不能执行 / Changed inputs or expired grants block execution             | —                   |
| 真实只读任务 / Live read | 用经批准的合成项目发出一次只读任务，确认返回内容、工作区和审计一致 / Authorized live synthetic read returns expected evidence | —                   |
| 写入 / Edits             | 如启用，执行仅改变副本。退回禁止导出，验收后补丁可在测试分支校验 / No automatic merge, accepted patch applies in check mode   | —                   |
| 网络与工具 / Egress      | IT 核对模型、网络出口及工具权限，复核目标机器的沙箱策略 / Approved model, destinations, tools and sandbox                     | —                   |
| 审计 / Audit             | 导出可复核，独立回执可识别缺失或改动，正文及密钥不在导出中 / Verify against external receipt and inspect minimized fields     | —                   |
| 试点统计 / Report        | 核对 UTC 提交日期、样本数和通过率，并以导出和回执离线复算 / Reproduce cohort counts and rates with a verified export          | —                   |
| 故障 / Recovery          | 断电或重启演练后检查临时目录、未完成任务及凭证状态 / Inspect scratch files, interrupted jobs and credentials                  | —                   |
| 备份 / Backup            | 还原至空目录，核对历史，旧钥失效，重新发钥 / Restore to empty directory and reissue access                                    | —                   |
| 保留与退出 / Retention   | 客户确认任务、备份、下载、导出及服务结束后的处置责任 / Agree data lifecycle and exit handling                                 | —                   |

## 试点记录 / Pilot record

- 版本、提交及 SHA-256 / Version, revision, digest
- 设备、操作系统、Node.js、Git、Codex 版本 / Device and dependency versions
- 组织工作区授权记录编号 / Workspace approval reference
- 责任人、复核人、异常及例外到期日 / Owners, findings and exception expiry
- 证据保管位置和交接日期 / Evidence custodian and handoff date

真实模型调用需客户授权，可能消耗额度。不要把上述填写结果、凭据、任务内容或客户数据提交到公共仓库。

Live model calls require authorization and may consume quota. Keep completed records and all customer data outside the public repository.

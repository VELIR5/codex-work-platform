# 单机受管版的产品取舍

调研日期为 2026-12-27。范围包括公开仓库、开源项目文档、商业服务、企业版管理文档与相邻的自托管平台。这里记录公开可复查的能力与本产品的设计决定。未购买或实测其他产品的企业权限，也未将公开仓库等同于许可可自由商用。没有复制第三方实现、界面、图标或宣传材料。清单为选样，无法覆盖所有闭源系统。

本次选择的客户场景是一台受控电脑、一名有权使用企业模型的操作员、独立的审批人和审计员。评估重点是从提交到放行补丁是否可复核、原项目能否保留以及客户能否掌握审计副本。

## 编程代理、工作区与交付

| 参考                                                                                                            | 观察点                   | 本项目决策                                         |
| --------------------------------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------- |
| [Vibe Kanban](https://github.com/BloopAI/vibe-kanban/blob/main/README.md)                                       | 任务工作区、差异审阅     | 受管任务用独立文件副本，逐行查看 Git 补丁          |
| [OpenHands Agent Canvas](https://github.com/OpenHands/docs/blob/main/openhands/usage/agent-canvas/overview.mdx) | 区分浏览器、执行端和模型 | 用户明确知道哪部分留在本机，哪部分需要联网         |
| [Aider](https://github.com/Aider-AI/aider/blob/main/aider/website/docs/usage/commands.md)                       | Git 操作与任务分段       | 验收通过才提供补丁，合并留给客户自己的流程         |
| [Cline](https://docs.cline.bot/core-workflows/task-management)                                                  | 任务历史、变更与用量     | 每次任务存可核验的申请与结果摘要，缺失用量保持未知 |
| [GitHub Spec Kit](https://github.github.com/spec-kit/)                                                          | 明确目标、规划、验证     | 模板要求给出依据、影响和未验证项                   |
| [OpenCode](https://github.com/anomalyco/opencode/blob/dev/services/site/src/docs/content/permissions.mdx)       | 操作与资源权限           | 后端检查路径、模型、编辑模式和角色                 |
| [Continue](https://docs.continue.dev/ide-extensions/quick-start)                                                | 人工接收代理变更         | 执行和验收为两个独立动作                           |
| [Conductor](https://www.conductor.build/docs/reference/checkpoints)                                             | 记录每轮变化             | 运行前后分别核对目录摘要，首次交付不做全历史回滚   |
| [Cursor](https://cursor.com/blog/cloud-agent-development-environments)                                          | 执行环境配置与审计       | 预检报告注明真实测试的范围，记录策略变更           |
| [Devin](https://docs.devin.ai/enterprise/getting-started/get-started)                                           | 管理角色、组织和预算     | 一个实例对应一个信任域，单独限制每日启动次数       |
| [Windsurf Cascade](https://docs.windsurf.com/pt-BR/windsurf/cascade/cascade)                                    | 检查点和工作区恢复       | 原目录保持独立，退回任务无需还原工作副本           |
| [Replit Agent](https://docs.replit.com/billing/ai-billing)                                                      | 用量与成本可见性         | 显示已报告的输入和输出，不以估算代替账单           |
| [Augment Agent](https://docs.augmentcode.com/jetbrains/using-augment/agent)                                     | 工具动作确认             | 显示授权范围，明确受管版按任务审批                 |
| [OpenClaw](https://docs.openclaw.ai/tools/exec-approvals)                                                       | 无审批人时的处理         | 超时失效，不能自动放行                             |
| [Nexent AgentsHub](https://gitcode.com/PermissionDog/AgentsHub)                                                 | 按场景复用工作指令       | 提供可编辑的内置模板，不自动载入外部代码           |

## 企业治理和私有化

| 参考                                                                                                                                                         | 观察点                         | 本项目决策                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GitLab AI Governance](https://docs.gitlab.com/user/ai-governance/)                                                                                          | 组织策略、工具治理和审计       | 服务端检查策略，记录允许与拒绝。尚不提供逐工具组织策略                                                                                             |
| [GitHub Copilot Enterprise](https://docs.github.com/en/enterprise-cloud%40latest/copilot/how-tos/administer-copilot/manage-for-enterprise/review-audit-logs) | 事件类别及独立留存             | 导出 NDJSON 及摘要，允许下游离线核验                                                                                                               |
| [Claude Code](https://code.claude.com/docs/en/settings)                                                                                                      | 管理员下发配置的优先级         | 禁止在申请体内覆盖组织策略，变更使旧批准失效                                                                                                       |
| [Codex](https://learn.chatgpt.com/docs/enterprise/managed-configuration)                                                                                     | 工作区限制和实际权限           | 组织管理员核验 [登录范围](https://learn.chatgpt.com/docs/auth) 和 [权限配置](https://learn.chatgpt.com/docs/permissions)，应用预检不等同于模型验收 |
| [Amazon Q Developer](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/managed-policy.html)                                                           | 授权与身份管理                 | 明确区分应用身份与外部模型账号                                                                                                                     |
| [OpenHands Enterprise](https://docs.openhands.dev/enterprise/index)                                                                                          | 部署与身份集成                 | 给出单机交付边界，不宣称支持集群和 SSO                                                                                                             |
| [Tabnine](https://docs.tabnine.com/main/administering-tabnine/managing-your-team)                                                                            | 机房或断网部署                 | 单机存储与模型联网分开评估，当前不支持断网推理                                                                                                     |
| [Docker Sandboxes](https://docs.docker.com/sandboxes/security/isolation/)                                                                                    | 区分文件、进程、网络与凭证隔离 | 副本只处理文件交付，系统级强隔离仍需客户环境                                                                                                       |
| [Dify](https://docs.dify.ai/en/self-host/use-dify/workspace/readme)                                                                                          | 工作区成员与数据范围           | 按信任域拆分实例，不跨部门共用同一数据库                                                                                                           |
| [Flowise](https://docs.flowiseai.com/using-flowise/workspaces)                                                                                               | 按角色区分操作能力             | 审计员只见元数据，密钥签发仅在停机后操作                                                                                                           |
| [Open WebUI](https://docs.openwebui.com/enterprise/security/)                                                                                                | 企业自托管与日志控制           | 管理员能明确数据存储、外部责任和证据用途                                                                                                           |
| [Langfuse](https://langfuse.com/self-hosting/license-key)                                                                                                    | 记录访问、数据保留和脱敏       | 详情阅读留痕，清理正文与审计留存分开                                                                                                               |
| [LangSmith](https://docs.langchain.com/langsmith/self-hosted)                                                                                                | 客户负责的运行环境             | 给出设备、备份、账号、升级的责任分工                                                                                                               |
| [n8n](https://docs.n8n.io/)                                                                                                                                  | 自托管与自动化编排             | 保留原版工作流，受管版先限定单任务、逐项授权                                                                                                       |
| [Qoder CN](https://help.aliyun.com/zh/lingma/enterprise-dedicated-edition-quick-start)                                                                       | 授权管理与操作记录             | 管理员列出和撤销本机身份，授权与使用留痕                                                                                                           |
| [腾讯 CodeBuddy](https://cloud.tencent.com/document/product/1831/137056)                                                                                     | 本机服务访问控制、文件边界     | 回环监听、身份验证和受限浏览器来源同时使用                                                                                                         |
| [百度 Comate](https://cloud.baidu.com/doc/COMATE/s/Dlnvqzquu)                                                                                                | 使用报表和企业授权             | 以启动、验收、退回和失败记录评估试点                                                                                                               |
| [华为 CodeArts](https://support.huaweicloud.com/productdesc-codeartssnap/codeartssnap-productdesc-pdf.pdf#page=12)                                           | 身份权限及资源限制             | 单次并发、时限和按日配额                                                                                                                           |
| [TRAE](https://docs.trae.cn/enterprise_trae-enterprise-edition-overview?lang=zh)                                                                             | 企业席位与治理                 | 同机仅一个活跃浏览器身份，执行账号由企业单独授权                                                                                                   |

## 交付判断

2026-12-31 复核补充了[会话管理](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)。受管版由服务端检查空闲和绝对时限，后台刷新不会延长会话。交接后由审计员导出独立回执，并可从完整日志复算试点统计。

- 可先演示的能力包括单机交接、驳回、审批后目录变化检查、受控补丁交付、审计校验及恢复演练。
- 企业真实试点前，由客户使用获准的合成样本核对联网、身份、权限与额度。记录在 [验收表](acceptance.md) 中。
- 当前范围不覆盖多租户、跨电脑协同、统一身份、在线计费、强制网络隔离和监管认证。客户需要这些条件时单独评估，不以单机测试替代。
- [OWASP 授权建议](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) 和 [日志建议](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) 用来检查服务端授权位置与记录字段。下载包另按 [GitHub 构建证明流程](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)核验来源。

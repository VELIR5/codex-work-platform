# Codex Work Platform · Managed

独立第三方软件，由 VELIR5 开发。Independent third-party software by VELIR5.
No affiliation with or endorsement by OpenAI.

[中文部署说明](https://github.com/VELIR5/codex-work-platform/blob/v1.2.1/docs/managed.zh-CN.md) ·
[Administrator guide](https://github.com/VELIR5/codex-work-platform/blob/v1.2.1/docs/managed.md)

本包供一台受控电脑使用。解压后先读 `docs/managed.zh-CN.md` 和 `docs/acceptance.md`。
项目记录和审计保存在客户电脑。运行任务时，指令和相关文件内容可能发送给 OpenAI。
执行前需要企业许可的 ChatGPT 工作区和操作员本人登录的 Codex CLI。

For one controlled workstation, see `docs/managed.md` and `docs/acceptance.md`.
The operator needs a separately authorized ChatGPT workspace and their own
Codex sign-in. Model tasks may transmit prompts and relevant file content to
OpenAI. The database, audit records and backups are local.

Verify the archive digest before extracting. Then run the following commands
from the folder containing this README with a maintained Node.js 22.17+ or
24.x release.

```text
node managed/verify.mjs
node --experimental-sqlite managed/cli.mjs --help
```

For a quick local evaluation, run the following and then sign in using
the temporary identities. The evaluation has no model access. Stop with
Ctrl+C to remove the disposable workspace.

```text
node --experimental-sqlite managed/demo.mjs
```

试用时请只输入示例内容。终端会提示临时身份文件的位置。演示不会调用模型。按 Ctrl+C 结束并清理演示数据。

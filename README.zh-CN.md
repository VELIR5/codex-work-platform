# Codex 工作台

[English](README.md) · [下载最新版](https://github.com/VELIR5/codex-work-platform/releases/latest) · [完整用户指南](docs/user-guide.md)

Codex 工作台由 VELIR5 独立开发，与 OpenAI 无隶属关系，未获其官方背书。

**企业共用一台受控电脑时**，请下载以 `managed.zip` 结尾的独立包，按[受管版部署指南](https://github.com/VELIR5/codex-work-platform/blob/main/docs/managed.zh-CN.md)配置操作员、审批人和审计员。[查看试点交付与验收范围](https://github.com/VELIR5/codex-work-platform/blob/main/docs/pilot.zh-CN.md)。下文介绍个人版。

Codex 工作台是一套本机优先的 Codex 工作流工具，支持项目、工作流、审批、
实时进度、会话历史、产物、备份和可恢复安装。

项目记录保存在本机。执行任务时，Codex 可能将提示词和相关文件内容发送给模型服务。无需第三方 API Key。

## 环境要求

- Windows 10/11 x64、macOS arm64 或 Linux x64
- [Node.js 22.5 或更高版本](https://nodejs.org/en/download)；
- [当前 Codex CLI](https://learn.chatgpt.com/docs/codex/cli)；
- 使用官方 ChatGPT/Codex 账号完成 `codex login`。

安装前打开 PowerShell 或终端运行：

```text
node --version
codex --version
codex login
codex login status
```

最后一条命令应显示 `Logged in using ChatGPT`。

## 安装并启动

### Windows

1. 从[最新版本](https://github.com/VELIR5/codex-work-platform/releases/latest)下载以 `windows-x64.zip` 结尾的 Windows ZIP 和对应的 `.sha256` 文件。
2. [核对校验值](docs/user-guide.md#verify-the-download)后完整解压。
3. 双击 `install-windows.cmd`，或在解压目录打开 PowerShell 并运行以下命令。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-windows.ps1 -Start
```

### macOS arm64

从[最新版本](https://github.com/VELIR5/codex-work-platform/releases/latest)下载 macOS 压缩包并[核对校验值](docs/user-guide.md#verify-the-download)。在终端进入下载目录后运行以下命令。

```bash
mkdir -p codex-work-platform-v1.2.1 &&
  tar -xzf codex-work-platform-v1.2.1-macos-arm64.tar.gz -C codex-work-platform-v1.2.1 &&
  cd codex-work-platform-v1.2.1 &&
  chmod +x ./install-macos.command &&
  CWP_START=1 ./install-macos.command
```

### Linux x64

从[最新版本](https://github.com/VELIR5/codex-work-platform/releases/latest)下载 `linux-x64.tar.gz` 及同名 `.sha256`，在下载目录运行以下命令。

```bash
sha256sum -c codex-work-platform-v1.2.1-linux-x64.tar.gz.sha256 &&
  mkdir codex-work-platform-v1.2.1-linux &&
  tar -xzf codex-work-platform-v1.2.1-linux-x64.tar.gz -C codex-work-platform-v1.2.1-linux &&
  cd codex-work-platform-v1.2.1-linux &&
  CWP_START=1 sh ./install-linux.sh
```

服务就绪后浏览器会自动打开。使用期间请保持启动窗口或终端打开。按
`Ctrl+C` 或关闭窗口即可停止服务。

安装程序会将程序、数据、工作目录和备份分开保存。具体位置和生命周期
命令请看[完整用户指南](docs/user-guide.md)。

## 第一次使用

1. 打开“Overview”，点击“Verify environment”。
2. 创建项目并选择普通本机工作目录。
3. 创建工作流并添加步骤。
4. 派发工作流，处理需要审批的操作。
5. 在“Activity”中查看进度、产物、事件和会话。

安装时只检查本机环境。点击验证会在空临时目录发起真实的只读模型测试，可能消耗额度，最多需要两分钟。如果 App Server
不可用而 Local Codex CLI 可用，工作台会自动选择本地 CLI。

## 停止、备份和升级

安装程序会生成 `start-workbench.cmd` 或 `start-workbench.command`。电脑重启
后可以再次运行它。停止、备份、升级、诊断、自动启动和可恢复卸载等操作，
请按[完整用户指南](docs/user-guide.md)执行。

## 安全提示

- 文件修改、命令、网络、终止和接管默认需要审批；
- 工作目录受允许根目录限制，敏感路径会被拒绝；
- 凭证和完整会话不会写入仓库或 Release；
- 运行安装程序前请核对 Release 哈希。启动脚本目前没有商业 Windows 或
  Apple 开发者证书签名。

## 帮助

安装故障和生命周期操作请查看[完整用户指南](docs/user-guide.md)。安全问题
请按[安全策略](SECURITY.md)私下报告，不要提交公开 Issue。

## 许可证

原始 Codex 工作台代码采用 MIT 许可证。随附依赖保留各自许可证，详见
[NOTICE](NOTICE)。

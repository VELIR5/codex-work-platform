# Codex Work Platform

[![CI](https://github.com/VELIR5/codex-work-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/VELIR5/codex-work-platform/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/VELIR5/codex-work-platform?include_prereleases)](https://github.com/VELIR5/codex-work-platform/releases)

[简体中文](README.zh-CN.md) · [Latest Release](https://github.com/VELIR5/codex-work-platform/releases/latest) · [User guide](docs/user-guide.md)

Codex Work Platform is an independent third-party application by VELIR5.
It is not affiliated with or endorsed by OpenAI.

**Sharing one controlled computer?** Choose the separate `managed.zip` for
operator, reviewer and auditor handoffs. See the [managed setup guide](https://github.com/VELIR5/codex-work-platform/blob/main/docs/managed.md).
[Evaluate a pilot](https://github.com/VELIR5/codex-work-platform/blob/main/docs/acceptance.md)
or [ask a public question](https://github.com/VELIR5/codex-work-platform/issues/new?template=pilot.md).
The steps below install the personal workbench.

Codex Work Platform is a local-first desktop workbench for planning and running
Codex workflows. It provides projects, workflows, approvals, live progress,
conversation history, artifacts, backups, and recoverable installation.

The workbench stores project records locally. Codex tasks can send prompts and
relevant files to the model service. No third-party API key is required.

## Requirements

- Windows 10/11 x64, macOS arm64 or Linux x64
- [Node.js 22.5 or newer](https://nodejs.org/en/download);
- the [current Codex CLI](https://learn.chatgpt.com/docs/codex/cli);
- an official ChatGPT/Codex account signed in with `codex login`.

Before installing, run `node --version`, `codex --version`, `codex login`, and
`codex login status`. The last command should report `Logged in using ChatGPT`.

## Install and start

### Windows

1. Download the Windows ZIP ending in `windows-x64.zip` and its `.sha256` file from the [latest release](https://github.com/VELIR5/codex-work-platform/releases/latest).
2. [Verify the checksum](docs/user-guide.md#verify-the-download), then extract the ZIP completely.
3. Double-click `install-windows.cmd`, or run this in PowerShell from the extracted folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-windows.ps1 -Start
```

### macOS arm64

Download the macOS archive from the [latest release](https://github.com/VELIR5/codex-work-platform/releases/latest) and [verify its checksum](docs/user-guide.md#verify-the-download).
In Terminal, open the download folder and run the following commands.

```bash
mkdir -p codex-work-platform-v1.2.1 &&
  tar -xzf codex-work-platform-v1.2.1-macos-arm64.tar.gz -C codex-work-platform-v1.2.1 &&
  cd codex-work-platform-v1.2.1 &&
  chmod +x ./install-macos.command &&
  CWP_START=1 ./install-macos.command
```

### Linux x64

Download the `linux-x64.tar.gz` file and its `.sha256` sidecar from the [latest release](https://github.com/VELIR5/codex-work-platform/releases/latest).
Run these commands in the download folder.

```bash
sha256sum -c codex-work-platform-v1.2.1-linux-x64.tar.gz.sha256 &&
  mkdir codex-work-platform-v1.2.1-linux &&
  tar -xzf codex-work-platform-v1.2.1-linux-x64.tar.gz -C codex-work-platform-v1.2.1-linux &&
  cd codex-work-platform-v1.2.1-linux &&
  CWP_START=1 sh ./install-linux.sh
```

The browser opens when the workbench is ready. Keep the launcher window open
while using it. Press `Ctrl+C` or close that window to stop the service.

The installer keeps the application, data, workspace, and backups separate.
See the [user guide](docs/user-guide.md) for exact locations and lifecycle
commands.

## First Use

1. Open **Overview** and select **Verify environment**.
2. Create a project and choose a normal workspace directory.
3. Create a workflow and add its steps.
4. Dispatch the workflow and handle any approval requests.
5. Review progress, artifacts, events, and conversations in **Activity**.

Setup checks the local environment. **Verify environment** sends a real test
prompt in an empty temporary directory. This can consume quota and take up to
two minutes. If App Server is unavailable but Local Codex CLI is ready, the
workbench selects the local CLI automatically.

## Restart, back up and upgrade

Run the generated `start-workbench.cmd` or `start-workbench.command` launcher
again after a restart. For stopping, backup, upgrade, diagnostics, autostart,
or recoverable uninstall, follow the [user guide](docs/user-guide.md).

## Safety

- File changes, commands, network access, termination, and takeover require
  approval by default.
- Workspaces are restricted to allowed roots and sensitive paths are rejected.
- Credentials and complete conversations are not written to the repository or
  release packages.
- Verify release checksums before running an installer. The launchers are not
  signed with commercial Windows or Apple developer certificates.

## Help

Read the [complete user guide](docs/user-guide.md) for troubleshooting and
lifecycle operations. Report vulnerabilities through the [security policy](SECURITY.md),
not a public issue.

## License

The original Codex Work Platform code is released under the MIT license.
Vendored dependencies retain their own licenses; see [NOTICE](NOTICE).

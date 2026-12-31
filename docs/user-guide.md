# User guide

This guide covers installation, startup, diagnostics, backup, upgrade, and
uninstallation for a local Codex Work Platform installation.

## Before installing

Install Node.js 22.5 or newer and the current Codex CLI. Then sign in with your
own ChatGPT account:

```text
node --version
codex --version
codex login
codex login status
```

The expected authentication status is `Logged in using ChatGPT`. The workbench
does not need or copy an API key.

## Verify the download

Every GitHub Release archive has a neighboring `.sha256` file. Compare it
before running the installer.

Windows PowerShell:

```powershell
(Get-FileHash .\codex-work-platform-v1.2.1-windows-x64.zip -Algorithm SHA256).Hash.ToLower()
Get-Content .\codex-work-platform-v1.2.1-windows-x64.zip.sha256
```

macOS:

```bash
shasum -a 256 codex-work-platform-v1.2.1-macos-arm64.tar.gz
cat codex-work-platform-v1.2.1-macos-arm64.tar.gz.sha256
```

Release scripts are checksum-verifiable but are not signed with a commercial
Windows Authenticode certificate or Apple Developer ID. Do not disable system
security globally. Only continue after the SHA-256 matches the published
sidecar and the GitHub Release digest.

## Install and start

### Windows 10/11

Download the `windows-x64.zip` asset, extract it completely, and either
double-click `install-windows.cmd` or open PowerShell in that directory and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-windows.ps1 -Start
```

The browser opens only after both local services are ready. Keep the launcher
window open while using the workbench. Press `Ctrl+C` or close that window to
stop the foreground service.

Default locations:

| Purpose       | Path                                                |
| ------------- | --------------------------------------------------- |
| Application   | `%LOCALAPPDATA%\Programs\CodexWorkPlatform`         |
| Data and logs | `%LOCALAPPDATA%\CodexWorkPlatform\data`             |
| Workspaces    | `%USERPROFILE%\Documents\CodexWorkspace`            |
| Backups       | `%USERPROFILE%\Documents\CodexWorkPlatform Backups` |

### macOS arm64

```bash
mkdir -p codex-work-platform-v1.2.1 &&
  tar -xzf codex-work-platform-v1.2.1-macos-arm64.tar.gz -C codex-work-platform-v1.2.1 &&
  cd codex-work-platform-v1.2.1 &&
  chmod +x ./install-macos.command &&
  CWP_START=1 ./install-macos.command
```

Keep the Terminal window open while using the foreground service. If Finder
shows a Gatekeeper warning, verify the release SHA-256 first, then use
Control-click → Open or run the command from Terminal. Do not disable Gatekeeper
globally.

Default locations:

| Purpose       | Path                                              |
| ------------- | ------------------------------------------------- |
| Application   | `~/Applications/CodexWorkPlatform`                |
| Data and logs | `~/Library/Application Support/CodexWorkPlatform` |
| Workspaces    | `~/Documents/CodexWorkspace`                      |
| Backups       | `~/Documents/CodexWorkPlatform Backups`           |

### Linux x64

Check the SHA-256 against GitHub and run the following in the download folder.

```bash
sha256sum -c codex-work-platform-v1.2.1-linux-x64.tar.gz.sha256 &&
  mkdir codex-work-platform-v1.2.1-linux &&
  tar -xzf codex-work-platform-v1.2.1-linux-x64.tar.gz -C codex-work-platform-v1.2.1-linux &&
  cd codex-work-platform-v1.2.1-linux &&
  CWP_START=1 sh ./install-linux.sh
```

The default app and data directories are `app` and `data` under
`~/.local/share/codex-work-platform`. Projects go under `~/CodexWorkspace`.
The desktop folder picker uses Zenity or KDialog when available. You can
also type an absolute path. Keep the terminal open and use the printed
loopback URL if a browser does not open automatically.

## First workflow

1. Open **Overview** and select **Verify environment**. This performs a real
   read-only model check in an empty temporary directory. Allow two minutes.
2. Create a project and choose a normal workspace directory.
3. Create a workflow, add nodes, and save their order.
4. Dispatch the workflow and handle any high-risk action in **Approvals**.
5. Review live progress, artifacts, events, and resumable conversations in
   **Activity**.

If App Server is unavailable but the CLI is ready, the interface automatically
selects Local Codex CLI so a new task does not use a broken adapter.

Installation and the default `preflight` command only check local prerequisites,
login status, available port pairs and storage. Add `--verify-execution true`
to run the live test during preflight. A failed requested test returns a nonzero
exit code. Live verification and actual tasks can use model quota.

If a start approval expires, inspect the run and retry it if appropriate.
If a completion decision expires, choose **Request review again** to review
the existing result without executing the task again. Remove completed workflow
history via its workflow. If the workbench detects missing history, inspect
prior changes before launching a new execution.

Token budgets are evaluated after a run, when usage is reported. They cannot
stop billing in advance. If a budget is set and usage is missing or partial,
the workbench requires manual review of the result even with automatic
approval enabled. The cost target is informational. Use your provider's
usage report to reconcile charges.

## Installed lifecycle commands

### Windows

```powershell
$CwpRoot = Join-Path $env:LOCALAPPDATA 'Programs\CodexWorkPlatform'
$Manager = Join-Path $CwpRoot 'release\bin\platform-manager.mjs'

# Diagnose
node --no-warnings --experimental-sqlite $Manager diagnose --install-root $CwpRoot

# Stop a running supervisor
node --no-warnings --experimental-sqlite $Manager stop --install-root $CwpRoot

# Enable or disable sign-in startup
node --no-warnings --experimental-sqlite $Manager enable-autostart --install-root $CwpRoot
node --no-warnings --experimental-sqlite $Manager disable-autostart --install-root $CwpRoot

# Create a verified backup
node --no-warnings --experimental-sqlite $Manager backup --install-root $CwpRoot --backup-root "$HOME\Documents\CodexWorkPlatform Backups"
```

To upgrade, extract the new Release, open PowerShell in it, and run:

```powershell
$CwpRoot = Join-Path $env:LOCALAPPDATA 'Programs\CodexWorkPlatform'
node --no-warnings --experimental-sqlite .\bin\platform-manager.mjs upgrade --release (Get-Location).Path --install-root $CwpRoot --backup-root "$HOME\Documents\CodexWorkPlatform Backups"
```

Recoverable uninstall:

```powershell
node --no-warnings --experimental-sqlite $Manager uninstall --install-root $CwpRoot --archive-root "$HOME\Documents\CodexWorkPlatform Uninstall Archives"
```

Keep the returned receipt. `restore-uninstall --receipt <receipt-path>` restores
the archived application and data.

### macOS and Linux

```bash
case "$(uname -s)" in
  Darwin) CWP_ROOT="$HOME/Applications/CodexWorkPlatform" ;;
  Linux) CWP_ROOT="$HOME/.local/share/codex-work-platform/app" ;;
esac
MANAGER="$CWP_ROOT/release/bin/platform-manager.mjs"

node --no-warnings --experimental-sqlite "$MANAGER" diagnose --install-root "$CWP_ROOT"
node --no-warnings --experimental-sqlite "$MANAGER" stop --install-root "$CWP_ROOT"
node --no-warnings --experimental-sqlite "$MANAGER" enable-autostart --install-root "$CWP_ROOT"
node --no-warnings --experimental-sqlite "$MANAGER" backup --install-root "$CWP_ROOT" --backup-root "$HOME/Documents/CodexWorkPlatform Backups"
```

For an upgrade, stop the running service, open a terminal in the verified new
release folder and set `CWP_ROOT` as above. Keep backups outside all three roots.

```bash
node --no-warnings --experimental-sqlite ./bin/platform-manager.mjs upgrade --release "$PWD" --install-root "$CWP_ROOT" --backup-root "$HOME/codex-work-platform-backups"
```

## Troubleshooting

- `node` or `codex` is not recognized: install the missing prerequisite, open a
  new terminal, and rerun the version checks.
- Codex is not authenticated: run `codex login`, finish the browser flow, and
  confirm with `codex login status`.
- Environment verification is still running: allow up to two minutes for the
  real read-only CLI probe.
- App Server is unavailable: the UI selects Local Codex CLI automatically. Run
  **Verify environment** again after updating Codex.
- `ERR_CONNECTION_REFUSED`: the supervisor is not running. Start the generated
  launcher and keep its terminal window open.
- Ports 19737/19738 are busy: the supervisor chooses another loopback-only pair
  and prints the actual URL.
- Installation diagnostics: inspect the manager's `diagnose` result and the
  redacted daily logs under the data directory. Never share `auth.json`.

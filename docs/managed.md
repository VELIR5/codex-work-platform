# Codex Work Platform · Managed workstation

[中文部署指南](managed.zh-CN.md) · [Acceptance record](acceptance.md) · [Release](https://github.com/VELIR5/codex-work-platform/releases/tag/v1.2.1)

Independent third-party software by VELIR5, without OpenAI affiliation or endorsement.
This edition supports a single controlled computer, one authorized operator, separate reviewers and local auditors.
The personal installation and compatibility runtime are separate. Keep their databases separate.

## Verify and try it

Use a maintained Node.js 22.17+ or 24.x release, Git and a modern browser.
Download the managed ZIP and matching checksum. On Windows compare the two hashes in PowerShell.

```powershell
(Get-FileHash -LiteralPath .\codex-work-platform-v1.2.1-managed.zip -Algorithm SHA256).Hash.ToLower()
Get-Content -LiteralPath .\codex-work-platform-v1.2.1-managed.zip.sha256
```

On macOS or Linux run `shasum -a 256 -c codex-work-platform-v1.2.1-managed.zip.sha256`.
Check the GitHub release digest. If GitHub CLI is available, check the provenance online with
`gh attestation verify codex-work-platform-v1.2.1-managed.zip --repo VELIR5/codex-work-platform`.
Stop on mismatch. Extract into a new application directory. From that directory run the following.

```text
node managed/verify.mjs
node --experimental-sqlite managed/demo.mjs
```

The demo prints a loopback URL and the directory containing three temporary access files.
Use sample data only. Sign in as `operator`, register folder `sample`, and submit a template.
Select workspace write to exercise patch handling. Lock the screen using **Lock & switch**.
As `reviewer`, check the scope, approve and record a reason. Switch back to the operator
to start. The demo produces a clearly marked synthetic result without contacting a model.
As reviewer, verify the result and changes. Acceptance enables the original requester to export
the patch. As `auditor`, filter for REVIEWED, verify the ledger and download all events.
Select **Save receipt** and keep the JSON separately. Press Ctrl+C for cleanup. Browser downloads persist.
After an abnormal exit, inspect the temporary directory for remnants.

## Set up a controlled installation

Use one instance per confidentiality boundary. Reviewers see all job content in the instance.
Protect the service terminal, binaries, data, backups, temporary space, access files, Git
and Codex login with OS permissions, disk encryption and restricted browser access. Users with
access to the service account or database can change local state. Keep the browser on this
machine. Do not forward its port.

For live tasks install Codex CLI 0.180.0 or newer. The operator signs in personally with
`codex login` and checks `codex login status`. Their organization must permit this use.
Do not share model credentials. Access to the model service is separate.

Prepare a new local sibling folder outside sync, shared and source directories. On Windows,
configure NTFS permissions for the service and the individual key holders.

```powershell
New-Item -ItemType Directory -Path ../pilot/data,../pilot/keys,../pilot/backups,../pilot/workspace
Copy-Item -LiteralPath policy.example.json -Destination ../pilot/managed-policy.json
```

On macOS and Linux use the following.

```sh
umask 077
mkdir -p ../pilot/data ../pilot/keys ../pilot/backups ../pilot/workspace
cp -n policy.example.json ../pilot/managed-policy.json
```

Edit the external policy copy. Set `workspaceId` to the authorized ChatGPT workspace UUID.
An empty value blocks live execution. A wrong restriction can sign the operator out of Codex.
Verify it with IT first. See [OpenAI authentication](https://learn.chatgpt.com/docs/auth).

| Field           | Default | Meaning                                                                |
| --------------- | ------- | ---------------------------------------------------------------------- |
| allowEdits      | false   | Permit proposals to edit disposable copies                             |
| models          | []      | Account default only, or specify an explicit list of allowed model IDs |
| maxMinutes      | 30      | Per model process, 1–240                                               |
| approvalMinutes | 30      | Separate expiry windows for proposal and approval, 1–1440              |
| sessionMinutes  | 30      | Absolute session lifetime, 1–480                                       |
| dailyRuns       | 20      | Starts per UTC day, 1–1000, including cancellations and failures       |

Issue separate credentials using pseudonymous identity IDs. Use protected output locations
for each person and transfer the files individually. Clear any shared clipboard and browser
credential manager. Never leave the three access files accessible to a shared desktop user.

```text
node --experimental-sqlite managed/cli.mjs init --data ../pilot/data --workspace ../pilot/workspace --policy ../pilot/managed-policy.json
node --experimental-sqlite managed/cli.mjs issue --data ../pilot/data --id worker01 --role operator --out ../pilot/keys/worker01.key
node --experimental-sqlite managed/cli.mjs issue --data ../pilot/data --id review01 --role reviewer --out ../pilot/keys/review01.key
node --experimental-sqlite managed/cli.mjs issue --data ../pilot/data --id audit01 --role auditor --out ../pilot/keys/audit01.key
node --experimental-sqlite managed/cli.mjs doctor --data ../pilot/data
node --experimental-sqlite managed/cli.mjs serve --data ../pilot/data
```

Inspect `result.preflight`, `integrity`, `roles`, `workspaceBound` and `cli`. The top-level
`ok` reports command completion by default. Add `--strict true` to `doctor` for a
nonzero exit when preflight fails. Preflight makes no model call. The default URL is
`http://127.0.0.1:19838`. Add `--port 19839` to serve on another loopback port.
The next successful login invalidates the previous session. Lock and confirm the login
form before each handoff. The server expires access after five idle minutes or at the
absolute deadline, whichever comes first. Polling cannot renew access. A suspended
browser may clear the screen later. Sign-out leaves an active task running. Operators can
request a stop from job details.

## Find work and verify outcomes

Select a stage counter, project or status. Search by title, requester or task ID.
Audit filters support English and Chinese action labels, IDs, digests and UTC dates.
Rows show local time. Select an entry to inspect its full UTC timestamp.

**Verify ledger** checks the chain against local roles, tasks, decisions and retained
results. Content removed through retention cannot be reconstructed or verified again.
If checks fail, preserve the originals and compare with independently stored evidence.
Auditors can download the full NDJSON ledger regardless of filters. Save its separate
JSON receipt to a protected location outside the workspace and installation. It records
the instance, count, final digest and SHA-256 of the exact bytes.

**Pilot report** selects requests by submission date in UTC and includes later decisions
up to the current ledger head. Keyword and action filters do not affect this report.
The median covers time from request to approval or rejection. Negative durations are
reported separately. The acceptance rate counts accepted results divided by accepted
plus returned results. A dash or JSON `null` indicates no samples. Recompute from a
verified export using the same dates. Exporting adds an audit event, so the sequence
and hash may change between views.

## Execution and data flow

Register a sanitized local folder beneath the workspace using a relative name like
`sample`. Only use trusted inputs. Registration covers untracked and ignored files, excludes
.git and omits empty directories. Limits are 15,000 entries, 40 levels and 256 MiB.
Links, some sensitive files and private configuration are rejected. Filters cannot find
every secret. Prepare a clean copy.

The workbench checks request, policy and working files, copies ordinary files to a private
temporary directory and initializes a new Git repository there without the original history
or remotes. Approval is per task. Commands inside the granted scope do not prompt individually.
Code runs against the copy. The CLI requests a restricted permission profile, no shell network,
no web search or apps, and no automatic delegation. Review effective permissions, MCP,
managed hooks and egress controls with IT. Enforce OS isolation separately. See
[permission profiles](https://learn.chatgpt.com/docs/permissions) and
[managed configuration](https://learn.chatgpt.com/docs/enterprise/managed-configuration).

The local SQLite store holds project metadata, tasks, decisions, results, patches and audit.
Codex can send prompts and relevant content to OpenAI. This application adds no hosted
telemetry. Approve the model data flow, endpoint security, downloads, identity and backup
controls before processing business data. Local storage is not an offline model guarantee.

The reviewer inspects proposed edits and may return or accept the result. Export is limited
to complete UTF-8 text patches of at most 100 files and 2 MiB. A response over 32,000
characters requires return. The workbench replays each patch on a temporary baseline
and checks the resulting file digests. Review with `git apply --check change.patch` on a separate
branch. The workbench does not apply patches to the registered project.

## Offline administration

Wait for execution to finish and press Ctrl+C before admin operations. After abnormal
termination confirm that no old processes remain, then use `recover-lock --data ../pilot/data`.
Interrupted jobs require inspection. All commands below use the prefix
`node --experimental-sqlite managed/cli.mjs`. Substitute actual names and digests.

| Purpose                                  | Arguments                                                                                      |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| List access                              | `users --data ../pilot/data`                                                                   |
| Rotate a key                             | `issue --data ../pilot/data --id review01 --role reviewer --out ../pilot/keys/review01-v2.key` |
| Revoke access and outstanding grants     | `revoke --data ../pilot/data --id review01`                                                    |
| Replace policy and expire pending grants | `policy --data ../pilot/data --policy ../pilot/managed-policy.json`                            |
| Create a backup                          | `backup --data ../pilot/data --out ../pilot/backups/first.sqlite`                              |
| Check backup                             | `verify-backup --file ../pilot/backups/first.sqlite --sha256 BACKUP_SHA256`                    |
| Restore into an existing empty directory | `restore --data ../pilot/restored --file ../pilot/backups/first.sqlite --sha256 BACKUP_SHA256` |
| Preview content expiry                   | `retention --data ../pilot/data --days 90`                                                     |
| Apply the preview                        | `retention --data ../pilot/data --days 90 --confirm PREVIEW_DIGEST`                            |
| Verify the complete export               | `verify-audit --file events.ndjson --receipt events.receipt.json`                              |
| Recompute a report with optional dates   | `report --file events.ndjson --receipt events.receipt.json --from 2026-12-01 --to 2026-12-31`  |
| Verify the chain with a legacy digest    | `verify-audit --file events.ndjson --sha256 LAST_RECORD_DIGEST`                                |

After restoring, run `verify-anchor --data ../pilot/restored --sequence N --sha256 LAST_RECORD_DIGEST`
with the record count and last digest from the latest independent receipt.
`AUDIT_ANCHOR_MISMATCH` indicates missing or divergent history. Preserve both
copies and reconcile the recovery point before resuming service.

Protect database backups as sensitive data. Manage source files, access keys and Codex
credentials separately. Restore only trusted backups at the same workspace location using
an independently retained digest. Reissue all access keys. Run one instance at a time.
For upgrades, stop, back up, verify the new package and run its doctor before starting.
For rollback use the previous package and restore its backup into an empty directory.

Retention removes terminal task content, titles, results, usage, decision reasons and
patches from the live store. Metadata, project registrations, audit entries, downloads,
system traces and previous backups remain. Keep external receipts. The SHA-256 chain
can show inconsistencies against a trusted receipt. A privileged administrator can
rewrite history. This control does not establish regulatory certification.

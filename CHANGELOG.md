# Changelog

## [Unreleased]

## [1.2.1] - 2026-12-31

- Enforce idle and absolute session limits on the managed workstation. Clear
  previous views on handoff and check access during downloads.
- Filter requests by project, stage, requester, ID or title. Filter audit
  events by action, keyword and UTC dates. Auditors can export a separate
  receipt and reproduce pilot statistics offline from a verified ledger.
- Reconcile the ledger with local tasks, decisions, role assignments and
  stored results. Verify restored data before use and revoke outstanding grants.
- Replay managed text patches on a disposable baseline and check resulting
  file hashes before presenting the result. Reject incomplete model output.
- Prevent unintended replay of incomplete workflow history after restart.
  Renew expired result reviews without rerunning work. Reject conflicting
  requests that reuse an idempotency key. Append durable events incrementally.
- Keep personal installation checks local by default, choose available
  loopback ports and provide a Linux installer. Check live execution only
  when requested or dispatching work. Report App Server disconnects.
- Track App Server token usage per run and request manual review when a
  configured token budget cannot be checked against complete usage.
- Test managed backend coverage and verify every extracted release archive.
- Resolve workspace aliases consistently and wait for a stopped child to
  release its port before checking the replacement process identity.

## [1.2.0] - 2026-12-27

- Add a separate managed ZIP for one controlled workstation. Local identities
  separate proposal, approval, execution, result review and audit export.
- Bind managed runs to the configured ChatGPT workspace, policy and file
  snapshot. Run on a temporary copy and export approved text patches.
- Include offline key administration, task content retention, backup and
  recovery, audit verification, a CycloneDX inventory and bilingual guides.
- Verify release provenance and keep dependency notices and download examples
  aligned with the lockfile and version.
- Require the correct login before running a personal CLI verification task.
- Preserve the selected workflow, pass model settings to adapters, restrict
  follow-ups to completed workbench sessions in read-only mode, and check
  active runs before project deletion. Use reported file changes for evidence.

## [1.1.2] - 2026-12-25

- Keep loaded activity searchable and ordered during live updates. Resume
  event streaming from the last snapshot and refresh after reconnection.
- Distinguish successful submissions from refresh failures and stop reading
  oversized compatibility responses at the configured limit.
- Clarify archive extraction and move macOS checks and packaging to macOS 15.
- Update Playwright, Prettier, CodeQL and GitHub Actions for Node and artifacts.

## [1.1.1] - 2026-08-30

- Fix Windows Codex App Server startup for PATH commands and `.cmd` wrappers,
  including paths with spaces, and fall back to Local Codex CLI when App Server
  is unavailable.
- Give real environment probes an explicit two-minute browser budget and cover
  the formerly failing 15-second boundary in browser regression tests.
- Add a first-run checklist, bilingual human-readable installers, a Windows
  double-click entry point, a complete user lifecycle guide, and equal English
  and Chinese Release installation instructions.
- Publish a Windows ZIP asset alongside the portable tarball and document the
  checksum and unsigned-script trust boundary without weakening OS security.

## [1.1.0] - 2026-08-30

- Extract control-service configuration, HTTP, path security, error mapping,
  directory picker, redaction, idempotency, static assets, and compatibility
  transport into independently tested modules.
- Bound compatibility responses consistently and clean up failed project
  directory creation when the upstream response is unavailable or invalid.
- Record the compatibility bundle's recovered module-layout evidence and a
  source-replacement acceptance contract without claiming unavailable
  provenance.

## [1.0.1] - 2026-08-30

- Use a bright light-only interface with improved mobile navigation,
  accessibility state, and workflow-order feedback.
- Centralize workbench version metadata and reject mismatched release tags.
- Bound local release rollback archives and prune stale development leases.
- Minimize health-check path disclosure and fail closed on unhandled server
  rejections.
- Expand browser interaction coverage, Git-history auditing, CodeQL, and
  pinned Node 24 GitHub Actions.

## [1.0.0] - 2026-08-29

- First public release line.
- Local workflow orchestration with approval-gated execution.
- Versioned SQLite-backed control state with legacy JSON migration.
- Cross-platform supervisor, installer, backup, restore, and portable release
  verification.
- English-first interface with a switchable Chinese locale.

[Unreleased]: https://github.com/VELIR5/codex-work-platform/compare/v1.2.1...HEAD
[1.2.1]: https://github.com/VELIR5/codex-work-platform/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/VELIR5/codex-work-platform/compare/v1.1.2...v1.2.0
[1.1.2]: https://github.com/VELIR5/codex-work-platform/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/VELIR5/codex-work-platform/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/VELIR5/codex-work-platform/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/VELIR5/codex-work-platform/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/VELIR5/codex-work-platform/releases/tag/v1.0.0

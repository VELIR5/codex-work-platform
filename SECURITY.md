# Security Policy

## Supported versions

Security fixes are currently provided for the latest `main` release and the
latest tagged release.

## Reporting a vulnerability

Please do not open a public issue for a suspected vulnerability. Use a private
[GitHub security advisory](https://github.com/VELIR5/codex-work-platform/security/advisories/new)
for this repository, or contact the repository owner through the private
contact method listed on the repository profile. Include the affected version,
operating system, reproduction steps, and a minimal proof of concept. Do not
include credentials, tokens, private project files, or complete Codex
transcripts.

The personal workbench is designed for one local user. The separate managed
package provides application roles for one controlled workstation. Both listen
on loopback. Protect the OS account, browser, data directory and Codex login.
Read the [deployment boundary](https://github.com/VELIR5/codex-work-platform/blob/main/docs/managed.md)
before processing customer data. Never forward either listener to a network.

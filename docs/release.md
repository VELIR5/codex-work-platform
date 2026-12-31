# Release checklist

Run the release gate from a clean checkout:

```bash
npm ci
npm run check
npm run format:check
npm test
npm run test:coverage
npm run test:managed:coverage
npm run test:e2e
npm run public-audit:release
node scripts/check-version.mjs --tag v1.2.1
npm run build:clean
npm run verify-release
npm run build:managed
```

The personal build writes `p10-release.json`, whose manifest SHA-256 and tree SHA-256
are the release identity. Text sources are canonicalized to LF so a Windows
checkout and a Unix checkout produce the same manifest. A normal manual build
keeps at most one recoverable `.previous-*` sibling; `build:clean` retains none,
so repeated release checks do not accumulate obsolete packages.

GitHub Actions repeats the checks on Linux, Windows, and macOS arm64 runners
and verifies the contents of every extracted tarball before publishing one
tarball plus a `.sha256` sidecar per runner. Windows also
publishes a ZIP with its own sidecar, then expands and verifies that ZIP before
upload. A passing CI job is not a substitute for a physical-device
installation; that acceptance must be reported separately.

Release scripts are checksum-verifiable but are not described as commercially
code-signed until a trusted Authenticode certificate and Apple Developer ID are
actually configured. Never substitute a self-signed development certificate
for that claim.

The additional cross-platform managed ZIP uses an independent allowlist,
`managed-manifest.json`, and a file-level CycloneDX inventory. Every platform
builds the managed files and exercises their CLI. The Linux runner creates
the single ZIP and verifies it after extraction. The publish job checks all
five archives against their sidecars and generates GitHub attestations.

The personal edition's vendored compatibility runtime is released only when
`vendor/compat-runtime/SOURCES.json` and
`vendor/compat-runtime/THIRD_PARTY_NOTICES.md` pass the public audit. The
current bundle is byte-verified but has no recovered upstream checkout, so it
is explicitly not described as a fully reproducible source build.

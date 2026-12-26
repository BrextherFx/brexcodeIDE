# Upstream Code OSS Tree (`upstream/code-oss`)

This directory holds the separate Code OSS upstream source checkout (ignored by the root Git repo or managed as a dedicated Git submodule).

To initialize and brand Code OSS cleanly on Windows or Linux:

- Windows: `./scripts/setup-code-oss.ps1`
- Linux: `./scripts/setup-code-oss.sh`
- Apply BrexCode branding & link built-in extension: `pnpm codeoss:brand`

See `../docs/architecture.md` and `../docs/code-oss-licensing.md` before building or distributing binaries.

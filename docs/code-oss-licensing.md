# Upstream Licensing, Trademarks, and Marketplace Compliance

Before distributing any build of BrexCode AI, verify every item below:

## 1. Upstream Licenses & Binary Product Separation

- **rokartur/rscode & gpui-fast** (`github.com/rokartur/rscode`, `github.com/longbridge/gpui-fast`): Licensed under the **Apache-2.0 License** (and underlying MIT/Apache Rust crate notices in `upstream/rscode/LICENSE.txt` and `NOTICE` files).
- **VS Code Extension Host & Built-in Extensions (`1.151.0`)** (`github.com/microsoft/vscode`): Licensed under the **MIT License**.
- **Visual Studio Code** (Microsoft binary product) includes proprietary Microsoft trademarks, telemetry endpoints, and non-MIT Microsoft extensions (Pylance, C/C++, Remote SSH, Copilot, Microsoft Marketplace). None of those proprietary Microsoft services or binaries are bundled in BrexCode.

## 2. Required Modifications Before Distribution

1. **Product Identity (`port/product.json`, PE VersionInfo, Inno Setup)**:
   - Replace `nameShort`, `nameLong`, `applicationName`, `dataFolderName`, `urlProtocol`, `updateUrl`, and publisher URLs with BrexCode values (`resources/branding/rscode-product.json` -> `scripts/apply-branding.mjs`).
2. **Icons & Visual Assets**:
   - Replace all VS Code and RSCode logos, Windows `.ico`, `.png`, `letterpress.svg`, `code-icon.svg`, and installer artwork with BrexCode **乙-B** assets (`resources/icons/`).
3. **Extension Gallery (`extensionStores`)**:
   - Configure **Open VSX** (`https://open-vsx.org/vscode/gallery`) rather than `marketplace.visualstudio.com`.
4. **Telemetry & Proprietary Services**:
   - Serve telemetry clients as inert stubs (`extHostInertModules.ts`) and keep crash/telemetry endpoints disabled (`env.isTelemetryEnabled = false`).
5. **Attribution**:
   - Retain upstream MIT and Apache-2.0 copyright notices and `ThirdPartyNotices.txt` inside distributed packages.

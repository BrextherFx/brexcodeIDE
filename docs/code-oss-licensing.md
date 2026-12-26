# Code OSS Licensing, Trademarks, and Marketplace Compliance

Before distributing any build of BrexCode AI, verify every item below:

## 1. Source License vs. Microsoft Binary Product

- **Code OSS** (`github.com/microsoft/vscode`) is licensed under the **MIT License**.
- **Visual Studio Code** (the official Microsoft binary distribution) includes proprietary Microsoft branding, telemetry endpoints, and non-MIT Microsoft extensions (such as the C/C++, Pylance, and Remote SSH extensions, as well as access to Microsoft's Marketplace API).
- Forking Code OSS does **not** grant permission to use Visual Studio Code trademarks, icons, product name, or Microsoft's proprietary Marketplace endpoints.

## 2. Required Modifications Before Distribution

1. **Product Identity (`product.json`)**:
   - Replace `nameShort`, `nameLong`, `applicationName`, `dataFolderName`, `win32DirName`, `win32AppUserModelId`, `linuxIconName`, and `urlProtocol` with BrexCode values (configured in `resources/branding/product.json`).
2. **Icons & Visual Assets**:
   - Replace all VS Code logos, Windows `.ico`, Linux `.png`/`.svg`, and installer artwork with BrexCode-owned assets (`resources/icons/`).
3. **Extension Marketplace (`extensionsGallery`)**:
   - Configure `extensionsGallery` to point to **OpenVSX** (`https://open-vsx.org/vscode/gallery`) or a self-hosted registry rather than `marketplace.visualstudio.com`, unless explicit licensing terms allow otherwise.
4. **Telemetry & Proprietary Services**:
   - Keep crash/telemetry endpoints unset or explicitly opt-in to BrexCode-owned infrastructure; do not ship Microsoft's instrumentation keys.
5. **Attribution**:
   - Retain upstream MIT copyright notices and license files (`LICENSE.txt`, `ThirdPartyNotices.txt`) in distributed packages.

## 3. Windows & Linux Build Prerequisites

- **Windows**: Git, Node.js (pinned to Code OSS's `.nvmrc` for the Code OSS build itself), Python 3, Visual Studio Build Tools with *Desktop development with C++* and Windows 10/11 SDK.
- **Linux (Ubuntu/Debian)**: `build-essential`, `g++`, `pkg-config`, `libx11-dev`, `libxkbfile-dev`, `libsecret-1-dev`, `libkrb5-dev`, `python3`, and Node.js matching Code OSS's `.nvmrc`.

param(
  [string]$Tag = "1.112.0",
  [switch]$WithInstaller
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$CodeOssDir = Join-Path $RepoRoot "upstream\code-oss"

# 1. Verify Spectre-mitigated MSVC libraries required by VS Code native modules
$msvcRoot = "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Tools\MSVC"
if (Test-Path $msvcRoot) {
  $hasSpectre = Get-ChildItem $msvcRoot -Directory | Where-Object { Test-Path (Join-Path $_.FullName "lib\spectre") }
  if (-not $hasSpectre) {
    Write-Error @"
Missing MSVC Spectre-mitigated libraries under $msvcRoot.
Code OSS native addons (node-pty, @vscode/spdlog) require Spectre libraries on Windows.
Open Visual Studio Installer -> Modify Build Tools -> Individual components ->
install 'MSVC ... Spectre-mitigated libs (Latest)', then re-run this script.
"@
  }
}

# 2. Hydrate & brand Code OSS
& (Join-Path $PSScriptRoot "setup-code-oss.ps1") -Tag $Tag

# 3. Switch to pinned Code OSS Node version via fnm if available
$nvmrcPath = Join-Path $CodeOssDir ".nvmrc"
if ((Test-Path $nvmrcPath) -and (Get-Command fnm -ErrorAction SilentlyContinue)) {
  $nodeVer = (Get-Content $nvmrcPath -Raw).Trim()
  Write-Host "[BrexCode] Ensuring Node $nodeVer via fnm..."
  fnm install $nodeVer
  fnm exec --using=$nodeVer node --version
}

Push-Location $CodeOssDir
try {
  $nodeVer = (Get-Content ".nvmrc" -Raw).Trim()
  if (Get-Command fnm -ErrorAction SilentlyContinue) {
    fnm exec --using=$nodeVer npm ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed in upstream/code-oss" }
    fnm exec --using=$nodeVer npm run compile
    if ($LASTEXITCODE -ne 0) { throw "npm run compile failed in upstream/code-oss" }
    fnm exec --using=$nodeVer npm run gulp vscode-win32-x64-min
    if ($LASTEXITCODE -ne 0) { throw "gulp vscode-win32-x64-min failed" }
    if ($WithInstaller) {
      fnm exec --using=$nodeVer npm run gulp vscode-win32-x64-user-setup
      if ($LASTEXITCODE -ne 0) { throw "gulp vscode-win32-x64-user-setup failed" }
    }
  } else {
    npm ci; if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
    npm run compile; if ($LASTEXITCODE -ne 0) { throw "npm run compile failed" }
    npm run gulp vscode-win32-x64-min; if ($LASTEXITCODE -ne 0) { throw "gulp vscode-win32-x64-min failed" }
  }
} finally {
  Pop-Location
}

Write-Host "[BrexCode] Portable Windows build ready under upstream\VSCode-win32-x64\BrexCode.exe"

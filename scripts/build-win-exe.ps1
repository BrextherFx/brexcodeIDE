param(
  [string]$Tag = "1.112.0",
  [switch]$WithInstaller
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$CodeOssDir = Join-Path $RepoRoot "upstream\code-oss"

# 1. Hydrate & brand Code OSS
& (Join-Path $PSScriptRoot "setup-code-oss.ps1") -Tag $Tag

# 2. Switch to pinned Code OSS Node version via fnm if available
$nvmrcPath = Join-Path $CodeOssDir ".nvmrc"
$nodeVer = if (Test-Path $nvmrcPath) { (Get-Content $nvmrcPath -Raw).Trim() } else { "22.22.0" }
if (Get-Command fnm -ErrorAction SilentlyContinue) {
  Write-Host "[BrexCode] Ensuring Node $nodeVer via fnm..."
  fnm install $nodeVer
  fnm env --shell powershell | Out-String | Invoke-Expression
  fnm use $nodeVer
}

$vsDevCmd = "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\Common7\Tools\VsDevCmd.bat"
$prepScript = Join-Path $RepoRoot "scripts\prepare-code-oss-win.mjs"

Push-Location $CodeOssDir
try {
  $env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1"
  $env:vs2022_install = "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools"

  npm ci --ignore-scripts --maxsockets=4 --fetch-retries=8 --fetch-retry-mintimeout=20000
  if ($LASTEXITCODE -ne 0) { throw "npm ci --ignore-scripts failed in upstream/code-oss" }

  if (Test-Path $vsDevCmd) {
    cmd /c "call `"$vsDevCmd`" -arch=amd64 -host_arch=amd64 && node `"$prepScript`""
    if ($LASTEXITCODE -ne 0) { throw "prepare-code-oss-win.mjs failed" }
  } else {
    node $prepScript
    if ($LASTEXITCODE -ne 0) { throw "prepare-code-oss-win.mjs failed" }
  }

  npm run electron
  if ($LASTEXITCODE -ne 0) { throw "npm run electron failed" }

  npm run compile
  if ($LASTEXITCODE -ne 0) { throw "npm run compile failed" }

  npm run gulp vscode-win32-x64-min
  if ($LASTEXITCODE -ne 0) { throw "gulp vscode-win32-x64-min failed" }

  if ($WithInstaller) {
    npm run gulp vscode-win32-x64-inno-updater
    if ($LASTEXITCODE -ne 0) { throw "gulp vscode-win32-x64-inno-updater failed" }

    npm run gulp vscode-win32-x64-user-setup
    if ($LASTEXITCODE -ne 0) { throw "gulp vscode-win32-x64-user-setup failed" }
  }
} finally {
  Pop-Location
}

Write-Host "[BrexCode] Portable Windows build ready under upstream\VSCode-win32-x64\BrexCode.exe"

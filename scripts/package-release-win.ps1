param(
  [string]$Version = "0.1.0-alpha.4",
  [switch]$SkipInstaller
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Push-Location $RepoRoot

try {
  cargo build --bin brexcode-core --release
  if ($LASTEXITCODE -ne 0) { throw "cargo build brexcode-core failed" }

  pnpm build
  if ($LASTEXITCODE -ne 0) { throw "pnpm build failed" }

  pnpm codeoss:brand
  if ($LASTEXITCODE -ne 0) { throw "pnpm codeoss:brand failed" }

  $packagedExe = Join-Path $RepoRoot "upstream\VSCode-win32-x64\BrexCode.exe"
  if (-not (Test-Path $packagedExe)) {
    throw "Packaged build missing at $packagedExe. Run .\scripts\build-win-exe.ps1 or compile upstream\code-oss first."
  }

  $releaseDir = Join-Path $RepoRoot "release"
  New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

  $zipPath = Join-Path $releaseDir "BrexCode-$Version-win32-x64-portable.zip"
  if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
  Compress-Archive -Path "upstream\VSCode-win32-x64\*" -DestinationPath $zipPath -Force
  Write-Host "[BrexCode] Portable release archive ready: $zipPath"

  if (-not $SkipInstaller) {
    $codeOssDir = Join-Path $RepoRoot "upstream\code-oss"
    $nvmrcPath = Join-Path $codeOssDir ".nvmrc"
    $nodeVer = if (Test-Path $nvmrcPath) { (Get-Content $nvmrcPath -Raw).Trim() } else { "22.22.0" }
    if (Get-Command fnm -ErrorAction SilentlyContinue) {
      fnm env --shell powershell | Out-String | Invoke-Expression
      fnm use $nodeVer
    }
    $env:NODE_OPTIONS = "--max-old-space-size=8192"
    Push-Location $codeOssDir
    try {
      npm run gulp vscode-win32-x64-inno-updater
      if ($LASTEXITCODE -ne 0) { throw "gulp vscode-win32-x64-inno-updater failed" }

      npm run gulp vscode-win32-x64-user-setup
      if ($LASTEXITCODE -ne 0) { throw "gulp vscode-win32-x64-user-setup failed" }
    } finally {
      Pop-Location
    }

    $setupExe = Join-Path $codeOssDir ".build\win32-x64\user-setup\BrexCodeSetup.exe"
    if (-not (Test-Path $setupExe)) {
      throw "Inno Setup output not found at $setupExe"
    }
    $setupDest = Join-Path $releaseDir "BrexCode-$Version-win32-x64-Setup.exe"
    Copy-Item -Path $setupExe -Destination $setupDest -Force
    Write-Host "[BrexCode] Windows Setup installer ready: $setupDest"
  }
} finally {
  Pop-Location
}

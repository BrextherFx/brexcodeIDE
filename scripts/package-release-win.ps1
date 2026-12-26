param(
  [string]$Version = "0.1.0-alpha.2"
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
    throw "Packaged Code OSS build missing at $packagedExe. Run .\scripts\build-win-exe.ps1 or 'npm run gulp vscode-win32-x64-min' inside upstream\code-oss first."
  }

  $releaseDir = Join-Path $RepoRoot "release"
  New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
  $zipPath = Join-Path $releaseDir "BrexCode-AI-$Version-win32-x64-portable.zip"
  if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

  Compress-Archive -Path "upstream\VSCode-win32-x64\*" -DestinationPath $zipPath -Force
  Write-Host "[BrexCode] Portable release archive ready: $zipPath"
} finally {
  Pop-Location
}

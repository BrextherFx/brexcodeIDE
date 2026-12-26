param(
  [string]$Version = "0.2.0",
  [switch]$SkipBuild,
  [switch]$SkipInstaller
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$RscodeDir = Join-Path $RepoRoot "upstream\rscode"
$ToolsDir = Join-Path $env:LOCALAPPDATA "BrexCodeTools"
$env:PATH = "$ToolsDir\bun-windows-x64;$ToolsDir\zig-x86_64-windows-0.17.1;$ToolsDir\jq;C:\Program Files\Git\usr\bin;C:\Program Files\Git\mingw64\bin;C:\Program Files\7-Zip;$env:LOCALAPPDATA\Programs\Inno Setup 6;$env:PATH"

Push-Location $RepoRoot
try {
  if (-not $SkipBuild) {
    & (Join-Path $PSScriptRoot "build-win-exe.ps1") -SkipSetup
  }

  $targetDir = Join-Path $RscodeDir "native\target"
  $rawExe = Join-Path $targetDir "release\rscode.exe"
  if (-not (Test-Path $rawExe)) {
    throw "Native release binary missing at $rawExe. Run .\scripts\build-win-exe.ps1 first."
  }

  Push-Location $RscodeDir
  try {
    $env:OUT = Join-Path $targetDir "BrexCode-win32-x64"
    bun port/tools/windows/package-windows
    if ($LASTEXITCODE -ne 0) { throw "package-windows failed" }
    Remove-Item Env:OUT -ErrorAction SilentlyContinue
    if (-not $SkipInstaller) {
      bun port/tools/windows/user-setup
      if ($LASTEXITCODE -ne 0) { throw "user-setup failed" }
    }
  } finally {
    Pop-Location
  }

  $packagedExe = Join-Path $targetDir "BrexCode-win32-x64\brexcode.exe"
  if (-not (Test-Path $packagedExe)) {
    throw "Packaged binary missing at $packagedExe."
  }

  $releaseDir = Join-Path $RepoRoot "release"
  New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

  $builtZip = Get-ChildItem $targetDir -Filter "BrexCode-*-win32-x64.zip" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $builtZip) { throw "Packaged portable archive not found under $targetDir" }
  $zipDest = Join-Path $releaseDir "BrexCode-$Version-win32-x64-portable.zip"
  Copy-Item -Path $builtZip.FullName -Destination $zipDest -Force
  Write-Host "[BrexCode] Portable release archive ready: $zipDest"

  if (-not $SkipInstaller) {
    $builtSetup = Get-ChildItem $targetDir -Filter "BrexCodeUserSetup-x64-*.exe" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $builtSetup) {
      throw "Inno Setup output not found under $targetDir"
    }
    $setupDest = Join-Path $releaseDir "BrexCode-$Version-win32-x64-Setup.exe"
    Copy-Item -Path $builtSetup.FullName -Destination $setupDest -Force
    Write-Host "[BrexCode] Windows Setup installer ready: $setupDest"
  }
} finally {
  Pop-Location
}

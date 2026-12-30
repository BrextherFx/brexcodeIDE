param(
  [switch]$WithInstaller,
  [switch]$SkipSetup
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$RscodeDir = Join-Path $RepoRoot "upstream\rscode"
$ToolsDir = Join-Path $env:LOCALAPPDATA "BrexCodeTools"
$VsDevCmd = "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\Common7\Tools\VsDevCmd.bat"

$env:PATH = "$ToolsDir\bun-windows-x64;$ToolsDir\zig-x86_64-windows-0.17.1;$ToolsDir\jq;C:\Program Files\Git\usr\bin;C:\Program Files\Git\mingw64\bin;C:\Program Files\7-Zip;$env:LOCALAPPDATA\Programs\Inno Setup 6;$env:PATH"

if (-not $SkipSetup) {
  & (Join-Path $PSScriptRoot "setup-rscode.ps1")
} else {
  Push-Location $RepoRoot
  try {
    cargo build --bin brexcode-core --bin brexcode-agents --release
    if ($LASTEXITCODE -ne 0) { throw "cargo build brexcode-core/brexcode-agents failed" }
    pnpm build
    if ($LASTEXITCODE -ne 0) { throw "pnpm build failed" }
    node (Join-Path $RepoRoot "apps\brexcode-extension\scripts\sync-assets.mjs")
    if ($LASTEXITCODE -ne 0) { throw "sync-assets failed" }
    node (Join-Path $RepoRoot "scripts\apply-branding.mjs")
    if ($LASTEXITCODE -ne 0) { throw "apply-branding failed" }
  } finally {
    Pop-Location
  }
  Push-Location $RscodeDir
  try {
    bun port/tools/build/build-exthost
    if ($LASTEXITCODE -ne 0) { throw "build-exthost failed" }
  } finally {
    Pop-Location
  }
}

Push-Location (Join-Path $RscodeDir "native")
try {
  if (-not $env:CARGO_PROFILE_RELEASE_LTO) { $env:CARGO_PROFILE_RELEASE_LTO = "thin" }
  if (-not $env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS) { $env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = "8" }
  Write-Host "[BrexCode] Compiling native Rust + GPUI release binary..."
  if (Test-Path $VsDevCmd) {
    cmd /c "call `"$VsDevCmd`" -arch=amd64 -host_arch=amd64 && cargo build --release -p app --locked"
  } else {
    cargo build --release -p app --locked
  }
  if ($LASTEXITCODE -ne 0) { throw "cargo build --release -p app failed" }
} finally {
  Pop-Location
}

Push-Location $RscodeDir
try {
  Write-Host "[BrexCode] Packaging native portable Windows distribution..."
  bun port/tools/windows/package-windows
  if ($LASTEXITCODE -ne 0) { throw "package-windows failed" }

  if ($WithInstaller) {
    Write-Host "[BrexCode] Building Windows Setup installer via Inno Setup..."
    bun port/tools/windows/user-setup
    if ($LASTEXITCODE -ne 0) { throw "user-setup failed" }
  }
} finally {
  Pop-Location
}

Write-Host "[BrexCode] Native Rust + GPUI Windows build ready under upstream\rscode\native\target\BrexCode-win32-x64\brexcode.exe"

param(
  [string]$Workspace = "."
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$TargetWorkspace = Resolve-Path $Workspace

$engineUp = $false
try {
  $res = Invoke-RestMethod -Uri "http://127.0.0.1:4389/health" -TimeoutSec 2
  if ($res.ok) { $engineUp = $true }
} catch {}

if (-not $engineUp) {
  Write-Host "[BrexCode] Starting AI Engine on http://127.0.0.1:4389..."
  Start-Process -FilePath "node" -ArgumentList (Join-Path $RepoRoot "scripts\dev-workbench.mjs") -WorkingDirectory $RepoRoot -WindowStyle Hidden
  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $res = Invoke-RestMethod -Uri "http://127.0.0.1:4389/health" -TimeoutSec 1
      if ($res.ok) { break }
    } catch {}
  }
}

$env:VSCODE_SKIP_PRELAUNCH = "1"
$env:BREXCODE_ENGINE_URL = "http://127.0.0.1:4389"
$codeBat = Join-Path $RepoRoot "upstream\code-oss\scripts\code.bat"
if (-not (Test-Path $codeBat)) {
  throw "Code OSS is not hydrated yet. Run .\scripts\setup-code-oss.ps1 first."
}

Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "`"$codeBat`" `"$TargetWorkspace`"" -WindowStyle Hidden
Write-Host "[BrexCode] Launched Code OSS IDE on $TargetWorkspace"

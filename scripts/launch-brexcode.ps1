param(
  [string]$Workspace = ".",
  [switch]$Ide
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$TargetWorkspace = Resolve-Path $Workspace
$ToolsDir = Join-Path $env:LOCALAPPDATA "BrexCodeTools"
$env:PATH = "$ToolsDir\bun-windows-x64;$ToolsDir\jq;C:\Program Files\Git\usr\bin;$env:PATH"

$env:BREXCODE_ENGINE_URL = "http://127.0.0.1:4389"
$packagedAgentsExe = Join-Path $RepoRoot "upstream\rscode\native\target\BrexCode-win32-x64\brexcode-agents.exe"
$devAgentsExe = Join-Path $RepoRoot "target\release\brexcode-agents.exe"
$packagedIdeExe = Join-Path $RepoRoot "upstream\rscode\native\target\BrexCode-win32-x64\brexcode.exe"
$devIdeExe = Join-Path $RepoRoot "upstream\rscode\native\target\release\rscode.exe"

if (-not $Ide) {
  if (Test-Path $packagedAgentsExe) {
    Start-Process -FilePath $packagedAgentsExe -ArgumentList "`"$TargetWorkspace`""
    Write-Host "[BrexCode] Launched packaged BrexCode Agents on $TargetWorkspace"
    exit 0
  } elseif (Test-Path $devAgentsExe) {
    Start-Process -FilePath $devAgentsExe -ArgumentList "`"$TargetWorkspace`""
    Write-Host "[BrexCode] Launched BrexCode Agents on $TargetWorkspace"
    exit 0
  }
}

$env:BREXCODE_IDE_MODE = "1"
if (Test-Path $packagedIdeExe) {
  Start-Process -FilePath $packagedIdeExe -ArgumentList "`"$TargetWorkspace`""
  Write-Host "[BrexCode] Launched packaged BrexCode IDE on $TargetWorkspace"
} elseif (Test-Path $devIdeExe) {
  $env:VSCODE_SRC = Join-Path $RepoRoot "upstream\rscode\upstream"
  Start-Process -FilePath $devIdeExe -ArgumentList "`"$TargetWorkspace`"" -WorkingDirectory (Join-Path $RepoRoot "upstream\rscode")
  Write-Host "[BrexCode] Launched native dev BrexCode IDE on $TargetWorkspace"
} else {
  throw "Native BrexCode binary is not built yet. Run .\scripts\build-win-exe.ps1 first."
}

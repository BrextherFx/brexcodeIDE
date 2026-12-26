param(
  [string]$Workspace = "."
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$TargetWorkspace = Resolve-Path $Workspace
$ToolsDir = Join-Path $env:LOCALAPPDATA "BrexCodeTools"
$env:PATH = "$ToolsDir\bun-windows-x64;$ToolsDir\jq;C:\Program Files\Git\usr\bin;$env:PATH"

$env:BREXCODE_ENGINE_URL = "http://127.0.0.1:4389"
$packagedExe = Join-Path $RepoRoot "upstream\rscode\native\target\BrexCode-win32-x64\brexcode.exe"
$devExe = Join-Path $RepoRoot "upstream\rscode\native\target\release\rscode.exe"

if (Test-Path $packagedExe) {
  Start-Process -FilePath $packagedExe -ArgumentList "`"$TargetWorkspace`""
  Write-Host "[BrexCode] Launched packaged native BrexCode on $TargetWorkspace"
} elseif (Test-Path $devExe) {
  $env:VSCODE_SRC = Join-Path $RepoRoot "upstream\rscode\upstream"
  Start-Process -FilePath $devExe -ArgumentList "`"$TargetWorkspace`"" -WorkingDirectory (Join-Path $RepoRoot "upstream\rscode")
  Write-Host "[BrexCode] Launched native dev BrexCode on $TargetWorkspace"
} else {
  throw "Native BrexCode binary is not built yet. Run .\scripts\build-win-exe.ps1 first."
}

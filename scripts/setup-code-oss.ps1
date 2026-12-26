param(
  [string]$UpstreamRepo = "https://github.com/microsoft/vscode.git",
  [string]$Tag = "1.100.0"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$TargetDir = Join-Path $RepoRoot "upstream\code-oss"

if (!(Test-Path $TargetDir)) {
  Write-Host "[BrexCode] Cloning Code OSS tag $Tag into $TargetDir..."
  git clone --depth 1 --branch $Tag $UpstreamRepo $TargetDir
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to clone upstream Code OSS repository."
  }
} else {
  Write-Host "[BrexCode] upstream/code-oss already exists at $TargetDir"
}

Write-Host "[BrexCode] Building BrexCode UI and extension..."
pnpm --dir $RepoRoot build

Write-Host "[BrexCode] Applying BrexCode branding and linking built-in extension..."
node (Join-Path $RepoRoot "scripts\apply-branding.mjs")

Write-Host ""
Write-Host "Next steps to compile and run branded Code OSS on Windows:"
Write-Host "  1. Check upstream/code-oss/.nvmrc and ensure matching Node.js version"
Write-Host "  2. cd upstream\code-oss; npm ci; npm run compile"
Write-Host "  3. .\scripts\code.bat"

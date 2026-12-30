param(
  [string]$RscodeRepo = "https://github.com/rokartur/rscode.git",
  [string]$RscodeRef = "main",
  [string]$VscodeTag = "1.151.0"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$RscodeDir = Join-Path $RepoRoot "upstream\rscode"
$VscodeDir = Join-Path $RscodeDir "upstream"
$ToolsDir = Join-Path $env:LOCALAPPDATA "BrexCodeTools"

function Ensure-ToolPath {
  New-Item -ItemType Directory -Force -Path $ToolsDir | Out-Null
  $bunDir = Join-Path $ToolsDir "bun-windows-x64"
  $zigDir = Join-Path $ToolsDir "zig-x86_64-windows-0.17.1"
  $jqDir = Join-Path $ToolsDir "jq"

  if (!(Test-Path (Join-Path $bunDir "bun.exe"))) {
    Write-Host "[BrexCode] Installing Bun 1.4.5 into $bunDir..."
    $bunZip = Join-Path $ToolsDir "bun-1.4.5.zip"
    Invoke-WebRequest -Uri "https://github.com/oven-sh/bun/releases/download/bun-v1.4.5/bun-windows-x64.zip" -OutFile $bunZip
    Expand-Archive -Path $bunZip -DestinationPath $ToolsDir -Force
    Remove-Item $bunZip -Force
  }

  if (!(Test-Path (Join-Path $zigDir "zig.exe"))) {
    Write-Host "[BrexCode] Installing Zig 0.17.1 into $zigDir..."
    $zigZip = Join-Path $ToolsDir "zig-0.17.1.zip"
    Invoke-WebRequest -Uri "https://ziglang.org/download/0.17.1/zig-x86_64-windows-0.17.1.zip" -OutFile $zigZip
    $actual = (Get-FileHash $zigZip -Algorithm SHA256).Hash.ToLowerInvariant()
    $expected = "b03f477a1943673e02aca0f570e8030dffd536ce1f45cbc4d3326ec31159562e"
    if ($actual -ne $expected) { throw "Zig 0.17.1 SHA-256 mismatch: $actual != $expected" }
    Expand-Archive -Path $zigZip -DestinationPath $ToolsDir -Force
    Remove-Item $zigZip -Force
  }

  if (!(Test-Path (Join-Path $jqDir "jq.exe"))) {
    New-Item -ItemType Directory -Force -Path $jqDir | Out-Null
    Write-Host "[BrexCode] Installing jq 1.7.1 into $jqDir..."
    Invoke-WebRequest -Uri "https://github.com/jqlang/jq/releases/download/jq-1.7.1/jq-windows-amd64.exe" -OutFile (Join-Path $jqDir "jq.exe")
    $actual = (Get-FileHash (Join-Path $jqDir "jq.exe") -Algorithm SHA256).Hash.ToLowerInvariant()
    $expected = "7451fbbf37feffb9bf262bd97c54f0da558c63f0748e64152dd87b0a07b6d6ab"
    if ($actual -ne $expected) { throw "jq 1.7.1 SHA-256 mismatch: $actual != $expected" }
  }

  $env:PATH = "$bunDir;$zigDir;$jqDir;C:\Program Files\Git\usr\bin;C:\Program Files\7-Zip;$env:LOCALAPPDATA\Programs\Inno Setup 6;$env:PATH"
}

Ensure-ToolPath

if (!(Test-Path (Join-Path $RscodeDir "native\Cargo.toml"))) {
  Write-Host "[BrexCode] Cloning rscode ($RscodeRef) into $RscodeDir..."
  git clone --depth 1 --branch $RscodeRef -c core.autocrlf=false -c core.eol=lf -c core.longpaths=true $RscodeRepo $RscodeDir
  if ($LASTEXITCODE -ne 0) { throw "Failed to clone rscode." }
} else {
  Write-Host "[BrexCode] upstream/rscode already present."
}

if (!(Test-Path (Join-Path $VscodeDir "package.json"))) {
  Write-Host "[BrexCode] Cloning VS Code $VscodeTag into $VscodeDir..."
  git clone --depth 1 --branch $VscodeTag -c core.autocrlf=false -c core.eol=lf -c core.longpaths=true https://github.com/microsoft/vscode.git $VscodeDir
  if ($LASTEXITCODE -ne 0) { throw "Failed to clone microsoft/vscode $VscodeTag." }
}

Push-Location $VscodeDir
try {
  Write-Host "[BrexCode] Installing VS Code $VscodeTag dependencies..."
  pnpm install --ignore-scripts --network-concurrency 4
  if ($LASTEXITCODE -ne 0) { throw "pnpm install in upstream/rscode/upstream failed." }
  Push-Location "build"
  try {
    pnpm install --network-concurrency 4
    if ($LASTEXITCODE -ne 0) { throw "pnpm install in upstream/rscode/upstream/build failed." }
  } finally {
    Pop-Location
  }
  $env:VSCODE_SKIP_NODE_VERSION_CHECK = "1"
  $env:NODE_OPTIONS = "--max-old-space-size=8192"
  pnpm run gulp compile-extensions
  if ($LASTEXITCODE -ne 0) { throw "gulp compile-extensions failed." }
  pnpm run gulp compile-extension-media
  if ($LASTEXITCODE -ne 0) { throw "gulp compile-extension-media failed." }

  $spdDir = Get-ChildItem "node_modules\.pnpm\@vscode+spdlog*" -Directory -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
  $vsDevCmd = "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\Common7\Tools\VsDevCmd.bat"
  if ($spdDir -and (Test-Path $vsDevCmd)) {
    $spdPkg = Join-Path $spdDir "node_modules\@vscode\spdlog"
    if (!(Test-Path (Join-Path $spdPkg "build\Release\spdlog.node"))) {
      Write-Host "[BrexCode] Building @vscode/spdlog native binding..."
      Push-Location $spdPkg
      try {
        cmd /c "call `"$vsDevCmd`" -arch=amd64 -host_arch=amd64 && npx -y node-gyp@13.2.0 configure && msbuild build/binding.sln /p:Configuration=Release /p:Platform=x64 /p:SpectreMitigation=false /clp:Verbosity=minimal /nologo"
      } finally {
        Pop-Location
      }
    }
  }
} finally {
  Pop-Location
}

Write-Host "[BrexCode] Building BrexCode Rust core, UI, and extension..."
Push-Location $RepoRoot
try {
  cargo build --bin brexcode-core --bin brexcode-agents --release
  if ($LASTEXITCODE -ne 0) { throw "cargo build brexcode-core/brexcode-agents failed." }
  pnpm build
  if ($LASTEXITCODE -ne 0) { throw "pnpm build failed." }
  node (Join-Path $RepoRoot "apps\brexcode-extension\scripts\sync-assets.mjs")
  if ($LASTEXITCODE -ne 0) { throw "sync-assets failed." }
  node (Join-Path $RepoRoot "scripts\apply-branding.mjs")
  if ($LASTEXITCODE -ne 0) { throw "apply-branding failed." }
} finally {
  Pop-Location
}

Push-Location $RscodeDir
try {
  $zigCacheWin = Join-Path $env:LOCALAPPDATA "zig"
  $zigCachePosix = "/" + $zigCacheWin.Substring(0,1).ToLowerInvariant() + $zigCacheWin.Substring(2).Replace('\', '/')
  $prevZigCache = $env:ZIG_GLOBAL_CACHE_DIR
  $env:ZIG_GLOBAL_CACHE_DIR = $zigCachePosix
  & "C:\Program Files\Git\usr\bin\bash.exe" port/tools/build/fetch-ghostty-zig-packages
  $env:ZIG_GLOBAL_CACHE_DIR = $prevZigCache
  if ($LASTEXITCODE -ne 0) { throw "fetch-ghostty-zig-packages failed." }

  & "C:\Program Files\Git\usr\bin\bash.exe" port/tools/build/fetch-builtin-extensions
  if ($LASTEXITCODE -ne 0) { throw "fetch-builtin-extensions failed." }
  bun port/tools/build/build-exthost
  if ($LASTEXITCODE -ne 0) { throw "build-exthost failed." }
} finally {
  Pop-Location
}

Write-Host "[BrexCode] rscode + BrexCode AI foundation ready. Run .\scripts\build-win-exe.ps1 next."

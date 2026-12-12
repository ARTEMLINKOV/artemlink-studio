$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

Write-Host '==============================================' -ForegroundColor Cyan
Write-Host ' ARTEMLINK STUDIO - Windows x64 build' -ForegroundColor Cyan
Write-Host '==============================================' -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'Node.js 26 LTS is required. Install it from https://nodejs.org/ and restart PowerShell.'
}

$nodeVersion = node -p 'process.versions.node'
$nodeMajor = [int]($nodeVersion.Split('.')[0])
if ($nodeMajor -ne 26) {
    throw "Node.js 26.x is required. Current version: $(node --version)"
}

Write-Host '[1/3] Installing project dependencies...' -ForegroundColor Yellow
npm install --no-audit --no-fund --foreground-scripts
if ($LASTEXITCODE -ne 0) {
    throw "npm install failed with exit code $LASTEXITCODE"
}

Write-Host '[2/3] Building ARTEMLINK STUDIO...' -ForegroundColor Yellow
npm run desktop:dist
if ($LASTEXITCODE -ne 0) {
    throw "Desktop build failed with exit code $LASTEXITCODE"
}

Write-Host '[3/3] Build complete.' -ForegroundColor Green
$distPath = Join-Path $PSScriptRoot 'dist'
$installer = Get-ChildItem -Path $distPath -Filter '*.exe' -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'Setup' } |
    Select-Object -First 1

if (-not $installer) {
    Write-Warning 'Build finished, but Setup.exe was not found in dist. Check electron-builder output.'
} else {
    Write-Host "Installer: $($installer.FullName)" -ForegroundColor Green
}

Read-Host 'Press Enter to close'

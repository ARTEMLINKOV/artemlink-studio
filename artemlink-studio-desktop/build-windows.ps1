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

Write-Host '[1/4] Installing locked project dependencies...' -ForegroundColor Yellow
if (-not (Test-Path (Join-Path $PSScriptRoot 'package-lock.json'))) {
    throw 'package-lock.json is missing. Restore the tracked lockfile before building.'
}
npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) {
    throw "npm ci failed with exit code $LASTEXITCODE"
}

Write-Host '[2/4] Auditing dependency vulnerabilities...' -ForegroundColor Yellow
npm audit --audit-level=moderate
if ($LASTEXITCODE -ne 0) {
    throw "Dependency audit failed with exit code $LASTEXITCODE"
}

Write-Host '[3/4] Building ARTEMLINK STUDIO...' -ForegroundColor Yellow
npm run desktop:dist
if ($LASTEXITCODE -ne 0) {
    throw "Desktop build failed with exit code $LASTEXITCODE"
}

Write-Host '[4/4] Build complete.' -ForegroundColor Green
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

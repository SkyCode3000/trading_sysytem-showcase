# TradingView Parity Tests Runner
# Запуск всех тестов для проверки 1:1 совместимости с TradingView

param(
    [switch]$Verbose
)

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = (Get-Item $ScriptDir).Parent.Parent.FullName
$FixturesDir = Join-Path $ScriptDir "fixtures"

Write-Host "=== TradingView Parity Tests ===" -ForegroundColor Cyan
Write-Host "Fixtures: $FixturesDir" -ForegroundColor Gray
Write-Host ""

# Set environment variable for test
$env:TV_FIXTURES_DIR = $FixturesDir
if (-not $env:TV_STRICT) {
    $env:TV_STRICT = "1"
}

# Run the Rust test
Write-Host "Running pine-runtime tests..." -ForegroundColor Yellow
Push-Location (Join-Path $ProjectRoot "backend")

try {
    # Run cargo test and capture output
    $tempFile = [System.IO.Path]::GetTempFileName()
    & cargo test tradingview_fixtures_match --package pine-runtime -- --nocapture 2>&1 | Tee-Object -FilePath $tempFile
    $exitCode = $LASTEXITCODE
    $output = Get-Content $tempFile -Raw
    Remove-Item $tempFile -ErrorAction SilentlyContinue
    
    # Summary
    Write-Host ""
    Write-Host "=== Summary ===" -ForegroundColor Cyan
    
    $exactOk = ([regex]::Matches($output, '\[EXACT\].*?trades OK')).Count
    $exactMismatch = ([regex]::Matches($output, '\[EXACT\].*?MISMATCH')).Count / 2
    
    Write-Host "EXACT passed: $exactOk" -ForegroundColor Green
    if ($exactMismatch -gt 0) {
        Write-Host "EXACT with mismatches: $exactMismatch" -ForegroundColor Yellow
    }
    
    if ($exitCode -eq 0) {
        Write-Host "Overall: PASSED" -ForegroundColor Green
    } else {
        Write-Host "Overall: FAILED" -ForegroundColor Red
    }
    
    exit $exitCode
} finally {
    Pop-Location
}

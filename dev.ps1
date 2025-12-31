# Pine Terminal - Development Script (Windows PowerShell)
# Usage: .\dev.ps1 [command]
# Commands: install, build, run, all (default)

param(
    [string]$Command = "all"
)

$ErrorActionPreference = "Stop"
$ROOT_DIR = $PSScriptRoot

function Write-Header {
    param([string]$Text)
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host " $Text" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Cyan
}

function Check-Command {
    param([string]$Name)
    return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

function Install-Dependencies {
    Write-Header "Checking Dependencies"
    
    # Check Rust
    if (-not (Check-Command "cargo")) {
        Write-Host "Installing Rust..." -ForegroundColor Yellow
        Invoke-WebRequest -Uri "https://win.rustup.rs" -OutFile "$env:TEMP\rustup-init.exe"
        & "$env:TEMP\rustup-init.exe" -y
        $env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
    }
    Write-Host "Rust: $(rustc --version)" -ForegroundColor Green
    
    # Check Node.js
    if (-not (Check-Command "node")) {
        Write-Host "Node.js not found. Please install from https://nodejs.org/" -ForegroundColor Red
        exit 1
    }
    Write-Host "Node: $(node --version)" -ForegroundColor Green
    
    # Check pnpm (or npm)
    $PackageManager = "npm"
    if (Check-Command "pnpm") {
        $PackageManager = "pnpm"
    }
    Write-Host "Package Manager: $PackageManager" -ForegroundColor Green
    
    # Install frontend dependencies
    Write-Header "Installing Frontend Dependencies"
    Push-Location "$ROOT_DIR\frontend"
    if (-not (Test-Path "node_modules")) {
        & $PackageManager install
    } else {
        Write-Host "node_modules exists, skipping install" -ForegroundColor Gray
    }
    Pop-Location
    
    Write-Host "Dependencies OK!" -ForegroundColor Green
}

function Build-Project {
    Write-Header "Building Backend (Release)"
    Push-Location "$ROOT_DIR\backend"
    cargo build --release
    Pop-Location
    
    Write-Header "Building Frontend"
    Push-Location "$ROOT_DIR\frontend"
    $PackageManager = if (Check-Command "pnpm") { "pnpm" } else { "npm" }
    & $PackageManager run build
    Pop-Location
    
    Write-Host "Build Complete!" -ForegroundColor Green
}

function Run-Dev {
    Write-Header "Starting Development Servers"
    
    # Start backend in background
    $backendJob = Start-Job -ScriptBlock {
        Set-Location $using:ROOT_DIR\backend
        cargo run --release
    }
    Write-Host "Backend starting on http://localhost:3001" -ForegroundColor Yellow
    
    # Wait for backend to start
    Start-Sleep -Seconds 3
    
    # Start frontend
    Write-Host "Frontend starting on http://localhost:5173" -ForegroundColor Yellow
    Push-Location "$ROOT_DIR\frontend"
    $PackageManager = if (Get-Command "pnpm" -ErrorAction SilentlyContinue) { "pnpm" } else { "npm" }
    
    try {
        & $PackageManager run dev
    }
    finally {
        # Cleanup backend job on exit
        Write-Host "`nStopping backend..." -ForegroundColor Yellow
        Stop-Job $backendJob -ErrorAction SilentlyContinue
        Remove-Job $backendJob -ErrorAction SilentlyContinue
    }
    Pop-Location
}

function Run-All {
    Install-Dependencies
    Build-Project
    Run-Dev
}

# Main
switch ($Command.ToLower()) {
    "install" { Install-Dependencies }
    "build"   { Build-Project }
    "run"     { Run-Dev }
    "all"     { Run-All }
    default {
        Write-Host "Pine Terminal Dev Script" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Usage: .\dev.ps1 [command]"
        Write-Host ""
        Write-Host "Commands:"
        Write-Host "  install  - Install dependencies only"
        Write-Host "  build    - Build backend and frontend"
        Write-Host "  run      - Start dev servers"
        Write-Host "  all      - Install, build, and run (default)"
    }
}

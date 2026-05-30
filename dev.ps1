# Strategy Lab - Development Script (Windows PowerShell)
# Usage: .\dev.ps1 [command]
# Commands: install, build, run, all (default)

param(
    [string]$Command = "all"
)

$ErrorActionPreference = "Stop"
$ROOT_DIR = $PSScriptRoot

# Configuration
$PG_VERSION = "16"
$REDIS_VERSION = "latest"
$NODE_VERSION = "20"

function Write-Header {
    param([string]$Text)
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host " $Text" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Cyan
}

function Write-Step {
    param([string]$Text)
    Write-Host "  -> $Text" -ForegroundColor Gray
}

function Import-LocalEnvFile {
    param([string]$Path)

    if (-not (Test-Path -LiteralPath $Path)) {
        return
    }

    Get-Content -LiteralPath $Path | ForEach-Object {
        $line = $_.Trim()
        if (-not $line -or $line.StartsWith("#")) {
            return
        }
        if ($line.StartsWith("export ")) {
            $line = $line.Substring(7).Trim()
        }

        $separator = $line.IndexOf("=")
        if ($separator -le 0) {
            return
        }

        $key = $line.Substring(0, $separator).Trim()
        if ($key -notmatch '^[A-Za-z_][A-Za-z0-9_]*$') {
            return
        }

        $value = $line.Substring($separator + 1).Trim()
        if (
            ($value.StartsWith('"') -and $value.EndsWith('"')) -or
            ($value.StartsWith("'") -and $value.EndsWith("'"))
        ) {
            $value = $value.Substring(1, $value.Length - 2)
        }

        if (-not [Environment]::GetEnvironmentVariable($key, "Process")) {
            [Environment]::SetEnvironmentVariable($key, $value, "Process")
        }
    }

    Write-Step "Loaded local env from $Path"
}

function Check-Command {
    param([string]$Name)
    return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

function Check-Admin {
    $currentPrincipal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    return $currentPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-PackageManager {
    if (Check-Command "winget") { return "winget" }
    if (Check-Command "choco") { return "choco" }
    if (Check-Command "scoop") { return "scoop" }
    return $null
}

function Install-WithPackageManager {
    param(
        [string]$WingetId,
        [string]$ChocoName,
        [string]$ScoopName,
        [string]$DisplayName
    )
    
    $pm = Get-PackageManager
    if (-not $pm) {
        Write-Host "No package manager found." -ForegroundColor Yellow
        Write-Host "Please install one of the following:" -ForegroundColor Yellow
        Write-Host "  - winget: https://aka.ms/getwinget (recommended, comes with Windows 11)" -ForegroundColor Gray
        Write-Host "  - choco:  Set-ExecutionPolicy Bypass -Scope Process -Force; [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor 3072; iex ((New-Object System.Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1'))" -ForegroundColor Gray
        Write-Host "  - scoop:  irm get.scoop.sh | iex" -ForegroundColor Gray
        return $false
    }
    
    Write-Step "Installing $DisplayName via $pm..."
    
    try {
        switch ($pm) {
            "winget" {
                & winget install --id $WingetId --accept-source-agreements --accept-package-agreements -e --silent
            }
            "choco" {
                & choco install $ChocoName -y
            }
            "scoop" {
                & scoop install $ScoopName
            }
        }
    } catch {
        Write-Host "Installation command failed: $_" -ForegroundColor Yellow
    }
    
    # Refresh PATH
    $env:PATH = [System.Environment]::GetEnvironmentVariable("PATH", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("PATH", "User")
    return $true
}

function Enable-LocalInlinePineRuntime {
    if (-not $env:PINE_ALLOW_INLINE_REALTIME) {
        $env:PINE_ALLOW_INLINE_REALTIME = "1"
    }
    if (-not $env:PINE_ALLOW_INLINE_BOTS) {
        $env:PINE_ALLOW_INLINE_BOTS = "1"
    }
    $env:PINE_BOT_ISOLATE = "0"
    Write-Step "Local realtime/bot Pine execution enabled for trusted development"
}

function Install-PostgreSQL {
    Write-Header "Checking PostgreSQL"
    
    # Check common PostgreSQL paths first
    $pgPaths = @(
        "C:\Program Files\PostgreSQL\$PG_VERSION\bin",
        "C:\Program Files\PostgreSQL\17\bin",
        "C:\Program Files\PostgreSQL\16\bin",
        "C:\Program Files\PostgreSQL\15\bin",
        "C:\Program Files\PostgreSQL\14\bin"
    )
    foreach ($pgPath in $pgPaths) {
        if (Test-Path "$pgPath\psql.exe") {
            $env:PATH = "$pgPath;$env:PATH"
            break
        }
    }
    
    if (Check-Command "psql") {
        $version = (psql --version 2>$null) -replace 'psql \(PostgreSQL\) ', ''
        Write-Host "PostgreSQL: $version" -ForegroundColor Green
        return $true
    }
    
    Write-Host "PostgreSQL not found. Installing..." -ForegroundColor Yellow
    
    # Try package manager first
    $pm = Get-PackageManager
    if ($pm) {
        $installed = Install-WithPackageManager `
            -WingetId "PostgreSQL.PostgreSQL" `
            -ChocoName "postgresql$PG_VERSION" `
            -ScoopName "postgresql" `
            -DisplayName "PostgreSQL $PG_VERSION"
        
        if ($installed) {
            # Refresh PATH and check again
            foreach ($pgPath in $pgPaths) {
                if (Test-Path "$pgPath\psql.exe") {
                    $env:PATH = "$pgPath;$env:PATH"
                    break
                }
            }
            if (Check-Command "psql") {
                Write-Host "PostgreSQL installed successfully!" -ForegroundColor Green
                return $true
            }
        }
    }
    
    # Direct download installation
    Write-Host "Downloading PostgreSQL installer directly..." -ForegroundColor Yellow
    
    $installerUrl = "https://get.enterprisedb.com/postgresql/postgresql-$PG_VERSION.4-1-windows-x64.exe"
    $installerPath = "$env:TEMP\postgresql-installer.exe"
    $pgPassword = "postgres"
    
    try {
        Write-Step "Downloading from EDB..."
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        
        $webClient = New-Object System.Net.WebClient
        $webClient.DownloadFile($installerUrl, $installerPath)
        
        if (-not (Test-Path $installerPath)) {
            throw "Download failed"
        }
        
        Write-Step "Running installer (this may take a few minutes)..."
        Write-Host "    Default password will be: $pgPassword" -ForegroundColor Gray
        
        # Silent install with default options
        $args = @(
            "--mode", "unattended",
            "--unattendedmodeui", "minimal",
            "--superpassword", $pgPassword,
            "--servicename", "postgresql-$PG_VERSION",
            "--servicepassword", $pgPassword,
            "--serverport", "5432"
        )
        
        $process = Start-Process -FilePath $installerPath -ArgumentList $args -Wait -PassThru
        
        if ($process.ExitCode -eq 0) {
            # Add to PATH
            $newPgPath = "C:\Program Files\PostgreSQL\$PG_VERSION\bin"
            if (Test-Path $newPgPath) {
                $env:PATH = "$newPgPath;$env:PATH"
                # Also add to user PATH permanently
                $userPath = [Environment]::GetEnvironmentVariable("PATH", "User")
                if ($userPath -notlike "*$newPgPath*") {
                    [Environment]::SetEnvironmentVariable("PATH", "$newPgPath;$userPath", "User")
                }
            }
            
            Write-Host "PostgreSQL $PG_VERSION installed successfully!" -ForegroundColor Green
            Write-Host "    Username: postgres" -ForegroundColor Gray
            Write-Host "    Password: $pgPassword" -ForegroundColor Gray
            return $true
        } else {
            Write-Host "Installer exited with code: $($process.ExitCode)" -ForegroundColor Red
        }
    } catch {
        Write-Host "Direct installation failed: $_" -ForegroundColor Red
    } finally {
        if (Test-Path $installerPath) {
            Remove-Item $installerPath -Force -ErrorAction SilentlyContinue
        }
    }
    
    Write-Host "Please install PostgreSQL manually from https://www.postgresql.org/download/windows/" -ForegroundColor Red
    return $false
}

function Install-Redis {
    Write-Header "Checking Redis"
    
    if (Check-Command "redis-cli") {
        $version = (redis-cli --version 2>$null) -replace 'redis-cli ', ''
        Write-Host "Redis: $version" -ForegroundColor Green
        return $true
    }
    
    Write-Host "Redis not found. Installing..." -ForegroundColor Yellow
    
    $installed = Install-WithPackageManager `
        -WingetId "Redis.Redis" `
        -ChocoName "redis-64" `
        -ScoopName "redis" `
        -DisplayName "Redis"
    
    if (-not $installed) {
        Write-Host "Redis not installed. It's optional - app will use in-memory cache." -ForegroundColor Yellow
        return $true
    }
    
    if (Check-Command "redis-cli") {
        Write-Host "Redis installed successfully!" -ForegroundColor Green
    } else {
        Write-Host "Redis installed but not in PATH. Please restart terminal." -ForegroundColor Yellow
    }
    return $true
}

function Install-Rust {
    Write-Header "Checking Rust"
    
    if (Check-Command "cargo") {
        Write-Host "Rust: $(rustc --version)" -ForegroundColor Green
        return $true
    }
    
    Write-Host "Rust not found. Installing..." -ForegroundColor Yellow
    Write-Step "Downloading rustup-init.exe..."
    
    $rustupPath = "$env:TEMP\rustup-init.exe"
    Invoke-WebRequest -Uri "https://win.rustup.rs" -OutFile $rustupPath
    
    Write-Step "Running rustup installer..."
    & $rustupPath -y --default-toolchain stable
    
    $env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
    
    if (Check-Command "cargo") {
        Write-Host "Rust installed: $(rustc --version)" -ForegroundColor Green
        return $true
    }
    
    Write-Host "Rust installation failed. Please install manually from https://rustup.rs" -ForegroundColor Red
    return $false
}

function Install-NodeJS {
    Write-Header "Checking Node.js"
    
    if (Check-Command "node") {
        $version = (node --version)
        Write-Host "Node.js: $version" -ForegroundColor Green
        return $true
    }
    
    Write-Host "Node.js not found. Installing..." -ForegroundColor Yellow
    
    $installed = Install-WithPackageManager `
        -WingetId "OpenJS.NodeJS.LTS" `
        -ChocoName "nodejs-lts" `
        -ScoopName "nodejs-lts" `
        -DisplayName "Node.js LTS"
    
    if (-not $installed) {
        Write-Host "Please install Node.js manually from https://nodejs.org/" -ForegroundColor Red
        return $false
    }
    
    if (Check-Command "node") {
        Write-Host "Node.js installed: $(node --version)" -ForegroundColor Green
        return $true
    }
    
    Write-Host "Node.js installed but not in PATH. Please restart terminal." -ForegroundColor Yellow
    return $true
}

function Install-Pnpm {
    if (Check-Command "pnpm") {
        Write-Host "pnpm: $(pnpm --version)" -ForegroundColor Green
        return "pnpm"
    }
    
    Write-Step "Installing pnpm..."
    npm install -g pnpm 2>$null
    
    if (Check-Command "pnpm") {
        Write-Host "pnpm installed: $(pnpm --version)" -ForegroundColor Green
        return "pnpm"
    }
    
    Write-Host "Using npm as fallback" -ForegroundColor Yellow
    return "npm"
}

function Initialize-Database {
    Write-Header "Initializing Database"
    
    if (-not (Check-Command "psql")) {
        Write-Host "psql not found, skipping database init" -ForegroundColor Yellow
        return
    }
    
    # Set password via environment variable to avoid interactive prompt
    $env:PGPASSWORD = "postgres"
    
    # Check if database exists
    $dbExists = $false
    try {
        $result = psql -U postgres -h localhost -lqt 2>$null | Select-String "pine"
        $dbExists = $null -ne $result
    } catch {}
    
    if ($dbExists) {
        Write-Host "Database 'pine' already exists" -ForegroundColor Green
        return
    }
    
    Write-Step "Creating database 'pine'..."
    try {
        psql -U postgres -h localhost -c "CREATE DATABASE pine;" 2>$null
        if ($LASTEXITCODE -eq 0) {
            Write-Host "Database created!" -ForegroundColor Green
        } else {
            throw "psql failed"
        }
    } catch {
        Write-Host "Could not create database. Please create manually:" -ForegroundColor Yellow
        Write-Host "  set PGPASSWORD=postgres" -ForegroundColor Gray
        Write-Host "  psql -U postgres -h localhost -c 'CREATE DATABASE pine;'" -ForegroundColor Gray
    }
}

function Install-Dependencies {
    Write-Header "Strategy Lab - Dependency Installer"
    Write-Host "Platform: Windows" -ForegroundColor Gray
    Write-Host ""
    
    # Core dependencies
    $rustOk = Install-Rust
    $nodeOk = Install-NodeJS
    $pgOk = Install-PostgreSQL
    Install-Redis  # Optional
    
    if (-not $rustOk -or -not $nodeOk) {
        Write-Host ""
        Write-Host "Some required dependencies failed to install." -ForegroundColor Red
        Write-Host "Please install them manually and run this script again." -ForegroundColor Yellow
        exit 1
    }
    
    # Package manager
    Write-Header "Setting up Package Manager"
    $script:PackageManager = Install-Pnpm
    
    # Frontend dependencies
    Write-Header "Installing Frontend Dependencies"
    Push-Location "$ROOT_DIR\frontend"
    if (-not (Test-Path "node_modules")) {
        & $script:PackageManager install
    } else {
        Write-Host "node_modules exists, skipping install" -ForegroundColor Gray
    }
    Pop-Location
    
    # Database
    if ($pgOk) {
        Initialize-Database
    }
    
    Write-Header "Installation Complete!"
    Write-Host "All dependencies installed successfully." -ForegroundColor Green
    Write-Host ""
    Write-Host "Next steps:" -ForegroundColor Cyan
    Write-Host "  1. Set DATABASE_URL in .env (e.g., postgres://postgres:password@localhost/pine)"
    Write-Host "  2. Run: .\dev.ps1 run"
    Write-Host ""
}

function Build-Project {
    Write-Header "Building Backend (Debug)"
    Push-Location "$ROOT_DIR\backend"
    cargo build -p pine-api --bin pine-api --bin pine-tv-collector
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
    Import-LocalEnvFile "$ROOT_DIR\.env.local"
    Enable-LocalInlinePineRuntime
    
    # Start backend in background
    $backendJob = Start-Job -ScriptBlock {
        param($RootDir, $AllowRealtime, $AllowBots, $BootstrapToken, $BootstrapEmail)
        $env:PINE_ALLOW_INLINE_REALTIME = $AllowRealtime
        $env:PINE_ALLOW_INLINE_BOTS = $AllowBots
        $env:PINE_BOT_ISOLATE = "0"
        if ($BootstrapToken) {
            $env:PINE_BOOTSTRAP_ADMIN_TOKEN = $BootstrapToken
        }
        if ($BootstrapEmail) {
            $env:PINE_BOOTSTRAP_ADMIN_EMAIL = $BootstrapEmail
        }
        Set-Location "$RootDir\backend"
        cargo run -p pine-api --bin pine-api
    } -ArgumentList $ROOT_DIR, $env:PINE_ALLOW_INLINE_REALTIME, $env:PINE_ALLOW_INLINE_BOTS, $env:PINE_BOOTSTRAP_ADMIN_TOKEN, $env:PINE_BOOTSTRAP_ADMIN_EMAIL
    Write-Host "Backend starting on http://localhost:508" -ForegroundColor Yellow
    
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
        Write-Host "Strategy Lab Dev Script" -ForegroundColor Cyan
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

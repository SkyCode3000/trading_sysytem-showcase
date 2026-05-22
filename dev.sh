#!/bin/bash
# Strategy Lab - Development Script (Linux/macOS)
# Usage: ./dev.sh [command]
# Commands: install, build, run, all (default)

set -e

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMMAND="${1:-all}"

# Configuration
PG_VERSION="16"
NODE_VERSION="20"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
GRAY='\033[0;90m'
NC='\033[0m'

header() {
    echo ""
    echo -e "${CYAN}========================================"
    echo -e " $1"
    echo -e "========================================${NC}"
}

step() {
    echo -e "${GRAY}  -> $1${NC}"
}

check_command() {
    command -v "$1" &> /dev/null
}

detect_os() {
    if [[ "$OSTYPE" == "darwin"* ]]; then
        echo "macos"
    elif [[ -f /etc/debian_version ]]; then
        echo "debian"
    elif [[ -f /etc/redhat-release ]]; then
        echo "redhat"
    elif [[ -f /etc/arch-release ]]; then
        echo "arch"
    else
        echo "unknown"
    fi
}

get_package_manager() {
    local os=$(detect_os)
    case $os in
        macos)  echo "brew" ;;
        debian) echo "apt" ;;
        redhat) echo "dnf" ;;
        arch)   echo "pacman" ;;
        *)      echo "unknown" ;;
    esac
}

install_with_pm() {
    local package=$1
    local pm=$(get_package_manager)
    
    case $pm in
        brew)   brew install "$package" ;;
        apt)    sudo apt-get install -y "$package" ;;
        dnf)    sudo dnf install -y "$package" ;;
        pacman) sudo pacman -S --noconfirm "$package" ;;
        *)      return 1 ;;
    esac
}

install_build_essentials() {
    header "Checking Build Tools"
    
    local os=$(detect_os)
    
    if check_command gcc && check_command pkg-config; then
        echo -e "${GREEN}Build tools: OK${NC}"
        return 0
    fi
    
    echo -e "${YELLOW}Installing build essentials...${NC}"
    
    case $os in
        macos)
            xcode-select --install 2>/dev/null || true
            if ! check_command brew; then
                step "Installing Homebrew..."
                /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
                eval "$(/opt/homebrew/bin/brew shellenv)" 2>/dev/null || eval "$(/usr/local/bin/brew shellenv)" 2>/dev/null
            fi
            brew install pkg-config openssl
            ;;
        debian)
            sudo apt-get update
            sudo apt-get install -y build-essential pkg-config libssl-dev curl
            ;;
        redhat)
            sudo dnf groupinstall -y "Development Tools"
            sudo dnf install -y pkg-config openssl-devel
            ;;
        arch)
            sudo pacman -Syu --noconfirm base-devel openssl pkg-config
            ;;
    esac
    
    echo -e "${GREEN}Build tools installed${NC}"
}

enable_local_inline_pine_runtime() {
    if [[ -z "${PINE_ALLOW_INLINE_REALTIME:-}" ]]; then
        export PINE_ALLOW_INLINE_REALTIME=1
    fi
    if [[ -z "${PINE_ALLOW_INLINE_BOTS:-}" ]]; then
        export PINE_ALLOW_INLINE_BOTS=1
    fi
    export PINE_BOT_ISOLATE=0
    step "Local realtime/bot Pine execution enabled for trusted development"
}

install_rust() {
    header "Checking Rust"
    
    if check_command cargo; then
        echo -e "${GREEN}Rust: $(rustc --version)${NC}"
        return 0
    fi
    
    echo -e "${YELLOW}Rust not found. Installing...${NC}"
    step "Downloading rustup..."
    
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable
    
    source "$HOME/.cargo/env"
    
    if check_command cargo; then
        echo -e "${GREEN}Rust installed: $(rustc --version)${NC}"
        return 0
    fi
    
    echo -e "${RED}Rust installation failed${NC}"
    return 1
}

install_nodejs() {
    header "Checking Node.js"
    
    if check_command node; then
        echo -e "${GREEN}Node.js: $(node --version)${NC}"
        return 0
    fi
    
    echo -e "${YELLOW}Node.js not found. Installing...${NC}"
    
    local os=$(detect_os)
    
    case $os in
        macos)
            brew install node@$NODE_VERSION
            brew link node@$NODE_VERSION --force --overwrite
            ;;
        debian)
            curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | sudo -E bash -
            sudo apt-get install -y nodejs
            ;;
        redhat)
            curl -fsSL https://rpm.nodesource.com/setup_${NODE_VERSION}.x | sudo bash -
            sudo dnf install -y nodejs
            ;;
        arch)
            sudo pacman -S --noconfirm nodejs npm
            ;;
    esac
    
    if check_command node; then
        echo -e "${GREEN}Node.js installed: $(node --version)${NC}"
        return 0
    fi
    
    echo -e "${RED}Node.js installation failed${NC}"
    return 1
}

install_postgresql() {
    header "Checking PostgreSQL"
    
    if check_command psql; then
        local version=$(psql --version 2>/dev/null | head -1)
        echo -e "${GREEN}PostgreSQL: $version${NC}"
        return 0
    fi
    
    echo -e "${YELLOW}PostgreSQL not found. Installing...${NC}"
    
    local os=$(detect_os)
    
    case $os in
        macos)
            brew install postgresql@$PG_VERSION
            brew services start postgresql@$PG_VERSION
            brew link postgresql@$PG_VERSION --force --overwrite
            ;;
        debian)
            sudo apt-get update
            sudo apt-get install -y postgresql postgresql-contrib
            sudo systemctl start postgresql
            sudo systemctl enable postgresql
            ;;
        redhat)
            sudo dnf install -y postgresql-server postgresql-contrib
            sudo postgresql-setup --initdb
            sudo systemctl start postgresql
            sudo systemctl enable postgresql
            ;;
        arch)
            sudo pacman -S --noconfirm postgresql
            sudo -u postgres initdb -D /var/lib/postgres/data
            sudo systemctl start postgresql
            sudo systemctl enable postgresql
            ;;
    esac
    
    if check_command psql; then
        echo -e "${GREEN}PostgreSQL installed!${NC}"
        return 0
    fi
    
    echo -e "${YELLOW}PostgreSQL installed but not in PATH. Please restart terminal.${NC}"
    return 0
}

install_redis() {
    header "Checking Redis"
    
    if check_command redis-cli; then
        local version=$(redis-cli --version 2>/dev/null)
        echo -e "${GREEN}Redis: $version${NC}"
        return 0
    fi
    
    echo -e "${YELLOW}Redis not found. Installing...${NC}"
    
    local os=$(detect_os)
    
    case $os in
        macos)
            brew install redis
            brew services start redis
            ;;
        debian)
            sudo apt-get install -y redis-server
            sudo systemctl start redis-server
            sudo systemctl enable redis-server
            ;;
        redhat)
            sudo dnf install -y redis
            sudo systemctl start redis
            sudo systemctl enable redis
            ;;
        arch)
            sudo pacman -S --noconfirm redis
            sudo systemctl start redis
            sudo systemctl enable redis
            ;;
    esac
    
    if check_command redis-cli; then
        echo -e "${GREEN}Redis installed!${NC}"
    else
        echo -e "${YELLOW}Redis not installed. It's optional - app will use in-memory cache.${NC}"
    fi
    return 0
}

install_pnpm() {
    if check_command pnpm; then
        echo -e "${GREEN}pnpm: $(pnpm --version)${NC}"
        echo "pnpm"
        return
    fi
    
    step "Installing pnpm..."
    npm install -g pnpm 2>/dev/null || true
    
    if check_command pnpm; then
        echo -e "${GREEN}pnpm installed: $(pnpm --version)${NC}"
        echo "pnpm"
    else
        echo -e "${YELLOW}Using npm as fallback${NC}"
        echo "npm"
    fi
}

init_database() {
    header "Initializing Database"
    
    if ! check_command psql; then
        echo -e "${YELLOW}psql not found, skipping database init${NC}"
        return
    fi
    
    # Check if database exists
    local db_exists=false
    if sudo -u postgres psql -lqt 2>/dev/null | grep -qw pine; then
        db_exists=true
    fi
    
    if $db_exists; then
        echo -e "${GREEN}Database 'pine' already exists${NC}"
        return
    fi
    
    step "Creating database 'pine'..."
    sudo -u postgres createdb pine 2>/dev/null || {
        echo -e "${YELLOW}Could not create database. Please create manually:${NC}"
        echo -e "${GRAY}  sudo -u postgres createdb pine${NC}"
    }
    
    echo -e "${GREEN}Database ready!${NC}"
}

install_dependencies() {
    header "Strategy Lab - Dependency Installer"
    echo -e "${GRAY}Platform: $(detect_os)${NC}"
    echo ""
    
    # Core dependencies
    install_build_essentials
    local rust_ok=$?
    
    install_rust
    rust_ok=$?
    
    install_nodejs
    local node_ok=$?
    
    install_postgresql
    local pg_ok=$?
    
    install_redis
    
    if [[ $rust_ok -ne 0 ]] || [[ $node_ok -ne 0 ]]; then
        echo ""
        echo -e "${RED}Some required dependencies failed to install.${NC}"
        echo -e "${YELLOW}Please install them manually and run this script again.${NC}"
        exit 1
    fi
    
    # Package manager
    header "Setting up Package Manager"
    NPM_CMD=$(install_pnpm)
    
    # Frontend dependencies
    header "Installing Frontend Dependencies"
    cd "$ROOT_DIR/frontend"
    if [ ! -d "node_modules" ]; then
        $NPM_CMD install
    else
        echo -e "${GRAY}node_modules exists, skipping install${NC}"
    fi
    
    # Database
    if [[ $pg_ok -eq 0 ]]; then
        init_database
    fi
    
    header "Installation Complete!"
    echo -e "${GREEN}All dependencies installed successfully.${NC}"
    echo ""
    echo -e "${CYAN}Next steps:${NC}"
    echo "  1. Set DATABASE_URL in .env (e.g., postgres://postgres:password@localhost/pine)"
    echo "  2. Run: ./dev.sh run"
    echo ""
}

build_project() {
    header "Building Backend (Debug)"
    cd "$ROOT_DIR/backend"
    cargo build -p pine-api --bin pine-api --bin pine-tv-collector
    
    header "Building Frontend"
    cd "$ROOT_DIR/frontend"
    NPM_CMD=$(check_command pnpm && echo "pnpm" || echo "npm")
    $NPM_CMD run build
    
    echo -e "${GREEN}Build Complete!${NC}"
}

run_dev() {
    header "Starting Development Servers"
    enable_local_inline_pine_runtime
    
    NPM_CMD=$(check_command pnpm && echo "pnpm" || echo "npm")
    
    # Start backend in background
    echo -e "${YELLOW}Backend starting on http://localhost:508${NC}"
    cd "$ROOT_DIR/backend"
    cargo run -p pine-api --bin pine-api &
    BACKEND_PID=$!
    
    # Cleanup on exit
    trap "echo -e '\n${YELLOW}Stopping servers...${NC}'; kill $BACKEND_PID 2>/dev/null; exit" INT TERM
    
    # Wait for backend to start
    sleep 3
    
    # Start frontend (foreground)
    echo -e "${YELLOW}Frontend starting on http://localhost:5173${NC}"
    cd "$ROOT_DIR/frontend"
    $NPM_CMD run dev
    
    # Cleanup
    kill $BACKEND_PID 2>/dev/null
}

run_all() {
    install_dependencies
    build_project
    run_dev
}

# Main
case "${COMMAND,,}" in
    install)
        install_dependencies
        ;;
    build)
        build_project
        ;;
    run)
        run_dev
        ;;
    all)
        run_all
        ;;
    *)
        echo -e "${CYAN}Strategy Lab Dev Script${NC}"
        echo ""
        echo "Usage: ./dev.sh [command]"
        echo ""
        echo "Commands:"
        echo "  install  - Install dependencies only"
        echo "  build    - Build backend and frontend"
        echo "  run      - Start dev servers"
        echo "  all      - Install, build, and run (default)"
        echo ""
        echo "Environment Variables:"
        echo "  SKIP_GPU_TESTS=1  - Skip GPU tests"
        ;;
esac

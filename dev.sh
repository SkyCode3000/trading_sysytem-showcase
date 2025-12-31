#!/bin/bash
# Pine Terminal - Development Script (Linux/Ubuntu/HiveOS)
# Usage: ./dev.sh [command]
# Commands: install, build, run, all (default)

set -e

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMMAND="${1:-all}"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

header() {
    echo ""
    echo -e "${CYAN}========================================"
    echo -e " $1"
    echo -e "========================================${NC}"
}

check_command() {
    command -v "$1" &> /dev/null
}

install_dependencies() {
    header "Checking Dependencies"
    
    # Detect package manager
    if check_command apt-get; then
        PKG_MANAGER="apt-get"
        INSTALL_CMD="sudo apt-get install -y"
    elif check_command dnf; then
        PKG_MANAGER="dnf"
        INSTALL_CMD="sudo dnf install -y"
    elif check_command pacman; then
        PKG_MANAGER="pacman"
        INSTALL_CMD="sudo pacman -S --noconfirm"
    else
        echo -e "${RED}Unsupported package manager${NC}"
        exit 1
    fi
    
    # Check/Install build essentials
    if ! check_command gcc; then
        echo -e "${YELLOW}Installing build essentials...${NC}"
        case $PKG_MANAGER in
            apt-get) $INSTALL_CMD build-essential pkg-config libssl-dev ;;
            dnf) $INSTALL_CMD gcc gcc-c++ openssl-devel ;;
            pacman) $INSTALL_CMD base-devel openssl ;;
        esac
    fi
    
    # Check/Install Rust
    if ! check_command cargo; then
        echo -e "${YELLOW}Installing Rust...${NC}"
        curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
        source "$HOME/.cargo/env"
    fi
    echo -e "${GREEN}Rust: $(rustc --version)${NC}"
    
    # Check/Install Node.js
    if ! check_command node; then
        echo -e "${YELLOW}Installing Node.js...${NC}"
        curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
        $INSTALL_CMD nodejs
    fi
    echo -e "${GREEN}Node: $(node --version)${NC}"
    
    # Check package manager (pnpm preferred)
    if check_command pnpm; then
        NPM_CMD="pnpm"
    elif check_command npm; then
        NPM_CMD="npm"
    else
        echo -e "${YELLOW}Installing npm...${NC}"
        $INSTALL_CMD npm
        NPM_CMD="npm"
    fi
    echo -e "${GREEN}Package Manager: $NPM_CMD${NC}"
    
    # Install frontend dependencies
    header "Installing Frontend Dependencies"
    cd "$ROOT_DIR/frontend"
    if [ ! -d "node_modules" ]; then
        $NPM_CMD install
    else
        echo -e "${YELLOW}node_modules exists, skipping install${NC}"
    fi
    
    # Check for GPU support (optional)
    header "Checking GPU Support"
    if check_command vulkaninfo; then
        echo -e "${GREEN}Vulkan: Available${NC}"
        vulkaninfo 2>/dev/null | head -5 || true
    else
        echo -e "${YELLOW}Vulkan not found. GPU acceleration disabled.${NC}"
        echo -e "${YELLOW}Install with: sudo apt install vulkan-tools mesa-vulkan-drivers${NC}"
    fi
    
    echo -e "${GREEN}Dependencies OK!${NC}"
}

build_project() {
    header "Building Backend (Release)"
    cd "$ROOT_DIR/backend"
    cargo build --release
    
    header "Building Frontend"
    cd "$ROOT_DIR/frontend"
    NPM_CMD=$(check_command pnpm && echo "pnpm" || echo "npm")
    $NPM_CMD run build
    
    echo -e "${GREEN}Build Complete!${NC}"
}

run_dev() {
    header "Starting Development Servers"
    
    NPM_CMD=$(check_command pnpm && echo "pnpm" || echo "npm")
    
    # Start backend in background
    echo -e "${YELLOW}Backend starting on http://localhost:3001${NC}"
    cd "$ROOT_DIR/backend"
    cargo run --release &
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
        echo -e "${CYAN}Pine Terminal Dev Script${NC}"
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

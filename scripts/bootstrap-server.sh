#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INSTALL_SYSTEM=1
INSTALL_SERVICE=0
SERVICE_NAME="telegram-bot-shop"

print_help() {
  cat <<'EOF'
Usage: bash scripts/bootstrap-server.sh [options]

Options:
  --skip-system-install   Skip apt/node installation, run only project setup.
  --with-service          Create and start a systemd service.
  --service-name NAME     systemd service name (default: telegram-bot-shop).
  --help                  Show this help.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-system-install)
      INSTALL_SYSTEM=0
      ;;
    --with-service)
      INSTALL_SERVICE=1
      ;;
    --service-name)
      SERVICE_NAME="${2:-}"
      shift
      ;;
    --help)
      print_help
      exit 0
      ;;
    *)
      echo "Unknown option: $1"
      print_help
      exit 1
      ;;
  esac
  shift
done

step() {
  echo
  echo "==> $1"
}

run_sudo() {
  if [[ "${EUID}" -eq 0 ]]; then
    "$@"
  else
    sudo "$@"
  fi
}

ensure_node_24() {
  if command -v node >/dev/null 2>&1; then
    local major
    major="$(node -p "process.versions.node.split('.')[0]")"
    if [[ "$major" -ge 24 ]]; then
      echo "Node.js version is already OK: $(node -v)"
      return
    fi
    echo "Current Node.js version is too old: $(node -v)"
  fi

  step "Installing Node.js 24.x"
  curl -fsSL https://deb.nodesource.com/setup_24.x | run_sudo bash -
  run_sudo apt-get install -y nodejs
}

if [[ "$INSTALL_SYSTEM" -eq 1 ]]; then
  if ! command -v apt-get >/dev/null 2>&1; then
    echo "This installer currently supports Ubuntu/Debian servers with apt-get."
    echo "Install Node.js 24+ and npm manually, then rerun with --skip-system-install."
    exit 1
  fi

  step "Installing system packages"
  run_sudo apt-get update -y
  run_sudo apt-get install -y curl ca-certificates gnupg build-essential

  ensure_node_24
fi

cd "$PROJECT_ROOT"

step "Installing npm dependencies"
npm ci

step "Creating .env from .env.example (if missing)"
npm run env:sync

step "Generating Prisma client"
npm run prisma:generate

step "Applying Prisma schema to database"
npm run prisma:push

step "Building project"
npm run build

if [[ "$INSTALL_SERVICE" -eq 1 ]]; then
  if ! command -v systemctl >/dev/null 2>&1; then
    echo "systemctl not found. Service install skipped."
  else
    step "Creating systemd service: $SERVICE_NAME"
    SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
    APP_USER="$(id -un)"

    run_sudo tee "$SERVICE_FILE" >/dev/null <<EOF
[Unit]
Description=Telegram Bot Shop
After=network.target

[Service]
Type=simple
WorkingDirectory=$PROJECT_ROOT
EnvironmentFile=$PROJECT_ROOT/.env
ExecStart=/usr/bin/env npm start
Restart=always
RestartSec=5
User=$APP_USER

[Install]
WantedBy=multi-user.target
EOF

    run_sudo systemctl daemon-reload
    run_sudo systemctl enable --now "$SERVICE_NAME"
    step "Service status"
    run_sudo systemctl status "$SERVICE_NAME" --no-pager
  fi
fi

echo
echo "Bootstrap finished."
echo "Now edit .env and set at least:"
echo "  BOT_TOKEN, ADMIN_TELEGRAM_ID, SBP_REQUISITES"
echo
echo "Run manually:"
echo "  npm start"
echo
echo "Or with systemd:"
echo "  sudo systemctl restart $SERVICE_NAME"
echo "  sudo journalctl -u $SERVICE_NAME -f"

#!/usr/bin/env bash
#
# Sleto Panel / Minecraft VPS bootstrap script.
# Run this once per fresh VPS (see README.md for the one-liner).
#
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_DIR"

echo "=== Sleto Panel: VPS bootstrap starting ==="

# ---------- 0. Load secrets from .env (never committed to git) ----------
if [ ! -f "$REPO_DIR/.env" ]; then
  echo "ERROR: $REPO_DIR/.env not found."
  echo "Copy .env.example to .env and fill in your real values first."
  exit 1
fi
set -a
# shellcheck disable=SC1091
source "$REPO_DIR/.env"
set +a

: "${DUCKDNS_DOMAIN:?Set DUCKDNS_DOMAIN in .env}"
: "${DUCKDNS_TOKEN:?Set DUCKDNS_TOKEN in .env}"
: "${PANEL_USER:?Set PANEL_USER in .env}"
: "${PANEL_PASSWORD:?Set PANEL_PASSWORD in .env}"
: "${RCON_PASSWORD:?Set RCON_PASSWORD in .env}"

PANEL_PORT="${PANEL_PORT:-3000}"

# ---------- 1. Install Docker ----------
if ! command -v docker &> /dev/null; then
  echo "--> Installing Docker..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
else
  echo "--> Docker already installed."
fi

# ---------- 2. Install Docker Compose plugin ----------
if ! docker compose version &> /dev/null; then
  echo "--> Installing Docker Compose plugin..."
  sudo apt-get update -y
  sudo apt-get install -y docker-compose-plugin
else
  echo "--> Docker Compose already installed."
fi

# ---------- 3. Install Node.js + PM2 ----------
if ! command -v node &> /dev/null; then
  echo "--> Installing Node.js 20.x..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
else
  echo "--> Node.js already installed."
fi

if ! command -v pm2 &> /dev/null; then
  echo "--> Installing PM2..."
  sudo npm install -g pm2
else
  echo "--> PM2 already installed."
fi

# ---------- 4. Install rclone ----------
if ! command -v rclone &> /dev/null; then
  echo "--> Installing rclone..."
  curl https://rclone.org/install.sh | sudo bash
else
  echo "--> rclone already installed."
fi

# ---------- 5. Install rclone config (Google Drive token) ----------
mkdir -p ~/.config/rclone
if [ -f "$REPO_DIR/secrets/rclone.conf" ]; then
  cp "$REPO_DIR/secrets/rclone.conf" ~/.config/rclone/rclone.conf
  echo "--> rclone config installed from secrets/rclone.conf"
else
  echo "!!  secrets/rclone.conf not found. Google Drive sync will NOT work"
  echo "!!  until you create it. See README.md for the exact steps."
fi

# ---------- 6. Update DuckDNS to current VPS IP ----------
echo "--> Updating DuckDNS (${DUCKDNS_DOMAIN}.duckdns.org)..."
curl -fsS "https://www.duckdns.org/update?domains=${DUCKDNS_DOMAIN}&token=${DUCKDNS_TOKEN}&ip=" \
  && echo " -> DuckDNS updated." \
  || echo " -> DuckDNS update FAILED, check your token."

# ---------- 7. Restore last saved world from Google Drive ----------
mkdir -p "$REPO_DIR/minecraft_world"
if [ -f ~/.config/rclone/rclone.conf ]; then
  echo "--> Restoring last world backup from Google Drive..."
  rclone copy gdrive:minecraft_backup "$REPO_DIR/minecraft_world" --progress \
    || echo " -> No existing backup found (first run?) - continuing with a fresh world."
else
  echo "--> Skipping world restore (no rclone config yet)."
fi

# ---------- 8. Start Sleto Panel in the background via PM2 ----------
echo "--> Starting Sleto Panel..."
cd "$REPO_DIR/sleto-panel"
npm install --omit=dev

PANEL_USER="$PANEL_USER" \
PANEL_PASSWORD="$PANEL_PASSWORD" \
PANEL_PORT="$PANEL_PORT" \
MC_CONTAINER_NAME="${MC_CONTAINER_NAME:-mc-server}" \
BACKUP_SCRIPT="$REPO_DIR/force_backup.sh" \
  pm2 start server.js --name sleto-panel --time --update-env

pm2 save || true
cd "$REPO_DIR"

# ---------- 9. Start the Minecraft server ----------
echo "--> Starting Minecraft server..."
docker compose up -d

# ---------- 10. Launch the autosync loop in the background ----------
echo "--> Launching autosync.sh..."
chmod +x "$REPO_DIR/autosync.sh" "$REPO_DIR/force_backup.sh"
nohup bash "$REPO_DIR/autosync.sh" > "$REPO_DIR/autosync.log" 2>&1 &
disown

echo ""
echo "=== Bootstrap complete ==="
echo "Panel:      http://<vps-ip>:${PANEL_PORT}  (user: ${PANEL_USER})"
echo "Minecraft:  ${DUCKDNS_DOMAIN}.duckdns.org:25565"
echo "Autosync log: $REPO_DIR/autosync.log"

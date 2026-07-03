#!/usr/bin/env bash
#
# One-off "save right now and sync right now" — triggered by the
# "Force Backup & Sync" button in Sleto Panel.
#
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTAINER_NAME="${MC_CONTAINER_NAME:-mc-server}"
WORLD_DIR="$REPO_DIR/minecraft_world"
REMOTE="gdrive:minecraft_backup"

if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER_NAME"; then
  echo "ERROR: container '$CONTAINER_NAME' is not running, nothing to save." >&2
  exit 1
fi

echo "Saving world (save-all)..."
docker exec "$CONTAINER_NAME" rcon-cli save-all

sleep 2

echo "Syncing to Google Drive..."
rclone sync "$WORLD_DIR" "$REMOTE" --fast-list -v

echo "Force backup complete."

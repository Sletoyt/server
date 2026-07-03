#!/usr/bin/env bash
#
# Runs forever in the background (launched by setup.sh).
# Every AUTOSYNC_INTERVAL seconds (default 180 = 3 min):
#   1. Tells the running Minecraft server to save the world (RCON save-all)
#   2. rclone-syncs only the changed files up to Google Drive
#
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTAINER_NAME="${MC_CONTAINER_NAME:-mc-server}"
WORLD_DIR="$REPO_DIR/minecraft_world"
REMOTE="gdrive:minecraft_backup"
INTERVAL="${AUTOSYNC_INTERVAL:-180}"

echo "[autosync] starting loop, interval=${INTERVAL}s, container=${CONTAINER_NAME}"

while true; do
  sleep "$INTERVAL"
  TS="$(date '+%Y-%m-%d %H:%M:%S')"

  if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER_NAME"; then
    echo "[$TS] container '$CONTAINER_NAME' not running, skipping this cycle"
    continue
  fi

  echo "[$TS] saving world (save-all)..."
  if ! docker exec "$CONTAINER_NAME" rcon-cli save-all 2>&1; then
    echo "[$TS] WARNING: save-all failed, syncing anyway with whatever is on disk"
  fi

  sleep 2

  echo "[$TS] syncing changed files to Google Drive..."
  if rclone sync "$WORLD_DIR" "$REMOTE" --fast-list 2>&1; then
    echo "[$TS] sync OK"
  else
    echo "[$TS] WARNING: rclone sync failed"
  fi
done

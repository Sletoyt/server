# Sleto Panel — Minecraft VPS Automation

Automated Minecraft server + control panel for a short-lived VPS. Every time
the VPS boots, `setup.sh` restores the last world backup from Google Drive,
starts the server, starts the panel, and starts a background loop that
saves + uploads the world every 3 minutes.

## Repo layout

```
sleto-panel/server.js     Express control panel (Start / Stop / Force Backup)
docker-compose.yml        Minecraft server (itzg/minecraft-server)
setup.sh                  One-time bootstrap for a fresh VPS
autosync.sh               Background loop: save-all + rclone sync every 180s
force_backup.sh           One-off save+sync, called by the panel's button
.env.example               Template for non-Drive secrets (copy to .env)
secrets/rclone.conf.example Template for your Google Drive token
```

## 1. Before you deploy — set up your secrets locally

These two files are **gitignored on purpose** and must never be committed,
even though your repo is private. Set them up once, then keep re-using them.

### `.env`

```bash
cp .env.example .env
```

Edit `.env` and fill in:
- `DUCKDNS_DOMAIN` — your subdomain (e.g. `sleto`)
- `DUCKDNS_TOKEN` — your DuckDNS token
- `PANEL_USER` / `PANEL_PASSWORD` — login for the web panel (it will refuse
  to start without these — it can run shell commands, so don't leave it open)
- `RCON_PASSWORD` — any strong password, used internally between the panel
  and the Minecraft container

### `secrets/rclone.conf`

```bash
cp secrets/rclone.conf.example secrets/rclone.conf
```

Open `secrets/rclone.conf.example` for the exact steps to generate this —
short version: run `rclone config` on any machine, create a remote named
exactly `gdrive` pointing at Google Drive, then copy the resulting
`[gdrive]` block (including the `token = {...}` line) into
`secrets/rclone.conf`.

> **About the token you shared in our chat:** an OAuth token with a
> `refresh_token` is a long-lived credential — anyone with it has ongoing
> access to that Drive account until it's revoked. Since it was pasted into
> a chat session, I'd treat it as exposed: generate a fresh one for
> `secrets/rclone.conf` following the steps above, and revoke the old one
> from your Google Account → Security → Third-party access.

### Getting these files onto the VPS

Because the VPS is ephemeral, `.env` and `secrets/rclone.conf` need to exist
there every time `setup.sh` runs, but they're intentionally **not** in git.
Simplest options:

- **Manual (safest):** after cloning the repo on the VPS, `scp` both files
  over from your laptop, or paste their contents in with `nano`, before
  running `setup.sh`.
- **If you want it fully hands-off:** you accept the risk of committing
  them to your *private* repo. If you do this, remove the two lines from
  `.gitignore`, understand that anyone who ever gets read access to the
  repo also gets your Drive and DuckDNS credentials, and rotate the tokens
  periodically.

## 2. Deploy to a fresh VPS

One-liner using a GitHub Personal Access Token (PAT) with `repo` scope, so
it can clone your private repo non-interactively:

```bash
git clone https://<YOUR_GITHUB_USERNAME>:<YOUR_PAT>@github.com/<YOUR_USERNAME>/<YOUR_REPO>.git && cd <YOUR_REPO> && chmod +x setup.sh autosync.sh force_backup.sh && ./setup.sh
```

Replace:
- `<YOUR_GITHUB_USERNAME>` — your GitHub username
- `<YOUR_PAT>` — a fine-grained PAT scoped to just this repo, "Contents: Read"
- `<YOUR_USERNAME>/<YOUR_REPO>` — your repo path

If you went with the manual option above for secrets, do that step
*between* the `cd <YOUR_REPO>` and `./setup.sh` — e.g. `scp` the files over
in another terminal, then run `./setup.sh` yourself instead of using the
full one-liner.

`setup.sh` will:
1. Install Docker, Docker Compose, Node.js, PM2, and rclone
2. Install your rclone config
3. Point `<DUCKDNS_DOMAIN>.duckdns.org` at this VPS's current IP
4. Restore the last saved world from Google Drive
5. Start Sleto Panel (PM2) and the Minecraft server (Docker Compose)
6. Launch `autosync.sh` in the background

## 3. Using the panel

Visit `http://<vps-ip>:3000` (HTTP Basic Auth — enter the `PANEL_USER` /
`PANEL_PASSWORD` from your `.env`). From there you can Start, Stop, or
Force Backup & Sync the world on demand.

## 4. A note on the 15-minute VPS lifetime

With autosync running every 3 minutes, you're never more than ~3 minutes of
progress from a saved backup. If you know a shutdown is coming, hit
**Force Backup & Sync** in the panel first — it saves and uploads
immediately rather than waiting for the next cycle.

## Security notes

- The panel is protected by HTTP Basic Auth only — fine for quick personal
  use, but it's plaintext over HTTP. If this VPS is reachable from the
  public internet long-term (not just 15-minute bursts), consider putting
  it behind HTTPS (e.g. a Caddy/Cloudflare Tunnel) before relying on it.
- `RCON_PASSWORD` is only used container-to-container via `docker exec`; the
  RCON port itself is never published outside the container.
- Never commit `.env` or `secrets/rclone.conf` — both are already in
  `.gitignore`. Don't remove them from it unless you've accepted the
  trade-off described above.

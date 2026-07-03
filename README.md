# Sleto Panel & Auto-Sync Minecraft Server 🚀

Welcome to the automated setup for "Sleto Panel" and the Minecraft server, designed specifically for a 15-minute ephemeral VPS. This system ensures your world is saved and synced to Google Drive every 3 minutes.

## ⚠️ Security Notice
**Keep this repository PRIVATE.** It contains sensitive files like `.env` and `rclone.conf` which give access to your control panel and Google Drive.

## 📁 Repository Structure
All necessary files are in the root directory:
*   `.env` - Contains DuckDNS and Panel credentials.
*   `rclone.conf` - Contains the Google Drive API token.
*   `setup.sh` - The master startup script.
*   `autosync.sh` - Background 3-minute sync loop.
*   `force_backup.sh` - Manual backup trigger.

---

## 🚀 How to Start the Server (VPS Instructions)

Every time you get a new 15-minute VPS, open its terminal and paste the following command. 

**Note:** Replace `YOUR_GITHUB_TOKEN` with your actual GitHub PAT (starting with `ghp_...`).

```bash
git clone [https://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@github.com/Sletoyt/server.git](https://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@github.com/Sletoyt/server.git) && cd server && chmod +x *.sh && bash setup.sh

/**
 * Sleto Panel
 * Lightweight Express control panel for the Minecraft VPS.
 *
 * Env vars (set via PM2 / .env, see ../setup.sh and ../README.md):
 *   PANEL_USER          - HTTP Basic Auth username (required)
 *   PANEL_PASSWORD      - HTTP Basic Auth password (required)
 *   PANEL_PORT          - port to listen on (default 3000)
 *   MC_CONTAINER_NAME   - docker container name (default "mc-server")
 *   BACKUP_SCRIPT       - path to force_backup.sh (default ../force_backup.sh)
 */

const express = require('express');
const os = require('os');
const path = require('path');
const { exec } = require('child_process');

const app = express();
const PORT = process.env.PANEL_PORT || 3000;
const CONTAINER_NAME = process.env.MC_CONTAINER_NAME || 'mc-server';
const BACKUP_SCRIPT = process.env.BACKUP_SCRIPT || path.join(__dirname, '..', 'force_backup.sh');

const PANEL_USER = process.env.PANEL_USER;
const PANEL_PASSWORD = process.env.PANEL_PASSWORD;

// The panel can start Docker containers and run shell scripts, so it must
// never be reachable without a password. Refuse to boot without one.
if (!PANEL_USER || !PANEL_PASSWORD) {
  console.error('[Sleto Panel] FATAL: PANEL_USER and PANEL_PASSWORD env vars are required.');
  console.error('[Sleto Panel] Set them in .env before starting the panel. Refusing to start unauthenticated.');
  process.exit(1);
}

// ---------- Basic Auth ----------
app.use((req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Basic ')) {
    res.set('WWW-Authenticate', 'Basic realm="Sleto Panel"');
    return res.status(401).send('Authentication required');
  }
  const decoded = Buffer.from(header.split(' ')[1], 'base64').toString('utf8');
  const sep = decoded.indexOf(':');
  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);
  if (user !== PANEL_USER || pass !== PANEL_PASSWORD) {
    res.set('WWW-Authenticate', 'Basic realm="Sleto Panel"');
    return res.status(401).send('Invalid credentials');
  }
  next();
});

app.use(express.json());

// ---------- Helpers ----------
function getCpuUsage() {
  return new Promise((resolve) => {
    const start = os.cpus();
    setTimeout(() => {
      const end = os.cpus();
      let idleDiff = 0;
      let totalDiff = 0;
      for (let i = 0; i < start.length; i++) {
        const s = start[i].times;
        const e = end[i].times;
        const sTotal = s.user + s.nice + s.sys + s.idle + s.irq;
        const eTotal = e.user + e.nice + e.sys + e.idle + e.irq;
        idleDiff += e.idle - s.idle;
        totalDiff += eTotal - sTotal;
      }
      const usage = totalDiff > 0 ? 100 * (1 - idleDiff / totalDiff) : 0;
      resolve(Math.max(0, Math.min(100, usage)).toFixed(1));
    }, 300);
  });
}

function getContainerStatus() {
  return new Promise((resolve) => {
    exec(`docker inspect -f "{{.State.Running}}" ${CONTAINER_NAME}`, (err, stdout) => {
      if (err) return resolve('stopped');
      resolve(stdout.trim() === 'true' ? 'running' : 'stopped');
    });
  });
}

// ---------- API ----------
app.get('/api/status', async (req, res) => {
  try {
    const [cpu, status] = await Promise.all([getCpuUsage(), getContainerStatus()]);
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMemPct = totalMem > 0 ? (100 * (1 - freeMem / totalMem)) : 0;

    res.json({
      serverStatus: status,
      cpuPercent: parseFloat(cpu),
      ramPercent: parseFloat(usedMemPct.toFixed(1)),
      ramUsedMB: Math.round((totalMem - freeMem) / 1024 / 1024),
      ramTotalMB: Math.round(totalMem / 1024 / 1024),
      uptimeSeconds: Math.round(os.uptime())
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/start', (req, res) => {
  exec(`docker start ${CONTAINER_NAME}`, (err, stdout, stderr) => {
    if (err) return res.status(500).json({ ok: false, error: stderr || err.message });
    res.json({ ok: true, message: 'Start command sent.' });
  });
});

app.post('/api/stop', (req, res) => {
  exec(`docker stop ${CONTAINER_NAME}`, (err, stdout, stderr) => {
    if (err) return res.status(500).json({ ok: false, error: stderr || err.message });
    res.json({ ok: true, message: 'Stop command sent.' });
  });
});

app.post('/api/backup', (req, res) => {
  exec(`bash "${BACKUP_SCRIPT}"`, { timeout: 180000 }, (err, stdout, stderr) => {
    if (err) return res.status(500).json({ ok: false, error: stderr || err.message, log: stdout });
    res.json({ ok: true, message: 'Backup & sync complete.', log: stdout });
  });
});

// ---------- UI ----------
app.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(HTML_PAGE);
});

const HTML_PAGE = [
'<!DOCTYPE html>',
'<html lang="en">',
'<head>',
'<meta charset="UTF-8">',
'<meta name="viewport" content="width=device-width, initial-scale=1.0">',
'<title>Sleto Panel</title>',
'<style>',
'  :root {',
'    --bg: #0d1117;',
'    --panel: #161b22;',
'    --border: #30363d;',
'    --text: #e6edf3;',
'    --muted: #8b949e;',
'    --accent: #3fb950;',
'    --accent-dim: rgba(63,185,80,0.15);',
'    --red: #f85149;',
'    --red-dim: rgba(248,81,73,0.15);',
'    --blue: #58a6ff;',
'    --blue-dim: rgba(88,166,255,0.15);',
'    --radius: 12px;',
'  }',
'  * { box-sizing: border-box; }',
'  body {',
'    margin: 0;',
'    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;',
'    background: radial-gradient(circle at top, #161b22 0%, #0d1117 60%);',
'    color: var(--text);',
'    min-height: 100vh;',
'    padding: 32px 16px;',
'  }',
'  .wrap { max-width: 720px; margin: 0 auto; }',
'  .header { display: flex; align-items: center; gap: 12px; margin-bottom: 28px; }',
'  .header .logo {',
'    width: 42px; height: 42px; border-radius: 10px;',
'    background: linear-gradient(135deg, var(--accent), var(--blue));',
'    display: flex; align-items: center; justify-content: center;',
'    font-weight: 800; font-size: 18px; color: #0d1117;',
'  }',
'  .header h1 { font-size: 20px; margin: 0; }',
'  .header p { margin: 2px 0 0; color: var(--muted); font-size: 13px; }',
'  .card {',
'    background: var(--panel);',
'    border: 1px solid var(--border);',
'    border-radius: var(--radius);',
'    padding: 22px;',
'    margin-bottom: 18px;',
'  }',
'  .status-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; }',
'  .status-badge {',
'    display: inline-flex; align-items: center; gap: 8px;',
'    padding: 6px 14px; border-radius: 999px; font-size: 13px; font-weight: 600;',
'  }',
'  .status-badge.running { background: var(--accent-dim); color: var(--accent); }',
'  .status-badge.stopped { background: var(--red-dim); color: var(--red); }',
'  .status-badge .dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }',
'  .status-badge.running .dot { animation: pulse 1.6s infinite; }',
'  @keyframes pulse { 0% { opacity: 1; } 50% { opacity: 0.35; } 100% { opacity: 1; } }',
'  .metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }',
'  .metric-label { display: flex; justify-content: space-between; font-size: 13px; color: var(--muted); margin-bottom: 6px; }',
'  .metric-label span:last-child { color: var(--text); font-weight: 600; }',
'  .bar-track { height: 8px; background: #21262d; border-radius: 999px; overflow: hidden; }',
'  .bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--blue), var(--accent)); transition: width 0.4s ease; }',
'  .buttons { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }',
'  .buttons .full { grid-column: 1 / -1; }',
'  button {',
'    font-family: inherit; font-size: 14px; font-weight: 600;',
'    padding: 13px 16px; border-radius: 10px; border: 1px solid var(--border);',
'    cursor: pointer; transition: all 0.15s ease; color: var(--text); background: #21262d;',
'  }',
'  button:hover { transform: translateY(-1px); border-color: #4c545d; }',
'  button:active { transform: translateY(0); }',
'  button:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }',
'  .btn-start { background: var(--accent-dim); color: var(--accent); border-color: rgba(63,185,80,0.35); }',
'  .btn-stop { background: var(--red-dim); color: var(--red); border-color: rgba(248,81,73,0.35); }',
'  .btn-backup { background: var(--blue-dim); color: var(--blue); border-color: rgba(88,166,255,0.35); }',
'  .toast {',
'    position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%) translateY(120%);',
'    background: var(--panel); border: 1px solid var(--border); border-radius: 10px;',
'    padding: 12px 18px; font-size: 13px; max-width: 90vw; transition: transform 0.25s ease;',
'    box-shadow: 0 8px 24px rgba(0,0,0,0.4);',
'  }',
'  .toast.show { transform: translateX(-50%) translateY(0); }',
'  .toast.ok { border-color: rgba(63,185,80,0.4); color: var(--accent); }',
'  .toast.err { border-color: rgba(248,81,73,0.4); color: var(--red); }',
'  .footer-note { text-align: center; color: var(--muted); font-size: 12px; margin-top: 20px; }',
'</style>',
'</head>',
'<body>',
'<div class="wrap">',
'  <div class="header">',
'    <div class="logo">S</div>',
'    <div>',
'      <h1>Sleto Panel</h1>',
'      <p>Minecraft VPS control</p>',
'    </div>',
'  </div>',
'',
'  <div class="card">',
'    <div class="status-row">',
'      <div>',
'        <div style="color:var(--muted); font-size:13px; margin-bottom:4px;">Server Status</div>',
'        <span id="statusBadge" class="status-badge stopped"><span class="dot"></span><span id="statusText">Checking...</span></span>',
'      </div>',
'    </div>',
'    <div class="metrics">',
'      <div>',
'        <div class="metric-label"><span>VPS CPU</span><span id="cpuText">--%</span></div>',
'        <div class="bar-track"><div id="cpuBar" class="bar-fill" style="width:0%"></div></div>',
'      </div>',
'      <div>',
'        <div class="metric-label"><span>VPS RAM</span><span id="ramText">--%</span></div>',
'        <div class="bar-track"><div id="ramBar" class="bar-fill" style="width:0%"></div></div>',
'      </div>',
'    </div>',
'  </div>',
'',
'  <div class="card">',
'    <div class="buttons">',
'      <button class="btn-start" id="btnStart">&#9654; Start Server</button>',
'      <button class="btn-stop" id="btnStop">&#9632; Stop Server</button>',
'      <button class="btn-backup full" id="btnBackup">&#9851; Force Backup &amp; Sync</button>',
'    </div>',
'  </div>',
'',
'  <div class="footer-note">Auto-syncs to Google Drive every 3 minutes in the background.</div>',
'</div>',
'',
'<div id="toast" class="toast"></div>',
'',
'<script>',
'  function showToast(msg, ok) {',
'    var t = document.getElementById("toast");',
'    t.textContent = msg;',
'    t.className = "toast show " + (ok ? "ok" : "err");',
'    setTimeout(function () { t.className = "toast " + (ok ? "ok" : "err"); }, 3500);',
'  }',
'',
'  function refreshStatus() {',
'    fetch("/api/status").then(function (r) { return r.json(); }).then(function (data) {',
'      var badge = document.getElementById("statusBadge");',
'      var text = document.getElementById("statusText");',
'      if (data.serverStatus === "running") {',
'        badge.className = "status-badge running";',
'        text.textContent = "Running";',
'      } else {',
'        badge.className = "status-badge stopped";',
'        text.textContent = "Stopped";',
'      }',
'      document.getElementById("cpuText").textContent = data.cpuPercent + "%";',
'      document.getElementById("cpuBar").style.width = data.cpuPercent + "%";',
'      document.getElementById("ramText").textContent = data.ramPercent + "% (" + data.ramUsedMB + "MB / " + data.ramTotalMB + "MB)";',
'      document.getElementById("ramBar").style.width = data.ramPercent + "%";',
'    }).catch(function () { /* ignore transient errors */ });',
'  }',
'',
'  function callAction(url, btn, label) {',
'    btn.disabled = true;',
'    var original = btn.textContent;',
'    btn.textContent = label;',
'    fetch(url, { method: "POST" }).then(function (r) { return r.json(); }).then(function (data) {',
'      if (data.ok) {',
'        showToast(data.message || "Done", true);',
'      } else {',
'        showToast(data.error || "Action failed", false);',
'      }',
'      refreshStatus();',
'    }).catch(function (e) {',
'      showToast("Request failed: " + e.message, false);',
'    }).finally(function () {',
'      btn.disabled = false;',
'      btn.textContent = original;',
'    });',
'  }',
'',
'  document.getElementById("btnStart").addEventListener("click", function () {',
'    callAction("/api/start", this, "Starting...");',
'  });',
'  document.getElementById("btnStop").addEventListener("click", function () {',
'    callAction("/api/stop", this, "Stopping...");',
'  });',
'  document.getElementById("btnBackup").addEventListener("click", function () {',
'    callAction("/api/backup", this, "Backing up...");',
'  });',
'',
'  refreshStatus();',
'  setInterval(refreshStatus, 5000);',
'</script>',
'</body>',
'</html>'
].join('\n');

app.listen(PORT, () => {
  console.log(`[Sleto Panel] listening on port ${PORT}`);
});

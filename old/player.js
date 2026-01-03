// ===============================================================
// PLAYER.JS - VERSIONE PRO CON CACHE LOCALE + SYNC INTELLIGENTE
// ===============================================================

const fs = require("fs");
const path = require("path");

// === LOGGER ===========================================================
const logFile = path.join(process.cwd(), "player.log");
fs.writeFileSync(logFile, "=== PLAYER LOG START ===\n", "utf8");

function log(...args) {
  const line = args.map(a => (typeof a === "object" ? JSON.stringify(a) : a)).join(" ");
  fs.appendFileSync(logFile, line + "\n", "utf8");
  console.log(line);
}

// === CONFIG ===========================================================
function loadConfig() {
  const file = path.join(process.cwd(), "config.json");
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function saveConfig(cfg) {
  const file = path.join(process.cwd(), "config.json");
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2), "utf8");
}

// === CACHE PATH =======================================================
function getCacheDir(displayId) {
  const dir = path.join(process.cwd(), "cache", displayId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// === DOWNLOAD FILE ====================================================
async function downloadFile(url, dest) {
  log("Scarico file:", url, "→", dest);

  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      log("ERRORE download:", res.status);
      return false;
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buffer);
    log("File salvato:", dest);
    return true;

  } catch (err) {
    log("ERRORE download:", err);
    return false;
  }
}

// === MAIN WRAPPER =====================================================
(async () => {

  log("=== Avvio player.js ===");

  let config = loadConfig();
  log("Config caricata:", config);

  let backend = config.backend;
  let displayId = config.displayId;

  // === REGISTRAZIONE PLAYER ===========================================
  async function registerIfNeeded() {
    if (!config.playerId) {
      const url = `${config.backend}/api/player/register`;

      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceName: "Player Electron" }),
          cache: "no-store"
        });

        if (!res.ok) return;

        const data = await res.json();
        config.playerId = data.playerId;
        config.displayId = data.displayId;
        saveConfig(config);

      } catch (err) {
        log("ERRORE registrazione:", err);
        return;
      }
    }

    backend = config.backend;
    displayId = config.displayId;
  }

  // === PLAYLIST (NO CACHE) ============================================
  async function loadPlaylistFromBackend() {
    const url = `${backend}/content/${displayId}/playlist.json?t=${Date.now()}`;
    log("Carico playlist da:", url);

    try {
      const res = await fetch(url, {
        cache: "no-store",
        headers: {
          "Cache-Control": "no-cache, no-store, must-revalidate",
          "Pragma": "no-cache",
          "Expires": "0"
        }
      });

      if (!res.ok) return null;

      return await res.json();

    } catch (err) {
      log("ERRORE caricamento playlist:", err);
      return null;
    }
  }

  // === PLAYLIST LOCALE ================================================
  function loadLocalPlaylist(displayId) {
    const file = path.join(getCacheDir(displayId), "playlist.json");
    if (!fs.existsSync(file)) return [];
    return JSON.parse(fs.readFileSync(file, "utf8"));
  }

  function saveLocalPlaylist(displayId, playlist) {
    const file = path.join(getCacheDir(displayId), "playlist.json");
    fs.writeFileSync(file, JSON.stringify(playlist, null, 2), "utf8");
  }

  // === SYNC FILES ======================================================
  async function syncFiles(playlist) {
    const cacheDir = getCacheDir(displayId);

    // Scarica file mancanti
    for (const item of playlist) {
      const localPath = path.join(cacheDir, item);
      if (!fs.existsSync(localPath)) {
        const url = `${backend}/content/${displayId}/${item}?t=${Date.now()}`;
        await downloadFile(url, localPath);
      }
    }

    // Rimuovi file non più in playlist
    const localFiles = fs.readdirSync(cacheDir).filter(f => f !== "playlist.json");
    for (const file of localFiles) {
      if (!playlist.includes(file)) {
        fs.unlinkSync(path.join(cacheDir, file));
        log("Rimosso file obsoleto:", file);
      }
    }
  }

  // === PLAYER LOOP =====================================================
  async function startPlayer() {
    let playlist = await loadPlaylistFromBackend();

    if (!playlist) {
      log("Backend offline, uso playlist locale");
      playlist = loadLocalPlaylist(displayId);
    }

    saveLocalPlaylist(displayId, playlist);
    await syncFiles(playlist);

    let index = 0;

    async function next() {
      if (!playlist || playlist.length === 0) {
        log("Playlist vuota, ricarico...");
        await new Promise(r => setTimeout(r, 5000));
        playlist = await loadPlaylistFromBackend() || loadLocalPlaylist(displayId);
        saveLocalPlaylist(displayId, playlist);
        await syncFiles(playlist);
        return next();
      }

      const item = playlist[index];
      const ext = item.split(".").pop().toLowerCase();
      const cacheDir = getCacheDir(displayId);
      const localPath = path.join(cacheDir, item);

      const img = document.getElementById("media");
      const video = document.getElementById("video");

      if (["mp4", "mov", "avi"].includes(ext)) {
        img.style.display = "none";
        video.style.display = "block";
        video.src = localPath;
        video.play();
        video.onended = () => {
          index = (index + 1) % playlist.length;
          next();
        };

      } else {
        video.style.display = "none";
        img.style.display = "block";
        img.src = localPath;
        setTimeout(() => {
          index = (index + 1) % playlist.length;
          next();
        }, 8000);
      }
    }

    next();

    // Aggiorna playlist ogni 10s
    setInterval(async () => {
      let newPlaylist = await loadPlaylistFromBackend();
      if (!newPlaylist) return;

      if (JSON.stringify(newPlaylist) !== JSON.stringify(playlist)) {
        log("Playlist cambiata, sincronizzo...");
        playlist = newPlaylist;
        saveLocalPlaylist(displayId, playlist);
        await syncFiles(playlist);
      }
    }, 10000);
  }

  // === AVVIO ===========================================================
  await registerIfNeeded();
  startPlayer();

})();

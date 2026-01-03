// player.js
// Player professionale JWT-only per Supabase + backend Next.js

const { createClient } = require("@supabase/supabase-js");
const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");
let projectionMode = "auto";

// ------------------------------
// LOGGING
// ------------------------------
const LOG_PREFIX = "[PLAYER]";

function logInfo(...args) {
  console.log(LOG_PREFIX, ...args);
}

function logError(...args) {
  console.error(LOG_PREFIX, ...args);
}

// ------------------------------
// CONFIG LOCALE (player-config.json)
// ------------------------------
const configPath = path.join(__dirname, "player-config.json");

function loadConfig() {
  try {
    if (!fs.existsSync(configPath)) {
      return { displayId: null };
    }
    return JSON.parse(fs.readFileSync(configPath, "utf8"));
  } catch (e) {
    logError("Errore lettura config locale:", e);
    return { displayId: null };
  }
}

function saveConfig(config) {
  try {
    fs.writeFileSync(configPath, JSON.stringify(config));
  } catch (e) {
    logError("Errore salvataggio config locale:", e);
  }
}

let config = loadConfig();
let displayId = config.displayId || null;

// ------------------------------
// SUPABASE / BACKEND CONFIG
// ------------------------------
const SUPABASE_URL = "https://etllfcxshlkmjblavssu.supabase.co";

// anon key solo come chiave tecnica per il client
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV0bGxmY3hzaGxrbWpibGF2c3N1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY4NDc3ODQsImV4cCI6MjA4MjQyMzc4NH0.12ULpJSy5vKkn78mlUJX4CXp72f9cVf2iQLhn_nsOQ4";

// dominio/ip della tua app Next.js (dove vivono /api/register-display e /api/display-token)
const BACKEND_BASE_URL = "http://192.168.142.1:3000";

// client Supabase globale (sempre e solo con JWT)
let supabase = null;

// ------------------------------
// FACTORY CLIENT SUPABASE CON JWT
// (auth disabilitata, nessuna sessione persistente, nessun GoTrue)
// ------------------------------
function createSupabaseClientWithToken(token) {
  if (!token) {
    throw new Error("JWT mancante per creare il client Supabase");
  }

  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

// ------------------------------
// STATO PLAYER
// ------------------------------
let playlistId = null;
let playlist = [];
let currentIndex = 0;
let renderTimeout = null;
let preloadedMedia = new Map();

const HEARTBEAT_INTERVAL_MS = 10000;
const COMMANDS_INTERVAL_MS = 3000;
const PAIRING_POLL_INTERVAL_MS = 3000;
const PLAYLIST_ASSIGN_POLL_INTERVAL_MS = 5000;

let heartbeatInterval = null;
let commandsInterval = null;

// ------------------------------
// UTIL DOM
// ------------------------------
function getPlayerContainer() {
  const container = document.getElementById("player");
  if (!container) {
    logError("Elemento #player non trovato nel DOM");
  }
  return container;
}

function setPlayerContent(html, extraStyle = "") {
  const container = getPlayerContainer();
  if (!container) return;

  container.style.transition = "opacity 0.6s ease-in-out";
  container.style.opacity = 0;

  setTimeout(() => {
    container.innerHTML = `
      <div style="width:100%;height:100%;${extraStyle}">
        ${html}
      </div>
    `;
    container.style.opacity = 1;
  }, 300);
}

// ------------------------------
// SCHERMATE DI STATO
// ------------------------------
async function showPairingCode(code) {
  const qrPayload = `signage://pair/${code}`;
  const qrDataUrl = await QRCode.toDataURL(qrPayload);

  const html = `
    <div style="
      color:white;
      display:flex;
      flex-direction:column;
      align-items:center;
      justify-content:center;
      height:100vh;
      gap:20px;
      font-family:-apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      text-align:center;
      background: radial-gradient(circle at top, rgba(255,255,255,0.15), transparent 60%);
    ">
      <div style="font-size:1.1rem; opacity:0.85;">Inquadra il QR per associare questo display</div>

      <img src="${qrDataUrl}"
           style="width:260px;height:260px;border-radius:24px;box-shadow:0 0 40px rgba(0,0,0,0.6);" />

      <div style="font-size:3.5rem; font-weight:bold; letter-spacing:0.35em;">
        ${code}
      </div>

      <div style="font-size:0.9rem; opacity:0.7;">
        Oppure inserisci il codice nell'app di gestione
      </div>
    </div>
  `;

  setPlayerContent(html);
}

function showWaitingForPlaylist() {
  const html = `
    <div style="
      color:white;
      display:flex;
      flex-direction:column;
      align-items:center;
      justify-content:center;
      height:100vh;
      gap:16px;
      font-family:-apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      text-align:center;
      background: radial-gradient(circle at top, rgba(255,255,255,0.15), transparent 60%);
    ">
      <div style="font-size:1.4rem; font-weight:600;">Display associato</div>
      <div style="font-size:1rem; opacity:0.8; max-width:420px;">
        Assegna una playlist a questo display dal pannello di gestione per avviare la riproduzione.
      </div>
      <div style="margin-top:20px; font-size:0.85rem; opacity:0.6;">
        In attesa di playlist...
      </div>
    </div>
  `;
  setPlayerContent(html);
}

function showEmptyPlaylist() {
  const html = `
    <div style="
      color:white;
      display:flex;
      flex-direction:column;
      align-items:center;
      justify-content:center;
      height:100vh;
      gap:12px;
      font-family:-apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      text-align:center;
    ">
      <div style="font-size:1.2rem; font-weight:600;">Nessun contenuto in playlist</div>
      <div style="font-size:0.95rem; opacity:0.75;">Aggiungi contenuti dal pannello di gestione.</div>
    </div>
  `;
  setPlayerContent(html);
}

// ------------------------------
// CARICA INFO DISPLAY DA SUPABASE
// ------------------------------
async function loadDisplayInfo() {
  if (!supabase) {
    logError("loadDisplayInfo: supabase non inizializzato");
    return { exists: false, unpaired: true, playlistAssigned: false };
  }

  if (!displayId) {
    return { exists: false, unpaired: true, playlistAssigned: false };
  }

  const { data: d, error } = await supabase
    .from("displays")
    .select("*")
    .eq("id", displayId)
    .maybeSingle();

  if (error) {
    logError("Errore loadDisplayInfo:", error);
    return { exists: false, unpaired: true, playlistAssigned: false };
  }

  if (!d) {
    logError("Display non trovato in loadDisplayInfo per id:", displayId);
    return { exists: false, unpaired: true, playlistAssigned: false };
  }

  if (d.pairing_code) {
    logInfo("Display esistente ma NON associato, pairing_code:", d.pairing_code);
    await showPairingCode(d.pairing_code);
    return { exists: true, unpaired: true, playlistAssigned: false };
  }

  playlistId = d.playlist_id;
  const playlistAssigned = !!playlistId;

  if (!playlistAssigned) {
    showWaitingForPlaylist();
  }

  return {  exists: true, 
			unpaired: false, 
			playlistAssigned,
			projectionMode: d.projection_mode || "auto"
			
		};
}

// ------------------------------
// POLLING DOPO REGISTRAZIONE (PAIRING + PLAYLIST)
// ------------------------------
async function pollPairingAndStart() {
  if (!supabase || !displayId) return;

  logInfo("Inizio polling pairing/playlist per displayId:", displayId);

  const interval = setInterval(async () => {
    const { data: d, error: err } = await supabase
      .from("displays")
      .select("*")
      .eq("id", displayId)
      .maybeSingle();

    if (err) {
      logError("Errore durante il polling pairing:", err);
      return;
    }

    if (!d) {
      logError("Display non trovato durante il polling pairing");
      return;
    }

    if (d.pairing_code) {
      return; // ancora non associato
    }

    logInfo("Display associato!");

    if (!d.playlist_id) {
      logInfo("Display associato ma playlist NON ancora assegnata");
      showWaitingForPlaylist();
      return;
    }

    logInfo("Playlist assegnata:", d.playlist_id);
    clearInterval(interval);
    playlistId = d.playlist_id;
    startPlayer();
  }, PAIRING_POLL_INTERVAL_MS);
}

// ------------------------------
// REGISTRAZIONE NUOVO DISPLAY (via backend)
// ------------------------------
async function registerDisplay() {
  logInfo("Nessun displayId locale → chiedo registrazione al backend...");

  const resp = await fetch(`${BACKEND_BASE_URL}/api/register-display`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceInfo: {} }),
  });

  if (!resp.ok) {
    const text = await resp.text();
    logError("Errore register-display:", text);
    throw new Error("Impossibile registrare display");
  }

  const { displayId: newId, pairing_code, token } = await resp.json();

  // Salva displayId su file
  config.displayId = newId;
  saveConfig(config);
  displayId = newId;

  logInfo("Display registrato dal backend, ID:", displayId, "pairing_code:", pairing_code);

  // Crea client Supabase con JWT
  supabase = createSupabaseClientWithToken(token);

  // Mostra QR code di pairing
  await showPairingCode(pairing_code);

  // Inizia il polling finché non viene associato e non ha playlist
  await pollPairingAndStart();
}

// ------------------------------
// POLLING PLAYLIST ASSIGNMENT (display già associato)
// ------------------------------
async function waitForPlaylistAssignment() {
  if (!supabase || !displayId) return;

  logInfo("In attesa che venga assegnata una playlist...");

  const interval = setInterval(async () => {
    const { data: d, error } = await supabase
      .from("displays")
      .select("playlist_id")
      .eq("id", displayId)
      .maybeSingle();

    if (error) {
      logError("Errore polling playlist assignment:", error);
      return;
    }

    if (d && d.playlist_id) {
      logInfo("Playlist assegnata:", d.playlist_id);
      clearInterval(interval);
      playlistId = d.playlist_id;
      startPlayer();
    }
  }, PLAYLIST_ASSIGN_POLL_INTERVAL_MS);
}

// ------------------------------
// HEARTBEAT
// ------------------------------
async function heartbeat() {
  if (!supabase || !displayId) return;

  
  const date = new Date().toISOString();
  console.log("mado heartbeat:", date);

  const { error } = await supabase
    .from("displays")
    .update({ last_seen_at: date })
    .eq("id", displayId);

  if (error) {
    logError("Errore heartbeat:", error);
  }
}

// ------------------------------
// PRELOAD MEDIA
// ------------------------------
function preloadMediaForPlaylist(items) {
  preloadedMedia.clear();

  items.forEach((item) => {
    const contentRel = item?.contents;
    if (!contentRel) return;

    const url = contentRel.url;
    const type = contentRel.type;
    if (!url || !type) return;

    try {
      if (type === "image" || type === "immagine") {
        const img = new Image();
        img.src = url;
        preloadedMedia.set(item.id, img);
      } else if (type === "video") {
        const video = document.createElement("video");
        video.src = url;
        video.preload = "auto";
        preloadedMedia.set(item.id, video);
      }
    } catch (e) {
      logError("Errore preload media per", url, e);
    }
  });
}

// ------------------------------
// CARICA PLAYLIST
// ------------------------------
async function loadPlaylist() {
  if (!supabase) {
    logError("loadPlaylist: supabase non inizializzato");
    playlist = [];
    return;
  }

  if (!playlistId) {
    logInfo("Nessun playlistId associato al display");
    playlist = [];
    return;
  }

  // Alias della relazione FK in "contents" per coerenza nel codice
  const { data, error } = await supabase
    .from("playlist_items")
    .select("id, position, duration_seconds, playlist_id, contents:playlist_items_content_id_fkey(*)")
    .eq("playlist_id", playlistId)
    .order("position", { ascending: true });

  if (error) {
    logError("Errore loadPlaylist:", error);
    playlist = [];
    return;
  }

  playlist = data || [];
  currentIndex = 0;

  logInfo("Playlist caricata, items:", playlist.length);

  if (playlist.length === 0) {
    showEmptyPlaylist();
    return;
  }

  preloadMediaForPlaylist(playlist);
}

// ------------------------------
// COMANDI REMOTI
// ------------------------------
async function checkCommands() {
  if (!supabase || !displayId) return;

  const { data: commands, error } = await supabase
    .from("commands")
    .select("*")
    .eq("display_id", displayId)
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error) {
    logError("Errore checkCommands:", error);
    return;
  }

  if (!commands || !commands.length) return;

  for (const cmd of commands) {
    try {
      if (cmd.type === "refresh") {
        logInfo("Comando: refresh");
        window.location.reload();
      }

      if (cmd.type === "reloadPlaylist") {
        logInfo("Comando: reloadPlaylist");
        await loadPlaylist();
        restartRenderLoop();
      }

      if (cmd.type === "assignPlaylist") {
        logInfo("Comando: assignPlaylist", cmd.payload);
        if (cmd.payload && cmd.payload.playlist_id) {
          playlistId = cmd.payload.playlist_id;
          await loadPlaylist();
          restartRenderLoop();
        }
      }

      if (cmd.type === "reboot") {
        logInfo("Comando: reboot");
        // Qui eventualmente puoi integrare IPC con Electron per rebootare l'app
      }

      const { error: errUpdate } = await supabase
        .from("commands")
        .update({
          status: "done",
          executed_at: new Date().toISOString(),
        })
        .eq("id", cmd.id);

      if (errUpdate) {
        logError("Errore update comando:", errUpdate);
      }
    } catch (e) {
      logError("Errore esecuzione comando:", cmd.type, e);
    }
  }
}

// ------------------------------
// RENDER LOOP
// ------------------------------
function clearRenderTimeout() {
  if (renderTimeout) {
    clearTimeout(renderTimeout);
    renderTimeout = null;
  }
}

function restartRenderLoop() {
  clearRenderTimeout();
  currentIndex = 0;
  renderLoop();
}

function getFitMode(type, contentRel) {
  // Se l’utente ha scelto una modalità specifica → usala
  if (projectionMode !== "auto") return projectionMode;

  // Modalità AUTO (smart)
  const displayRatio = window.innerWidth / window.innerHeight;

  let contentRatio = null;
  if (contentRel.width && contentRel.height) {
    contentRatio = contentRel.width / contentRel.height;
  }

  // Se non conosciamo le dimensioni del contenuto → fallback
  if (!contentRatio) return "cover";

  const diff = Math.abs(displayRatio - contentRatio);

  // Se i ratio sono quasi uguali → riempi tutto
  if (diff < 0.1) return "cover";

  // Altrimenti → mantieni tutto visibile
  return "contain";
}


function renderLoop(iteration = 0) {
  if (playlist.length === 0) {
    logInfo("renderLoop: playlist vuota");
    return;
  }

  // safety: se ho girato tutta la playlist senza trovare contenuti validi → esco
  if (iteration >= playlist.length) {
    logError("renderLoop: nessun item con contents validi, stop loop");
    showEmptyPlaylist();
    return;
  }

  const item = playlist[currentIndex];
  const contentRel = item?.contents;

  if (!item || !contentRel) {
    logError("renderLoop: item senza contents, passo al prossimo");
    currentIndex = (currentIndex + 1) % playlist.length;
    renderLoop(iteration + 1);
    return;
  }

  const type = contentRel.type;
  const url = contentRel.url;
  const durationSeconds = item.duration_seconds || 10;
  const safeDuration = Math.max(durationSeconds, 1);

  if (!url) {
    logError("renderLoop: contenuto senza url, passo al prossimo");
    currentIndex = (currentIndex + 1) % playlist.length;
    renderLoop(iteration + 1);
    return;
  }

  let mediaHtml = "";

  const fitMode = getFitMode(type, contentRel);

  if (type === "image" || type === "immagine") {
    mediaHtml = `
      <img src="${url}"
           style="width:100%;height:100%;object-fit:${fitMode};background:black;">
    `;
  } else if (type === "video") {
    mediaHtml = `
      <video src="${url}" autoplay muted loop
             style="width:100%;height:100%;object-fit:${fitMode};background:black;">
      </video>
    `;
  } else {
    mediaHtml = `
      <div style="
        color:white;
        display:flex;
        align-items:center;
        justify-content:center;
        height:100vh;
        font-family:-apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      ">
        Contenuto non supportato (${type})
      </div>
    `;
  }

  setPlayerContent(mediaHtml);

  renderTimeout = setTimeout(() => {
    currentIndex = (currentIndex + 1) % playlist.length;
    renderLoop();
  }, safeDuration * 1000);
}

// ------------------------------
// AVVIO PLAYER (dopo pairing + playlist assegnata)
// ------------------------------
async function startPlayer() {
  logInfo("Avvio player, displayId:", displayId, "playlistId:", playlistId);

  clearRenderTimeout();

  if (heartbeatInterval) clearInterval(heartbeatInterval);
  if (commandsInterval) clearInterval(commandsInterval);

  heartbeatInterval = setInterval(heartbeat, HEARTBEAT_INTERVAL_MS);
  commandsInterval = setInterval(checkCommands, COMMANDS_INTERVAL_MS);

  await loadPlaylist();

  if (playlist.length > 0) {
    renderLoop();
  }
}

// ------------------------------
// BOOTSTRAP
// ------------------------------
(async () => {
  try {
    // 0) (facoltativo) pulizia sessioni vecchie
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.clear();
      }
    } catch (e) {
      // in Electron può non esserci localStorage qui, nessun problema
    }

    // 1) Se NON ho displayId → registro un nuovo display tramite backend
    if (!displayId) {
      await registerDisplay();
      return;
    }

    // 2) Se ho già displayId → prendo un token JWT dal backend e parto
    logInfo("DisplayId trovato nel config:", displayId);

    const resp = await fetch(`${BACKEND_BASE_URL}/api/display-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ displayId }),
    });

    if (!resp.ok) {
      logError("Errore ottenendo display-token:", await resp.text());
      // se il backend dice che il display non esiste più, resetta e riparti da zero
      config.displayId = null;
      saveConfig(config);
      displayId = null;
      await registerDisplay();
      return;
    }

    const { token } = await resp.json();
    console.log("[PLAYER] TOKEN RICEVUTO:", token);

    supabase = createSupabaseClientWithToken(token);

    const info = await loadDisplayInfo();
    projectionMode = info.projectionMode;

    if (!info.exists) {
      logInfo("Display non trovato su Supabase, ricomincio da zero");
      config.displayId = null;
      saveConfig(config);
      displayId = null;
      await registerDisplay();
      return;
    }

    if (info.unpaired) {
      logInfo("Display ancora non associato, QR mostrato, in attesa di pairing...");
      await pollPairingAndStart();
      return;
    }

    if (!info.playlistAssigned) {
      await waitForPlaylistAssignment();
      return;
    }

    await startPlayer();
  } catch (e) {
    logError("Errore critico in bootstrap player:", e);
    const html = `
      <div style="
        color:white;
        display:flex;
        flex-direction:column;
        align-items:center;
        justify-content:center;
        height:100vh;
        gap:12px;
        font-family:-apple-system, BlinkMacSystemFont, system-ui, sans-serif;
        text-align:center;
        padding:0 24px;
      ">
        <div style="font-size:1.2rem; font-weight:600;">Errore di avvio player</div>
        <div style="font-size:0.95rem; opacity:0.75; max-width:480px;">
          Verifica la connessione di rete e le impostazioni del backend, poi riavvia l'applicazione.
        </div>
      </div>
    `;
    setPlayerContent(html);
  }
})();

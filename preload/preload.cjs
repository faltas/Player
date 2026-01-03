const { contextBridge, ipcRenderer } = require("electron");
const QRCode = require("qrcode");
const configFile = require("./config/config.cjs");
const { Env } = require("./config/env.cjs");
const { initSupabase } = require("./supabaseClient.cjs");
const fs = require("fs");
const path = require("path");
const os = require("os");

// ------------------------------
// CACHE
// ------------------------------

const userDataPath = path.join(os.homedir(), "DigitalSignageCache");
const CACHE_DIR = path.join(userDataPath, "contents");

if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

async function cacheContent(url, id) {
  const filePath = path.join(CACHE_DIR, id);
  if (fs.existsSync(filePath)) return filePath;

  const response = await fetch(url);
  const buffer = await response.arrayBuffer();
  fs.writeFileSync(filePath, Buffer.from(buffer));

  return filePath;
}

async function getCachedContent(content) {
  const filePath = path.join(CACHE_DIR, content.id);
  if (fs.existsSync(filePath)) return filePath;
  return await cacheContent(content.url, content.id);
}

function deleteCachedContent(contentId) {
  const filePath = path.join(CACHE_DIR, contentId);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

// ------------------------------
// SUPABASE: inizializzazione UNA SOLA VOLTA
// ------------------------------

const env = Env();
const supabase = initSupabase(env.SUPABASE_LINK, env.ANON_KEY, null);

// ------------------------------
// API esposte al renderer
// ------------------------------

contextBridge.exposeInMainWorld("Config", {
  loadConfig: () => configFile.loadConfig(),
  saveConfig: (cfg) => configFile.saveConfig(cfg)
});

contextBridge.exposeInMainWorld("QR", {
  Code: (paringCode) => QRCode.toDataURL(paringCode)
});

contextBridge.exposeInMainWorld("supabaseAPI", {

  //  Il renderer usa SEMPRE questo client
  getClient: () => supabase,

  //  Aggiorna solo il token, NON reinizializza Supabase
  setAuthToken: async (token) => {
    supabase.rest.headers["x-player-token"] = token;
    supabase.realtime.headers["x-player-token"] = token;
  },

  fetchDisplayInfo: async (displayId) => {
    return supabase.from("displays").select("*").eq("id", displayId).single();
  },

  fetchScreensInfo: async (displayId) => {
    return supabase.from("display_screens").select("*").eq("display_id", displayId);
  },

  updateDisplayInfo: async (displayId, screen_count) => {
    const { data, error } = await supabase
      .from("displays")
      .update({ screen_count })
      .eq("id", displayId);
    return error;
  },

  fetchPlaylist: async (playlistId) => {
    return supabase.from("playlist_items")
      .select(`id,position, duration_seconds, playlist_id, contents:playlist_items_content_id_fkey(*)`)
      .eq("playlist_id", playlistId)
      .order("position", { ascending: true });
  },

  InsertScreens: async (displayId, screenInfo) => {
    const { data, error } = await supabase
      .from("display_screens")
      .insert({
        display_id: displayId,
        hardware_id: screenInfo.hardware_id,
        width: screenInfo.width,
        height: screenInfo.height,
        is_primary: screenInfo.is_primary,
        screen_index: screenInfo.screen_index
      })
      .select()
      .single();
    return { error };
  },

  DeleteScreen: async (screenId) => {
    const { data, error } = await supabase
      .from("display_screens")
      .delete()
      .eq("id", screenId);
    return error;
  },

  Env: () => env,

  getCachedContent: (content) => getCachedContent(content),
  deleteCachedContent: (contentId) => deleteCachedContent(contentId)
});

// ------------------------------
// REALTIME API
// ------------------------------

contextBridge.exposeInMainWorld("SupaRT", {

  onDisplayRowChange: (displayId, callback) => {
    return supabase
      .channel(`display:${displayId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "displays", filter: `id=eq.${displayId}` },
        (payload) => callback(payload)
      )
      .subscribe();
  },

  onPlayListRowChange: (playlistId, callback) => {
    return supabase
      .channel(`playlist:${playlistId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "playlist_items", filter: `playlist_id=eq.${playlistId}` },
        (payload) => callback(payload)
      )
      .subscribe();
  },

  onPlayListDelete: (callback) => {
    return supabase
      .channel("playlist_items_delete")
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "playlist_items" },
        (payload) => callback(payload)
      )
      .subscribe();
  }
});

// ------------------------------
// SYSTEM EVENTS
// ------------------------------

contextBridge.exposeInMainWorld("System", {
  getDisplays: () => ipcRenderer.invoke("get-displays")
});

contextBridge.exposeInMainWorld("SystemEvents", {
  onDisplayAdded: (cb) => ipcRenderer.on("display-added", (_, d) => cb(d)),
  onDisplayRemoved: (cb) => ipcRenderer.on("display-removed", (_, d) => cb(d)),
  onDisplayChanged: (cb) => ipcRenderer.on("display-changed", (_, d) => cb(d)),
});

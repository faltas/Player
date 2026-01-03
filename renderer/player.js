import { PlayerState } from "./core/stateMachine.js";
import { PairingScreen, WaitingScreens } from "./components/Screens.js";
import { GetDisplayInfo } from "./core/displayInfo.js";
import { registerDisplayIfNeeded } from "./core/registerDisplay.js";
import { startRenderLoop } from "./core/renderEngine.js";
import { logInfo } from "./utils/logger.js";
import { matchPhysicalToLogicalDisplays } from "./core/MatchMultiDisplay.js";
import { setupRealtimeScreenEvents } from "./core/RealTimeDisplayChange.js"
import { RegScreens } from "./core/registerScreens.js"

(async () => {

  PlayerState.setMode("boot");
  const Env = window.supabaseAPI.Env();
  const config = window.Config.loadConfig();

  // 1) Registra il player (tabella displays)
  const registerTakk = await registerDisplayIfNeeded(Env, config);
  if (!registerTakk.displayId_Found) return window.location.reload();

  // 2) Carica info display principale (tabella displays)
  let DisplayInfo = await GetDisplayInfo(Env, config);
  if (!DisplayInfo.exists) {
    config.displayId = null;
    window.Config.saveConfig(config);
    return window.location.reload();
  }

  // 3) Listener realtime sul record principale del player
  window.SupaRT.onDisplayRowChange(config.displayId, async payload => {
    logInfo("EVENTO REALTIME ARRIVATO:", payload);
    const newInfo = await GetDisplayInfo(Env, config);
    if (!newInfo.unpaired) {
      PlayerState.setMode("waiting");
      await startAfterPairing(config, newInfo);
    }
  });

  // 4) Stato PAIRING
  if (DisplayInfo.unpaired) {
    PlayerState.setMode("pairing");
    document.getElementById("players").innerHTML =
      `<div class="screen" id="screen-main">${await PairingScreen(config.pairingCode)}</div>`;
    return;
  }

  // 5) Stato WAITING (nessuna playlist assegnata al player)
  if (!DisplayInfo.playlistAssigned) {
    PlayerState.setMode("waiting");
    document.getElementById("players").innerHTML =
      `<div class="screen" id="screen-main">${await WaitingScreens()}</div>`;
    return;
  }

  // 6) Stato PLAYING
  await startAfterPairing(config, DisplayInfo);

})();



async function startAfterPairing(config, DisplayInfo) {

  PlayerState.setMode("playing");

  // Sincronizza gli screen fisici ↔ cloud 
  await RegScreens(config, DisplayInfo);

  // Attiva listener realtime per aggiunta/rimozione display 
  setupRealtimeScreenEvents(config);

  // 1) Recupera gli screen logici dal cloud
  const { data: screens, error } = await window.supabaseAPI.fetchDisplayScreens(config.displayId);
  if (error) {
    logError("Errore caricando display_screens:", error);
    return;
  }

  if (!screens || screens.length === 0) {
    logInfo("Nessuno screen associato al player");
    return;
  }

  // 2) Recupera i display fisici da Electron
  const physicalDisplays = await window.System.getDisplays();

  // 3) Matching fisico ↔ logico
  const mapping = matchPhysicalToLogicalDisplays(physicalDisplays, screens);

  console.log("MAPPING:", mapping);

  // 4) Pulisci contenitore
  document.getElementById("players").innerHTML = "";

  // 5) Stato per ogni screen
  const screenPlayers = {};

  for (const entry of mapping) {

    const { physical, logical } = entry;

    // Se non c'è uno screen logico → schermo non assegnato
    if (!logical) {
      const container = document.createElement("div");
      container.id = `unassigned-${physical.id}`;
      container.className = "screen";
      container.innerHTML = `<div style="color:white;text-align:center;margin-top:20px;">Schermo non assegnato</div>`;
      document.getElementById("players").appendChild(container);
      continue;
    }

    // 5.1 Crea contenitore HTML per lo screen logico
    const container = document.createElement("div");
    container.id = `screen-${logical.id}`;
    container.className = "screen";
    document.getElementById("players").appendChild(container);

    // 5.2 Carica playlist dello screen
    const { data: playlist } = await window.supabaseAPI.fetchPlaylist(logical.playlist_id);

    // 5.3 Stato interno dello screen
    screenPlayers[logical.id] = {
      playlist,
      currentIndex: 0,
      renderTimeout: null,
      projectionMode: logical.projection_mode || "auto",
      container,
      physicalDisplay: physical
    };

    // 5.4 Avvia render loop
    startRenderLoop(
      screenPlayers[logical.id],
      html => container.innerHTML = html,
      logical.projection_mode
    );

    // 5.5 Listener realtime per playlist dello screen
    subscribeToPlaylistChangesForScreen(logical, screenPlayers[logical.id]);
  }
}

function subscribeToPlaylistChangesForScreen(screen, playerState) {

  const playlistId = screen.playlist_id;

  // INSERT / UPDATE
  window.SupaRT.onPlayListRowChange(playlistId, async () => {
    logInfo(`Playlist ${playlistId} modificata, ricarico…`);

    const { data: newPlaylist } = await window.supabaseAPI.fetchPlaylist(playlistId);

    playerState.playlist = newPlaylist;
    playerState.currentIndex = 0;

    startRenderLoop(
      playerState,
      html => playerState.container.innerHTML = html,
      playerState.projectionMode
    );
  });

  // DELETE
  window.SupaRT.onPlayListDelete(async (item) => {
    logInfo("Item eliminato dalla playlist:", item.old.id);

    window.supabaseAPI.deleteCachedContent(item.old.id);

    const { data: newPlaylist } = await window.supabaseAPI.fetchPlaylist(playlistId);

    playerState.playlist = newPlaylist;
    playerState.currentIndex = 0;

    startRenderLoop(
      playerState,
      html => playerState.container.innerHTML = html,
      playerState.projectionMode
    );
  });
}

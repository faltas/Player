import { logInfo, logError } from "../utils/logger.js";

export function setupRealtimeScreenEvents(config) {

  // 🔵 DISPLAY AGGIUNTO
  window.SystemEvents.onDisplayAdded(async (p) => {
    logInfo("Nuovo display collegato:", p.id);

    const screenInfo = {
      hardware_id: p.id,
      screen_index: p.isPrimary ? 0 : null,
      width: p.size.width,
      height: p.size.height,
      is_primary: p.isPrimary,
      resolution: `${p.size.width}x${p.size.height}`
    };

    await window.supabaseAPI.InsertScreens(config.displayId, screenInfo);
    logInfo("Screen registrato nel cloud:", p.id);
  });

  // 🔴 DISPLAY RIMOSSO
  window.SystemEvents.onDisplayRemoved(async (p) => {
    logInfo("Display scollegato:", p.id);

    const { data: logicalScreens } = await window.supabaseAPI.fetchScreensInfo(config.displayId);

    const screen = logicalScreens.find(s => s.hardware_id === p.id);
    if (screen) {
      await window.supabaseAPI.DeleteScreen(screen.id);
      logInfo("Screen rimosso dal cloud:", screen.id);
    }
  });

  // 🟡 DISPLAY CAMBIATO (risoluzione, primary, ecc.)
  window.SystemEvents.onDisplayChanged(async (p) => {
    logInfo("Display modificato:", p.id);

    const { data: logicalScreens } = await window.supabaseAPI.fetchScreensInfo(config.displayId);

    const screen = logicalScreens.find(s => s.hardware_id === p.id);
    if (screen) {
      await window.supabaseAPI.UpdateScreen(screen.id, {
        width: p.size.width,
        height: p.size.height,
        is_primary: p.isPrimary,
        resolution: `${p.size.width}x${p.size.height}`
      });

      logInfo("Screen aggiornato nel cloud:", screen.id);
    }
  });
}

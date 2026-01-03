import { logInfo, logError } from "../utils/logger.js";

export async function RegScreens(config, displayInfo) {

  // 1. Leggi i display fisici
  const physicalDisplays = await window.System.getDisplays();

  logInfo("Display fisici rilevati:", physicalDisplays.length);

  // 2. Se non ci sono screen registrati nel cloud
  if (!displayInfo.screen_count) {
    let error = await window.supabaseAPI.updateDisplayInfo(config.displayId, physicalDisplays.length)
    logInfo("Nessuno screen registrato. Procedo a registrarli...");
    let screenInfo = null;
    
    for (const p of physicalDisplays) {
        screenInfo = { hardware_id: p.id,
                       screen_index: p.isPrimary ? 0 : null,
                       resolution: `${p.width}x${p.height}`,
                       width: p.width,
                       height: p.height,
                       is_primary: p.isPrimary };

        error = await window.supabaseAPI.InsertScreens(config.displayId, screenInfo);
        if (error) logError("Errore creazione screen:", error);
    }

    return;
  }

  // 3. Se esistono già screen nel cloud → fai matching
  const { data: logicalScreens } = await window.supabaseAPI.fetchScreensInfo(onfig.displayId)


  // 4. Trova quelli scollegati
  const physicalIds = physicalDisplays.map(d => d.id);
  const logicalIds = logicalScreens.map(s => s.hardware_id);

  for (const logical of logicalScreens) {
    if (!physicalIds.includes(logical.hardware_id)) {
      logInfo("Rimuovo screen scollegato:", logical.hardware_id);
      await window.supabaseAPI.DeleteScreen(logical.id)
    }
  }

  // 5. Trova quelli nuovi
    for (const p of physicalDisplays) {
    const screenInfo = {
        hardware_id: p.id,
        screen_index: p.isPrimary ? 0 : null,
        width: p.size.width,
        height: p.size.height,
        is_primary: p.isPrimary,
        resolution: `${p.size.width}x${p.size.height}`
    };

    if (!logicalIds.includes(p.id)) {
        logInfo("Aggiungo nuovo screen:", p.id);
        await window.supabaseAPI.InsertScreens(config.displayId, screenInfo);
    }
}
}

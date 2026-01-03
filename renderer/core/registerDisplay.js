import { logInfo, logError } from "../utils/logger.js";

export async function registerDisplayIfNeeded(env, config) {

  if (config.displayId) {
    logInfo("Trovato DisplayId:", config.displayId, "salto procedura di registrazione");
    return {displayId_Found: true, config: config};
  }

  logInfo("DisplayId è null → richiedo registrazione al backend");

  const resp = await fetch(env.REGISTER_DISPLAY_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceInfo: {} })
  });

  if (!resp.ok) {
    logError("Errore durante la registrazione del display");
    throw new Error("Impossibile registrare display");
  }

  const { displayId, pairing_code } = await resp.json();

  logInfo("Registrato nel backend correttamente con displayID:", displayId, "pairing code:", pairing_code);

  const newConfig = {
    ...config,
    displayId,
    pairingCode: pairing_code,
  };

  window.Config.saveConfig(newConfig);

  // IMPORTANTE: interrompi l’esecuzione PRIMA del reload
  return {displayId_Found: false, config: null};
}

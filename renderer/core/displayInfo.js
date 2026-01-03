import { logInfo, logError } from "../utils/logger.js";

export async function GetDisplayInfo(Env, config) {
  
  let result = null;
  logInfo("Carico configurazione display dal cloud");
  
  const resp = await fetch(Env.DISPLAY_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ displayId: config.displayId }),
  });

  if (!resp.ok) {
    logError("Errore ottenendo display-token:", await resp.text());
    // se il backend dice che il display non esiste più, resetta e riparti da zero
    config.displayId = null;
    window.config.saveConfig(config);
    return result;
  }

  const { token } = await resp.json();
  
  logInfo("Ricevuto token dal backend, inizializzo comunicazione autenticata");
  
  await window.supabaseAPI.setAuthToken(token);

  
  logInfo("Richiedo al cloud la mia configurazione");
  // 2) Carica info display
  const { data: display, error } = await window.supabaseAPI.fetchDisplayInfo(config.displayId);

  if (error) {
    logError("Errore nell'acquisire playerifo: ", error, "setto playerid a null e ritento");
	  result = { exists: false, unpaired: true, screen_count: 0, token: token};
    return result;
  }

  if (!display) {
    logError("player non trovato per id:", config.displayId);
    result =  { exists: false, unpaired: true, screen_count: 0, token: token};
    return result;
  }

  if (display.pairing_code) {
    logInfo("player esistente ma NON associato, pairing_code:", display.pairing_code);
    result =  { exists: true, unpaired: true, screen_count: 0, token: token};
    return result;
  }
    
  result =  {  exists: true, unpaired: false, screen_count: display.screen_count, token: token };
  return result;
}


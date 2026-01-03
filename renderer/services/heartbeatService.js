import { logInfo, logError } from "../utils/logger.js";

export function startHeartbeat(env, displayId) {
  const intervalMs = env.HEARBEAT_MS;

  const sendBeat = async () => {
    try {
      await fetch(env.HEARTBEAT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayId, ts: new Date().toISOString() })
      });
      logInfo("Heartbeat inviato");
    } catch (err) {
      logError("Errore heartbeat:", err);
    }
  };

  sendBeat();
  setInterval(sendBeat, intervalMs);
}

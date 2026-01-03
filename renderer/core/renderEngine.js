import { ImageRenderer } from "../components/ImageRenderer.js";
import { VideoRenderer } from "../components/VideoRenderer.js";
import { logInfo, logError } from "../utils/logger.js";

export function startRenderLoop(state, setPlayerContent, projectionMode) {

  async function loop() {
    if (!state.playlist || state.playlist.length === 0) return;

    const item = state.playlist[state.currentIndex];
    const content = item.contents;

    logInfo("ITEM:", item);
    logInfo("CONTENT:", content);

    if (!content) {
      state.currentIndex = (state.currentIndex + 1) % state.playlist.length;
      return loop();
    }

    // Normalizza il tipo
    const type = content.type?.toLowerCase();
	
    // Recupera il percorso locale dalla cache
    let localPath;
    try {
      localPath = await window.supabaseAPI.getCachedContent(content);
    } catch (err) {
      logError("Errore caricamento contenuto in cache:", err);
      state.currentIndex = (state.currentIndex + 1) % state.playlist.length;
      return loop();
    }

    let html = "";
    const fit = getFitMode(type, content, projectionMode)

    if (type === "immagine" || type === "image") {
      html = ImageRenderer(localPath, fit);
    } else if (type === "video") {
      html = VideoRenderer(localPath, fit);
    } else {
      logError("Tipo contenuto non supportato:", type);
      state.currentIndex = (state.currentIndex + 1) % state.playlist.length;
      return loop();
    }

    setPlayerContent(html);

    state.renderTimeout = setTimeout(() => {
      state.currentIndex = (state.currentIndex + 1) % state.playlist.length;
      loop();
    }, (item.duration_seconds || 10) * 1000);
  }

  loop();
}


function getFitMode(type, contentRel, projectionMode) {
  // 1️Se l’utente ha scelto una modalità specifica → usala SEMPRE
  // (cover, contain, fill, none)
  if (projectionMode && projectionMode !== "auto") {
    return projectionMode;
  }

  // 2️Modalità AUTO (smart)
  const displayRatio = window.innerWidth / window.innerHeight;

  let contentRatio = null;
  if (contentRel?.width && contentRel?.height) {
    contentRatio = contentRel.width / contentRel.height;
  }

  // 3 Se non conosciamo le dimensioni → fallback intelligente
  if (!contentRatio) {
    // Per i video è più sicuro contain (evita zoom e tagli)
    if (type === "video") return "contain";
    // Per le immagini → cover è più elegante
    return "cover";
  }

  const diff = Math.abs(displayRatio - contentRatio);

  // 4️Se i ratio sono quasi uguali → riempi tutto
  if (diff < 0.1) return "cover";

  // 5 Se il contenuto è molto più largo o più alto → mantieni tutto visibile
  return "contain";
}

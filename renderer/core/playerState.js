export function createInitialState({ playlist, displayInfo }) {
  return {
    playlist,
    displayInfo,
    currentIndex: 0,
    renderTimeout: null,
    status: "playing", // "waiting", "error", "paused"
    lastHeartbeat: null
  };
}

export function nextItem(state) {
  state.currentIndex = (state.currentIndex + 1) % state.playlist.items.length;
  return state;
}

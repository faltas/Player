export const PlayerState = {
  mode: "boot",

  setMode(newMode) {
    console.log(`[STATE] ${this.mode} → ${newMode}`);
    this.mode = newMode;
  }
};

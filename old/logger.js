import fs from "fs";
import path from "path";

const logFile = path.join(process.cwd(), "player.log");

// Sovrascrive il file ad ogni avvio
fs.writeFileSync(logFile, "=== PLAYER LOG START ===\n", "utf8");

export function log(...args) {
  const line = args.map(a => (typeof a === "object" ? JSON.stringify(a) : a)).join(" ");
  fs.appendFileSync(logFile, line + "\n", "utf8");
  console.log(line);
}

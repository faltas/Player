const { app, BrowserWindow, screen, ipcMain } = require("electron");
const path = require("path");
const { exec } = require("child_process");

ipcMain.handle("get-displays", () => {
  return screen.getAllDisplays().map(d => ({
    id: d.id,
    width: d.size.width,
    height: d.size.height,
    scaleFactor: d.scaleFactor,
    rotation: d.rotation,
    x: d.bounds.x,
    y: d.bounds.y,
    isPrimary: d.id === screen.getPrimaryDisplay().id
  }));
});

function createWindow() {
  const win = new BrowserWindow({
    fullscreen: true,
    kiosk: true,
    autoHideMenuBar: true,
	webPreferences: {
	  preload: path.join(__dirname, "preload/preload.cjs"),
	  nodeIntegration: false,
	  contextIsolation: true,
	  sandbox: false
}

  });

  win.loadFile("renderer/index.html");
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});


app.whenReady().then(() => {
  screen.on("display-added", (event, display) => {
    mainWindow.webContents.send("display-added", display);
  });

  screen.on("display-removed", (event, display) => {
    mainWindow.webContents.send("display-removed", display);
  });

  screen.on("display-metrics-changed", (event, display, changedMetrics) => {
    mainWindow.webContents.send("display-changed", { display, changedMetrics });
  });
});


app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});



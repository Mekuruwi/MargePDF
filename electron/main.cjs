const { app, BrowserWindow, ipcMain, shell } = require("electron");
const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");

const APP_ROOT = path.resolve(__dirname, "..");
const GITHUB_REPO = "Mekuruwi/MargePDF";
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
};

let server = null;
let mainWindow = null;

function parseVersion(raw) {
  const cleaned = String(raw || "").trim().replace(/^v/i, "").split("-")[0];
  return cleaned.split(".").map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  });
}

function isNewerVersion(candidate, current) {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          "User-Agent": `MargePDF/${app.getVersion()}`,
          Accept: "application/vnd.github+json",
        },
        timeout: 8000,
      },
      (res) => {
        const status = res.statusCode || 0;
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          if (status < 200 || status >= 300) {
            reject(new Error(`GitHub respondeu com status ${status}`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("Tempo limite excedido ao verificar atualizações"));
    });
    req.on("error", reject);
  });
}

async function checkForUpdates() {
  const currentVersion = app.getVersion();
  try {
    const release = await fetchJson(LATEST_RELEASE_API);
    const latestTag = String(release.tag_name || "").trim();
    const latestVersion = latestTag.replace(/^v/i, "");
    const exeAsset = Array.isArray(release.assets)
      ? release.assets.find((asset) => String(asset.name || "").toLowerCase().endsWith(".exe"))
      : null;

    return {
      ok: true,
      hasUpdate: Boolean(latestVersion && isNewerVersion(latestVersion, currentVersion)),
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      releaseName: release.name || latestTag || `v${currentVersion}`,
      releaseUrl: release.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`,
      downloadUrl: exeAsset?.browser_download_url || release.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`,
      notes: String(release.body || "").trim(),
    };
  } catch (err) {
    return {
      ok: false,
      hasUpdate: false,
      currentVersion,
      error: err?.message || "Não foi possível verificar atualizações agora.",
    };
  }
}

function registerIpcHandlers() {
  const presetFile = path.join(app.getPath("userData"), "presets.json");
  const themeFile = path.join(app.getPath("userData"), "theme.txt");
  ipcMain.handle("app:read-theme", async () => {
    try { return await fs.promises.readFile(themeFile, "utf8"); }
    catch (error) { if (error.code === "ENOENT") return "system"; throw error; }
  });
  ipcMain.handle("app:write-theme", async (_event, theme) => {
    if (!["system", "light", "dark"].includes(theme)) throw new TypeError("Tema inválido");
    await fs.promises.mkdir(path.dirname(themeFile), { recursive: true });
    await fs.promises.writeFile(themeFile, theme, "utf8");
  });
  ipcMain.handle("app:read-presets", async () => {
    try {
      return JSON.parse(await fs.promises.readFile(presetFile, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  });
  ipcMain.handle("app:write-presets", async (_event, presets) => {
    if (!Array.isArray(presets)) throw new TypeError("Predefinições inválidas");
    await fs.promises.mkdir(path.dirname(presetFile), { recursive: true });
    await fs.promises.writeFile(presetFile, JSON.stringify(presets), "utf8");
  });
  ipcMain.handle("app:get-version", () => app.getVersion());
  ipcMain.handle("app:check-update", () => checkForUpdates());
  ipcMain.handle("app:open-external", (_event, rawUrl) => {
    try {
      const parsed = new URL(String(rawUrl || ""));
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return shell.openExternal(parsed.toString());
      }
    } catch {
      // ignora URL inválida
    }
    return false;
  });
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      const relativePath = urlPath === "/" ? "index.html" : decodeURIComponent(urlPath).replace(/^\/+/, "");
      const filePath = path.resolve(APP_ROOT, relativePath);

      if (!filePath.startsWith(APP_ROOT)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Acesso negado");
        return;
      }

      fs.stat(filePath, (statErr, stats) => {
        if (statErr || !stats.isFile()) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Arquivo não encontrado");
          return;
        }

        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
          "Cache-Control": "no-store",
        });
        fs.createReadStream(filePath).pipe(res);
      });
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(address.port);
    });
  });
}

async function createWindow() {
  const port = await startStaticServer();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 560,
    title: "MargePDF",
    backgroundColor: "#eef1f4",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/`);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (server) {
    server.close();
    server = null;
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});

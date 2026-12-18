// Shared by the owner shortcut and the offline Windows distribution.
const path = require("node:path");
const fs = require("node:fs");
const net = require("node:net");
const { createHash } = require("node:crypto");
const { execFileSync, spawn } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");

const root = path.resolve(__dirname, "..");
const installation = path.join(root, "installation.json");
const client = fs.existsSync(installation);
const [action, requested, portArg = "3000", shortcutPath] = process.argv.slice(2);
const id = client && requested === "@clinic"
  ? JSON.parse(fs.readFileSync(installation, "utf8")).clinicId : requested;
const desktop = client && action === "desktop";
const settingsDir = path.join(root, "data", "local-clinic", "system");
const portFile = path.join(settingsDir, "port.json");
const origin = port => "http://127.0.0.1:" + port;
const key = createHash("sha256").update(root.toLowerCase()).digest("hex");

function installShortcut() {
  // Pass paths as data, including non-ASCII desktop paths.
  const command = `
    $ErrorActionPreference = 'Stop'
    $target = $env:WISAL_SHORTCUT
    if (!$target) {
      $target = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) $env:WISAL_FILENAME
    }
    $folder = [IO.Path]::GetDirectoryName($target)
    $name = [guid]::NewGuid().ToString() + '.lnk'
    $temp = Join-Path $folder $name
    try {
      [IO.File]::WriteAllBytes($temp, [byte[]]@())
      $link = (New-Object -ComObject Shell.Application).NameSpace($folder).ParseName($name).GetLink
      $link.Path = $env:WISAL_TARGET
      $link.Arguments = $env:WISAL_ARGS
      $link.WorkingDirectory = $env:WISAL_ROOT
      $link.SetIconLocation($env:WISAL_ICON, 0)
      $link.Description = 'Wisal'
      $link.Save($temp)
      Move-Item -LiteralPath $temp -Destination $target -Force
    } finally {
      if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
    }
  `;
  if (shortcutPath) {
    if (path.extname(shortcutPath).toLowerCase() !== ".lnk") throw Error("Expected a .lnk file");
    fs.mkdirSync(path.dirname(shortcutPath), { recursive: true });
  }
  const exe = fs.existsSync(path.join(root, "Wisal.exe"))
    ? path.join(root, "Wisal.exe") : path.resolve(root, "..", "Wisal.exe");
  if (client && !fs.existsSync(exe)) throw Error("Missing Wisal.exe");
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], {
    windowsHide: true, timeout: 15000,
    env: { ...process.env, WISAL_ROOT: client ? path.dirname(exe) : root,
      WISAL_TARGET: client ? exe : process.execPath,
      WISAL_ICON: client ? exe : path.join(root, "public", "wisal.ico"),
      WISAL_ARGS: client ? "" : `"${__filename}" open ${id} ${portArg}`,
      WISAL_SHORTCUT: shortcutPath ? path.resolve(shortcutPath) : "",
      WISAL_FILENAME: `Wisal-${id}.lnk` },
  });
}

async function running(port) {
  try {
    const response = await fetch(origin(port) + "/api/health", {
      redirect: "error", signal: AbortSignal.timeout(2500),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
      await response.body?.cancel();
      return false;
    }
    const health = await response.json();
    return health.app === "wisal" && health.installationKey === key;
  } catch { return false; }
}

function available(port, host) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", error => {
      if (port && ["EADDRINUSE", "EACCES"].includes(error.code)) resolve(null);
      else reject(error);
    });
    probe.listen({ port, host, exclusive: true }, () => {
      const selected = probe.address().port;
      probe.close(() => resolve(selected));
    });
  });
}

async function selectPort(preferred, host) {
  const ports = new Set();
  if (client) {
    try {
      const saved = JSON.parse(fs.readFileSync(portFile, "utf8")).port;
      if (Number.isInteger(saved) && saved >= 1024 && saved <= 65535) ports.add(saved);
    } catch { /* New installation */ }
  }
  ports.add(preferred);
  // The desktop supervisor owns a single server per installation. A second
  // launch signals it directly, so there's no need to contact unrelated apps.
  for (const port of ports) {
    if (await available(port, host)) return { port, reuse: false };
    if (!desktop && await running(port)) return { port, reuse: true };
  }
  return { port: await available(0, host), reuse: false };
}

function startServer(port, host) {
  if (client) {
    process.env.CLINIC_DATA_DIR = path.join(root, "data", "local-clinic");
    process.env.WISAL_LAN = host === "0.0.0.0" ? "1" : "0";
    if (desktop) {
      process.env.WISAL_LAUNCHER = "1";
      // Closing the desktop app also closes the pipe, even if Windows ends it.
      process.stdin.once("end", () => process.emit("SIGTERM"));
      process.stdin.resume();
    }
    process.env.HOSTNAME = host;
    process.env.PORT = String(port);
    process.chdir(root);
    require(path.join(root, "server.js"));
    return;
  }
  const built = fs.existsSync(path.join(root, ".wisal-build", "BUILD_ID"));
  const args = ["node_modules/next/dist/bin/next", ...(built ? ["start"] : ["dev", "--webpack"]),
    "--hostname", "127.0.0.1", "--port", String(port)];
  return spawn(process.execPath, args, { cwd: root, stdio: "inherit" });
}

async function main() {
  const preferred = Number(portArg);
  if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(id) || !Number.isInteger(preferred) || preferred < 1 || preferred > 65535)
    throw Error("Invalid clinic or port.");
  if (client && JSON.parse(fs.readFileSync(installation, "utf8")).clinicId !== id)
    throw Error("This shortcut belongs to another clinic.");
  if (action === "install") return installShortcut();
  if (!desktop && action !== "open" && action !== "serve") throw Error("Unknown action.");
  let host = "127.0.0.1";
  if (client) {
    const settings = path.join(settingsDir, "network.json");
    if (fs.existsSync(settings)) {
      const network = JSON.parse(fs.readFileSync(settings, "utf8"));
      if (network.version === 1 && network.lan === true) host = "0.0.0.0";
    }
  }
  const { port, reuse } = await selectPort(preferred, host);
  const url = origin(port) + (!client && id === "admin" ? "/admin" : "/c/" + id + "/dashboard");
  if (!reuse) {
    const server = startServer(port, host);
    const deadline = Date.now() + 60000;
    try {
      while (!(await running(port))) {
        if ((server && server.exitCode !== null) || Date.now() > deadline) throw Error("Could not start Wisal.");
        await sleep(400);
      }
    } catch (error) {
      server?.kill();
      throw error;
    }
  }
  if (client && !reuse) fs.writeFileSync(portFile, JSON.stringify({ port }));
  console.log(desktop ? "WISAL_READY " + url : url);
  if (action === "open") spawn("explorer.exe", [url], { stdio: "ignore" }).unref();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

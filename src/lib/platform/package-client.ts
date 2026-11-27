import "server-only";
import { cp, copyFile, mkdir, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  exists,
  fileLock,
  instanceDirectory,
  platformDirectory,
  readJson,
  recoverTransactions,
  writeJson,
} from "./filesystem";
import { getInstance, platformEvent } from "./instances";
import { issueOfflineLicense } from "./offline-license";
import { assertOwnerInstallation } from "./deployment";
import { ClinicError } from "./errors";

const exec = promisify(execFile);
export async function buildClientPackage(id: string) {
  await assertOwnerInstallation();
  if (process.platform !== "win32")
    throw new ClinicError(
      "حزم ويندوز تُجهّز من تثبيت ويندوز لتضمين بيئة التشغيل الصحيحة.",
    );
  const standalone = path.join(process.cwd(), ".next", "standalone");
  if (!(await exists(path.join(standalone, "server.js"))))
    throw new ClinicError("نفّذ npm run build أولًا لتجهيز ملفات نسخة العميل.");
  const instance = await getInstance(id);
  const access = await readJson<{ password: unknown }>(
    path.join(instanceDirectory(id), "access.json"),
  );
  if (!access.password)
    throw new ClinicError("جهّز كلمة مرور الطبيب قبل تصدير حزمة العميل.");
  const { installation, envelope } = await issueOfflineLicense(instance);
  const directory = path.join(
    platformDirectory,
    "system",
    "packages",
    `${id}-${randomUUID()}`,
  );
  const app = path.join(directory, `wisal-${id}`);
  await mkdir(app, { recursive: true });
  // An allow-list avoids copying the owner's data, environment files or other clients.
  for (const entry of ["server.js", "package.json", "node_modules", ".next"]) {
    const source = path.join(standalone, entry);
    if (await exists(source))
      await cp(source, path.join(app, entry), {
        recursive: true,
        dereference: true,
        filter: (candidate) => {
          const parts = path.relative(standalone, candidate).split(path.sep);
          return (
            !parts.some((part) => part.startsWith(".env")) &&
            !(parts[0] === ".next" && ["cache", "dev"].includes(parts[1]))
          );
        },
      });
  }
  await cp(
    path.join(process.cwd(), ".next", "static"),
    path.join(app, ".next", "static"),
    { recursive: true },
  );
  await cp(path.join(process.cwd(), "public"), path.join(app, "public"), {
    recursive: true,
  });
  await mkdir(path.join(app, "runtime"), { recursive: true });
  await copyFile(process.execPath, path.join(app, "runtime", "node.exe"));
  const nodeLicense = path.join(path.dirname(process.execPath), "LICENSE");
  if (await exists(nodeLicense))
    await copyFile(nodeLicense, path.join(app, "runtime", "NODE-LICENSE.txt"));
  await mkdir(path.join(app, "scripts"), { recursive: true });
  for (const name of ["Open-Wisal.ps1", "Create-WisalShortcut.ps1"])
    await copyFile(
      path.join(process.cwd(), "scripts", name),
      path.join(app, "scripts", name),
    );
  const data = path.join(app, "data", "local-clinic");
  await fileLock(instanceDirectory(id), async () => {
    await recoverTransactions(instanceDirectory(id));
    await cp(instanceDirectory(id), path.join(data, "instances", id), {
      recursive: true,
      filter: (candidate) =>
        ![
          ".writer.lock",
          ".transactions",
          "backups",
          "license-identity.json",
        ].includes(path.basename(candidate)),
    });
  });
  await writeJson(path.join(data, "system", "platform.json"), {
    schemaVersion: 2,
    defaultInstance: id,
    createdAt: new Date().toISOString(),
  });
  await writeJson(path.join(data, "instances", id, "license.json"), envelope);
  await writeJson(path.join(app, "installation.json"), installation);
  await writeFile(
    path.join(app, "start-server.cjs"),
    "process.env.HOSTNAME=process.env.WISAL_LAN==='1'?'0.0.0.0':'127.0.0.1';process.env.PORT=String(process.argv[2]||3000);process.chdir(__dirname);require('./server.js');\n",
  );
  await writeFile(
    path.join(app, "Open-Wisal.cmd"),
    `@echo off\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0scripts\\Open-Wisal.ps1" -ClinicId ${id}\r\n`,
  );
  const installer = `\$ErrorActionPreference='Stop'\n\$root=[System.IO.Path]::GetFullPath((Join-Path \$PSScriptRoot '..'))\n\$output=Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Wisal-${id}.lnk'\n& (Join-Path \$PSScriptRoot 'Create-WisalShortcut.ps1') -ClinicId '${id}' -OutputPath \$output\n`;
  await writeFile(
    path.join(app, "scripts", "Install-Shortcut.ps1"),
    installer.replace(/\\\$/g, "$"),
  );
  await writeFile(
    path.join(app, "Install-Shortcut.cmd"),
    '@echo off\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\\Install-Shortcut.ps1"\r\n',
  );
  await writeFile(
    path.join(app, "START-HERE.txt"),
    `Wisal Offline Clinic ${id}\r\n\r\n1. Extract the whole folder to the client PC (Windows x64).\r\n2. Run Install-Shortcut.cmd to create the desktop icon.\r\n3. Open the icon, or run Open-Wisal.cmd.\r\n4. Use the doctor password provided by the owner.\r\n\r\nNode.js runtime and application dependencies are included. No npm install or internet is needed.\r\nPatient data stays in data/local-clinic/instances/${id}/.\r\nFor renewals, transfer a new .wisal-license.json file by USB and import it on the login screen.\r\nOwner/admin credentials and signing keys are NOT included.\r\nKeep this complete folder at its installed location; regenerate the shortcut after moving it.\r\n`,
    "utf8",
  );
  await writeFile(
    path.join(app, "اقرأني-أولًا.txt"),
    `وصال — نسخة ${instance.name}\r\n\r\n١. فك ضغط الحزمة بالكامل في مكان ثابت على جهاز ويندوز 64 بت.\r\n٢. افتح Install-Shortcut.cmd مرة واحدة لإنشاء أيقونة على سطح المكتب.\r\n٣. افتح الأيقونة، أو Open-Wisal.cmd، لتشغيل العيادة.\r\n٤. سجّل الدخول بكلمة مرور الطبيب التي استلمتها من مالك النظام.\r\n\r\nالحزمة تضم بيئة التشغيل والملفات اللازمة؛ لا تحتاج إنترنت أو تنزيل برامج.\r\nالبيانات الطبية تظل في مجلد النسخة على الجهاز. احتفظ بنسخة احتياطية خارج المجلد بانتظام.\r\nللتجديد: استلم ملف التفعيل الموقّع من المالك على فلاشة واستورده من شاشة الدخول.\r\nلا تنقل ملف الأيقونة وحده لجهاز آخر؛ انقل الحزمة كاملة ثم أنشئ الأيقونة هناك.\r\n`,
    "utf8",
  );
  const archive = path.join(directory, `wisal-${id}-offline.zip`);
  await exec(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-WindowStyle",
      "Hidden",
      "-File",
      path.join(process.cwd(), "scripts", "Archive-Client.ps1"),
      "-SourcePath",
      app,
      "-OutputPath",
      archive,
    ],
    { windowsHide: true, timeout: 300000, maxBuffer: 1024 * 1024 },
  );
  await platformEvent(
    "instance.package",
    id,
    "تصدير حزمة عميل مستقلة ببيئة تشغيل وتفعيل دون إنترنت",
  );
  return { archive, directory: app };
}

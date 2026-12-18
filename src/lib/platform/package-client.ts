import "server-only";
import { cp, copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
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
const buildDir = ".wisal-build";

async function buildDesktopLauncher(folder: string) {
  const compiler = path.join(
    process.env.SystemRoot || "C:\\Windows",
    "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe",
  );
  try {
    await exec(compiler, [
      "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/codepage:65001",
      "/win32icon:" + path.resolve("public", "wisal.ico"),
      "/out:" + path.join(folder, "Wisal.exe"),
      path.resolve("scripts", "WisalDesktop.cs"),
    ], { windowsHide: true, timeout: 30000 });
  } catch (error) {
    console.error("Desktop launcher build failed", (error as NodeJS.ErrnoException).code);
    throw new ClinicError("تعذّر بناء تطبيق وصال. تحقّق من توفر ‎.NET Framework 4‎ على جهاز المالك وملفات الأيقونة والتشغيل.", 500);
  }
}

export async function buildClientPackage(id: string) {
  await assertOwnerInstallation();
  if (process.platform !== "win32")
    throw new ClinicError(
      "حزم ويندوز تُجهّز من تثبيت ويندوز لتضمين بيئة التشغيل الصحيحة.",
    );
  const standalone = path.join(process.cwd(), buildDir, "standalone");
  if (!(await exists(path.join(standalone, "server.js"))))
    throw new ClinicError("نفّذ npm run build أولًا لتجهيز ملفات نسخة العميل.");
  const instance = await getInstance(id);
  const access = await readJson<{ password: unknown }>(
    path.join(instanceDirectory(id), "access.json"),
  );
  if (!access.password)
    throw new ClinicError("جهّز كلمة مرور الطبيب قبل تصدير حزمة العميل.");

  const directory = path.join(
    platformDirectory,
    "system",
    "packages",
    `${id}-${randomUUID()}`,
  );
  try {
    return await assemblePackage(instance, standalone, directory);
  } catch (error) {
    if (error instanceof ClinicError) throw error;
    const code = (error as NodeJS.ErrnoException).code;
    console.error("Client export failed", code, (error as NodeJS.ErrnoException).syscall);
    if (code === "ENOSPC")
      throw new ClinicError("المساحة المتاحة لا تكفي لتجهيز الحزمة.", 507);
    if (code === "ENOENT")
      throw new ClinicError("ملف تشغيل مفقود. راجع ملفات المشروع وأعد بناء نسخة الإنتاج.", 500);
    if (code === "EBUSY" || code === "EPERM" || code === "EACCES" || code === "UNKNOWN")
      throw new ClinicError("تعذّر الوصول لأحد ملفات الحزمة. راجع صلاحيات الملفات وسجل حماية ويندوز.", 500);
    throw new ClinicError("تعذّر تجهيز حزمة العيادة. راجع سجل تشغيل وصال.", 500);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 })
      .catch(() => console.error("Could not clean up client export staging directory"));
  }
}

async function assemblePackage(
  instance: Awaited<ReturnType<typeof getInstance>>,
  standalone: string,
  directory: string,
) {
  const { id } = instance;
  const folder = path.join(directory, `wisal-${id}`);
  const app = path.join(folder, "app");
  await mkdir(app, { recursive: true });
  await buildDesktopLauncher(folder);
  // An allow-list avoids copying the owner's data, environment files or other clients.
  for (const entry of ["server.js", "package.json", "node_modules", buildDir]) {
    const source = path.join(standalone, entry);
    if (await exists(source))
      await cp(source, path.join(app, entry), {
        recursive: true,
        dereference: true,
        filter: (candidate) => {
          const parts = path.relative(standalone, candidate).split(path.sep);
          return (
            !parts.some((part) => part.startsWith(".env")) &&
            !(parts[0] === buildDir && ["cache", "dev"].includes(parts[1]))
          );
        },
      });
  }
  await cp(
    path.join(process.cwd(), buildDir, "static"),
    path.join(app, buildDir, "static"),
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
  await copyFile(
    path.join(process.cwd(), "scripts", "wisal-launcher.cjs"),
    path.join(app, "scripts", "wisal-launcher.cjs"),
  );
  const { installation, envelope } = await issueOfflineLicense(instance);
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
    path.join(folder, "اقرأني-أولًا.txt"),
    [
      `وصال — ${instance.name}`,
      "",
      "١. فك ضغط المجلد بالكامل في مكان ثابت على جهاز ويندوز 64 بت.",
      "٢. افتح Wisal.exe بنقرتين. ستفتح العيادة تلقائيًا في المتصفح.",
      "٣. سجّل الدخول بكلمة مرور الطبيب التي استلمتها من مالك النظام.",
      "٤. لإنشاء اختصار أو إغلاق وصال، انقر بزر الفأرة الأيمن على أيقونة وصال بجوار الساعة.",
      "إغلاق المتصفح يترك وصال متاحًا لجهاز الاستقبال. احفظ عملك قبل إغلاق وصال.",
      "",
      "احتفظ بمجلد app بجانب البرنامج. لا تنقل ملف التشغيل وحده.",
      `بيانات العيادة داخل app/data/local-clinic/instances/${id}/. احتفظ بنسخة احتياطية بانتظام.`,
      "للتجديد، استورد ملف التفعيل الموقّع من شاشة الدخول. لا تستبدل مجلد العيادة بحزمة جديدة.",
      "",
      "Extract the entire folder and double-click Wisal.exe. Keep the app folder beside it.",
      "Right-click the Wisal tray icon to create a desktop shortcut or exit.",
    ].join("\r\n"),
    "utf8",
  );
  const archive = path.join(directory, `wisal-${id}-offline.zip`);
  // Preserve Arabic file names and the build directory. Retry only sharing violations.
  const zip = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    for ($attempt = 1; ; $attempt++) {
      try {
        [IO.Compression.ZipFile]::CreateFromDirectory(
          $env:WISAL_SOURCE, $env:WISAL_ARCHIVE, [IO.Compression.CompressionLevel]::Fastest,
          $true, [Text.Encoding]::UTF8)
        break
      } catch {
        $code = $_.Exception.GetBaseException().HResult -band 65535
        if ($attempt -ge 5 -or $code -notin 32,33) { throw }
        [IO.File]::Delete($env:WISAL_ARCHIVE)
        Start-Sleep -Seconds $attempt
      }
    }
  `;
  try {
    await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", zip], {
      env: { ...process.env, WISAL_SOURCE: folder, WISAL_ARCHIVE: archive },
      windowsHide: true, timeout: 300000,
    });
  } catch (error) {
    console.error("Client ZIP failed", (error as NodeJS.ErrnoException).code);
    throw new ClinicError("تعذّر ضغط الحزمة على ويندوز. راجع مساحة القرص وتأكد أن ملفات التشغيل متاحة.", 500);
  }
  const bytes = await readFile(archive);
  await platformEvent(
    "instance.package",
    id,
    "تصدير حزمة عميل مستقلة ببيئة تشغيل وتفعيل دون إنترنت",
  );
  return bytes;
}

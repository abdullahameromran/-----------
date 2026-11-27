import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { apiError, privateHeaders } from "@/lib/clinic/http";
import { ownerRequest } from "@/lib/platform/api";
import { getInstance, platformEvent } from "@/lib/platform/instances";
import { platformDirectory } from "@/lib/platform/filesystem";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const run = promisify(execFile);
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    await ownerRequest(request);
    const { clinicId } = await params;
    await getInstance(clinicId);
    if (process.platform !== "win32") {
      const host = request.headers.get("host")!;
      return new Response(
        `[InternetShortcut]\r\nURL=http://${host}/c/${clinicId}/dashboard\r\n`,
        {
          headers: {
            ...privateHeaders,
            "Content-Type": "application/octet-stream",
            "Content-Disposition": `attachment; filename="wisal-${clinicId}.url"`,
          },
        },
      );
    }
    const target = path.join(
      platformDirectory,
      "system",
      "launchers",
      `${clinicId}.lnk`,
    );
    const port =
      new URL(`http://${request.headers.get("host")}`).port || "3000";
    await run(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-WindowStyle",
        "Hidden",
        "-File",
        path.join(process.cwd(), "scripts", "Create-WisalShortcut.ps1"),
        "-ClinicId",
        clinicId,
        "-OutputPath",
        target,
        "-Port",
        port,
      ],
      { windowsHide: true, timeout: 20000 },
    );
    const bytes = await readFile(target);
    await platformEvent(
      "instance.shortcut",
      clinicId,
      "إنشاء اختصار تشغيل النسخة على ويندوز",
    );
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...privateHeaders,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="wisal-${clinicId}.lnk"`,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ClinicError } from "./errors";

export interface ClientInstallation {
  format: "wisal-client-installation";
  version: 1;
  clinicId: string;
  serial: string;
  publicKey: string;
}
export async function clientInstallation(): Promise<ClientInstallation | null> {
  let raw: string;
  try {
    raw = await readFile(path.join(process.cwd(), "installation.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  const data = JSON.parse(raw) as ClientInstallation;
  if (
    data.format !== "wisal-client-installation" ||
    data.version !== 1 ||
    !/^[a-z0-9][a-z0-9-]{2,39}$/.test(data.clinicId) ||
    !/^[a-f0-9-]{36}$/i.test(data.serial) ||
    typeof data.publicKey !== "string"
  )
    throw new ClinicError("بيانات تثبيت النسخة غير صالحة.", 503);
  return data;
}
export async function assertOwnerInstallation() {
  if (await clientInstallation())
    throw new ClinicError("لوحة المالك غير متاحة في تثبيت العميل.", 403);
}

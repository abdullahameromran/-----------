import "server-only";
import { verify } from "node:crypto";
import { withClinicStore } from "@/lib/platform/scope";
import { getInstance, platformEvent } from "@/lib/platform/instances";
import {
  issueOfflineLicense,
  signOwnerPayload,
} from "@/lib/platform/offline-license";
import { clientInstallation } from "@/lib/platform/deployment";
import { ClinicError } from "@/lib/platform/errors";
import {
  recoverTransactions,
  instanceDirectory,
  readJson,
  exists,
} from "@/lib/platform/filesystem";
import path from "node:path";
import { exportCatalogOverrides, mergeCatalogTransfer } from "./store";
import type { CatalogEntry } from "./types";

interface Payload {
  clinicId: string;
  serial: string;
  issuedAt: string;
  baseRelease: string;
  entries: CatalogEntry[];
}
export async function exportCatalogTransfer(id: string) {
  const instance = await getInstance(id);
  const identity = path.join(instanceDirectory(id), "license-identity.json");
  if (!(await exists(identity))) await issueOfflineLicense(instance);
  const payload = await withClinicStore(id, async () => {
    await recoverTransactions(instanceDirectory(id));
    const { serial } = await readJson<{ serial: string }>(identity);
    return {
      clinicId: id,
      serial,
      issuedAt: new Date().toISOString(),
      baseRelease: "202611",
      entries: await exportCatalogOverrides(id),
    } satisfies Payload;
  });
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64",
  );
  const signature = await signOwnerPayload(
    `wisal-catalog-transfer-v1:${encoded}`,
  );
  await platformEvent(
    "catalog.export",
    id,
    "إصدار تحديث قوائم موقّع للنقل دون إنترنت",
  );
  return {
    format: "wisal-catalog-transfer",
    version: 1,
    payload: encoded,
    signature,
  };
}
export async function importCatalogTransfer(
  id: string,
  value: Record<string, unknown>,
  actor: string,
) {
  const installation = await clientInstallation();
  if (!installation || installation.clinicId !== id)
    throw new ClinicError(
      "استيراد ملف القوائم مخصص لجهاز العميل. عدّل قوائم جهاز المالك من لوحة الإدارة.",
    );
  if (
    value.format !== "wisal-catalog-transfer" ||
    value.version !== 1 ||
    typeof value.payload !== "string" ||
    typeof value.signature !== "string"
  )
    throw new ClinicError("صيغة ملف القوائم غير صحيحة.");
  let valid = false;
  try {
    valid = verify(
      null,
      Buffer.from(`wisal-catalog-transfer-v1:${value.payload}`),
      installation.publicKey,
      Buffer.from(value.signature, "base64"),
    );
  } catch {
    /* Invalid signatures fail closed. */
  }
  if (!valid)
    throw new ClinicError(
      "توقيع ملف القوائم غير صحيح. استلم الملف الأصلي من مالك النظام.",
    );
  let payload: Payload;
  try {
    payload = JSON.parse(Buffer.from(value.payload, "base64").toString("utf8"));
  } catch {
    throw new ClinicError("تعذّر قراءة محتوى ملف القوائم.");
  }
  if (
    payload.clinicId !== id ||
    payload.serial !== installation.serial ||
    payload.baseRelease !== "202611" ||
    !Number.isFinite(Date.parse(payload.issuedAt)) ||
    !Array.isArray(payload.entries) ||
    payload.entries.length > 20000 ||
    payload.entries.some((entry) => !entry || typeof entry !== "object")
  )
    throw new ClinicError(
      "ملف القوائم لا يخص هذه النسخة أو يحتاج إصدار تطبيق مختلفًا.",
    );
  return withClinicStore(id, () =>
    mergeCatalogTransfer(id, payload.entries, payload.issuedAt, actor),
  );
}

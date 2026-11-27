import "server-only";
import {
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from "node:crypto";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  atomicWrite,
  exists,
  fileLock,
  instanceDirectory,
  platformDirectory,
  readJson,
  recoverTransactions,
  writeJson,
} from "./filesystem";
import { clientInstallation, assertOwnerInstallation } from "./deployment";
import { ClinicError } from "./errors";
import type { ClinicInstance } from "./types";

export interface OfflineLicense {
  format: "wisal-offline-license";
  payload: {
    version: 1;
    clinicId: string;
    serial: string;
    status: ClinicInstance["status"];
    plan: ClinicInstance["plan"];
    expiresOn: string;
    issuedAt: string;
  };
  signature: string;
}
function canonical(license: OfflineLicense["payload"]) {
  return JSON.stringify({
    version: license.version,
    clinicId: license.clinicId,
    serial: license.serial,
    status: license.status,
    plan: license.plan,
    expiresOn: license.expiresOn,
    issuedAt: license.issuedAt,
  });
}
async function signingKeys() {
  await assertOwnerInstallation();
  return fileLock(
    path.join(platformDirectory, "system", "licensing"),
    async () => {
      const privatePath = path.join(
        platformDirectory,
        "system",
        "licensing",
        "private.pem",
      );
      const { readFile } = await import("node:fs/promises");
      if (await exists(privatePath)) {
        const privateKey = await readFile(privatePath, "utf8");
        return {
          privateKey,
          publicKey: createPublicKey(privateKey)
            .export({ type: "spki", format: "pem" })
            .toString(),
        };
      }
      const pair = generateKeyPairSync("ed25519", {
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
        publicKeyEncoding: { type: "spki", format: "pem" },
      });
      await atomicWrite(privatePath, pair.privateKey);
      await atomicWrite(
        path.join(platformDirectory, "system", "licensing", "public.pem"),
        pair.publicKey,
      );
      return { privateKey: pair.privateKey, publicKey: pair.publicKey };
    },
  );
}
export async function signOwnerPayload(payload: string) {
  const keys = await signingKeys();
  return sign(null, Buffer.from(payload, "utf8"), keys.privateKey).toString(
    "base64",
  );
}
export async function issueOfflineLicense(instance: ClinicInstance) {
  const keys = await signingKeys();
  const directory = instanceDirectory(instance.id);
  return fileLock(directory, async () => {
    await recoverTransactions(directory);
    const current = await readJson<ClinicInstance>(
      path.join(directory, "instance.json"),
    );
    const identityPath = path.join(directory, "license-identity.json");
    const identity = (await exists(identityPath))
      ? await readJson<{ serial: string; lastIssuedAt: string }>(identityPath)
      : { serial: randomUUID(), lastIssuedAt: "1970-01-01T00:00:00.000Z" };
    const payload: OfflineLicense["payload"] = {
      version: 1,
      clinicId: instance.id,
      serial: identity.serial,
      status: current.status,
      plan: current.plan,
      expiresOn: current.expiresOn,
      issuedAt: new Date(
        Math.max(Date.now(), Date.parse(identity.lastIssuedAt) + 1),
      ).toISOString(),
    };
    const envelope: OfflineLicense = {
      format: "wisal-offline-license",
      payload,
      signature: sign(
        null,
        Buffer.from(canonical(payload)),
        keys.privateKey,
      ).toString("base64"),
    };
    await writeJson(identityPath, {
      serial: identity.serial,
      lastIssuedAt: payload.issuedAt,
    });
    await writeJson(path.join(directory, "license.json"), envelope);
    return {
      envelope,
      installation: {
        format: "wisal-client-installation" as const,
        version: 1 as const,
        clinicId: instance.id,
        serial: identity.serial,
        publicKey: keys.publicKey,
      },
    };
  });
}

export function validateLicense(
  value: unknown,
  installation: { clinicId: string; serial: string; publicKey: string },
): OfflineLicense {
  const envelope = value as OfflineLicense;
  const payload = envelope?.payload;
  if (
    envelope?.format !== "wisal-offline-license" ||
    !payload ||
    payload.version !== 1 ||
    payload.clinicId !== installation.clinicId ||
    payload.serial !== installation.serial ||
    !["active", "trial", "suspended", "archived"].includes(payload.status) ||
    !["starter", "professional"].includes(payload.plan) ||
    typeof payload.expiresOn !== "string" ||
    (payload.expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(payload.expiresOn)) ||
    !Number.isFinite(Date.parse(payload.issuedAt)) ||
    typeof envelope.signature !== "string"
  )
    throw new ClinicError("ملف التفعيل لا يخص هذه النسخة أو صيغته غير صحيحة.");
  let valid = false;
  try {
    valid = verify(
      null,
      Buffer.from(canonical(payload)),
      installation.publicKey,
      Buffer.from(envelope.signature, "base64"),
    );
  } catch {
    /* Invalid keys/signature fail closed. */
  }
  if (!valid)
    throw new ClinicError(
      "توقيع ملف التفعيل غير صحيح. استخدم الملف الصادر من مالك النظام.",
    );
  return envelope;
}

export async function effectiveOfflineLicense(instance: ClinicInstance) {
  const installation = await clientInstallation();
  if (!installation) return instance;
  if (installation.clinicId !== instance.id)
    throw new ClinicError("هذه العيادة ليست جزءًا من هذا التثبيت.", 404);
  let envelope: OfflineLicense;
  try {
    envelope = validateLicense(
      await readJson(path.join(instanceDirectory(instance.id), "license.json")),
      installation,
    );
  } catch {
    throw new ClinicError(
      "ملف التفعيل غير صالح أو مفقود. استورد ملف تفعيل صحيحًا من مالك النظام.",
      403,
    );
  }
  return {
    ...instance,
    status: envelope.payload.status,
    plan: envelope.payload.plan,
    expiresOn: envelope.payload.expiresOn,
  };
}

export async function importOfflineLicense(value: unknown) {
  const installation = await clientInstallation();
  if (!installation)
    throw new ClinicError(
      "استيراد التفعيل متاح على جهاز العميل فقط. استخدم لوحة المالك لإصدار الملفات.",
    );
  const envelope = validateLicense(value, installation);
  await fileLock(instanceDirectory(installation.clinicId), async () => {
    const target = path.join(
      instanceDirectory(installation.clinicId),
      "license.json",
    );
    // Only trust the issue date of a verified license. A damaged local file must
    // not prevent recovery by importing a valid signed replacement.
    const old = (await exists(target))
      ? await readJson<OfflineLicense>(target)
          .then((value) => validateLicense(value, installation))
          .catch(() => null)
      : null;
    if (old && old.payload.issuedAt > envelope.payload.issuedAt)
      throw new ClinicError("هذا الملف أقدم من آخر تفعيل مطبّق على النسخة.");
    await writeJson(target, envelope);
  });
  return installation.clinicId;
}

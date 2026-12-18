import "server-only";
import { copyFile, mkdir, readdir, readFile, rename } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { createInitialState } from "@/lib/clinic/seed";
import { cairoToday, defaultFees, type ClinicState } from "@/lib/clinic/types";
import {
  atomicWrite,
  confined,
  exists,
  fileLock,
  instanceDirectory,
  platformDirectory,
  readJson,
  writeJson,
  recoverTransactions,
} from "./filesystem";
import {
  attachmentFilePath,
  initializeStorage,
  loadStructuredState,
  persistStructuredState,
  type StorageMeta,
} from "./structured-storage";
import { ClinicError } from "./errors";
import { hashPassword } from "./passwords";
import { clientInstallation } from "./deployment";
import { effectiveOfflineLicense } from "./offline-license";
import type {
  AccessRecord,
  ClinicInstance,
  InstanceSummary,
  PlatformEvent,
} from "./types";

const instanceFile = (id: string) =>
  path.join(instanceDirectory(id), "instance.json");
const eventDirectory = path.join(platformDirectory, "system", "activity");
async function archiveLegacy() {
  const legacy = confined(platformDirectory, "database.json");
  if (!(await exists(legacy))) return;
  const markerPath = confined(
    platformDirectory,
    "system/migrations/legacy-v1.json",
  );
  if (!(await exists(markerPath))) return;
  const marker = await readJson<{ originalSha256: string }>(markerPath);
  if (
    createHash("sha256")
      .update(await readFile(legacy))
      .digest("hex") !== marker.originalSha256
  )
    throw new ClinicError(
      "تم تغيير الملف القديم بعد الترحيل. تم الاحتفاظ به دون استبدال؛ راجع نسخة الترحيل.",
      500,
    );
  for (const [source, destination] of [
    ["database.json", "legacy-v1/database.original.json"],
    ["patients", "legacy-v1/patients"],
    ["backups", "legacy-v1/backups"],
  ]) {
    const from = confined(platformDirectory, source);
    const to = confined(platformDirectory, destination);
    if ((await exists(from)) && !(await exists(to))) {
      await mkdir(path.dirname(to), { recursive: true });
      await rename(from, to);
    }
  }
}
export async function platformEvent(
  action: string,
  instanceId: string,
  description: string,
) {
  const event: PlatformEvent = {
    id: randomUUID(),
    at: new Date().toISOString(),
    action,
    instanceId,
    description,
  };
  await writeJson(
    path.join(
      eventDirectory,
      `${event.at.replace(/[:.]/g, "-")}-${event.id}.json`,
    ),
    event,
  );
}

function manifestFromState(id: string, state: ClinicState): ClinicInstance {
  return {
    id,
    name: state.settings.clinicName,
    doctorName: state.settings.doctorName,
    specialty: state.settings.specialty,
    contactName: state.settings.doctorName,
    phone: state.settings.phone,
    email: state.settings.email,
    plan: "professional",
    status: "active",
    expiresOn: "",
    notes: "النسخة المحلية الأصلية",
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
  };
}

export async function ensurePlatform() {
  const installation = await clientInstallation();
  if (installation) {
    if (
      !(await exists(instanceFile(installation.clinicId))) ||
      !(await exists(
        path.join(instanceDirectory(installation.clinicId), "state.json"),
      ))
    )
      throw new ClinicError(
        "ملفات حزمة العميل غير مكتملة. أعد نسخ حزمة التثبيت كاملة.",
        503,
      );
    return;
  }
  await fileLock(path.join(platformDirectory, "system"), async () => {
    const ready = path.join(platformDirectory, "system", "platform.json");
    if (await exists(ready)) {
      await archiveLegacy();
      return;
    }
    await mkdir(path.join(platformDirectory, "instances"), { recursive: true });
    const legacy = path.join(platformDirectory, "database.json");
    let state: ClinicState | null = null;
    if (await exists(legacy)) {
      state = await readJson<ClinicState>(legacy);
      if (
        state.version !== 1 ||
        !Array.isArray(state.patients) ||
        !Array.isArray(state.attachments) ||
        !Array.isArray(state.visits) ||
        !Array.isArray(state.appointments) ||
        !Array.isArray(state.activity)
      )
        throw new ClinicError(
          "بيانات النسخة السابقة غير صالحة للترحيل. تم الاحتفاظ بالأصل.",
          500,
        );
    }
    await fileLock(instanceDirectory("local"), async () => {
      await recoverTransactions(instanceDirectory("local"));
      if (!state)
        state = (await exists(
          path.join(instanceDirectory("local"), "state.json"),
        ))
          ? await loadStructuredState("local")
          : createInitialState();
      // Legacy data predates billing: give it the same shape loadStructuredState returns
      // (fees in settings, an empty payments list before activity) so verification compares like with like.
      state = {
        version: state.version,
        revision: state.revision,
        createdAt: state.createdAt,
        updatedAt: state.updatedAt,
        settings: { ...state.settings, fees: { ...defaultFees, ...state.settings.fees } },
        patients: state.patients,
        appointments: state.appointments,
        visits: state.visits,
        attachments: state.attachments,
        payments: state.payments ?? [],
        activity: state.activity,
      };
      // Copy bytes first; publishing the instance manifest is the final activation step.
      for (const attachment of state.attachments) {
        const source = path.join(
          platformDirectory,
          "patients",
          attachment.patientId,
          "files",
          `${attachment.id}.bin`,
        );
        const destination = attachmentFilePath(
          "local",
          attachment.patientId,
          attachment.id,
        );
        if (!(await exists(destination))) {
          await mkdir(path.dirname(destination), { recursive: true });
          await copyFile(source, destination);
        }
      }
      await initializeStorage("local", state);
      const migrated = await loadStructuredState("local");
      if (JSON.stringify(migrated) !== JSON.stringify(state))
        throw new ClinicError(
          "لم يكتمل التحقق من الترحيل. النسخة الأصلية محفوظة.",
          500,
        );
      if (!(await exists(instanceFile("local"))))
        await writeJson(
          instanceFile("local"),
          manifestFromState("local", state),
        );
      if (!(await exists(path.join(instanceDirectory("local"), "access.json"))))
        await writeJson(path.join(instanceDirectory("local"), "access.json"), {
          password: null,
          updatedAt: new Date().toISOString(),
        } satisfies AccessRecord);
      if (await exists(legacy)) {
        const contents = await readFile(legacy);
        await atomicWrite(
          path.join(platformDirectory, "legacy-v1", "database.json"),
          contents,
        );
        await writeJson(
          path.join(
            platformDirectory,
            "system",
            "migrations",
            "legacy-v1.json",
          ),
          {
            migratedAt: new Date().toISOString(),
            originalSha256: createHash("sha256").update(contents).digest("hex"),
            instanceId: "local",
            patients: state.patients.length,
            visits: state.visits.length,
            attachments: state.attachments.length,
          },
        );
      }
    });
    await writeJson(ready, {
      schemaVersion: 2,
      createdAt: new Date().toISOString(),
      defaultInstance: "local",
    });
    await archiveLegacy();
    await platformEvent(
      "platform.initialize",
      "local",
      "تجهيز هيكل النسخ وترحيل النسخة المحلية دون تغيير السجلات",
    );
  });
}

export async function getInstance(id: string, verifyOffline = true) {
  const installation = await clientInstallation();
  if (installation && installation.clinicId !== id)
    throw new ClinicError("النسخة غير موجودة في هذا التثبيت.", 404);
  await ensurePlatform();
  const target = instanceFile(id);
  if (!(await exists(target)))
    throw new ClinicError("نسخة العيادة غير موجودة.", 404);
  const instance = await readJson<ClinicInstance>(target);
  if (instance.id !== id)
    throw new ClinicError("بيانات النسخة غير متطابقة.", 500);
  return verifyOffline ? effectiveOfflineLicense(instance) : instance;
}
export function isExpired(instance: ClinicInstance) {
  return Boolean(instance.expiresOn && instance.expiresOn < cairoToday());
}
export function assertInstanceEnabled(instance: ClinicInstance) {
  if (
    instance.status === "suspended" ||
    instance.status === "archived" ||
    isExpired(instance)
  )
    throw new ClinicError(
      "هذه النسخة غير مفعّلة حاليًا. تواصل مع مالك النظام لتجديدها أو إعادة تفعيلها.",
      403,
    );
}

export async function listInstances(): Promise<InstanceSummary[]> {
  await ensurePlatform();
  const names = (
    await readdir(path.join(platformDirectory, "instances"), {
      withFileTypes: true,
    })
  ).filter(
    (entry) =>
      entry.isDirectory() && /^[a-z0-9][a-z0-9-]{2,39}$/.test(entry.name),
  );
  const result: InstanceSummary[] = [];
  for (const entry of names) {
    if (!(await exists(instanceFile(entry.name)))) continue;
    result.push(
      await fileLock(instanceDirectory(entry.name), async () => {
        const instance = await readJson<ClinicInstance>(
          instanceFile(entry.name),
        );
        const { recoverTransactions } = await import("./filesystem");
        await recoverTransactions(instanceDirectory(entry.name));
        const meta = await readJson<StorageMeta>(
          path.join(instanceDirectory(entry.name), "state.json"),
        );
        const counts = await Promise.all(
          ["patients", "visits", "appointments", "attachments"].map(
            async (collection) =>
              (
                await readJson<{ entries: unknown[] }>(
                  path.join(
                    instanceDirectory(entry.name),
                    "indexes",
                    `${collection}.json`,
                  ),
                )
              ).entries.length,
          ),
        );
        const access = await readJson<AccessRecord>(
          path.join(instanceDirectory(entry.name), "access.json"),
        );
        return {
          ...instance,
          patients: counts[0],
          visits: counts[1],
          appointments: counts[2],
          attachments: counts[3],
          hasDoctorPassword: Boolean(access.password),
          expired: isExpired(instance),
          revision: meta.revision,
          storagePath: `instances/${entry.name}/`,
        };
      }),
    );
  }
  return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

type Input = Record<string, unknown>;
function field(data: Input, key: string, required = false, max = 300) {
  const value = data[key] ?? "";
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new ClinicError("راجع الحقول المطلوبة وطول البيانات.");
  return value.trim();
}
function instanceFields(data: Input) {
  const status = field(data, "status", true);
  const plan = field(data, "plan", true);
  if (
    !["trial", "active", "suspended", "archived"].includes(status) ||
    !["starter", "professional"].includes(plan)
  )
    throw new ClinicError("الخطة أو حالة النسخة غير صحيحة.");
  const expiresOn = field(data, "expiresOn");
  if (
    expiresOn &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn) ||
      !Number.isFinite(Date.parse(expiresOn)) ||
      new Date(`${expiresOn}T12:00:00Z`).toISOString().slice(0, 10) !==
        expiresOn)
  )
    throw new ClinicError("تاريخ انتهاء المدة غير صحيح.");
  const email = field(data, "email");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new ClinicError("البريد الإلكتروني غير صحيح.");
  return {
    name: field(data, "name", true, 160),
    doctorName: field(data, "doctorName", true, 120),
    specialty: field(data, "specialty", true, 120),
    contactName: field(data, "contactName", false, 120),
    phone: field(data, "phone", false, 30),
    email,
    plan: plan as ClinicInstance["plan"],
    status: status as ClinicInstance["status"],
    expiresOn,
    notes: field(data, "notes", false, 2500),
  };
}

export async function createInstance(data: Input) {
  await ensurePlatform();
  const template = data.template ?? "general";
  if (template !== "obgyn" && template !== "general")
    throw new ClinicError("نوع نسخة العيادة غير معروف.");
  const id = field(data, "id", true).toLowerCase();
  instanceDirectory(id);
  const fields = instanceFields(data);
  const password = await hashPassword(data.password);
  return fileLock(path.join(platformDirectory, "system"), async () => {
    if (await exists(instanceFile(id)))
      throw new ClinicError("رمز النسخة مستخدم بالفعل. اختر رمزًا آخر.", 409);
    const instance: ClinicInstance = {
      id,
      template,
      ...fields,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await fileLock(instanceDirectory(id), async () => {
      const state = createInitialState();
      state.settings = {
        ...state.settings,
        template,
        clinicName: fields.name,
        doctorName: fields.doctorName,
        specialty: fields.specialty,
        phone: fields.phone,
        email: fields.email,
      };
      // Customer copies start empty; illustrative medical records never leak into a new client instance.
      state.patients = [];
      state.appointments = [];
      state.visits = [];
      state.attachments = [];
      state.payments = [];
      state.activity = [];
      await initializeStorage(id, state);
      await writeJson(path.join(instanceDirectory(id), "access.json"), {
        password,
        updatedAt: new Date().toISOString(),
      } satisfies AccessRecord);
      await writeJson(instanceFile(id), instance);
    });
    await platformEvent("instance.create", id, `إنشاء نسخة ${fields.name}`);
    return instance;
  });
}

export async function updateInstance(id: string, data: Input) {
  await getInstance(id);
  const fields = instanceFields(data);
  return fileLock(instanceDirectory(id), async () => {
    const current = await readJson<ClinicInstance>(instanceFile(id));
    if (data.expectedUpdatedAt !== current.updatedAt)
      throw new ClinicError(
        "تغيّرت بيانات النسخة من نافذة أخرى. حدّث الصفحة وأعد المحاولة.",
        409,
      );
    const updated = {
      ...current,
      ...fields,
      updatedAt: new Date(
        Math.max(Date.now(), Date.parse(current.updatedAt) + 1),
      ).toISOString(),
    };
    const state = await loadStructuredState(id);
    const previous = structuredClone(state);
    state.settings = {
      ...state.settings,
      clinicName: fields.name,
      doctorName: fields.doctorName,
      specialty: fields.specialty,
      phone: fields.phone,
      email: fields.email,
      updatedAt: updated.updatedAt,
    };
    await persistStructuredState(
      id,
      state,
      previous,
      new Map([["instance.json", JSON.stringify(updated, null, 2)]]),
    );
    await platformEvent(
      "instance.update",
      id,
      `تحديث إعدادات وترخيص ${updated.name}`,
    );
    return updated;
  });
}

export async function setDoctorPassword(id: string, password: unknown) {
  await getInstance(id);
  const record = await hashPassword(password);
  await fileLock(instanceDirectory(id), async () => {
    await writeJson(path.join(instanceDirectory(id), "access.json"), {
      password: record,
      updatedAt: new Date().toISOString(),
    } satisfies AccessRecord);
  });
  await platformEvent(
    "instance.password",
    id,
    "تغيير كلمة مرور الطبيب وإبطال جلساته السابقة",
  );
}

export async function readPlatformEvents() {
  if (!(await exists(eventDirectory))) return [];
  const names = (await readdir(eventDirectory))
    .filter((name) => /^[\dTZ.a-f-]+\.json$/i.test(name))
    .sort()
    .reverse()
    .slice(0, 200);
  return Promise.all(
    names.map((name) =>
      readJson<PlatformEvent>(path.join(eventDirectory, name)),
    ),
  );
}

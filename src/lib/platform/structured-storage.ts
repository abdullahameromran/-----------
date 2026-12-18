import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cairoDate, defaultFees, type ClinicState } from "@/lib/clinic/types";
import { ClinicError } from "./errors";
import {
  commitFiles,
  exists,
  instanceDirectory,
  readJson,
  recoverTransactions,
} from "./filesystem";

const uuid = /^[a-f0-9-]{36}$/i;
function recordId(id: string) {
  if (!uuid.test(id))
    throw new ClinicError("معرّف في فهرس البيانات غير صالح.", 500);
  return id;
}
export interface StorageMeta {
  schemaVersion: 2;
  revision: number;
  createdAt: string;
  updatedAt: string;
}
interface Reference {
  id: string;
  patientId?: string;
  date?: string;
}
interface Index {
  version: 1;
  entries: Reference[];
}
const json = (value: unknown) => JSON.stringify(value, null, 2);
async function boundedMap<T, R>(items: T[], read: (item: T) => Promise<R>) {
  const result = new Array<R>(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(12, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        result[index] = await read(items[index]);
      }
    }),
  );
  return result;
}

export function snapshotFiles(state: ClinicState): Map<string, string> {
  const files = new Map<string, string>();
  files.set("settings.json", json(state.settings));
  const indexes: Record<string, Reference[]> = {
    patients: [],
    appointments: [],
    visits: [],
    attachments: [],
    payments: [],
    activity: [],
  };
  for (const patient of state.patients) {
    recordId(patient.id);
    files.set(`patients/${patient.id}/profile.json`, json(patient));
    indexes.patients.push({ id: patient.id });
  }
  if (state.settings.template === "obgyn") {
    indexes.obstetrics = [];
    for (const record of state.obstetrics ?? []) {
      recordId(record.id);
      recordId(record.patientId);
      files.set(`patients/${record.patientId}/obstetrics/${record.id}.json`, json(record));
      indexes.obstetrics.push({ id: record.id, patientId: record.patientId });
    }
  }
  for (const appointment of state.appointments) {
    recordId(appointment.id);
    files.set(`appointments/${appointment.id}.json`, json(appointment));
    indexes.appointments.push({ id: appointment.id, date: appointment.date });
  }
  for (const visit of state.visits) {
    recordId(visit.id);
    recordId(visit.patientId);
    files.set(
      `patients/${visit.patientId}/visits/${visit.id}.json`,
      json(visit),
    );
    indexes.visits.push({ id: visit.id, patientId: visit.patientId });
  }
  for (const attachment of state.attachments) {
    recordId(attachment.id);
    recordId(attachment.patientId);
    files.set(
      `patients/${attachment.patientId}/attachments/${attachment.id}/metadata.json`,
      json(attachment),
    );
    indexes.attachments.push({
      id: attachment.id,
      patientId: attachment.patientId,
    });
  }
  for (const payment of state.payments ?? []) {
    recordId(payment.id);
    recordId(payment.patientId);
    files.set(
      `patients/${payment.patientId}/payments/${payment.id}.json`,
      json(payment),
    );
    indexes.payments.push({
      id: payment.id,
      patientId: payment.patientId,
      date: payment.date,
    });
  }
  for (const entry of state.activity) {
    recordId(entry.id);
    const date = cairoDate(entry.at);
    files.set(`activity/${date}/${entry.id}.json`, json(entry));
    indexes.activity.push({ id: entry.id, date });
  }
  for (const [name, entries] of Object.entries(indexes))
    files.set(`indexes/${name}.json`, json({ version: 1, entries }));
  // Keep the commit pointer last: it contains only schema/revision metadata, never all records.
  files.set(
    "state.json",
    json({
      schemaVersion: 2,
      revision: state.revision,
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
    } satisfies StorageMeta),
  );
  return files;
}

export async function initializeStorage(id: string, state: ClinicState) {
  const directory = instanceDirectory(id);
  await recoverTransactions(directory);
  if (await exists(path.join(directory, "state.json"))) return;
  await commitFiles(directory, snapshotFiles(state), [], state.revision);
}

export async function loadStructuredState(id: string): Promise<ClinicState> {
  const directory = instanceDirectory(id);
  await recoverTransactions(directory);
  const meta = await readJson<StorageMeta>(path.join(directory, "state.json"));
  if (meta.schemaVersion !== 2 || !Number.isInteger(meta.revision))
    throw new ClinicError(
      "صيغة بيانات النسخة غير مدعومة. تم الاحتفاظ بها دون تغيير.",
      500,
    );
  const settings = await readJson<ClinicState["settings"]>(path.join(directory, "settings.json"));
  const names = ["patients", "appointments", "visits", "attachments", "activity", "payments"];
  if (settings.template === "obgyn") names.push("obstetrics");
  const indexes = await Promise.all(
    names.map(
      async (name) => {
        const target = path.join(directory, "indexes", `${name}.json`);
        // Installs created before billing have no payments index yet.
        if (name === "payments" && !(await exists(target))) return [];
        const index = await readJson<Index>(
          path.join(directory, "indexes", `${name}.json`),
        );
        if (index.version !== 1 || !Array.isArray(index.entries))
          throw new ClinicError(
            "فهرس البيانات غير صالح. لم يتم استبداله.",
            500,
          );
        if (
          new Set(index.entries.map((entry) => entry.id)).size !==
          index.entries.length
        )
          throw new ClinicError(
            "الفهرس يحتوي على معرّفات مكررة. تم الاحتفاظ بالملف للفحص.",
            500,
          );
        index.entries.forEach((entry) => {
          recordId(entry.id);
          if (entry.patientId) recordId(entry.patientId);
          if (entry.date && !/^\d{4}-\d{2}-\d{2}$/.test(entry.date))
            throw new ClinicError("تاريخ في فهرس البيانات غير صالح.", 500);
        });
        return index.entries;
      },
    ),
  );
  const read = <T>(relative: string) =>
    readJson<T>(path.join(directory, relative));
  try {
    const [patients, appointments, visits, attachments, activity, payments, obstetrics] =
      await Promise.all([
        boundedMap(indexes[0], (entry) =>
          read<ClinicState["patients"][number]>(
            `patients/${entry.id}/profile.json`,
          ),
        ),
        boundedMap(indexes[1], (entry) =>
          read<ClinicState["appointments"][number]>(
            `appointments/${entry.id}.json`,
          ),
        ),
        boundedMap(indexes[2], (entry) =>
          read<ClinicState["visits"][number]>(
            `patients/${entry.patientId}/visits/${entry.id}.json`,
          ),
        ),
        boundedMap(indexes[3], (entry) =>
          read<ClinicState["attachments"][number]>(
            `patients/${entry.patientId}/attachments/${entry.id}/metadata.json`,
          ),
        ),
        boundedMap(indexes[4], (entry) =>
          read<ClinicState["activity"][number]>(
            `activity/${entry.date}/${entry.id}.json`,
          ),
        ),
        boundedMap(indexes[5], (entry) =>
          read<ClinicState["payments"][number]>(
            `patients/${entry.patientId}/payments/${entry.id}.json`,
          ),
        ),
        boundedMap(indexes[6] ?? [], async (entry) => {
          const record = await read<import("@/lib/clinic/obstetrics").CareRecord>(
            `patients/${recordId(entry.patientId ?? "")}/obstetrics/${entry.id}.json`,
          );
          if (record.id !== entry.id || record.patientId !== entry.patientId)
            throw new ClinicError("بيانات سجل النساء والتوليد غير متطابقة.", 500);
          return record;
        }),
      ]);
    return {
      version: 1,
      revision: meta.revision,
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt,
      settings: { ...settings, fees: { ...defaultFees, ...settings.fees } },
      ...(settings.template === "obgyn" ? { obstetrics } : {}),
      patients,
      appointments,
      visits,
      attachments,
      payments,
      activity,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new ClinicError(
        "أحد ملفات السجلات مفقود. لم يتم إعادة تهيئة البيانات؛ راجع النسخ الاحتياطية.",
        500,
      );
    throw error;
  }
}

export async function persistStructuredState(
  id: string,
  state: ClinicState,
  previous: ClinicState,
  extra?: Map<string, string>,
) {
  state.revision = previous.revision + 1;
  state.updatedAt = new Date(
    Math.max(Date.now(), Date.parse(previous.updatedAt) + 1),
  ).toISOString();
  const before = snapshotFiles(previous);
  const after = snapshotFiles(state);
  if (extra) {
    const meta = after.get("state.json")!;
    after.delete("state.json");
    for (const [name, contents] of extra) after.set(name, contents);
    after.set("state.json", meta);
  }
  const changes = new Map(
    [...after].filter(([name, contents]) => before.get(name) !== contents),
  );
  const deletes = [...before.keys()].filter((name) => !after.has(name));
  await commitFiles(instanceDirectory(id), changes, deletes, state.revision);
}

export function attachmentFilePath(
  instanceId: string,
  patientId: string,
  id: string,
) {
  return path.join(
    instanceDirectory(instanceId),
    "patients",
    recordId(patientId),
    "attachments",
    recordId(id),
    "content.bin",
  );
}

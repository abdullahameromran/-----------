import "server-only";
import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { ClinicError } from "@/lib/platform/errors";
import {
  atomicWrite,
  platformDirectory,
  instanceDirectory,
  readJson,
} from "@/lib/platform/filesystem";
import type { ClinicInstance } from "@/lib/platform/types";
import { careLabels, dueDate, isDelivery, outcomes, type CareRecord, type Pregnancy } from "./obstetrics";
import {
  loadStructuredState,
  persistStructuredState,
  attachmentFilePath,
} from "@/lib/platform/structured-storage";
import { scopedInstanceId, withClinicStore } from "@/lib/platform/scope";
import {
  prepareCatalogAdditions,
  exportCatalogOverrides,
} from "@/lib/catalog/store";
export { ClinicError } from "@/lib/platform/errors";
import {
  cairoToday,
  addDays,
  appointmentStatuses,
  appointmentTypes,
  fileCategories,
  paymentMethods,
  defaultFees,
  type ClinicRole,
  type ClinicState,
  type Payment,
  type Patient,
  type Appointment,
  type Visit,
  type Attachment,
  type ClinicBackup,
  type AuditEntry,
} from "./types";

export const dataDirectory = platformDirectory;
const idPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function serialized<T>(operation: () => Promise<T>, instanceId = "local") {
  return withClinicStore(instanceId, operation);
}
async function load() {
  return loadStructuredState(scopedInstanceId());
}
async function persist(
  state: ClinicState,
  previous: string,
  catalogFiles?: Map<string, string>,
) {
  const before: ClinicState = JSON.parse(previous);
  const id = scopedInstanceId();
  let extra: Map<string, string> | undefined = catalogFiles?.size
    ? new Map(catalogFiles)
    : undefined;
  if (JSON.stringify(state.settings) !== JSON.stringify(before.settings)) {
    const instance = await readJson<ClinicInstance>(
      path.join(instanceDirectory(id), "instance.json"),
    );
    const updated = {
      ...instance,
      name: state.settings.clinicName,
      doctorName: state.settings.doctorName,
      specialty: state.settings.specialty,
      phone: state.settings.phone,
      email: state.settings.email,
      updatedAt: new Date(
        Math.max(Date.now(), Date.parse(instance.updatedAt) + 1),
      ).toISOString(),
    };
    extra ??= new Map();
    extra.set("instance.json", JSON.stringify(updated, null, 2));
  }
  await persistStructuredState(id, state, before, extra);
}

type Input = Record<string, unknown>;
function object(value: unknown): Input {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ClinicError("البيانات المرسلة غير صحيحة.");
  return value as Input;
}
function text(data: Input, key: string, max = 300, required = false) {
  const value = data[key] ?? "";
  if (typeof value !== "string" || value.length > max)
    throw new ClinicError(`قيمة الحقل ${key} غير صحيحة أو أطول من المسموح.`);
  const result = value.trim();
  if (required && !result)
    throw new ClinicError("يرجى استكمال الحقول المطلوبة.");
  return result;
}
function choice<T extends string>(
  data: Input,
  key: string,
  choices: readonly T[],
  fallback?: T,
): T {
  const value = data[key] ?? fallback;
  if (!choices.includes(value as T))
    throw new ClinicError(`قيمة الحقل ${key} غير مقبولة.`);
  return value as T;
}
function integer(data: Input, key: string, min: number, max: number) {
  const value = Number(data[key]);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new ClinicError(`قيمة الحقل ${key} خارج النطاق المسموح.`);
  return value;
}
function validDate(value: string, required = true) {
  if (!value && !required) return value;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(`${value}T12:00:00Z`)) ||
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) !== value
  )
    throw new ClinicError("يرجى اختيار تاريخ صحيح.");
  return value;
}
function validTime(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    throw new ClinicError("يرجى اختيار وقت صحيح.");
  return value;
}
function minutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
function validId(value: unknown) {
  if (typeof value !== "string" || !idPattern.test(value))
    throw new ClinicError("معرّف السجل غير صحيح.");
  return value;
}
function patientById(state: ClinicState, id: unknown, allowArchived = false) {
  const patient = state.patients.find((item) => item.id === validId(id));
  if (!patient) throw new ClinicError("ملف المريض غير موجود.", 404);
  if (patient.archived && !allowArchived)
    throw new ClinicError(
      "ملف المريض مؤرشف. أعد تفعيله قبل إضافة بيانات جديدة.",
    );
  return patient;
}
function checkVersion(record: { updatedAt: string }, data: Input) {
  if (data.expectedUpdatedAt !== record.updatedAt)
    throw new ClinicError(
      "تم تحديث هذا السجل من نافذة أخرى. حدّث البيانات ثم أعد المحاولة.",
      409,
    );
}
// Who performed the current write; scoped per request so concurrent clinics never mix names.
const actorScope = new AsyncLocalStorage<string>();
function audit(
  state: ClinicState,
  entry: Omit<AuditEntry, "id" | "at" | "actor" | "changes"> & {
    changes?: string[];
  },
) {
  state.activity.unshift({
    id: randomUUID(),
    at: new Date().toISOString(),
    actor: actorScope.getStore() || state.settings.doctorName,
    changes: [],
    ...entry,
  });
}
function changed(before: object, after: object): string[] {
  return Object.keys(after).filter(
    (key) =>
      !["updatedAt", "createdAt"].includes(key) &&
      JSON.stringify((before as Input)[key]) !==
        JSON.stringify((after as Input)[key]),
  );
}
function careRecord(
  input: Input, patient: Patient, existing: CareRecord | undefined, state: ClinicState, now: string,
): CareRecord {
  const kind = choice(input, "kind", Object.keys(careLabels) as CareRecord["kind"][]);
  if (existing && existing.kind !== kind) throw new ClinicError("لا يمكن تغيير نوع السجل.");
  const records = (state.obstetrics ?? []).filter(r => r.patientId === patient.id);
  const base = {
    id: existing?.id ?? randomUUID(), patientId: patient.id, notes: text(input, "notes", 5000),
    createdAt: existing?.createdAt ?? now, updatedAt: now,
  };
  const today = cairoToday();
  function pastDate(key: string, required = true) {
    const date = validDate(text(input, key, 10), required);
    if (date && (date > today || date < (patient.dateOfBirth || "1900-01-01")))
      throw new ClinicError("تاريخ السجل يجب أن يقع بين تاريخ الميلاد واليوم.");
    return date;
  }
  function validateLink(p: Pregnancy, type: "scan" | "postpartum", date: string) {
    if (type === "postpartum") {
      if (!isDelivery(p) || date < p.endDate)
        throw new ClinicError("اربط المتابعة بولادة مسجّلة في نفس التاريخ أو قبله.");
    } else {
      const start = p.lmp || (p.manualDue && addDays(p.manualDue, -280));
      if ((start && date < start) || (p.endDate && date > p.endDate))
        throw new ClinicError("تاريخ متابعة الحمل خارج فترة الحمل المسجّلة.");
    }
  }
  if (kind === "pregnancy") {
    const outcome = choice(input, "outcome", Object.keys(outcomes) as Pregnancy["outcome"][]);
    const pregnancy: Pregnancy = {
      ...base, kind, outcome, lmp: pastDate("lmp", false),
      manualDue: validDate(text(input, "manualDue", 10), false),
      endDate: outcome === "active" ? "" : pastDate("endDate"),
    };
    const due = dueDate(pregnancy);
    if (outcome === "active" && !due)
      throw new ClinicError("أدخل أول يوم لآخر دورة أو موعد الولادة الذي حددته الطبيبة.");
    if (pregnancy.endDate && pregnancy.endDate < pregnancy.lmp)
      throw new ClinicError("تاريخ انتهاء الحمل يسبق آخر دورة.");
    if (due && (due <= (pregnancy.lmp || patient.dateOfBirth || "1900-01-01") || due > addDays(today, 280)))
      throw new ClinicError("راجعي موعد الولادة المتوقع وتاريخ آخر دورة.");
    if (outcome === "active" && records.some(r => r.kind === "pregnancy" && r.outcome === "active" && r.id !== base.id))
      throw new ClinicError("يوجد حمل جارٍ بالفعل. سجّلي نتيجته قبل بدء ملف حمل جديد.");
    const from = pregnancy.lmp || (due && addDays(due, -280)) || pregnancy.endDate;
    if (pregnancy.endDate && pregnancy.endDate < from)
      throw new ClinicError("تاريخ انتهاء الحمل يسبق بدايته المقدّرة.");
    for (const r of records) {
      if (r.kind === "pregnancy" && r.id !== pregnancy.id) {
        const otherDue = dueDate(r);
        const otherFrom = r.lmp || (otherDue && addDays(otherDue, -280)) || r.endDate;
        if (from <= (r.endDate || today) && otherFrom <= (pregnancy.endDate || today))
          throw new ClinicError("فترة الحمل تتداخل مع حمل مسجّل. راجعي التواريخ.");
      }
      if ((r.kind === "scan" || r.kind === "postpartum") && r.pregnancyId === base.id)
        validateLink(pregnancy, r.kind, r.date);
    }
    return pregnancy;
  }
  const date = pastDate("date");
  const visitId = text(input, "visitId", 36);
  const attachmentId = text(input, "attachmentId", 36);
  if (visitId && !state.visits.some(v => v.id === visitId && v.patientId === patient.id))
    throw new ClinicError("الزيارة غير مرتبطة بالمريضة.");
  if (attachmentId && !state.attachments.some(f => f.id === attachmentId && f.patientId === patient.id && !f.archived))
    throw new ClinicError("اختاري مرفقًا متاحًا في ملف المريضة.");
  const entry = { ...base, date, visitId, attachmentId };
  if (kind === "cycle") {
    return {
      ...entry, kind, regularity: choice(input, "regularity", ["", "منتظمة", "غير منتظمة"], ""),
      length: input.length ? String(integer(input, "length", 1, 999)) : "",
      duration: input.duration ? String(integer(input, "duration", 1, 999)) : "",
    };
  }
  if (kind === "fertility") {
    const tests = text(input, "tests", 3000);
    const treatment = text(input, "treatment", 3000);
    if (!tests && !treatment && !entry.notes && !attachmentId)
      throw new ClinicError("أضيفي تفاصيل المتابعة أو تقريرًا.");
    return { ...entry, kind, tests, treatment };
  }
  const pregnancyId = validId(input.pregnancyId);
  const pregnancy = records.find(r => r.id === pregnancyId);
  if (pregnancy?.kind !== "pregnancy") throw new ClinicError("ملف الحمل غير مرتبط بالمريضة.");
  validateLink(pregnancy, kind, date);
  if (kind === "postpartum") {
    const assessment = text(input, "assessment", 3000);
    const plan = text(input, "plan", 3000);
    if (!assessment && !plan && !entry.notes && !attachmentId) throw new ClinicError("أضيفي تفاصيل متابعة الأم.");
    return { ...entry, kind, pregnancyId, assessment, plan };
  }
  function metric(key: string) {
    const value = text(input, key, 10);
    if (value && (!/^\d{1,6}(\.\d{1,2})?$/.test(value) || Number(value) <= 0))
      throw new ClinicError("أدخلي القياس كرقم موجب حتى منزلتين عشريتين.");
    return value;
  }
  const readings = {
    estimatedWeight: metric("estimatedWeight"), head: metric("head"), abdomen: metric("abdomen"),
    femur: metric("femur"), heartbeat: metric("heartbeat"),
  };
  if (!Object.values(readings).some(Boolean) && !entry.notes && !attachmentId)
    throw new ClinicError("أضيفي قياسًا أو ملاحظة أو مرفقًا للمتابعة.");
  return { ...entry, ...readings, kind, pregnancyId, fetus: integer(input, "fetus", 1, 12) };
}

function patientFields(input: Input) {
  const dob = validDate(text(input, "dateOfBirth", 10), false);
  if (dob && (dob > cairoToday() || dob < "1900-01-01"))
    throw new ClinicError("تاريخ الميلاد غير صحيح.");
  const phone = text(input, "phone", 30, true);
  if (!/^[+\d\s()-]{7,30}$/.test(phone))
    throw new ClinicError("رقم الهاتف غير صحيح.");
  const email = text(input, "email", 180);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new ClinicError("البريد الإلكتروني غير صحيح.");
  return {
    name: text(input, "name", 120, true),
    dateOfBirth: dob,
    gender: choice(input, "gender", ["male", "female"] as const),
    phone,
    email,
    address: text(input, "address", 500),
    bloodType: choice(
      input,
      "bloodType",
      ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const,
      "",
    ),
    allergies: text(input, "allergies", 2500),
    conditions: text(input, "conditions", 2500),
    notes: text(input, "notes", 5000),
    emergencyContact: text(input, "emergencyContact", 300),
  };
}
function checkAppointment(state: ClinicState, appointment: Appointment) {
  if (["cancelled", "no_show"].includes(appointment.status)) return;
  const start = minutes(appointment.time);
  const end = start + appointment.duration;
  const weekday = new Date(`${appointment.date}T12:00:00Z`).getUTCDay();
  if (!state.settings.workingDays.includes(weekday))
    throw new ClinicError(
      "هذا اليوم خارج أيام عمل العيادة. يمكنك تعديلها في الإعدادات.",
    );
  if (
    start < minutes(state.settings.dayStart) ||
    end > minutes(state.settings.dayEnd)
  )
    throw new ClinicError("الموعد خارج ساعات عمل العيادة.");
  const conflict = state.appointments.find(
    (other) =>
      other.id !== appointment.id &&
      other.date === appointment.date &&
      !["cancelled", "no_show"].includes(other.status) &&
      start < minutes(other.time) + other.duration &&
      end > minutes(other.time),
  );
  if (conflict)
    throw new ClinicError(
      `يوجد موعد آخر يتداخل مع هذا الوقت (${conflict.time}). اختر وقتًا مختلفًا.`,
      409,
    );
}

export function readClinicState(instanceId = "local") {
  return serialized(load, instanceId);
}

/** What the reception desk is allowed to see: no diagnoses, prescriptions, histories or audit trail. */
export function viewFor(role: ClinicRole, state: ClinicState): ClinicState {
  if (role !== "reception") return state;
  const privateFiles = new Set(state.obstetrics?.map(r => "attachmentId" in r ? r.attachmentId : ""));
  return {
    ...state,
    obstetrics: undefined,
    patients: state.patients.map((patient) => ({
      ...patient,
      bloodType: "",
      allergies: "",
      conditions: "",
      notes: "",
      emergencyContact: patient.emergencyContact,
    })),
    visits: state.visits.map((visit) => ({
      ...visit,
      chiefComplaint: "",
      diagnosis: "",
      examination: "",
      plan: "",
      notes: "",
      vitals: { bloodPressure: "", pulse: "", temperature: "", weight: "", height: "" },
      medications: [],
    })),
    attachments: state.attachments.filter(f => !privateFiles.has(f.id)).map((attachment) => ({ ...attachment, notes: "" })),
    activity: [],
  };
}
const receptionActions = new Set([
  "patient.create",
  "patient.update",
  "appointment.create",
  "appointment.update",
  "appointment.status",
  "payment.create",
]);
export interface ActionContext {
  role: ClinicRole;
  /** Name for the activity log; empty means the clinic's doctor. */
  actor: string;
}

export function executeAction(
  action: string,
  payload: unknown,
  instanceId = "local",
  context: ActionContext = { role: "doctor", actor: "" },
): Promise<ClinicState> {
  if (context.role === "reception" && !receptionActions.has(action))
    return Promise.reject(new ClinicError("هذه العملية متاحة للطبيب فقط.", 403));
  return serialized(() => actorScope.run(context.actor, async () => {
    const state = await load();
    const previous = JSON.stringify(state, null, 2);
    const input = object(payload);
    let catalogFiles: Map<string, string> | undefined;
    const now = new Date(
      Math.max(Date.now(), Date.parse(state.updatedAt) + 1),
    ).toISOString();
    const reception = context.role === "reception";
    if (action === "patient.create") {
      const fields = patientFields(input);
      if (reception)
        Object.assign(fields, { bloodType: "", allergies: "", conditions: "", notes: "" });
      const next =
        Math.max(
          0,
          ...state.patients.map(
            (patient) => Number(patient.fileNumber.replace("PT-", "")) || 0,
          ),
        ) + 1;
      const patient: Patient = {
        id: randomUUID(),
        fileNumber: `PT-${String(next).padStart(4, "0")}`,
        ...fields,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      state.patients.push(patient);
      audit(state, {
        action,
        entityType: "patient",
        entityId: patient.id,
        patientId: patient.id,
        description: `إضافة ملف المريض ${patient.name}`,
      });
    } else if (action === "patient.update" || action === "patient.archive") {
      const patient = patientById(state, input.id, true);
      checkVersion(patient, input);
      const before = { ...patient };
      if (action === "patient.archive") {
        if (typeof input.archived !== "boolean")
          throw new ClinicError("حالة الأرشفة غير صحيحة.");
        if (
          input.archived &&
          state.appointments.some(
            (item) =>
              item.patientId === patient.id &&
              item.date >= cairoToday() &&
              ["scheduled", "waiting", "in_progress"].includes(item.status),
          )
        )
          throw new ClinicError(
            "أكمل أو ألغِ المواعيد النشطة للمريض قبل أرشفة ملفه.",
          );
        patient.archived = input.archived;
      } else {
        const fields = patientFields(input);
        // Reception never sees the medical fields, so it can never overwrite them either.
        if (reception)
          Object.assign(fields, {
            bloodType: patient.bloodType,
            allergies: patient.allergies,
            conditions: patient.conditions,
            notes: patient.notes,
          });
        Object.assign(patient, fields);
      }
      patient.updatedAt = now;
      audit(state, {
        action,
        entityType: "patient",
        entityId: patient.id,
        patientId: patient.id,
        description: `${action === "patient.archive" ? (patient.archived ? "أرشفة ملف" : "إعادة تفعيل ملف") : "تحديث بيانات"} ${patient.name}`,
        changes: changed(before, patient),
      });
    } else if (
      action === "appointment.create" ||
      action === "appointment.update"
    ) {
      const patient = patientById(state, input.patientId);
      const existing =
        action === "appointment.update"
          ? state.appointments.find((item) => item.id === validId(input.id))
          : undefined;
      if (action === "appointment.update" && !existing)
        throw new ClinicError("الموعد غير موجود.", 404);
      if (existing) checkVersion(existing, input);
      if (
        existing &&
        existing.patientId !== patient.id &&
        state.visits.some((item) => item.appointmentId === existing.id)
      )
        throw new ClinicError(
          "الموعد مرتبط بزيارة طبية ولا يمكن تغيير المريض.",
        );
      const appointment: Appointment = {
        id: existing?.id || randomUUID(),
        patientId: patient.id,
        date: validDate(text(input, "date", 10, true)),
        time: validTime(text(input, "time", 5, true)),
        duration: integer(input, "duration", 5, 180),
        type: choice(
          input,
          "type",
          Object.keys(appointmentTypes) as Appointment["type"][],
        ),
        status: choice(
          input,
          "status",
          Object.keys(appointmentStatuses) as Appointment["status"][],
          "scheduled",
        ),
        notes: text(input, "notes", 2500),
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      checkAppointment(state, appointment);
      if (
        appointment.status === "completed" &&
        !state.visits.some(
          (visit) =>
            visit.appointmentId === appointment.id &&
            visit.status === "completed",
        )
      )
        throw new ClinicError(
          "أكمل الزيارة الطبية المرتبطة قبل تسجيل الموعد كمكتمل.",
        );
      const before = existing ? { ...existing } : undefined;
      if (existing) Object.assign(existing, appointment);
      else state.appointments.push(appointment);
      audit(state, {
        action,
        entityType: "appointment",
        entityId: appointment.id,
        patientId: patient.id,
        description: `${existing ? "تعديل موعد" : "حجز موعد"} ${patient.name} — ${appointment.date} ${appointment.time}`,
        changes: before ? changed(before, appointment) : [],
      });
    } else if (action === "appointment.status") {
      const appointment = state.appointments.find(
        (item) => item.id === validId(input.id),
      );
      if (!appointment) throw new ClinicError("الموعد غير موجود.", 404);
      checkVersion(appointment, input);
      const status = choice(
        input,
        "status",
        Object.keys(appointmentStatuses) as Appointment["status"][],
      );
      if (reception && status === "in_progress")
        throw new ClinicError("بدء الكشف متاح للطبيب فقط.", 403);
      if (
        status === "completed" &&
        !state.visits.some(
          (visit) =>
            visit.appointmentId === appointment.id &&
            visit.status === "completed",
        )
      )
        throw new ClinicError("أكمل تسجيل الزيارة الطبية أولًا لإتمام الكشف.");
      const candidate = { ...appointment, status };
      checkAppointment(state, candidate);
      const old = appointmentStatuses[appointment.status];
      appointment.status = status;
      appointment.updatedAt = now;
      audit(state, {
        action,
        entityType: "appointment",
        entityId: appointment.id,
        patientId: appointment.patientId,
        description: `تغيير حالة الموعد من ${old} إلى ${appointmentStatuses[status]}`,
        changes: ["status"],
      });
    } else if (action === "obstetrics.save") {
      if (state.settings.template !== "obgyn")
        throw new ClinicError("هذه الأدوات متاحة في نسخة النساء والتوليد فقط.", 403);
      const patient = patientById(state, input.patientId);
      const records = state.obstetrics ??= [];
      const existing = input.id ? records.find(r => r.id === validId(input.id) && r.patientId === patient.id) : undefined;
      if (input.id && !existing) throw new ClinicError("السجل غير موجود في ملف المريضة.", 404);
      if (existing) checkVersion(existing, input);
      const record = careRecord(input, patient, existing, state, now);
      if (existing) records[records.indexOf(existing)] = record;
      else records.unshift(record);
      audit(state, {
        action, entityType: "obstetrics", entityId: record.id, patientId: patient.id,
        description: `${existing ? "تعديل" : "إضافة"} ${careLabels[record.kind]} • ${patient.name}`,
        changes: existing ? changed(existing, record) : [],
      });
    } else if (action === "visit.save") {
      const patient = patientById(state, input.patientId);
      const existing = input.id
        ? state.visits.find((item) => item.id === validId(input.id))
        : undefined;
      if (input.id && !existing)
        throw new ClinicError("الزيارة غير موجودة.", 404);
      if (existing) {
        checkVersion(existing, input);
        if (existing.patientId !== patient.id)
          throw new ClinicError("لا يمكن نقل الزيارة لمريض آخر.");
      }
      const appointmentId = text(input, "appointmentId", 36);
      const appointment = appointmentId
        ? state.appointments.find(
            (item) =>
              item.id === validId(appointmentId) &&
              item.patientId === patient.id,
          )
        : undefined;
      if (appointmentId && !appointment)
        throw new ClinicError("الموعد غير مرتبط بهذا المريض.");
      if (appointment && ["cancelled", "no_show"].includes(appointment.status))
        throw new ClinicError(
          "هذا الموعد ملغي أو لم يحضر صاحبه. عدّل حالته قبل الكشف.",
        );
      if (
        appointment &&
        state.visits.some(
          (item) =>
            item.id !== existing?.id && item.appointmentId === appointment.id,
        )
      )
        throw new ClinicError("توجد زيارة مسجلة لهذا الموعد بالفعل.");
      const vitals = object(input.vitals);
      const values = {
        bloodPressure: text(vitals, "bloodPressure", 30),
        pulse: text(vitals, "pulse", 12),
        temperature: text(vitals, "temperature", 12),
        weight: text(vitals, "weight", 12),
        height: text(vitals, "height", 12),
      };
      const ranges = {
        pulse: [20, 300],
        temperature: [25, 45],
        weight: [0.2, 500],
        height: [20, 260],
      };
      for (const [key, [min, max]] of Object.entries(ranges)) {
        const value = values[key as keyof typeof ranges];
        if (
          value &&
          (!Number.isFinite(Number(value)) ||
            Number(value) < min ||
            Number(value) > max)
        )
          throw new ClinicError(
            "إحدى قراءات العلامات الحيوية خارج النطاق المسموح.",
          );
      }
      if (
        values.bloodPressure &&
        !/^\d{2,3}\s*\/\s*\d{2,3}$/.test(values.bloodPressure)
      )
        throw new ClinicError("أدخل الضغط بصيغة مثل 120/80.");
      if (!Array.isArray(input.medications) || input.medications.length > 30)
        throw new ClinicError("قائمة الأدوية غير صحيحة.");
      const medications = input.medications.map((value) => {
        const medication = object(value);
        return {
          name: text(medication, "name", 500, true),
          dosage: text(medication, "dosage", 120),
          frequency: text(medication, "frequency", 120),
          duration: text(medication, "duration", 120),
        };
      });
      catalogFiles = await prepareCatalogAdditions(
        instanceId,
        medications.flatMap((medication) => [
          { category: "medications" as const, label: medication.name },
          { category: "dosages" as const, label: medication.dosage },
          { category: "frequencies" as const, label: medication.frequency },
          { category: "durations" as const, label: medication.duration },
        ]),
      );
      const visit: Visit = {
        id: existing?.id || randomUUID(),
        patientId: patient.id,
        appointmentId,
        date: validDate(text(input, "date", 10, true)),
        chiefComplaint: text(input, "chiefComplaint", 5000),
        diagnosis: text(input, "diagnosis", 5000),
        examination: text(input, "examination", 8000),
        plan: text(input, "plan", 8000),
        notes: text(input, "notes", 8000),
        vitals: values,
        medications,
        followUpDate: validDate(text(input, "followUpDate", 10), false),
        status: choice(input, "status", ["draft", "completed"] as const),
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      if (
        visit.status === "completed" &&
        (!visit.chiefComplaint || !visit.diagnosis)
      )
        throw new ClinicError("أدخل سبب الزيارة والتشخيص قبل إنهاء الكشف.");
      if (visit.status === "completed" && visit.date > cairoToday())
        throw new ClinicError("لا يمكن إنهاء كشف بتاريخ في المستقبل.");
      if (visit.followUpDate && visit.followUpDate < visit.date)
        throw new ClinicError("تاريخ المتابعة يسبق تاريخ الزيارة.");
      if (appointment && appointment.date !== visit.date)
        throw new ClinicError("تاريخ الزيارة يجب أن يطابق تاريخ الموعد.");
      const before = existing ? { ...existing } : undefined;
      if (existing) Object.assign(existing, visit);
      else state.visits.unshift(visit);
      if (appointment) {
        appointment.status =
          visit.status === "completed" ? "completed" : "in_progress";
        appointment.updatedAt = now;
      }
      audit(state, {
        action,
        entityType: "visit",
        entityId: visit.id,
        patientId: patient.id,
        description: `${visit.status === "completed" ? "إتمام زيارة" : "حفظ مسودة زيارة"} ${patient.name}`,
        changes: before ? changed(before, visit) : [],
      });
    } else if (action === "attachment.archive") {
      const attachment = state.attachments.find(
        (item) => item.id === validId(input.id),
      );
      if (!attachment || attachment.archived)
        throw new ClinicError("المرفق غير موجود.", 404);
      attachment.archived = true;
      audit(state, {
        action,
        entityType: "attachment",
        entityId: attachment.id,
        patientId: attachment.patientId,
        description: `أرشفة المرفق ${attachment.name}`,
      });
    } else if (action === "payment.create") {
      const patient = patientById(state, input.patientId, true);
      const appointmentId = text(input, "appointmentId", 36);
      const appointment = appointmentId
        ? state.appointments.find(
            (item) => item.id === validId(appointmentId) && item.patientId === patient.id,
          )
        : undefined;
      if (appointmentId && !appointment)
        throw new ClinicError("الموعد غير مرتبط بهذا المريض.");
      if (
        appointment &&
        state.payments.some((item) => item.appointmentId === appointment.id && item.status === "paid")
      )
        throw new ClinicError("تم تحصيل هذا الموعد بالفعل.", 409);
      const date = reception ? cairoToday() : validDate(text(input, "date", 10) || cairoToday());
      if (date > cairoToday()) throw new ClinicError("لا يمكن تسجيل تحصيل بتاريخ في المستقبل.");
      const payment: Payment = {
        id: randomUUID(),
        patientId: patient.id,
        appointmentId,
        date,
        amount: integer(input, "amount", 0, 1_000_000),
        method: choice(input, "method", Object.keys(paymentMethods) as Payment["method"][]),
        note: text(input, "note", 500),
        status: "paid",
        voidReason: "",
        receivedBy: context.actor || state.settings.doctorName,
        createdAt: now,
        updatedAt: now,
      };
      if (payment.amount === 0 && !payment.note)
        throw new ClinicError("اكتب سبب الإعفاء في الملاحظات.");
      state.payments.unshift(payment);
      audit(state, {
        action,
        entityType: "payment",
        entityId: payment.id,
        patientId: patient.id,
        description: payment.amount
          ? `تحصيل ${payment.amount} ج.م من ${patient.name} (${paymentMethods[payment.method]})`
          : `إعفاء ${patient.name} من الرسوم`,
      });
    } else if (action === "payment.void") {
      const payment = state.payments.find((item) => item.id === validId(input.id));
      if (!payment || payment.status === "void") throw new ClinicError("التحصيل غير موجود.", 404);
      checkVersion(payment, input);
      payment.status = "void";
      payment.voidReason = text(input, "reason", 500, true);
      payment.updatedAt = now;
      const patient = state.patients.find((item) => item.id === payment.patientId);
      audit(state, {
        action,
        entityType: "payment",
        entityId: payment.id,
        patientId: payment.patientId,
        description: `إلغاء تحصيل ${payment.amount} ج.م من ${patient?.name || "مريض"}: ${payment.voidReason}`,
        changes: ["status"],
      });
    } else if (action === "settings.update") {
      checkVersion(state.settings, input);
      const before = { ...state.settings };
      const dayStart = validTime(text(input, "dayStart", 5, true));
      const dayEnd = validTime(text(input, "dayEnd", 5, true));
      if (dayStart >= dayEnd)
        throw new ClinicError("وقت نهاية العمل يجب أن يكون بعد البداية.");
      if (
        !Array.isArray(input.workingDays) ||
        !input.workingDays.length ||
        input.workingDays.some(
          (day) => !Number.isInteger(day) || day < 0 || day > 6,
        )
      )
        throw new ClinicError("اختر يوم عمل واحدًا على الأقل.");
      state.settings = {
        template: before.template,
        doctorName: text(input, "doctorName", 120, true),
        specialty: text(input, "specialty", 120, true),
        clinicName: text(input, "clinicName", 160, true),
        phone: text(input, "phone", 30),
        email: text(input, "email", 180),
        address: text(input, "address", 500),
        dayStart,
        dayEnd,
        slotDuration: integer(input, "slotDuration", 5, 120),
        workingDays: [...new Set(input.workingDays)] as number[],
        timezone: "Africa/Cairo",
        fees: (() => {
          const fees = input.fees === undefined ? state.settings.fees : object(input.fees);
          return Object.fromEntries(
            Object.keys(defaultFees).map((key) => [key, integer(fees as Input, key, 0, 1_000_000)]),
          ) as ClinicState["settings"]["fees"];
        })(),
        updatedAt: now,
      };
      audit(state, {
        action,
        entityType: "settings",
        entityId: "",
        patientId: "",
        description: "تحديث إعدادات الطبيب والعيادة",
        changes: changed(before, state.settings),
      });
    } else throw new ClinicError("العملية المطلوبة غير معروفة.");
    await persist(state, previous, catalogFiles);
    return state;
  }), instanceId);
}

function attachmentPath(patientId: string, id: string) {
  return attachmentFilePath(
    scopedInstanceId(),
    validId(patientId),
    validId(id),
  );
}
const allowedMime = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
];
function verifyFile(bytes: Buffer, mime: string) {
  if (mime === "application/pdf")
    return bytes.subarray(0, 5).toString() === "%PDF-";
  if (mime === "image/png")
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/jpeg")
    return (
      bytes.length > 3 &&
      bytes[0] === 255 &&
      bytes[1] === 216 &&
      bytes[2] === 255
    );
  if (mime === "image/webp")
    return (
      bytes.subarray(0, 4).toString() === "RIFF" &&
      bytes.subarray(8, 12).toString() === "WEBP"
    );
  return mime === "text/plain" && !bytes.includes(0);
}

export function saveAttachment(
  input: {
    patientId: string;
    visitId: string;
    name: string;
    mime: string;
    category: string;
    notes: string;
    bytes: Buffer;
  },
  instanceId = "local",
  actor = "",
): Promise<ClinicState> {
  return serialized(() => actorScope.run(actor, async () => {
    const state = await load();
    const patient = patientById(state, input.patientId);
    const previous = JSON.stringify(state, null, 2);
    if (
      !allowedMime.includes(input.mime) ||
      !verifyFile(input.bytes, input.mime)
    )
      throw new ClinicError(
        "نوع الملف أو محتواه غير مدعوم. ارفع PDF أو صورة أو ملفًا نصيًا.",
      );
    if (!input.bytes.length || input.bytes.length > 10 * 1024 * 1024)
      throw new ClinicError("يجب أن يكون حجم الملف بين 1 بايت و10 ميجابايت.");
    if (
      input.visitId &&
      !state.visits.some(
        (visit) =>
          visit.id === validId(input.visitId) && visit.patientId === patient.id,
      )
    )
      throw new ClinicError("الزيارة غير مرتبطة بالمريض.");
    const id = randomUUID();
    const name = path
      .basename(input.name.replace(/\\/g, "/"))
      .replace(/[\x00-\x1f\x7f]/g, "")
      .slice(0, 180);
    if (!name) throw new ClinicError("اسم الملف غير صحيح.");
    const category = choice(
      { category: input.category },
      "category",
      Object.keys(fileCategories) as Attachment["category"][],
    );
    const attachment: Attachment = {
      id,
      patientId: patient.id,
      visitId: input.visitId,
      name,
      mime: input.mime,
      size: input.bytes.length,
      category,
      notes: text({ notes: input.notes }, "notes", 2000),
      archived: false,
      createdAt: new Date().toISOString(),
    };
    const target = attachmentPath(patient.id, id);
    await atomicWrite(target, input.bytes);
    try {
      state.attachments.unshift(attachment);
      audit(state, {
        action: "attachment.create",
        entityType: "attachment",
        entityId: id,
        patientId: patient.id,
        description: `رفع ${name} إلى ملف ${patient.name}`,
      });
      await persist(state, previous);
    } catch (error) {
      /* Keep bytes: a prepared transaction may be recovered on the next request. */ throw error;
    }
    return state;
  }), instanceId);
}

export function downloadAttachment(id: string, instanceId = "local") {
  return serialized(async () => {
    const state = await load();
    const attachment = state.attachments.find(
      (item) => item.id === validId(id) && !item.archived,
    );
    if (!attachment) throw new ClinicError("المرفق غير موجود.", 404);
    let bytes: Buffer;
    try {
      bytes = await readFile(
        attachmentPath(attachment.patientId, attachment.id),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        throw new ClinicError("الملف الأصلي غير موجود على الجهاز.", 404);
      throw error;
    }
    const previous = JSON.stringify(state, null, 2);
    audit(state, {
      action: "attachment.download",
      entityType: "attachment",
      entityId: id,
      patientId: attachment.patientId,
      description: `تنزيل المرفق ${attachment.name}`,
    });
    await persist(state, previous);
    return { attachment, bytes };
  }, instanceId);
}

export function exportBackup(instanceId = "local"): Promise<ClinicBackup> {
  return serialized(async () => {
    const state = await load();
    const files = await Promise.all(
      state.attachments.map(async (attachment) => ({
        id: attachment.id,
        patientId: attachment.patientId,
        base64: (
          await readFile(attachmentPath(attachment.patientId, attachment.id))
        ).toString("base64"),
      })),
    );
    return {
      format: "wisal-local-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      state,
      files,
      catalogs: await exportCatalogOverrides(instanceId),
    };
  }, instanceId);
}

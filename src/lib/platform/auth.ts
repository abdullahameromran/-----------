import "server-only";
import { randomBytes, createHash } from "node:crypto";
import path from "node:path";
import { cookies } from "next/headers";
import { unlink } from "node:fs/promises";
import { ClinicError } from "./errors";
import {
  exists,
  fileLock,
  instanceDirectory,
  platformDirectory,
  readJson,
  writeJson,
} from "./filesystem";
import {
  ensurePlatform,
  getInstance,
  assertInstanceEnabled,
  platformEvent,
} from "./instances";
import { hashPassword, verifyPassword } from "./passwords";
import type { AccessRecord, PasswordRecord, SessionRecord } from "./types";
import { clientInstallation, assertOwnerInstallation } from "./deployment";
import { findStaff, findStaffByUsername } from "./staff";

interface Owner {
  name: string;
  password: PasswordRecord;
  updatedAt: string;
}
const ownerPath = path.join(platformDirectory, "system", "owner.json");
const ownerCookie = "wisal_owner_session";
const doctorCookie = (id: string) => `wisal_doctor_${id}`;
const staffCookie = (id: string) => `wisal_staff_${id}`;
const cookieFor = (role: SessionRecord["role"], id: string) =>
  role === "owner" ? ownerCookie : role === "doctor" ? doctorCookie(id) : staffCookie(id);
const sessionPath = (token: string) =>
  path.join(
    platformDirectory,
    "system",
    "sessions",
    `${createHash("sha256").update(token).digest("hex")}.json`,
  );
const attemptsGlobal = globalThis as typeof globalThis & {
  wisalLoginAttempts?: Map<string, { count: number; until: number }>;
};
const attempts = (attemptsGlobal.wisalLoginAttempts ??= new Map());

function limit(key: string) {
  const value = attempts.get(key);
  if (value && value.until > Date.now() && value.count >= 8)
    throw new ClinicError(
      "محاولات دخول كثيرة. انتظر دقيقة ثم أعد المحاولة.",
      429,
    );
}
function failed(key: string) {
  const old = attempts.get(key);
  attempts.set(key, {
    count: old && old.until > Date.now() ? old.count + 1 : 1,
    until: Date.now() + 60000,
  });
}
async function issue(
  role: SessionRecord["role"],
  clinicId: string,
  credentialVersion: string,
  staffId?: string,
) {
  const token = randomBytes(32).toString("hex");
  const age = 12 * 60 * 60;
  await writeJson(sessionPath(token), {
    role,
    clinicId,
    credentialVersion,
    ...(staffId ? { staffId } : {}),
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + age * 1000).toISOString(),
  } satisfies SessionRecord);
  (await cookies()).set(
    cookieFor(role, clinicId),
    token,
    {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      maxAge: age,
      secure: process.env.COOKIE_SECURE === "true",
    },
  );
}
async function readSession(name: string) {
  const token = (await cookies()).get(name)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const target = sessionPath(token);
  if (!(await exists(target))) return null;
  const session = await readJson<SessionRecord>(target);
  if (session.expiresAt <= new Date().toISOString()) return null;
  return session;
}
export async function ownerConfigured() {
  await assertOwnerInstallation();
  await ensurePlatform();
  return exists(ownerPath);
}
export async function ownerSession() {
  if (await clientInstallation()) return null;
  const session = await readSession(ownerCookie);
  if (!session || session.role !== "owner" || !(await exists(ownerPath)))
    return null;
  const owner = await readJson<Owner>(ownerPath);
  return owner.updatedAt === session.credentialVersion
    ? { name: owner.name, role: "owner" as const }
    : null;
}
export async function requireOwner() {
  await assertOwnerInstallation();
  const owner = await ownerSession();
  if (!owner) throw new ClinicError("سجّل دخول المالك أولًا.", 401);
  return owner;
}
export async function setupOwner(name: unknown, password: unknown) {
  await assertOwnerInstallation();
  await ensurePlatform();
  if (typeof name !== "string" || !name.trim() || name.length > 120)
    throw new ClinicError("أدخل اسم المالك.");
  const hash = await hashPassword(password);
  const owner = await fileLock(
    path.join(platformDirectory, "system"),
    async () => {
      if (await exists(ownerPath))
        throw new ClinicError(
          "تم تجهيز حساب المالك بالفعل. استخدم تسجيل الدخول.",
          409,
        );
      const record: Owner = {
        name: name.trim(),
        password: hash,
        updatedAt: new Date().toISOString(),
      };
      await writeJson(ownerPath, record);
      return record;
    },
  );
  await issue("owner", "", owner.updatedAt);
  await platformEvent("owner.setup", "", "إنشاء حساب المالك المحلي");
}
export async function loginOwner(password: unknown) {
  await assertOwnerInstallation();
  await ensurePlatform();
  limit("owner");
  if (!(await exists(ownerPath)))
    throw new ClinicError("جهّز حساب المالك أولًا.");
  const owner = await readJson<Owner>(ownerPath);
  if (!(await verifyPassword(password, owner.password))) {
    failed("owner");
    throw new ClinicError("كلمة المرور غير صحيحة.", 401);
  }
  attempts.delete("owner");
  await issue("owner", "", owner.updatedAt);
}
export async function loginDoctor(id: string, password: unknown) {
  const instance = await getInstance(id);
  assertInstanceEnabled(instance);
  limit(`doctor:${id}`);
  const access = await readJson<AccessRecord>(
    path.join(instanceDirectory(id), "access.json"),
  );
  if (!access.password)
    throw new ClinicError("لم يجهّز المالك كلمة مرور الطبيب لهذه النسخة بعد.");
  if (!(await verifyPassword(password, access.password))) {
    failed(`doctor:${id}`);
    throw new ClinicError("كلمة المرور غير صحيحة.", 401);
  }
  attempts.delete(`doctor:${id}`);
  await issue("doctor", id, access.updatedAt);
}
export async function loginReception(id: string, username: unknown, password: unknown) {
  const instance = await getInstance(id);
  assertInstanceEnabled(instance);
  const key = `reception:${id}:${typeof username === "string" ? username.trim().toLowerCase().slice(0, 40) : ""}`;
  limit(key);
  const member = await findStaffByUsername(id, username);
  if (!member || !member.active || !(await verifyPassword(password, member.password))) {
    failed(key);
    throw new ClinicError("اسم المستخدم أو كلمة المرور غير صحيحة.", 401);
  }
  attempts.delete(key);
  await issue("reception", id, member.updatedAt, member.id);
}
export type ClinicAccess = {
  instance: Awaited<ReturnType<typeof getInstance>>;
  role: "owner" | "doctor" | "reception";
  /** Display name recorded in the activity log; empty means the clinic's doctor. */
  actor: string;
};
export async function clinicAccess(id: string): Promise<ClinicAccess> {
  const instance = await getInstance(id);
  assertInstanceEnabled(instance);
  const owner = await ownerSession();
  if (owner) return { instance, role: "owner", actor: "" };
  const session = await readSession(doctorCookie(id));
  if (session && session.role === "doctor" && session.clinicId === id) {
    const access = await readJson<AccessRecord>(
      path.join(instanceDirectory(id), "access.json"),
    );
    if (session.credentialVersion === access.updatedAt)
      return { instance, role: "doctor", actor: "" };
  }
  const staff = await readSession(staffCookie(id));
  if (staff && staff.role === "reception" && staff.clinicId === id && staff.staffId) {
    const member = await findStaff(id, staff.staffId);
    if (member && member.active && member.updatedAt === staff.credentialVersion)
      return { instance, role: "reception", actor: member.name };
  }
  throw new ClinicError(
    session ? "انتهت جلسة الدخول. سجّل الدخول بكلمة المرور الحالية." : "سجّل الدخول لهذه النسخة أولًا.",
    401,
  );
}
/** Only the doctor (or the owner) may reach medical records, settings, backups and team accounts. */
export async function doctorAccess(id: string) {
  const access = await clinicAccess(id);
  if (access.role === "reception")
    throw new ClinicError("هذه الصفحة متاحة للطبيب فقط.", 403);
  return access;
}
export async function logout(role: SessionRecord["role"], id = "") {
  const jar = await cookies();
  const name = cookieFor(role, id);
  const token = jar.get(name)?.value;
  if (token && /^[a-f0-9]{64}$/.test(token))
    await unlink(sessionPath(token)).catch(() => undefined);
  jar.delete(name);
}

export async function updateOwnerAccount(data: Record<string, unknown>) {
  await requireOwner();
  const current = await readJson<Owner>(ownerPath);
  if (!(await verifyPassword(data.currentPassword, current.password)))
    throw new ClinicError("كلمة المرور الحالية غير صحيحة.", 401);
  if (
    typeof data.name !== "string" ||
    !data.name.trim() ||
    data.name.length > 120
  )
    throw new ClinicError("أدخل اسم المالك.");
  const password = data.newPassword
    ? await hashPassword(data.newPassword)
    : current.password;
  const updated = await fileLock(
    path.join(platformDirectory, "system"),
    async () => {
      const latest = await readJson<Owner>(ownerPath);
      if (latest.updatedAt !== current.updatedAt)
        throw new ClinicError("تغيّر حساب المالك. سجّل الدخول مجددًا.", 409);
      const value: Owner = {
        name: String(data.name).trim(),
        password,
        updatedAt: new Date(
          Math.max(Date.now(), Date.parse(current.updatedAt) + 1),
        ).toISOString(),
      };
      await writeJson(ownerPath, value);
      return value;
    },
  );
  await issue("owner", "", updated.updatedAt);
  await platformEvent(
    "owner.update",
    "",
    "تحديث حساب المالك وإبطال الجلسات السابقة",
  );
}

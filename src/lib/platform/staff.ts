import "server-only";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { ClinicError } from "./errors";
import { exists, fileLock, instanceDirectory, readJson, writeJson } from "./filesystem";
import { hashPassword } from "./passwords";
import type { PasswordRecord } from "./types";

/** A clinic team member who signs in on the reception PC. Never sent to the browser with its password. */
export interface StaffMember {
  id: string;
  name: string;
  username: string;
  role: "reception";
  password: PasswordRecord;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
interface StaffFile {
  version: 1;
  members: StaffMember[];
}
export type PublicStaffMember = Omit<StaffMember, "password">;

const staffPath = (clinicId: string) => path.join(instanceDirectory(clinicId), "staff.json");
const usernamePattern = /^[a-z0-9._-]{3,32}$/;

export async function readStaff(clinicId: string): Promise<StaffFile> {
  const target = staffPath(clinicId);
  if (!(await exists(target))) return { version: 1, members: [] };
  const file = await readJson<StaffFile>(target);
  if (file.version !== 1 || !Array.isArray(file.members))
    throw new ClinicError("ملف فريق العيادة غير صالح. لم يتم تعديله.", 500);
  return file;
}
export function publicStaff(member: StaffMember): PublicStaffMember {
  const { password: _password, ...rest } = member;
  return rest;
}
export async function findStaffByUsername(clinicId: string, username: unknown) {
  if (typeof username !== "string") return null;
  const key = username.trim().toLowerCase();
  return (await readStaff(clinicId)).members.find((member) => member.username === key) || null;
}
export async function findStaff(clinicId: string, id: string) {
  return (await readStaff(clinicId)).members.find((member) => member.id === id) || null;
}

function name(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 120)
    throw new ClinicError("أدخل اسم الموظف.");
  return value.trim();
}
function bump(previous: string) {
  return new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString();
}

export async function staffAction(clinicId: string, data: Record<string, unknown>) {
  const password = data.action === "create" || data.action === "password" ? await hashPassword(data.password) : null;
  return fileLock(instanceDirectory(clinicId), async () => {
    const file = await readStaff(clinicId);
    const now = new Date().toISOString();
    if (data.action === "create") {
      if (file.members.length >= 20) throw new ClinicError("وصلت للحد الأقصى لحسابات الفريق.");
      const username = typeof data.username === "string" ? data.username.trim().toLowerCase() : "";
      if (!usernamePattern.test(username))
        throw new ClinicError("اسم المستخدم من 3 إلى 32 حرفًا إنجليزيًا أو أرقام بدون مسافات.");
      if (file.members.some((member) => member.username === username))
        throw new ClinicError("اسم المستخدم مستخدم بالفعل. اختر اسمًا آخر.", 409);
      file.members.push({
        id: randomUUID(),
        name: name(data.name),
        username,
        role: "reception",
        password: password!,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
    } else {
      const member = file.members.find((item) => item.id === data.id);
      if (!member) throw new ClinicError("الموظف غير موجود.", 404);
      if (data.action === "password") {
        member.password = password!;
      } else if (data.action === "update") {
        member.name = name(data.name);
        if (typeof data.active !== "boolean") throw new ClinicError("حالة الحساب غير صحيحة.");
        member.active = data.active;
      } else throw new ClinicError("العملية غير صحيحة.");
      // A new version invalidates the member's open sessions (password change or deactivation).
      member.updatedAt = bump(member.updatedAt);
    }
    await writeJson(staffPath(clinicId), file);
    return file.members.map(publicStaff);
  });
}

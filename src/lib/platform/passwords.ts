import "server-only";
import { randomBytes, scrypt as derive, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { ClinicError } from "./errors";
import type { PasswordRecord } from "./types";

const scrypt = promisify(derive);
export async function hashPassword(value: unknown): Promise<PasswordRecord> {
  if (typeof value !== "string" || value.length < 8 || value.length > 160)
    throw new ClinicError("استخدم كلمة مرور من 8 إلى 160 حرفًا.");
  const salt = randomBytes(16).toString("hex");
  const hash = ((await scrypt(value, salt, 64)) as Buffer).toString("hex");
  return { salt, hash };
}
export async function verifyPassword(value: unknown, record: PasswordRecord) {
  if (typeof value !== "string" || value.length > 160) return false;
  const computed = (await scrypt(value, record.salt, 64)) as Buffer;
  const expected = Buffer.from(record.hash, "hex");
  return (
    computed.length === expected.length && timingSafeEqual(computed, expected)
  );
}

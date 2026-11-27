import "server-only";
import { clinicAccess, doctorAccess, requireOwner } from "./auth";
import { ClinicError } from "./errors";
import { localRequest } from "@/lib/clinic/http";

export async function ownerRequest(request: Request, mutation = false) {
  localRequest(request, mutation);
  return requireOwner();
}
/** Any signed-in clinic role (owner, doctor or reception). Reachable from the clinic LAN when enabled. */
export async function clinicRequest(
  request: Request,
  id: string,
  mutation = false,
) {
  localRequest(request, mutation, true);
  return clinicAccess(id);
}
/** Doctor or owner only: medical files, backups, catalogs, settings, team and network. */
export async function doctorRequest(
  request: Request,
  id: string,
  mutation = false,
) {
  localRequest(request, mutation, true);
  return doctorAccess(id);
}
export async function jsonBody(
  request: Request,
  max = 1024 * 1024,
): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new ClinicError("صيغة الطلب يجب أن تكون JSON.", 415);
  if (Number(request.headers.get("content-length")) > max)
    throw new ClinicError("حجم الطلب أكبر من المسموح.", 413);
  const content = await request.text();
  if (Buffer.byteLength(content, "utf8") > max)
    throw new ClinicError("حجم الطلب أكبر من المسموح.", 413);
  const value = JSON.parse(content);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ClinicError("بيانات الطلب غير صحيحة.");
  return value;
}

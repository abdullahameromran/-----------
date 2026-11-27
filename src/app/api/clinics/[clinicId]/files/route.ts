import { apiError, privateHeaders } from "@/lib/clinic/http";
import { saveAttachment, viewFor } from "@/lib/clinic/store";
import { ClinicError } from "@/lib/platform/errors";
import { clinicRequest } from "@/lib/platform/api";

export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await params;
    const access = await clinicRequest(request, clinicId, true);
    if (Number(request.headers.get("content-length")) > 11 * 1024 * 1024)
      throw new ClinicError("الملف أكبر من 10 ميجابايت.", 413);
    const data = await request.formData();
    const file = data.get("file");
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024)
      throw new ClinicError("اختر ملفًا بحجم حتى 10 ميجابايت.");
    const state = await saveAttachment(
      {
        patientId: String(data.get("patientId") || ""),
        visitId: String(data.get("visitId") || ""),
        category: String(data.get("category") || "other"),
        notes: String(data.get("notes") || ""),
        name: file.name,
        mime: file.type || "application/octet-stream",
        bytes: Buffer.from(await file.arrayBuffer()),
      },
      clinicId,
      access.actor,
    );
    return Response.json(viewFor(access.role, state), { headers: privateHeaders });
  } catch (error) {
    return apiError(error);
  }
}

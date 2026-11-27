import { localRequest, apiError, privateHeaders } from "@/lib/clinic/http";
import { jsonBody } from "@/lib/platform/api";
import { importOfflineLicense } from "@/lib/platform/offline-license";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    localRequest(request, true);
    const clinicId = await importOfflineLicense(await jsonBody(request, 32768));
    return Response.json({ ok: true, clinicId }, { headers: privateHeaders });
  } catch (error) {
    return apiError(error);
  }
}

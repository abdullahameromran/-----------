import { apiError, privateHeaders } from "@/lib/clinic/http";
import { readClinicState, viewFor } from "@/lib/clinic/store";
import { clinicRequest } from "@/lib/platform/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await params;
    const access = await clinicRequest(request, clinicId);
    return Response.json(viewFor(access.role, await readClinicState(clinicId)), {
      headers: privateHeaders,
    });
  } catch (error) {
    return apiError(error);
  }
}

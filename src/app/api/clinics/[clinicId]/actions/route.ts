import { apiError, privateHeaders } from "@/lib/clinic/http";
import { executeAction, viewFor } from "@/lib/clinic/store";
import { ClinicError } from "@/lib/platform/errors";
import { clinicRequest, jsonBody } from "@/lib/platform/api";

export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await params;
    const access = await clinicRequest(request, clinicId, true);
    const data = await jsonBody(request);
    if (typeof data.action !== "string")
      throw new ClinicError("العملية غير صحيحة.");
    return Response.json(
      viewFor(
        access.role,
        await executeAction(data.action, data.payload, clinicId, {
          role: access.role,
          actor: access.actor,
        }),
      ),
      { headers: privateHeaders },
    );
  } catch (error) {
    return apiError(error);
  }
}

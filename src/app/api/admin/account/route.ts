import { apiError, privateHeaders } from "@/lib/clinic/http";
import { ownerRequest, jsonBody } from "@/lib/platform/api";
import { updateOwnerAccount } from "@/lib/platform/auth";

export const runtime = "nodejs";
export async function PATCH(request: Request) {
  try {
    await ownerRequest(request, true);
    await updateOwnerAccount(await jsonBody(request, 4096));
    return Response.json({ ok: true }, { headers: privateHeaders });
  } catch (error) {
    return apiError(error);
  }
}

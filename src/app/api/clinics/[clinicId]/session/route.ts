import { localRequest, apiError, privateHeaders } from "@/lib/clinic/http";
import { loginDoctor, loginReception, logout } from "@/lib/platform/auth";
import { jsonBody } from "@/lib/platform/api";
import { ClinicError } from "@/lib/platform/errors";

export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    localRequest(request, true, true);
    const { clinicId } = await params;
    const data = await jsonBody(request, 4096);
    if (data.action === "login") await loginDoctor(clinicId, data.password);
    else if (data.action === "login-reception")
      await loginReception(clinicId, data.username, data.password);
    else if (data.action === "logout") {
      await logout("doctor", clinicId);
      await logout("reception", clinicId);
    }
    else throw new ClinicError("العملية غير صحيحة.");
    return Response.json({ ok: true }, { headers: privateHeaders });
  } catch (error) {
    return apiError(error);
  }
}

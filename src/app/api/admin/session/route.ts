import { localRequest, apiError, privateHeaders } from "@/lib/clinic/http";
import {
  loginOwner,
  logout,
  ownerConfigured,
  ownerSession,
  setupOwner,
} from "@/lib/platform/auth";
import { jsonBody } from "@/lib/platform/api";
import { ClinicError } from "@/lib/platform/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    localRequest(request);
    return Response.json(
      { configured: await ownerConfigured(), owner: await ownerSession() },
      { headers: privateHeaders },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    localRequest(request, true);
    const data = await jsonBody(request, 4096);
    if (data.action === "setup") await setupOwner(data.name, data.password);
    else if (data.action === "login") await loginOwner(data.password);
    else if (data.action === "logout") await logout("owner");
    else throw new ClinicError("العملية غير صحيحة.");
    return Response.json({ ok: true }, { headers: privateHeaders });
  } catch (error) {
    return apiError(error);
  }
}

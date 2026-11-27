import { apiError, privateHeaders } from "@/lib/clinic/http";
import { ownerRequest, jsonBody } from "@/lib/platform/api";
import {
  updateInstance,
  listInstances,
  setDoctorPassword,
} from "@/lib/platform/instances";
import { ClinicError } from "@/lib/platform/errors";

export const runtime = "nodejs";
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    await ownerRequest(request, true);
    const { clinicId } = await params;
    const data = await jsonBody(request);
    if (data.action === "password")
      await setDoctorPassword(clinicId, data.password);
    else if (data.action === "update") await updateInstance(clinicId, data);
    else throw new ClinicError("العملية غير صحيحة.");
    return Response.json(
      { instances: await listInstances() },
      { headers: privateHeaders },
    );
  } catch (error) {
    return apiError(error);
  }
}

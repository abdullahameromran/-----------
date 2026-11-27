import { apiError, privateHeaders } from "@/lib/clinic/http";
import { doctorRequest, jsonBody } from "@/lib/platform/api";
import { publicStaff, readStaff, staffAction } from "@/lib/platform/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await params;
    await doctorRequest(request, clinicId);
    const staff = await readStaff(clinicId);
    return Response.json({ members: staff.members.map(publicStaff) }, { headers: privateHeaders });
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await params;
    await doctorRequest(request, clinicId, true);
    const members = await staffAction(clinicId, await jsonBody(request, 8192));
    return Response.json({ members }, { headers: privateHeaders });
  } catch (error) {
    return apiError(error);
  }
}

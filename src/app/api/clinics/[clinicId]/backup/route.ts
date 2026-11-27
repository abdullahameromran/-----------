import { apiError, privateHeaders } from "@/lib/clinic/http";
import { exportBackup } from "@/lib/clinic/store";
import { doctorRequest } from "@/lib/platform/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await params;
    await doctorRequest(request, clinicId);
    const backup = await exportBackup(clinicId);
    return Response.json(backup, {
      headers: {
        ...privateHeaders,
        "Content-Disposition": `attachment; filename="wisal-${clinicId}-${backup.exportedAt.slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

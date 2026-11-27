import { apiError, privateHeaders } from "@/lib/clinic/http";
import { ownerRequest } from "@/lib/platform/api";
import { getInstance, platformEvent } from "@/lib/platform/instances";
import { exportBackup } from "@/lib/clinic/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    await ownerRequest(request);
    const { clinicId } = await params;
    await getInstance(clinicId);
    const backup = await exportBackup(clinicId);
    await platformEvent(
      "instance.backup",
      clinicId,
      "تصدير نسخة احتياطية كاملة للبيانات والمرفقات",
    );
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

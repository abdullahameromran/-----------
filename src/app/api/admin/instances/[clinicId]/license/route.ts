import { apiError, privateHeaders } from "@/lib/clinic/http";
import { ownerRequest } from "@/lib/platform/api";
import { getInstance, platformEvent } from "@/lib/platform/instances";
import { issueOfflineLicense } from "@/lib/platform/offline-license";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    await ownerRequest(request);
    const { clinicId } = await params;
    const instance = await getInstance(clinicId);
    const { envelope } = await issueOfflineLicense(instance);
    await platformEvent(
      "instance.license",
      clinicId,
      "إصدار ملف تفعيل موقّع للنقل دون إنترنت",
    );
    return Response.json(envelope, {
      headers: {
        ...privateHeaders,
        "Content-Disposition": `attachment; filename="${clinicId}.wisal-license.json"`,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

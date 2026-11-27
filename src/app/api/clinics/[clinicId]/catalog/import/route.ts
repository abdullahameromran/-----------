import { apiError, privateHeaders } from "@/lib/clinic/http";
import { doctorRequest, jsonBody } from "@/lib/platform/api";
import { importCatalogTransfer } from "@/lib/catalog/transfer";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await params;
    const access = await doctorRequest(request, clinicId, true);
    const count = await importCatalogTransfer(
      clinicId,
      await jsonBody(request, 10 * 1024 * 1024),
      access.instance.doctorName,
    );
    return Response.json({ count }, { headers: privateHeaders });
  } catch (error) {
    return apiError(error);
  }
}

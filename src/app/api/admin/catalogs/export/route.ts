import { apiError, privateHeaders } from "@/lib/clinic/http";
import { ownerRequest } from "@/lib/platform/api";
import { exportCatalogTransfer } from "@/lib/catalog/transfer";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    await ownerRequest(request);
    const id = new URL(request.url).searchParams.get("clinicId") || "local";
    return Response.json(await exportCatalogTransfer(id), {
      headers: {
        ...privateHeaders,
        "Content-Disposition": `attachment; filename="${id}.wisal-catalogs.json"`,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

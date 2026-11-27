import { apiError, privateHeaders } from "@/lib/clinic/http";
import { doctorRequest, jsonBody } from "@/lib/platform/api";
import {
  categoryValue,
  saveCatalogEntry,
  searchCatalog,
} from "@/lib/catalog/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await params;
    await doctorRequest(request, clinicId);
    const query = new URL(request.url).searchParams;
    return Response.json(
      await searchCatalog(clinicId, categoryValue(query.get("category")), {
        query: query.get("q") || "",
        page: Number(query.get("page") || 1),
        pageSize: Number(query.get("limit") || 30),
      }),
      { headers: privateHeaders },
    );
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
    const access = await doctorRequest(request, clinicId, true);
    const result = await saveCatalogEntry(
      clinicId,
      await jsonBody(request, 32768),
      access.role === "owner" ? "مالك النظام" : access.instance.doctorName,
      false,
    );
    return Response.json(result, {
      status: result.created ? 201 : 200,
      headers: privateHeaders,
    });
  } catch (error) {
    return apiError(error);
  }
}

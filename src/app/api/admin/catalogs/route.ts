import { apiError, privateHeaders } from "@/lib/clinic/http";
import { ownerRequest, jsonBody } from "@/lib/platform/api";
import {
  categoryValue,
  saveCatalogEntry,
  searchCatalog,
} from "@/lib/catalog/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    await ownerRequest(request);
    const query = new URL(request.url).searchParams;
    return Response.json(
      await searchCatalog(
        query.get("clinicId") || "local",
        categoryValue(query.get("category")),
        {
          query: query.get("q") || "",
          page: Number(query.get("page") || 1),
          pageSize: 30,
          admin: true,
          status: query.get("status") || "all",
        },
      ),
      { headers: privateHeaders },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    const owner = await ownerRequest(request, true);
    const body = await jsonBody(request, 32768);
    return Response.json(
      await saveCatalogEntry(
        typeof body.clinicId === "string" ? body.clinicId : "local",
        body,
        owner.name,
        true,
      ),
      { headers: privateHeaders },
    );
  } catch (error) {
    return apiError(error);
  }
}

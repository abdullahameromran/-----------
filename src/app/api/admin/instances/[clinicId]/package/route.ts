import { readFile } from "node:fs/promises";
import { apiError, privateHeaders } from "@/lib/clinic/http";
import { ownerRequest } from "@/lib/platform/api";
import { buildClientPackage } from "@/lib/platform/package-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    await ownerRequest(request);
    const { clinicId } = await params;
    const { archive } = await buildClientPackage(clinicId);
    const bytes = await readFile(archive);
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...privateHeaders,
        "Content-Type": "application/zip",
        "Content-Length": String(bytes.length),
        "Content-Disposition": `attachment; filename="wisal-${clinicId}-offline.zip"`,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

import { apiError, privateHeaders } from "@/lib/clinic/http";
import { downloadAttachment } from "@/lib/clinic/store";
import { doctorRequest } from "@/lib/platform/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string; id: string }> },
) {
  try {
    const { clinicId, id } = await params;
    await doctorRequest(request, clinicId);
    const { attachment, bytes } = await downloadAttachment(id, clinicId);
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...privateHeaders,
        "Content-Type": attachment.mime,
        "Content-Length": String(bytes.length),
        "Content-Disposition": `attachment; filename="medical-file"; filename*=UTF-8''${encodeURIComponent(attachment.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}

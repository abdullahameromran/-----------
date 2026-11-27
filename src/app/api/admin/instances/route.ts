import { apiError, privateHeaders } from "@/lib/clinic/http";
import {
  createInstance,
  listInstances,
  readPlatformEvents,
} from "@/lib/platform/instances";
import { ownerRequest, jsonBody } from "@/lib/platform/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const owner = await ownerRequest(request);
    return Response.json(
      {
        owner,
        instances: await listInstances(),
        activity: await readPlatformEvents(),
      },
      { headers: privateHeaders },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    await ownerRequest(request, true);
    const instance = await createInstance(await jsonBody(request));
    return Response.json(
      { instance, instances: await listInstances() },
      { headers: privateHeaders, status: 201 },
    );
  } catch (error) {
    return apiError(error);
  }
}

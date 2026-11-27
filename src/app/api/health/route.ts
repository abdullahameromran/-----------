import { createHash } from "node:crypto";
import path from "node:path";
import { localRequest, apiError, privateHeaders } from "@/lib/clinic/http";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    localRequest(request);
    return Response.json(
      {
        app: "wisal",
        storageSchema: 2,
        mode: "local",
        installationKey: createHash("sha256")
          .update(path.resolve(process.cwd()).toLowerCase())
          .digest("hex"),
      },
      { headers: privateHeaders },
    );
  } catch (error) {
    return apiError(error);
  }
}

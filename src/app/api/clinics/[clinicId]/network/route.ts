import { apiError, privateHeaders } from "@/lib/clinic/http";
import { doctorRequest, jsonBody } from "@/lib/platform/api";
import { ClinicError } from "@/lib/platform/errors";
import { lanAddresses, lanBound, lanSwitchedOn, setLan } from "@/lib/platform/network";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function status() {
  return {
    switchedOn: lanSwitchedOn(),
    bound: lanBound(),
    /** The launcher reads the switch at start, so turning it on needs one restart of Wisal. */
    restartNeeded: lanSwitchedOn() && !lanBound(),
    canRestart: process.env.WISAL_LAUNCHER === "1",
    addresses: lanAddresses(),
    port: Number(process.env.PORT || 3000),
  };
}
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await params;
    await doctorRequest(request, clinicId);
    return Response.json(status(), { headers: privateHeaders });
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
    await doctorRequest(request, clinicId, true);
    const data = await jsonBody(request, 1024);
    if (data.action === "set") {
      if (typeof data.lan !== "boolean") throw new ClinicError("قيمة غير صحيحة.");
      await setLan(data.lan);
    } else if (data.action === "restart") {
      if (process.env.WISAL_LAUNCHER !== "1")
        throw new ClinicError("أعد تشغيل وصال يدويًا من الأيقونة.");
      // The launcher's supervisor starts Wisal again on exit code 75 with the new network setting.
      setTimeout(() => process.exit(75), 700);
    } else throw new ClinicError("العملية غير صحيحة.");
    return Response.json(status(), { headers: privateHeaders });
  } catch (error) {
    return apiError(error);
  }
}

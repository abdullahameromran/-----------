import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { hostAllowed } from "@/lib/clinic/http";
import { getInstance, isExpired } from "@/lib/platform/instances";
import { clinicAccess } from "@/lib/platform/auth";
import { AccessScreen } from "@/components/platform/access-screen";
import { clientInstallation } from "@/lib/platform/deployment";
import "../../../admin/admin.css";

export const dynamic = "force-dynamic";
export default async function ClinicLogin({
  params,
}: {
  params: Promise<{ clinicId: string }>;
}) {
  const { clinicId } = await params;
  if (!hostAllowed((await headers()).get("host"), true)) notFound();
  let licenseProblem = "";
  const instance = await getInstance(clinicId).catch(async (error) => {
    licenseProblem =
      error instanceof Error ? error.message : "ملف التفعيل غير صالح.";
    return getInstance(clinicId, false).catch(() => null);
  });
  if (!instance) notFound();
  const allowed = await clinicAccess(clinicId).catch(() => null);
  if (allowed) redirect(`/c/${clinicId}/dashboard`);
  const blocked =
    licenseProblem ||
    (["suspended", "archived"].includes(instance.status) || isExpired(instance)
      ? "تواصل مع مالك النظام لتجديد المدة أو إعادة تفعيل نسختك. بيانات العيادة تظل محفوظة."
      : "");
  return (
    <AccessScreen
      mode="doctor"
      clinicId={clinicId}
      clinicName={instance.name}
      doctorName={instance.doctorName}
      blocked={blocked}
      offlineClient={Boolean(await clientInstallation())}
    />
  );
}

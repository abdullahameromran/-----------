import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { hostAllowed } from "@/lib/clinic/http";
import { ClinicProvider } from "@/components/doctor/context";
import { DoctorShell } from "@/components/doctor/shell";
import { clinicAccess } from "@/lib/platform/auth";
import { cairoToday } from "@/lib/clinic/types";
import { clientInstallation } from '@/lib/platform/deployment';
import "../../../dashboard/doctor.css";
import "../../../dashboard/readability.css";

export const dynamic = "force-dynamic";
export default async function ClinicDashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ clinicId: string }>;
}) {
  const { clinicId } = await params;
  if (!hostAllowed((await headers()).get("host"), true)) notFound();
  let role: "owner" | "doctor" | "reception";
  let actor = "";
  try {
    ({ role, actor } = await clinicAccess(clinicId));
  } catch {
    redirect(`/c/${encodeURIComponent(clinicId)}/login`);
  }
  return (
    <ClinicProvider
      today={cairoToday()}
      instanceId={clinicId}
      role={role}
      actor={actor}
      offlineClient={Boolean(await clientInstallation())}
      key={clinicId}
    >
      <DoctorShell>{children}</DoctorShell>
    </ClinicProvider>
  );
}

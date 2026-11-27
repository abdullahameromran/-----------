import { notFound } from "next/navigation";
import { DoctorWorkspace } from "@/components/doctor/workspace";

export default async function ScopedDashboard({
  params,
}: {
  params: Promise<{ clinicId: string; section?: string[] }>;
}) {
  const { section = [] } = await params;
  const known = [
    "patients",
    "appointments",
    "cashbox",
    "visits",
    "records",
    "reports",
    "activity",
    "settings",
  ];
  if (
    section.length > 2 ||
    (section[0] && !known.includes(section[0])) ||
    (section.length === 2 && !["patients", "visits"].includes(section[0]))
  )
    notFound();
  return <DoctorWorkspace section={section} />;
}

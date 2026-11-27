import { notFound, redirect } from "next/navigation";
import { clientInstallation } from "@/lib/platform/deployment";
import { ownerConfigured, ownerSession } from "@/lib/platform/auth";
import { AccessScreen } from "@/components/platform/access-screen";
import { AdminPanel } from "@/components/platform/admin-panel";

export default async function AdminPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const installation = await clientInstallation();
  if (installation) redirect(`/c/${installation.clinicId}/login`);
  const { section = [] } = await params;
  if (
    section.length > 1 ||
    (section[0] &&
      !["instances", "catalogs", "activity", "storage", "account"].includes(section[0]))
  )
    notFound();
  const configured = await ownerConfigured();
  const owner = await ownerSession();
  return owner ? (
    <AdminPanel section={section[0] || ""} ownerName={owner.name} />
  ) : (
    <AccessScreen mode="owner" setup={!configured} />
  );
}

import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { hostAllowed } from "@/lib/clinic/http";
import "./admin.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "وصال | إدارة النسخ" };
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The owner panel is only ever served to this PC, even when clinic-network access is on.
  if (!hostAllowed((await headers()).get("host"))) notFound();
  return children;
}

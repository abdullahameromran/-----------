import { redirect } from 'next/navigation';
import { clientInstallation } from '@/lib/platform/deployment';

export default async function DashboardPage({ params, searchParams }: { params: Promise<{ section?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { section = [] } = await params;
  const installation = await clientInstallation();
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (Array.isArray(value)) value.forEach(item => query.append(key, item));
    else if (typeof value === 'string') query.set(key, value);
  }
  redirect(`/c/${installation?.clinicId || 'local'}/dashboard${section.length ? '/' + section.map(encodeURIComponent).join('/') : ''}${query.size ? '?' + query.toString() : ''}`);
}

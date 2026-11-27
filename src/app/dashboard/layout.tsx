import type { Metadata } from 'next';
import './doctor.css';
import './readability.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'وصال | مساحة الطبيب' };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}

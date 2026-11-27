'use client';

import { ClinicLink as Link } from './navigation';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { LayoutDashboard, Users, CalendarDays, Stethoscope, FolderHeart, ChartNoAxesCombined, ShieldCheck, Settings, HardDrive, ChevronLeft, Bell, Search, Menu, X, RefreshCw, ArrowUpRight, WifiOff, LogOut, Wallet } from 'lucide-react';
import { BrandMark, BrandWordmark } from '@/components/brand';
import { dateLabel, initials, matchPatient, numberLabel } from '@/lib/clinic/types';
import { useClinic } from './context';
import { Avatar, Button, Loading } from './ui';

const navigation = [
  { path: '', label: 'نظرة عامة', icon: LayoutDashboard }, { path: '/patients', label: 'المرضى', icon: Users },
  { path: '/appointments', label: 'المواعيد', icon: CalendarDays }, { path: '/cashbox', label: 'الخزنة والتحصيل', icon: Wallet },
  { path: '/visits', label: 'الزيارات والكشوفات', icon: Stethoscope },
  { path: '/records', label: 'الملفات الطبية', icon: FolderHeart }, { path: '/reports', label: 'التقارير والإحصائيات', icon: ChartNoAxesCombined },
  { path: '/activity', label: 'سجل النشاط', icon: ShieldCheck }, { path: '/settings', label: 'الإعدادات', icon: Settings },
];

/** Pages with diagnoses, prescriptions or clinic administration: hidden from the reception desk. */
const medicalOnly = ['/visits', '/reports', '/activity', '/settings'];

export function DoctorShell({ children }: { children: React.ReactNode }) {
  const { state, today, loading, error, refresh, basePath, apiBase, role, instanceId, actor, medical } = useClinic();
  const items = navigation.filter(item => medical || !medicalOnly.includes(item.path));
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState('');
  const [notifications, setNotifications] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const current = items.find(item => item.path && pathname.startsWith(`${basePath}${item.path}`)) || items[0];
  const waiting = state?.appointments.filter(item => item.date === today && item.status === 'waiting') || [];
  const matches = search && state ? state.patients.filter(patient => matchPatient(patient, search)).slice(0, 5) : [];

  return <div className="dr-app">
    <div className="dr-instance-strip"><span><ShieldCheck size={13} />{role === 'owner' ? 'وضع المالك' : role === 'reception' ? `الاستقبال · ${actor}` : 'مساحة العيادة'}<code>{instanceId}</code></span><div>{role === 'owner' && <Link href="/admin">العودة لإدارة النسخ<ArrowUpRight size={13} /></Link>}<button aria-label="تسجيل الخروج" onClick={async () => { await fetch(role === 'owner' ? '/api/admin/session' : `${apiBase}/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) }); window.location.assign(role === 'owner' ? '/admin' : `/c/${instanceId}/login`); }}><LogOut size={13} />خروج</button></div></div>
    {menu && <button className="dr-sidebar-backdrop" aria-label="إغلاق القائمة" onClick={() => setMenu(false)} />}
    <aside className={`dr-sidebar ${menu ? 'dr-sidebar-open' : ''}`}>
      <Link href="/dashboard" className="dr-brand"><span className="ws-symbol-holder"><BrandMark /></span><strong><BrandWordmark /><small>مساحة الطبيب</small></strong></Link>
      <div className="dr-clinic-switch"><span><Stethoscope size={20} /></span><div><strong>{state?.settings.clinicName || 'عيادتك'}</strong><small>{state?.settings.specialty || 'إدارة الرعاية اليومية'}</small></div><ChevronLeft size={15} /></div>
      <span className="dr-nav-caption">مساحة العمل</span>
      <nav aria-label="قائمة لوحة الطبيب">{items.map(item => <Link key={item.path} href={`/dashboard${item.path}`} className={current.path === item.path ? 'is-active' : ''} aria-current={current.path === item.path ? 'page' : undefined} onClick={() => setMenu(false)}><item.icon size={20} strokeWidth={1.7} /><span>{item.label}</span>{item.path === '/appointments' && waiting.length > 0 && <b>{numberLabel(waiting.length)}</b>}</Link>)}</nav>
      <div className="dr-sidebar-bottom"><div className="dr-doctor-card"><Avatar name={medical ? state?.settings.doctorName || 'يوسف أحمد' : actor} /><div><strong>{medical ? state?.settings.doctorName || 'الطبيب' : actor}</strong><small>{medical ? state?.settings.specialty || 'مساحة الطبيب' : 'الاستقبال'}</small></div>{medical && <Link href="/dashboard/settings" aria-label="إعدادات الطبيب"><Settings size={17} /></Link>}</div><Link href="/" className="dr-back-home">الصفحة التعريفية<ArrowUpRight size={14} /></Link></div>
    </aside>
    <div className="dr-workspace"><header className="dr-topbar"><div className="dr-breadcrumb"><button className="dr-mobile-menu dr-icon-btn" aria-label="فتح قائمة لوحة الطبيب" onClick={() => setMenu(true)}><Menu size={23} /></button><span>{state?.settings.clinicName || 'العيادة'}</span><ChevronLeft size={13} /><strong>{current.label}</strong></div><div className="dr-top-actions"><div className="dr-global-search"><Search size={17} /><input aria-label="بحث سريع عن مريض" placeholder="بحث سريع عن مريض…" value={search} onChange={event => setSearch(event.target.value)} />{search && <div className="dr-search-results"><div className="dr-popover-heading"><span>نتائج البحث</span><button aria-label="إغلاق البحث" onClick={() => setSearch('')}><X size={15} /></button></div>{matches.length ? matches.map(patient => <Link key={patient.id} href={`/dashboard/patients/${patient.id}`} onClick={() => setSearch('')}><Avatar name={patient.name} size="small" /><span>{patient.name}<small>{patient.fileNumber} · {patient.phone}</small></span><ChevronLeft size={14} /></Link>) : <p>لا توجد نتائج لهذا البحث.</p>}</div>}</div><span className="dr-local-badge"><HardDrive size={12} />محلي</span><button className="dr-icon-btn dr-refresh" aria-label="تحديث بيانات العيادة" onClick={async () => { setRefreshing(true); await refresh(); setRefreshing(false); }}><RefreshCw size={18} className={refreshing ? 'dr-spin' : ''} /></button><div className="dr-notification-wrap"><button className="dr-icon-btn" aria-label="تنبيهات الانتظار" aria-expanded={notifications} onClick={() => setNotifications(!notifications)}><Bell size={19} />{waiting.length > 0 && <i />}</button>{notifications && <div className="dr-notification-panel"><div className="dr-popover-heading"><strong>قائمة الانتظار</strong><button aria-label="إغلاق التنبيهات" onClick={() => setNotifications(false)}><X size={16} /></button></div>{waiting.length ? waiting.map(appointment => { const patient = state?.patients.find(item => item.id === appointment.patientId); return <Link href={medical ? `/dashboard/visits/new?patient=${appointment.patientId}&appointment=${appointment.id}` : `/dashboard/patients/${appointment.patientId}`} key={appointment.id} onClick={() => setNotifications(false)}><Avatar name={patient?.name || ''} size="small" /><span>{patient?.name}<small>في الانتظار منذ موعد {appointment.time}</small></span><ChevronLeft size={14} /></Link>; }) : <p>لا يوجد مرضى في الانتظار الآن.</p>}</div>}</div>{medical ? <Link className="dr-top-avatar" href="/dashboard/settings" aria-label="الملف الشخصي للطبيب">{initials(state?.settings.doctorName || 'يوسف أحمد')}</Link> : <span className="dr-top-avatar" title={actor}>{initials(actor)}</span>}</div></header>
    <main className="dr-main" key={pathname}>{loading && !state ? <Loading /> : !state ? <div className="dr-load-error"><WifiOff size={35} /><h2>تعذّر فتح مساحة العيادة</h2><p>{error}</p><Button onClick={() => void refresh()}>إعادة المحاولة</Button></div> : children}</main>
    <footer className="dr-footer"><span><HardDrive size={12} />محفوظ محليًا · وصال</span><span>{dateLabel(today, { weekday: 'long', year: undefined })} · توقيت القاهرة</span><span>كل وقتك للرعاية.</span></footer>
    </div>
  </div>;
}

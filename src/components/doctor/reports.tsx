'use client';

import { useState } from 'react';
import { Download, CalendarDays, Users, CheckCheck, Clock3, TrendingUp, Stethoscope } from 'lucide-react';
import { addDays, appointmentStatuses, appointmentTypes, dateLabel, numberLabel } from '@/lib/clinic/types';
import { useClinic } from './context';
import { Button, Empty, PageHeading } from './ui';

export function Reports() {
  const { state, today, notify } = useClinic();
  const [from, setFrom] = useState(addDays(today, -29)); const [to, setTo] = useState(today);
  if (!state) return null;
  const rangeError = !from || !to || from > to;
  const appointments = rangeError ? [] : state.appointments.filter(a => a.date >= from && a.date <= to);
  const visits = rangeError ? [] : state.visits.filter(v => v.date >= from && v.date <= to);
  const newPatients = rangeError ? [] : state.patients.filter(p => p.createdAt.slice(0, 10) >= from && p.createdAt.slice(0, 10) <= to);
  const completed = appointments.filter(a => a.status === 'completed').length;
  const attended = appointments.filter(a => ['completed', 'in_progress', 'waiting'].includes(a.status)).length;
  const rate = appointments.length ? Math.round(attended / appointments.length * 100) : 0;
  const totalDays = !rangeError ? Math.min(366, Math.floor((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000) + 1) : 0;
  const buckets = Array.from({ length: Math.min(12, totalDays) }, (_, i) => {
    const start = addDays(from, Math.floor(i * totalDays / Math.min(12, totalDays)));
    const end = addDays(from, Math.floor((i + 1) * totalDays / Math.min(12, totalDays)) - 1);
    return { start, end, count: appointments.filter(a => a.date >= start && a.date <= end).length };
  });
  const max = Math.max(1, ...buckets.map(b => b.count));
  function exportCsv() {
    const rows = [['المريض', 'رقم الملف', 'التاريخ', 'الوقت', 'المدة', 'نوع الزيارة', 'الحالة'], ...appointments.map(a => { const p = state!.patients.find(p => p.id === a.patientId); return [p?.name || '', p?.fileNumber || '', a.date, a.time, String(a.duration), appointmentTypes[a.type], appointmentStatuses[a.status]]; })];
    const quote = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
    const blob = new Blob(['\uFEFF' + rows.map(row => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `wisal-appointments-${from}-${to}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); notify('تم تصدير تقرير المواعيد');
  }
  const stats = [
    { title: 'المواعيد', value: appointments.length, icon: CalendarDays, color: 'blue' },
    { title: 'الزيارات المكتملة', value: visits.filter(v => v.status === 'completed').length, icon: CheckCheck, color: 'teal' },
    { title: 'مرضى جدد', value: newPatients.length, icon: Users, color: 'violet' },
    { title: 'نسبة الحضور المسجّل', value: `${numberLabel(rate)}٪`, icon: TrendingUp, color: 'amber' },
  ];
  return <><PageHeading eyebrow="قرارات على صورة أوضح" title="التقارير والإحصائيات" description="أرقام من بيانات عيادتك المحفوظة، تتحدث مع كل زيارة وموعد."><Button variant="secondary" disabled={rangeError} onClick={exportCsv}><Download size={17} />تصدير CSV</Button></PageHeading><div className="dr-report-range"><span>الفترة الزمنية</span><label>من<input aria-label="التقرير من تاريخ" type="date" value={from} onChange={event => setFrom(event.target.value)} /></label><label>إلى<input aria-label="التقرير إلى تاريخ" type="date" value={to} onChange={event => setTo(event.target.value)} /></label><Button variant="ghost" onClick={() => { setFrom(addDays(today, -29)); setTo(today); }}>آخر ٣٠ يوم</Button></div>{rangeError && <p className="dr-error">اختر فترة زمنية صحيحة.</p>}<div className="dr-stats">{stats.map(stat => <div className="dr-stat" key={stat.title}><div><span>{stat.title}</span><strong>{typeof stat.value === 'number' ? numberLabel(stat.value) : stat.value}</strong><small>خلال الفترة المحددة</small></div><span className={`dr-stat-symbol dr-${stat.color}`}><stat.icon size={23} /></span></div>)}</div><div className="dr-reports-grid"><section className="dr-card"><div className="dr-card-heading"><div><h2>حركة المواعيد</h2><p>عدد المواعيد حسب فترات متساوية ضمن النطاق.</p></div><CalendarDays size={20} /></div>{appointments.length ? <div className="dr-chart" role="img" aria-label={`رسم لحركة ${appointments.length} موعدًا من ${from} إلى ${to}`}><div className="dr-chart-lines"><span>{numberLabel(max)}</span><span>{numberLabel(Math.round(max / 2))}</span><span>٠</span></div><div className="dr-chart-bars">{buckets.map(bucket => <div key={bucket.start}><div className="dr-chart-bar-space"><div className="dr-chart-bar" style={{ height: `${bucket.count ? Math.max(3, bucket.count / max * 100) : 0}%` }} title={`${dateLabel(bucket.start)}: ${numberLabel(bucket.count)} مواعيد`}><span>{numberLabel(bucket.count)}</span></div></div><small>{dateLabel(bucket.start, { month: 'numeric', year: undefined })}</small></div>)}</div></div> : <Empty title="لا توجد مواعيد في الفترة المختارة" />}</section><section className="dr-card"><div className="dr-card-heading"><h2>توزيع حالات المواعيد</h2></div><div className="dr-status-report">{Object.entries(appointmentStatuses).map(([status, label]) => { const count = appointments.filter(a => a.status === status).length; return <div key={status}><div><span>{label}</span><strong>{numberLabel(count)}</strong></div><div className="dr-progress-track"><span className={`dr-progress-${status}`} style={{ width: `${appointments.length ? count / appointments.length * 100 : 0}%` }} /></div></div>; })}</div></section></div><div className="dr-reports-grid"><section className="dr-card"><div className="dr-card-heading"><h2>أنواع الزيارات</h2><Stethoscope size={19} /></div><div className="dr-type-report">{Object.entries(appointmentTypes).map(([type, label]) => <div key={type}><span>{label}</span><strong>{numberLabel(appointments.filter(a => a.type === type).length)}</strong></div>)}</div></section><section className="dr-card dr-report-notes"><h2>كيف بنحسب الأرقام؟</h2><p>نسبة الحضور تعتمد على المواعيد المسجّلة كـ «في الانتظار» أو «داخل الكشف» أو «تم الكشف» من إجمالي المواعيد خلال الفترة. الزيارات المكتملة تُحسب من سجلات الكشف نفسها.</p><span>البيانات الأولية توضيحية. الأرقام تشمل ما تضيفه وتعدّله محليًا.</span></section></div></>;
}

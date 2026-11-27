'use client';

import { useState } from 'react';
import { Plus, ChevronLeft, ChevronRight, CalendarDays, List, Clock3 } from 'lucide-react';
import { addDays, dateLabel, numberLabel, timeLabel, weekDayNames, matchPatient, type Appointment } from '@/lib/clinic/types';
import { useClinic } from './context';
import { Button, PageHeading, SearchInput } from './ui';
import { AppointmentForm } from './forms';
import { AppointmentTable } from './overview';

export function Appointments() {
  const { state, today } = useClinic();
  const [date, setDate] = useState(today); const [view, setView] = useState<'day' | 'week' | 'month'>('day');
  const [query, setQuery] = useState(''); const [status, setStatus] = useState('all');
  const [form, setForm] = useState(false); const [editing, setEditing] = useState<Appointment>();
  if (!state) return null;
  const filtered = state.appointments.filter(item => {
    const patient = state.patients.find(p => p.id === item.patientId);
    return (!query || (patient && matchPatient(patient, query))) && (status === 'all' || item.status === status);
  }).sort((a, b) => a.time.localeCompare(b.time));
  const dayAppointments = filtered.filter(item => item.date === date);
  function shift(direction: number) {
    if (view === 'month') { const next = new Date(`${date.slice(0, 7)}-01T12:00:00Z`); next.setUTCMonth(next.getUTCMonth() + direction); setDate(next.toISOString().slice(0, 10)); }
    else setDate(addDays(date, direction * (view === 'week' ? 7 : 1)));
  }
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const first = view === 'week' ? addDays(date, -weekday) : addDays(`${date.slice(0, 7)}-01`, -new Date(`${date.slice(0, 7)}-01T12:00:00Z`).getUTCDay());
  const days = Array.from({ length: view === 'week' ? 7 : 42 }, (_, i) => addDays(first, i));
  return <><PageHeading eyebrow="يومك، على مهل" title="المواعيد" description="رتّب الزيارات، تابع الوصول، وابدأ الكشف من مكان واحد."><Button onClick={() => { setEditing(undefined); setForm(true); }}><Plus size={18} />حجز موعد</Button></PageHeading><section className="dr-card"><div className="dr-calendar-toolbar"><div className="dr-calendar-date"><div><button className="dr-icon-btn" aria-label="الفترة السابقة" onClick={() => shift(-1)}><ChevronRight size={19} /></button><button className="dr-icon-btn" aria-label="الفترة التالية" onClick={() => shift(1)}><ChevronLeft size={19} /></button></div><h2>{dateLabel(date, view === 'day' ? { weekday: 'long' } : { day: undefined })}</h2><Button variant="secondary" onClick={() => setDate(today)}>اليوم</Button></div><div className="dr-segmented" aria-label="طريقة عرض التقويم">{[['day', 'يوم'], ['week', 'أسبوع'], ['month', 'شهر']].map(([value, label]) => <button key={value} className={view === value ? 'active' : ''} onClick={() => setView(value as typeof view)}>{label}</button>)}</div></div><div className="dr-toolbar dr-calendar-filters"><SearchInput value={query} onChange={setQuery} placeholder="ابحث عن مريض داخل المواعيد…" /><input aria-label="تاريخ العرض" type="date" value={date} onChange={event => { if (event.target.value) setDate(event.target.value); }} /><select aria-label="تصفية حالة الموعد" value={status} onChange={event => setStatus(event.target.value)}><option value="all">كل الحالات</option><option value="scheduled">مؤكد</option><option value="waiting">في الانتظار</option><option value="in_progress">داخل الكشف</option><option value="completed">تم الكشف</option><option value="cancelled">ملغي</option><option value="no_show">لم يحضر</option></select></div>
    {view === 'day' ? <><div className="dr-calendar-day-summary"><span><CalendarDays size={16} />{numberLabel(dayAppointments.length)} مواعيد في اليوم المحدد</span><span><Clock3 size={15} />{state.settings.dayStart}–{state.settings.dayEnd}</span></div><AppointmentTable appointments={dayAppointments} onEdit={item => { setEditing(item); setForm(true); }} /></> : <div className="dr-calendar-scroll"><div className={`dr-calendar-grid dr-calendar-${view}`}><div className="dr-calendar-weeknames">{weekDayNames.map(day => <span key={day}>{day}</span>)}</div><div className="dr-calendar-cells">{days.map(day => {
      const appointments = filtered.filter(item => item.date === day);
      return <div className={`dr-calendar-cell ${day === today ? 'is-today' : ''} ${view === 'month' && day.slice(0, 7) !== date.slice(0, 7) ? 'is-other-month' : ''}`} key={day}><button className="dr-calendar-day-number" aria-label={`عرض مواعيد ${day}`} onClick={() => { setDate(day); setView('day'); }}>{numberLabel(Number(day.slice(-2)))}</button>{appointments.slice(0, view === 'week' ? 10 : 3).map(appointment => <button className={`dr-calendar-event event-${appointment.status}`} key={appointment.id} onClick={() => { setEditing(appointment); setForm(true); }}><small>{timeLabel(appointment.time)}</small><strong>{state.patients.find(p => p.id === appointment.patientId)?.name}</strong></button>)}{appointments.length > (view === 'week' ? 10 : 3) && <button className="dr-calendar-more" onClick={() => { setDate(day); setView('day'); }}>+{numberLabel(appointments.length - (view === 'week' ? 10 : 3))} مواعيد أخرى</button>}<button className="dr-calendar-add" aria-label={`حجز موعد في ${day}`} onClick={() => { setDate(day); setEditing(undefined); setForm(true); }}><Plus size={15} /></button></div>;
    })}</div></div></div>}
    <div className="dr-calendar-legend"><span><i className="legend-blue" />مؤكد</span><span><i className="legend-amber" />في الانتظار</span><span><i className="legend-teal" />تم الكشف</span><span><i className="legend-gray" />ملغي / لم يحضر</span></div></section>{form && <AppointmentForm appointment={editing} date={date} onClose={() => setForm(false)} />}</>;
}

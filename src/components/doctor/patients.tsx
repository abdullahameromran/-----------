'use client';

import { ClinicLink as Link } from './navigation';
import { useState } from 'react';
import { Plus, Users, ArrowUpRight, Pencil, Phone, Mail, MapPin, Droplets, AlertCircle, CalendarDays, FileText, Upload, Archive, Stethoscope, ChevronLeft, Download, Activity } from 'lucide-react';
import { ageOf, appointmentTypes, dateLabel, fileCategories, matchPatient, numberLabel, timeLabel, type Attachment, type Appointment, type Patient } from '@/lib/clinic/types';
import { useClinic } from './context';
import { Avatar, Button, ConfirmDialog, Empty, PageHeading, Pagination, SearchInput, Status } from './ui';
import { PatientForm, AppointmentForm, UploadForm } from './forms';
import { WomensCare } from './obstetrics';
import { PatientJourney } from './patient-journey';
import { AppointmentReminder } from './appointment-reminder';

function GenderIcon({ gender }: { gender: Patient['gender'] }) {
  const isFemale = gender === 'female';
  const label = isFemale ? 'أنثى' : 'ذكر';

  return (
    <svg
      className="dr-gender-icon"
      data-gender={gender}
      role="img"
      aria-label={label}
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <title>{label}</title>
      {isFemale ? (
        <>
          <circle cx={12} cy={8} r={5.5} />
          <path d="M12 13.5v8.5m-4-4h8" />
        </>
      ) : (
        <>
          <circle cx={9.5} cy={14.5} r={6} />
          <path d="m14 10 7-7m-5 0h5v5" />
        </>
      )}
    </svg>
  );
}

export function PatientList() {
  const { state, today } = useClinic();
  const [query, setQuery] = useState(''); const [filter, setFilter] = useState('active');
  const [page, setPage] = useState(1); const [form, setForm] = useState(false);
  if (!state) return null;
  const patients = state.patients.filter(patient => matchPatient(patient, query) && (filter === 'all' || (filter === 'archived' ? patient.archived : !patient.archived))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(patients.length / 10)));
  return <><PageHeading eyebrow="الرعاية تبدأ بمعرفة" title="ملفات المرضى" description="كل مريض، وتفاصيل حكايته، في مكان واحد."><Button onClick={() => setForm(true)}><Plus size={18} />إضافة مريض</Button></PageHeading><div className="dr-patient-summary"><div><span className="dr-stat-symbol dr-blue"><Users size={22} /></span><span><strong>{numberLabel(state.patients.filter(p => !p.archived).length)}</strong>ملف نشط</span></div><p>البيانات الطبية والزيارات والمواعيد، مرتبطة بكل ملف.</p></div><section className="dr-card"><div className="dr-toolbar"><SearchInput value={query} onChange={value => { setQuery(value); setPage(1); }} /><div className="dr-segmented" aria-label="حالة ملفات المرضى">{[['active', 'الملفات النشطة'], ['archived', 'المؤرشفة'], ['all', 'الكل']].map(([value, label]) => <button className={filter === value ? 'active' : ''} key={value} onClick={() => { setFilter(value); setPage(1); }}>{label}</button>)}</div></div>{patients.length ? <><div className="dr-table-scroll"><table className="dr-table"><thead><tr><th>المريض</th><th>رقم الهاتف</th><th>العمر / النوع</th><th>آخر زيارة</th><th>الحالة</th><th /></tr></thead><tbody>{patients.slice((currentPage - 1) * 10, currentPage * 10).map(patient => {
    const lastVisit = state.visits.filter(visit => visit.patientId === patient.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    return <tr key={patient.id}><td><Link className="dr-person" href={`/dashboard/patients/${patient.id}`}><Avatar name={patient.name} /><span><strong>{patient.name}</strong><small>{patient.fileNumber}</small></span></Link></td><td><a className="dr-phone" href={`tel:${patient.phone}`} dir="ltr">{patient.phone}</a></td><td><div className="dr-patient-demographics"><span>{ageOf(patient.dateOfBirth, today)}</span><GenderIcon gender={patient.gender} /></div></td><td>{lastVisit ? dateLabel(lastVisit.date, { year: undefined }) : <span className="dr-muted">لا توجد زيارة</span>}</td><td><Status status={patient.archived ? 'archived' : 'active'} /></td><td><Link className="dr-table-action" href={`/dashboard/patients/${patient.id}`}>عرض الملف<ArrowUpRight size={14} /></Link></td></tr>;
  })}</tbody></table></div><Pagination page={currentPage} total={patients.length} size={10} onChange={setPage} /></> : <Empty title="لا توجد ملفات مطابقة" text={query ? 'جرّب اسمًا أو رقم هاتف أو رقم ملف مختلف.' : 'أضف أول مريض وابدأ بناء سجل متصل.'}><Button onClick={() => setForm(true)}><Plus size={16} />إضافة مريض</Button></Empty>}</section>{form && <PatientForm onClose={() => setForm(false)} />}</>;
}

export function FileList({ files, onArchive }: { files: Attachment[]; onArchive: (file: Attachment) => void }) {
  const { state, refresh, apiBase, medical } = useClinic();
  if (!files.length) return <Empty title="لسه مفيش مرفقات" text="أضف التحاليل والأشعة والتقارير عشان الصورة تبقى كاملة." />;
  return <div className="dr-file-list">{files.map(file => <div className="dr-file-row" key={file.id}><span className={`dr-file-symbol dr-file-${file.category}`}><FileText size={23} /></span><div className="dr-file-info"><strong>{file.name}</strong><small>{fileCategories[file.category]} · {file.size > 1024 * 1024 ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(file.size / 1024)} KB`} · {dateLabel(file.createdAt.slice(0, 10), { year: undefined })}</small>{file.notes && <p>{file.notes}</p>}<Link href={`/dashboard/patients/${file.patientId}`}>{state?.patients.find(patient => patient.id === file.patientId)?.name}</Link></div>{medical && <div className="dr-row-actions"><a className="dr-icon-btn" href={`${apiBase}/files/${file.id}`} onClick={() => { setTimeout(() => void refresh(), 1200); }} aria-label={`تنزيل ${file.name}`}><Download size={18} /></a><button className="dr-icon-btn" aria-label={`أرشفة ${file.name}`} onClick={() => onArchive(file)}><Archive size={17} /></button></div>}</div>)}</div>;
}

export function PatientProfile({ id }: { id: string }) {
  const { state, today, action, notify, medical } = useClinic();
  const women = medical && state?.settings.template === "obgyn";
  const [tab, setTab] = useState(women ? 'women' : medical ? 'overview' : 'appointments'); const [form, setForm] = useState(false);
  const [booking, setBooking] = useState(false); const [editing, setEditing] = useState<Appointment | undefined>();
  const [upload, setUpload] = useState(false); const [archive, setArchive] = useState(false); const [archiveFile, setArchiveFile] = useState<Attachment | null>(null);
  if (!state) return null;
  const patient = state.patients.find(item => item.id === id);
  if (!patient) return <Empty title="الملف غير موجود" text="راجع رابط المريض أو ارجع لقائمة الملفات."><Link className="dr-btn dr-btn-primary" href="/dashboard/patients">كل المرضى</Link></Empty>;
  const visits = state.visits.filter(visit => visit.patientId === id).sort((a, b) => b.date.localeCompare(a.date));
  const appointments = state.appointments.filter(appointment => appointment.patientId === id).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  const files = state.attachments.filter(file => file.patientId === id && !file.archived);
  return <><Link className="dr-back-link" href="/dashboard/patients"><ChevronLeft size={15} />كل المرضى</Link><div className="dr-profile-heading"><div className="dr-profile-person"><Avatar name={patient.name} size="large" /><div><div className="dr-inline"><h1>{patient.name}</h1><Status status={patient.archived ? 'archived' : 'active'} /></div><p>{patient.fileNumber}<span />{ageOf(patient.dateOfBirth, today)}<span /><GenderIcon gender={patient.gender} /></p></div></div><div className="dr-heading-actions"><Button variant="secondary" onClick={() => setForm(true)}><Pencil size={16} />تعديل البيانات</Button>{!patient.archived && medical && <Link className="dr-btn dr-btn-primary" href={`/dashboard/visits/new?patient=${id}`}><Stethoscope size={17} />زيارة جديدة</Link>}{!patient.archived && !medical && <Button onClick={() => { setEditing(undefined); setBooking(true); }}><Plus size={17} />حجز موعد</Button>}</div></div>
    {tab !== 'overview' && patient.allergies && <div className="dr-allergy"><AlertCircle size={20} /><div><strong>حساسية مسجّلة</strong><span>{patient.allergies}</span></div></div>}
    <div className="dr-profile-grid"><aside className="dr-profile-aside"><section className="dr-card dr-patient-info"><h2>بيانات التواصل</h2><div><Phone size={17} /><span>رقم الهاتف<a dir="ltr" href={`tel:${patient.phone}`}>{patient.phone}</a></span></div><div><Mail size={17} /><span>البريد الإلكتروني<strong>{patient.email || 'غير مسجّل'}</strong></span></div><div><MapPin size={17} /><span>العنوان<strong>{patient.address || 'غير مسجّل'}</strong></span></div>{medical && <div><Droplets size={17} /><span>فصيلة الدم<strong>{patient.bloodType || 'غير محددة'}</strong></span></div>}<div><Phone size={17} /><span>جهة اتصال للطوارئ<strong>{patient.emergencyContact || 'غير مسجّلة'}</strong></span></div><div><CalendarDays size={17} /><span>تاريخ فتح الملف<strong>{dateLabel(patient.createdAt.slice(0, 10))}</strong></span></div></section><section className="dr-card dr-profile-numbers"><div><strong>{numberLabel(visits.length)}</strong><span>زيارة</span></div><div><strong>{numberLabel(files.length)}</strong><span>مرفق</span></div><div><strong>{numberLabel(appointments.length)}</strong><span>موعد</span></div></section>{medical && <Button variant="ghost" onClick={() => setArchive(true)}><Archive size={16} />{patient.archived ? 'إعادة تفعيل الملف' : 'أرشفة ملف المريض'}</Button>}</aside><div><div className={women ? "dr-tabs ob-tabs" : "dr-tabs"} aria-label="أقسام ملف المريض">{women && <button className={tab === "women" ? "active" : ""} onClick={() => setTab("women")}>صحة المرأة</button>}{(medical ? [['overview', 'نظرة عامة'], ['visits', 'الزيارات'], ['files', 'المرفقات'], ['appointments', 'المواعيد']] : [['appointments', 'المواعيد'], ['files', 'المرفقات']]).map(([value, label]) => <button key={value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>{label}{value !== 'overview' && <span>{numberLabel(value === 'visits' ? visits.length : value === 'files' ? files.length : appointments.length)}</span>}</button>)}</div>
    {tab === 'women' && women && <WomensCare patient={patient} />}
    {tab === 'overview' && medical && <div className="dr-profile-overview"><section className="dr-card dr-clinical-summary"><div className="dr-card-heading"><h2><Activity size={18} />ملخص طبي</h2></div><div className="dr-summary-block"><span>ملاحظات الملف</span><p>{patient.notes || 'لا توجد ملاحظات إضافية.'}</p></div></section><PatientJourney patient={patient} /></div>}
    {tab === 'visits' && medical && <section className="dr-card"><div className="dr-card-heading"><h2>رحلة الرعاية</h2>{!patient.archived && <Link href={`/dashboard/visits/new?patient=${id}`}><Plus size={15} />زيارة جديدة</Link>}</div><PatientJourney patient={patient} variant="timeline" /></section>}
    {tab === 'files' && <section className="dr-card"><div className="dr-card-heading"><h2>الملفات الطبية</h2>{!patient.archived && <button onClick={() => setUpload(true)}><Upload size={16} />إضافة مرفق</button>}</div><FileList files={files} onArchive={setArchiveFile} /></section>}
    {tab === 'appointments' && <section className="dr-card"><div className="dr-card-heading"><h2>سجل المواعيد</h2>{!patient.archived && <button onClick={() => { setEditing(undefined); setBooking(true); }}><Plus size={16} />حجز موعد</button>}</div><div className="dr-profile-appointments">{appointments.length ? appointments.map(appointment => <div key={appointment.id}><span className="dr-appointment-date"><CalendarDays size={17} />{dateLabel(appointment.date, { year: undefined })}</span><strong>{timeLabel(appointment.time)}</strong><span>{appointmentTypes[appointment.type]}</span><Status status={appointment.status} /><button className="dr-icon-btn" aria-label="تعديل الموعد" onClick={() => { setEditing(appointment); setBooking(true); }}><Pencil size={15} /></button><AppointmentReminder appointment={appointment} patient={patient} /></div>) : <Empty title="لا توجد مواعيد مسجّلة" />}</div></section>}
    </div></div>{form && <PatientForm patient={patient} onClose={() => setForm(false)} />}{booking && <AppointmentForm appointment={editing} patientId={id} onClose={() => setBooking(false)} />}{upload && <UploadForm patientId={id} onClose={() => setUpload(false)} />}{archive && <ConfirmDialog title={patient.archived ? 'إعادة تفعيل ملف المريض' : 'أرشفة ملف المريض'} text={patient.archived ? 'هيظهر الملف ضمن المرضى النشطين، وتقدر تضيف له زيارات ومواعيد.' : 'سيظل التاريخ الطبي محفوظًا، ولن تتمكن من إضافة زيارات جديدة حتى إعادة تفعيل الملف.'} label={patient.archived ? 'إعادة التفعيل' : 'أرشفة الملف'} onClose={() => setArchive(false)} onConfirm={async () => { await action('patient.archive', { id, archived: !patient.archived, expectedUpdatedAt: patient.updatedAt }); notify(patient.archived ? 'تم تفعيل الملف' : 'تمت أرشفة الملف'); }} />}{archiveFile && <ConfirmDialog title="أرشفة المرفق" text={`سيختفي «${archiveFile.name}» من الملف النشط مع الاحتفاظ بالأصل على الجهاز.`} onClose={() => setArchiveFile(null)} label="أرشفة المرفق" onConfirm={async () => { await action('attachment.archive', { id: archiveFile.id }); notify('تمت أرشفة المرفق'); }} />}</>;
}

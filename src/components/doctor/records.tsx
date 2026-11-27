'use client';

import { useState } from 'react';
import { FileText, FlaskConical, ScanLine, FolderHeart, Plus, Search } from 'lucide-react';
import { fileCategories, matchPatient, normalizeSearch, numberLabel, type Attachment } from '@/lib/clinic/types';
import { useClinic } from './context';
import { Button, ConfirmDialog, PageHeading, SearchInput } from './ui';
import { UploadForm } from './forms';
import { FileList } from './patients';

export function Records() {
  const { state, action, notify } = useClinic();
  const [query, setQuery] = useState(''); const [category, setCategory] = useState('all');
  const [upload, setUpload] = useState(false); const [archive, setArchive] = useState<Attachment | null>(null);
  if (!state) return null;
  const all = state.attachments.filter(file => !file.archived);
  const filtered = all.filter(file => {
    const patient = state.patients.find(item => item.id === file.patientId);
    return (category === 'all' || file.category === category) && (!query || normalizeSearch(file.name).includes(normalizeSearch(query)) || (patient && matchPatient(patient, query)));
  });
  const icons = { lab: FlaskConical, radiology: ScanLine, report: FileText, other: FolderHeart };
  return <><PageHeading eyebrow="كل مستند في مكانه" title="الملفات الطبية" description="تحاليل وأشعة وتقارير، محفوظة على جهازك ومرتبطة بملفات المرضى."><Button onClick={() => setUpload(true)}><Plus size={18} />إضافة مرفق</Button></PageHeading><div className="dr-record-categories">{Object.entries(fileCategories).map(([key, label]) => { const Icon = icons[key as keyof typeof icons]; return <button className={category === key ? 'selected' : ''} key={key} onClick={() => setCategory(category === key ? 'all' : key)}><span className={`dr-stat-symbol dr-${key === 'lab' ? 'teal' : key === 'radiology' ? 'blue' : key === 'report' ? 'violet' : 'amber'}`}><Icon size={24} strokeWidth={1.5} /></span><span><strong>{label}</strong><small>{numberLabel(all.filter(file => file.category === key).length)} ملفات</small></span></button>; })}</div><section className="dr-card"><div className="dr-toolbar"><SearchInput value={query} onChange={setQuery} placeholder="ابحث باسم الملف أو المريض أو رقم الملف…" /><select aria-label="نوع المرفقات" value={category} onChange={event => setCategory(event.target.value)}><option value="all">كل المرفقات</option>{Object.entries(fileCategories).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select><span className="dr-toolbar-count">{numberLabel(filtered.length)} مرفق</span></div><FileList files={filtered} onArchive={setArchive} /></section>{upload && <UploadForm onClose={() => setUpload(false)} />}{archive && <ConfirmDialog title="أرشفة المرفق الطبي" text={`سيُزال «${archive.name}» من المرفقات النشطة مع الاحتفاظ بالأصل المحلي.`} label="أرشفة المرفق" onClose={() => setArchive(null)} onConfirm={async () => { await action('attachment.archive', { id: archive.id }); notify('تمت أرشفة المرفق'); }} />}</>;
}

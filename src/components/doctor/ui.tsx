'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { X, LoaderCircle, Search, FolderOpen, AlertCircle, ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { appointmentStatuses, initials, numberLabel, type AppointmentStatus } from '@/lib/clinic/types';
export { PatientPicker } from './patient-picker';

export function Avatar({ name, size = 'normal' }: { name: string; size?: 'normal' | 'large' | 'small' }) {
  const color = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 5;
  return <span className={`dr-avatar dr-avatar-${size} dr-color-${color}`}>{initials(name)}</span>;
}
export function Status({ status }: { status: AppointmentStatus | 'draft' | 'active' | 'archived' }) {
  const label = status === 'draft' ? 'مسودة' : status === 'active' ? 'نشط' : status === 'archived' ? 'مؤرشف' : appointmentStatuses[status];
  return <span className={`dr-status dr-status-${status}`}>{label}</span>;
}
export function PageHeading({ eyebrow, title, description, children }: { eyebrow?: string; title: string; description?: string; children?: React.ReactNode }) {
  return <div className="dr-page-heading"><div>{eyebrow && <span className="dr-eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div><div className="dr-heading-actions">{children}</div></div>;
}
export function Button({ children, variant = 'primary', busy, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; busy?: boolean }) {
  return <button type="button" className={`dr-btn dr-btn-${variant} ${className}`} {...props} disabled={busy || props.disabled}>{busy ? <LoaderCircle size={17} className="dr-spin" /> : null}{children}</button>;
}
export function Empty({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return <div className="dr-empty"><span><FolderOpen size={29} strokeWidth={1.5} /></span><h3>{title}</h3>{text && <p>{text}</p>}{children}</div>;
}
export function Loading() { return <div className="dr-loading"><LoaderCircle className="dr-spin" size={28} /><p>بنجهّز مساحة عيادتك…</p></div>; }
export function ErrorNote({ message }: { message: string }) { return message ? <div className="dr-error" role="alert"><AlertCircle size={17} /><span>{message}</span></div> : null; }
export function SearchInput({ value, onChange, placeholder = 'ابحث بالاسم أو الهاتف أو رقم الملف…' }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <div className="dr-search"><Search size={18} /><input aria-label={placeholder} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} />{value && <button aria-label="مسح البحث" onClick={() => onChange('')}><X size={15} /></button>}</div>;
}
export function Field({ label, children, required, hint, wide }: { label: string; children: React.ReactNode; required?: boolean; hint?: string; wide?: boolean }) {
  return <label className={`dr-field ${wide ? 'dr-field-wide' : ''}`}><span>{label}{required && <b> *</b>}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function Modal({ title, description, children, onClose, wide = false }: { title: string; description?: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; previous?.focus(); };
  }, []);
  return <dialog ref={ref} aria-labelledby={titleId} className={`dr-modal ${wide ? 'dr-modal-wide' : ''}`} onCancel={event => { event.preventDefault(); closeRef.current(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}><div className="dr-modal-heading"><div><h2 id={titleId}>{title}</h2>{description && <p>{description}</p>}</div><button className="dr-icon-btn" aria-label="إغلاق النافذة" onClick={onClose}><X size={22} /></button></div>{children}</dialog>;
}
export function Pagination({ page, total, size, onChange }: { page: number; total: number; size: number; onChange: (page: number) => void }) {
  const count = Math.max(1, Math.ceil(total / size));
  return <div className="dr-pagination"><span>{total ? `${numberLabel((page - 1) * size + 1)}–${numberLabel(Math.min(page * size, total))} من ${numberLabel(total)}` : 'لا توجد نتائج'}</span><div><button aria-label="الصفحة السابقة" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronRight size={17} /></button><span>{numberLabel(page)} / {numberLabel(count)}</span><button aria-label="الصفحة التالية" disabled={page >= count} onClick={() => onChange(page + 1)}><ChevronLeft size={17} /></button></div></div>;
}
export function ConfirmDialog({ title, text, onConfirm, onClose, label = 'تأكيد' }: { title: string; text: string; onConfirm: () => Promise<void>; onClose: () => void; label?: string }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  return <Modal title={title} onClose={() => { if (!busy) onClose(); }}><div className="dr-modal-content"><p className="dr-confirm-copy">{text}</p><ErrorNote message={error} /></div><div className="dr-modal-footer"><Button variant="secondary" disabled={busy} onClick={onClose}>رجوع</Button><Button variant="danger" busy={busy} onClick={async () => { setBusy(true); try { await onConfirm(); onClose(); } catch (problem) { setError(problem instanceof Error ? problem.message : 'تعذّر إتمام العملية.'); } finally { setBusy(false); } }}><Check size={17} />{label}</Button></div></Modal>;
}

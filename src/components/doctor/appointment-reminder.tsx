'use client';

import { useRef, useState } from 'react';
import { Copy, MessageCircle } from 'lucide-react';
import { dateLabel, timeLabel, type Appointment, type Patient } from '@/lib/clinic/types';
import { useClinic } from './context';
import { Button, Field, Modal } from './ui';

function internationalPhone(phone: string) {
  const normalized = phone.trim()
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) - (digit <= '٩' ? 0x660 : 0x6f0)))
    .replace(/[\s().-]/g, '');
  if (/^01[0125]\d{8}$/.test(normalized)) return `20${normalized.slice(1)}`;

  const explicit = /^(?:\+|00)([1-9]\d{7,14})$/.exec(normalized)?.[1];
  if (explicit?.startsWith('20') && !/^201[0125]\d{8}$/.test(explicit)) return undefined;
  return explicit;
}

export function AppointmentReminder({ appointment, patient }: {
  appointment: Appointment;
  patient: Pick<Patient, 'name' | 'phone' | 'archived'>;
}) {
  const { state, today } = useClinic();
  const [open, setOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const messageField = useRef<HTMLTextAreaElement>(null);

  if (!state || patient.archived || appointment.status !== 'scheduled' || appointment.date < today) return null;

  const number = internationalPhone(patient.phone);
  const date = dateLabel(appointment.date, { weekday: 'long' });
  const time = timeLabel(appointment.time);
  const message = `أهلًا، بنفكّرك بموعدك في ${state.settings.clinicName}.\n${date}، الساعة ${time} بتوقيت القاهرة.\nياريت تأكّد حضورك بالرد على الرسالة. شكرًا.`;

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopyStatus('تم نسخ التذكير.');
    } catch {
      messageField.current?.focus();
      messageField.current?.select();
      setCopyStatus('النص متحدد. اضغط Ctrl+C أو اختر «نسخ».');
    }
  }

  return <>
    <button
      type="button"
      className="dr-icon-btn dr-reminder-trigger"
      title="تذكير عبر واتساب"
      aria-label={`تذكير موعد ${patient.name} عبر واتساب`}
      onClick={() => { setCopyStatus(''); setOpen(true); }}
    >
      <MessageCircle size={18} aria-hidden="true" />
    </button>
    {open && <Modal title="تذكير الموعد" description="راجع الرقم والرسالة قبل فتح واتساب." onClose={() => setOpen(false)}>
      <div className="dr-modal-content dr-reminder-content">
        <div className="dr-reminder-recipient">
          <span>المريض</span>
          <strong>{patient.name}</strong>
          {patient.phone && <bdi dir="ltr">{number ? `+${number}` : patient.phone}</bdi>}
        </div>
        <Field label="نص التذكير">
          <textarea ref={messageField} className="dr-reminder-message" value={message} rows={5} readOnly />
        </Field>
        <p className="dr-reminder-hint">
          {number ? 'تقدر تنسخ الرسالة بدون إنترنت. فتح واتساب يحتاج اتصال، والإرسال من داخل المحادثة.' : 'لفتح المحادثة، سجّل رقم موبايل مصري أو رقمًا دوليًا بكود الدولة في ملف المريض. تقدر تنسخ الرسالة الآن.'}
        </p>
        {copyStatus && <p className="dr-reminder-copy-status" role="status">{copyStatus}</p>}
      </div>
      <div className="dr-modal-footer dr-reminder-actions">
        <Button variant="secondary" onClick={copyMessage}><Copy size={16} aria-hidden="true" />نسخ التذكير</Button>
        {number && <a
          className="dr-btn dr-btn-primary"
          href={`https://wa.me/${number}?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
        ><MessageCircle size={17} aria-hidden="true" />فتح في واتساب</a>}
      </div>
    </Modal>}
  </>;
}

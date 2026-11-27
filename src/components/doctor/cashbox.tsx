'use client';

import { useState } from 'react';
import { Plus, Printer, Wallet, Banknote, CreditCard, Smartphone, Ban, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, appointmentTypes, dateLabel, moneyLabel, numberLabel, paymentMethods, timestampLabel, type Appointment, type Payment, type PaymentMethod } from '@/lib/clinic/types';
import { useClinic } from './context';
import { ClinicLink as Link } from './navigation';
import { Avatar, Button, Empty, ErrorNote, Field, Modal, PageHeading, PatientPicker } from './ui';

const methodIcons: Record<PaymentMethod, typeof Banknote> = { cash: Banknote, card: CreditCard, wallet: Smartphone, instapay: Smartphone };

/** Collect a fee, optionally tied to an appointment (prefilled with that visit type's fee from Settings). */
export function CollectPaymentModal({ appointment, onClose }: { appointment?: Appointment; onClose: () => void }) {
  const { state, action, notify } = useClinic();
  const fee = appointment && state ? state.settings.fees[appointment.type] : 0;
  const [patientId, setPatientId] = useState(appointment?.patientId || '');
  const [amount, setAmount] = useState(fee ? String(fee) : '');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (!state) return null;
  const patient = state.patients.find(item => item.id === patientId);
  const value = Number(amount);
  return <Modal title="تحصيل" description={appointment ? `${appointmentTypes[appointment.type]} · ${patient?.name || ''}` : 'سجّل مبلغ استلمته من مريض.'} onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError('');
      try {
        await action('payment.create', { patientId, appointmentId: appointment?.id || '', amount: value, method, note });
        notify(value ? `تم تحصيل ${moneyLabel(value)}` : 'تم تسجيل الإعفاء');
        onClose();
      } catch (problem) { setError(problem instanceof Error ? problem.message : 'تعذّر تسجيل التحصيل.'); }
      finally { setBusy(false); }
    }}>
      <div className="dr-modal-content"><div className="dr-form-grid">
        {!appointment && <Field label="المريض" required wide><PatientPicker patients={state.patients} value={patientId} onChange={setPatientId} /></Field>}
        <Field label="المبلغ (جنيه)" required hint={fee ? `سعر ${appointmentTypes[appointment!.type]} في الإعدادات: ${moneyLabel(fee)}` : 'حدّد أسعار الكشف من الإعدادات عشان تتملى تلقائي.'}>
          <input aria-label="المبلغ" inputMode="numeric" required value={amount} onChange={event => setAmount(event.target.value.replace(/[^\d]/g, '').slice(0, 7))} placeholder="0" />
        </Field>
        <Field label="طريقة الدفع" required>
          <div className="dr-pay-methods" role="radiogroup" aria-label="طريقة الدفع">{(Object.keys(paymentMethods) as PaymentMethod[]).map(key => { const Icon = methodIcons[key]; return <button type="button" role="radio" aria-checked={method === key} key={key} className={method === key ? 'active' : ''} onClick={() => setMethod(key)}><Icon size={16} />{paymentMethods[key]}</button>; })}</div>
        </Field>
        <Field label={value === 0 && amount !== '' ? 'سبب الإعفاء' : 'ملاحظات'} required={value === 0 && amount !== ''} wide>
          <input aria-label="ملاحظات التحصيل" maxLength={500} value={note} onChange={event => setNote(event.target.value)} placeholder={value === 0 && amount !== '' ? 'مثلًا: متابعة مجانية' : 'اختياري'} />
        </Field>
      </div><ErrorNote message={error} /></div>
      <div className="dr-modal-footer"><Button variant="secondary" disabled={busy} onClick={onClose}>إلغاء</Button><Button type="submit" busy={busy} disabled={!patientId || amount === ''}><Wallet size={17} />{value ? `تحصيل ${moneyLabel(value)}` : 'تسجيل'}</Button></div>
    </form>
  </Modal>;
}

function VoidModal({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const { action, notify } = useClinic();
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  return <Modal title="إلغاء التحصيل" description={`${moneyLabel(payment.amount)} · المبلغ هيتشال من إجمالي اليوم، والسجل هيفضل محفوظ.`} onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={async event => { event.preventDefault(); setBusy(true); setError(''); try { await action('payment.void', { id: payment.id, reason, expectedUpdatedAt: payment.updatedAt }); notify('تم إلغاء التحصيل'); onClose(); } catch (problem) { setError(problem instanceof Error ? problem.message : 'تعذّر الإلغاء.'); } finally { setBusy(false); } }}>
      <div className="dr-modal-content"><Field label="سبب الإلغاء" required wide><input aria-label="سبب الإلغاء" required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} placeholder="مثلًا: اتسجل بالغلط" /></Field><ErrorNote message={error} /></div>
      <div className="dr-modal-footer"><Button variant="secondary" disabled={busy} onClick={onClose}>رجوع</Button><Button type="submit" variant="danger" busy={busy} disabled={!reason.trim()}><Ban size={16} />إلغاء التحصيل</Button></div>
    </form>
  </Modal>;
}

export function Cashbox() {
  const { state, today, medical } = useClinic();
  const [date, setDate] = useState(today);
  const [collect, setCollect] = useState(false);
  const [voiding, setVoiding] = useState<Payment>();
  if (!state) return null;
  const payments = state.payments.filter(item => item.date === date).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const paid = payments.filter(item => item.status === 'paid');
  const total = paid.reduce((sum, item) => sum + item.amount, 0);
  const byMethod = (Object.keys(paymentMethods) as PaymentMethod[]).map(key => ({ key, value: paid.filter(item => item.method === key).reduce((sum, item) => sum + item.amount, 0) }));
  const due = state.appointments.filter(item => item.date === date && ['waiting', 'in_progress', 'completed'].includes(item.status) && !state.payments.some(p => p.appointmentId === item.id && p.status === 'paid'));
  return <>
    <PageHeading eyebrow="فلوس العيادة، بوضوح" title="الخزنة والتحصيل" description="كل مبلغ دخل العيادة، بطريقة الدفع واسم اللي استلمه."><Button variant="secondary" onClick={() => window.print()}><Printer size={17} />طباعة تقفيل اليوم</Button><Button onClick={() => setCollect(true)}><Plus size={18} />تحصيل جديد</Button></PageHeading>
    <section className="dr-card dr-cashbox">
      <div className="dr-calendar-toolbar"><div className="dr-calendar-date"><div><button className="dr-icon-btn" aria-label="اليوم السابق" onClick={() => setDate(addDays(date, -1))}><ChevronRight size={19} /></button><button className="dr-icon-btn" aria-label="اليوم التالي" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}><ChevronLeft size={19} /></button></div><h2>{dateLabel(date, { weekday: 'long' })}</h2>{date !== today && <Button variant="secondary" onClick={() => setDate(today)}>اليوم</Button>}</div><input aria-label="تاريخ الخزنة" type="date" max={today} value={date} onChange={event => { if (event.target.value) setDate(event.target.value); }} /></div>
      <div className="dr-cash-totals">
        <div className="dr-cash-total"><span>إجمالي التحصيل</span><strong>{moneyLabel(total)}</strong><small>{numberLabel(paid.length)} عملية</small></div>
        {byMethod.map(item => <div key={item.key}><span>{paymentMethods[item.key]}</span><strong>{moneyLabel(item.value)}</strong></div>)}
      </div>
      {due.length > 0 && <div className="dr-cash-due"><strong>{numberLabel(due.length)} مواعيد حضرت ولسه متحصّلتش</strong><span>{due.slice(0, 4).map(item => state.patients.find(p => p.id === item.patientId)?.name).join('، ')}{due.length > 4 ? '…' : ''}</span><Link href="/dashboard/appointments">روح للمواعيد<ChevronLeft size={14} /></Link></div>}
      {payments.length ? <div className="dr-table-scroll"><table className="dr-table dr-table-cash"><thead><tr><th>المريض</th><th>المبلغ</th><th>الطريقة</th><th>البند</th><th>استلمه</th><th>الوقت</th>{medical && <th className="dr-no-print" />}</tr></thead><tbody>{payments.map(payment => {
        const patient = state.patients.find(item => item.id === payment.patientId);
        const appointment = state.appointments.find(item => item.id === payment.appointmentId);
        return <tr key={payment.id} className={payment.status === 'void' ? 'is-void' : ''}><td><span className="dr-person"><Avatar name={patient?.name || 'مريض'} size="small" /><span><strong>{patient?.name || 'ملف غير متاح'}</strong><small>{patient?.fileNumber}</small></span></span></td><td><strong className="dr-money">{moneyLabel(payment.amount)}</strong>{payment.status === 'void' && <small className="dr-cell-small">ملغي: {payment.voidReason}</small>}</td><td>{paymentMethods[payment.method]}</td><td>{appointment ? appointmentTypes[appointment.type] : 'تحصيل آخر'}{payment.note && <small className="dr-cell-small">{payment.note}</small>}</td><td>{payment.receivedBy}</td><td>{timestampLabel(payment.createdAt)}</td>{medical && <td className="dr-no-print">{payment.status === 'paid' && <button className="dr-icon-btn" aria-label={`إلغاء تحصيل ${patient?.name}`} title="إلغاء التحصيل" onClick={() => setVoiding(payment)}><Ban size={15} /></button>}</td>}</tr>;
      })}</tbody></table></div> : <Empty title="مفيش تحصيل في اليوم ده" text="اضغط «تحصيل» جنب الموعد، أو «تحصيل جديد» فوق." />}
    </section>
    {collect && <CollectPaymentModal onClose={() => setCollect(false)} />}
    {voiding && <VoidModal payment={voiding} onClose={() => setVoiding(undefined)} />}
  </>;
}

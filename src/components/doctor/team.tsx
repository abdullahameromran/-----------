'use client';

import { useCallback, useEffect, useState } from 'react';
import { UserPlus, Users, KeyRound, Network, RefreshCw, Copy, Power } from 'lucide-react';
import { useClinic } from './context';
import { Avatar, Button, ErrorNote, Field, Modal } from './ui';

interface Member { id: string; name: string; username: string; role: 'reception'; active: boolean; createdAt: string; updatedAt: string }

async function post(url: string, body: unknown) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'تعذّر الحفظ.');
  return data;
}

function MemberForm({ member, onClose, onSaved }: { member?: Member; onClose: () => void; onSaved: (members: Member[]) => void }) {
  const { apiBase } = useClinic();
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  return <Modal title={member ? `كلمة مرور جديدة لـ ${member.name}` : 'حساب استقبال جديد'} description={member ? 'الجلسات المفتوحة بكلمة المرور القديمة هتتقفل.' : 'السكرتيرة هتدخل بيه من شاشة الدخول، تبويب «الاستقبال».'} onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError('');
      const values = Object.fromEntries(new FormData(event.currentTarget));
      if (values.password !== values.confirm) { setError('كلمتا المرور غير متطابقتين.'); setBusy(false); return; }
      try { onSaved((await post(`${apiBase}/staff`, member ? { action: 'password', id: member.id, password: values.password } : { action: 'create', name: values.name, username: values.username, password: values.password })).members); onClose(); }
      catch (problem) { setError(problem instanceof Error ? problem.message : 'تعذّر الحفظ.'); }
      finally { setBusy(false); }
    }}>
      <div className="dr-modal-content"><div className="dr-form-grid">
        {!member && <><Field label="الاسم" required><input name="name" required maxLength={120} placeholder="مثلًا: أ. منى" /></Field>
        <Field label="اسم المستخدم" required hint="حروف إنجليزي صغيرة وأرقام، بدون مسافات"><input name="username" required dir="ltr" pattern="[a-zA-Z0-9._\-]{3,32}" maxLength={32} placeholder="reception" autoComplete="off" /></Field></>}
        <Field label="كلمة المرور" required hint="٨ حروف على الأقل"><input name="password" type="password" required minLength={8} maxLength={160} autoComplete="new-password" /></Field>
        <Field label="تأكيد كلمة المرور" required><input name="confirm" type="password" required minLength={8} maxLength={160} autoComplete="new-password" /></Field>
      </div><ErrorNote message={error} /></div>
      <div className="dr-modal-footer"><Button variant="secondary" disabled={busy} onClick={onClose}>إلغاء</Button><Button type="submit" busy={busy}>{member ? <KeyRound size={16} /> : <UserPlus size={16} />}{member ? 'حفظ كلمة المرور' : 'إنشاء الحساب'}</Button></div>
    </form>
  </Modal>;
}

export function TeamSection() {
  const { apiBase, notify } = useClinic();
  const [members, setMembers] = useState<Member[]>([]);
  const [form, setForm] = useState<Member | 'new' | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { fetch(`${apiBase}/staff`, { cache: 'no-store' }).then(r => r.json()).then(d => d.members ? setMembers(d.members) : setError(d.error || '')).catch(() => setError('تعذّر تحميل الفريق.')); }, [apiBase]);
  return <section className="dr-card dr-editor-section dr-team-card">
    <div className="dr-card-heading"><h2><Users size={19} />فريق الاستقبال</h2><Button variant="secondary" onClick={() => setForm('new')}><UserPlus size={16} />إضافة</Button></div>
    <p className="dr-settings-footnote">الاستقبال بيشوف المرضى والمواعيد والخزنة ويرفع التحاليل. مش بيشوف الكشف أو التشخيص أو الروشتة.</p>
    {members.length ? <div className="dr-team-list">{members.map(member => <div key={member.id} className={member.active ? '' : 'is-off'}><Avatar name={member.name} size="small" /><span className="dr-team-name"><strong>{member.name}</strong><small dir="ltr">{member.username}</small></span><em>{member.active ? 'مفعّل' : 'موقوف'}</em><button className="dr-icon-btn" title="تغيير كلمة المرور" aria-label={`تغيير كلمة مرور ${member.name}`} onClick={() => setForm(member)}><KeyRound size={15} /></button><button className="dr-icon-btn" title={member.active ? 'إيقاف الحساب' : 'تفعيل الحساب'} aria-label={`${member.active ? 'إيقاف' : 'تفعيل'} حساب ${member.name}`} onClick={async () => { setError(''); try { setMembers((await post(`${apiBase}/staff`, { action: 'update', id: member.id, name: member.name, active: !member.active })).members); notify(member.active ? 'تم إيقاف الحساب' : 'تم تفعيل الحساب'); } catch (problem) { setError(problem instanceof Error ? problem.message : 'تعذّر الحفظ.'); } }}><Power size={15} /></button></div>)}</div> : <p className="dr-team-empty">لسه مفيش حسابات. أضف حساب للسكرتيرة عشان تشتغل من جهاز الاستقبال.</p>}
    <ErrorNote message={error} />
    {form && <MemberForm member={form === 'new' ? undefined : form} onClose={() => setForm(null)} onSaved={list => { setMembers(list); notify(form === 'new' ? 'تم إنشاء حساب الاستقبال' : 'تم تغيير كلمة المرور'); }} />}
  </section>;
}

interface NetworkStatus { switchedOn: boolean; bound: boolean; restartNeeded: boolean; canRestart: boolean; addresses: string[]; port: number }

export function NetworkSection() {
  const { apiBase, instanceId, notify } = useClinic();
  const [status, setStatus] = useState<NetworkStatus>();
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [restarting, setRestarting] = useState(false);
  const load = useCallback(() => fetch(`${apiBase}/network`, { cache: 'no-store' }).then(r => r.json()).then(d => d.error ? setError(d.error) : setStatus(d)).catch(() => undefined), [apiBase]);
  useEffect(() => { void load(); }, [load]);
  async function restart() {
    setRestarting(true); setError('');
    try { await post(`${apiBase}/network`, { action: 'restart' }); } catch (problem) { setError(problem instanceof Error ? problem.message : 'تعذّر إعادة التشغيل.'); setRestarting(false); return; }
    // Wait for the launcher to bring Wisal back, then reload the page.
    await new Promise(resolve => setTimeout(resolve, 4000));
    for (let attempt = 0; attempt < 40; attempt++) {
      try { const response = await fetch(`${apiBase}/network`, { cache: 'no-store' }); if (response.ok) { window.location.reload(); return; } } catch { /* still restarting */ }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    setRestarting(false); setError('وصال ماتشغّلش تاني لوحده. افتحه من الأيقونة على سطح المكتب.');
  }
  if (!status) return <section className="dr-card dr-editor-section"><div className="dr-card-heading"><h2><Network size={19} />جهاز الاستقبال على الشبكة</h2></div><ErrorNote message={error} /></section>;
  const live = status.switchedOn && status.bound;
  return <section className="dr-card dr-editor-section dr-network-card">
    <div className="dr-card-heading"><h2><Network size={19} />جهاز الاستقبال على الشبكة</h2><label className="dr-switch"><input type="checkbox" checked={status.switchedOn} disabled={busy || restarting} onChange={async event => { setBusy(true); setError(''); try { setStatus(await post(`${apiBase}/network`, { action: 'set', lan: event.target.checked })); } catch (problem) { setError(problem instanceof Error ? problem.message : 'تعذّر الحفظ.'); } finally { setBusy(false); } }} /><span>{status.switchedOn ? 'مفعّل' : 'مقفول'}</span></label></div>
    <p className="dr-settings-footnote">لما تفعّلها، أي جهاز على نفس راوتر العيادة يقدر يفتح وصال ويدخل بحساب الاستقبال. محدش من برّه العيادة يقدر يوصله، والبيانات بتفضل على الجهاز ده بس.</p>
    {status.restartNeeded && <div className="dr-network-restart"><span>محتاج إعادة تشغيل وصال مرة واحدة عشان يفتح على الشبكة.</span>{status.canRestart ? <Button busy={restarting} onClick={() => void restart()}><RefreshCw size={16} />إعادة التشغيل الآن</Button> : <small>اقفل وصال وافتحه تاني من الأيقونة.</small>}</div>}
    {live && (status.addresses.length ? <div className="dr-network-addresses"><span>على جهاز الاستقبال افتح المتصفح واكتب:</span>{status.addresses.map(address => { const url = `http://${address}:${status.port}/c/${instanceId}/login`; return <div key={address}><code dir="ltr">{url}</code><button className="dr-icon-btn" aria-label="نسخ العنوان" onClick={() => { void navigator.clipboard?.writeText(url); notify('تم نسخ العنوان'); }}><Copy size={15} /></button></div>; })}<small>لو ويندوز سأل «السماح بالوصول»، اختار الشبكات الخاصة (Private).</small></div> : <p className="dr-settings-footnote">الجهاز ده مش متوصل بشبكة محلية دلوقتي. وصّله بالراوتر وارجع هنا.</p>)}
    <ErrorNote message={error} />
  </section>;
}

"use client";

import { useState } from "react";
import { Baby, CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Download, HeartPulse, Pencil, Plus } from "lucide-react";
import { addDays, dateLabel, numberLabel, type Patient } from "@/lib/clinic/types";
import { careLabels, dueDate, gestation, isDelivery, measurements, outcomes,
  type CareRecord, type Pregnancy, type Scan, type Metric } from "@/lib/clinic/obstetrics";
import { useClinic } from "./context";
import { ClinicLink as Link } from "./navigation";
import { Button, Modal } from "./ui";
import { CareForm, type CareEditor } from "./obstetrics-form";
import { PregnancySummary, StageArt } from "./pregnancy-visual";
import "./obstetrics.css";

const pregnancyRecord = (r: CareRecord): r is Pregnancy => r.kind === "pregnancy";
const scanRecord = (r: CareRecord): r is Scan => r.kind === "scan";
const metrics = Object.keys(measurements) as Metric[];
const shortDate = (date: string) => dateLabel(date, { year: undefined });

function GrowthChart({ scans }: { scans: Scan[] }) {
  const [metric, setMetric] = useState<Metric>("estimatedWeight");
  const [fetus, setFetus] = useState(1);
  const fetuses = [...new Set(scans.map(r => r.fetus))].sort((a,b) => a-b);
  const selected = fetuses.includes(fetus) ? fetus : fetuses[0];
  const values = scans.filter(s => s.fetus === selected);
  const choices = metrics.filter(key => values.some(s => s[key]));
  const key = choices.includes(metric) ? metric : choices[0];
  const points = values.filter(s => s[key]).reverse();
  if (!fetuses.length) return null;
  const max = Math.max(...points.map(p => Number(p[key])), 1);
  const start = Date.parse(points[0]?.date);
  const span = Date.parse(points[points.length - 1]?.date) - start;
  const x = (s: Scan) => span ? 38 + (Date.parse(s.date) - start) * 484 / span : 280;
  const y = (s: Scan) => 134 - 98 * Number(s[key]) / max;
  return <div className="ob-chart">
    <div className="ob-row">
      <h3><HeartPulse size={18}/>تطور القياسات</h3>
      {fetuses.length > 1 && <select aria-label="اختيار الجنين" value={selected} onChange={e => setFetus(+e.target.value)}>
        {fetuses.map(f => <option key={f} value={f}>جنين {f}</option>)}
      </select>}
      {choices.length > 0 && <select aria-label="القياس المعروض" value={key} onChange={e => setMetric(e.target.value as Metric)}>
        {choices.map(k => <option value={k} key={k}>{measurements[k]}</option>)}
      </select>}
    </div>
    {points.length >= 2 && span > 0 ? <>
      <svg viewBox="0 0 560 165" role="img" aria-label={measurements[key] + " حسب تاريخ السونار"} direction="ltr">
        {[35, 68, 101, 134].map(v => <path key={v} d={"M38 " + v + "h484"} stroke="#dcebea" strokeDasharray="4 4"/>)}
        <polyline stroke="#198782" strokeWidth="3" strokeLinejoin="round" fill="none" points={points.map(p => x(p) + "," + y(p)).join(" ")}/>
        {points.map((p, i) => <g key={p.id}>
          <circle cx={x(p)} cy={y(p)} r="5" fill="#fff" stroke="#198782" strokeWidth="3"><title>{dateLabel(p.date)} • {p[key]}</title></circle>
          {(i === 0 || i === points.length-1 || (x(p) - x(points[i-1]) > 56 && x(points[i+1]) - x(p) > 56)) &&
            <text textAnchor="middle" x={x(p)} y={y(p)-12}>{p[key]}</text>}
        </g>)}
        {[points[0], points[points.length-1]].map(p => <text key={p.id} textAnchor="middle" x={x(p)} y={158}>{p.date.slice(5).split("-").reverse().join("/")}</text>)}
      </svg>
      <small>القياسات المسجّلة بالترتيب الزمني من اليسار لليمين، دون تقييم طبي تلقائي.</small>
    </> : <p>{points.length ? "آخر قياس " + points[0][key] + " · " : ""}يظهر المنحنى بعد تسجيل نفس القياس في تاريخين مختلفين.</p>}
  </div>;
}

function RecordDetails({ item }: { item: Exclude<CareRecord, Pregnancy> }) {
  const { state, apiBase } = useClinic();
  const file = state?.attachments.find(f => f.id === item.attachmentId && !f.archived && f.patientId === item.patientId);
  return <>
    {item.kind === "cycle" && <p>{[item.regularity, item.length && "طول الدورة " + item.length + " يوم", item.duration && "مدة النزف " + item.duration + " يوم"].filter(Boolean).join(" · ")}</p>}
    {item.kind === "scan" && <div className="ob-values">
      {metrics.map(k => item[k] && <span key={k}>{measurements[k]} <b>{item[k]}</b></span>)}
    </div>}
    {item.kind === "fertility" && <>
      {item.tests && <p><b>الفحوصات</b> {item.tests}</p>}{item.treatment && <p><b>العلاج</b> {item.treatment}</p>}
    </>}
    {item.kind === "postpartum" && <>
      {item.assessment && <p><b>حالة الأم</b> {item.assessment}</p>}{item.plan && <p><b>الخطة</b> {item.plan}</p>}
    </>}
    {item.notes && <p>{item.notes}</p>}
    <div className="ob-row">
      {item.visitId && <Link href={"/dashboard/visits/" + item.visitId}>فتح الزيارة</Link>}
      {file ? <a href={apiBase + "/files/" + file.id}><Download size={14}/>{file.name}</a> :
        item.attachmentId && <small>المرفق غير متاح</small>}
    </div>
  </>;
}

export function WomensCare({ patient }: { patient: Patient }) {
  const { state, today, medical } = useClinic();
  const [section, setSection] = useState<"pregnancy" | "cycle" | "fertility">("pregnancy");
  const [selected, setSelected] = useState("");
  const [editor, setEditor] = useState<CareEditor | null>(null);
  if (!medical || state?.settings.template !== "obgyn") return null;
  const records = (state.obstetrics ?? []).filter(r => r.patientId === patient.id);
  const pregnancies = records.filter(pregnancyRecord).sort((a,b) => (b.endDate || "9999").localeCompare(a.endDate || "9999"));
  const active = pregnancies.find(p => p.outcome === "active");
  const current = pregnancies.find(p => p.id === selected) ?? active ?? pregnancies[0];
  const entries = records.filter((r): r is Exclude<CareRecord, Pregnancy> =>
    r.kind === "scan" || r.kind === "postpartum"
      ? section === "pregnancy" && r.pregnancyId === current?.id
      : r.kind !== "pregnancy" && r.kind === section)
    .sort((a,b) => b.date.localeCompare(a.date));
  const editable = !patient.archived;
  const history = pregnancies.filter(p => p.outcome !== "active");
  return <section className="ob-care dr-card">
    <div className="ob-row ob-top"><h2><Baby size={22}/>صحة المرأة</h2>
      <div className="ob-segments">
        {(["pregnancy", "cycle", "fertility"] as const).map(key =>
          <button type="button" key={key} aria-pressed={section === key} onClick={() => setSection(key)}>
            {key === "pregnancy" ? "الحمل والولادة" : careLabels[key]}
          </button>)}
      </div>
    </div>
    {section === "pregnancy" ? <>
      {current ? <>
        <div className="ob-row">
          <select aria-label="اختيار ملف الحمل" value={current.id} onChange={e => setSelected(e.target.value)}>
            {pregnancies.map(p => <option key={p.id} value={p.id}>{outcomes[p.outcome]} · {dateLabel(p.endDate || dueDate(p))}</option>)}
          </select>
          {editable && <Button variant="secondary" onClick={() => setEditor({kind: "pregnancy", record: current})}>
            <Pencil size={15}/>{current.outcome === "active" ? "تعديل أو إنهاء الحمل" : "تعديل بيانات الحمل"}
          </Button>}
        </div>
        {current.outcome === "active" ? <PregnancySummary pregnancy={current} asOf={today}/> :
          <div className="ob-ended"><strong>{outcomes[current.outcome]}</strong> · {dateLabel(current.endDate)}</div>}
        {current.lmp && <p>أول يوم لآخر دورة · {dateLabel(current.lmp)}</p>}
        {current.notes && <p>{current.notes}</p>}
      </> : <div className="ob-blank"><div><h3>ملف مستقل لكل حمل</h3>
        <p>ابدئي بآخر دورة أو موعد الولادة، أو سجّلي حملًا سابقًا ونتيجته.</p></div>
        <StageArt stage={2}/></div>}
      {editable && <div className="ob-row ob-actions">
        {!active && <Button onClick={() => setEditor({kind:"pregnancy"})}><Plus size={16}/>بدء متابعة حمل</Button>}
        {current && <Button variant={active === current ? "primary" : "secondary"}
          onClick={() => setEditor({kind:"scan",pregnancyId:current.id, date:current.endDate || today})}>
          <Plus size={16}/>إضافة متابعة أو سونار</Button>}
        {current && isDelivery(current) && <Button onClick={() => setEditor({kind:"postpartum",pregnancyId:current.id})}>
          <Plus size={16}/>متابعة ما بعد الولادة</Button>}
        <Button variant="ghost" onClick={() => setEditor({kind:"pregnancy",historical:true})}>تسجيل حمل سابق</Button>
      </div>}
      {history.length > 0 && <div className="ob-history">
        <b>التاريخ التوليدي</b>
        {(["vaginal","cesarean","loss","other"] as const).map(key => {
          const count = history.filter(p => p.outcome === key).length;
          return count > 0 && <span key={key}>{outcomes[key]} <b>{numberLabel(count)}</b></span>;
        })}
      </div>}
      {current && <GrowthChart key={current.id} scans={entries.filter(scanRecord)}/>}
    </> : <div className="ob-row"><h3>{careLabels[section]}</h3>{editable &&
      <Button onClick={() => setEditor({kind: section})}><Plus size={16}/>{section === "cycle" ? "تسجيل دورة" : "إضافة متابعة خصوبة"}</Button>}</div>}
    {entries.length ? <div className="ob-log">
      {entries.map(entry => {
        const age = entry.kind === "scan" && current ? gestation(current, entry.date) : null;
        return <article key={entry.id}>
          <div className="ob-row"><h3>{dateLabel(entry.date)}</h3>
            <small>{careLabels[entry.kind]}{entry.kind === "scan" && " • جنين " + entry.fetus}
              {age && " • " + age.weeks + " أسبوع و" + age.remainder + " يوم"}</small>
            {editable && <button className="dr-icon-btn" aria-label={"تعديل " + careLabels[entry.kind]} onClick={() => setEditor({
              kind: entry.kind, record: entry, pregnancyId: "pregnancyId" in entry ? entry.pregnancyId : undefined,
            })}><Pencil size={16}/></button>}
          </div>
          <RecordDetails item={entry}/>
        </article>;
      })}
    </div> : (section !== "pregnancy" || current) && <p className="ob-empty">لا توجد متابعات مسجّلة هنا بعد.</p>}
    {editor && <CareForm editor={editor} patient={patient} close={id => {setEditor(null); if (id) setSelected(id);}}/>}
  </section>;
}

export function VisitCare({ patient, date, visitId, edit }: {
  patient: Patient; date: string; visitId?: string; edit: (editor: CareEditor) => void;
}) {
  const { state, today, medical } = useClinic();
  if (!medical || state?.settings.template !== "obgyn") return null;
  const records = (state.obstetrics ?? []).filter(r => r.patientId === patient.id);
  const asOf = date || today;
  const pregnancy = records.filter(pregnancyRecord).find(p =>
    (!p.endDate || p.endDate >= asOf) && gestation(p, asOf) !== null);
  const recent = records.filter(scanRecord).filter(r => r.pregnancyId === pregnancy?.id && r.date <= asOf)
    .sort((a,b) => b.date.localeCompare(a.date))[0];
  return <section className="ob-care dr-card">
    <div className="ob-row"><h3><ClipboardList size={18}/>النساء والتوليد</h3>
      <Link target="_blank" rel="noopener" href={"/dashboard/patients/" + patient.id}>
        فتح ملف صحة المرأة <ChevronLeft size={16}/>
      </Link>
    </div>
    {pregnancy && <PregnancySummary pregnancy={pregnancy} asOf={asOf}/>}
    {recent && <p>آخر متابعة · {dateLabel(recent.date)} · جنين {recent.fetus} {recent.estimatedWeight && " • " + recent.estimatedWeight + " جم"} {recent.notes}</p>}
    {!patient.archived && asOf <= today && <div className="ob-row ob-actions">
      {pregnancy ? <Button onClick={() => edit({kind:"scan", pregnancyId: pregnancy.id, visitId, date:asOf})}><Plus size={16}/>إضافة متابعة أو سونار</Button>
        : !records.some(r => r.kind === "pregnancy" && r.outcome === "active") &&
          <Button onClick={() => edit({kind:"pregnancy"})}><Plus size={16}/>بدء متابعة حمل</Button>}
      <Button variant="secondary" onClick={() => edit({kind:"cycle",visitId,date:asOf})}>تسجيل دورة</Button>
      <Button variant="secondary" onClick={() => edit({kind:"fertility",visitId,date:asOf})}>إضافة متابعة خصوبة</Button>
      {!visitId && <small>تُحفظ المتابعة في ملف المريضة مباشرة. احفظي الزيارة أولًا لربطها تلقائيًا.</small>}
    </div>}
  </section>;
}

export function BirthCalendar() {
  const { state, today, medical } = useClinic();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState("");
  if (!medical || state?.settings.template !== "obgyn") return null;
  const patients = new Map(state.patients.filter(p => !p.archived).map(p => [p.id,p]));
  const list = (state.obstetrics ?? []).filter(pregnancyRecord)
    .filter(p => p.outcome === "active" && patients.has(p.patientId))
    .map(p => ({ ...p, due: dueDate(p), patient: patients.get(p.patientId)! }))
    .sort((a,b) => a.due.localeCompare(b.due));
  const inMonth = list.filter(p => p.due.startsWith(month));
  const first = month + "-01";
  const next = addDays(first, 31).slice(0,7);
  const days = Number(addDays(next + "-01", -1).slice(-2));
  function go(value: string) { setMonth(value); setDay(""); }
  function row(p: typeof list[number]) {
    return <Link key={p.id} className="ob-due" href={"/dashboard/patients/" + p.patientId}>
      <strong>{p.due < today ? "مرّ الموعد · " : ""}{shortDate(p.due)}</strong><span>{p.patient.name}</span><small>{p.patient.fileNumber}</small><ChevronLeft size={16}/>
    </Link>;
  }
  const visible = day ? inMonth.filter(p => p.due === day) : inMonth;
  return <section className="ob-calendar">
    <div className="ob-intro"><CalendarDays size={24}/><div><h2>تقويم الولادات</h2>
      <p>{numberLabel(list.length)} حمل جارٍ · {numberLabel(list.filter(p => p.due.startsWith(today.slice(0,7))).length)} ولادة متوقعة هذا الشهر</p>
      <button onClick={() => {go(today.slice(0,7));setOpen(true);}}>عرض التقويم <ChevronLeft size={16}/></button>
    </div></div>
    <div className="ob-upcoming">{list.length ? <>
      <small>أقرب التواريخ المتوقعة للحمل الجاري</small>
      {list.slice(0,3).map(row)}
    </> : <p>بعد تسجيل أول حمل في ملف المريضة، يظهر موعد الولادة المتوقع هنا.</p>}</div>
    {open && <Modal title="تقويم الولادات المتوقعة" description="التواريخ تقديرية ولا تحجز مواعيد في جدول الكشف." onClose={() => setOpen(false)}>
      <div className="dr-modal-content ob-month">
        <div className="ob-row">
          <button className="dr-icon-btn" aria-label="الشهر السابق" onClick={() => go(addDays(first,-1).slice(0,7))}><ChevronRight size={18}/></button>
          <h3>{dateLabel(first, {day:undefined})}</h3>
          <button className="dr-icon-btn" aria-label="الشهر التالي" onClick={() => go(next)}><ChevronLeft size={18}/></button>
          <Button variant="ghost" onClick={() => go(today.slice(0,7))}>هذا الشهر</Button>
        </div>
        <div className="ob-days">
          {["أحد","إثنين","ثلاثاء","أربعاء","خميس","جمعة","سبت"].map(d => <small key={d}>{d}</small>)}
          {Array.from({length:days},(_,i) => {
            const value = addDays(first,i);
            const count = inMonth.filter(p => p.due === value).length;
            return <button key={value} disabled={!count} aria-label={dateLabel(value)} aria-pressed={day === value}
              style={i === 0 ? {gridColumnStart:new Date(first).getUTCDay()+1} : undefined}
              onClick={() => setDay(day === value ? "" : value)}>{numberLabel(i+1)}{count > 0 && <b>{numberLabel(count)}</b>}</button>;
          })}
        </div>
        <div className="ob-row"><strong>{day ? dateLabel(day) : "كل الشهر"} · {numberLabel(visible.length)}</strong>
          {day && <Button variant="ghost" onClick={() => setDay("")}>عرض كل الشهر</Button>}</div>
        {visible.map(row)}
        {list.length > 0 && <div className="ob-row ob-jumps">{[...new Set(list.map(p=>p.due.slice(0,7)))].map(m =>
          <button key={m} onClick={() => go(m)}>{dateLabel(m+"-01",{day:undefined})}</button>)}</div>}
      </div>
    </Modal>}
  </section>;
}

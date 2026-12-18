"use client";

import { useState } from "react";
import { CalendarDays, Paperclip } from "lucide-react";
import { dateLabel, type Patient } from "@/lib/clinic/types";
import { careLabels, dueDate, gestation, measurements, outcomes, type CareKind, type CareRecord } from "@/lib/clinic/obstetrics";
import { useClinic } from "./context";
import { Modal, Button, Field, ErrorNote } from "./ui";

export interface CareEditor {
  kind: CareKind;
  record?: CareRecord;
  pregnancyId?: string;
  historical?: boolean;
  visitId?: string;
  date?: string;
}

export function CareForm({ editor, patient, close }: {
  editor: CareEditor; patient: Patient; close: (selected?: string) => void;
}) {
  const { state, today, action, notify, upload } = useClinic();
  const { kind, record } = editor;
  const pregnancy = record?.kind === "pregnancy" ? record : undefined;
  const entry = record && record.kind !== "pregnancy" ? record : undefined;
  const [outcome, setOutcome] = useState(pregnancy?.outcome ?? (editor.historical ? "vaginal" : "active"));
  const [lmp, setLmp] = useState(pregnancy?.lmp ?? "");
  const [manualDue, setManual] = useState(pregnancy?.manualDue ?? "");
  const [visitId, setVisit] = useState(entry?.visitId ?? editor.visitId ?? "");
  const [attachmentId, setFile] = useState(entry?.attachmentId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!state) return null;
  const files = state.attachments.filter(f => !f.archived && f.patientId === patient.id);
  const visits = state.visits.filter(v => v.patientId === patient.id);
  const due = dueDate({ lmp, manualDue });
  const age = gestation({ lmp, manualDue }, today);
  const title = kind === "pregnancy" && !record
    ? (editor.historical ? "تسجيل حمل سابق" : "بدء متابعة حمل") : careLabels[kind];
  const active = outcome === "active";
  return <Modal title={title} description={patient.name + "  •  " + patient.fileNumber}
    onClose={() => { if (!busy) close(); }} wide>
    <form onSubmit={async event => {
      event.preventDefault();
      setError("");
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      setBusy(true);
      try {
        const next = await action("obstetrics.save", {
          ...fields, kind, patientId: patient.id, id: record?.id, expectedUpdatedAt: record?.updatedAt,
          pregnancyId: editor.pregnancyId, attachmentId, visitId,
        });
        notify("تم حفظ " + careLabels[kind]);
        close(kind === "pregnancy" ? record?.id ?? next.obstetrics?.[0]?.id : undefined);
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : "تعذّر الحفظ.");
      } finally { setBusy(false); }
    }}>
      <div className="dr-modal-content">
        <div className="dr-form-grid ob-form">
          {kind === "pregnancy" ? <>
            <Field label="حالة الحمل" wide>
              <select name="outcome" value={outcome} onChange={e => setOutcome(e.target.value as typeof outcome)}>
                {Object.entries(outcomes).map(([key, label]) =>
                  <option key={key} value={key}>{label}</option>)}
              </select>
            </Field>
            <Field label="أول يوم لآخر دورة" hint="التقدير على أساس دورة مدتها ٢٨ يومًا">
              <input type="date" name="lmp" max={today} min={patient.dateOfBirth || undefined}
                value={lmp} onChange={e => setLmp(e.target.value)} />
            </Field>
            <Field label="موعد الولادة المحدد طبيًا" hint="اختياري، له الأولوية على حساب آخر دورة">
              <input type="date" name="manualDue" value={manualDue} onChange={e => setManual(e.target.value)} />
            </Field>
            {!active && <Field label="تاريخ انتهاء الحمل أو الولادة" required wide>
              <input type="date" name="endDate" min={lmp || undefined} max={today} required defaultValue={pregnancy?.endDate} />
            </Field>}
            {active && <div className="ob-estimate"><CalendarDays size={20} />
              {due && age
                ? <span>موعد الولادة المتوقع <strong>{dateLabel(due)}</strong> · {age.weeks} أسبوع و{age.remainder} يوم اليوم</span>
                : "أدخلي آخر دورة أو الموعد المحدد طبيًا لحساب عمر الحمل."}
            </div>}
          </> : <>
            <Field label={kind === "cycle" ? "بداية الدورة" : "تاريخ المتابعة"} required>
              <input type="date" name="date" required max={today} min={patient.dateOfBirth || undefined}
                defaultValue={entry?.date ?? editor.date ?? today} />
            </Field>
            <Field label="ربط بزيارة محفوظة">
              <select value={visitId} onChange={e => setVisit(e.target.value)}>
                <option value="">دون ربط بزيارة</option>
                {visits.map(v => <option key={v.id} value={v.id}>{dateLabel(v.date)} • {v.diagnosis || "مسودة"}</option>)}
              </select>
            </Field>
            {kind === "scan" && <>
              <Field label="رقم الجنين" hint="استخدمي نفس الرقم في كل متابعة">
                <input type="number" name="fetus" min={1} max={12} required defaultValue={entry?.kind === "scan" ? entry.fetus : 1} />
              </Field>
              {Object.entries(measurements).map(([key, label]) => <Field key={key} label={label}>
                <input type="number" name={key} step="0.01" min="0.01" max="999999.99" dir="ltr"
                  defaultValue={entry?.kind === "scan" ? entry[key as keyof typeof measurements] : ""} />
              </Field>)}
            </>}
            {kind === "cycle" && <>
              <Field label="انتظام الدورة">
                <select name="regularity" defaultValue={entry?.kind === "cycle" ? entry.regularity : ""}>
                  <option value="">غير محدد</option><option>منتظمة</option><option>غير منتظمة</option>
                </select>
              </Field>
              <Field label="طول الدورة بالأيام"><input type="number" min={1} max={999} name="length"
                defaultValue={entry?.kind === "cycle" ? entry.length : ""} /></Field>
              <Field label="مدة النزف بالأيام"><input type="number" min={1} max={999} name="duration"
                defaultValue={entry?.kind === "cycle" ? entry.duration : ""} /></Field>
            </>}
            {kind === "fertility" && <>
              <Field label="الفحوصات والنتائج" wide><textarea rows={3} maxLength={3000} name="tests"
                defaultValue={entry?.kind === "fertility" ? entry.tests : ""} /></Field>
              <Field label="العلاج والمتابعة" wide><textarea rows={3} maxLength={3000} name="treatment"
                defaultValue={entry?.kind === "fertility" ? entry.treatment : ""} /></Field>
            </>}
            {kind === "postpartum" && <>
              <Field label="حالة الأم بعد الولادة" wide><textarea rows={3} maxLength={3000} name="assessment"
                defaultValue={entry?.kind === "postpartum" ? entry.assessment : ""} /></Field>
              <Field label="خطة المتابعة" wide><textarea rows={2} maxLength={3000} name="plan"
                defaultValue={entry?.kind === "postpartum" ? entry.plan : ""} /></Field>
            </>}
            <Field label="صورة أو تقرير من ملف المريضة" wide>
              <select value={attachmentId} onChange={event => setFile(event.target.value)}>
                <option value="">دون مرفق</option>
                {files.map(f => <option key={f.id} value={f.id}>{f.name} • {dateLabel(f.createdAt.slice(0,10))}</option>)}
              </select>
            </Field>
            <label className="ob-file">
              <Paperclip size={16}/> رفع مرفق جديد للملف الطبي وربطه هنا
              <input type="file" accept=".jpg,.jpeg,.webp,.png,.pdf" disabled={busy}
                onChange={async event => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  setBusy(true);
                  setError("");
                  try {
                    const form = new FormData();
                    form.set("file", file);
                    form.set("patientId", patient.id);
                    form.set("visitId", visitId);
                    form.set("category", kind === "scan" ? "radiology" : "report");
                    const result = await upload(form);
                    setFile(result.attachments[0].id);
                    notify("تم حفظ المرفق في ملف المريضة. احفظي المتابعة لربطه بها.");
                  } catch (problem) {
                    setError(problem instanceof Error ? problem.message : "تعذّر رفع الملف.");
                  } finally { setBusy(false); }
                }} />
            </label>
          </>}
          <Field label="ملاحظات" wide><textarea name="notes" rows={2} maxLength={5000} defaultValue={record?.notes} /></Field>
        </div>
        <ErrorNote message={error}/>
      </div>
      <div className="dr-modal-footer">
        <Button variant="secondary" disabled={busy} onClick={() => close()}>إلغاء</Button>
        <Button type="submit" busy={busy}>حفظ السجل</Button>
      </div>
    </form>
  </Modal>;
}

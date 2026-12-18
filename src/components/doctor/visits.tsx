"use client";

import { ClinicLink as Link } from "./navigation";
import { useSearchParams } from "next/navigation";
import { useClinicRouter as useRouter } from "./navigation";
import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Stethoscope,
  CalendarDays,
  ChevronLeft,
  Save,
  CheckCheck,
  Printer,
  Trash2,
  Pill,
  FileText,
  Upload,
  ClipboardList,
} from "lucide-react";
import {
  ageOf,
  dateLabel,
  numberLabel,
  matchPatient,
  type Medication,
  type Visit,
  type Attachment,
  type ClinicSettings,
  type Patient,
} from "@/lib/clinic/types";
import { useClinic } from "./context";
import {
  Avatar,
  Button,
  Empty,
  ErrorNote,
  Field,
  PageHeading,
  PatientPicker,
  SearchInput,
  Status,
} from "./ui";
import { UploadForm } from "./forms";
import { CatalogPicker, CatalogText } from "./catalog-picker";
import { VitalsPanel } from "./vitals-panel";
import { ClinicalField, VisitSectionHeading } from "./clinical-visuals";
import { PatientJourney } from "./patient-journey";
import { VisitCare } from "./obstetrics";
import { CareForm, type CareEditor } from "./obstetrics-form";

export function VisitList() {
  const { state } = useClinic();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  if (!state) return null;
  const visits = state.visits
    .filter((visit) => {
      const patient = state.patients.find((p) => p.id === visit.patientId);
      return (
        (status === "all" || visit.status === status) &&
        (!query ||
          (patient && matchPatient(patient, query)) ||
          visit.diagnosis.includes(query))
      );
    })
    .sort((a, b) =>
      `${b.date}${b.updatedAt}`.localeCompare(`${a.date}${a.updatedAt}`),
    );
  return (
    <>
      <PageHeading
        eyebrow="من التشخيص للمتابعة"
        title="الزيارات والكشوفات"
        description="مسوداتك، زياراتك المكتملة، وخطط الرعاية."
      >
        <Link href="/dashboard/visits/new" className="dr-btn dr-btn-primary">
          <Plus size={18} />
          تسجيل زيارة
        </Link>
      </PageHeading>
      <section className="dr-card">
        <div className="dr-toolbar">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="ابحث بالمريض أو التشخيص…"
          />
          <div className="dr-segmented">
            {[
              ["all", "الكل"],
              ["draft", "المسودات"],
              ["completed", "المكتملة"],
            ].map(([value, label]) => (
              <button
                key={value}
                className={status === value ? "active" : ""}
                onClick={() => setStatus(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {visits.length ? (
          <div className="dr-table-scroll">
            <table className="dr-table">
              <thead>
                <tr>
                  <th>المريض</th>
                  <th>التشخيص / سبب الزيارة</th>
                  <th>التاريخ</th>
                  <th>الحالة</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visits.map((visit) => {
                  const patient = state.patients.find(
                    (p) => p.id === visit.patientId,
                  );
                  return (
                    <tr key={visit.id}>
                      <td>
                        <Link
                          className="dr-person"
                          href={`/dashboard/patients/${visit.patientId}`}
                        >
                          <Avatar name={patient?.name || ""} />
                          <span>
                            <strong>{patient?.name}</strong>
                            <small>{patient?.fileNumber}</small>
                          </span>
                        </Link>
                      </td>
                      <td>
                        <strong className="dr-diagnosis-cell">
                          {visit.diagnosis || "لم يكتمل التشخيص"}
                        </strong>
                        <small className="dr-cell-small dr-truncate">
                          {visit.chiefComplaint || "مسودة زيارة"}
                        </small>
                      </td>
                      <td>{dateLabel(visit.date, { year: undefined })}</td>
                      <td>
                        <Status
                          status={
                            visit.status === "completed" ? "completed" : "draft"
                          }
                        />
                      </td>
                      <td>
                        <Link
                          className="dr-table-action"
                          href={`/dashboard/visits/${visit.id}`}
                        >
                          {visit.status === "draft"
                            ? "استكمال الكشف"
                            : "عرض الزيارة"}
                          <ChevronLeft size={15} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="لا توجد زيارات مطابقة"
            text="ابدأ زيارة جديدة أو عدّل البحث لعرض النتائج."
          />
        )}
      </section>
    </>
  );
}

export function VisitEditor({ id }: { id: string }) {
  const { state, today, action, notify, apiBase } = useClinic();
  const router = useRouter();
  const search = useSearchParams();
  const existing = state?.visits.find((visit) => visit.id === id);
  const appointment = state?.appointments.find(
    (item) =>
      item.id === (existing?.appointmentId || search.get("appointment")),
  );
  const [patientId, setPatientId] = useState(
    existing?.patientId ||
      appointment?.patientId ||
      search.get("patient") ||
      "",
  );
  const [medications, setMedications] = useState<Medication[]>(
    existing?.medications || [],
  );
  const [visitDate, setVisitDate] = useState(
    existing?.date || appointment?.date || today,
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [upload, setUpload] = useState(false);
  const [careEditor, setCareEditor] = useState<CareEditor | null>(null);
  // Which printable sheet the browser prints: the full visit record, or the patient's prescription.
  const [printMode, setPrintMode] = useState<"visit" | "rx">("visit");
  useEffect(() => {
    const reset = () => setPrintMode("visit");
    window.addEventListener("afterprint", reset);
    return () => window.removeEventListener("afterprint", reset);
  }, []);
  function printSheet(mode: "visit" | "rx") {
    if (dirty) {
      setError("احفظ التعديلات قبل الطباعة.");
      return;
    }
    setPrintMode(mode);
    setTimeout(() => window.print(), 60);
  }
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  if (!state) return null;
  if (id !== "new" && !existing)
    return (
      <Empty title="الزيارة غير موجودة">
        <Link href="/dashboard/visits" className="dr-btn dr-btn-primary">
          قائمة الزيارات
        </Link>
      </Empty>
    );
  const patient = state.patients.find((p) => p.id === patientId);
  const completed = existing?.status === "completed";
  async function save(status: "draft" | "completed") {
    if (!formRef.current?.reportValidity() || !patientId) return;
    setBusy(status);
    setError("");
    const values = Object.fromEntries(new FormData(formRef.current));
    const payload = {
      ...values,
      id: existing?.id,
      patientId,
      appointmentId: appointment?.id || "",
      expectedUpdatedAt: existing?.updatedAt,
      status,
      medications: medications.filter((medication) => medication.name.trim()),
      vitals: {
        bloodPressure: values.bloodPressure,
        pulse: values.pulse,
        temperature: values.temperature,
        weight: values.weight,
        height: values.height,
      },
    };
    try {
      const result = await action("visit.save", payload);
      const saved = existing
        ? result.visits.find((visit) => visit.id === existing.id)
        : result.visits[0];
      setDirty(false);
      notify(
        status === "completed"
          ? "تم حفظ الزيارة وإنهاء الكشف"
          : "تم حفظ مسودة الزيارة على الجهاز",
      );
      if (saved && id === "new")
        router.replace(`/dashboard/visits/${saved.id}`);
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "تعذّر حفظ الزيارة.",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      {existing && patient && printMode === "visit" && (
        <PrintedVisit
          visit={existing}
          patient={patient}
          settings={state.settings}
        />
      )}
      {existing && patient && printMode === "rx" && (
        <PrintedPrescription
          visit={existing}
          patient={patient}
          settings={state.settings}
        />
      )}
      <Link
        className="dr-back-link dr-no-print"
        href="/dashboard/visits"
        onClick={(event) => {
          if (
            dirty &&
            !window.confirm("فيه تعديلات لم تُحفظ. تريد مغادرة الزيارة؟")
          )
            event.preventDefault();
        }}
      >
        <ChevronLeft size={15} />
        الزيارات والكشوفات
      </Link>
      <PageHeading
        eyebrow={completed ? "زيارة محفوظة" : "مساحة الكشف"}
        title={
          existing
            ? completed
              ? "تفاصيل الزيارة الطبية"
              : "استكمال الكشف"
            : "تسجيل زيارة جديدة"
        }
        description={
          existing
            ? `${dateLabel(existing.date)} · ${dirty ? "تعديلات لم تُحفظ بعد" : "آخر نسخة محفوظة على جهازك"}`
            : "دوّن التفاصيل المهمة، واحفظ مسودة في أي وقت."
        }
      >
        <Status status={completed ? "completed" : "draft"} />
        {existing && (
          <Button variant="secondary" onClick={() => printSheet("visit")}>
            <ClipboardList size={17} />
            طباعة الزيارة
          </Button>
        )}
        {existing && existing.medications.length > 0 && (
          <Button onClick={() => printSheet("rx")}>
            <Printer size={17} />
            طباعة الروشتة
          </Button>
        )}
      </PageHeading>
      <form
        ref={formRef}
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          void save("draft");
        }}
        className="dr-visit-editor"
      >
        <div className="dr-editor-main">
          <section className="dr-card dr-editor-section">
            <div className="dr-card-heading">
              <h2>
                <UserIcon />
                المريض والزيارة
              </h2>
              {existing && (
                <span className="dr-file-id">{existing.id.slice(0, 8)}</span>
              )}
            </div>
            <div className="dr-form-grid">
              <Field label="المريض" required>
                <PatientPicker
                  patients={state.patients}
                  value={patientId}
                  disabled={Boolean(existing || appointment)}
                  onChange={(value) => {
                    if (!existing && !appointment) {
                      setPatientId(value);
                      setDirty(true);
                    }
                  }}
                />
              </Field>
              <Field label="تاريخ الزيارة" required>
                <input
                  name="date"
                  type="date"
                  value={visitDate}
                  onChange={(event) => setVisitDate(event.target.value)}
                  readOnly={Boolean(appointment)}
                  required
                />
              </Field>
            </div>
            {(existing || appointment) && (
              <input type="hidden" value={patientId} readOnly />
            )}
          </section>
          {patient && state.settings.template === "obgyn" && (
            <VisitCare patient={patient} date={visitDate} visitId={existing?.id} edit={setCareEditor} />
          )}
          {patient && (
            <PatientJourney
              key={patient.id}
              patient={patient}
              beforeDate={visitDate || today}
              currentVisit={existing}
              heading="قبل ما تبدأ الكشف"
            />
          )}
          <section className="dr-card dr-editor-section dr-clinical-section">
            <VisitSectionHeading
              title="تفاصيل الكشف"
              description="اختر وصفًا جاهزًا، وأضف تفاصيل الكشف."
              visual="consultation"
            />
            <div className="dr-clinical-stack">
              <ClinicalField
                stage="complaint"
                label="سبب الزيارة والشكوى الرئيسية"
                required
              >
                <CatalogText
                  category="complaints"
                  label="سبب الزيارة والشكوى الرئيسية"
                  onChange={() => setDirty(true)}
                  name="chiefComplaint"
                  rows={3}
                  maxLength={5000}
                  defaultValue={existing?.chiefComplaint}
                  placeholder="ما الذي يشتكي منه المريض؟ منذ متى بدأت الأعراض؟"
                />
              </ClinicalField>
              <ClinicalField stage="examination" label="نتائج الفحص السريري">
                <CatalogText
                  category="examinations"
                  label="نتائج الفحص السريري"
                  onChange={() => setDirty(true)}
                  name="examination"
                  rows={3}
                  maxLength={8000}
                  defaultValue={existing?.examination}
                  placeholder="الملاحظات المهمة من الفحص…"
                />
              </ClinicalField>
              <ClinicalField stage="diagnosis" label="التشخيص" required>
                <CatalogText
                  category="diagnoses"
                  label="التشخيص"
                  onChange={() => setDirty(true)}
                  name="diagnosis"
                  rows={2}
                  maxLength={5000}
                  defaultValue={existing?.diagnosis}
                  placeholder="التشخيص المبدئي أو النهائي"
                />
              </ClinicalField>
              <ClinicalField stage="plan" label="خطة العلاج والتعليمات">
                <CatalogText
                  category="instructions"
                  label="خطة العلاج والتعليمات"
                  investigations
                  onChange={() => setDirty(true)}
                  name="plan"
                  rows={3}
                  maxLength={8000}
                  defaultValue={existing?.plan}
                  placeholder="خطة الرعاية والفحوصات المطلوبة وتعليمات المريض"
                />
              </ClinicalField>
            </div>
          </section>
          <section className="dr-card dr-editor-section dr-prescription-section">
            <VisitSectionHeading
              title="الأدوية والوصفة"
              description="اختيار الدواء، ثم الجرعة والتكرار والمدة."
              visual="prescription"
              action={
                <button
                  type="button"
                  className="dr-btn dr-btn-secondary dr-prescription-add"
                  disabled={medications.length >= 30}
                  onClick={() => {
                    setMedications([
                      ...medications,
                      { name: "", dosage: "", frequency: "", duration: "" },
                    ]);
                    setDirty(true);
                  }}
                >
                  <Plus size={15} />
                  إضافة دواء
                </button>
              }
            />
            <div className="dr-prescription-content">
              <div className="dr-prescription-search">
                <span>
                  <Pill size={17} />
                  ابحث واختر لإضافة الدواء للوصفة مباشرة
                </span>
                <CatalogPicker
                  category="medications"
                  ariaLabel="ابحث وأضف دواء للوصفة"
                  placeholder="اسم الدواء بالعربي أو الإنجليزي…"
                  resetAfterSelect
                  onSelect={(name) => {
                    if (medications.some((item) => item.name === name)) {
                      notify("الدواء موجود في الوصفة بالفعل");
                      return;
                    }
                    const empty = medications.findIndex(
                      (item) => !item.name.trim(),
                    );
                    const index = empty >= 0 ? empty : medications.length;
                    if (index >= 30) {
                      notify("الحد الأقصى للوصفة ٣٠ دواء.");
                      return;
                    }
                    setMedications((items) =>
                      empty >= 0
                        ? items.map((item, i) =>
                            i === empty ? { ...item, name } : item,
                          )
                        : [
                            ...items,
                            { name, dosage: "", frequency: "", duration: "" },
                          ],
                    );
                    setDirty(true);
                    requestAnimationFrame(() =>
                      formRef.current
                        ?.querySelector<HTMLInputElement>(
                          `[aria-label="الجرعة ${index + 1}"]`,
                        )
                        ?.focus(),
                    );
                  }}
                />
              </div>
              {medications.length ? (
                <div className="dr-medications">
                  {medications.map((medication, index) => (
                    <div className="dr-medication" key={index}>
                      <span>{numberLabel(index + 1)}</span>
                      <div>
                        {(
                          [
                            ["name", "اسم الدواء"],
                            ["dosage", "الجرعة"],
                            ["frequency", "التكرار"],
                            ["duration", "المدة"],
                          ] as const
                        ).map(([key, label]) => (
                          <Field label={label} key={key}>
                            <CatalogPicker
                              category={
                                key === "name"
                                  ? "medications"
                                  : key === "dosage"
                                    ? "dosages"
                                    : key === "frequency"
                                      ? "frequencies"
                                      : "durations"
                              }
                              ariaLabel={`${label} ${index + 1}`}
                              value={medication[key]}
                              maxLength={key === "name" ? 500 : 120}
                              onChange={(value) => {
                                setMedications((items) =>
                                  items.map((item, i) =>
                                    i === index
                                      ? { ...item, [key]: value }
                                      : item,
                                  ),
                                );
                                setDirty(true);
                              }}
                              placeholder={`اختر ${label} أو اكتب…`}
                            />
                          </Field>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="dr-icon-btn dr-no-print"
                        aria-label={`حذف الدواء ${index + 1}`}
                        onClick={() => {
                          setMedications(
                            medications.filter((_, i) => i !== index),
                          );
                          setDirty(true);
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="dr-inline-empty">
                  أضف الأدوية عند الحاجة. لا توجد أدوية مسجّلة لهذه الزيارة.
                </div>
              )}
            </div>
          </section>
          <section className="dr-card dr-editor-section">
            <div className="dr-card-heading">
              <h2>
                <CalendarDays size={18} />
                المتابعة والملاحظات
              </h2>
            </div>
            <div className="dr-form-grid">
              <Field
                label="تاريخ المتابعة المقترح"
                hint="للتذكير فقط؛ حجز موعد المتابعة يتم من شاشة المواعيد."
              >
                <input
                  name="followUpDate"
                  type="date"
                  defaultValue={existing?.followUpDate}
                />
              </Field>
            </div>
            <Field label="ملاحظات إضافية">
              <textarea
                name="notes"
                rows={2}
                maxLength={8000}
                defaultValue={existing?.notes}
              />
            </Field>
          </section>
        </div>
        <aside className="dr-editor-aside">
          <VitalsPanel initial={existing?.vitals} />
          <section className="dr-card dr-editor-section dr-no-print">
            <div className="dr-card-heading">
              <h2>
                <FileText size={18} />
                مرفقات الزيارة
              </h2>
            </div>
            {existing ? (
              <>
                <div className="dr-visit-files">
                  {state.attachments
                    .filter((file) => file.visitId === id && !file.archived)
                    .map((file) => (
                      <a href={`${apiBase}/files/${file.id}`} key={file.id}>
                        <FileText size={17} />
                        {file.name}
                      </a>
                    ))}
                </div>
                <Button variant="secondary" onClick={() => setUpload(true)}>
                  <Upload size={16} />
                  إضافة مرفق
                </Button>
              </>
            ) : (
              <p className="dr-muted dr-body-copy">
                احفظ مسودة الزيارة أولًا، وبعدها أضف التقارير والتحاليل المرتبطة
                بها.
              </p>
            )}
          </section>
          {patient && (
            <section className="dr-card dr-editor-section dr-no-print">
              <h3>ملف المريض</h3>
              <Link
                href={`/dashboard/patients/${patientId}`}
                className="dr-person dr-editor-patient"
              >
                <Avatar name={patient.name} />
                <span>
                  <strong>{patient.name}</strong>
                  <small>{patient.fileNumber}</small>
                </span>
                <ChevronLeft size={15} />
              </Link>
              <p className="dr-muted dr-body-copy">
                {numberLabel(
                  state.visits.filter((v) => v.patientId === patientId).length,
                )}{" "}
                زيارات مسجّلة في الملف
              </p>
            </section>
          )}
        </aside>
        <div className="dr-save-bar dr-no-print">
          <div>
            <span className={dirty ? "dr-unsaved-dot" : "dr-saved-dot"} />
            <span>
              {dirty
                ? "تعديلات لم تُحفظ بعد"
                : existing
                  ? "الزيارة محفوظة على الجهاز"
                  : "زيارة جديدة — لم تُحفظ بعد"}
            </span>
          </div>
          <div>
            <Button
              type="submit"
              variant="secondary"
              busy={busy === "draft"}
              disabled={Boolean(busy) || patient?.archived}
            >
              <Save size={17} />
              حفظ مسودة
            </Button>
            <Button
              busy={busy === "completed"}
              disabled={Boolean(busy) || patient?.archived}
              onClick={() => void save("completed")}
            >
              <CheckCheck size={17} />
              {completed ? "حفظ الزيارة" : "حفظ وإنهاء الكشف"}
            </Button>
          </div>
          <ErrorNote message={error} />
        </div>
      </form>
      {careEditor && patient && state.settings.template === "obgyn" && (
        <CareForm patient={patient} editor={careEditor} close={() => setCareEditor(null)} />
      )}
      {upload && existing && (
        <UploadForm
          patientId={patientId}
          visitId={id}
          onClose={() => setUpload(false)}
        />
      )}
    </>
  );
}

function UserIcon() {
  return <Stethoscope size={19} />;
}

/** "7 أيام" -> "لمدة 7 أيام"; open-ended durations stay as written. */
function durationPhrase(value: string) {
  if (!value) return "";
  return /^(لمدة|حتى|مدى|عند|باستمرار)/.test(value) ? value : `لمدة ${value}`;
}

/** The patient's copy: letterhead, name/age/date and the medications with Arabic directions. A5. */
function PrintedPrescription({
  visit,
  patient,
  settings,
}: {
  visit: Visit;
  patient: Patient;
  settings: ClinicSettings;
}) {
  return (
    <article className="dr-print-only dr-printed-rx">
      <header className="dr-rx-head">
        <div>
          <h1>{settings.doctorName}</h1>
          <p>{settings.specialty}</p>
        </div>
        <div className="dr-rx-clinic">
          <strong>{settings.clinicName}</strong>
          {settings.address && <span>{settings.address}</span>}
          {settings.phone && <span dir="ltr">{settings.phone}</span>}
        </div>
      </header>
      <div className="dr-rx-patient">
        <span>
          الاسم: <strong>{patient.name}</strong>
        </span>
        {patient.dateOfBirth && <span>السن: {ageOf(patient.dateOfBirth, visit.date)}</span>}
        <span>التاريخ: {dateLabel(visit.date)}</span>
      </div>
      <div className="dr-rx-symbol" aria-hidden="true">
        R<small>x</small>
      </div>
      <ol className="dr-rx-list">
        {visit.medications.map((medication, index) => (
          <li key={index}>
            <strong dir="ltr">{medication.name}</strong>
            <span>
              {[medication.dosage, medication.frequency, durationPhrase(medication.duration)]
                .filter(Boolean)
                .join(" — ")}
            </span>
          </li>
        ))}
      </ol>
      {visit.followUpDate && (
        <p className="dr-rx-follow">ميعاد المتابعة: {dateLabel(visit.followUpDate)}</p>
      )}
      <footer className="dr-rx-foot">
        <span>توقيع الطبيب</span>
        <span>
          {settings.clinicName}
          {settings.phone && ` · ${settings.phone}`}
        </span>
      </footer>
    </article>
  );
}

function PrintedVisit({
  visit,
  patient,
  settings,
}: {
  visit: Visit;
  patient: Patient;
  settings: ClinicSettings;
}) {
  const vitals = [
    ["ضغط الدم", visit.vitals.bloodPressure, "mmHg"],
    ["النبض", visit.vitals.pulse, "نبضة/د"],
    ["الحرارة", visit.vitals.temperature, "°C"],
    ["الوزن", visit.vitals.weight, "kg"],
    ["الطول", visit.vitals.height, "cm"],
  ].filter(([, value]) => value);
  return (
    <article className="dr-print-only dr-printed-visit">
      <div className="dr-prescription-heading">
        <h1>{settings.clinicName}</h1>
        <h2>{settings.doctorName}</h2>
        <p>
          {settings.specialty}
          {settings.phone && ` · ${settings.phone}`}
        </p>
        {settings.address && <p>{settings.address}</p>}
      </div>
      <div className="dr-print-patient">
        <strong>{patient.name}</strong>
        <span>{patient.fileNumber}</span>
        <span>{dateLabel(visit.date)}</span>
        <span>{visit.status === "draft" ? "مسودة زيارة" : "زيارة مكتملة"}</span>
      </div>
      {patient.allergies && (
        <section>
          <h3>الحساسيات المسجّلة</h3>
          <p>{patient.allergies}</p>
        </section>
      )}
      {[
        ["سبب الزيارة", visit.chiefComplaint],
        ["الفحص السريري", visit.examination],
        ["التشخيص", visit.diagnosis],
        ["خطة العلاج والتعليمات", visit.plan],
        ["ملاحظات", visit.notes],
      ]
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <section key={label}>
            <h3>{label}</h3>
            <p>{value}</p>
          </section>
        ))}
      {vitals.length > 0 && (
        <section>
          <h3>العلامات الحيوية</h3>
          <p>
            {vitals
              .map(([label, value, unit]) => `${label}: ${value} ${unit}`)
              .join(" · ")}
          </p>
        </section>
      )}
      {visit.medications.length > 0 && (
        <section>
          <h3>الأدوية المسجّلة</h3>
          <table>
            <thead>
              <tr>
                <th>الدواء</th>
                <th>الجرعة</th>
                <th>التكرار</th>
                <th>المدة</th>
              </tr>
            </thead>
            <tbody>
              {visit.medications.map((medication, i) => (
                <tr key={i}>
                  <td>{medication.name}</td>
                  <td>{medication.dosage || "—"}</td>
                  <td>{medication.frequency || "—"}</td>
                  <td>{medication.duration || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {visit.followUpDate && (
        <section>
          <h3>موعد المتابعة المقترح</h3>
          <p>{dateLabel(visit.followUpDate)}</p>
        </section>
      )}
      <p className="dr-print-signature">توقيع الطبيب: __________________</p>
    </article>
  );
}

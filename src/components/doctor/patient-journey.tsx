"use client";

import { useDeferredValue, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  Clock3,
  FileText,
  FolderHeart,
  History,
  Pill,
  Search,
  Stethoscope,
} from "lucide-react";
import {
  appointmentTypes,
  dateLabel,
  normalizeSearch,
  numberLabel,
  type Appointment,
  type Attachment,
  type Patient,
  type Visit,
} from "@/lib/clinic/types";
import { useClinic } from "./context";
import { ClinicLink as Link } from "./navigation";
import { Modal } from "./ui";
import "./patient-journey.css";

function visitOrder(a: Visit, b: Visit) {
  return (
    b.date.localeCompare(a.date) ||
    b.createdAt.localeCompare(a.createdAt) ||
    b.id.localeCompare(a.id)
  );
}
function visitType(visit: Visit, appointments: Map<string, Appointment>) {
  const appointment = appointments.get(visit.appointmentId);
  return appointment ? appointmentTypes[appointment.type] : "زيارة مباشرة";
}

export function PatientJourney({
  patient,
  beforeDate,
  currentVisit,
  variant = "summary",
  heading = "التاريخ الطبي",
}: {
  patient: Patient;
  beforeDate?: string;
  currentVisit?: Visit;
  variant?: "summary" | "timeline";
  heading?: string;
}) {
  const { state, apiBase } = useClinic();
  const [selectedId, setSelectedId] = useState("");
  const [open, setOpen] = useState(false);
  const [detailId, setDetailId] = useState("");
  const visits = useMemo(
    () =>
      (state?.visits || [])
        .filter((visit) => {
          if (visit.patientId !== patient.id || visit.id === currentVisit?.id)
            return false;
          if (beforeDate && visit.date > beforeDate) return false;
          if (
            currentVisit &&
            visit.date === (beforeDate || currentVisit.date) &&
            visit.createdAt >= currentVisit.createdAt
          )
            return false;
          return true;
        })
        .sort(visitOrder),
    [
      state?.visits,
      patient.id,
      beforeDate,
      currentVisit?.id,
      currentVisit?.date,
      currentVisit?.createdAt,
    ],
  );
  const completed = useMemo(
    () => visits.filter((visit) => visit.status === "completed"),
    [visits],
  );
  const appointments = useMemo(
    () =>
      new Map(
        (state?.appointments || [])
          .filter((item) => item.patientId === patient.id)
          .map((item) => [item.id, item]),
      ),
    [state?.appointments, patient.id],
  );
  const attachments = useMemo(() => {
    const result = new Map<string, Attachment[]>();
    for (const file of state?.attachments || []) {
      if (file.patientId !== patient.id || file.archived || !file.visitId)
        continue;
      const group = result.get(file.visitId) || [];
      group.push(file);
      result.set(file.visitId, group);
    }
    return result;
  }, [state?.attachments, patient.id]);
  const selected =
    completed.find((visit) => visit.id === selectedId) || completed[0];
  const draftCount = visits.length - completed.length;
  function showHistory(id = "") {
    setDetailId(id);
    setOpen(true);
  }
  const fullHistory = (
    <HistoryList
      visits={visits}
      appointments={appointments}
      attachments={attachments}
      apiBase={apiBase}
      initialOpenId={detailId}
    />
  );

  if (variant === "timeline")
    return <div className="dr-patient-history-full">{fullHistory}</div>;
  return (
    <section
      className="dr-card dr-patient-journey dr-no-print"
      aria-label="ملخص تاريخ المريض"
      onChange={(event) => event.stopPropagation()}
    >
      <header className="dr-journey-heading">
        <span className="dr-journey-symbol" aria-hidden="true">
          <History size={26} />
        </span>
        <div>
          <h2>{heading}</h2>
          <p>{patient.name}</p>
        </div>
        <span className="dr-journey-count">
          الزيارات المكتملة: {numberLabel(completed.length)}
        </span>
      </header>
      <div className="dr-journey-flags">
        <div className={patient.allergies ? "has-allergy" : ""}>
          <AlertCircle size={18} />
          <span>
            <strong>الحساسيات المسجّلة</strong>
            <p>{patient.allergies || "لم تُسجّل معلومات عن الحساسيات."}</p>
          </span>
        </div>
        <div>
          <FolderHeart size={18} />
          <span>
            <strong>التاريخ المرضي والأمراض المزمنة</strong>
            <p>{patient.conditions || "لم تُسجّل معلومات في الملف."}</p>
          </span>
        </div>
      </div>
      {selected ? (
        <>
          <div className="dr-journey-stops" aria-label="اختر زيارة سابقة">
            {completed.slice(0, 3).map((visit) => (
              <button
                type="button"
                key={visit.id}
                aria-pressed={visit.id === selected.id}
                onClick={() => setSelectedId(visit.id)}
              >
                <CalendarDays size={15} />
                <span>
                  <b>{dateLabel(visit.date)}</b>
                  <small>{visitType(visit, appointments)}</small>
                </span>
              </button>
            ))}
          </div>
          <article
            className="dr-journey-preview"
            aria-label="ملخص الزيارة السابقة"
            key={selected.id}
          >
            <div className="dr-journey-preview-heading">
              <span>
                {selected.id === completed[0].id
                  ? "آخر زيارة مكتملة"
                  : "من سجل المريض"}
              </span>
              <time dateTime={selected.date}>{dateLabel(selected.date)}</time>
            </div>
            <div className="dr-journey-preview-grid">
              <div className="dr-journey-diagnosis">
                <span>
                  <Stethoscope size={17} />
                  التشخيص المسجّل
                </span>
                <h3>{selected.diagnosis || "لم يُسجّل تشخيص."}</h3>
                <p>{selected.chiefComplaint || "لم يُسجّل سبب الزيارة."}</p>
                {selected.followUpDate && (
                  <small>
                    <Clock3 size={14} />
                    تاريخ المتابعة المسجّل: {dateLabel(selected.followUpDate)}
                  </small>
                )}
              </div>
              <div className="dr-journey-prescription">
                <span>
                  <Pill size={17} />
                  أدوية وُصفت في الزيارة
                </span>
                {selected.medications.length ? (
                  <ul>
                    {selected.medications
                      .slice(0, 3)
                      .map((medication, index) => (
                        <li key={index}>
                          <strong dir="auto">{medication.name}</strong>
                          <small dir="auto">
                            {[
                              medication.dosage,
                              medication.frequency,
                              medication.duration,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "لم تُسجّل تفاصيل الجرعة."}
                          </small>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p>لم تُسجّل أدوية في هذه الزيارة.</p>
                )}
                {selected.medications.length > 3 && (
                  <small>
                    و{numberLabel(selected.medications.length - 3)} أدوية أخرى
                    في تفاصيل الزيارة.
                  </small>
                )}
              </div>
            </div>
            <button
              type="button"
              className="dr-journey-detail"
              onClick={() => showHistory(selected.id)}
            >
              <FileText size={16} />
              تفاصيل هذه الزيارة والوصفة
            </button>
          </article>
        </>
      ) : (
        <div className="dr-journey-empty">
          <span>
            <Stethoscope size={24} />
          </span>
          <div>
            <h3>لا توجد زيارات مكتملة سابقة</h3>
            {draftCount > 0 && <p>تقدر تراجع المسودات في السجل الكامل.</p>}
          </div>
        </div>
      )}
      {visits.length > 0 && (
        <footer className="dr-journey-footer">
          {draftCount > 0 && <span>المسودات: {numberLabel(draftCount)}</span>}
          <button type="button" onClick={() => showHistory()}>
            <History size={16} />
            عرض السجل الكامل
          </button>
        </footer>
      )}
      {open &&
        createPortal(
          <Modal
            title={`التاريخ الطبي — ${patient.name}`}
            onClose={() => setOpen(false)}
            wide
          >
            <div className="dr-journey-modal-content">{fullHistory}</div>
          </Modal>,
          document.body,
        )}
    </section>
  );
}

function HistoryList({
  visits,
  appointments,
  attachments,
  apiBase,
  initialOpenId,
}: {
  visits: Visit[];
  appointments: Map<string, Appointment>;
  attachments: Map<string, Attachment[]>;
  apiBase: string;
  initialOpenId: string;
}) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<"completed" | "draft" | "all">(
    "completed",
  );
  const [limit, setLimit] = useState(6);
  const indexed = useMemo(
    () =>
      visits.map((visit) => ({
        visit,
        text: normalizeSearch(
          [
            visit.diagnosis,
            visit.chiefComplaint,
            visit.plan,
            ...visit.medications.map((medication) => medication.name),
            visit.date,
          ].join(" "),
        ),
      })),
    [visits],
  );
  const filtered = useMemo(
    () =>
      indexed
        .filter(
          ({ visit, text }) =>
            (filter === "all" || visit.status === filter) &&
            normalizeSearch(deferredQuery)
              .trim()
              .split(/\s+/)
              .every((term) => text.includes(term)),
        )
        .map((item) => item.visit),
    [indexed, deferredQuery, filter],
  );
  const completedCount = visits.filter(
    (visit) => visit.status === "completed",
  ).length;
  return (
    <div className="dr-history-browser">
      <div className="dr-history-tools">
        <label className="dr-history-search">
          <Search size={17} />
          <input
            aria-label="ابحث في تاريخ المريض"
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(6);
            }}
            placeholder="ابحث بالتشخيص أو الدواء أو سبب الزيارة…"
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
        </label>
        <div
          className="dr-history-filters"
          aria-label="حالة الزيارات في التاريخ الطبي"
        >
          {(
            [
              ["completed", "المكتملة", completedCount],
              ["draft", "المسودات", visits.length - completedCount],
              ["all", "الكل", visits.length],
            ] as const
          ).map(([value, label, count]) => (
            <button
              type="button"
              key={value}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setLimit(6);
              }}
            >
              {label}
              <span>{numberLabel(count)}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="dr-history-results" role="status">
        {numberLabel(filtered.length)} زيارات مطابقة · من الأحدث إلى الأقدم
      </p>
      <div className="dr-history-timeline">
        {filtered.slice(0, limit).map((visit) => (
          <HistoryEntry
            key={visit.id}
            visit={visit}
            type={visitType(visit, appointments)}
            files={attachments.get(visit.id) || []}
            apiBase={apiBase}
            initiallyExpanded={visit.id === initialOpenId}
          />
        ))}
      </div>
      {!filtered.length && (
        <p className="dr-history-no-results">
          {query
            ? "لا توجد زيارات مطابقة لهذا البحث."
            : filter === "draft"
              ? "لا توجد مسودات مسجّلة."
              : "لا توجد زيارات مكتملة مسجّلة. يمكنك مراجعة المسودات إن وُجدت."}
        </p>
      )}
      {filtered.length > limit && (
        <button
          type="button"
          className="dr-history-load-more"
          onClick={() => setLimit((value) => value + 6)}
        >
          <ChevronDown size={17} />
          عرض زيارات أقدم
          <span>{numberLabel(filtered.length - limit)} متبقية</span>
        </button>
      )}
    </div>
  );
}

function HistoryEntry({
  visit,
  type,
  files,
  apiBase,
  initiallyExpanded,
}: {
  visit: Visit;
  type: string;
  files: Attachment[];
  apiBase: string;
  initiallyExpanded: boolean;
}) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const detailsId = useId();
  const vitals = [
    ["ضغط الدم", visit.vitals.bloodPressure, "mmHg"],
    ["النبض", visit.vitals.pulse, "نبضة/د"],
    ["الحرارة", visit.vitals.temperature, "°C"],
    ["الوزن", visit.vitals.weight, "kg"],
    ["الطول", visit.vitals.height, "cm"],
  ].filter(([, value]) => value);
  return (
    <article
      className={`dr-history-entry ${visit.status === "draft" ? "is-draft" : ""}`}
    >
      <span className="dr-history-pin" aria-hidden="true">
        {visit.status === "draft" ? (
          <FileText size={17} />
        ) : (
          <CheckCheck size={17} />
        )}
      </span>
      <header>
        <time dateTime={visit.date}>
          <CalendarDays size={14} />
          {dateLabel(visit.date)}
        </time>
        <span className="dr-history-type">{type}</span>
        <span className={`dr-history-status dr-history-${visit.status}`}>
          {visit.status === "draft" ? "مسودة غير مكتملة" : "زيارة مكتملة"}
        </span>
      </header>
      <h3>{visit.diagnosis || "لم يُسجّل تشخيص"}</h3>
      <p className="dr-history-complaint">
        {visit.chiefComplaint || "لم يُسجّل سبب الزيارة."}
      </p>
      {!expanded && visit.medications.length > 0 && (
        <div className="dr-history-drugs" aria-label="أدوية وُصفت في الزيارة">
          <Pill size={15} />
          {visit.medications.slice(0, 3).map((medication, index) => (
            <span key={index} dir="auto">
              {medication.name}
            </span>
          ))}
          {visit.medications.length > 3 && (
            <small>+{numberLabel(visit.medications.length - 3)}</small>
          )}
        </div>
      )}
      <button
        type="button"
        className="dr-history-expand"
        aria-expanded={expanded}
        aria-controls={detailsId}
        onClick={() => setExpanded((value) => !value)}
      >
        {expanded ? "إخفاء التفاصيل" : "تفاصيل الزيارة والوصفة"}
        <ChevronDown size={16} />
      </button>
      {expanded && (
        <div className="dr-history-details" id={detailsId}>
          {visit.status === "draft" && (
            <p className="dr-history-draft-note">
              هذه مسودة غير مكتملة، وتُعرض كما حُفظت.
            </p>
          )}
          {[
            ["الفحص السريري", visit.examination],
            ["خطة العلاج والتعليمات", visit.plan],
            ["ملاحظات الزيارة", visit.notes],
          ]
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div className="dr-history-text" key={label}>
                <h4>{label}</h4>
                <p>{value}</p>
              </div>
            ))}
          {vitals.length > 0 && (
            <div
              className="dr-history-vitals"
              aria-label="قياسات الزيارة المسجلة"
            >
              {vitals.map(([label, value, unit]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>
                    <bdi>{value}</bdi> <small>{unit}</small>
                  </strong>
                </div>
              ))}
            </div>
          )}
          <div className="dr-history-prescription">
            <h4>
              <Pill size={16} />
              الوصفة المسجّلة في هذه الزيارة
            </h4>
            {visit.medications.length ? (
              <ul>
                {visit.medications.map((medication, index) => (
                  <li key={index}>
                    <strong dir="auto">{medication.name}</strong>
                    <div>
                      {[
                        ["الجرعة", medication.dosage],
                        ["التكرار", medication.frequency],
                        ["المدة", medication.duration],
                      ].map(([label, value]) => (
                        <span key={label}>
                          <small>{label}</small>
                          <b dir="auto">{value || "غير مسجّلة"}</b>
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p>لم تُسجّل أدوية في هذه الزيارة.</p>
            )}
          </div>
          {visit.followUpDate && (
            <p className="dr-history-followup">
              <Clock3 size={16} />
              تاريخ المتابعة المسجّل: {dateLabel(visit.followUpDate)}
            </p>
          )}
          {files.length > 0 && (
            <div className="dr-history-attachments">
              <h4>
                <FileText size={16} />
                مرفقات هذه الزيارة
              </h4>
              {files.map((file) => (
                <a
                  key={file.id}
                  href={`${apiBase}/files/${file.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText size={15} />
                  <span>{file.name}</span>
                </a>
              ))}
            </div>
          )}
          <Link
            href={`/dashboard/visits/${visit.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="dr-history-original"
          >
            فتح الزيارة في تبويب جديد
          </Link>
        </div>
      )}
    </article>
  );
}

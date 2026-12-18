"use client";

import { useState } from "react";
import { useClinicRouter as useRouter } from "./navigation";
import { CalendarDays, Save, UploadCloud, UserRound, Plus } from "lucide-react";
import {
  appointmentTypes,
  appointmentStatuses,
  fileCategories,
  type Patient,
  type Appointment,
} from "@/lib/clinic/types";
import { useClinic } from "./context";
import { Button, ErrorNote, Field, Modal, PatientPicker } from "./ui";
import { CatalogText } from "./catalog-picker";
import { normalizePatientQuery } from "@/lib/clinic/patient-search";

export function PatientForm({
  patient,
  initial,
  onCreated,
  onClose,
}: {
  patient?: Patient;
  initial?: Partial<Pick<Patient, "name" | "phone">>;
  onCreated?: (patient: Patient) => void;
  onClose: () => void;
}) {
  const { action, notify, today, medical, state } = useClinic();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      title={patient ? "تعديل بيانات المريض" : "ملف مريض جديد"}
      description="بيانات واضحة من البداية، ورعاية متصلة في كل زيارة."
      onClose={() => {
        if (!busy) onClose();
      }}
      wide
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const fields = Object.fromEntries(new FormData(event.currentTarget));
          try {
            const result = await action(
              patient ? "patient.update" : "patient.create",
              {
                ...fields,
                id: patient?.id,
                expectedUpdatedAt: patient?.updatedAt,
              },
            );
            notify(patient ? "تم تحديث بيانات المريض" : "تم إنشاء ملف المريض");
            onClose();
            if (!patient) {
              const created = result.patients[result.patients.length - 1];
              if (onCreated) onCreated(created);
              else router.push(`/dashboard/patients/${created.id}`);
            }
          } catch (problem) {
            setError(
              problem instanceof Error ? problem.message : "تعذّر الحفظ.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dr-modal-content">
          <div className="dr-form-section-label">
            <UserRound size={17} />
            البيانات الأساسية
          </div>
          <div className="dr-form-grid">
            <Field label="الاسم الكامل" required wide>
              <input
                name="name"
                required
                maxLength={120}
                defaultValue={patient?.name ?? initial?.name}
                placeholder="اسم المريض ثلاثيًا"
                autoFocus
              />
            </Field>
            <Field label="رقم الهاتف" required>
              <input
                name="phone"
                type="tel"
                dir="ltr"
                required
                maxLength={30}
                defaultValue={patient?.phone ?? initial?.phone}
                placeholder="010xxxxxxxx"
              />
            </Field>
            <Field label="تاريخ الميلاد">
              <input
                name="dateOfBirth"
                type="date"
                max={today}
                min="1900-01-01"
                defaultValue={patient?.dateOfBirth}
              />
            </Field>
            <Field label="النوع" required>
              <select name="gender" defaultValue={patient?.gender || (state?.settings.template === "obgyn" ? "female" : "male")}>
                <option value="male">ذكر</option>
                <option value="female">أنثى</option>
              </select>
            </Field>
            {medical && <Field label="فصيلة الدم">
              <select name="bloodType" defaultValue={patient?.bloodType || ""}>
                <option value="">غير محددة</option>
                {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map(
                  (type) => (
                    <option key={type}>{type}</option>
                  ),
                )}
              </select>
            </Field>}
            <Field label="البريد الإلكتروني">
              <input
                name="email"
                type="email"
                dir="ltr"
                maxLength={180}
                defaultValue={patient?.email}
                placeholder="اختياري"
              />
            </Field>
            <Field label="جهة اتصال للطوارئ">
              <input
                name="emergencyContact"
                maxLength={300}
                defaultValue={patient?.emergencyContact}
                placeholder="الاسم ورقم الهاتف"
              />
            </Field>
            <Field label="العنوان" wide>
              <input
                name="address"
                maxLength={500}
                defaultValue={patient?.address}
                placeholder="المدينة والعنوان"
              />
            </Field>
          </div>
          {medical && <><div className="dr-form-section-label">
            <Plus size={17} />
            معلومات طبية مهمة
          </div>
          <div className="dr-form-grid">
            <Field label="الحساسيات">
              <CatalogText
                category="allergies"
                label="الحساسيات"
                name="allergies"
                rows={2}
                maxLength={2500}
                defaultValue={patient?.allergies}
                placeholder="أدوية أو أطعمة أو حساسيات أخرى"
              />
            </Field>
            <Field label="أمراض مزمنة وتاريخ مرضي">
              <CatalogText
                category="conditions"
                label="أمراض مزمنة وتاريخ مرضي"
                name="conditions"
                rows={2}
                maxLength={2500}
                defaultValue={patient?.conditions}
                placeholder="معلومات تساعد في المتابعة"
              />
            </Field>
            <Field label="ملاحظات إضافية" wide>
              <textarea
                name="notes"
                rows={2}
                maxLength={5000}
                defaultValue={patient?.notes}
              />
            </Field>
          </div></>}
          <ErrorNote message={error} />
        </div>
        <div className="dr-modal-footer">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" busy={busy}>
            <Save size={17} />
            {patient ? "حفظ التعديلات" : "إنشاء ملف المريض"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AppointmentForm({
  appointment,
  patientId = "",
  date,
  onClose,
}: {
  appointment?: Appointment;
  patientId?: string;
  date?: string;
  onClose: () => void;
}) {
  const { state, today, action, notify } = useClinic();
  const [selected, setSelected] = useState(appointment?.patientId || patientId);
  const [newPatient, setNewPatient] = useState<Partial<
    Pick<Patient, "name" | "phone">
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!state) return null;
  return (
    <>
      <Modal
        title={appointment ? "تعديل الموعد" : "حجز موعد جديد"}
        description="اختر المريض والوقت المناسب، ووصال يرتّب الباقي."
        onClose={() => {
          if (!busy) onClose();
        }}
      >
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            const fields = Object.fromEntries(
              new FormData(event.currentTarget),
            );
            try {
              await action(
                appointment ? "appointment.update" : "appointment.create",
                {
                  ...fields,
                  patientId: selected,
                  duration: Number(fields.duration),
                  id: appointment?.id,
                  expectedUpdatedAt: appointment?.updatedAt,
                },
              );
              notify(appointment ? "تم تعديل الموعد" : "تم حجز الموعد");
              onClose();
            } catch (problem) {
              setError(
                problem instanceof Error ? problem.message : "تعذّر الحفظ.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="dr-modal-content">
            <div className="dr-form-grid">
              <Field label="المريض" required wide>
                <PatientPicker
                  patients={state.patients}
                  value={selected}
                  onChange={setSelected}
                  onCreate={(query) => {
                    const normalized = normalizePatientQuery(query);
                    const isPhone = /^[+\d\s()-]{7,30}$/.test(normalized);
                    setNewPatient(
                      isPhone
                        ? { phone: normalized }
                        : {
                            name: /\d|[٠-٩۰-۹]/.test(query) ? "" : query,
                          },
                    );
                  }}
                />
              </Field>
              <Field label="تاريخ الموعد" required>
                <input
                  type="date"
                  name="date"
                  required
                  defaultValue={appointment?.date || date || today}
                />
              </Field>
              <Field label="وقت الموعد" required>
                <input
                  type="time"
                  name="time"
                  required
                  defaultValue={appointment?.time || state.settings.dayStart}
                />
              </Field>
              <Field label="مدة الموعد">
                <select
                  name="duration"
                  defaultValue={
                    appointment?.duration || state.settings.slotDuration
                  }
                >
                  {[
                    ...new Set([
                      15,
                      20,
                      30,
                      45,
                      60,
                      state.settings.slotDuration,
                      appointment?.duration || 30,
                    ]),
                  ]
                    .sort((a, b) => a - b)
                    .map((value) => (
                      <option key={value} value={value}>
                        {value} دقيقة
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="نوع الزيارة">
                <select
                  name="type"
                  defaultValue={appointment?.type || "initial"}
                >
                  {Object.entries(appointmentTypes).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="حالة الموعد" wide>
                <select
                  name="status"
                  defaultValue={appointment?.status || "scheduled"}
                >
                  {Object.entries(appointmentStatuses)
                    .filter(
                      ([value]) =>
                        !["completed", "in_progress"].includes(value) ||
                        value === appointment?.status,
                    )
                    .map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="ملاحظات الحجز" wide>
                <textarea
                  rows={3}
                  name="notes"
                  maxLength={2500}
                  defaultValue={appointment?.notes}
                  placeholder="أي تفاصيل يحتاجها فريق العيادة"
                />
              </Field>
            </div>
            <div className="dr-form-hint">
              <CalendarDays size={16} />
              ساعات العمل: {state.settings.dayStart}–{state.settings.dayEnd}.
              يتم فحص تداخل المواعيد عند الحفظ.
            </div>
            <ErrorNote message={error} />
          </div>
          <div className="dr-modal-footer">
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              إلغاء
            </Button>
            <Button type="submit" busy={busy}>
              <CalendarDays size={17} />
              {appointment ? "حفظ التعديلات" : "تأكيد الموعد"}
            </Button>
          </div>
        </form>
      </Modal>
      {newPatient && (
        <PatientForm
          initial={newPatient}
          onCreated={(patient) => setSelected(patient.id)}
          onClose={() => setNewPatient(null)}
        />
      )}
    </>
  );
}

export function UploadForm({
  patientId = "",
  visitId = "",
  onClose,
}: {
  patientId?: string;
  visitId?: string;
  onClose: () => void;
}) {
  const { state, upload, notify } = useClinic();
  const [selected, setSelected] = useState(patientId);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!state) return null;
  return (
    <Modal
      title="إضافة مرفق طبي"
      description="تحاليل، أشعة، وتقارير مرتبطة بالمريض الصحيح."
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          if (!file) {
            setError("اختر ملفًا لرفعه.");
            return;
          }
          if (file.size > 10 * 1024 * 1024) {
            setError("حجم الملف يتجاوز 10 ميجابايت.");
            return;
          }
          setBusy(true);
          const form = new FormData(event.currentTarget);
          form.set("patientId", selected);
          form.set("visitId", visitId);
          form.set("file", file);
          try {
            await upload(form);
            notify("تم حفظ المرفق على الجهاز وإضافته للملف الطبي");
            onClose();
          } catch (problem) {
            setError(
              problem instanceof Error ? problem.message : "تعذّر رفع الملف.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dr-modal-content">
          <div className="dr-form-grid">
            <Field label="المريض" required wide>
              <PatientPicker
                patients={state.patients}
                value={selected}
                onChange={setSelected}
              />
            </Field>
            <Field label="نوع المستند" wide>
              <select name="category">
                {Object.entries(fileCategories).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <label className="dr-upload-zone">
            <UploadCloud size={32} strokeWidth={1.5} />
            <strong>{file?.name || "اختر الملف من جهازك"}</strong>
            <span>PDF، JPG، PNG، WebP أو TXT · حتى 10 ميجابايت</span>
            <input
              aria-label="الملف الطبي"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.txt"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
          </label>
          <Field label="ملاحظات عن المرفق">
            <textarea name="notes" rows={2} maxLength={2000} />
          </Field>
          <ErrorNote message={error} />
        </div>
        <div className="dr-modal-footer">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" busy={busy}>
            <UploadCloud size={17} />
            حفظ المرفق
          </Button>
        </div>
      </form>
    </Modal>
  );
}

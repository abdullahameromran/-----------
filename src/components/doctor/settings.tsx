"use client";

import { useState } from "react";
import {
  Save,
  Stethoscope,
  HardDrive,
  Download,
  ShieldCheck,
  Clock3,
  FolderOpen,
  CheckCheck,
  Wallet,
} from "lucide-react";
import { appointmentTypes, dateLabel, numberLabel, weekDayNames, type AppointmentType } from "@/lib/clinic/types";
import { NetworkSection, TeamSection } from "./team";
import { useClinic } from "./context";
import { Avatar, Button, ErrorNote, Field, PageHeading } from "./ui";
import { CatalogImport } from "./catalog-import";

export function SettingsPage() {
  const { state, action, notify, apiBase, instanceId, offlineClient } =
    useClinic();
  const [days, setDays] = useState(state?.settings.workingDays || []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  if (!state) return null;
  const settings = state.settings;
  async function backup() {
    setBackupBusy(true);
    setError("");
    try {
      const response = await fetch(`${apiBase}/backup`, { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `wisal-backup-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify("تم تنزيل نسخة البيانات والمرفقات");
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "تعذّر تصدير النسخة الاحتياطية.",
      );
    } finally {
      setBackupBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="وصال على طريقتك"
        title="الإعدادات"
        description="بيانات الطبيب، ساعات العيادة، وإدارة النسخة المحلية."
      />
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const values = Object.fromEntries(new FormData(event.currentTarget));
          try {
            await action("settings.update", {
              ...values,
              fees: Object.fromEntries(
                (Object.keys(appointmentTypes) as AppointmentType[]).map((key) => [key, Number(values[`fee_${key}`] || 0)]),
              ),
              slotDuration: Number(values.slotDuration),
              workingDays: days,
              expectedUpdatedAt: settings.updatedAt,
            });
            notify("تم حفظ إعدادات الطبيب والعيادة");
          } catch (problem) {
            setError(
              problem instanceof Error ? problem.message : "تعذّر الحفظ.",
            );
          } finally {
            setBusy(false);
          }
        }}
        className="dr-settings-layout"
      >
        <div>
          <section className="dr-card dr-editor-section">
            <div className="dr-card-heading">
              <h2>
                <Stethoscope size={19} />
                الطبيب والعيادة
              </h2>
            </div>
            <div className="dr-settings-profile">
              <Avatar name={settings.doctorName} size="large" />
              <div>
                <strong>{settings.doctorName}</strong>
                <p>{settings.specialty}</p>
                <span>حساب الطبيب المحلي</span>
              </div>
            </div>
            <div className="dr-form-grid">
              <Field label="اسم الطبيب" required>
                <input
                  name="doctorName"
                  required
                  maxLength={120}
                  defaultValue={settings.doctorName}
                />
              </Field>
              <Field label="التخصص" required>
                <input
                  name="specialty"
                  required
                  maxLength={120}
                  defaultValue={settings.specialty}
                />
              </Field>
              <Field label="اسم العيادة" required wide>
                <input
                  name="clinicName"
                  required
                  maxLength={160}
                  defaultValue={settings.clinicName}
                />
              </Field>
              <Field label="رقم هاتف العيادة">
                <input
                  name="phone"
                  type="tel"
                  maxLength={30}
                  defaultValue={settings.phone}
                  dir="ltr"
                />
              </Field>
              <Field label="البريد الإلكتروني">
                <input
                  name="email"
                  type="email"
                  maxLength={180}
                  defaultValue={settings.email}
                  dir="ltr"
                />
              </Field>
              <Field label="العنوان" wide>
                <input
                  name="address"
                  maxLength={500}
                  defaultValue={settings.address}
                />
              </Field>
            </div>
          </section>
          <section className="dr-card dr-editor-section">
            <div className="dr-card-heading">
              <h2>
                <Clock3 size={19} />
                أوقات العمل والمواعيد
              </h2>
            </div>
            <div className="dr-form-grid">
              <Field label="بداية العمل" required>
                <input
                  name="dayStart"
                  type="time"
                  required
                  defaultValue={settings.dayStart}
                />
              </Field>
              <Field label="نهاية العمل" required>
                <input
                  name="dayEnd"
                  type="time"
                  required
                  defaultValue={settings.dayEnd}
                />
              </Field>
              <Field label="مدة الموعد الافتراضية">
                <select
                  name="slotDuration"
                  defaultValue={settings.slotDuration}
                >
                  {[...new Set([15, 20, 30, 45, 60, settings.slotDuration])]
                    .sort((a, b) => a - b)
                    .map((value) => (
                      <option key={value} value={value}>
                        {value} دقيقة
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="المنطقة الزمنية">
                <input readOnly value="القاهرة · Africa/Cairo" dir="ltr" />
              </Field>
              <fieldset className="dr-working-days">
                <legend>أيام العمل</legend>
                {weekDayNames.map((label, index) => (
                  <label key={label}>
                    <input
                      type="checkbox"
                      checked={days.includes(index)}
                      onChange={(event) =>
                        setDays(
                          event.target.checked
                            ? [...days, index]
                            : days.filter((day) => day !== index),
                        )
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </fieldset>
            </div>
            <p className="dr-settings-footnote">
              تغيير ساعات العمل لا ينقل المواعيد السابقة تلقائيًا. تُطبَّق الأوقات
              الجديدة عند إنشاء المواعيد أو تعديلها.
            </p>
          </section>
          <section className="dr-card dr-editor-section">
            <div className="dr-card-heading">
              <h2>
                <Wallet size={19} />
                أسعار الكشف
              </h2>
            </div>
            <div className="dr-form-grid">
              {(Object.keys(appointmentTypes) as AppointmentType[]).map((key) => (
                <Field key={key} label={`${appointmentTypes[key]} (جنيه)`}>
                  <input
                    name={`fee_${key}`}
                    inputMode="numeric"
                    pattern="\d{0,7}"
                    maxLength={7}
                    defaultValue={settings.fees[key] || ""}
                    placeholder="0"
                  />
                </Field>
              ))}
            </div>
            <p className="dr-settings-footnote">
              السعر بيتملى تلقائي لما الاستقبال يضغط «تحصيل» جنب الموعد، ويقدر يعدّله أو يسجّل إعفاء بسبب.
            </p>
          </section>
          <ErrorNote message={error} />
          <div className="dr-settings-save">
            <Button type="submit" busy={busy}>
              <Save size={17} />
              حفظ الإعدادات
            </Button>
          </div>
        </div>
        <aside>
          <section className="dr-card dr-storage-card">
            <span className="dr-stat-symbol dr-blue">
              <HardDrive size={25} />
            </span>
            <h2>كل شيء على جهازك</h2>
            <p>
              هذه النسخة تستخدم ملفات JSON ومجلدات للمرفقات، ولا ترسل بيانات
              العيادة إلى خدمة تخزين سحابية.
            </p>
            <div className="dr-storage-info">
              <span>
                حالة التخزين
                <strong>
                  <CheckCheck size={14} />
                  متصل
                </strong>
              </span>
              <span>
                الملفات النشطة
                <strong>
                  {numberLabel(
                    state.patients.filter((p) => !p.archived).length,
                  )}{" "}
                  مرضى
                </strong>
              </span>
              <span>
                المرفقات
                <strong>
                  {numberLabel(
                    state.attachments.filter((f) => !f.archived).length,
                  )}{" "}
                  ملفات
                </strong>
              </span>
              <span>
                آخر تعديل
                <strong>
                  {dateLabel(state.updatedAt.slice(0, 10), { year: undefined })}
                </strong>
              </span>
            </div>
            <div className="dr-storage-path">
              <FolderOpen size={16} />
              <code dir="ltr">{`instances/${instanceId}/`}</code>
            </div>
          </section>
          <section className="dr-card dr-backup-card">
            <ShieldCheck size={25} />
            <h2>نسخة تقدر ترجع لها</h2>
            <p>
              يحتفظ النظام بآخر ٢٠ معاملة حفظ، مع ملفات التغييرات قبل الكتابة
              وبعدها. نزّل نسخة كاملة تضم البيانات والمرفقات للاحتفاظ بها خارج
              مجلد المشروع.
            </p>
            <Button
              variant="secondary"
              busy={backupBusy}
              onClick={() => void backup()}
            >
              <Download size={17} />
              تنزيل نسخة كاملة
            </Button>
            <small>ملف JSON واحد، والمرفقات مضمّنة فيه.</small>
          </section>
          {offlineClient && <CatalogImport />}
          <div className="dr-local-mode-note">
            مساحة محلية مستقلة لهذه العيادة، بدخول خاص للطبيب وإدارة التفعيل من
            لوحة المالك.
          </div>
        </aside>
      </form>
      <div className="dr-settings-extra">
        <TeamSection />
        <NetworkSection />
      </div>
    </>
  );
}

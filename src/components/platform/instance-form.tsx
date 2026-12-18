"use client";

import { useId, useEffect, useRef, useState } from "react";
import { Building2, KeyRound, LoaderCircle, Save, X } from "lucide-react";
import {
  instanceStatuses,
  planNames,
  type InstanceSummary,
} from "@/lib/platform/types";

export function InstanceForm({
  instance,
  passwordOnly = false,
  onClose,
  onSave,
}: {
  instance?: InstanceSummary;
  passwordOnly?: boolean;
  onClose: () => void;
  onSave: (instances: InstanceSummary[]) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [template, setTemplate] = useState(instance?.template ?? "general");
  const [specialty, setSpecialty] = useState(instance?.specialty ?? "");
  const [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <dialog
      className="am-dialog"
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <header>
        <span className="am-dialog-icon">
          {passwordOnly ? <KeyRound size={22} /> : <Building2 size={22} />}
        </span>
        <div>
          <h2 id={titleId}>
            {passwordOnly
              ? "كلمة مرور الطبيب"
              : instance
                ? "إعدادات النسخة"
                : "عيادة جديدة، مساحة مستقلة"}
          </h2>
          <p>
            {passwordOnly
              ? "تغيير كلمة المرور ينهي جلسات الطبيب السابقة."
              : "البيانات والترخيص وطريقة وصول الطبيب إلى نسخته."}
          </p>
        </div>
        <button
          type="button"
          aria-label="إغلاق النافذة"
          onClick={() => {
            if (!busy) onClose();
          }}
        >
          <X size={21} />
        </button>
      </header>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const values = Object.fromEntries(new FormData(event.currentTarget));
          if (
            instance &&
            values.status &&
            values.status !== instance.status &&
            ["suspended", "archived"].includes(String(values.status)) &&
            !window.confirm(
              "الطبيب لن يقدر يفتح هذه النسخة بعد الحفظ، وبياناته هتفضل محفوظة. تأكيد؟",
            )
          ) {
            setBusy(false);
            return;
          }
          try {
            const response = await fetch(
              instance
                ? `/api/admin/instances/${instance.id}`
                : "/api/admin/instances",
              {
                method: instance ? "PATCH" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  ...values,
                  action: passwordOnly ? "password" : "update",
                  expectedUpdatedAt: instance?.updatedAt,
                }),
              },
            );
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "تعذّر الحفظ.");
            onSave(data.instances);
            onClose();
          } catch (problem) {
            setError(
              problem instanceof Error ? problem.message : "تعذّر الاتصال.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="am-dialog-body">
          {passwordOnly ? (
            <label>
              كلمة المرور الجديدة
              <input
                name="password"
                type="password"
                minLength={8}
                maxLength={160}
                required
                autoComplete="new-password"
                autoFocus
              />
              <small>٨ أحرف على الأقل. لن تظهر كلمة المرور بعد حفظها.</small>
            </label>
          ) : (
            <>
              <div className="am-form-grid">
                {!instance && (
                  <label className="am-field-wide">
                    نوع النسخة
                    <select name="template" value={template} onChange={event => {
                      const next = event.target.value === "obgyn" ? "obgyn" : "general";
                      setTemplate(next);
                      if (next === "obgyn") setSpecialty("نساء وتوليد");
                      else if (specialty === "نساء وتوليد") setSpecialty("");
                    }}>
                      <option value="general">النسخة العامة</option>
                      <option value="obgyn">نساء وتوليد</option>
                    </select>
                    <small>{template === "obgyn"
                      ? "تضيف متابعة الحمل والسونار وتقويم الولادات والدورة والخصوبة إلى أدوات العيادة."
                      : "أدوات العيادة المعتادة لكل التخصصات. اختَر نوع النسخة قبل الإنشاء."}</small>
                  </label>
                )}
                <label>
                  اسم العيادة
                  <input
                    name="name"
                    required
                    maxLength={160}
                    defaultValue={instance?.name}
                    placeholder="عيادة د. أحمد"
                    autoFocus
                  />
                </label>
                <label>
                  رمز النسخة
                  <input
                    name="id"
                    required
                    readOnly={Boolean(instance)}
                    pattern="[a-z0-9][a-z0-9-]{2,39}"
                    minLength={3}
                    maxLength={40}
                    defaultValue={instance?.id}
                    dir="ltr"
                    placeholder="dr-ahmed"
                  />
                  <small>حروف إنجليزية صغيرة وأرقام وشرطة، مثل dr-ahmed.</small>
                </label>
                <label>
                  اسم الطبيب
                  <input
                    name="doctorName"
                    required
                    maxLength={120}
                    defaultValue={instance?.doctorName}
                  />
                </label>
                <label>
                  التخصص
                  <input
                    name="specialty"
                    required
                    maxLength={120}
                    value={specialty}
                    onChange={event => setSpecialty(event.target.value)}
                    placeholder="الباطنة العامة"
                  />
                </label>
                <label>
                  اسم جهة التواصل
                  <input
                    name="contactName"
                    maxLength={120}
                    defaultValue={instance?.contactName}
                  />
                </label>
                <label>
                  رقم الهاتف
                  <input
                    name="phone"
                    type="tel"
                    dir="ltr"
                    maxLength={30}
                    defaultValue={instance?.phone}
                  />
                </label>
                <label className="am-field-wide">
                  البريد الإلكتروني
                  <input
                    name="email"
                    type="email"
                    dir="ltr"
                    maxLength={180}
                    defaultValue={instance?.email}
                  />
                </label>
              </div>
              <div className="am-form-divider">التفعيل والمدة</div>
              <div className="am-form-grid">
                <label>
                  الخطة
                  <select
                    name="plan"
                    defaultValue={instance?.plan || "professional"}
                  >
                    {Object.entries(planNames).map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  حالة النسخة
                  <select
                    name="status"
                    defaultValue={instance?.status || "trial"}
                  >
                    {Object.entries(instanceStatuses)
                      .filter(([value]) => value !== "expired")
                      .map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="am-field-wide">
                  متاحة حتى
                  <input
                    name="expiresOn"
                    type="date"
                    defaultValue={instance?.expiresOn}
                  />
                  <small>
                    اتركه فارغًا لمدة مفتوحة. بعد هذا اليوم يتوقف دخول الطبيب حتى
                    التجديد.
                  </small>
                </label>
                {!instance && (
                  <label className="am-field-wide">
                    كلمة مرور الطبيب
                    <input
                      name="password"
                      type="password"
                      required
                      minLength={8}
                      maxLength={160}
                      autoComplete="new-password"
                    />
                    <small>
                      ٨ أحرف على الأقل، ومستقلة عن كلمة مرور المالك.
                    </small>
                  </label>
                )}
                <label className="am-field-wide">
                  ملاحظات إدارية
                  <textarea
                    name="notes"
                    rows={2}
                    maxLength={2500}
                    defaultValue={instance?.notes}
                    placeholder="تفاصيل الاتفاق أو المتابعة مع العميل"
                  />
                </label>
              </div>
              <div className="am-form-note">
                النسخة الجديدة تبدأ بملفات طبية فارغة. الخطة تصنيف إداري حاليًا؛
                التفعيل والمدة يطبَّقان فعليًا.
              </div>
            </>
          )}
          {error && (
            <div className="am-error" role="alert">
              {error}
            </div>
          )}
        </div>
        <footer>
          <button
            type="button"
            className="am-btn am-btn-secondary"
            disabled={busy}
            onClick={onClose}
          >
            إلغاء
          </button>
          <button
            type="submit"
            className="am-btn am-btn-primary"
            disabled={busy}
          >
            {busy ? (
              <LoaderCircle size={17} className="am-spin" />
            ) : (
              <Save size={17} />
            )}
            {passwordOnly
              ? "حفظ كلمة المرور"
              : instance
                ? "حفظ الإعدادات"
                : "إنشاء النسخة"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowUpRight,
  Building2,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { LicenseImport } from "./license-import";
import { BrandMark, BrandWordmark } from "@/components/brand";

export function AccessScreen({
  mode,
  setup = false,
  clinicId = "",
  clinicName = "",
  doctorName = "",
  blocked = "",
  offlineClient = false,
}: {
  mode: "owner" | "doctor";
  setup?: boolean;
  clinicId?: string;
  clinicName?: string;
  doctorName?: string;
  blocked?: string;
  offlineClient?: boolean;
}) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The clinic login serves both the doctor and the reception desk (their own username).
  const [who, setWho] = useState<"doctor" | "reception">("doctor");
  const reception = mode === "doctor" && who === "reception";
  return (
    <main className="am-access">
      <Link href="/" className="am-access-brand">
        <span className="ws-symbol-holder">
          <BrandMark />
        </span>
        <strong>
          <BrandWordmark /><small>مساحة أهدأ للرعاية</small>
        </strong>
      </Link>
      <div className="am-access-layout">
        <section className="am-access-story">
          <span className="am-access-eyebrow">
            {mode === "owner" ? "مساحة المالك" : "مساحة الطبيب"}
          </span>
          <h1>
            {mode === "owner" ? (
              <>
                كل نسخك.
                <br />
                تحت إدارة واحدة.
              </>
            ) : (
              <>
                عيادتك جاهزة.
                <br />
                خلّينا نبدأ يومك.
              </>
            )}
          </h1>
          <p>
            {mode === "owner"
              ? "أنشئ نسخ العيادات، تابع التفعيل والمدة، وافتح كل مساحة ببياناتها المستقلة."
              : "ملفات المرضى والمواعيد والزيارات، في مساحة مستقلة تخص عيادتك."}
          </p>
          <div className="am-access-benefits">
            <span>
              <Building2 size={20} />
              نسخة مستقلة لكل عيادة
            </span>
            <span>
              <ShieldCheck size={20} />
              فصل مساحة المالك عن الطبيب
            </span>
            <span>
              <Stethoscope size={20} />
              كل التفاصيل في مكانها
            </span>
          </div>
          <div className="am-access-orbit" aria-hidden="true">
            <div />
            <span>
              <ShieldCheck size={65} strokeWidth={1.2} />
            </span>
          </div>
          <small>تشغيل محلي · البيانات محفوظة على هذا الجهاز</small>
        </section>
        <section className="am-access-card">
          <span className="am-access-icon">
            <LockKeyhole size={27} strokeWidth={1.5} />
          </span>
          <span className="am-mini-label">
            {mode === "owner" ? "لوحة إدارة النسخ" : clinicName}
          </span>
          <h2>
            {blocked
              ? "النسخة غير متاحة حاليًا"
              : setup
                ? "جهّز حساب المالك"
                : mode === "owner"
                  ? "أهلًا بعودتك"
                  : reception
                    ? "أهلًا بفريق الاستقبال"
                    : `أهلًا، ${doctorName || "دكتور"}`}
          </h2>
          <p>
            {blocked ||
              (setup
                ? "دي أول مرة. اختار اسمك وكلمة مرور خاصة بإدارة النسخ."
                : reception
                  ? "ادخل باسم المستخدم وكلمة المرور اللي عملهم لك الدكتور."
                  : "أدخل كلمة المرور لفتح مساحتك.")}
          </p>
          {!blocked && mode === "doctor" && (
            <div className="am-role-switch" role="tablist" aria-label="نوع الدخول">
              {(["doctor", "reception"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={who === value}
                  className={who === value ? "is-active" : ""}
                  onClick={() => {
                    setWho(value);
                    setError("");
                  }}
                >
                  {value === "doctor" ? "الطبيب" : "الاستقبال"}
                </button>
              ))}
            </div>
          )}
          {!blocked && (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setError("");
                const data = Object.fromEntries(
                  new FormData(event.currentTarget),
                );
                if (setup && data.password !== data.confirmPassword) {
                  setError("كلمتا المرور غير متطابقتين.");
                  setBusy(false);
                  return;
                }
                try {
                  const response = await fetch(
                    mode === "owner"
                      ? "/api/admin/session"
                      : `/api/clinics/${clinicId}/session`,
                    {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: setup ? "setup" : reception ? "login-reception" : "login",
                        name: data.name,
                        username: data.username,
                        password: data.password,
                      }),
                    },
                  );
                  const result = await response.json();
                  if (!response.ok)
                    throw new Error(result.error || "تعذّر تسجيل الدخول.");
                  router.replace(
                    mode === "owner" ? "/admin" : `/c/${clinicId}/dashboard`,
                  );
                  router.refresh();
                } catch (problem) {
                  setError(
                    problem instanceof Error
                      ? problem.message
                      : "تعذّر الاتصال بالسيرفر.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {setup && (
                <label>
                  اسم المالك
                  <input
                    name="name"
                    required
                    maxLength={120}
                    autoComplete="name"
                    placeholder="اسمك أو اسم الشركة"
                  />
                </label>
              )}
              {reception && (
                <label>
                  اسم المستخدم
                  <input
                    name="username"
                    required
                    maxLength={32}
                    autoComplete="username"
                    dir="ltr"
                    placeholder="reception"
                  />
                </label>
              )}
              <label>
                كلمة المرور
                <div className="am-password-field">
                  <input
                    name="password"
                    required
                    minLength={setup ? 8 : 1}
                    maxLength={160}
                    type={visible ? "text" : "password"}
                    autoComplete={setup ? "new-password" : "current-password"}
                    placeholder={setup ? "٨ أحرف على الأقل" : "كلمة المرور"}
                  />
                  <button
                    type="button"
                    aria-label={
                      visible ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"
                    }
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              {setup && (
                <label>
                  تأكيد كلمة المرور
                  <input
                    name="confirmPassword"
                    required
                    minLength={8}
                    maxLength={160}
                    type="password"
                    autoComplete="new-password"
                  />
                </label>
              )}
              {error && (
                <div className="am-error" role="alert">
                  {error}
                </div>
              )}
              <button
                className="am-btn am-btn-primary"
                type="submit"
                disabled={busy}
              >
                {busy ? (
                  <LoaderCircle size={18} className="am-spin" />
                ) : (
                  <LockKeyhole size={17} />
                )}
                {setup ? "إنشاء حساب المالك" : "تسجيل الدخول"}
              </button>
            </form>
          )}
          {offlineClient && <LicenseImport />}
          <div className="am-access-footer">
            {mode === "owner" ? (
              <Link href="/dashboard">
                مساحة الطبيب
                <ArrowUpRight size={14} />
              </Link>
            ) : offlineClient ? (
              <span>يعمل دون إنترنت</span>
            ) : (
              <Link href="/admin">
                دخول مالك النظام
                <ArrowUpRight size={14} />
              </Link>
            )}
            <span>
              {mode === "owner"
                ? "دخول خاص بإدارة النسخ"
                : `رمز النسخة: ${clinicId}`}
            </span>
          </div>
        </section>
      </div>
    </main>
  );
}

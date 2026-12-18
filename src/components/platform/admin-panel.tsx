"use client";

import { BrandMark, BrandWordmark } from "@/components/brand";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  LayoutDashboard,
  Building2,
  ShieldCheck,
  HardDrive,
  KeyRound,
  LogOut,
  Plus,
  Search,
  RefreshCw,
  ArrowUpRight,
  Settings2,
  Download,
  CalendarDays,
  Clock3,
  CheckCheck,
  MoreHorizontal,
  Menu,
  X,
  FolderTree,
  Copy,
  LoaderCircle,
  UserRound,
  Package,
  FileKey2,
} from "lucide-react";
import {
  addDays,
  cairoToday,
  dateLabel,
  initials,
  normalizeSearch,
  numberLabel,
  timestampLabel,
} from "@/lib/clinic/types";
import {
  instanceStatuses,
  planNames,
  type InstanceSummary,
  type PlatformEvent,
} from "@/lib/platform/types";
import { InstanceForm } from "./instance-form";
import { CatalogPanel } from "./catalog-panel";

const nav = [
  { id: "", label: "نظرة عامة", icon: LayoutDashboard },
  { id: "instances", label: "نسخ العيادات", icon: Building2 },
  { id: "catalogs", label: "القوائم الجاهزة", icon: FolderTree },
  { id: "activity", label: "سجل الإدارة", icon: Activity },
  { id: "storage", label: "التخزين والنسخ", icon: HardDrive },
  { id: "account", label: "حساب المالك", icon: ShieldCheck },
];
export function AdminPanel({
  section,
  ownerName,
}: {
  section: string;
  ownerName: string;
}) {
  const router = useRouter();
  const [instances, setInstances] = useState<InstanceSummary[]>([]);
  const [events, setEvents] = useState<PlatformEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState<{
    instance?: InstanceSummary;
    passwordOnly?: boolean;
  } | null>(null);
  const [toast, setToast] = useState("");
  const [packaging, setPackaging] = useState("");
  const [packageError, setPackageError] = useState<{ id: string; message: string } | null>(null);
  const [today, setToday] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/instances", {
        cache: "no-store",
      });
      if (response.status === 401) {
        router.refresh();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setInstances(data.instances);
      setEvents(data.activity);
      setError("");
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "تعذّر الاتصال بالسيرفر.",
      );
    } finally {
      setLoading(false);
    }
  }, [router]);
  useEffect(() => {
    setToday(cairoToday());
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(timeout);
  }, [toast]);
  const active = instances.filter(
    (item) => ["active", "trial"].includes(item.status) && !item.expired,
  );
  const expiring = instances.filter(
    (item) =>
      item.expiresOn &&
      today &&
      item.expiresOn >= today &&
      item.expiresOn <= addDays(today, 14) &&
      ["active", "trial"].includes(item.status),
  );
  const filtered = instances.filter(
    (item) =>
      normalizeSearch(
        `${item.name} ${item.doctorName} ${item.id} ${item.phone}`,
      ).includes(normalizeSearch(query)) &&
      (filter === "all" ||
        (filter === "expired"
          ? item.expired
          : item.status === filter && !item.expired)),
  );
  const title = nav.find((item) => item.id === section)?.label || "إدارة النسخ";
  function notify(message: string) {
    setToast(message);
  }

  async function downloadPackage(id: string) {
    if (packaging) return;
    setPackaging(id);
    setPackageError(null);
    try {
      const response = await fetch(`/api/admin/instances/${id}/package`, { cache: "no-store" });
      if (response.status === 401) {
        router.refresh();
        return;
      }
      if (!response.ok || !response.headers.get("content-type")?.includes("application/zip")) {
        const problem = await response.json().catch(() => null);
        setPackageError({ id, message: problem?.error || "تعذّر تجهيز الحزمة. حاول مرة أخرى." });
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.download = `wisal-${id}-offline.zip`;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      notify("بدأ تنزيل حزمة التشغيل بملف التفعيل");
    } catch {
      setPackageError({ id, message: "انقطع الاتصال أثناء تنزيل الحزمة. تأكد أن وصال يعمل وحاول مجددًا." });
    } finally {
      setPackaging("");
    }
  }

  function instanceCard(item: InstanceSummary) {
    const enabled = ["active", "trial"].includes(item.status) && !item.expired;
    return (
      <article className="am-instance-card" key={item.id}>
        <div className="am-instance-card-top">
          <span className="am-clinic-avatar">{initials(item.name)}</span>
          <span
            className={`am-status am-status-${item.expired ? "expired" : item.status}`}
          >
            {instanceStatuses[item.expired ? "expired" : item.status]}
          </span>
        </div>
        <span className="am-instance-code" dir="ltr">
          WSL / {item.id}
        </span>
        <h3>{item.name}</h3>
        <p>
          {item.doctorName}
          <span />
          {item.specialty}
        </p>
        <div className="am-instance-metrics">
          <div>
            <strong>{numberLabel(item.patients)}</strong>
            <span>ملف مريض</span>
          </div>
          <div>
            <strong>{numberLabel(item.visits)}</strong>
            <span>زيارة</span>
          </div>
          <div>
            <strong>{numberLabel(item.attachments)}</strong>
            <span>مرفق</span>
          </div>
        </div>
        <div className="am-instance-license">
          <span>
            <CalendarDays size={14} />
            {item.expiresOn
              ? `حتى ${dateLabel(item.expiresOn, { year: undefined })}`
              : "مدة مفتوحة"}
          </span>
          <span>{planNames[item.plan]}</span>
        </div>
        {!item.hasDoctorPassword && (
          <button
            className="am-password-needed"
            onClick={() => setModal({ instance: item, passwordOnly: true })}
          >
            <KeyRound size={14} />
            جهّز كلمة مرور الطبيب
          </button>
        )}
        <div className="am-instance-actions">
          {enabled ? (
            <Link
              className="am-btn am-btn-primary"
              target="_blank"
              href={`/c/${item.id}/dashboard`}
            >
              فتح النسخة
              <ArrowUpRight size={15} />
            </Link>
          ) : (
            <button className="am-btn am-btn-disabled" disabled>
              الدخول متوقف
            </button>
          )}
          <button
            className="am-icon-btn"
            aria-label={`إعدادات ${item.name}`}
            onClick={() => setModal({ instance: item })}
          >
            <Settings2 size={18} />
          </button>
          <button
            className="am-icon-btn"
            aria-label={`كلمة مرور ${item.name}`}
            onClick={() => setModal({ instance: item, passwordOnly: true })}
          >
            <KeyRound size={17} />
          </button>
          <a
            className="am-icon-btn"
            aria-label={`تحميل اختصار ${item.name}`}
            href={`/api/admin/instances/${item.id}/shortcut`}
          >
            <Download size={18} />
          </a>
        </div>
        <div className="am-instance-downloads">
          <button
            type="button"
            onClick={() => void downloadPackage(item.id)}
            disabled={!!packaging}
            aria-busy={packaging === item.id}
          >
            {packaging === item.id ? <LoaderCircle size={15} className="am-spin" /> : <Package size={15} />}
            {packaging === item.id ? "جارٍ التجهيز…" : "حزمة تشغيل"}
          </button>
          <a href={`/api/admin/instances/${item.id}/license`}>
            <FileKey2 size={15} />
            ملف تفعيل
          </a>
        </div>
        {packageError?.id === item.id && (
          <div className="am-error" role="alert">{packageError.message}</div>
        )}
      </article>
    );
  }

  return (
    <div className="am-app">
      {menu && (
        <button
          className="am-menu-backdrop"
          aria-label="إغلاق القائمة"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={`am-sidebar ${menu ? "open" : ""}`}>
        <Link href="/admin" className="am-brand">
          <span className="ws-symbol-holder">
            <BrandMark />
          </span>
          <strong>
            <BrandWordmark inverse /><small>إدارة النسخ</small>
          </strong>
        </Link>
        <div className="am-owner-badge">
          <ShieldCheck size={18} />
          <span>
            مساحة المالك<small>إدارة مستقلة عن العيادات</small>
          </span>
        </div>
        <span className="am-sidebar-caption">لوحة الإدارة</span>
        <nav aria-label="قائمة إدارة النسخ">
          {nav.map((item) => (
            <Link
              key={item.id}
              href={`/admin${item.id ? "/" + item.id : ""}`}
              className={section === item.id ? "active" : ""}
              onClick={() => setMenu(false)}
            >
              <item.icon size={19} strokeWidth={1.6} />
              {item.label}
              {item.id === "instances" && (
                <b>{numberLabel(instances.length)}</b>
              )}
            </Link>
          ))}
        </nav>
        <div className="am-sidebar-bottom">
          <div className="am-sidebar-note">
            <FolderTree size={23} />
            <strong>مساحة لكل عيادة</strong>
            <p>مجلدات منفصلة، وروابط دخول مستقلة، وإدارة من مكان واحد.</p>
          </div>
          <div className="am-owner-card">
            <span>{initials(ownerName)}</span>
            <div>
              <strong>{ownerName}</strong>
              <small>مالك النظام</small>
            </div>
            <button
              aria-label="تسجيل خروج المالك"
              onClick={async () => {
                await fetch("/api/admin/session", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "logout" }),
                });
                router.replace("/admin");
                router.refresh();
              }}
            >
              <LogOut size={18} />
            </button>
          </div>
          <Link href="/">
            الصفحة التعريفية
            <ArrowUpRight size={13} />
          </Link>
        </div>
      </aside>
      <div className="am-workspace">
        <header className="am-topbar">
          <div>
            <button
              className="am-mobile-toggle am-icon-btn"
              aria-label="فتح قائمة إدارة النسخ"
              onClick={() => setMenu(true)}
            >
              <Menu size={23} />
            </button>
            <span>لوحة المالك</span>
            <i />
            {title}
          </div>
          <div>
            <span className="am-local">
              <HardDrive size={12} />
              إدارة محلية
            </span>
            <button
              className="am-icon-btn"
              aria-label="تحديث النسخ"
              onClick={() => void refresh()}
            >
              <RefreshCw size={18} />
            </button>
            <span className="am-top-avatar">{initials(ownerName)}</span>
          </div>
        </header>
        <main className="am-main">
          <div className="am-page-heading">
            <div>
              <span className="am-mini-label">
                {section === "" ? "صورة أوضح لعملك" : "مساحة المالك"}
              </span>
              <h1>{section === "" ? "كل عياداتك، من مكان واحد." : title}</h1>
              <p>
                {section === ""
                  ? "تابع نسخك، افتح مساحات الأطباء، وخلّي كل عميل في مساحته."
                  : section === "instances"
                    ? "أنشئ النسخ واضبط التفعيل والمدة وطريقة الدخول."
                    : section === "catalogs"
                      ? "أدوية واختيارات جاهزة، قابلة للبحث والإضافة والتعديل لكل عيادة."
                      : section === "storage"
                        ? "تخزين منظّم لكل عميل، ونسخة احتياطية تخص كل عيادة."
                        : section === "activity"
                          ? "إنشاء النسخ وتعديلها وتغيير الوصول، بسجل واضح."
                          : "اسمك وكلمة المرور الخاصة بإدارة النسخ."}
              </p>
            </div>
            {["", "instances"].includes(section) && (
              <button
                className="am-btn am-btn-primary"
                onClick={() => setModal({})}
              >
                <Plus size={18} />
                إنشاء نسخة جديدة
              </button>
            )}
          </div>
          {error && (
            <div className="am-error" role="alert">
              {error}
            </div>
          )}
          {loading ? (
            <div className="am-loading">
              <LoaderCircle className="am-spin" size={29} />
              <span>بنجهّز مساحة نسخك…</span>
            </div>
          ) : (
            <>
              {section === "" && (
                <>
                  <div className="am-welcome">
                    <div>
                      <span>
                        <ShieldCheck size={15} />
                        أهلًا، {ownerName}
                      </span>
                      <h2>
                        نسخ مختلفة.
                        <br />
                        ونظام واحد يجمع الإدارة.
                      </h2>
                      <p>كل نسخة لها بياناتها، مواعيدها، ومرفقاتها المستقلة.</p>
                      <button onClick={() => setModal({})}>
                        ابدأ بعيادة جديدة
                        <Plus size={15} />
                      </button>
                    </div>
                    <Image
                      src="/images/stethoscope.webp"
                      alt=""
                      width={440}
                      height={440}
                      sizes="(max-width:600px) 112px, (max-width:1250px) 180px, 220px"
                    />
                    <span className="am-welcome-stamp">
                      <Building2 size={21} />
                      وصال للعيادات<small>مساحة مستقلة لكل رعاية</small>
                    </span>
                  </div>
                  <div className="am-stats">
                    {[
                      {
                        label: "كل النسخ",
                        value: instances.length,
                        icon: Building2,
                        tone: "blue",
                        text: "مساحات مستقلة",
                      },
                      {
                        label: "نسخ مفعّلة",
                        value: active.length,
                        icon: CheckCheck,
                        tone: "teal",
                        text: "متاحة للطبيب الآن",
                      },
                      {
                        label: "تنتهي قريبًا",
                        value: expiring.length,
                        icon: Clock3,
                        tone: "amber",
                        text: "خلال ١٤ يوم",
                      },
                      {
                        label: "نسخ موقوفة",
                        value: instances.length - active.length,
                        icon: ShieldCheck,
                        tone: "violet",
                        text: "البيانات محفوظة",
                      },
                    ].map((item) => (
                      <div key={item.label}>
                        <span className={`am-stat-icon tone-${item.tone}`}>
                          <item.icon size={23} />
                        </span>
                        <span>
                          {item.label}
                          <strong>{numberLabel(item.value)}</strong>
                          <small>{item.text}</small>
                        </span>
                      </div>
                    ))}
                  </div>
                  {expiring.length > 0 && (
                    <div className="am-renewal-note">
                      <Clock3 size={20} />
                      <span>
                        {numberLabel(expiring.length)} نسخ تحتاج مراجعة المدة
                        قريبًا.
                      </span>
                      <Link href="/admin/instances">
                        إدارة التفعيل
                        <ArrowUpRight size={14} />
                      </Link>
                    </div>
                  )}
                  <div className="am-section-heading">
                    <h2>مساحات العيادات</h2>
                    <Link href="/admin/instances">
                      عرض كل النسخ
                      <ArrowUpRight size={14} />
                    </Link>
                  </div>
                  <div className="am-instances-grid">
                    {instances.slice(0, 6).map(instanceCard)}
                    <button
                      className="am-new-card"
                      onClick={() => setModal({})}
                    >
                      <span>
                        <Plus size={28} />
                      </span>
                      <strong>العيادة القادمة تبدأ هنا</strong>
                      <p>أنشئ نسخة ببيانات ودخول مستقلين.</p>
                    </button>
                  </div>
                </>
              )}
              {section === "instances" && (
                <>
                  <div className="am-offline-note">
                    <Package size={24} />
                    <div>
                      <strong>جاهزة للعمل دون إنترنت</strong>
                      <p>
                        نزّل حزمة النسخة وانقلها بفلاشة لجهاز العميل. للتجديد،
                        أرسل ملف التفعيل ليُستورد من شاشة الدخول. تغييراتك هنا
                        تصل للعميل عند نقل الملف، وبيانات مرضاه تظل على جهازه.
                      </p>
                    </div>
                  </div>
                  <div className="am-filterbar">
                    <div>
                      <Search size={18} />
                      <input
                        aria-label="البحث عن نسخة"
                        placeholder="ابحث باسم العيادة أو الطبيب أو رمز النسخة…"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                    </div>
                    <select
                      aria-label="حالة النسخ"
                      value={filter}
                      onChange={(event) => setFilter(event.target.value)}
                    >
                      <option value="all">كل الحالات</option>
                      {Object.entries(instanceStatuses).map(
                        ([value, label]) => (
                          <option value={value} key={value}>
                            {label}
                          </option>
                        ),
                      )}
                    </select>
                    <span>{numberLabel(filtered.length)} نسخ</span>
                  </div>
                  <div className="am-instances-grid">
                    {filtered.map(instanceCard)}
                  </div>
                  {!filtered.length && (
                    <div className="am-empty">
                      <Building2 size={36} />
                      <h2>لا توجد نسخ مطابقة</h2>
                      <p>عدّل البحث أو أنشئ نسخة عيادة جديدة.</p>
                    </div>
                  )}
                </>
              )}
              {section === "activity" && (
                <section className="am-card">
                  <div className="am-card-heading">
                    <h2>سجل الإدارة</h2>
                    <span>{numberLabel(events.length)} عملية حديثة</span>
                  </div>
                  <div className="am-events">
                    {events.map((event) => (
                      <div key={event.id}>
                        <span>
                          <ShieldCheck size={19} />
                        </span>
                        <div>
                          <strong>{event.description}</strong>
                          <small>
                            {event.instanceId
                              ? `نسخة ${event.instanceId}`
                              : "حساب المالك"}
                          </small>
                        </div>
                        <time>{timestampLabel(event.at)}</time>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {section === "storage" && (
                <div className="am-storage-grid">
                  <section className="am-card">
                    <div className="am-card-heading">
                      <h2>
                        <FolderTree size={20} />
                        هيكل التخزين
                      </h2>
                    </div>
                    <div className="am-folder-tree">
                      <span>
                        <HardDrive size={18} />
                        data / local-clinic
                      </span>
                      <div>
                        <strong>system/</strong>
                        <small>حساب المالك، الجلسات، وسجل الإدارة.</small>
                      </div>
                      <div>
                        <strong>instances/</strong>
                        <small>مجلد منفصل لكل نسخة عيادة.</small>
                        <div className="am-tree-nested">
                          <code>instance.json</code>
                          <small>العميل والخطة والتفعيل والمدة</small>
                          <code>settings.json</code>
                          <small>إعدادات العيادة والطبيب</small>
                          <code>patients / &lt;id&gt; / profile.json</code>
                          <small>ملف واحد لكل مريض</small>
                          <code>patients / &lt;id&gt; / visits /</code>
                          <small>ملف مستقل لكل زيارة</small>
                          <code>patients / &lt;id&gt; / attachments /</code>
                          <small>بيانات المرفق وملفه الأصلي</small>
                          <code>appointments / &lt;id&gt;.json</code>
                          <small>المواعيد كلٌ في ملف</small>
                          <code>activity / &lt;date&gt; /</code>
                          <small>أحداث النشاط حسب اليوم</small>
                          <code>indexes /</code>
                          <small>فهارس للوصول إلى السجلات</small>
                          <code>backups /</code>
                          <small>نسخ تغييرات الحفظ والمعاملات</small>
                        </div>
                      </div>
                    </div>
                  </section>
                  <div>
                    <section className="am-card">
                      <div className="am-card-heading">
                        <h2>نسخة احتياطية لكل عميل</h2>
                      </div>
                      <div className="am-backup-list">
                        {instances.map((item) => (
                          <div key={item.id}>
                            <span className="am-small-clinic">
                              <Building2 size={19} />
                            </span>
                            <span>
                              <strong>{item.name}</strong>
                              <small dir="ltr">{item.storagePath}</small>
                            </span>
                            <a
                              href={`/api/admin/instances/${item.id}/backup`}
                              className="am-icon-btn"
                              aria-label={`تنزيل نسخة احتياطية ${item.name}`}
                            >
                              <Download size={18} />
                            </a>
                          </div>
                        ))}
                      </div>
                    </section>
                    <section className="am-storage-note">
                      <ShieldCheck size={24} />
                      <h3>الحفظ منظم، وقابل للاستكمال</h3>
                      <p>
                        كل سجل في ملفه. سجل معاملات يستكمل الكتابة لو توقفت
                        العملية، مع الاحتفاظ بآخر ٢٠ معاملة للتغييرات.
                      </p>
                      <p>
                        الملف القديم محفوظ كما هو، مع نسخة ترحيل تحت legacy-v1.
                        النسخ الاحتياطية المصدّرة تشمل البيانات والمرفقات معًا.
                      </p>
                    </section>
                  </div>
                </div>
              )}
              {section === "catalogs" && (
                <CatalogPanel instances={instances} notify={notify} />
              )}
              {section === "account" && (
                <OwnerAccount ownerName={ownerName} notify={notify} />
              )}
            </>
          )}
        </main>
        <footer className="am-footer">
          <span>وصال · إدارة النسخ</span>
          <span>إدارة النسخ عندك، وبيانات كل عميل على جهازه.</span>
          <Link href="/dashboard">
            فتح النسخة الأصلية
            <ArrowUpRight size={13} />
          </Link>
        </footer>
      </div>
      {modal && (
        <InstanceForm
          instance={modal.instance}
          passwordOnly={modal.passwordOnly}
          onClose={() => setModal(null)}
          onSave={(items) => {
            setInstances(items);
            notify(
              modal.passwordOnly ? "تم حفظ كلمة مرور الطبيب" : "تم حفظ النسخة",
            );
            void refresh();
          }}
        />
      )}
      {toast && (
        <div className="am-toast" role="status">
          <CheckCheck size={20} />
          {toast}
        </div>
      )}
    </div>
  );
}

function OwnerAccount({
  ownerName,
  notify,
}: {
  ownerName: string;
  notify: (message: string) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="am-card am-account-card">
      <div className="am-card-heading">
        <h2>
          <UserRound size={20} />
          بيانات المالك والوصول
        </h2>
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          setBusy(true);
          const form = event.currentTarget;
          const values = Object.fromEntries(new FormData(form));
          if (values.newPassword !== values.confirmPassword) {
            setError("كلمتا المرور الجديدتان غير متطابقتين.");
            setBusy(false);
            return;
          }
          try {
            const response = await fetch("/api/admin/account", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(values),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);
            notify("تم حفظ حساب المالك وإنهاء الجلسات السابقة");
            form.reset();
            router.refresh();
          } catch (problem) {
            setError(
              problem instanceof Error ? problem.message : "تعذّر الحفظ.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          اسم المالك
          <input
            name="name"
            defaultValue={ownerName}
            required
            maxLength={120}
          />
        </label>
        <label>
          كلمة المرور الحالية
          <input
            name="currentPassword"
            type="password"
            required
            autoComplete="current-password"
          />
        </label>
        <div className="am-form-grid">
          <label>
            كلمة مرور جديدة
            <input
              name="newPassword"
              type="password"
              minLength={8}
              maxLength={160}
              autoComplete="new-password"
            />
            <small>اتركه فارغًا لو مش هتغيّر كلمة المرور.</small>
          </label>
          <label>
            تأكيد كلمة المرور الجديدة
            <input
              name="confirmPassword"
              type="password"
              minLength={8}
              maxLength={160}
              autoComplete="new-password"
            />
          </label>
        </div>
        {error && (
          <div className="am-error" role="alert">
            {error}
          </div>
        )}
        <button className="am-btn am-btn-primary" disabled={busy} type="submit">
          {busy && <LoaderCircle size={16} className="am-spin" />}حفظ حساب
          المالك
        </button>
      </form>
    </section>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Star,
  ToggleLeft,
  ToggleRight,
  X,
} from "lucide-react";
import {
  catalogCategories,
  type CatalogCategory,
  type CatalogEntry,
  type CatalogResult,
} from "@/lib/catalog/types";
import { numberLabel } from "@/lib/clinic/types";
import type { InstanceSummary } from "@/lib/platform/types";
import "./catalog-panel.css";

export function CatalogPanel({
  instances,
  notify,
}: {
  instances: InstanceSummary[];
  notify: (message: string) => void;
}) {
  const [clinicId, setClinicId] = useState(
    instances.find((item) => item.id === "local")?.id || instances[0]?.id || "",
  );
  const [category, setCategory] = useState<CatalogCategory>("medications");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<CatalogResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState<{ entry?: CatalogEntry } | null>(null);
  useEffect(() => {
    setPage(1);
  }, [category, clinicId, query, status]);
  useEffect(() => {
    if (!clinicId) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setResult(null);
    const timer = setTimeout(
      async () => {
        try {
          const params = new URLSearchParams({
            clinicId,
            category,
            q: query,
            page: String(page),
            status,
          });
          const response = await fetch(`/api/admin/catalogs?${params}`, {
            signal: controller.signal,
            cache: "no-store",
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error);
          if (!controller.signal.aborted) setResult(data);
        } catch (problem) {
          if (!controller.signal.aborted)
            setError(
              problem instanceof Error
                ? problem.message
                : "تعذّر تحميل القائمة.",
            );
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      },
      query ? 150 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [clinicId, category, query, page, status, revision, instances]);
  async function toggle(entry: CatalogEntry) {
    setBusy(entry.id);
    setError("");
    try {
      const response = await fetch("/api/admin/catalogs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...entry,
          clinicId,
          active: !entry.active,
          expectedUpdatedAt: entry.updatedAt,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setRevision((value) => value + 1);
      notify(
        entry.active ? "تم إخفاء الاختيار من القوائم" : "تم تفعيل الاختيار",
      );
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "تعذّر تعديل الاختيار.",
      );
    } finally {
      setBusy("");
    }
  }
  async function download() {
    setExporting(true);
    setError("");
    try {
      const response = await fetch(
        `/api/admin/catalogs/export?clinicId=${encodeURIComponent(clinicId)}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error((await response.json()).error);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${clinicId}.wisal-catalogs.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify("انقل الملف إلى العميل واستورده من إعدادات العيادة");
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "تعذّر تصدير القوائم.",
      );
    } finally {
      setExporting(false);
    }
  }
  return (
    <div className="am-catalog-space">
      <section className="am-catalog-intro">
        <BookOpen size={27} />
        <div>
          <h2>اختيارات جاهزة. ووقت أكثر للمريض.</h2>
          <p>
            جهّز قوائم كل عيادة مرة، والطبيب يبحث ويختار أثناء الكشف. أي اختيار
            مخصص يتضاف من الطبيب يظهر هنا لإدارته.
          </p>
        </div>
      </section>
      <div className="am-catalog-controls">
        <label>
          نسخة العيادة
          <select
            aria-label="عيادة القوائم"
            value={clinicId}
            onChange={(event) => setClinicId(event.target.value)}
          >
            {instances.map((instance) => (
              <option key={instance.id} value={instance.id}>
                {instance.name} — {instance.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          نوع القائمة
          <select
            aria-label="نوع القائمة"
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as CatalogCategory)
            }
          >
            {Object.entries(catalogCategories).map(([key, value]) => (
              <option key={key} value={key}>
                {value.label}
              </option>
            ))}
          </select>
        </label>
        <div className="am-catalog-controls-actions">
          <button
            className="am-btn am-btn-primary"
            disabled={!clinicId}
            onClick={() => setEditing({})}
          >
            <Plus size={18} />
            إضافة اختيار
          </button>
          <button
            className="am-btn am-btn-secondary"
            disabled={!clinicId || exporting}
            onClick={() => void download()}
          >
            {exporting ? (
              <LoaderCircle size={17} className="am-spin" />
            ) : (
              <Download size={17} />
            )}
            تصدير تحديث العميل
          </button>
        </div>
      </div>
      <div className="am-catalog-tabs" role="group" aria-label="أقسام القوائم">
        {Object.entries(catalogCategories).map(([key, value]) => (
          <button
            key={key}
            className={category === key ? "active" : ""}
            onClick={() => setCategory(key as CatalogCategory)}
          >
            {value.label}
          </button>
        ))}
      </div>
      <section className="am-card">
        <div className="am-card-heading">
          <h2>{catalogCategories[category].label}</h2>
          <span>
            {result && `${numberLabel(result.activeTotal)} اختيار مفعّل`}
          </span>
        </div>
        <div className="am-catalog-search">
          <div>
            <Search size={18} />
            <input
              aria-label="البحث في القوائم"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ابحث بالاسم أو أحد الأسماء البديلة…"
            />
          </div>
          <select
            aria-label="حالة اختيارات القائمة"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">كل الاختيارات</option>
            <option value="active">المفعّلة</option>
            <option value="archived">الموقوفة</option>
          </select>
        </div>
        {error && (
          <div className="am-error" role="alert">
            {error}
          </div>
        )}
        {loading ? (
          <div className="am-loading">
            <LoaderCircle className="am-spin" size={25} />
            جارٍ تحميل الاختيارات…
          </div>
        ) : !result?.items.length ? (
          <div className="am-empty">
            <BookOpen size={30} />
            <h3>لا توجد اختيارات مطابقة</h3>
            <p>جرّب اسمًا آخر أو أضف اختيارًا جديدًا.</p>
          </div>
        ) : (
          <div className="am-catalog-list">
            {result.items.map((entry) => (
              <article
                className={!entry.active ? "is-archived" : ""}
                key={entry.id}
              >
                <div>
                  <h3 dir="auto">
                    {entry.pinned && <Star size={14} />} {entry.label}
                  </h3>
                  {entry.aliases.length > 0 && (
                    <p dir="auto">{entry.aliases.join(" · ")}</p>
                  )}
                  {entry.detail && <small dir="auto">{entry.detail}</small>}
                  <div className="am-catalog-badges">
                    <span>
                      {entry.source === "builtin"
                        ? "قائمة جاهزة"
                        : "اختيار مخصص"}
                    </span>
                    <span className={entry.active ? "is-active" : ""}>
                      {entry.active ? "مفعّل" : "موقوف"}
                    </span>
                  </div>
                </div>
                <div className="am-catalog-actions">
                  <button
                    className="am-icon-btn"
                    aria-label={`تعديل ${entry.label}`}
                    onClick={() => setEditing({ entry })}
                  >
                    <Pencil size={18} />
                  </button>
                  <button
                    className="am-icon-btn"
                    disabled={busy === entry.id}
                    aria-label={`${entry.active ? "إيقاف" : "تفعيل"} ${entry.label}`}
                    onClick={() => void toggle(entry)}
                  >
                    {busy === entry.id ? (
                      <LoaderCircle size={18} className="am-spin" />
                    ) : entry.active ? (
                      <ToggleRight size={23} />
                    ) : (
                      <ToggleLeft size={23} />
                    )}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
        {result && result.total > result.pageSize && (
          <div className="am-catalog-pagination">
            <span>
              {numberLabel(result.total)} نتيجة · صفحة {numberLabel(page)}
            </span>
            <div>
              <button
                className="am-icon-btn"
                aria-label="صفحة الاختيارات السابقة"
                disabled={page <= 1 || loading}
                onClick={() => setPage((value) => value - 1)}
              >
                <ChevronRight size={19} />
              </button>
              <button
                className="am-icon-btn"
                aria-label="صفحة الاختيارات التالية"
                disabled={page * result.pageSize >= result.total || loading}
                onClick={() => setPage((value) => value + 1)}
              >
                <ChevronLeft size={19} />
              </button>
            </div>
          </div>
        )}
      </section>
      <p className="am-catalog-source">
        قائمة الأدوية المرجعية: NLM RxTerms، إصدار 2026/11، وتشمل أسماء وأشكالًا
        واردة بالسوق الأمريكي. أضف الأسماء التجارية المحلية التي تحتاجها.
        القوائم لتسهيل التسجيل؛ الاختيار والجرعة يحددهما الطبيب.
      </p>
      {editing && (
        <CatalogForm
          clinicId={clinicId}
          category={category}
          entry={editing.entry}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setRevision((value) => value + 1);
            notify("تم حفظ الاختيار في قائمة العيادة");
          }}
        />
      )}
    </div>
  );
}

function CatalogForm({
  clinicId,
  category,
  entry,
  onClose,
  onSaved,
}: {
  clinicId: string;
  category: CatalogCategory;
  entry?: CatalogEntry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => previous?.focus();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="am-dialog am-catalog-dialog"
      aria-label={entry ? "تعديل اختيار" : "اختيار جديد"}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="am-dialog-heading">
        <div>
          <span className="am-mini-label">
            {catalogCategories[category].label}
          </span>
          <h2>{entry ? "تعديل اختيار" : "اختيار جديد"}</h2>
        </div>
        <button
          type="button"
          className="am-icon-btn"
          aria-label="إغلاق تعديل الاختيار"
          disabled={busy}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const form = new FormData(event.currentTarget);
          try {
            const response = await fetch("/api/admin/catalogs", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                clinicId,
                category,
                id: entry?.id,
                expectedUpdatedAt: entry?.updatedAt,
                label: form.get("label"),
                aliases: String(form.get("aliases") || "")
                  .split("\n")
                  .map((value) => value.trim())
                  .filter(Boolean),
                detail: form.get("detail"),
                pinned: form.has("pinned"),
                active: form.get("active") === "true",
              }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            onSaved();
          } catch (problem) {
            setError(
              problem instanceof Error ? problem.message : "تعذّر الحفظ.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="am-dialog-body">
          <label>
            اسم الاختيار
            <input
              name="label"
              required
              maxLength={catalogCategories[category].maxLength}
              defaultValue={entry?.label}
              autoFocus
            />
          </label>
          <label>
            أسماء بديلة للبحث
            <textarea
              name="aliases"
              rows={3}
              maxLength={6500}
              defaultValue={entry?.aliases.join("\n")}
              placeholder="كل اسم في سطر — عربي أو إنجليزي"
            />
          </label>
          <label>
            وصف مختصر
            <input
              name="detail"
              maxLength={500}
              defaultValue={entry?.detail}
              placeholder="مثل: الشكل الدوائي أو توضيح للاختيار"
            />
          </label>
          <div className="am-form-grid">
            <label>
              حالة الاختيار
              <select
                name="active"
                defaultValue={String(entry?.active ?? true)}
              >
                <option value="true">مفعّل</option>
                <option value="false">موقوف</option>
              </select>
            </label>
            <label className="am-catalog-pin">
              <input
                type="checkbox"
                name="pinned"
                defaultChecked={entry?.pinned}
              />
              إظهار في أول القائمة
            </label>
          </div>
          {error && (
            <div className="am-error" role="alert">
              {error}
            </div>
          )}
        </div>
        <div className="am-dialog-footer">
          <button
            type="button"
            className="am-btn am-btn-secondary"
            disabled={busy}
            onClick={onClose}
          >
            إلغاء
          </button>
          <button
            className="am-btn am-btn-primary"
            type="submit"
            disabled={busy}
          >
            {busy && <LoaderCircle size={17} className="am-spin" />}حفظ الاختيار
          </button>
        </div>
      </form>
    </dialog>
  );
}

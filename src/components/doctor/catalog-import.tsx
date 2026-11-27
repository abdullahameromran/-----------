"use client";
import { useState } from "react";
import { BookOpen, LoaderCircle, Upload } from "lucide-react";
import { numberLabel } from "@/lib/clinic/types";
import { useClinic } from "./context";

export function CatalogImport() {
  const { apiBase, notify, refresh } = useClinic();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="dr-card dr-backup-card">
      <BookOpen size={25} />
      <h2>تحديث القوائم الجاهزة</h2>
      <p>
        استلم ملف القوائم الموقّع من المالك بفلاشة واستورده هنا. التحديث يضيف
        اختيارات المالك وتعديلاته، مع الاحتفاظ بإضافات العيادة والسجلات الطبية.
      </p>
      <label className="dr-btn dr-btn-secondary dr-catalog-file-button">
        {busy ? (
          <LoaderCircle size={17} className="dr-spin" />
        ) : (
          <Upload size={17} />
        )}
        استيراد تحديث القوائم
        <input
          type="file"
          aria-label="ملف تحديث القوائم"
          accept=".json"
          disabled={busy}
          onChange={async (event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            setBusy(true);
            setError("");
            try {
              if (file.size > 10 * 1024 * 1024)
                throw new Error("ملف القوائم أكبر من ١٠ ميجابايت.");
              const response = await fetch(`${apiBase}/catalog/import`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: await file.text(),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.error);
              await refresh();
              notify(
                `تم تطبيق تحديث القوائم: ${numberLabel(result.count)} اختيار`,
              );
            } catch (problem) {
              setError(
                problem instanceof Error
                  ? problem.message
                  : "تعذّر استيراد الملف.",
              );
            } finally {
              setBusy(false);
              input.value = "";
            }
          }}
        />
      </label>
      {error && (
        <p className="dr-catalog-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

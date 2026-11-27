"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileKey2, LoaderCircle } from "lucide-react";

export function LicenseImport() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  return (
    <div className="am-license-import">
      <label>
        <FileKey2 size={17} />
        <span>
          {busy ? "جارٍ فحص ملف التفعيل…" : "استيراد ملف تفعيل من الجهاز"}
        </span>
        <input
          aria-label="ملف التفعيل"
          type="file"
          accept=".json"
          disabled={busy}
          onChange={async (event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            setBusy(true);
            setMessage("");
            try {
              if (file.size > 32768)
                throw new Error("ملف التفعيل أكبر من المتوقع.");
              const response = await fetch("/api/offline/license", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: await file.text(),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.error);
              setMessage("تم تطبيق ملف التفعيل. سجّل الدخول للمتابعة.");
              router.refresh();
            } catch (problem) {
              setMessage(
                problem instanceof Error
                  ? problem.message
                  : "تعذّر قراءة الملف.",
              );
            } finally {
              setBusy(false);
              input.value = "";
            }
          }}
        />
        {busy && <LoaderCircle size={15} className="am-spin" />}
      </label>
      {message && <p role="status">{message}</p>}
      <small>
        انقل الملف الصادر من مالك النظام بفلاشة. لا يحتاج إلى إنترنت.
      </small>
    </div>
  );
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { CheckCheck, X, WifiOff } from "lucide-react";
import type { ClinicState } from "@/lib/clinic/types";

interface ClinicContextValue {
  offlineClient: boolean;
  state: ClinicState | null;
  loading: boolean;
  error: string;
  today: string;
  instanceId: string;
  basePath: string;
  apiBase: string;
  role: "owner" | "doctor" | "reception";
  /** Signed-in staff member's name (reception); empty for the doctor/owner. */
  actor: string;
  /** True for the doctor and the owner: may see medical records. */
  medical: boolean;
  scopeHref: (href: string) => string;
  refresh: () => Promise<void>;
  action: (action: string, payload: unknown) => Promise<ClinicState>;
  upload: (data: FormData) => Promise<ClinicState>;
  notify: (message: string) => void;
}
const ClinicContext = createContext<ClinicContextValue | null>(null);

export function ClinicProvider({
  children,
  today,
  instanceId = "local",
  role = "doctor",
  actor = "",
  offlineClient = false,
}: {
  children: React.ReactNode;
  today: string;
  instanceId?: string;
  role?: "owner" | "doctor" | "reception";
  actor?: string;
  offlineClient?: boolean;
}) {
  const basePath = `/c/${instanceId}/dashboard`;
  const apiBase = `/api/clinics/${instanceId}`;
  const scopeHref = useCallback(
    (href: string) =>
      href.startsWith("/dashboard")
        ? basePath + href.slice("/dashboard".length)
        : href.startsWith("/api/local")
          ? apiBase + href.slice("/api/local".length)
          : href,
    [basePath, apiBase],
  );
  const [state, setState] = useState<ClinicState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((message: string) => {
    if (timer.current) clearTimeout(timer.current);
    setToast(message);
    timer.current = setTimeout(() => setToast(""), 4500);
  }, []);
  const accept = useCallback(
    (data: ClinicState) =>
      setState((current) =>
        !current || data.revision >= current.revision ? data : current,
      ),
    [],
  );
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`${apiBase}/state`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "تعذّر تحميل بيانات العيادة.");
      accept(data);
      setError("");
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "تعذّر الاتصال بالسيرفر المحلي.",
      );
    } finally {
      setLoading(false);
    }
  }, [accept, apiBase]);
  useEffect(() => {
    void refresh();
    const onFocus = () => {
      void refresh();
    };
    window.addEventListener("focus", onFocus);
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30000);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(interval);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refresh]);
  const mutate = useCallback(
    async (url: string, body: BodyInit, json: boolean) => {
      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: json ? { "Content-Type": "application/json" } : undefined,
          body,
        });
      } catch {
        throw new Error(
          "تعذّر الاتصال بالسيرفر المحلي. البيانات لم تُحفظ؛ أعد المحاولة.",
        );
      }
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409) void refresh();
        throw new Error(data.error || "تعذّر حفظ البيانات.");
      }
      accept(data);
      setError("");
      return data as ClinicState;
    },
    [accept, refresh],
  );
  const action = useCallback(
    (name: string, payload: unknown) =>
      mutate(
        `${apiBase}/actions`,
        JSON.stringify({ action: name, payload }),
        true,
      ),
    [mutate, apiBase],
  );
  const upload = useCallback(
    (data: FormData) => mutate(`${apiBase}/files`, data, false),
    [mutate, apiBase],
  );

  return (
    <ClinicContext.Provider
      value={{
        state,
        loading,
        error,
        today,
        refresh,
        action,
        upload,
        notify,
        instanceId,
        basePath,
        apiBase,
        role,
        actor,
        medical: role !== "reception",
        scopeHref,
        offlineClient,
      }}
    >
      {children}
      {toast && (
        <div className="dr-toast" role="status">
          <CheckCheck size={20} />
          <span>{toast}</span>
          <button onClick={() => setToast("")} aria-label="إخفاء التنبيه">
            <X size={16} />
          </button>
        </div>
      )}
      {state && error && (
        <div className="dr-connection" role="alert">
          <WifiOff size={16} />
          {error}
          <button onClick={() => void refresh()}>إعادة الاتصال</button>
        </div>
      )}
    </ClinicContext.Provider>
  );
}

export function useClinic() {
  const context = useContext(ClinicContext);
  if (!context) throw new Error("ClinicProvider is required");
  return context;
}

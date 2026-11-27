"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Check, LoaderCircle, Search, UserPlus, X } from "lucide-react";
import { numberLabel, type Patient } from "@/lib/clinic/types";
import {
  normalizePatientQuery,
  searchPatientOptions,
} from "@/lib/clinic/patient-search";
import "./patient-picker.css";

export function PatientPicker({
  patients,
  value,
  onChange,
  onCreate,
  required = true,
  disabled = false,
}: {
  patients: Patient[];
  value: string;
  onChange: (id: string) => void;
  onCreate?: (query: string) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  const selected = useMemo(
    () => patients.find((patient) => patient.id === value),
    [patients, value],
  );
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [result, setResult] = useState<{
    patients: Patient[];
    query: string;
    items: Patient[];
    more: boolean;
  } | null>(null);
  const [anchor, setAnchor] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    height: number;
    target: Element;
  } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const listId = useId();
  const query = normalizePatientQuery(text);
  const ready = open && !selected && query.length >= 2;
  const current =
    ready && result?.query === query && result.patients === patients
      ? result
      : null;
  const items = current?.items || [];
  const loading = ready && !current;

  function choose(patient: Patient) {
    input.current?.setCustomValidity("");
    onChange(patient.id);
    setText("");
    setOpen(false);
  }
  useEffect(() => {
    input.current?.setCustomValidity(
      !selected && (required || text) ? "اختر المريض من نتائج البحث." : "",
    );
  }, [selected, required, text]);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const next = await searchPatientOptions(
        patients,
        query,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setResult({ ...next, patients, query });
        setActive(0);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [ready, query, patients]);
  useLayoutEffect(() => {
    if (!open || disabled) {
      setAnchor(null);
      return;
    }
    function position() {
      if (!root.current) return;
      const bounds = root.current.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop || 0;
      const left = viewport?.offsetLeft || 0;
      const width = viewport?.width || innerWidth;
      const bottom = top + (viewport?.height || innerHeight);
      const inputTop = Math.max(top + 8, Math.min(bounds.top, bottom - 8));
      const inputBottom = Math.max(
        top + 8,
        Math.min(bounds.bottom, bottom - 8),
      );
      const below = Math.max(0, bottom - inputBottom - 14);
      const above = Math.max(0, inputTop - top - 14);
      const useBelow = below >= 220 || below >= above;
      const menuWidth = Math.min(bounds.width, width - 16);
      setAnchor({
        top: useBelow ? inputBottom + 6 : undefined,
        bottom: useBelow ? undefined : innerHeight - inputTop + 6,
        left: Math.max(
          left + 8,
          Math.min(bounds.left, left + width - menuWidth - 8),
        ),
        width: menuWidth,
        height: Math.min(340, useBelow ? below : above),
        target: root.current.closest("dialog") || document.body,
      });
    }
    function outside(event: PointerEvent) {
      if (
        !root.current?.contains(event.target as Node) &&
        !menu.current?.contains(event.target as Node)
      )
        setOpen(false);
    }
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.visualViewport?.addEventListener("resize", position);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.visualViewport?.removeEventListener("resize", position);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open, disabled]);
  useLayoutEffect(() => {
    if (anchor && menu.current && !menu.current.matches(":popover-open"))
      menu.current.showPopover();
  }, [anchor]);
  useEffect(() => {
    const option = menu.current?.querySelector(
      `[data-patient-option="${active}"]`,
    );
    const list = menu.current?.querySelector(".dr-patient-options");
    if (!option || !list) return;
    const row = option.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (row.bottom > bounds.bottom)
      list.scrollTop += row.bottom - bounds.bottom;
    else if (row.top < bounds.top) list.scrollTop -= bounds.top - row.top;
  }, [active]);

  return (
    <div className="dr-patient-picker" ref={root}>
      <div className="dr-patient-search-input">
        <Search size={18} aria-hidden="true" />
        <input
          ref={input}
          role="combobox"
          aria-label="المريض"
          aria-autocomplete="list"
          aria-expanded={open && !disabled}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={
            open && items[active] ? `${listId}-${active}` : undefined
          }
          aria-describedby={selected ? `${listId}-selected` : undefined}
          required={required}
          disabled={disabled}
          autoComplete="off"
          maxLength={120}
          placeholder="ابحث باسم المريض أو الهاتف أو رقم الملف…"
          value={selected?.name || text}
          onFocus={(event) => {
            setOpen(true);
            if (selected) event.target.select();
          }}
          onClick={(event) => {
            setOpen(true);
            if (selected) event.currentTarget.select();
          }}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
            setOpen(true);
            input.current?.setCustomValidity("اختر المريض من نتائج البحث.");
            if (value) onChange("");
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActive((index) =>
                open
                  ? Math.max(
                      0,
                      Math.min(
                        items.length - 1,
                        index + (event.key === "ArrowDown" ? 1 : -1),
                      ),
                    )
                  : 0,
              );
            } else if (event.key === "Enter" && open) {
              event.preventDefault();
              if (items[active]) choose(items[active]);
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            } else if (event.key === "Tab") setOpen(false);
          }}
        />
        {!disabled && (selected || text) && (
          <button
            type="button"
            aria-label="مسح اختيار المريض"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setText("");
              onChange("");
              setOpen(true);
              input.current?.focus();
            }}
          >
            <X size={17} />
          </button>
        )}
      </div>
      {selected && (
        <small className="dr-patient-selected" id={`${listId}-selected`}>
          <Check size={14} aria-hidden="true" />
          <bdi>{selected.fileNumber}</bdi>
          <span>·</span>
          <bdi>{selected.phone}</bdi>
        </small>
      )}
      {onCreate && !disabled && (
        <div className="dr-patient-add">
          <span>المريض غير مسجّل؟</span>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onCreate(text.trim());
            }}
          >
            <UserPlus size={16} aria-hidden="true" />
            إضافة مريض جديد
          </button>
        </div>
      )}
      {open &&
        !disabled &&
        anchor &&
        createPortal(
          <div
            ref={menu}
            popover="manual"
            className="dr-patient-menu"
            dir="rtl"
            style={{
              position: "fixed",
              top: anchor.top,
              bottom: anchor.bottom,
              left: anchor.left,
              width: anchor.width,
              maxHeight: anchor.height,
              margin: 0,
            }}
            onMouseDown={(event) => event.preventDefault()}
          >
            <div
              className="dr-patient-options"
              role="listbox"
              aria-label="نتائج البحث عن مريض"
              id={listId}
              aria-busy={loading}
            >
              {items.map((patient, index) => (
                <div
                  role="option"
                  aria-selected={patient.id === value}
                  key={patient.id}
                  id={`${listId}-${index}`}
                  data-patient-option={index}
                  className={active === index ? "is-highlighted" : ""}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(patient)}
                >
                  <strong>{patient.name}</strong>
                  <span>
                    <bdi>{patient.fileNumber}</bdi>
                    <i>·</i>
                    <bdi>{patient.phone}</bdi>
                  </span>
                </div>
              ))}
            </div>
            <p className="dr-patient-search-status" role="status">
              {loading ? (
                <>
                  <LoaderCircle size={16} className="dr-spin" />
                  جارٍ البحث…
                </>
              ) : selected ? (
                "اكتب لتغيير المريض المحدد."
              ) : query.length < 2 ? (
                "اكتب حرفين على الأقل للبحث عن مريض."
              ) : !items.length ? (
                "لا توجد نتائج مطابقة. جرّب الاسم أو الهاتف أو رقم الملف."
              ) : current?.more ? (
                "أول ٢٠ نتيجة. اكتب تفاصيل أكثر لتضييق البحث."
              ) : (
                `${numberLabel(items.length)} نتيجة مطابقة`
              )}
            </p>
          </div>,
          anchor.target,
        )}
    </div>
  );
}

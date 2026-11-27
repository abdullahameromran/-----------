"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, LoaderCircle, Plus, Search } from "lucide-react";
import {
  catalogCategories,
  type CatalogCategory,
  type CatalogEntry,
  type CatalogResult,
} from "@/lib/catalog/types";
import { numberLabel } from "@/lib/clinic/types";
import { useClinic } from "./context";
import "./catalog-picker.css";

export function CatalogPicker({
  category,
  value,
  defaultValue = "",
  onChange,
  onSelect,
  ariaLabel,
  name,
  placeholder = "ابحث أو اكتب اختيارًا جديدًا…",
  resetAfterSelect = false,
  maxLength,
}: {
  category: CatalogCategory;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  onSelect?: (value: string, entry: CatalogEntry) => void;
  ariaLabel: string;
  name?: string;
  placeholder?: string;
  resetAfterSelect?: boolean;
  maxLength?: number;
}) {
  const { apiBase, notify } = useClinic();
  const [internal, setInternal] = useState(defaultValue);
  const text = value ?? internal;
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<CatalogResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(-1);
  const [all, setAll] = useState(false);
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
  const query = all ? "" : text.trim();
  function update(next: string) {
    setInternal(next);
    onChange?.(next);
  }
  function choose(entry: CatalogEntry) {
    update(entry.label);
    onSelect?.(entry.label, entry);
    if (resetAfterSelect) {
      setInternal("");
      onChange?.("");
    }
    setOpen(false);
    setAll(false);
    setActive(-1);
  }
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setResult(null);
    setActive(-1);
    const timer = setTimeout(
      async () => {
        try {
          const params = new URLSearchParams({
            category,
            q: query,
            limit: "30",
          });
          const response = await fetch(`${apiBase}/catalog?${params}`, {
            signal: controller.signal,
            cache: "no-store",
          });
          const data = await response.json();
          if (!response.ok)
            throw new Error(data.error || "تعذّر تحميل الاختيارات.");
          if (!controller.signal.aborted) {
            setResult(data);
            setActive(data.items.length ? 0 : -1);
          }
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
      query ? 120 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, category, apiBase]);
  useLayoutEffect(() => {
    if (!open) {
      setAnchor(null);
      return;
    }
    function position() {
      const element = root.current;
      if (!element) return;
      const bounds = element.getBoundingClientRect();
      const viewport = window.visualViewport;
      const viewTop = viewport?.offsetTop || 0;
      const viewLeft = viewport?.offsetLeft || 0;
      const viewHeight = viewport?.height || innerHeight;
      const viewWidth = viewport?.width || innerWidth;
      const viewBottom = viewTop + viewHeight;
      const inputTop = Math.max(
        viewTop + 8,
        Math.min(bounds.top, viewBottom - 8),
      );
      const inputBottom = Math.max(
        viewTop + 8,
        Math.min(bounds.bottom, viewBottom - 8),
      );
      const below = Math.max(0, viewBottom - inputBottom - 14);
      const above = Math.max(0, inputTop - viewTop - 14);
      const useBelow = below >= 220 || below >= above;
      const menuHeight = Math.min(350, useBelow ? below : above);
      const menuWidth = Math.min(bounds.width, viewWidth - 16);
      setAnchor({
        top: useBelow ? inputBottom + 6 : undefined,
        bottom: useBelow ? undefined : innerHeight - inputTop + 6,
        left: Math.max(
          viewLeft + 8,
          Math.min(bounds.left, viewLeft + viewWidth - menuWidth - 8),
        ),
        width: menuWidth,
        height: menuHeight,
        target: element.closest("dialog") || document.body,
      });
    }
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.visualViewport?.addEventListener("resize", position);
    const outside = (event: PointerEvent) => {
      if (
        !root.current?.contains(event.target as Node) &&
        !menu.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.visualViewport?.removeEventListener("resize", position);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (anchor && menu.current && !menu.current.matches(":popover-open"))
      menu.current.showPopover();
  }, [anchor]);
  useEffect(() => {
    if (active < 0) return;
    const option = menu.current?.querySelector(
      `[data-option-index="${active}"]`,
    );
    const list = menu.current?.querySelector(".dr-catalog-options");
    if (!option || !list) return;
    const optionBounds = option.getBoundingClientRect();
    const listBounds = list.getBoundingClientRect();
    if (optionBounds.bottom > listBounds.bottom)
      list.scrollTop += optionBounds.bottom - listBounds.bottom;
    else if (optionBounds.top < listBounds.top)
      list.scrollTop -= listBounds.top - optionBounds.top;
  }, [active]);
  async function create() {
    const label = text.trim();
    if (!label || saving || loading) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`${apiBase}/catalog`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, label }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذّر حفظ الاختيار.");
      choose(data.entry);
      notify("تم حفظ الاختيار في قائمة العيادة");
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "تعذّر حفظ الاختيار.",
      );
    } finally {
      setSaving(false);
    }
  }
  const items = result?.items || [];
  return (
    <div className="dr-catalog-picker" ref={root}>
      <div className="dr-catalog-input">
        <input
          ref={input}
          name={name}
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={
            open && active >= 0 ? `${listId}-${active}` : undefined
          }
          autoComplete="off"
          value={text}
          maxLength={maxLength || catalogCategories[category].maxLength}
          placeholder={placeholder}
          onFocus={() => {
            setAll(false);
            setOpen(true);
          }}
          onChange={(event) => {
            update(event.target.value);
            setAll(false);
            setOpen(true);
          }}
          onBlur={() => {
            setTimeout(() => {
              if (!menu.current?.contains(document.activeElement))
                setOpen(false);
            }, 150);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActive((index) =>
                Math.max(
                  0,
                  Math.min(
                    items.length - 1,
                    index + (event.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
            } else if (event.key === "Enter" && open) {
              event.preventDefault();
              if (active >= 0 && items[active]) choose(items[active]);
              else if (text.trim() && result && !result.exact) void create();
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            } else if (event.key === "Tab") setOpen(false);
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={`عرض قائمة ${catalogCategories[category].label}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            input.current?.focus();
            setAll(true);
            setOpen(!open);
          }}
        >
          <ChevronDown size={18} />
        </button>
      </div>
      {open &&
        anchor &&
        createPortal(
          <div
            ref={menu}
            popover="manual"
            className="dr-catalog-menu"
            id={`${listId}-menu`}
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
            <div className="dr-catalog-heading">
              <Search size={14} />
              <span>{catalogCategories[category].label}</span>
              {result && <small>{numberLabel(result.total)} اختيار</small>}
            </div>
            {loading && (
              <div className="dr-catalog-message">
                <LoaderCircle className="dr-spin" size={17} />
                جارٍ البحث…
              </div>
            )}
            {error && (
              <div className="dr-catalog-error" role="alert">
                {error}
              </div>
            )}
            <div
              role="listbox"
              id={listId}
              aria-label={catalogCategories[category].label}
              className="dr-catalog-options"
            >
              {items.map((entry, index) => (
                <div
                  role="option"
                  tabIndex={-1}
                  aria-selected={entry.label === text}
                  id={`${listId}-${index}`}
                  key={entry.id}
                  data-option-index={index}
                  className={active === index ? "is-highlighted" : ""}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(entry)}
                >
                  <span>
                    <strong dir="auto">{entry.label}</strong>
                    {entry.detail && <small dir="auto">{entry.detail}</small>}
                  </span>
                  {entry.label === text && <Check size={16} />}
                </div>
              ))}
            </div>
            {!loading && result && !items.length && (
              <p className="dr-catalog-message">لا توجد اختيارات مطابقة.</p>
            )}
            {!loading && result && !result.exact && text.trim() && (
              <button
                type="button"
                className="dr-catalog-create"
                disabled={saving}
                onClick={() => void create()}
              >
                {saving ? (
                  <LoaderCircle size={17} className="dr-spin" />
                ) : (
                  <Plus size={17} />
                )}
                <span>إضافة «{text.trim()}» للقائمة</span>
              </button>
            )}
            {!loading && result && result.total > items.length && (
              <small className="dr-catalog-more">
                اكتب اسمًا أو جزءًا منه لتضييق النتائج.
              </small>
            )}
          </div>,
          anchor.target,
        )}
    </div>
  );
}

const quickLabels: Record<string, string> = {
  complaints: "إضافة شكوى من القائمة",
  diagnoses: "إضافة تشخيص من القائمة",
  examinations: "إضافة وصف فحص جاهز",
  instructions: "إضافة تعليمات جاهزة",
  allergies: "إضافة حساسية من القائمة",
  conditions: "إضافة حالة من القائمة",
  investigations: "إضافة تحليل أو أشعة",
};
export function CatalogText({
  category,
  name,
  label,
  defaultValue = "",
  maxLength,
  rows = 3,
  placeholder,
  investigations = false,
  onChange,
}: {
  category: CatalogCategory;
  name: string;
  label: string;
  defaultValue?: string;
  maxLength: number;
  rows?: number;
  placeholder?: string;
  investigations?: boolean;
  onChange?: () => void;
}) {
  const [text, setText] = useState(defaultValue);
  const { notify } = useClinic();
  function append(value: string) {
    if (text.split("\n").some((line) => line.trim() === value.trim())) return;
    const next = [text.trim(), value].filter(Boolean).join("\n");
    if (next.length > maxLength) {
      notify("النص وصل للحد المسموح. اختصر التفاصيل قبل إضافة اختيار جديد.");
      return;
    }
    setText(next);
    onChange?.();
  }
  return (
    <div className="dr-catalog-text">
      <CatalogPicker
        category={category}
        ariaLabel={quickLabels[category] || "اختيار من القائمة"}
        placeholder="اختيار جاهز أو إضافة اختيار جديد…"
        resetAfterSelect
        onSelect={append}
      />
      {investigations && (
        <CatalogPicker
          category="investigations"
          ariaLabel={quickLabels.investigations}
          placeholder="أضف تحليلًا أو أشعة إلى الخطة…"
          resetAfterSelect
          onSelect={append}
        />
      )}
      <textarea
        name={name}
        aria-label={label}
        rows={rows}
        maxLength={maxLength}
        value={text}
        placeholder={placeholder || "تفاصيل إضافية — اختياري"}
        onChange={(event) => setText(event.target.value)}
      />
    </div>
  );
}

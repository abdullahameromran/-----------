"use client";

import { useId, useState } from "react";
import {
  Check,
  Gauge,
  HeartPulse,
  Ruler,
  Scale,
  Thermometer,
} from "lucide-react";
import type { Visit } from "@/lib/clinic/types";
import { numberLabel } from "@/lib/clinic/types";
import "./vitals-panel.css";
import { AnimatedHeart } from "./animated-heart";

const readings = [
  {
    key: "bloodPressure",
    label: "ضغط الدم",
    unit: "mmHg",
    placeholder: "120/80",
    icon: Gauge,
    tone: "blue",
  },
  {
    key: "pulse",
    label: "النبض",
    unit: "نبضة/د",
    placeholder: "72",
    icon: HeartPulse,
    tone: "rose",
  },
  {
    key: "temperature",
    label: "الحرارة",
    unit: "°C",
    placeholder: "37",
    icon: Thermometer,
    tone: "amber",
  },
  {
    key: "weight",
    label: "الوزن",
    unit: "kg",
    placeholder: "70",
    icon: Scale,
    tone: "teal",
  },
  {
    key: "height",
    label: "الطول",
    unit: "cm",
    placeholder: "170",
    icon: Ruler,
    tone: "violet",
  },
] as const;

export function VitalsPanel({ initial }: { initial?: Visit["vitals"] }) {
  const prefix = useId();
  const [values, setValues] = useState<Visit["vitals"]>(
    initial || {
      bloodPressure: "",
      pulse: "",
      temperature: "",
      weight: "",
      height: "",
    },
  );
  const filled = readings.filter((reading) =>
    values[reading.key].trim(),
  ).length;
  return (
    <section
      className="dr-card dr-vitals-panel"
      aria-labelledby={`${prefix}-heading`}
    >
      <header className="dr-vitals-header">
        <div className="dr-vitals-title">
          <span className="dr-vitals-eyebrow">
            <HeartPulse size={14} />
            مساحة القياس
          </span>
          <h2 id={`${prefix}-heading`}>العلامات الحيوية</h2>
          <p>تفاصيل صغيرة، وصورة أوضح.</p>
          <span
            className={`dr-vitals-counter ${filled === readings.length ? "is-complete" : ""}`}
          >
            {filled === readings.length && <Check size={12} />}
            {numberLabel(filled)} من {numberLabel(readings.length)} قياسات مُدخلة
          </span>
        </div>
        <div className="dr-vitals-art" aria-hidden="true">
          <span className="dr-vitals-orbit" />
          <span className="dr-vitals-orbit dr-vitals-orbit-inner" />
          <AnimatedHeart compact />
          <span className="dr-vitals-art-plus">+</span>
        </div>
        <svg
          className="dr-vitals-wave"
          viewBox="0 0 300 40"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M0 23h35l10-6 8 9 12-22 12 32 9-13h45l7-5 6 8 10-17 9 21 7-7h40l10-5 8 7 10-17 10 25 8-10h45"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </header>
      <div className="dr-vitals-fields">
        {readings.map((reading) => {
          const entered = Boolean(values[reading.key].trim());
          const id = `${prefix}-${reading.key}`;
          return (
            <div
              key={reading.key}
              className={`dr-vitals-reading dr-vitals-tone-${reading.tone} ${reading.key === "bloodPressure" ? "is-pressure" : ""} ${entered ? "has-value" : ""}`}
            >
              <div className="dr-vitals-reading-heading">
                <span className="dr-vitals-reading-icon" aria-hidden="true">
                  <reading.icon size={18} strokeWidth={1.7} />
                </span>
                <label htmlFor={id}>{reading.label}</label>
                {entered && (
                  <span
                    className="dr-vitals-entered"
                    aria-label="تم إدخال قيمة"
                  >
                    <Check size={12} />
                  </span>
                )}
              </div>
              <div className="dr-vitals-value" dir="ltr">
                <input
                  id={id}
                  name={reading.key}
                  aria-label={reading.label}
                  aria-describedby={`${id}-unit`}
                  value={values[reading.key]}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      [reading.key]: event.target.value,
                    }))
                  }
                  inputMode={
                    reading.key === "bloodPressure" ? "text" : "decimal"
                  }
                  dir="ltr"
                  autoComplete="off"
                  placeholder={reading.placeholder}
                  maxLength={reading.key === "bloodPressure" ? 30 : 12}
                />
                <span id={`${id}-unit`} className="dr-vitals-unit" dir="auto">
                  {reading.unit}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <footer className="dr-vitals-footer">
        <span className="dr-vitals-progress" aria-hidden="true">
          {readings.map((reading) => (
            <i
              key={reading.key}
              className={values[reading.key].trim() ? "is-entered" : ""}
            />
          ))}
        </span>
        <span>تُحفظ القياسات مع الزيارة</span>
      </footer>
    </section>
  );
}

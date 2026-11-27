"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import {
  ClipboardCheck,
  MessageCircle,
  ScanSearch,
  Stethoscope,
} from "lucide-react";
import "./clinical-visuals.css";

const stages = {
  complaint: { icon: MessageCircle, hint: "الأعراض وتوقيت ظهورها" },
  examination: { icon: Stethoscope, hint: "ملاحظاتك أثناء الفحص" },
  diagnosis: { icon: ScanSearch, hint: "التقييم الطبي للحالة" },
  plan: { icon: ClipboardCheck, hint: "التعليمات والفحوصات والمتابعة" },
} as const;

export function ClinicalField({
  stage,
  label,
  required = false,
  children,
}: {
  stage: keyof typeof stages;
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  const Icon = stages[stage].icon;
  return (
    <div className={`dr-clinical-block dr-clinical-${stage}`}>
      <div className="dr-clinical-block-heading">
        <span className="dr-clinical-symbol" aria-hidden="true">
          <i />
          <span>
            <Icon size={24} strokeWidth={1.6} />
          </span>
        </span>
        <div>
          <h3>
            {label}
            {required && <b aria-hidden="true"> *</b>}
          </h3>
          <p>{stages[stage].hint}</p>
        </div>
      </div>
      <div className="dr-clinical-block-body">{children}</div>
    </div>
  );
}

export function VisitSectionHeading({
  title,
  description,
  visual,
  action,
}: {
  title: string;
  description: string;
  visual: "consultation" | "prescription";
  action?: ReactNode;
}) {
  return (
    <header className={`dr-visit-section-heading dr-visit-heading-${visual}`}>
      <div className="dr-visit-section-copy">
        <h2>{title}</h2>
        <p>{description}</p>
        {action && <div className="dr-visit-section-action">{action}</div>}
      </div>
      <div className="dr-visit-illustration" aria-hidden="true">
        <span />
        <Image
          src={`/images/visit-${visual}.png`}
          alt=""
          width={240}
          height={240}
          sizes="(max-width:600px) 86px, 112px"
        />
      </div>
    </header>
  );
}

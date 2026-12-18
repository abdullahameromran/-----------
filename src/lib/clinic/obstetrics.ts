import { addDays } from "./types";

export const careLabels = {
  pregnancy: "ملف الحمل",
  scan: "متابعة الحمل والسونار",
  cycle: "الدورة الشهرية",
  fertility: "تأخر الإنجاب",
  postpartum: "متابعة ما بعد الولادة",
};
export const outcomes = {
  active: "حمل جارٍ",
  vaginal: "ولادة طبيعية",
  cesarean: "ولادة قيصرية",
  loss: "فقد الحمل",
  other: "انتهى الحمل • أخرى",
};
export const measurements = {
  estimatedWeight: "الوزن التقديري (جم)",
  head: "محيط الرأس (مم)",
  abdomen: "محيط البطن (مم)",
  femur: "طول عظمة الفخذ (مم)",
  heartbeat: "نبض الجنين (نبضة/د)",
};
export type Metric = keyof typeof measurements;
export type CareKind = keyof typeof careLabels;
interface Base {
  id: string;
  patientId: string;
  createdAt: string;
  updatedAt: string;
  notes: string;
}
export type Pregnancy = Base & {
  kind: "pregnancy";
  lmp: string;
  manualDue: string;
  outcome: keyof typeof outcomes;
  endDate: string;
};
type FollowUp = Base & { date: string; visitId: string; attachmentId: string };
export type Scan = FollowUp & {
  kind: "scan";
  pregnancyId: string;
  fetus: number;
} & Record<Metric, string>;
export type CareRecord = Pregnancy | Scan
  | (FollowUp & { kind: "cycle"; regularity: string; length: string; duration: string })
  | (FollowUp & { kind: "fertility"; tests: string; treatment: string })
  | (FollowUp & { kind: "postpartum"; pregnancyId: string; assessment: string; plan: string });

// Calendar dates only. An explicit clinical estimate takes precedence over LMP.
export function dueDate(p: Pick<Pregnancy, "manualDue" | "lmp">) {
  return p.manualDue || (p.lmp ? addDays(p.lmp, 280) : "");
}
export function gestation(p: Pick<Pregnancy, "manualDue" | "lmp">, asOf: string) {
  const due = dueDate(p);
  if (!due || !asOf) return null;
  const days = 280 + (Date.parse(asOf) - Date.parse(due)) / 86400000;
  if (!Number.isFinite(days) || days < 0) return null;
  return { days, weeks: Math.floor(days / 7), remainder: days % 7,
    trimester: days < 98 ? 1 : days < 196 ? 2 : 3 };
}
export function isDelivery(p: Pregnancy) {
  return p.outcome === "vaginal" || p.outcome === "cesarean";
}

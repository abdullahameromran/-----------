export type AppointmentStatus =
  | "scheduled"
  | "waiting"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show";
export type AppointmentType = "initial" | "follow_up" | "consultation";
export type FileCategory = "lab" | "radiology" | "report" | "other";

export interface Patient {
  id: string;
  fileNumber: string;
  name: string;
  dateOfBirth: string;
  gender: "male" | "female";
  phone: string;
  email: string;
  address: string;
  bloodType: string;
  allergies: string;
  conditions: string;
  notes: string;
  emergencyContact: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface Appointment {
  id: string;
  patientId: string;
  date: string;
  time: string;
  duration: number;
  type: AppointmentType;
  status: AppointmentStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}
export interface Medication {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
}
export interface Visit {
  id: string;
  patientId: string;
  appointmentId: string;
  date: string;
  chiefComplaint: string;
  diagnosis: string;
  examination: string;
  plan: string;
  notes: string;
  vitals: {
    bloodPressure: string;
    pulse: string;
    temperature: string;
    weight: string;
    height: string;
  };
  medications: Medication[];
  followUpDate: string;
  status: "draft" | "completed";
  createdAt: string;
  updatedAt: string;
}
export interface Attachment {
  id: string;
  patientId: string;
  visitId: string;
  name: string;
  mime: string;
  size: number;
  category: FileCategory;
  notes: string;
  archived: boolean;
  createdAt: string;
}
export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  patientId: string;
  description: string;
  changes: string[];
}
export interface ClinicSettings {
  template?: "general" | "obgyn";
  doctorName: string;
  specialty: string;
  clinicName: string;
  phone: string;
  email: string;
  address: string;
  dayStart: string;
  dayEnd: string;
  slotDuration: number;
  workingDays: number[];
  timezone: "Africa/Cairo";
  /** Default fee per visit type, whole Egyptian pounds. */
  fees: Record<AppointmentType, number>;
  updatedAt: string;
}
export type PaymentMethod = "cash" | "card" | "wallet" | "instapay";
export interface Payment {
  id: string;
  patientId: string;
  appointmentId: string;
  /** Cairo calendar day the money was received. */
  date: string;
  /** Whole Egyptian pounds; 0 records an exemption. */
  amount: number;
  method: PaymentMethod;
  note: string;
  status: "paid" | "void";
  voidReason: string;
  receivedBy: string;
  createdAt: string;
  updatedAt: string;
}
export interface ClinicState {
  obstetrics?: import("./obstetrics").CareRecord[];
  version: 1;
  revision: number;
  createdAt: string;
  updatedAt: string;
  settings: ClinicSettings;
  patients: Patient[];
  appointments: Appointment[];
  visits: Visit[];
  attachments: Attachment[];
  payments: Payment[];
  activity: AuditEntry[];
}
export type ClinicRole = "owner" | "doctor" | "reception";
export const defaultFees: Record<AppointmentType, number> = {
  initial: 0,
  follow_up: 0,
  consultation: 0,
};
export const paymentMethods: Record<PaymentMethod, string> = {
  cash: "كاش",
  card: "فيزا",
  wallet: "محفظة",
  instapay: "إنستاباي",
};
export function moneyLabel(value: number) {
  return `${new Intl.NumberFormat("ar-EG").format(value)} ج.م`;
}
export interface ClinicBackup {
  format: "wisal-local-backup";
  version: 1;
  exportedAt: string;
  state: ClinicState;
  files: { id: string; patientId: string; base64: string }[];
  catalogs?: import("@/lib/catalog/types").CatalogEntry[];
}

export const appointmentStatuses: Record<AppointmentStatus, string> = {
  scheduled: "مؤكد",
  waiting: "في الانتظار",
  in_progress: "داخل الكشف",
  completed: "تم الكشف",
  cancelled: "ملغي",
  no_show: "لم يحضر",
};
export const appointmentTypes: Record<AppointmentType, string> = {
  initial: "كشف أول مرة",
  follow_up: "متابعة",
  consultation: "استشارة",
};
export const fileCategories: Record<FileCategory, string> = {
  lab: "تحاليل",
  radiology: "أشعة",
  report: "تقرير طبي",
  other: "مستند آخر",
};
export const weekDayNames = [
  "الأحد",
  "الإثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];

export function cairoToday() {
  return cairoDate(new Date().toISOString());
}
export function cairoDate(iso: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}
export function timestampLabel(iso: string) {
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Africa/Cairo",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}
export function dateLabel(date: string, options?: Intl.DateTimeFormatOptions) {
  if (!date) return "غير محدد";
  return new Intl.DateTimeFormat("ar-EG", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...options,
  }).format(new Date(`${date.slice(0, 10)}T12:00:00Z`));
}
export function timeLabel(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return `${new Intl.NumberFormat("ar-EG").format(hours % 12 || 12)}:${new Intl.NumberFormat("ar-EG", { minimumIntegerDigits: 2 }).format(minutes)} ${hours >= 12 ? "م" : "ص"}`;
}
export function addDays(date: string, count: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}
export function ageOf(birth: string, today: string) {
  if (!birth) return "—";
  let age = Number(today.slice(0, 4)) - Number(birth.slice(0, 4));
  if (today.slice(5) < birth.slice(5)) age--;
  return `${new Intl.NumberFormat("ar-EG").format(age)} سنة`;
}
export function initials(name: string) {
  return name
    .replace(/^د\.?\s*/, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join(" ");
}
export function numberLabel(value: number) {
  return new Intl.NumberFormat("ar-EG").format(value);
}
export function normalizeSearch(value: string) {
  return value
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u064B-\u065F]/g, "");
}
export function matchPatient(patient: Patient, query: string) {
  return normalizeSearch(
    `${patient.name} ${patient.phone} ${patient.fileNumber}`,
  ).includes(normalizeSearch(query.trim()));
}

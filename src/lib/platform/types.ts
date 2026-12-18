export type InstanceStatus = "trial" | "active" | "suspended" | "archived";
export interface ClinicInstance {
  template?: "general" | "obgyn";
  id: string;
  name: string;
  doctorName: string;
  specialty: string;
  contactName: string;
  phone: string;
  email: string;
  plan: "starter" | "professional";
  status: InstanceStatus;
  expiresOn: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}
export interface InstanceSummary extends ClinicInstance {
  patients: number;
  visits: number;
  appointments: number;
  attachments: number;
  hasDoctorPassword: boolean;
  expired: boolean;
  storagePath: string;
  revision: number;
}
export interface PlatformEvent {
  id: string;
  at: string;
  action: string;
  instanceId: string;
  description: string;
}
export interface PasswordRecord {
  salt: string;
  hash: string;
}
export interface AccessRecord {
  password: PasswordRecord | null;
  updatedAt: string;
}
export interface SessionRecord {
  role: "owner" | "doctor" | "reception";
  clinicId: string;
  /** Set for reception sessions: the staff member who signed in. */
  staffId?: string;
  createdAt: string;
  expiresAt: string;
  credentialVersion: string;
}
export const instanceStatuses: Record<InstanceStatus | "expired", string> = {
  trial: "تجريبية",
  active: "مفعّلة",
  suspended: "موقوفة",
  archived: "مؤرشفة",
  expired: "انتهت المدة",
};
export const planNames = { starter: "الأساسية", professional: "الاحترافية" };

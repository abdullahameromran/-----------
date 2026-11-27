import { normalizeSearch, type Patient } from "./types";

// Keep only derived text for live records. Old snapshots can be garbage collected.
const searchText = new WeakMap<Patient, string>();
export const PATIENT_RESULT_LIMIT = 20;

export function normalizePatientQuery(value: string) {
  return normalizeSearch(value)
    .replace(/[٠-٩۰-۹]/g, (digit) =>
      String(digit.charCodeAt(0) - (digit <= "٩" ? 0x660 : 0x6f0)),
    )
    .replace(/ـ/g, "")
    .trim();
}

export async function searchPatientOptions(
  patients: Patient[],
  query: string,
  signal: AbortSignal,
) {
  const normalized = normalizePatientQuery(query);
  const items: Patient[] = [];
  if (normalized.length < 2) return { items, more: false };
  const terms = normalized.split(/\s+/);
  for (let index = 0; index < patients.length; index++) {
    if (signal.aborted) return { items: [], more: false };
    const patient = patients[index];
    if (!patient.archived) {
      let text = searchText.get(patient);
      if (text === undefined) {
        text = normalizePatientQuery(
          `${patient.name} ${patient.fileNumber} ${patient.phone} ${patient.phone.replace(/\D/g, "")}`,
        );
        searchText.set(patient, text);
      }
      if (terms.every((term) => text.includes(term))) {
        if (items.length === PATIENT_RESULT_LIMIT) return { items, more: true };
        items.push(patient);
      }
    }
    // Yield while scanning a large list, so typing and cancellation stay responsive.
    if ((index + 1) % 2048 === 0)
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return { items, more: false };
}

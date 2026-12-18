export const catalogCategories = {
  medications: { label: "الأدوية", singular: "دواء", maxLength: 500 },
  dosages: { label: "الجرعات", singular: "جرعة", maxLength: 120 },
  frequencies: { label: "التكرار", singular: "تكرار", maxLength: 120 },
  durations: { label: "المدد", singular: "مدة", maxLength: 120 },
  complaints: { label: "الشكاوى والأعراض", singular: "شكوى", maxLength: 500 },
  diagnoses: { label: "التشخيصات", singular: "تشخيص", maxLength: 500 },
  examinations: { label: "الفحص السريري", singular: "وصف فحص", maxLength: 500 },
  investigations: {
    label: "التحاليل والأشعة",
    singular: "فحص",
    maxLength: 500,
  },
  instructions: {
    label: "التعليمات والمتابعة",
    singular: "تعليمات",
    maxLength: 500,
  },
  allergies: { label: "الحساسيات", singular: "حساسية", maxLength: 500 },
  conditions: { label: "التاريخ المرضي", singular: "حالة", maxLength: 500 },
} as const;
export type CatalogCategory = keyof typeof catalogCategories;
export interface CatalogEntry {
  id: string;
  category: CatalogCategory;
  label: string;
  aliases: string[];
  detail: string;
  pinned: boolean;
  active: boolean;
  source: "builtin" | "custom";
  /** "eg": Egyptian-market trade name, ranked above the U.S. reference names. */
  market?: "eg";
  updatedAt: string;
}
export interface CatalogResult {
  items: CatalogEntry[];
  total: number;
  activeTotal: number;
  page: number;
  pageSize: number;
  exact: boolean;
}

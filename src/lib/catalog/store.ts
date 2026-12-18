import "server-only";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { normalizeSearch } from "@/lib/clinic/types";
import { withClinicStore } from "@/lib/platform/scope";
import {
  exists,
  instanceDirectory,
  readJson,
  recoverTransactions,
} from "@/lib/platform/filesystem";
import {
  loadStructuredState,
  persistStructuredState,
} from "@/lib/platform/structured-storage";
import { ClinicError } from "@/lib/platform/errors";
import { defaultEntries } from "./defaults";
import {
  catalogCategories,
  type CatalogCategory,
  type CatalogEntry,
  type CatalogResult,
} from "./types";

interface CatalogIndex {
  version: 1;
  revision: number;
  ids: string[];
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const json = (value: unknown) => JSON.stringify(value, null, 2);
const normalized = (value: string) =>
  normalizeSearch(value.normalize("NFKC"))
    .replace(/[ـ\u200b-\u200f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
const baseCache = new Map<CatalogCategory, Promise<CatalogEntry[]>>();
export function categoryValue(value: unknown): CatalogCategory {
  if (typeof value !== "string" || !Object.hasOwn(catalogCategories, value))
    throw new ClinicError("نوع القائمة غير صحيح.");
  return value as CatalogCategory;
}
function validateId(value: unknown): string {
  if (typeof value !== "string" || !uuid.test(value))
    throw new ClinicError("معرّف الاختيار غير صحيح.");
  return value;
}
async function baseEntries(category: CatalogCategory) {
  let promise = baseCache.get(category);
  if (!promise) {
    promise =
      category === "medications"
        ? Promise.all(
            ["medications-eg.json", "medications.json"].map((name) =>
              readJson<{ version: number; entries: CatalogEntry[] }>(
                path.join(process.cwd(), "public", "catalogs", name),
              ),
            ),
          ).then((files) => {
            if (
              files.some(
                (data) =>
                  data.version !== 1 ||
                  !Array.isArray(data.entries) ||
                  !data.entries.length,
              )
            )
              throw new ClinicError("كتالوج الأدوية المحلي غير مكتمل.", 500);
            // Egyptian trade names first; they share the search with the U.S. reference list.
            return files.flatMap((data) => data.entries);
          })
        : Promise.resolve(defaultEntries(category));
    baseCache.set(category, promise);
    promise.catch(() => baseCache.delete(category));
  }
  return promise;
}
async function overrides(id: string, category: CatalogCategory) {
  const directory = path.join(instanceDirectory(id), "catalogs", category);
  if (!(await exists(path.join(directory, "index.json"))))
    return {
      index: { version: 1 as const, revision: 0, ids: [] },
      entries: [] as CatalogEntry[],
    };
  const index = await readJson<CatalogIndex>(
    path.join(directory, "index.json"),
  );
  if (
    index.version !== 1 ||
    !Number.isInteger(index.revision) ||
    !Array.isArray(index.ids) ||
    new Set(index.ids).size !== index.ids.length ||
    index.ids.some((value) => typeof value !== "string" || !uuid.test(value))
  )
    throw new ClinicError(
      "فهرس القائمة غير صالح؛ لم يتم استبدال بياناته.",
      500,
    );
  const entries: CatalogEntry[] = [];
  for (let offset = 0; offset < index.ids.length; offset += 32) {
    entries.push(
      ...(await Promise.all(
        index.ids.slice(offset, offset + 32).map(async (entryId) => {
          const entry = await readJson<CatalogEntry>(
            path.join(directory, `${entryId}.json`),
          );
          if (
            entry.id !== entryId ||
            entry.category !== category ||
            typeof entry.label !== "string" ||
            !Array.isArray(entry.aliases) ||
            entry.aliases.some((alias) => typeof alias !== "string") ||
            typeof entry.active !== "boolean" ||
            typeof entry.pinned !== "boolean" ||
            !Number.isFinite(Date.parse(entry.updatedAt))
          )
            throw new ClinicError(
              "أحد اختيارات القائمة غير قابل للقراءة؛ تم الاحتفاظ به.",
              500,
            );
          return entry;
        }),
      )),
    );
  }
  return { index, entries };
}
async function merged(id: string, category: CatalogCategory) {
  const [base, saved] = await Promise.all([
    baseEntries(category),
    overrides(id, category),
  ]);
  const entries = new Map(base.map((entry) => [entry.id, entry]));
  for (const entry of saved.entries) entries.set(entry.id, entry);
  return { entries: [...entries.values()], index: saved.index };
}

export function searchCatalog(
  id: string,
  category: CatalogCategory,
  options: {
    query?: string;
    page?: number;
    pageSize?: number;
    admin?: boolean;
    status?: string;
  } = {},
): Promise<CatalogResult> {
  return withClinicStore(id, async () => {
    await recoverTransactions(instanceDirectory(id));
    const { entries } = await merged(id, category);
    const query = normalized((options.query || "").slice(0, 200));
    const tokens = query.split(/\s+/).filter(Boolean);
    const visible = entries.filter((entry) =>
      options.admin
        ? options.status === "active"
          ? entry.active
          : options.status === "archived"
            ? !entry.active
            : true
        : entry.active,
    );
    const matches = visible.filter((entry) => {
      const searchable = normalized(
        `${entry.label} ${entry.aliases.join(" ")} ${entry.detail}`,
      );
      return tokens.every((token) => searchable.includes(token));
    });
    const score = (entry: CatalogEntry) =>
      (entry.pinned ? 20 : 0) +
      (entry.market === "eg" ? 150 : 0) +
      (query && normalized(entry.label) === query ? 1000 : 0) +
      (query && normalized(entry.label).startsWith(query) ? 100 : 0);
    matches.sort(
      (a, b) => score(b) - score(a) || a.label.localeCompare(b.label, "ar"),
    );
    const pageSize = Math.max(
      1,
      Math.min(
        100,
        Number.isInteger(options.pageSize) ? options.pageSize! : 30,
      ),
    );
    const page = Math.max(
      1,
      Math.min(100000, Number.isInteger(options.page) ? options.page! : 1),
    );
    return {
      items: matches.slice((page - 1) * pageSize, page * pageSize),
      total: matches.length,
      activeTotal: entries.filter((entry) => entry.active).length,
      page,
      pageSize,
      exact: entries.some((entry) => normalized(entry.label) === query),
    };
  });
}
function labelValue(value: unknown, category: CatalogCategory) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > catalogCategories[category].maxLength ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  )
    throw new ClinicError(
      `أدخل ${catalogCategories[category].singular} بطول مناسب.`,
    );
  return value.trim();
}
function entryChanges(
  category: CatalogCategory,
  entry: CatalogEntry,
  index: CatalogIndex,
) {
  return new Map([
    [`catalogs/${category}/${entry.id}.json`, json(entry)],
    [
      `catalogs/${category}/index.json`,
      json({
        ...index,
        revision: index.revision + 1,
        ids: [...new Set([...index.ids, entry.id])],
      }),
    ],
  ]);
}
export function saveCatalogEntry(
  id: string,
  input: Record<string, unknown>,
  actor: string,
  admin: boolean,
) {
  return withClinicStore(id, async () => {
    const state = await loadStructuredState(id);
    const previous = structuredClone(state);
    const category = categoryValue(input.category);
    const label = labelValue(input.label, category);
    const catalog = await merged(id, category);
    const entryId = admin && input.id ? validateId(input.id) : "";
    const existing = entryId
      ? catalog.entries.find((entry) => entry.id === entryId)
      : undefined;
    if (entryId && !existing) throw new ClinicError("الاختيار غير موجود.", 404);
    if (existing && input.expectedUpdatedAt !== existing.updatedAt)
      throw new ClinicError(
        "تم تعديل الاختيار من نافذة أخرى. حدّث القائمة ثم أعد المحاولة.",
        409,
      );
    const duplicate = catalog.entries.find(
      (entry) =>
        entry.id !== entryId && normalized(entry.label) === normalized(label),
    );
    if (duplicate) {
      if (!admin && duplicate.active)
        return { entry: duplicate, created: false };
      throw new ClinicError(
        duplicate.active
          ? "الاختيار موجود بالفعل في هذه القائمة."
          : "الاختيار موقوف في القائمة. يمكن للمالك إعادة تفعيله.",
        409,
      );
    }
    if (!existing && catalog.index.ids.length >= 20000)
      throw new ClinicError("القائمة وصلت إلى الحد المحلي للاختيارات المخصصة.");
    if (
      admin &&
      input.aliases !== undefined &&
      (!Array.isArray(input.aliases) ||
        input.aliases.length > 40 ||
        input.aliases.some(
          (value) => typeof value !== "string" || value.length > 160,
        ))
    )
      throw new ClinicError(
        "راجع الأسماء البديلة؛ الحد ٤٠ اسمًا بطول ١٦٠ حرفًا.",
      );
    if (
      admin &&
      input.detail !== undefined &&
      (typeof input.detail !== "string" || input.detail.length > 500)
    )
      throw new ClinicError("وصف الاختيار أطول من المسموح.");
    if (
      admin &&
      ((input.active !== undefined && typeof input.active !== "boolean") ||
        (input.pinned !== undefined && typeof input.pinned !== "boolean"))
    )
      throw new ClinicError("حالة الاختيار غير صحيحة.");
    const entry: CatalogEntry = {
      id: existing?.id || randomUUID(),
      category,
      label,
      aliases:
        admin && Array.isArray(input.aliases)
          ? [
              ...new Set(
                input.aliases
                  .map((value) => (value as string).trim())
                  .filter(Boolean),
              ),
            ]
          : existing?.aliases || [],
      detail:
        admin && typeof input.detail === "string"
          ? input.detail.trim()
          : existing?.detail || "",
      active:
        admin && typeof input.active === "boolean"
          ? input.active
          : (existing?.active ?? true),
      pinned:
        admin && typeof input.pinned === "boolean"
          ? input.pinned
          : (existing?.pinned ?? false),
      source: existing?.source || "custom",
      updatedAt: new Date(
        Math.max(
          Date.now(),
          Date.parse(existing?.updatedAt || "1970-01-01") + 1,
        ),
      ).toISOString(),
    };
    state.activity.unshift({
      id: randomUUID(),
      at: entry.updatedAt,
      actor,
      action: existing ? "catalog.update" : "catalog.create",
      entityType: "catalog",
      entityId: entry.id,
      patientId: "",
      description: `${existing ? "تعديل" : "إضافة"} اختيار في ${catalogCategories[category].label}: ${entry.label}`,
      changes: ["label", "aliases", "active", "pinned"],
    });
    await persistStructuredState(
      id,
      state,
      previous,
      entryChanges(category, entry, catalog.index),
    );
    return { entry, created: !existing };
  });
}

/** Called inside the existing clinic write lock; committed with the prescription. */
export async function prepareCatalogAdditions(
  id: string,
  additions: { category: CatalogCategory; label: string }[],
) {
  const changes = new Map<string, string>();
  for (const category of [...new Set(additions.map((item) => item.category))]) {
    const catalog = await merged(id, category);
    const labels = new Set(
      catalog.entries.map((entry) => normalized(entry.label)),
    );
    const ids = [...catalog.index.ids];
    for (const addition of additions.filter(
      (item) => item.category === category,
    )) {
      const label = addition.label.trim();
      if (!label || labels.has(normalized(label))) continue;
      labelValue(label, category);
      const entry: CatalogEntry = {
        id: randomUUID(),
        category,
        label,
        aliases: [],
        detail: "",
        active: true,
        pinned: false,
        source: "custom",
        updatedAt: new Date().toISOString(),
      };
      changes.set(`catalogs/${category}/${entry.id}.json`, json(entry));
      ids.push(entry.id);
      labels.add(normalized(label));
    }
    if (ids.length !== catalog.index.ids.length)
      changes.set(
        `catalogs/${category}/index.json`,
        json({ version: 1, revision: catalog.index.revision + 1, ids }),
      );
  }
  return changes;
}
export async function exportCatalogOverrides(id: string) {
  const groups = await Promise.all(
    (Object.keys(catalogCategories) as CatalogCategory[]).map((category) =>
      overrides(id, category),
    ),
  );
  return groups.flatMap((group) => group.entries);
}

export async function mergeCatalogTransfer(
  id: string,
  incoming: CatalogEntry[],
  issuedAt: string,
  actor: string,
) {
  const state = await loadStructuredState(id);
  const previous = structuredClone(state);
  const markerPath = path.join(
    instanceDirectory(id),
    "catalogs",
    "import.json",
  );
  if (await exists(markerPath)) {
    const marker = await readJson<{ issuedAt: string }>(markerPath);
    if (marker.issuedAt > issuedAt)
      throw new ClinicError("ملف القوائم أقدم من آخر تحديث مطبّق.");
    if (marker.issuedAt === issuedAt) return 0;
  }
  const changes = new Map<string, string>();
  const seen = new Set<string>();
  for (const entry of incoming) {
    categoryValue(entry.category);
    validateId(entry.id);
    labelValue(entry.label, entry.category);
    if (
      !Array.isArray(entry.aliases) ||
      entry.aliases.length > 40 ||
      entry.aliases.some(
        (value) => typeof value !== "string" || value.length > 160,
      ) ||
      typeof entry.detail !== "string" ||
      entry.detail.length > 500 ||
      typeof entry.active !== "boolean" ||
      typeof entry.pinned !== "boolean" ||
      !["builtin", "custom"].includes(entry.source) ||
      !Number.isFinite(Date.parse(entry.updatedAt))
    )
      throw new ClinicError("ملف القوائم يحتوي على اختيار غير صالح.");
    const key = `${entry.category}:${normalized(entry.label)}`;
    if (seen.has(key))
      throw new ClinicError("ملف القوائم يحتوي على اختيارات مكررة.");
    seen.add(key);
  }
  for (const category of [
    ...new Set(incoming.map((entry) => entry.category)),
  ]) {
    const catalog = await merged(id, category);
    const ids = new Set(catalog.index.ids);
    for (const entry of incoming.filter((item) => item.category === category)) {
      // Preserve local additions. A matching name is consolidated without deleting its original record.
      for (const local of catalog.entries.filter(
        (item) =>
          item.id !== entry.id &&
          item.active &&
          normalized(item.label) === normalized(entry.label),
      )) {
        changes.set(
          `catalogs/${category}/${local.id}.json`,
          json({ ...local, active: false, updatedAt: issuedAt }),
        );
        ids.add(local.id);
      }
      changes.set(`catalogs/${category}/${entry.id}.json`, json(entry));
      ids.add(entry.id);
    }
    changes.set(
      `catalogs/${category}/index.json`,
      json({ version: 1, revision: catalog.index.revision + 1, ids: [...ids] }),
    );
  }
  changes.set(
    "catalogs/import.json",
    json({ issuedAt, count: incoming.length }),
  );
  state.activity.unshift({
    id: randomUUID(),
    at: new Date().toISOString(),
    actor,
    action: "catalog.import",
    entityType: "catalog",
    entityId: "",
    patientId: "",
    description: `استيراد تحديث قوائم موقّع: ${incoming.length} اختيار`,
    changes: ["catalogs"],
  });
  await persistStructuredState(id, state, previous, changes);
  return incoming.length;
}

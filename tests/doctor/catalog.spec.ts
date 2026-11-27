import {
  test,
  expect,
  request as newRequest,
  type APIRequestContext,
} from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { CatalogEntry } from "../../src/lib/catalog/types";

const password = "Local-Owner-Test-2026!";
async function owner(request: APIRequestContext) {
  const status = await (await request.get("/api/admin/session")).json();
  const response = await request.post("/api/admin/session", {
    data: {
      action: status.configured ? "login" : "setup",
      name: "مالك الاختبارات",
      password,
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}
test.beforeEach(async ({ request, page }) => {
  await owner(request);
  await page.context().addCookies((await request.storageState()).cookies);
});

test("catalog additions persist separately, normalize duplicates and respect clinic and owner permissions", async ({
  request,
  baseURL,
}) => {
  const id = `catalog-${Date.now().toString(36)}`;
  expect(
    (
      await request.post("/api/admin/instances", {
        data: {
          id,
          name: "عيادة اختبار القوائم",
          doctorName: "د. قوائم",
          specialty: "الباطنة",
          plan: "professional",
          status: "active",
          expiresOn: "",
          password: "Catalog-Doctor-2026!",
        },
      })
    ).status(),
  ).toBe(201);
  const doctor = await newRequest.newContext({ baseURL });
  try {
    expect(
      (
        await doctor.post(`/api/clinics/${id}/session`, {
          data: { action: "login", password: "Catalog-Doctor-2026!" },
        })
      ).ok(),
    ).toBeTruthy();
    const common = await (
      await doctor.get(
        `/api/clinics/${id}/catalog?category=medications&q=${encodeURIComponent("باراسيتامول")}`,
      )
    ).json();
    expect(common.activeTotal).toBeGreaterThan(9000);
    expect(
      common.items.some((entry: CatalogEntry) =>
        /acetaminophen/i.test(entry.label),
      ),
    ).toBe(true);
    const results = await Promise.all(
      ["Catalog medicine test", " Catalog medicine test "].map((label) =>
        doctor.post(`/api/clinics/${id}/catalog`, {
          data: { category: "medications", label },
        }),
      ),
    );
    expect(results.map((result) => result.status()).sort()).toEqual([200, 201]);
    const entry: CatalogEntry = (await results[0].json()).entry;
    const file = JSON.parse(
      await readFile(
        path.join(
          process.env.CLINIC_TEST_DATA_DIR!,
          "instances",
          id,
          "catalogs",
          "medications",
          `${entry.id}.json`,
        ),
        "utf8",
      ),
    );
    expect(file.label).toBe("Catalog medicine test");
    expect(
      (await doctor.get("/api/admin/catalogs?category=medications")).status(),
    ).toBe(401);
    expect(
      (
        await doctor.get("/api/clinics/local/catalog?category=medications")
      ).status(),
    ).toBe(401);
    expect(
      (
        await (
          await request.get(
            "/api/clinics/local/catalog?category=medications&q=Catalog%20medicine%20test",
          )
        ).json()
      ).total,
    ).toBe(0);
    const forged = await doctor.post(`/api/clinics/${id}/catalog`, {
      data: { ...entry, label: entry.label, active: false, pinned: true },
    });
    expect((await forged.json()).entry.active).toBe(true);
    const changed = await request.post("/api/admin/catalogs", {
      data: {
        ...entry,
        clinicId: id,
        label: "Catalog medicine updated",
        expectedUpdatedAt: entry.updatedAt,
      },
    });
    expect(changed.ok(), await changed.text()).toBeTruthy();
    expect(
      (
        await request.post("/api/admin/catalogs", {
          data: {
            ...entry,
            clinicId: id,
            label: "stale",
            expectedUpdatedAt: entry.updatedAt,
          },
        })
      ).status(),
    ).toBe(409);
    const latest = (await changed.json()).entry;
    expect(
      (
        await request.post("/api/admin/catalogs", {
          data: {
            ...latest,
            clinicId: id,
            active: false,
            expectedUpdatedAt: latest.updatedAt,
          },
        })
      ).ok(),
    ).toBeTruthy();
    expect(
      (
        await (
          await doctor.get(
            `/api/clinics/${id}/catalog?category=medications&q=Catalog%20medicine`,
          )
        ).json()
      ).total,
    ).toBe(0);
  } finally {
    await doctor.dispose();
  }
});

test("searchable prescriptions support quick selection, custom choices, keyboard and dialog pickers", async ({
  page,
  request,
}) => {
  const state = await (await request.get("/api/clinics/local/state")).json();
  const patientId = state.patients[0].id;
  await page.goto(`/c/local/dashboard/visits/new?patient=${patientId}`);
  const quick = page.getByRole("combobox", {
    name: "ابحث وأضف دواء للوصفة",
    exact: true,
  });
  await quick.fill("باراسيتامول");
  const option = page
    .getByRole("option")
    .filter({ hasText: /acetaminophen \(oral pill\)/i })
    .first();
  await expect(option).toBeVisible();
  const chosen = await option.locator("strong").innerText();
  await quick.press("Enter");
  await expect(
    page.getByRole("combobox", { name: "اسم الدواء 1", exact: true }),
  ).toHaveValue(chosen);
  await page.getByRole("option", { name: "قرص واحد", exact: true }).click();
  await page.getByRole("combobox", { name: "التكرار 1", exact: true }).click();
  await page.getByRole("option", { name: "مرتين يوميًا", exact: true }).click();
  await page.getByRole("combobox", { name: "المدة 1", exact: true }).click();
  await page.getByRole("option", { name: "7 أيام", exact: true }).click();
  await page
    .getByRole("combobox", { name: "إضافة شكوى من القائمة", exact: true })
    .fill("صداع");
  await page.getByRole("option", { name: "صداع", exact: true }).click();
  await expect(
    page.getByLabel("سبب الزيارة والشكوى الرئيسية", { exact: true }),
  ).toHaveValue("صداع");
  await page
    .getByRole("combobox", { name: "إضافة تشخيص من القائمة", exact: true })
    .fill("ارتفاع ضغط");
  await page
    .getByRole("option", { name: "ارتفاع ضغط الدم", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "إضافة تحليل أو أشعة", exact: true })
    .fill("CBC");
  await page.getByRole("option").filter({ hasText: "صورة دم كاملة" }).click();
  await expect(
    page.getByLabel("خطة العلاج والتعليمات", { exact: true }),
  ).toHaveValue(/CBC/);
  const custom = `دواء سريع ${Date.now()}`;
  await quick.fill(custom);
  await page
    .getByRole("button", { name: `إضافة «${custom}» للقائمة`, exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "الجرعة 2", exact: true })
    .fill("جرعة مخصصة للاختبار");
  await page
    .getByRole("combobox", { name: "التكرار 2", exact: true })
    .fill("تكرار مخصص للاختبار");
  await page
    .getByRole("combobox", { name: "المدة 2", exact: true })
    .fill("مدة مخصصة للاختبار");
  await page.getByRole("button", { name: "حفظ مسودة", exact: true }).click();
  await expect(page).toHaveURL(/\/visits\/[a-f0-9-]+$/);
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "اسم الدواء 2", exact: true }),
  ).toHaveValue(custom);
  const remembered = await (
    await request.get(
      `/api/clinics/local/catalog?category=dosages&q=${encodeURIComponent("جرعة مخصصة للاختبار")}`,
    )
  ).json();
  expect(remembered.items[0].label).toBe("جرعة مخصصة للاختبار");
  const backup = await (await request.get("/api/clinics/local/backup")).json();
  expect(
    backup.catalogs.some((entry: CatalogEntry) => entry.label === custom),
  ).toBe(true);
  await page.goto("/c/local/dashboard/patients");
  await page
    .getByRole("button", { name: "إضافة مريض", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "إضافة حساسية من القائمة", exact: true })
    .fill("البنسلين");
  const allergy = page.getByRole("option", { name: "البنسلين", exact: true });
  await expect(allergy).toBeVisible();
  await allergy.click();
  await expect(dialog.getByLabel("الحساسيات", { exact: true })).toHaveValue(
    "البنسلين",
  );
  await dialog.getByRole("button", { name: "إلغاء", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/c/local/dashboard/visits/new?patient=${patientId}`);
  const mobile = page.getByRole("combobox", {
    name: "ابحث وأضف دواء للوصفة",
    exact: true,
  });
  await mobile.fill("amoxicillin");
  await expect(
    page.getByRole("listbox", { name: "الأدوية", exact: true }),
  ).toBeVisible();
  const bounds = await page
    .locator(".dr-catalog-menu:popover-open")
    .boundingBox();
  const inputBounds = await mobile.boundingBox();
  expect(
    bounds && inputBounds && Math.abs(bounds.x - inputBounds.x) < 2,
  ).toBeTruthy();
  expect(
    bounds &&
      bounds.x >= 0 &&
      bounds.x + bounds.width <= 390 &&
      bounds.y >= 0 &&
      bounds.y + bounds.height <= 844,
  ).toBeTruthy();
  await page.screenshot({ path: "artifacts/catalog-doctor-mobile.png" });
  await mobile.press("ArrowDown");
  await mobile.press("Enter");
  await expect(
    page.getByRole("combobox", { name: "اسم الدواء 1", exact: true }),
  ).not.toHaveValue("");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("owner edits names, synonyms and availability without changing previous prescriptions", async ({
  page,
  request,
}) => {
  const alias = `Managed-catalog-${Date.now()}`;
  const label = `دواء إدارة ${Date.now()}`;
  await page.goto("/admin/catalogs");
  await page.getByRole("button", { name: "إضافة اختيار", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("اسم الاختيار", { exact: true }).fill(label);
  await dialog.getByLabel("أسماء بديلة للبحث", { exact: true }).fill(alias);
  await dialog.getByLabel("إظهار في أول القائمة", { exact: true }).check();
  await dialog
    .getByRole("button", { name: "حفظ الاختيار", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("textbox", { name: "البحث في القوائم", exact: true })
    .fill(alias);
  await expect(
    page.getByRole("heading", { name: label, exact: true }),
  ).toBeVisible();
  const managed = (
    await (
      await request.get(
        `/api/admin/catalogs?clinicId=local&category=medications&q=${encodeURIComponent(alias)}`,
      )
    ).json()
  ).items[0];
  expect(
    (
      await request.post("/api/admin/catalogs", {
        data: {
          ...managed,
          clinicId: "local",
          detail: "تعديل من نافذة أخرى",
          expectedUpdatedAt: managed.updatedAt,
        },
      })
    ).ok(),
  ).toBeTruthy();
  await page.getByRole("button", { name: "تحديث النسخ", exact: true }).click();
  await expect(
    page.getByText("تعديل من نافذة أخرى", { exact: true }),
  ).toBeVisible();
  const state = await (await request.get("/api/clinics/local/state")).json();
  const saved = await request.post("/api/clinics/local/actions", {
    data: {
      action: "visit.save",
      payload: {
        patientId: state.patients[0].id,
        date: new Date().toLocaleDateString("en-CA", {
          timeZone: "Africa/Cairo",
        }),
        status: "draft",
        vitals: {},
        medications: [{ name: label, dosage: "", frequency: "", duration: "" }],
      },
    },
  });
  expect(saved.ok(), await saved.text()).toBeTruthy();
  const visitId = (await saved.json()).visits[0].id;
  await page
    .getByRole("button", { name: `تعديل ${label}`, exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("اسم الاختيار", { exact: true })
    .fill(`${label} معدل`);
  await dialog
    .getByRole("button", { name: "حفظ الاختيار", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: `${label} معدل`, exact: true }),
  ).toBeVisible();
  const after = await (await request.get("/api/clinics/local/state")).json();
  expect(
    after.visits.find((visit: { id: string }) => visit.id === visitId)
      .medications[0].name,
  ).toBe(label);
  await page
    .getByRole("button", { name: `إيقاف ${label} معدل`, exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (
          await (
            await request.get(
              `/api/clinics/local/catalog?category=medications&q=${encodeURIComponent(alias)}`,
            )
          ).json()
        ).total,
    )
    .toBe(0);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const category of [
    "medications",
    "dosages",
    "diagnoses",
    "investigations",
  ]) {
    await page
      .getByRole("combobox", { name: "نوع القائمة", exact: true })
      .selectOption(category);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      category,
    ).toBe(true);
  }
  await page
    .getByRole("combobox", { name: "نوع القائمة", exact: true })
    .selectOption("medications");
  await page
    .getByRole("textbox", { name: "البحث في القوائم", exact: true })
    .clear();
  await expect(page.locator(".am-catalog-list>article").first()).toBeVisible();
  await page.screenshot({
    path: "artifacts/catalog-admin-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = "auto";
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: "artifacts/catalog-admin-desktop.png",
    fullPage: true,
  });
});

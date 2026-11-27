import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  addDays,
  cairoToday,
  type ClinicState,
  type Patient,
} from "../../src/lib/clinic/types";
import { searchPatientOptions } from "../../src/lib/clinic/patient-search";

test.beforeEach(async ({ request, page }) => {
  const status = await (await request.get("/api/admin/session")).json();
  const login = await request.post("/api/admin/session", {
    data: {
      action: status.configured ? "login" : "setup",
      name: "مالك الاختبارات",
      password: "Local-Owner-Test-2026!",
    },
  });
  expect(login.ok(), await login.text()).toBeTruthy();
  await page.context().addCookies((await request.storageState()).cookies);
});

test("patient search scans large lists in cancellable batches and finds late matches", async ({
  request,
}) => {
  const state: ClinicState = await (
    await request.get("/api/clinics/local/state")
  ).json();
  const template = state.patients[0];
  const patients = Array.from({ length: 100_000 }, (_, index): Patient => ({
    ...template,
    id: String(index),
    name: `مريض بيانات كبيرة ${index}`,
    fileNumber: `PERF-${index}`,
    phone: `010${String(index).padStart(8, "0")}`,
    archived: false,
  }));
  patients[99_999] = {
    ...patients[99_999],
    name: "أَحمَد يَحيى",
    phone: "01012345678",
  };
  const started = performance.now();
  const late = await searchPatientOptions(
    patients,
    "احمد يحيي",
    new AbortController().signal,
  );
  expect(late.items.map((item) => item.id)).toEqual(["99999"]);
  const phone = await searchPatientOptions(
    patients,
    "٠١٠١٢٣٤٥٦٧٨",
    new AbortController().signal,
  );
  expect(phone.items.map((item) => item.id)).toEqual(["99999"]);
  const broad = await searchPatientOptions(
    patients,
    "مريض",
    new AbortController().signal,
  );
  expect(broad.items).toHaveLength(20);
  expect(broad.more).toBe(true);
  const controller = new AbortController();
  const pending = searchPatientOptions(
    patients,
    "بلا نتائج",
    controller.signal,
  );
  controller.abort();
  expect((await pending).items).toHaveLength(0);
  console.log(
    `100,000 synthetic patients: late name/phone matches, bounded results and cancellation in ${Math.round(performance.now() - started)}ms`,
  );
});

test("booking patient search bounds rendered results, handles keyboard and mobile, and rejects unselected text", async ({
  page,
  request,
}) => {
  const state: ClinicState = await (
    await request.get("/api/clinics/local/state")
  ).json();
  const patients = Array.from({ length: 10_000 }, (_, index): Patient => ({
    ...state.patients[0],
    id: `picker-${index}`,
    name: `مريض تجربة القائمة ${index}`,
    fileNumber: `SEARCH-${index}`,
    phone: `010${String(index).padStart(8, "0")}`,
    archived: false,
  }));
  patients[9998] = {
    ...patients[9998],
    name: "أَحمَد يحيى",
    phone: "01112345678",
  };
  patients[9999] = {
    ...patients[9999],
    name: "أَحمَد يحيى",
    phone: "01212345678",
  };
  patients.push({
    ...patients[9999],
    id: "archived",
    name: "أحمد يحيى مؤرشف",
    archived: true,
  });
  await page.route("**/api/clinics/local/state", (route) =>
    route.fulfill({ json: { ...state, patients } }),
  );
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/c/local/dashboard/appointments");
  await page.getByRole("button", { name: "حجز موعد", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const picker = dialog.getByRole("combobox", { name: "المريض", exact: true });
  const options = page.locator(".dr-patient-options [role=option]");
  await picker.click();
  await expect(options).toHaveCount(0);
  await expect(
    page.getByText("اكتب حرفين على الأقل للبحث عن مريض.", { exact: true }),
  ).toBeVisible();
  await picker.fill("م");
  await expect(options).toHaveCount(0);
  await picker.fill("مريض");
  await expect(options).toHaveCount(20);
  await expect(
    page.getByText("أول ٢٠ نتيجة. اكتب تفاصيل أكثر لتضييق البحث.", {
      exact: true,
    }),
  ).toBeVisible();
  await picker.fill("احمد يحيي");
  await expect(options).toHaveCount(2);
  await expect(options.nth(1)).toContainText("01212345678");
  await picker.press("ArrowDown");
  await picker.press("Enter");
  await expect(picker).toHaveValue("أَحمَد يحيى");
  await expect(dialog.locator(".dr-patient-selected")).toContainText(
    "SEARCH-9999",
  );
  await picker.fill("اسم غير موجود");
  await expect(dialog.locator(".dr-patient-selected")).toHaveCount(0);
  await expect(options).toHaveCount(0);
  await expect(
    page.getByText("لا توجد نتائج مطابقة. جرّب الاسم أو الهاتف أو رقم الملف.", {
      exact: true,
    }),
  ).toBeVisible();
  expect(
    await picker.evaluate((input: HTMLInputElement) => input.validity.valid),
  ).toBe(false);
  await dialog
    .getByRole("button", { name: "تأكيد الموعد", exact: true })
    .click();
  await expect(dialog).toBeVisible();
  await picker.fill("٠١١١٢٣٤٥٦٧٨");
  await expect(options).toHaveCount(1);
  await options.first().click();
  await expect(picker).toHaveValue("أَحمَد يحيى");
  expect(
    await picker.evaluate((input: HTMLInputElement) => input.validity.valid),
  ).toBe(true);
  await picker.press("Tab");
  await dialog.getByRole("button", { name: "مسح اختيار المريض" }).click();
  await picker.fill("SEARCH-9998");
  await expect(options).toHaveCount(1);
  await page.screenshot({
    path: "artifacts/appointment-patient-search-desktop.png",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await picker.fill("احمد");
  await expect(options).toHaveCount(2);
  const bounds = await page.locator(".dr-patient-menu").boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/appointment-patient-search-mobile.png",
  });
  await options.first().click();
  await expect(dialog.locator(".dr-patient-selected")).toContainText(
    "SEARCH-9998",
  );
  await picker.click();
  await expect(picker).toHaveAttribute("aria-expanded", "true");
  await picker.press("Escape");
  await expect(page.locator(".dr-patient-menu")).toHaveCount(0);
  await expect(dialog).toBeVisible();
  expect(errors).toEqual([]);
});

test("searched patient bookings persist and stay selected when editing an appointment", async ({
  page,
  request,
}) => {
  const response = await request.post("/api/clinics/local/actions", {
    data: {
      action: "patient.create",
      payload: {
        name: `مريض حجز بالبحث ${randomUUID().slice(0, 8)}`,
        phone: "01022224444",
        gender: "male",
      },
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const state: ClinicState = await response.json();
  const patient = state.patients.at(-1)!;
  let date = addDays(cairoToday(), 21);
  while (
    !state.settings.workingDays.includes(
      new Date(`${date}T12:00:00Z`).getUTCDay(),
    )
  )
    date = addDays(date, 1);
  await page.goto("/c/local/dashboard/appointments");
  await page.getByRole("button", { name: "حجز موعد", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "المريض", exact: true })
    .fill(patient.fileNumber);
  await page.getByRole("option").filter({ hasText: patient.name }).click();
  await dialog.getByLabel("تاريخ الموعد").fill(date);
  await dialog.getByLabel("وقت الموعد").fill(state.settings.dayStart);
  await dialog
    .getByRole("button", { name: "تأكيد الموعد", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  const persisted: ClinicState = await (
    await request.get("/api/clinics/local/state")
  ).json();
  expect(
    persisted.appointments.some(
      (appointment) =>
        appointment.patientId === patient.id && appointment.date === date,
    ),
  ).toBe(true);
  await page.getByLabel("تاريخ العرض").fill(date);
  await page
    .getByRole("row")
    .filter({ hasText: patient.name })
    .getByRole("button", { name: `تعديل موعد ${patient.name}`, exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("combobox", { name: "المريض", exact: true }),
  ).toHaveValue(patient.name);
  await expect(dialog.locator(".dr-patient-selected")).toContainText(
    patient.fileNumber,
  );
  await dialog
    .getByRole("button", { name: "حفظ التعديلات", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
});

test("booking creates a patient in a second dialog, selects it and preserves the appointment draft", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 1050 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const before: ClinicState = await (
    await request.get("/api/clinics/local/state")
  ).json();
  let date = addDays(cairoToday(), 42);
  while (
    !before.settings.workingDays.includes(
      new Date(`${date}T12:00:00Z`).getUTCDay(),
    )
  )
    date = addDays(date, 1);
  const name = `مريض مضاف من الحجز ${randomUUID()
    .replace(/[^a-z]/g, "")
    .slice(0, 8)}`;
  await page.goto("/c/local/dashboard/appointments");
  await page.getByRole("button", { name: "حجز موعد", exact: true }).click();
  const booking = page.getByRole("dialog", {
    name: "حجز موعد جديد",
    exact: true,
  });
  await booking.getByLabel("تاريخ الموعد").fill(date);
  await booking.getByLabel("وقت الموعد").fill(before.settings.dayStart);
  await booking.getByLabel("مدة الموعد").selectOption("45");
  await booking.getByLabel("نوع الزيارة").selectOption("follow_up");
  await booking
    .getByLabel("ملاحظات الحجز")
    .fill("مسودة موعد محفوظة أثناء إضافة المريض");
  await booking
    .getByRole("combobox", { name: "المريض", exact: true })
    .fill(name);
  await expect(
    page.getByText("لا توجد نتائج مطابقة. جرّب الاسم أو الهاتف أو رقم الملف.", {
      exact: true,
    }),
  ).toBeVisible();
  await booking
    .getByRole("button", { name: "إضافة مريض جديد", exact: true })
    .click();
  const patientDialog = page.getByRole("dialog", {
    name: "ملف مريض جديد",
    exact: true,
  });
  await expect(patientDialog.getByLabel("الاسم الكامل")).toHaveValue(name);
  await expect(page.locator(".dr-patient-menu")).toHaveCount(0);
  await patientDialog.getByLabel("رقم الهاتف").fill("123");
  await patientDialog
    .getByRole("button", { name: "إنشاء ملف المريض", exact: true })
    .click();
  await expect(patientDialog.getByRole("alert")).toContainText(
    "رقم الهاتف غير صحيح",
  );
  await expect(patientDialog).toBeVisible();
  await patientDialog.getByLabel("رقم الهاتف").fill("01045678888");
  await patientDialog.screenshot({
    path: "artifacts/booking-new-patient-dialog.png",
  });
  await patientDialog
    .getByRole("button", { name: "إنشاء ملف المريض", exact: true })
    .click();
  await expect(patientDialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/dashboard\/appointments$/);
  await expect(
    booking.getByRole("combobox", { name: "المريض", exact: true }),
  ).toHaveValue(name);
  await expect(booking.locator(".dr-patient-selected")).toContainText(
    "01045678888",
  );
  await expect(booking.getByLabel("تاريخ الموعد")).toHaveValue(date);
  await expect(booking.getByLabel("وقت الموعد")).toHaveValue(
    before.settings.dayStart,
  );
  await expect(booking.getByLabel("مدة الموعد")).toHaveValue("45");
  await expect(booking.getByLabel("نوع الزيارة")).toHaveValue("follow_up");
  await expect(booking.getByLabel("ملاحظات الحجز")).toHaveValue(
    "مسودة موعد محفوظة أثناء إضافة المريض",
  );
  const afterPatient: ClinicState = await (
    await request.get("/api/clinics/local/state")
  ).json();
  expect(afterPatient.patients).toHaveLength(before.patients.length + 1);
  expect(afterPatient.appointments).toHaveLength(before.appointments.length);
  const patient = afterPatient.patients.find((item) => item.name === name)!;
  expect(patient.phone).toBe("01045678888");
  await booking.screenshot({
    path: "artifacts/booking-new-patient-selected.png",
  });
  await booking
    .getByRole("button", { name: "تأكيد الموعد", exact: true })
    .click();
  await expect(booking).toHaveCount(0);
  await page.reload();
  const saved: ClinicState = await (
    await request.get("/api/clinics/local/state")
  ).json();
  expect(
    saved.appointments.find((item) => item.patientId === patient.id),
  ).toMatchObject({
    patientId: patient.id,
    date,
    time: before.settings.dayStart,
    duration: 45,
    type: "follow_up",
    notes: "مسودة موعد محفوظة أثناء إضافة المريض",
  });
  expect(errors).toEqual([]);
});

test("cancelling a new patient restores the booking on mobile and phone searches prefill the phone", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const before: ClinicState = await (
    await request.get("/api/clinics/local/state")
  ).json();
  const patient = before.patients.find((item) => !item.archived)!;
  await page.goto("/c/local/dashboard/appointments");
  await page.getByRole("button", { name: "حجز موعد", exact: true }).click();
  const booking = page.getByRole("dialog", {
    name: "حجز موعد جديد",
    exact: true,
  });
  const picker = booking.getByRole("combobox", { name: "المريض", exact: true });
  await picker.fill(patient.fileNumber);
  await page
    .getByRole("option")
    .filter({ hasText: patient.name })
    .first()
    .click();
  await booking
    .getByLabel("ملاحظات الحجز")
    .fill("لا تضيع عند إلغاء إضافة مريض");
  await booking
    .getByRole("button", { name: "إضافة مريض جديد", exact: true })
    .click();
  let patientDialog = page.getByRole("dialog", {
    name: "ملف مريض جديد",
    exact: true,
  });
  await expect(patientDialog.getByLabel("الاسم الكامل")).toHaveValue("");
  await patientDialog.getByLabel("الاسم الكامل").fill("بيانات غير محفوظة");
  await patientDialog.getByLabel("الاسم الكامل").press("Escape");
  await expect(patientDialog).toHaveCount(0);
  await expect(picker).toHaveValue(patient.name);
  await expect(booking.getByLabel("ملاحظات الحجز")).toHaveValue(
    "لا تضيع عند إلغاء إضافة مريض",
  );
  expect(await page.evaluate(() => document.body.style.overflow)).toBe(
    "hidden",
  );
  await booking
    .getByRole("button", { name: "مسح اختيار المريض", exact: true })
    .click();
  await picker.fill("٠١٠٩٩٨٨٧٧٦٦");
  await booking
    .getByRole("button", { name: "إضافة مريض جديد", exact: true })
    .click();
  patientDialog = page.getByRole("dialog", {
    name: "ملف مريض جديد",
    exact: true,
  });
  await expect(patientDialog.getByLabel("رقم الهاتف")).toHaveValue(
    "01099887766",
  );
  await expect(patientDialog.getByLabel("الاسم الكامل")).toHaveValue("");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(patientDialog).toHaveCSS("opacity", "1");
  await page.screenshot({ path: "artifacts/booking-new-patient-mobile.png", animations: "disabled" });
  await patientDialog
    .getByRole("button", { name: "إلغاء", exact: true })
    .click();
  await expect(patientDialog).toHaveCount(0);
  await expect(picker).toHaveValue("٠١٠٩٩٨٨٧٧٦٦");
  await expect(booking.getByLabel("ملاحظات الحجز")).toHaveValue(
    "لا تضيع عند إلغاء إضافة مريض",
  );
  await booking.getByRole("button", { name: "إلغاء", exact: true }).click();
  await expect(booking).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
  const after: ClinicState = await (
    await request.get("/api/clinics/local/state")
  ).json();
  expect(after.patients).toHaveLength(before.patients.length);
  expect(after.appointments).toHaveLength(before.appointments.length);
});

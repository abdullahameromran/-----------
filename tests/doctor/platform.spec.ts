import {
  test,
  expect,
  request as newRequest,
  type APIRequestContext,
} from "@playwright/test";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { ClinicState } from "../../src/lib/clinic/types";

const password = "Local-Owner-Test-2026!";
const customerPassword = "Customer-Clinic-Test-2026!";
const root = () => process.env.CLINIC_TEST_DATA_DIR!;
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
async function makeClinic(request: APIRequestContext, id: string) {
  const response = await request.post("/api/admin/instances", {
    data: {
      id,
      name: `عيادة ${id}`,
      doctorName: "د. اختبار النسخ",
      specialty: "الباطنة",
      contactName: "",
      phone: "",
      email: "",
      plan: "professional",
      status: "active",
      expiresOn: "",
      notes: "",
      password: customerPassword,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).instance;
}

test("legacy migration preserves records and attachment bytes in individual files", async ({
  request,
}) => {
  await owner(request);
  const legacy: ClinicState = JSON.parse(
    await readFile(path.join(root(), "legacy-v1", "database.json"), "utf8"),
  );
  const response = await request.get("/api/clinics/local/state");
  expect(response.ok()).toBeTruthy();
  const state: ClinicState = await response.json();
  for (const patient of legacy.patients)
    expect(state.patients.find((p) => p.id === patient.id)).toEqual(patient);
  for (const visit of legacy.visits)
    expect(state.visits.find((v) => v.id === visit.id)).toEqual(visit);
  const file = legacy.attachments[0];
  const bytes = await readFile(
    path.join(
      root(),
      "instances/local/patients",
      file.patientId,
      "attachments",
      file.id,
      "content.bin",
    ),
  );
  expect(bytes.toString()).toBe("Legacy fixture bytes.");
  const meta = JSON.parse(
    await readFile(path.join(root(), "instances/local/state.json"), "utf8"),
  );
  expect(meta.schemaVersion).toBe(2);
  expect(meta.patients).toBeUndefined();
});

test("owner UI creates an empty clinic, generates a shortcut and preserves instance-specific navigation", async ({
  page,
  request,
}) => {
  await owner(request);
  await page.context().addCookies((await request.storageState()).cookies);
  const id = `ui-${Date.now().toString(36)}`;
  await page.goto("/admin/instances");
  await page
    .getByRole("button", { name: "إنشاء نسخة جديدة", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("اسم العيادة", { exact: true })
    .fill("عيادة إنشاء من الإدارة");
  await dialog.getByLabel("رمز النسخة", { exact: false }).fill(id);
  await dialog
    .getByLabel("اسم الطبيب", { exact: true })
    .fill("د. إدارة الاختبار");
  await dialog.getByLabel("التخصص", { exact: true }).fill("طب الأسرة");
  await dialog
    .getByLabel("كلمة مرور الطبيب", { exact: false })
    .fill(customerPassword);
  await dialog
    .getByRole("button", { name: "إنشاء النسخة", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: "عيادة إنشاء من الإدارة", exact: true }),
  ).toBeVisible();
  const state = await (await request.get(`/api/clinics/${id}/state`)).json();
  expect(state.patients).toHaveLength(0);
  expect(state.visits).toHaveLength(0);
  const shortcut = await request.get(`/api/admin/instances/${id}/shortcut`);
  expect(shortcut.ok(), await shortcut.text()).toBeTruthy();
  if (process.platform === "win32")
    expect((await shortcut.body()).subarray(0, 4)).toEqual(
      Buffer.from([0x4c, 0, 0, 0]),
    );
  await page.goto(`/c/${id}/dashboard`);
  await page
    .getByRole("navigation", { name: "قائمة لوحة الطبيب" })
    .getByRole("link", { name: "المرضى", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/c/${id}/dashboard/patients$`));
  await page
    .getByRole("button", { name: "إضافة مريض", exact: true })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("الاسم الكامل")
    .fill("مريض نسخة منفصلة");
  await page.getByRole("dialog").getByLabel("رقم الهاتف").fill("01000005555");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "إنشاء ملف المريض", exact: true })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/c/${id}/dashboard/patients/[a-f0-9-]+$`),
  );
  const local = await (await request.get("/api/clinics/local/state")).json();
  expect(
    local.patients.some((p: { name: string }) => p.name === "مريض نسخة منفصلة"),
  ).toBe(false);
});

test("doctor sessions cannot read another clinic, manage owners or bypass suspension and expiration", async ({
  request,
  baseURL,
}) => {
  await owner(request);
  const id = `access-${Date.now().toString(36)}`;
  const other = `other-${Date.now().toString(36)}`;
  const instance = await makeClinic(request, id);
  await makeClinic(request, other);
  const doctor = await newRequest.newContext({ baseURL });
  try {
    expect((await doctor.get(`/api/clinics/${id}/state`)).status()).toBe(401);
    expect(
      (
        await doctor.post(`/api/clinics/${id}/session`, {
          data: { action: "login", password: customerPassword },
        })
      ).ok(),
    ).toBeTruthy();
    expect((await doctor.get(`/api/clinics/${id}/state`)).ok()).toBeTruthy();
    expect((await doctor.get(`/api/clinics/${other}/state`)).status()).toBe(
      401,
    );
    expect((await doctor.get("/api/local/state")).status()).toBe(401);
    expect((await doctor.get("/api/admin/instances")).status()).toBe(401);
    const stopped = await request.patch(`/api/admin/instances/${id}`, {
      data: {
        ...instance,
        action: "update",
        status: "suspended",
        expectedUpdatedAt: instance.updatedAt,
      },
    });
    expect(stopped.ok(), await stopped.text()).toBeTruthy();
    expect((await doctor.get(`/api/clinics/${id}/state`)).status()).toBe(403);
    const current = (await stopped.json()).instances.find(
      (item: { id: string }) => item.id === id,
    );
    const expired = await request.patch(`/api/admin/instances/${id}`, {
      data: {
        ...current,
        action: "update",
        status: "active",
        expiresOn: "2000-01-01",
        expectedUpdatedAt: current.updatedAt,
      },
    });
    expect(expired.ok()).toBeTruthy();
    expect((await doctor.get(`/api/clinics/${id}/state`)).status()).toBe(403);
    expect(
      (await request.get(`/api/admin/instances/${id}/backup`)).ok(),
    ).toBeTruthy();
    const reset = await request.patch(`/api/admin/instances/${other}`, {
      data: { action: "password", password: "Changed-Password-2026!" },
    });
    expect(reset.ok()).toBeTruthy();
    expect(
      (
        await doctor.post(`/api/clinics/${other}/session`, {
          data: { action: "login", password: customerPassword },
        })
      ).status(),
    ).toBe(401);
  } finally {
    await doctor.dispose();
  }
});

test("a prepared filesystem transaction is recovered before reading clinic records", async ({
  request,
}) => {
  await owner(request);
  const response = await request.get("/api/clinics/local/state");
  const state: ClinicState = await response.json();
  const id = randomUUID();
  const patient = { ...state.patients[0], notes: "Recovered transaction test" };
  const relative = `patients/${patient.id}/profile.json`;
  const transactionFolder = path.join(
    root(),
    "instances/local/.transactions",
    id,
  );
  await mkdir(path.dirname(path.join(transactionFolder, "after", relative)), {
    recursive: true,
  });
  await writeFile(
    path.join(transactionFolder, "after", relative),
    JSON.stringify(patient),
  );
  await writeFile(
    path.join(transactionFolder, "transaction.json"),
    JSON.stringify({
      version: 1,
      id,
      revision: state.revision + 1,
      createdAt: new Date().toISOString(),
      writes: [relative],
      deletes: [],
      originals: [],
    }),
  );
  const recovered: ClinicState = await (
    await request.get("/api/clinics/local/state")
  ).json();
  expect(recovered.patients.find((p) => p.id === patient.id)?.notes).toBe(
    "Recovered transaction test",
  );
});

test("owner screens fit mobile and owner setup cannot be repeated", async ({
  page,
  request,
}) => {
  await owner(request);
  await page.context().addCookies((await request.storageState()).cookies);
  expect(
    (
      await request.post("/api/admin/session", {
        data: { action: "setup", name: "مالك آخر", password },
      })
    ).status(),
  ).toBe(409);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const section of [
    "",
    "/instances",
    "/activity",
    "/storage",
    "/account",
  ]) {
    await page.goto(`/admin${section}`);
    await expect(
      page.getByRole("main").getByRole("heading", { level: 1 }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      section,
    ).toBeTruthy();
  }
  await page.goto("/admin");
  await expect(page.locator(".am-welcome")).toBeVisible();
  await page.screenshot({ path: "artifacts/admin-mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.screenshot({
    path: "artifacts/admin-desktop.png",
    fullPage: true,
  });
});

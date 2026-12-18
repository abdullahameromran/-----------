import { test, expect, request as playwrightRequest } from "@playwright/test";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  readdir,
  access,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import os from "node:os";
import { createServer } from "node:net";

const exec = promisify(execFile);
const password = "Offline-Doctor-2026!";
const exists = async (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

test("exported Windows package runs independently offline and accepts only its signed renewal files", async ({
  request,
  browser,
  page: admin,
}) => {
  test.skip(
    process.platform !== "win32",
    "The distribution includes the Windows runtime.",
  );
  test.setTimeout(300000);
  const configured = await (await request.get("/api/admin/session")).json();
  expect(
    (
      await request.post("/api/admin/session", {
        data: {
          action: configured.configured ? "login" : "setup",
          name: "مالك الاختبارات",
          password: "Local-Owner-Test-2026!",
        },
      })
    ).ok(),
  ).toBeTruthy();
  const unprepared = await request.get("/api/admin/instances/local/package");
  expect(unprepared.status()).toBe(400);
  const id = `offline-${Date.now().toString(36)}`;
  const created = await request.post("/api/admin/instances", {
    data: {
      id,
      name: "عيادة تعمل دون إنترنت",
      doctorName: "د. اختبار الحزمة",
      specialty: "نساء وتوليد",
      template: "obgyn",
      contactName: "",
      phone: "",
      email: "",
      plan: "professional",
      status: "active",
      expiresOn: "2098-12-31",
      notes: "",
      password,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  let instance = (await created.json()).instance;
  const seeded = await request.post("/api/admin/catalogs", {
    data: {
      clinicId: id,
      category: "medications",
      label: "Offline owner catalog entry",
      aliases: ["دواء المالك المحلي"],
      active: true,
      pinned: true,
    },
  });
  expect(seeded.ok(), await seeded.text()).toBeTruthy();
  let catalogEntry = (await seeded.json()).entry;
  const master = path.join(process.env.CLINIC_TEST_DATA_DIR!, "instances", id);
  const settings = JSON.parse(
    await readFile(path.join(master, "settings.json"), "utf8"),
  );
  const pendingId = randomUUID();
  const pending = path.join(master, ".transactions", pendingId);
  await mkdir(path.join(pending, "after"), { recursive: true });
  await writeFile(
    path.join(pending, "after", "settings.json"),
    JSON.stringify({ ...settings, clinicName: "عيادة بحفظ مستكمل" }),
  );
  await writeFile(
    path.join(pending, "transaction.json"),
    JSON.stringify({
      version: 1,
      id: pendingId,
      revision: 2,
      createdAt: new Date().toISOString(),
      writes: ["settings.json"],
      deletes: [],
      originals: [],
    }),
  );
  await admin.context().addCookies((await request.storageState()).cookies);
  await admin.goto("/admin/instances");
  const card = (code: string) => admin.locator(".am-instance-card").filter({ hasText: "WSL / " + code });
  await card("local").getByRole("button", { name: "حزمة تشغيل" }).click();
  await expect(card("local").getByRole("alert")).toContainText("كلمة مرور الطبيب");
  await expect(admin).toHaveURL(/\/admin\/instances$/);
  const outcome = Promise.race([
    admin.waitForEvent("download", { timeout: 240000 }),
    card(id).getByRole("alert").waitFor({ timeout: 240000 }).then(async () => {
      throw Error(await card(id).getByRole("alert").innerText());
    }),
  ]);
  await card(id).getByRole("button", { name: "حزمة تشغيل" }).click();
  const exported = await outcome;
  expect(exported.suggestedFilename()).toBe(`wisal-${id}-offline.zip`);
  // Extract outside the project so missing dependencies cannot resolve from its node_modules.
  const temporary = await mkdtemp(
    path.join(os.tmpdir(), "wisal-offline-test-"),
  );
  const archive = path.join(temporary, "client.zip");
  const destination = path.join(temporary, "نسخة العميل");
  await exported.saveAs(archive);
  expect(await readdir(path.join(process.env.CLINIC_TEST_DATA_DIR!, "system", "packages"))).toEqual([]);
  await exec(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath $env:TEST_ARCHIVE -DestinationPath $env:TEST_DESTINATION",
    ],
    { windowsHide: true, timeout: 120000, env: { ...process.env, TEST_ARCHIVE: archive, TEST_DESTINATION: destination } },
  );
  const folder = path.join(destination, `wisal-${id}`);
  const exe = path.join(folder, "Wisal.exe");
  const app = path.join(folder, "app");
  expect((await readdir(folder)).sort()).toEqual(["Wisal.exe", "app", "اقرأني-أولًا.txt"].sort());
  const binary = await readFile(exe);
  const pe = binary.readUInt32LE(0x3c);
  expect(binary.readUInt16LE(pe + 24 + 68)).toBe(2); // Windows GUI, no console
  expect(binary.includes((await readFile("public/wisal.ico")).subarray(-256))).toBe(true);
  const data = path.join(app, "data", "local-clinic");
  expect(await readdir(path.join(data, "instances"))).toEqual([id]);
  expect(await exists(path.join(data, "system", "owner.json"))).toBe(false);
  expect(
    await exists(path.join(data, "system", "licensing", "private.pem")),
  ).toBe(false);
  expect(await exists(path.join(app, ".env.local"))).toBe(false);
  expect(await exists(path.join(app, "runtime", "node.exe"))).toBe(true);
  expect(await readdir(path.join(app, "scripts"))).toEqual(["wisal-launcher.cjs"]);
  expect(
    JSON.parse(
      await readFile(path.join(data, "instances", id, "settings.json"), "utf8"),
    ).clinicName,
  ).toBe("عيادة بحفظ مستكمل");
  const initialLicense = JSON.parse(
    await readFile(path.join(data, "instances", id, "license.json"), "utf8"),
  );
  expect(initialLicense.payload).toMatchObject({
    clinicId: id, plan: "professional", status: "active", expiresOn: "2098-12-31",
  });
  // Both the previously saved port (owner test server) and 3000 are busy.
  const occupied = createServer(socket => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    occupied.on("error", (error: NodeJS.ErrnoException) =>
      ["EADDRINUSE", "EACCES"].includes(error.code || "") ? resolve() : reject(error));
    occupied.listen(3000, "127.0.0.1", resolve);
  });
  const portFile = path.join(data, "system", "port.json");
  await writeFile(portFile, JSON.stringify({ port: 3101 }));
  const processHandle = spawn(exe, ["--tray"], { cwd: temporary, windowsHide: true });
  async function readPort() {
    if (processHandle.exitCode !== null) throw Error("Wisal.exe exited " + processHandle.exitCode);
    return Number(JSON.parse(await readFile(portFile, "utf8")).port);
  }
  let port: number;
  try {
    await expect.poll(readPort, { timeout: 30000 }).not.toBe(3101);
    port = await readPort();
    expect(port).not.toBe(3000);
    await exec(exe, ["--tray"], { cwd: temporary, windowsHide: true, timeout: 5000 });
    expect(await readPort()).toBe(port);
  } catch (error) {
    processHandle.kill();
    throw error;
  } finally {
    if (occupied.listening) occupied.close();
  }
  const baseURL = `http://127.0.0.1:${port}`;
  const client = await playwrightRequest.newContext({ baseURL });
  const context = await browser.newContext();
  const errors: string[] = [];
  const external: string[] = [];
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).host === `127.0.0.1:${port}`)
      return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  try {
    await expect
      .poll(
        async () => {
          if (processHandle.exitCode !== null) throw new Error("Desktop app exited");
          return client.get("/api/health", { timeout: 1000 }).then(
            (r) => r.ok(),
            () => false,
          );
        },
        {
          timeout: 30000,
          message: "The extracted offline runtime must start by itself.",
        },
      )
      .toBe(true);
    const page = await context.newPage();
    page.on("pageerror", (problem) => errors.push(problem.message));
    await page.goto(`${baseURL}/admin`);
    await expect(page).toHaveURL(new RegExp(`/c/${id}/login$`));
    await expect(
      page.getByLabel("ملف التفعيل", { exact: true }),
    ).toBeAttached();
    await expect(
      page.getByRole("link", { name: "دخول مالك النظام" }),
    ).toHaveCount(0);
    await page.locator('input[name="password"]').fill(password);
    await page
      .getByRole("button", { name: "تسجيل الدخول", exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/c/${id}/dashboard$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator(".dr-loading")).toHaveCount(0);
    await expect(page.getByText("تقويم الولادات", { exact: true })).toBeVisible();
    expect((await client.get("/api/admin/instances")).status()).toBe(403);
    expect(
      (
        await client.post("/api/admin/session", {
          data: { action: "setup", name: "غير مسموح", password },
        })
      ).status(),
    ).toBe(403);
    expect((await client.get("/api/clinics/local/state")).status()).toBe(404);
    expect(
      (
        await client.post(`/api/clinics/${id}/session`, {
          data: { action: "login", password },
        })
      ).ok(),
    ).toBeTruthy();
    const saved = await client.post(`/api/clinics/${id}/actions`, {
      data: {
        action: "patient.create",
        payload: {
          name: "ملف محفوظ دون إنترنت",
          phone: "01000007777",
          gender: "male",
          dateOfBirth: "1991-01-01",
          bloodType: "O+",
          allergies: "",
          conditions: "",
          notes: "",
          address: "",
          email: "",
          emergencyContact: "",
        },
      },
    });
    expect(saved.ok(), await saved.text()).toBeTruthy();
    const packagedCatalog = await (
      await client.get(
        `/api/clinics/${id}/catalog?category=medications&q=Offline%20owner%20catalog`,
      )
    ).json();
    expect(packagedCatalog.items[0].label).toBe("Offline owner catalog entry");
    expect(packagedCatalog.activeTotal).toBeGreaterThan(9000);
    expect(
      (
        await client.post(`/api/clinics/${id}/catalog`, {
          data: {
            category: "medications",
            label: "Client local choice preserved",
          },
        })
      ).ok(),
    ).toBeTruthy();
    const patient = (await saved.json()).patients[0];
    expect(
      JSON.parse(
        await readFile(
          path.join(
            data,
            "instances",
            id,
            "patients",
            patient.id,
            "profile.json",
          ),
          "utf8",
        ),
      ).name,
    ).toBe("ملف محفوظ دون إنترنت");
    const tampered = structuredClone(initialLicense);
    tampered.payload.expiresOn = "2099-01-01";
    expect(
      (await client.post("/api/offline/license", { data: tampered })).status(),
    ).toBe(400);
    const wrong = structuredClone(initialLicense);
    wrong.payload.serial = "00000000-0000-0000-0000-000000000000";
    expect(
      (await client.post("/api/offline/license", { data: wrong })).status(),
    ).toBe(400);
    const stopped = await request.patch(`/api/admin/instances/${id}`, {
      data: {
        ...instance,
        action: "update",
        status: "suspended",
        expectedUpdatedAt: instance.updatedAt,
      },
    });
    expect(stopped.ok()).toBeTruthy();
    instance = (await stopped.json()).instances.find(
      (item: { id: string }) => item.id === id,
    );
    const stoppedLicense = await (
      await request.get(`/api/admin/instances/${id}/license`)
    ).json();
    // Offline clients keep working until the new file is physically imported.
    expect((await client.get(`/api/clinics/${id}/state`)).ok()).toBeTruthy();
    expect(
      (
        await client.post("/api/offline/license", { data: stoppedLicense })
      ).ok(),
    ).toBeTruthy();
    expect((await client.get(`/api/clinics/${id}/state`)).status()).toBe(403);
    expect(
      (
        await client.post("/api/offline/license", { data: initialLicense })
      ).status(),
    ).toBe(400);
    const renewed = await request.patch(`/api/admin/instances/${id}`, {
      data: {
        ...instance,
        action: "update",
        status: "active",
        expiresOn: "2099-01-01",
        expectedUpdatedAt: instance.updatedAt,
      },
    });
    expect(renewed.ok()).toBeTruthy();
    const newLicense = await (
      await request.get(`/api/admin/instances/${id}/license`)
    ).json();
    await writeFile(path.join(data, "instances", id, "license.json"), "{}");
    await page.goto(`${baseURL}/c/${id}/login`);
    await page.getByLabel("ملف التفعيل", { exact: true }).setInputFiles({
      name: `${id}.wisal-license.json`,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(newLicense)),
    });
    await expect(page).toHaveURL(new RegExp(`/c/${id}/dashboard$`));
    expect((await client.get(`/api/clinics/${id}/state`)).ok()).toBeTruthy();
    const oldCatalogs = await (
      await request.get(`/api/admin/catalogs/export?clinicId=${id}`)
    ).json();
    const changedCatalog = await request.post("/api/admin/catalogs", {
      data: {
        ...catalogEntry,
        clinicId: id,
        label: "Offline updated owner entry",
        expectedUpdatedAt: catalogEntry.updatedAt,
      },
    });
    expect(changedCatalog.ok(), await changedCatalog.text()).toBeTruthy();
    catalogEntry = (await changedCatalog.json()).entry;
    const catalogTransfer = await (
      await request.get(`/api/admin/catalogs/export?clinicId=${id}`)
    ).json();
    const forgedCatalog = {
      ...catalogTransfer,
      payload: catalogTransfer.payload + "A",
    };
    expect(
      (
        await client.post(`/api/clinics/${id}/catalog/import`, {
          data: forgedCatalog,
        })
      ).status(),
    ).toBe(400);
    await page.goto(`${baseURL}/c/${id}/dashboard/settings`);
    await page
      .getByLabel("ملف تحديث القوائم", { exact: true })
      .setInputFiles({
        name: `${id}.wisal-catalogs.json`,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(catalogTransfer)),
      });
    await expect(page.getByRole("status")).toContainText(
      "تم تطبيق تحديث القوائم",
    );
    expect(
      (
        await (
          await client.get(
            `/api/clinics/${id}/catalog?category=medications&q=Offline%20updated%20owner`,
          )
        ).json()
      ).items[0].label,
    ).toBe("Offline updated owner entry");
    expect(
      (
        await (
          await client.get(
            `/api/clinics/${id}/catalog?category=medications&q=Client%20local%20choice`,
          )
        ).json()
      ).total,
    ).toBe(1);
    expect(
      (
        await client.post(`/api/clinics/${id}/catalog/import`, {
          data: oldCatalogs,
        })
      ).status(),
    ).toBe(400);
    await page.screenshot({
      path: "artifacts/offline-activation.png",
      fullPage: true,
    });
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
    // Verify Unicode paths in the generated shortcut without opening a browser window.
    const shortcut = path.join(destination, "اختصار العميل.lnk");
    const launcher = path.join(app, "scripts", "wisal-launcher.cjs");
    await exec(
      path.join(app, "runtime", "node.exe"),
      [launcher, "install", id, String(port), shortcut],
      { windowsHide: true },
    );
    expect((await readFile(shortcut)).subarray(0, 4)).toEqual(
      Buffer.from([0x4c, 0, 0, 0]),
    );
    expect((await readFile(shortcut)).includes(Buffer.from("Wisal.exe", "utf16le"))).toBeTruthy();
    const ready = await exec(path.join(app, "runtime", "node.exe"),
      [launcher, "serve", id], { windowsHide: true, timeout: 10000 });
    expect(ready.stdout).toContain(`${baseURL}/c/${id}/dashboard`);
  } finally {
    processHandle.kill();
    await client.dispose();
    await context.close();
  }
});

import { test, expect, request as playwrightRequest } from "@playwright/test";
import { execFile, spawn, type ChildProcess } from "node:child_process";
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
      specialty: "طب الأسرة",
      contactName: "",
      phone: "",
      email: "",
      plan: "professional",
      status: "active",
      expiresOn: "",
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
  const exported = await request.get(`/api/admin/instances/${id}/package`, {
    timeout: 240000,
  });
  expect(
    exported.ok(),
    exported.ok() ? "" : await exported.text(),
  ).toBeTruthy();
  // Extract outside the project so missing dependencies cannot resolve from its node_modules.
  const temporary = await mkdtemp(
    path.join(os.tmpdir(), "wisal-offline-test-"),
  );
  const archive = path.join(temporary, "client.zip");
  const destination = path.join(temporary, "نسخة العميل");
  await writeFile(archive, await exported.body());
  const expandScript = path.join(temporary, "expand.ps1");
  await writeFile(
    expandScript,
    'param($Archive,$Destination)\n$ErrorActionPreference="Stop"\nExpand-Archive -LiteralPath $Archive -DestinationPath $Destination -Force\n',
  );
  await exec(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      expandScript,
      "-Archive",
      archive,
      "-Destination",
      destination,
    ],
    { windowsHide: true, timeout: 120000 },
  );
  const app = path.join(destination, `wisal-${id}`);
  const data = path.join(app, "data", "local-clinic");
  expect(await readdir(path.join(data, "instances"))).toEqual([id]);
  expect(await exists(path.join(data, "system", "owner.json"))).toBe(false);
  expect(
    await exists(path.join(data, "system", "licensing", "private.pem")),
  ).toBe(false);
  expect(await exists(path.join(app, ".env.local"))).toBe(false);
  expect(await exists(path.join(app, "runtime", "node.exe"))).toBe(true);
  expect(
    JSON.parse(
      await readFile(path.join(data, "instances", id, "settings.json"), "utf8"),
    ).clinicName,
  ).toBe("عيادة بحفظ مستكمل");
  const initialLicense = JSON.parse(
    await readFile(path.join(data, "instances", id, "license.json"), "utf8"),
  );
  const port = 3112;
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
  let processHandle: ChildProcess | undefined;
  let output = "";
  try {
    processHandle = spawn(
      path.join(app, "runtime", "node.exe"),
      [path.join(app, "start-server.cjs"), String(port)],
      {
        cwd: app,
        env: { ...process.env, CLINIC_DATA_DIR: data },
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    processHandle.stdout?.on("data", (chunk) => {
      output += chunk;
    });
    processHandle.stderr?.on("data", (chunk) => {
      output += chunk;
    });
    await expect
      .poll(
        async () => {
          if (processHandle?.exitCode !== null) throw new Error(output);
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
    const shortcut = path.join(temporary, "client.lnk");
    await exec(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        path.join(app, "scripts", "Create-WisalShortcut.ps1"),
        "-ClinicId",
        id,
        "-OutputPath",
        shortcut,
        "-Port",
        String(port),
      ],
      { windowsHide: true },
    );
    expect((await readFile(shortcut)).subarray(0, 4)).toEqual(
      Buffer.from([0x4c, 0, 0, 0]),
    );
  } finally {
    processHandle?.kill();
    await client.dispose();
    await context.close();
  }
});

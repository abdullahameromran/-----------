import { test, expect, request as api } from "@playwright/test";
import { addDays, cairoToday, type ClinicState } from "../../src/lib/clinic/types";
import { gestation, dueDate } from "../../src/lib/clinic/obstetrics";

test("pregnancy dating uses complete weeks and explicit dates across leap days", () => {
  const p = { lmp: "2024-02-29", manualDue: "" };
  expect(dueDate(p)).toBe("2024-12-05");
  expect(gestation(p, "2024-02-28")).toBeNull();
  expect(gestation(p, addDays(p.lmp, 97))).toMatchObject({weeks:13, remainder:6, trimester:1});
  expect(gestation(p, addDays(p.lmp, 98))?.trimester).toBe(2);
  expect(gestation(p, addDays(p.lmp, 196))?.trimester).toBe(3);
  expect(gestation({...p, manualDue:"2024-12-12"}, "2024-12-05")?.weeks).toBe(39);
});

test("obgyn template, pregnancy timelines, growth, calendar and private records", async ({page, request}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  const today = cairoToday();
  const date = (n: number) => addDays(today,n);
  const status = await (await request.get("/api/admin/session")).json();
  const login = await request.post("/api/admin/session", { data:{
    action:status.configured ? "login" : "setup", name:"مالك الاختبارات", password:"Local-Owner-Test-2026!",
  }});
  expect(login.ok()).toBeTruthy();
  await page.context().addCookies((await request.storageState()).cookies);
  const id = "women-" + Date.now().toString(36);
  const dashboard = "/c/" + id + "/dashboard";
  const endpoint = "/api/clinics/" + id;
  const button = (name: string) => page.getByRole("button", { name, exact:true });
  const dialog = page.getByRole("dialog");
  const field = (name: string) => dialog.locator('[name="' + name + '"]');
  const save = async () => {
    await button("حفظ السجل").click();
    await expect(dialog).toHaveCount(0);
  };
  await page.setViewportSize({width:1440,height:980});
  await page.goto("/admin/instances");
  await button("إنشاء نسخة جديدة").click();
  await expect(field("template")).toHaveValue("general");
  await field("template").selectOption("obgyn");
  await expect(field("specialty")).toHaveValue("نساء وتوليد");
  await dialog.screenshot({path:"artifacts/women-create.png"});
  await field("name").fill("عيادة رعاية المرأة");
  await field("id").fill(id);
  await field("doctorName").fill("د. سارة أحمد");
  await field("password").fill("Test-Doctor-2026!");
  await button("إنشاء النسخة").click();
  await expect(dialog).toHaveCount(0);
  await page.goto(dashboard);
  await expect(page.getByText("تقويم الولادات",{exact:true})).toBeVisible();
  await button("مريض جديد").click();
  await expect(field("gender")).toHaveValue("female");
  await field("name").fill("مريم أحمد • تجريبي");
  await field("phone").fill("01000005555");
  await button("إنشاء ملف المريض").click();
  await button("بدء متابعة حمل").click();
  await field("lmp").fill(date(-171));
  await field("notes").fill("مراجعة تجريبية خاصة");
  await save();
  const profile = page.url();
  await expect(page.locator(".ob-summary")).toContainText("٢٤ أسبوع و٣ يوم");
  const state = async ():Promise<ClinicState> => (await request.get(endpoint+"/state")).json();
  const initial = await state();
  expect(initial.settings.template).toBe("obgyn");
  const settingsUpdate = await request.post(endpoint+"/actions", { data: {
    action: "settings.update",
    payload: { ...initial.settings, template:"general", specialty:"استشارية نساء وتوليد",
      expectedUpdatedAt:initial.settings.updatedAt },
  }});
  expect(settingsUpdate.ok(), await settingsUpdate.text()).toBeTruthy();
  expect((await settingsUpdate.json()).settings.template).toBe("obgyn");
  const patientId = initial.patients[0].id;
  const pregnancyId = initial.obstetrics![0].id;
  const act = (payload:object) => request.post(endpoint+"/actions",{data:{action:"obstetrics.save",payload:{patientId,...payload}}});
  expect((await act({kind:"pregnancy",lmp:date(-40),outcome:"active"})).status()).toBe(400);
  for (const [index, days] of [-24,-1].entries()) {
    await button("إضافة متابعة أو سونار").click();
    await field("date").fill(date(days));
    await field("estimatedWeight").fill(index === 0 ? "412" : "651");
    await field("head").fill(index === 0 ? "177" : "203");
    if (index === 0) {
      await dialog.locator('input[type="file"]').setInputFiles({
        name:"scan-demo.pdf", mimeType:"application/pdf", buffer:Buffer.from("%PDF-1.4 demo"),
      });
      await expect(dialog.getByText(/scan-demo.pdf/)).toBeAttached();
    }
    await save();
  }
  await page.reload();
  await expect(page.getByRole("img", {name:/الوزن التقديري/})).toBeVisible();
  await expect(page.getByRole("link",{name:"scan-demo.pdf"})).toBeVisible();
  await page.screenshot({path:"artifacts/women-profile.png",fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => undefined)));
  });
  await page.screenshot({path:"artifacts/women-mobile.png",fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await button("الدورة الشهرية").click();
  await button("تسجيل دورة").click();
  await field("date").fill(date(-171));
  await field("length").fill("29");
  await save();
  await button("تأخر الإنجاب").click();
  await button("إضافة متابعة خصوبة").click();
  await field("tests").fill("تقرير اختباري");
  await save();
  await page.setViewportSize({width:1440,height:980});
  await page.goto(dashboard+"/visits/new?patient="+patientId);
  await expect(page.locator(".ob-summary")).toContainText("٢٤ أسبوع");
  await button("إضافة متابعة أو سونار").click();
  await expect(field("date")).toHaveValue(today);
  await field("fetus").fill("2");
  await field("estimatedWeight").fill("615");
  await save();
  await page.goto(dashboard);
  await button("عرض التقويم").click();
  for(let i=0;i<5 && !(await dialog.locator(".ob-due").count());i++) await button("الشهر التالي").click();
  await expect(dialog.locator(".ob-due")).toHaveCount(1);
  await dialog.screenshot({path:"artifacts/women-calendar.png"});
  await dialog.locator(".ob-due").click();
  await expect(page).toHaveURL(profile);
  await button("تعديل أو إنهاء الحمل").click();
  await field("outcome").selectOption("cesarean");
  await field("endDate").fill(date(-5));
  await button("حفظ السجل").click();
  await expect(dialog.getByRole("alert")).toContainText("خارج فترة الحمل");
  await field("endDate").fill(today);
  await save();
  await button("متابعة ما بعد الولادة").click();
  await field("assessment").fill("حالة تجريبية");
  await save();
  await expect(page.getByText("حالة تجريبية")).toBeVisible();
  await button("بدء متابعة حمل").click();
  await field("manualDue").fill(date(278));
  await button("حفظ السجل").click();
  await expect(dialog.getByRole("alert")).toContainText("تتداخل");
  await button("إلغاء").click();
  await button("تسجيل حمل سابق").click();
  await field("endDate").fill(date(-750));
  await save();
  expect((await state()).obstetrics).toHaveLength(8);
  await expect(page.locator(".ob-log")).toHaveCount(0);
  const backup = await (await request.get(endpoint+"/backup")).json();
  expect(backup.state.obstetrics).toHaveLength(8);
  expect(backup.state.obstetrics).toEqual((await state()).obstetrics);
  expect(backup.files).toHaveLength(1);
  const stale = await act({id:pregnancyId, kind:"pregnancy", outcome:"active",
    lmp:date(-171), expectedUpdatedAt:initial.obstetrics![0].updatedAt});
  expect(stale.status()).toBe(409);
  const other = await request.post(endpoint+"/actions",{data:{action:"patient.create",payload:{name:"مريضة أخرى",gender:"female",phone:"01010010101"}}});
  const otherPatient = (await other.json()).patients[1].id;
  expect((await act({kind:"scan",patientId:otherPatient,pregnancyId,date:today,notes:"test",fetus:1})).status()).toBe(400);
  const staff = await request.post(endpoint+"/staff",{data:{action:"create",name:"الاستقبال",username:"clinicdesk",password:"Desk-Test-2026!"}});
  expect(staff.ok()).toBeTruthy();
  const desk = await api.newContext({baseURL:"http://127.0.0.1:3101"});
  try {
    expect((await desk.post(endpoint+"/session",{data:{action:"login-reception",username:"clinicdesk",password:"Desk-Test-2026!"}})).ok()).toBeTruthy();
    const redacted = await (await desk.get(endpoint+"/state")).json();
    expect(redacted.obstetrics).toBeUndefined();
    expect(redacted.attachments).toHaveLength(0);
    expect(JSON.stringify(redacted)).not.toContain("مراجعة تجريبية خاصة");
    expect((await desk.post(endpoint+"/actions",{data:{action:"obstetrics.save",payload:{patientId,kind:"cycle",date:today}}})).status()).toBe(403);
  } finally {await desk.dispose();}
  await page.goto("/c/local/dashboard");
  await expect(page.locator(".dr-welcome")).toBeVisible();
  await expect(page.locator(".ob-calendar")).toHaveCount(0);
  expect((await request.post("/api/clinics/local/actions",{data:{action:"obstetrics.save",payload:{}}})).status()).toBe(403);
  expect(errors).toEqual([]);
});

import { test, expect, type APIRequestContext } from '@playwright/test';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { addDays, cairoToday, type ClinicState, type Patient } from '../../src/lib/clinic/types';

const clinicRoot = (id = 'local') => path.join(process.env.CLINIC_TEST_DATA_DIR!, 'instances', id);
const databasePath = () => path.join(clinicRoot(), 'state.json');
const ownerPassword = 'Local-Owner-Test-2026!';
test.beforeEach(async ({ request, page }) => {
  const configured = await (await request.get('/api/admin/session')).json();
  const response = await request.post('/api/admin/session', { data: { action: configured.configured ? 'login' : 'setup', name: 'مالك الاختبارات', password: ownerPassword } });
  expect(response.ok(), await response.text()).toBeTruthy();
  await page.context().addCookies((await request.storageState()).cookies);
});
async function readState(request: APIRequestContext): Promise<ClinicState> {
  const response = await request.get('/api/local/state');
  expect(response.ok()).toBeTruthy();
  return response.json();
}
async function action(request: APIRequestContext, name: string, payload: unknown): Promise<ClinicState> {
  const response = await request.post('/api/local/actions', { data: { action: name, payload } });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}
async function createPatient(request: APIRequestContext, name: string): Promise<Patient> {
  const state = await action(request, 'patient.create', { name, phone: '01000009999', gender: 'male', dateOfBirth: '1990-01-01', bloodType: 'O+', allergies: 'حساسية توضيحية للاختبار', conditions: '', notes: 'بيانات اختبار مصطنعة', address: '', email: '', emergencyContact: '' });
  return state.patients[state.patients.length - 1];
}
function nextWorkingDate(state: ClinicState) {
  let date = addDays(cairoToday(), 1);
  while (!state.settings.workingDays.includes(new Date(`${date}T12:00:00Z`).getUTCDay())) date = addDays(date, 1);
  return date;
}

test('appointment reminder copies locally and prepares a WhatsApp draft for the correct recipient', async ({ page, request }) => {
  const patient = await createPatient(request, 'مريض تذكير تجريبي');
  const state = await readState(request);
  const date = nextWorkingDate(state);
  const updated = await action(request, 'appointment.create', {
    patientId: patient.id, date, time: '11:25', duration: 15,
    type: 'follow_up', status: 'scheduled', notes: 'ملاحظات لا تخرج إلى واتساب',
  });
  const appointment = updated.appointments.find(item => item.patientId === patient.id)!;
  const externalRequests: string[] = [];
  await page.context().route('https://wa.me/**', async route => {
    externalRequests.push(route.request().url());
    await route.abort();
  });
  await page.addInitScript(() => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => { copied = text; },
        readText: async () => copied,
      },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/c/local/dashboard/appointments');
  await page.getByLabel('تاريخ العرض').fill(date);
  await page.getByRole('button', { name: `تذكير موعد ${patient.name} عبر واتساب`, exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'تذكير الموعد', exact: true });
  const message = await dialog.getByRole('textbox', { name: 'نص التذكير' }).inputValue();
  expect(message).toContain(state.settings.clinicName);
  expect(message).toContain('١١:٢٥ ص');
  expect(message).not.toContain(patient.name);
  expect(message).not.toContain(appointment.notes);
  expect(message).not.toContain(patient.allergies);
  const link = new URL((await dialog.getByRole('link', { name: 'فتح في واتساب' }).getAttribute('href'))!);
  expect(link.origin).toBe('https://wa.me');
  expect(link.pathname).toBe('/201000009999');
  expect(link.searchParams.get('text')).toBe(message);
  await dialog.getByRole('button', { name: 'نسخ التذكير' }).click();
  await expect(dialog.getByRole('status')).toHaveText('تم نسخ التذكير.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(message);
  expect(externalRequests).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();

  await action(request, 'appointment.status', { id: appointment.id, status: 'cancelled', expectedUpdatedAt: appointment.updatedAt });
  await page.goto(`/c/local/dashboard/patients/${patient.id}`);
  await page.getByRole('button', { name: /^المواعيد/ }).click();
  await expect(page.getByText('ملغي', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /عبر واتساب/ })).toHaveCount(0);
});

test('follow-up history shows the correct prior diagnosis and prescription without replacing the current visit', async ({ page, request }) => {
  const patient = await createPatient(request, 'مريض تاريخ المتابعة التجريبي');
  const other = await createPatient(request, 'مريض آخر لا يظهر في التاريخ');
  const today = cairoToday();
  const prior = {
    patientId: patient.id, chiefComplaint: 'شكوى تجريبية', status: 'completed',
    plan: 'خطة اختبار محفوظة', vitals: {}, medications: [],
  };
  await action(request, 'visit.save', { ...prior, date: addDays(today, -8), diagnosis: 'تشخيص الزيارة الأولى' });
  await action(request, 'visit.save', {
    ...prior, date: addDays(today, -3), diagnosis: 'تشخيص آخر زيارة مكتملة',
    medications: [{ name: 'دواء متابعة تجريبي', dosage: 'جرعة اختبار', frequency: 'تكرار اختبار', duration: 'مدة اختبار' }],
  });
  await action(request, 'visit.save', { ...prior, date: addDays(today, -2), diagnosis: 'تشخيص مسودة أحدث', status: 'draft' });
  await action(request, 'visit.save', { ...prior, patientId: other.id, date: addDays(today, -1), diagnosis: 'تشخيص مريض مختلف' });

  await page.goto(`/dashboard/visits/new?patient=${patient.id}`);
  const journey = page.getByRole('region', { name: 'ملخص تاريخ المريض' });
  await expect(journey).toContainText('تشخيص آخر زيارة مكتملة');
  await expect(journey).toContainText('دواء متابعة تجريبي');
  await expect(journey).not.toContainText('تشخيص مسودة أحدث');
  await expect(journey).not.toContainText('تشخيص مريض مختلف');
  const complaint = page.getByLabel('سبب الزيارة والشكوى الرئيسية', { exact: true });
  await complaint.fill('شكوى الكشف الحالي');
  await journey.getByRole('button', { name: 'تفاصيل هذه الزيارة والوصفة' }).click();
  const history = page.getByRole('dialog', { name: /التاريخ الطبي/ });
  await expect(history).toContainText('جرعة اختبار');
  await expect(history).toContainText('خطة اختبار محفوظة');
  await history.getByRole('button', { name: /المسودات/ }).click();
  await expect(history).toContainText('تشخيص مسودة أحدث');
  await expect(history).toContainText('مسودة غير مكتملة');
  await page.keyboard.press('Escape');
  await expect(complaint).toHaveValue('شكوى الكشف الحالي');
  await journey.locator('.dr-journey-stops button').nth(1).click();
  await expect(journey.getByRole('article')).toContainText('تشخيص الزيارة الأولى');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dashboard/patients/${patient.id}`);
  await page.getByRole('button', { name: /^الزيارات/ }).click();
  const profileHistory = page.locator('.dr-patient-history-full');
  await profileHistory.getByRole('searchbox').fill('دواء متابعة تجريبي');
  await expect(profileHistory.getByRole('article')).toHaveCount(1);
  await expect(profileHistory.getByRole('article')).toContainText('تشخيص آخر زيارة مكتملة');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('JSON persistence serializes writes and rejects stale updates and overlapping appointments', async ({ request }) => {
  const people = await Promise.all(['اختبار حفظ أول', 'اختبار حفظ ثان', 'اختبار حفظ ثالث'].map(name => createPatient(request, name)));
  const state = await readState(request);
  for (const person of people) { const profile = JSON.parse(await readFile(path.join(clinicRoot(), 'patients', person.id, 'profile.json'), 'utf8')); expect(profile.id).toBe(person.id); }
  expect(JSON.parse(await readFile(databasePath(), 'utf8')).patients).toBeUndefined();
  const patient = people[0];
  await action(request, 'patient.update', { ...patient, name: 'اختبار تعديل محفوظ', expectedUpdatedAt: patient.updatedAt });
  const stale = await request.post('/api/local/actions', { data: { action: 'patient.update', payload: { ...patient, name: 'تعديل قديم', expectedUpdatedAt: patient.updatedAt } } });
  expect(stale.status()).toBe(409);
  const date = nextWorkingDate(state);
  const first = await action(request, 'appointment.create', { patientId: patient.id, date, time: '14:00', duration: 30, type: 'initial', status: 'scheduled', notes: '' });
  expect(first.appointments.some(a => a.patientId === patient.id && a.date === date && a.time === '14:00')).toBeTruthy();
  const conflict = await request.post('/api/local/actions', { data: { action: 'appointment.create', payload: { patientId: people[1].id, date, time: '14:15', duration: 30, type: 'follow_up', status: 'scheduled' } } });
  expect(conflict.status()).toBe(409);
  const final = await readState(request);
  expect(final.activity.some(entry => entry.patientId === patient.id && entry.changes.includes('name'))).toBeTruthy();
  expect((await readdir(path.join(clinicRoot(), 'backups'))).length).toBeGreaterThan(0);
});

test('browser workflow persists a patient, consultation, medications, appointment and report', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && /hydrat/i.test(message.text())) errors.push(message.text()); });
  let state = await readState(request);
  const today = cairoToday();
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  if (!state.settings.workingDays.includes(weekday)) state = await action(request, 'settings.update', { ...state.settings, workingDays: [...state.settings.workingDays, weekday], expectedUpdatedAt: state.settings.updatedAt });
  await page.goto('/dashboard/patients');
  await page.getByRole('button', { name: 'إضافة مريض', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('الاسم الكامل').fill('مريض رحلة اختبار');
  await dialog.getByLabel('رقم الهاتف').fill('01000008888');
  await dialog.getByLabel('تاريخ الميلاد').fill('1992-04-16');
  await dialog.getByLabel('الحساسيات', { exact: true }).fill('حساسية اختبار');
  await dialog.getByRole('button', { name: 'إنشاء ملف المريض', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/patients\/[a-f0-9-]+$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('مريض رحلة اختبار');
  const patientId = page.url().split('/').pop()!;
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('مريض رحلة اختبار');
  await page.getByRole('button', { name: 'المواعيد', exact: false }).last().click();
  await page.getByRole('button', { name: 'حجز موعد', exact: true }).click();
  await page.getByRole('dialog').getByLabel('تاريخ الموعد').fill(today);
  await page.getByRole('dialog').getByLabel('وقت الموعد').fill('15:00');
  await page.getByRole('dialog').getByRole('button', { name: 'تأكيد الموعد', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  const withAppointment = await readState(request);
  const appointment = withAppointment.appointments.find(a => a.patientId === patientId)!;
  await page.goto(`/dashboard/visits/new?patient=${patientId}&appointment=${appointment.id}`);
  await page.getByLabel('سبب الزيارة والشكوى الرئيسية').fill('زيارة اختبار لتأكيد الحفظ المحلي');
  await page.getByLabel('التشخيص', { exact: true }).fill('تشخيص اختبار فقط');
  await page.getByLabel('خطة العلاج والتعليمات').fill('خطة توضيحية لا تمثل توصية طبية');
  await page.getByLabel('ضغط الدم').fill('120/80');
  await page.getByLabel('النبض', { exact: true }).fill('76');
  await page.getByLabel('الحرارة', { exact: true }).fill('36.8');
  await page.getByLabel('الوزن', { exact: true }).fill('72');
  await page.getByLabel('الطول', { exact: true }).fill('175');
  await page.getByRole('button', { name: 'إضافة دواء' }).click();
  await page.getByRole('combobox', { name: 'اسم الدواء 1', exact: true }).fill('دواء توضيحي');
  await page.getByRole('combobox', { name: 'الجرعة 1', exact: true }).fill('جرعة اختبار');
  await page.getByRole('button', { name: 'حفظ مسودة', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/visits\/[a-f0-9-]+$/);
  await page.reload();
  await expect(page.getByLabel('التشخيص', { exact: true })).toHaveValue('تشخيص اختبار فقط');
  await expect(page.getByRole('combobox', { name: 'اسم الدواء 1', exact: true })).toHaveValue('دواء توضيحي');
  await expect(page.getByLabel('النبض', { exact: true })).toHaveValue('76');
  await expect(page.locator('.dr-vitals-counter')).toContainText('٥ من ٥');
  await page.locator('.dr-vitals-panel').screenshot({ path: 'artifacts/vitals-filled-desktop.png' });
  await page.getByRole('button', { name: 'حفظ وإنهاء الكشف', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('تفاصيل الزيارة الطبية');
  const persisted = await readState(request);
  const savedAppointment = JSON.parse(await readFile(path.join(clinicRoot(), 'appointments', `${appointment.id}.json`), 'utf8'));
  expect(savedAppointment.status).toBe('completed');
  const visitReference = persisted.visits.find(v => v.appointmentId === appointment.id)!;
  const savedVisit = JSON.parse(await readFile(path.join(clinicRoot(), 'patients', patientId, 'visits', `${visitReference.id}.json`), 'utf8'));
  expect(savedVisit.status).toBe('completed'); expect(savedVisit.medications[0].name).toBe('دواء توضيحي');
  expect(savedVisit.vitals).toEqual({ bloodPressure: '120/80', pulse: '76', temperature: '36.8', weight: '72', height: '175' });
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.dr-printed-visit')).toBeVisible();
  await expect(page.locator('.dr-printed-visit')).toContainText('تشخيص اختبار فقط');
  await expect(page.locator('.dr-visit-editor')).not.toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await page.goto('/dashboard/reports');
  const csvDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'تصدير CSV' }).click();
  expect((await csvDownload).suggestedFilename()).toMatch(/wisal-appointments/);
  expect(errors).toEqual([]);
});

test('medical attachments live in patient folders, download intact and appear in a complete backup', async ({ request }) => {
  const patient = await createPatient(request, 'مريض مرفق اختبار');
  const bytes = Buffer.from('Local medical attachment test. Synthetic content.');
  const response = await request.post('/api/local/files', { multipart: { patientId: patient.id, category: 'report', notes: 'اختبار ملف محلي', file: { name: '../../outside.txt', mimeType: 'text/plain', buffer: bytes } } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const state: ClinicState = await response.json();
  const attachment = state.attachments.find(file => file.patientId === patient.id)!;
  expect(attachment.name).toBe('outside.txt');
  const binaryPath = path.join(clinicRoot(), 'patients', patient.id, 'attachments', attachment.id, 'content.bin');
  expect(await readFile(binaryPath)).toEqual(bytes);
  const download = await request.get(`/api/local/files/${attachment.id}`);
  expect(download.ok()).toBeTruthy(); expect(await download.body()).toEqual(bytes);
  expect(download.headers()['content-disposition']).toContain('attachment;');
  const invalid = await request.post('/api/local/files', { multipart: { patientId: patient.id, category: 'radiology', file: { name: 'not-an-image.png', mimeType: 'image/png', buffer: Buffer.from('<html>not an image</html>') } } });
  expect(invalid.status()).toBe(400);
  const backup = await request.get('/api/local/backup');
  expect(backup.ok()).toBeTruthy();
  const data = await backup.json();
  expect(data.format).toBe('wisal-local-backup');
  expect(data.files.find((file: { id: string }) => file.id === attachment.id).base64).toBe(bytes.toString('base64'));
  expect(data.state.activity.some((entry: { action: string; entityId: string }) => entry.action === 'attachment.download' && entry.entityId === attachment.id)).toBeTruthy();
  const denied = await request.post('/api/local/actions', { headers: { Origin: 'https://unrelated.example' }, data: { action: 'patient.create', payload: {} } });
  expect(denied.status()).toBe(403);
  await action(request, 'attachment.archive', { id: attachment.id });
  expect((await request.get(`/api/local/files/${attachment.id}`)).status()).toBe(404);
  expect(await readFile(binaryPath)).toEqual(bytes);
});

test('all doctor screens work on mobile and calendar navigation stays inside the viewport', async ({ page, request }) => {
  const externalRequests: string[] = [];
  page.on('request', request => { if (/^https?:/.test(request.url()) && !['localhost', '127.0.0.1'].includes(new URL(request.url()).hostname)) externalRequests.push(request.url()); });
  await page.setViewportSize({ width: 390, height: 844 });
  const snapshot = await readState(request);
  for (const section of ['', '/patients', `/patients/${snapshot.patients[0].id}`, '/appointments', '/visits', `/visits/${snapshot.visits[0].id}`, '/records', '/reports', '/activity', '/settings']) {
    await page.goto(`/dashboard${section}`);
    await expect(page.locator('.dr-loading')).not.toBeVisible();
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), section).toBe(true);
    if (section === `/visits/${snapshot.visits[0].id}`) await page.locator('.dr-vitals-panel').screenshot({ path: 'artifacts/vitals-filled-mobile.png' });
  }
  await page.goto('/dashboard/appointments');
  await page.getByRole('button', { name: 'شهر', exact: true }).click();
  await expect(page.locator('.dr-calendar-cells>.dr-calendar-cell')).toHaveCount(42);
  await page.getByRole('button', { name: 'الفترة التالية' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'فتح قائمة لوحة الطبيب' }).click();
  await expect(page.getByRole('navigation', { name: 'قائمة لوحة الطبيب' })).toBeVisible();
  await page.getByRole('navigation', { name: 'قائمة لوحة الطبيب' }).getByRole('link', { name: 'المرضى', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/patients$/);
  await page.goto('/dashboard');
  await expect(page.locator('.dr-welcome')).toBeVisible();
  await page.screenshot({ path: 'artifacts/doctor-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.screenshot({ path: 'artifacts/doctor-desktop.png', fullPage: true });
  expect(externalRequests).toEqual([]);
});

test('invalid JSON data is reported without resetting or overwriting the file', async ({ request }) => {
  const original = await readFile(databasePath(), 'utf8');
  try {
    await writeFile(databasePath(), '{corrupted-test-content', 'utf8');
    const response = await request.get('/api/local/state');
    expect(response.status()).toBe(500);
    expect((await response.json()).error).toContain('لم يتم استبداله');
    expect(await readFile(databasePath(), 'utf8')).toBe('{corrupted-test-content');
  } finally { await writeFile(databasePath(), original, 'utf8'); }
  expect((await request.get('/api/local/state')).ok()).toBeTruthy();
});

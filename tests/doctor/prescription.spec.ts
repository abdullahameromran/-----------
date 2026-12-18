import { test, expect, type APIRequestContext } from '@playwright/test';
import { cairoToday, type ClinicState } from '../../src/lib/clinic/types';

const ownerPassword = 'Local-Owner-Test-2026!';
async function asOwner(request: APIRequestContext) {
  const configured = await (await request.get('/api/admin/session')).json();
  const response = await request.post('/api/admin/session', { data: { action: configured.configured ? 'login' : 'setup', name: 'مالك الاختبارات', password: ownerPassword } });
  expect(response.ok(), await response.text()).toBeTruthy();
}
const search = async (request: APIRequestContext, q: string) =>
  (await (await request.get(`/api/clinics/local/catalog?category=medications&limit=5&q=${encodeURIComponent(q)}`)).json()).items.map((item: { label: string }) => item.label) as string[];

test('Egyptian trade names are found in Arabic, English or by active ingredient, ahead of U.S. names', async ({ request }) => {
  await asOwner(request);
  expect((await search(request, 'بنادول'))[0]).toMatch(/^Panadol/);
  expect((await search(request, 'اوجمنتين'))[0]).toMatch(/^Augmentin/);
  expect((await search(request, 'concor'))[0]).toMatch(/^Concor/);
  const byIngredient = await search(request, 'metformin');
  expect(byIngredient[0]).toMatch(/^(Glucophage|Cidophage|Galvus Met|Janumet)/);
});

test('a completed visit prints an A5 prescription with Arabic directions', async ({ page, request }) => {
  await asOwner(request);
  await page.context().addCookies((await request.storageState()).cookies);
  const patient = (await (await request.post('/api/clinics/local/actions', { data: { action: 'patient.create', payload: { name: 'مريض الروشتة المطبوعة', phone: '01000006666', gender: 'male', dateOfBirth: '1980-05-05', bloodType: '', allergies: '', conditions: '', notes: '', address: '', email: '', emergencyContact: '' } } })).json() as ClinicState).patients.find(p => p.phone === '01000006666')!;
  const saved: ClinicState = await (await request.post('/api/clinics/local/actions', { data: { action: 'visit.save', payload: {
    patientId: patient.id, date: cairoToday(), chiefComplaint: 'التهاب حلق', diagnosis: 'التهاب اللوزتين', status: 'completed', vitals: {},
    medications: [{ name: 'Augmentin 1 g Tab', dosage: 'قرص واحد', frequency: 'كل 12 ساعة', duration: '7 أيام' }, { name: 'Panadol Extra Tab', dosage: '', frequency: 'عند اللزوم', duration: 'حتى موعد المتابعة' }],
  } } })).json();
  const visit = saved.visits.find(v => v.patientId === patient.id)!;
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto(`/c/local/dashboard/visits/${visit.id}`);
  await page.getByRole('button', { name: 'طباعة الروشتة' }).click();
  await page.emulateMedia({ media: 'print' });
  const rx = page.locator('.dr-printed-rx');
  await expect(rx).toBeVisible();
  await expect(rx).toContainText('مريض الروشتة المطبوعة');
  await expect(rx).toContainText('Augmentin 1 g Tab');
  await expect(rx).toContainText('قرص واحد — كل 12 ساعة — لمدة 7 أيام');
  await expect(rx).toContainText('عند اللزوم — حتى موعد المتابعة');
  await expect(rx).not.toContainText('التهاب اللوزتين');
  await expect(page.locator('.dr-instance-strip')).toBeHidden();
});

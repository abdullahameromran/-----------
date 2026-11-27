import { test, expect, request as newRequest, type APIRequestContext } from '@playwright/test';
import { cairoToday, type ClinicState } from '../../src/lib/clinic/types';

const ownerPassword = 'Local-Owner-Test-2026!';
const deskPassword = 'Reception-Test-2026!';
const base = 'http://127.0.0.1:3101';

async function asOwner(request: APIRequestContext) {
  const configured = await (await request.get('/api/admin/session')).json();
  const response = await request.post('/api/admin/session', { data: { action: configured.configured ? 'login' : 'setup', name: 'مالك الاختبارات', password: ownerPassword } });
  expect(response.ok(), await response.text()).toBeTruthy();
}
async function act(request: APIRequestContext, action: string, payload: unknown) {
  return request.post('/api/clinics/local/actions', { data: { action, payload } });
}

test('reception desk: no medical data, limited actions, billing with void by the doctor', async ({ request }) => {
  await asOwner(request);
  const username = `desk${Date.now().toString(36)}`;
  const created = await request.post('/api/clinics/local/staff', { data: { action: 'create', name: 'استقبال الاختبار', username, password: deskPassword } });
  expect(created.ok(), await created.text()).toBeTruthy();
  expect(JSON.stringify(await created.json())).not.toContain('"hash"');

  let state: ClinicState = await (await request.get('/api/clinics/local/state')).json();
  const fees = await act(request, 'settings.update', { ...state.settings, fees: { initial: 300, follow_up: 150, consultation: 200 }, expectedUpdatedAt: state.settings.updatedAt });
  expect(fees.ok(), await fees.text()).toBeTruthy();
  const patient = (await (await act(request, 'patient.create', { name: 'مريض فواتير الاختبار', phone: '01000007777', gender: 'female', dateOfBirth: '1990-01-01', bloodType: 'A+', allergies: 'حساسية للاختبار', conditions: 'مرض مزمن للاختبار', notes: '', address: '', email: '', emergencyContact: '' })).json() as ClinicState).patients.find(p => p.phone === '01000007777')!;
  await act(request, 'visit.save', { patientId: patient.id, date: cairoToday(), chiefComplaint: 'شكوى سرية', diagnosis: 'تشخيص سري', status: 'draft', vitals: {}, medications: [] });

  const desk = await newRequest.newContext({ baseURL: base });
  try {
    expect((await desk.post('/api/clinics/local/session', { data: { action: 'login-reception', username, password: 'wrong-password' } })).status()).toBe(401);
    const login = await desk.post('/api/clinics/local/session', { data: { action: 'login-reception', username: username.toUpperCase(), password: deskPassword } });
    expect(login.ok(), await login.text()).toBeTruthy();

    state = await (await desk.get('/api/clinics/local/state')).json();
    const seen = state.patients.find(p => p.id === patient.id)!;
    expect(seen.allergies).toBe(''); expect(seen.conditions).toBe(''); expect(seen.bloodType).toBe('');
    expect(JSON.stringify(state.visits)).not.toContain('تشخيص سري');
    expect(state.activity).toHaveLength(0);
    expect(state.settings.fees.follow_up).toBe(150);

    for (const [action, payload] of [['visit.save', { patientId: patient.id }], ['settings.update', {}], ['payment.void', { id: patient.id }]] as const)
      expect((await act(desk, action, payload)).status(), action).toBe(403);
    for (const path of ['/api/clinics/local/backup', '/api/clinics/local/staff', '/api/clinics/local/network', '/api/clinics/local/catalog?category=medications&q=met'])
      expect((await desk.get(path)).status(), path).toBe(403);

    // Editing contact details keeps the medical fields the desk cannot see.
    const edited = await act(desk, 'patient.update', { ...seen, address: 'عنوان من الاستقبال', expectedUpdatedAt: seen.updatedAt });
    expect(edited.ok(), await edited.text()).toBeTruthy();
    const full: ClinicState = await (await request.get('/api/clinics/local/state')).json();
    expect(full.patients.find(p => p.id === patient.id)).toMatchObject({ address: 'عنوان من الاستقبال', allergies: 'حساسية للاختبار', conditions: 'مرض مزمن للاختبار', bloodType: 'A+' });

    const paid = await act(desk, 'payment.create', { patientId: patient.id, amount: 150, method: 'cash', note: '' });
    expect(paid.ok(), await paid.text()).toBeTruthy();
    const payment = (await paid.json() as ClinicState).payments.find(p => p.patientId === patient.id)!;
    expect(payment).toMatchObject({ amount: 150, status: 'paid', receivedBy: 'استقبال الاختبار' });
    expect((await act(desk, 'payment.create', { patientId: patient.id, amount: 0, method: 'cash', note: '' })).status()).toBe(400);

    const voided = await act(request, 'payment.void', { id: payment.id, reason: 'خطأ في التسجيل', expectedUpdatedAt: payment.updatedAt });
    expect(voided.ok(), await voided.text()).toBeTruthy();
    const after: ClinicState = await voided.json();
    expect(after.payments.find(p => p.id === payment.id)).toMatchObject({ status: 'void', voidReason: 'خطأ في التسجيل' });
    expect(after.activity.some(entry => entry.actor === 'استقبال الاختبار' && entry.entityType === 'payment')).toBeTruthy();

    // Deactivating the account ends the open session.
    const member = (await (await request.get('/api/clinics/local/staff')).json()).members.find((m: { username: string }) => m.username === username);
    await request.post('/api/clinics/local/staff', { data: { action: 'update', id: member.id, name: member.name, active: false } });
    expect((await desk.get('/api/clinics/local/state')).status()).toBe(401);
  } finally {
    await desk.dispose();
  }
});

test('clinic routes refuse a LAN host while clinic-network access is off', async ({ request }) => {
  const response = await request.get('/api/clinics/local/state', { headers: { host: '192.168.1.50:3101' } });
  expect(response.status()).toBe(403);
});

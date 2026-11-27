import { randomUUID } from 'node:crypto';
import { addDays, cairoToday, defaultFees, type ClinicState, type Patient, type Visit } from './types';

export function createInitialState(): ClinicState {
  const now = new Date().toISOString();
  const today = cairoToday();
  const people = [
    ['أحمد محمد علي', 'male', '1987-03-12', 'A+', 'ارتفاع ضغط الدم'],
    ['سارة محمود حسن', 'female', '1995-07-24', 'O+', ''],
    ['محمد عبدالرحمن', 'male', '1972-11-02', 'B+', 'السكري من النوع الثاني'],
    ['نور أحمد حسن', 'female', '2000-02-18', 'AB+', ''],
    ['عمر خالد إبراهيم', 'male', '1991-09-15', 'O-', ''],
    ['مريم حسن يوسف', 'female', '1983-05-20', 'A+', ''],
    ['خالد عادل مصطفى', 'male', '1968-08-09', 'B-', 'ارتفاع ضغط الدم'],
    ['فاطمة إبراهيم أحمد', 'female', '1998-12-05', 'O+', ''],
  ];
  const patients: Patient[] = people.map(([name, gender, dateOfBirth, bloodType, conditions], i) => ({
    id: randomUUID(), fileNumber: `PT-${String(i + 1).padStart(4, '0')}`, name, gender: gender as Patient['gender'],
    dateOfBirth, phone: `01000000${String(i + 1).padStart(3, '0')}`, email: '', address: 'القاهرة', bloodType,
    allergies: i === 0 ? 'حساسية مسجّلة للبنسلين (بيانات توضيحية)' : '', conditions,
    notes: 'ملف توضيحي لتجربة النظام. جميع الأسماء والبيانات مصطنعة.', emergencyContact: '', archived: false,
    createdAt: `${addDays(today, -30 + i)}T09:00:00.000Z`, updatedAt: now,
  }));
  const appointments: ClinicState['appointments'] = patients.map((patient, i) => ({
    id: randomUUID(), patientId: patient.id, date: today,
    time: `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, duration: 30,
    type: i % 3 === 0 ? 'follow_up' : 'initial', status: i === 0 ? 'completed' : i < 3 ? 'waiting' : 'scheduled',
    notes: '', createdAt: now, updatedAt: now,
  }));
  const visits: Visit[] = [0, 2, 4].map((index, i) => ({
    id: randomUUID(), patientId: patients[index].id, appointmentId: i === 0 ? appointments[0].id : '', date: i === 0 ? today : addDays(today, -14 + i * 3),
    chiefComplaint: 'زيارة متابعة توضيحية', diagnosis: 'مراجعة دورية — بيانات توضيحية',
    examination: 'ملاحظات فحص توضيحية لتجربة تسجيل الزيارة.', plan: 'تدوين خطة الرعاية والمتابعة هنا.', notes: '',
    vitals: { bloodPressure: '', pulse: '', temperature: '', weight: '', height: '' }, medications: [],
    followUpDate: today, status: 'completed', createdAt: now, updatedAt: now,
  }));
  for (let i = 1; i <= 18; i++) appointments.push({
    id: randomUUID(), patientId: patients[i % patients.length].id, date: addDays(today, -i),
    time: '10:00', duration: 30, type: 'follow_up', status: i % 7 === 0 ? 'cancelled' : 'completed',
    notes: 'موعد توضيحي سابق', createdAt: now, updatedAt: now,
  });
  return {
    version: 1, revision: 0, createdAt: now, updatedAt: now,
    settings: { doctorName: 'د. يوسف أحمد', specialty: 'الباطنة العامة', clinicName: 'عيادة وصال',
      phone: '', email: '', address: 'القاهرة، مصر', dayStart: '09:00', dayEnd: '17:00', slotDuration: 30,
      workingDays: [0, 1, 2, 3, 4, 6], timezone: 'Africa/Cairo', fees: { ...defaultFees }, updatedAt: now },
    patients, appointments, visits, attachments: [], payments: [],
    activity: [{ id: randomUUID(), at: now, actor: 'النظام', action: 'system.initialize', entityType: 'system',
      entityId: '', patientId: '', description: 'تجهيز مساحة العيادة المحلية ببيانات توضيحية', changes: [] }],
  };
}

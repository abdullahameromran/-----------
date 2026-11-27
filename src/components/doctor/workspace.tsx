'use client';

import { Overview } from './overview';
import { PatientList, PatientProfile } from './patients';
import { Appointments } from './appointments';
import { VisitList, VisitEditor } from './visits';
import { Records } from './records';
import { Reports } from './reports';
import { ActivityLog } from './activity';
import { SettingsPage } from './settings';
import { Cashbox } from './cashbox';
import { useClinic } from './context';
import { Empty } from './ui';

const medicalOnly = ['visits', 'reports', 'activity', 'settings'];

export function DoctorWorkspace({ section }: { section: string[] }) {
  const { medical } = useClinic();
  if (!medical && medicalOnly.includes(section[0])) return <Empty title="الصفحة دي للطبيب بس" text="حساب الاستقبال بيشوف المرضى والمواعيد والخزنة والملفات." />;
  switch (section[0]) {
    case 'patients': return section[1] ? <PatientProfile key={section[1]} id={section[1]} /> : <PatientList />;
    case 'appointments': return <Appointments />;
    case 'cashbox': return <Cashbox />;
    case 'visits': return section[1] ? <VisitEditor key={section[1]} id={section[1]} /> : <VisitList />;
    case 'records': return <Records />;
    case 'reports': return <Reports />;
    case 'activity': return <ActivityLog />;
    case 'settings': return <SettingsPage />;
    default: return <Overview />;
  }
}

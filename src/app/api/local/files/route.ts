import { POST as scoped } from '@/app/api/clinics/[clinicId]/files/route';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) { return scoped(request, { params: Promise.resolve({ clinicId: 'local' }) }); }

import { GET as scoped } from '@/app/api/clinics/[clinicId]/backup/route';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return scoped(request, { params: Promise.resolve({ clinicId: 'local' }) }); }

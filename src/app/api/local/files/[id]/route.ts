import { GET as scoped } from '@/app/api/clinics/[clinicId]/files/[id]/route';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) { const { id } = await params; return scoped(request, { params: Promise.resolve({ clinicId: 'local', id }) }); }

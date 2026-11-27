import { ClinicError } from '@/lib/platform/errors';
import { isPrivateIPv4, lanActive } from '@/lib/platform/network';

const loopback = ['localhost', '127.0.0.1', '[::1]'];

/** Loopback always; a private LAN address only for clinic routes while the doctor has clinic-network access on. */
export function hostAllowed(host: string | null, allowLan = false) {
  if (!host) return false;
  let hostname: string;
  try { hostname = new URL(`http://${host}`).hostname; } catch { return false; }
  if (loopback.includes(hostname)) return true;
  return allowLan && isPrivateIPv4(hostname) && lanActive();
}

export function localRequest(request: Request, mutation = false, allowLan = false) {
  const host = request.headers.get('host');
  if (!host) throw new ClinicError('عنوان الطلب غير صحيح.', 403);
  const url = new URL(`http://${host}`);
  if (!hostAllowed(host, allowLan)) throw new ClinicError('هذه النسخة تعمل محليًا فقط.', 403);
  if (mutation) {
    const origin = request.headers.get('origin');
    if (origin) {
      try { if (new URL(origin).host !== url.host) throw new Error('origin'); }
      catch { throw new ClinicError('مصدر الطلب غير مسموح.', 403); }
    }
    if (request.headers.get('sec-fetch-site') === 'cross-site') throw new ClinicError('مصدر الطلب غير مسموح.', 403);
  }
}

export function apiError(error: unknown) {
  if (error instanceof ClinicError) return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof SyntaxError) return Response.json({ error: 'صيغة JSON غير صحيحة.' }, { status: 400 });
  console.error('Local clinic operation failed:', error instanceof Error ? error.name : 'UnknownError');
  return Response.json({ error: 'تعذّر إتمام العملية على الجهاز. تحقق من مساحة التخزين وصلاحية مجلد البيانات.' }, { status: 500 });
}

export const privateHeaders = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };

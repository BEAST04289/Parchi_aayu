import { cookies } from 'next/headers';
import { DEMO_COOKIE, demoCookieOptions, encodeDemo } from '@/lib/auth';
import { ensureDemoEncounter } from '@/lib/seed-demo';
import { HttpError, json, route } from '@/lib/http';

/**
 * Public, no-login entry for judges: auto-seeds and issues a read-only demo cookie scoped to the
 * synthetic demo encounter (alias from DEMO_ENCOUNTER_ALIAS, default D16).
 */
export const POST = route(async (req: Request) => {
  const id = await ensureDemoEncounter().catch(() => null);
  if (!id) throw new HttpError(404, 'The demo encounter could not be initialized.');
  const alias = process.env.DEMO_ENCOUNTER_ALIAS || 'D16';
  (await cookies()).set(DEMO_COOKIE, encodeDemo(id), demoCookieOptions(req));
  return json({ encounter_id: id, alias });
});

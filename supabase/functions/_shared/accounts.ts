import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

import { Problem } from './http.ts';

/** Version of the terms and privacy notice people agree to; bump it when the documents change. */
export const LEGAL_VERSION = '2026-12-02';

/**
 * Staff sign in with a username and members with a phone number or email. Supabase accounts need an
 * email, so usernames and phone numbers become addresses on domains we never send mail to.
 */
export const STAFF_DOMAIN = 'staff.metakai.app';
export const PHONE_DOMAIN = 'phone.metakai.app';

export const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const CODE = /^[a-z0-9][a-z0-9-]{2,30}[a-z0-9]$/;

export const staffEmail = (username: string) => `${username.toLowerCase()}@${STAFF_DOMAIN}`;

/** A member's sign-in name: an email as typed, or a phone number (10 to 15 digits, +91 optional). */
export function memberEmail(identifier: string): string {
  const id = identifier.trim().toLowerCase();
  if (id.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id)) throw new Problem('That email address doesn’t look right.');
    if (id.endsWith(`@${STAFF_DOMAIN}`) || id.endsWith(`@${PHONE_DOMAIN}`)) throw new Problem('Use your own email address.');
    return id;
  }
  const digits = id.replace(/[^\d]/g, '');
  if (digits.length < 10 || digits.length > 15) throw new Problem('Enter a 10-digit phone number or an email address.');
  // Indian numbers are stored with their country code, so 98xxxxxxxx and +91 98xxxxxxxx match.
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `${full}@${PHONE_DOMAIN}`;
}

export function checkPassword(password: string) {
  if (password.length < 8) throw new Problem('Use at least 8 characters for the password.');
  if (password.length > 72) throw new Problem('That password is too long.');
}

export const admin = (): SupabaseClient =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export interface Caller {
  id: string;
  role: 'owner' | 'trainer' | 'member';
  gym_id: string | null;
  display_name: string;
  platform_admin: boolean;
}

/** The signed-in person behind a request, from their access token. */
export async function caller(db: SupabaseClient, req: Request): Promise<Caller> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new Problem('Sign in again to continue.', 401);
  const { data: profile } = await db.from('profiles').select('id, role, gym_id, viewing_gym, display_name, platform_admin').eq('id', data.user.id).single();
  if (!profile) throw new Problem('This account has no profile.', 403);
  // A platform admin acts in the gym they have open.
  if (profile.platform_admin && profile.viewing_gym) profile.gym_id = profile.viewing_gym;
  delete (profile as Record<string, unknown>).viewing_gym;
  if (profile.gym_id) {
    const { data: gym } = await db.from('gyms').select('suspended').eq('id', profile.gym_id).single();
    if (gym?.suspended && !profile.platform_admin) throw new Problem('This gym’s account is paused. Contact the gym.', 403);
  }
  return profile as Caller;
}

/** Creates a sign-in for a new account, translating Supabase's errors into plain ones. */
export async function createLogin(db: SupabaseClient, email: string, password: string, name: string): Promise<string> {
  checkPassword(password);
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
  if (error || !data.user) {
    if (/already|registered|exists/i.test(error?.message ?? '')) throw new Problem('An account with this name already exists. Sign in instead.', 409);
    if (/password/i.test(error?.message ?? '')) throw new Problem('Choose a stronger password: at least 8 characters, not a common one.');
    throw new Problem(error?.message ?? 'Could not create the account.');
  }
  return data.user.id;
}

/** A short random code, used where a readable one is taken. */
export const randomCode = (n = 4) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

export async function recordConsents(db: SupabaseClient, userId: string, kinds: string[], meta: Record<string, unknown>) {
  if (!kinds.length) return;
  await db.from('consents').insert(kinds.map((kind) => ({ user_id: userId, kind, version: LEGAL_VERSION, granted: true, meta })));
}

/** Caps how often one network address can use an endpoint that needs no account (joining, registering). */
export async function limitByAddress(db: SupabaseClient, req: Request, action: string, perDay: number) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  const { data: allowed, error } = await db.rpc('ai_take', { keys: [`${action}:${ip}`], limits: [perDay] });
  if (error) throw error;
  if (!allowed) throw new Problem('Too many attempts from this network today. Try again tomorrow.', 429);
}

export const requestMeta = (req: Request) => ({
  user_agent: (req.headers.get('user-agent') ?? '').slice(0, 300),
  ip: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim().slice(0, 60),
});

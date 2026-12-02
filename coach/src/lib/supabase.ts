import { createClient, FunctionsHttpError } from '@supabase/supabase-js';

/** The gym platform. The key is public by design; row level security decides what each person reads. */
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'metakai.coach.auth' },
});

/** Where members open the app; gym links point here. */
export const MEMBER_APP_URL = (import.meta.env.VITE_MEMBER_APP_URL ?? '').replace(/\/+$/, '') || window.location.origin;

export const joinLink = (code: string) => `${MEMBER_APP_URL}/join/${code}`;

/** Staff sign in with a username, which the server knows as an address on a domain we never mail. */
export const staffEmail = (username: string) => `${username.trim().toLowerCase()}@staff.metakai.app`;

/** Turns any Supabase error into one plain sentence. */
export async function plain(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null);
    if (body?.error) return String(body.error);
  }
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (/invalid login credentials/i.test(message)) return 'That username or password isn’t right.';
  if (/failed to fetch|network/i.test(message)) return 'No connection. Check your internet and try again.';
  if (/jwt|not authenticated/i.test(message)) return 'Please sign in again.';
  return message || 'Something went wrong. Try again.';
}

/** Calls an edge function and returns its answer, throwing a plain sentence on failure. */
export async function callFn<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) throw new Error(await plain(error));
  return data as T;
}

/** Throws the plain message of a query error, else returns its data. */
export async function must<T>(query: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(await plain(error));
  return data as T;
}

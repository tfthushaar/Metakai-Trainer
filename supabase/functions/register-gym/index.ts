// A gym signs up on the dashboard: one request creates the gym with its branding and default features,
// and the owner's username sign-in.
import { admin, CODE, createLogin, limitByAddress, randomCode, recordConsents, requestMeta, staffEmail, USERNAME } from '../_shared/accounts.ts';
import { Problem, serve, str } from '../_shared/http.ts';

const HEX = /^#[0-9a-f]{6}$/i;
const MODULE = /^[a-z_]{2,30}$/;

function slug(text: string) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
}

/** Only the branding keys the apps use, each checked. */
function cleanBranding(b: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  if (typeof b.primary === 'string' && HEX.test(b.primary)) out.primary = b.primary.toUpperCase();
  if (typeof b.secondary === 'string' && HEX.test(b.secondary)) out.secondary = b.secondary.toUpperCase();
  if (typeof b.background === 'string' && HEX.test(b.background)) out.background = b.background.toUpperCase();
  if (b.appearance === 'dark' || b.appearance === 'light' || b.appearance === 'system') out.appearance = b.appearance;
  const welcome = str(b.welcome, 240);
  if (welcome) out.welcome = welcome;
  return out;
}

serve(async (body, req) => {
  const db = admin();
  const gym = (body.gym ?? {}) as Record<string, unknown>;
  const owner = (body.owner ?? {}) as Record<string, unknown>;
  if (body.accept !== true) throw new Problem('Please agree to the terms, privacy policy and data processing terms.');

  const gymName = str(gym.name, 80);
  if (gymName.length < 2) throw new Problem('Enter your gym’s name.');
  const ownerName = str(owner.name, 60);
  if (!ownerName) throw new Problem('Enter your name.');
  const username = str(owner.username, 32).toLowerCase();
  if (!USERNAME.test(username)) throw new Problem('Usernames are 3 to 32 letters or numbers (dots, dashes and underscores are fine).');
  const password = typeof owner.password === 'string' ? owner.password : '';

  await limitByAddress(db, req, 'register', 5);
  let code = str(gym.code, 32).toLowerCase() || slug(gymName);
  if (!CODE.test(code)) code = `${slug(gymName) || 'gym'}-${randomCode()}`.slice(0, 32);
  const { data: taken } = await db.from('gyms').select('id').eq('join_code', code).maybeSingle();
  const { data: takenByTrainer } = await db.from('profiles').select('id').eq('invite_code', code).maybeSingle();
  if (taken || takenByTrainer) {
    if (str(gym.code, 32)) throw new Problem('That gym code is taken. Try another.', 409);
    code = `${code.slice(0, 26)}-${randomCode()}`;
  }
  const { data: sameUser } = await db.from('profiles').select('id').eq('username', username).maybeSingle();
  if (sameUser) throw new Problem('That username is taken. Try another.', 409);

  const modules = Array.isArray((gym.features as Record<string, unknown> | undefined)?.modules)
    ? ((gym.features as Record<string, unknown>).modules as unknown[]).filter((m): m is string => typeof m === 'string' && MODULE.test(m)).slice(0, 40)
    : null;

  const userId = await createLogin(db, staffEmail(username), password, ownerName);
  let gymId: string | null = null;
  try {
    const { data: created, error: gymError } = await db
      .from('gyms')
      .insert({
        name: gymName,
        join_code: code,
        city: str(gym.city, 80) || null,
        branding: cleanBranding((gym.branding ?? {}) as Record<string, unknown>),
        features: modules ? { modules } : {},
        privacy_contact: str(gym.privacy_contact, 200) || null,
        created_by: userId,
      })
      .select('id, join_code')
      .single();
    if (gymError) throw gymError;
    gymId = created.id;
    const { error: profileError } = await db.from('profiles').insert({ id: userId, gym_id: created.id, role: 'owner', display_name: ownerName, username });
    if (profileError) throw profileError;
    await recordConsents(db, userId, ['gym_terms', 'privacy', 'data_processing'], { ...requestMeta(req), gym_id: created.id });
    return { ok: true, username, code: created.join_code };
  } catch (e) {
    if (gymId) await db.from('gyms').delete().eq('id', gymId);
    await db.auth.admin.deleteUser(userId).catch(() => {});
    throw e;
  }
});

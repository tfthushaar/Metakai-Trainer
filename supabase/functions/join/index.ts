// A member joins a gym from its link: one request creates their account, puts them in the gym (with
// the trainer whose code it was) and records what they agreed to. Accounts can only be made this way,
// so nobody gets in without a gym's code.
import { admin, createLogin, limitByAddress, memberEmail, recordConsents, requestMeta } from '../_shared/accounts.ts';
import { Problem, serve, str } from '../_shared/http.ts';

serve(async (body, req) => {
  const db = admin();
  const code = str(body.code, 40).toLowerCase();
  const name = str(body.name, 60);
  const identifier = str(body.identifier, 120);
  const password = typeof body.password === 'string' ? body.password : '';
  const consent = (body.consent ?? {}) as Record<string, unknown>;

  if (name.length < 1) throw new Problem('Enter your name.');
  if (consent.terms !== true) throw new Problem('Please agree to the terms and privacy policy to join.');
  const minor = consent.minor === true;
  const guardian = str(consent.guardian, 80);
  if (minor && (consent.guardianConsent !== true || guardian.length < 2)) {
    throw new Problem('Members under 18 need a parent or guardian to agree. Enter their name and tick the box.');
  }

  // A gym's members often join on the gym's Wi-Fi, so the cap is generous.
  await limitByAddress(db, req, 'join', 60);
  const { data: info, error: infoError } = await db.rpc('join_info', { code });
  if (infoError) throw infoError;
  if (!info) throw new Problem('That gym link isn’t valid any more. Ask your gym for a new one.', 404);

  const email = memberEmail(identifier);
  const userId = await createLogin(db, email, password, name);
  try {
    let trainerId: string | null = null;
    if (info.trainer) {
      const { data: t } = await db.from('profiles').select('id').eq('invite_code', code).maybeSingle();
      trainerId = t?.id ?? null;
    }
    const { error: profileError } = await db.from('profiles').insert({ id: userId, gym_id: info.gym_id, role: 'member', display_name: name });
    if (profileError) throw profileError;
    const { error: memberError } = await db.from('members').insert({ member_id: userId, trainer_id: trainerId });
    if (memberError) throw memberError;
    const kinds = ['terms', 'privacy', 'data_sharing'];
    if (minor) kinds.push('guardian');
    await recordConsents(db, userId, kinds, { ...requestMeta(req), gym_id: info.gym_id, guardian: minor ? guardian : undefined });
  } catch (e) {
    // Never leave a half-made account behind.
    await db.auth.admin.deleteUser(userId).catch(() => {});
    throw e;
  }
  return { ok: true, email, gym: info };
});

// End-to-end check of the gym platform against a live Supabase project: two gyms, a member in each,
// and every read that must (or must not) cross between them. Creates its own test gyms and deletes them.
//
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=<anon key> node supabase/tests/isolation.mjs
const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;
if (!URL || !KEY) throw new Error('Set SUPABASE_URL and SUPABASE_ANON_KEY.');

const run = Date.now().toString(36);
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failures++;
};

async function call(path, { token, body, method = 'POST', headers = {} } = {}) {
  const res = await fetch(`${URL}${path}`, {
    method,
    headers: { apikey: KEY, 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? KEY}`, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

const fn = (name, body, token) => call(`/functions/v1/${name}`, { body, token });
const rpc = (name, body, token) => call(`/rest/v1/rpc/${name}`, { body, token });
const get = (path, token) => call(`/rest/v1/${path}`, { method: 'GET', token });
async function signIn(email, password) {
  const r = await call('/auth/v1/token?grant_type=password', { body: { email, password } });
  if (!r.data?.access_token) throw new Error(`Sign-in failed for ${email}: ${JSON.stringify(r.data)}`);
  return { token: r.data.access_token, id: r.data.user.id };
}

const password = `Test-${run}-pass`;
const gyms = {};
for (const g of ['a', 'b']) {
  const code = `test-${g}-${run}`;
  const r = await fn('register-gym', { accept: true, gym: { name: `Test Gym ${g.toUpperCase()} ${run}`, code }, owner: { name: `Owner ${g}`, username: `owner-${g}-${run}`, password } });
  check(r.status === 200 && r.data.ok, `register gym ${g}`);
  gyms[g] = { code, owner: await signIn(`owner-${g}-${run}@staff.metakai.app`, password) };
}

const info = await rpc('join_info', { code: gyms.a.code });
check(info.status === 200 && info.data?.name?.startsWith('Test Gym A'), 'join_info works before sign-in');
check((await rpc('join_info', { code: 'no-such-gym-code' })).data === null, 'join_info returns nothing for an unknown code');

for (const g of ['a', 'b']) {
  const r = await fn('join', { code: gyms[g].code, name: `Member ${g}`, identifier: `9${String(Date.now()).slice(-8)}${g === 'a' ? 1 : 2}`, password, consent: { terms: true } });
  check(r.status === 200 && r.data.ok, `member joins gym ${g}${r.data?.error ? `: ${r.data.error}` : ''}`);
  if (!r.data?.ok) process.exit(1);
  gyms[g].member = await signIn(r.data.email, password);
}
check((await fn('join', { code: gyms.a.code, name: 'x', identifier: 'someone@example.com', password })).status === 400, 'join without consent is refused');
check((await call('/auth/v1/signup', { body: { email: `x${run}@example.com`, password } })).status >= 400, 'public sign-up is closed');

// Each member stores a weight and a health marker.
for (const g of ['a', 'b']) {
  const m = gyms[g].member;
  const rows = [
    { member_id: m.id, tbl: 'weight_entries', id: `w-${g}`, data: { id: `w-${g}`, kg: 80, date_key: '2026-12-01' }, updated_at: new Date().toISOString(), deleted: false },
    { member_id: m.id, tbl: 'health_markers', id: `h-${g}`, data: { id: `h-${g}`, kind: 'glucose', value: 90 }, updated_at: new Date().toISOString(), deleted: false },
  ];
  const r = await call('/rest/v1/member_rows?on_conflict=member_id,tbl,id', { token: m.token, body: rows, headers: { Prefer: 'resolution=merge-duplicates' } });
  check(r.status === 201 || r.status === 200, `member ${g} uploads rows`);
}

const a = gyms.a;
const b = gyms.b;
const ownerARows = (await get(`member_rows?select=tbl,member_id`, a.owner.token)).data;
check(Array.isArray(ownerARows) && ownerARows.every((r) => r.member_id === a.member.id), 'owner A sees only gym A member data');
check(ownerARows.some((r) => r.tbl === 'weight_entries'), 'owner A sees the shared weight');
check(!ownerARows.some((r) => r.tbl === 'health_markers'), 'owner A does not see unshared health data');
check((await get(`member_rows?member_id=eq.${a.member.id}`, b.owner.token)).data.length === 0, 'owner B cannot read gym A member data');
check((await get(`member_rows?member_id=eq.${a.member.id}`, b.member.token)).data.length === 0, 'member B cannot read member A data');
check((await get(`profiles?id=eq.${a.member.id}`, b.owner.token)).data.length === 0, 'owner B cannot see member A profile');
check((await get(`profiles?role=eq.owner`, b.member.token)).data.every((p) => p.gym_id !== null && p.id !== a.owner.id), 'member B sees only their own gym staff');
check((await get(`gyms?select=id`, b.member.token)).data.length === 1, 'member B sees one gym');

// Staff of B can't message or set targets for A's member.
check((await call('/rest/v1/messages', { token: b.owner.token, body: { member_id: a.member.id, sender_id: b.owner.id, body: 'hi' } })).status >= 400, 'owner B cannot message member A');
check((await call('/rest/v1/coach_targets', { token: b.owner.token, body: { member_id: a.member.id, kcal: 2000 } })).status >= 400, 'owner B cannot set targets for member A');
check((await call('/rest/v1/messages', { token: a.owner.token, body: { member_id: a.member.id, sender_id: a.owner.id, body: 'Welcome!' } })).status === 201, 'owner A messages member A');
check((await get('messages?select=body', a.member.token)).data?.[0]?.body === 'Welcome!', 'member A reads the message');
check((await get('messages?select=body', b.member.token)).data.length === 0, 'member B sees no messages from gym A');

// Sharing: member A turns on health, then the owner sees it.
await call(`/rest/v1/members?member_id=eq.${a.member.id}`, { method: 'PATCH', token: a.member.token, body: { shared: ['nutrition', 'body', 'training', 'recovery', 'habits', 'health'] } });
check((await get(`member_rows?tbl=eq.health_markers`, a.owner.token)).data.length === 1, 'owner A sees health data once shared');
check((await call(`/rest/v1/members?member_id=eq.${a.member.id}`, { method: 'PATCH', token: a.member.token, body: { trainer_id: a.owner.id } })).status >= 400, 'members cannot pick their own trainer column');

// Posts, feed and leaderboard stay inside each gym.
check((await call('/rest/v1/posts', { token: a.owner.token, body: { gym_id: (await get('gyms?select=id', a.owner.token)).data[0].id, title: 'Deadlift day', kind: 'news' } })).status === 201, 'owner A posts to the feed');
check((await rpc('gym_feed', {}, a.member.token)).data.length === 1, 'member A sees the post');
check((await rpc('gym_feed', {}, b.member.token)).data.length === 0, 'member B does not');
check((await rpc('platform_gyms', {}, a.owner.token)).data.length === 0, 'gym owners cannot list other gyms');

// Internal functions are not callable.
check((await rpc('forget_coaching', { member: a.member.id }, b.owner.token)).status >= 400, 'internal forget_coaching is not callable');
check((await rpc('ai_take', { keys: ['x'], limits: [1] }, b.owner.token)).status >= 400, 'internal ai_take is not callable');

// Leaving the gym takes the coaching with it; the member's own rows stay theirs.
await rpc('leave_gym', {}, a.member.token);
check((await get('messages?select=id', a.member.token)).data.length === 0, 'leaving removes the coach messages');
check((await get(`member_rows?member_id=eq.${a.member.id}`, a.owner.token)).data.length === 0, 'after leaving, owner A sees nothing');
check((await get('member_rows?select=id', a.member.token)).data.length === 2, 'member A still has their own data');

// Clean up: members delete their accounts, owners delete their gyms.
for (const g of ['a', 'b']) {
  check((await fn('staff', { action: 'delete_account' }, gyms[g].member.token)).status === 200, `member ${g} deletes their account`);
}
check((await get('member_rows?select=id', a.member.token)).status >= 400 || (await get('member_rows?select=id', a.member.token)).data.length === 0, 'deleted account has no data left');
for (const g of ['a', 'b']) {
  const name = `Test Gym ${g.toUpperCase()} ${run}`;
  check((await fn('staff', { action: 'delete_gym', confirm: name }, gyms[g].owner.token)).status === 200, `gym ${g} deleted`);
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);

// Small helpers every function shares: CORS for the member app and dashboard, JSON replies and
// friendly errors. The apps send a bearer token, never cookies, so any origin may call.
export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** An error whose message is safe and useful to show the person. */
export class Problem extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export function serve(handler: (body: Record<string, unknown>, req: Request) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: 'The request was not valid JSON.' }, 400);
    }
    try {
      return json(await handler(body ?? {}, req));
    } catch (e) {
      if (e instanceof Problem) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong on our side. Try again in a moment.' }, 500);
    }
  });
}

export const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

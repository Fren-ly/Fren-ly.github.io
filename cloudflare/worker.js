// Fren-ly sync. Holds one scrambled copy of the memory; it cannot read it.
// Needs: a D1 database bound as DB, and a secret named SYNC_CODE (made by the app).
const ALLOWED = ['https://fren-ly.github.io', 'http://127.0.0.1:47813'];
const MAX = 1_500_000;
let made = false;

async function same(a, b) {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = [await h(a), await h(b)];
  let d = 0;
  for (let i = 0; i < 32; i++) d |= x[i] ^ y[i];
  return d === 0;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', path = new URL(req.url);
    const head = {
      'Cache-Control': 'no-store', Vary: 'Origin',
      ...(ALLOWED.includes(origin) && {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, PUT, DELETE',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
      }),
    };
    const json = (o, status = 200) => Response.json(o, { status, headers: head });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });

    const code = (env.SYNC_CODE || '').trim();
    const missing = !env.DB ? 'no-db' : code.length < 30 ? 'no-code' : '';
    if (path.pathname === '/') {
      const text = { '': 'Fren-ly sync is ready.', 'no-db': 'Not ready: add the D1 database as a binding named DB.', 'no-code': 'Not ready: add the secret named SYNC_CODE.' };
      return new Response(text[missing], { headers: head });
    }
    if (path.pathname !== '/v1') return json({ error: 'not-found' }, 404);
    if (missing) return json({ error: missing }, 503);
    if (!(await same((req.headers.get('Authorization') || '').replace(/^Bearer /, ''), code))) return json({ error: 'code' }, 401);

    if (!made) {
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS box (id INTEGER PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL)').run();
      made = true;
    }
    const read = async () => (await env.DB.prepare('SELECT rev, data FROM box WHERE id = 1').first()) || { rev: 0, data: null };

    if (req.method === 'GET') {
      const now = await read();
      if (now.rev && String(now.rev) === path.searchParams.get('rev')) return new Response(null, { status: 204, headers: head });
      return json(now);
    }
    if (req.method === 'PUT') {
      const raw = await req.text();
      if (raw.length > MAX) return json({ error: 'too-big' }, 413);
      let b;
      try { b = JSON.parse(raw); } catch { return json({ error: 'bad' }, 400); }
      if (!Number.isInteger(b.base) || typeof b.data !== 'string') return json({ error: 'bad' }, 400);
      // Only the newest copy may be replaced, so two devices can never overwrite each other.
      const rev = Math.max(b.base + 1, Date.now());
      const q = b.base === 0
        ? env.DB.prepare('INSERT OR IGNORE INTO box (id, rev, data) VALUES (1, ?, ?)').bind(rev, b.data)
        : env.DB.prepare('UPDATE box SET rev = ?, data = ? WHERE id = 1 AND rev = ?').bind(rev, b.data, b.base);
      const done = await q.run();
      return done.meta.changes ? json({ rev }) : json(await read(), 409);
    }
    if (req.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM box WHERE id = 1').run();
      return json({ rev: 0 });
    }
    return json({ error: 'method' }, 405);
  },
};

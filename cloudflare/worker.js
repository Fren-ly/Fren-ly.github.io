// Fren-ly storage and pictures. It holds one scrambled copy of the memory and cannot read it.
// Needs: a D1 database bound as DB, and a secret named SYNC_CODE (made by the app).
// For pictures: a Workers AI binding named AI. Picture descriptions are not scrambled.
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
        'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
      }),
    };
    const json = (o, status = 200) => Response.json(o, { status, headers: head });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });

    const code = (env.SYNC_CODE || '').trim();
    const missing = !env.DB ? 'no-db' : code.length < 30 ? 'no-code' : '';
    if (path.pathname === '/') {
      const text = { '': 'Fren-ly sync is ready. Pictures are ' + (env.AI ? 'ready too.' : 'off: add a Workers AI binding named AI.'), 'no-db': 'Not ready: add the D1 database as a binding named DB.', 'no-code': 'Not ready: add the secret named SYNC_CODE.' };
      return new Response(text[missing], { headers: head });
    }
    if (!['/v1', '/can', '/image'].includes(path.pathname)) return json({ error: 'not-found' }, 404);
    if (missing) return json({ error: missing }, 503);
    if (!(await same((req.headers.get('Authorization') || '').replace(/^Bearer /, ''), code))) return json({ error: 'code' }, 401);

    if (path.pathname === '/can') return json({ image: !!env.AI });
    if (path.pathname === '/image') {
      if (!env.AI) return json({ error: 'no-ai' }, 503);
      if (req.method !== 'POST') return json({ error: 'method' }, 405);
      const raw = await req.text();
      if (raw.length > MAX) return json({ error: 'too-big' }, 413);
      let b;
      try { b = JSON.parse(raw); } catch { return json({ error: 'bad' }, 400); }
      const prompt = String(b.prompt || '').trim().slice(0, 2000), side = v => String(Math.min(1280, Math.max(256, Math.round((+v || 1024) / 16) * 16)));
      if (!prompt) return json({ error: 'bad' }, 400);
      const form = new FormData();
      form.append('prompt', prompt); form.append('width', side(b.width)); form.append('height', side(b.height));
      (Array.isArray(b.images) ? b.images : []).slice(0, 2).forEach((x, i) => form.append('input_image_' + i, new Blob([Uint8Array.from(atob(x), c => c.charCodeAt(0))], { type: 'image/jpeg' })));
      const packed = new Response(form);
      try {
        const out = await env.AI.run('@cf/black-forest-labs/flux-2-klein-4b', { multipart: { body: packed.body, contentType: packed.headers.get('content-type') } });
        return out?.image ? json({ image: out.image }) : json({ error: 'refused' }, 502);
      } catch (e) {
        const m = String(e?.message || e);
        return json({ error: /neuron|quota|allocation|429|limit/i.test(m) ? 'limit' : /nsfw|flagged|safety|moderat/i.test(m) ? 'refused' : 'picture', detail: m.slice(0, 200) }, 502);
      }
    }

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

// Supabase storage: one row holds everything, and `rev` stops two windows from overwriting each other.
// The secret key stays in this local server; the page never receives it.
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SECRET_KEY || '';
const ROW = `${URL_}/rest/v1/focus_state?id=eq.main`;

async function call(url, method = 'GET', body) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=representation' };
  if (KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${KEY}`; // older service_role keys
  let r;
  try {
    r = await fetch(url, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  } catch { throw Error('no connection'); }
  const text = await r.text();
  if (r.ok) return JSON.parse(text);
  let code; try { code = JSON.parse(text).code; } catch {}
  if (code === 'PGRST205' || code === '42P01') throw Error('the table is missing, run supabase/schema.sql');
  if (r.status === 401 || r.status === 403) throw Error('the secret key was not accepted');
  throw Error(`error ${r.status}`);
}
const pick = ([row] = []) => row && { rev: row.rev, projects: row.projects };

module.exports = {
  on: Boolean(URL_ && KEY),
  read: async () => pick(await call(`${ROW}&select=rev,projects`)),
  create: async s => pick(await call(`${URL_}/rest/v1/focus_state`, 'POST', { id: 'main', rev: s.rev, projects: s.projects })),
  write: async (rev, projects) =>
    (await call(`${ROW}&rev=eq.${rev}&select=rev`, 'PATCH', { rev: rev + 1, projects, updated_at: new Date().toISOString() })).length === 1,
};

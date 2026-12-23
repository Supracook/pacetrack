// Pacetrack: local server. No packages to install.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const ai = require('./ai');

// settings from .env (never committed)
try {
  for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*["']?(.*?)["']?\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
} catch {}
const cloud = require('./cloud');

const PORT = Number(process.env.PORT) || 4747;
const DATA = path.resolve(process.env.DATA_FILE || path.join(__dirname, 'data', 'data.json'));
const BACKUPS = path.join(path.dirname(DATA), 'backups');
const URL_ = `http://localhost:${PORT}`;
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
const openBrowser = () => process.argv.includes('--open') && execFile('open', [URL_]);

fs.mkdirSync(BACKUPS, { recursive: true });

function readLocal() {
  if (!fs.existsSync(DATA)) return { rev: 0, projects: [] };
  return JSON.parse(fs.readFileSync(DATA, 'utf8'));
}

function writeLocal(state) {
  // once a day the previous version is kept, for the last 30 days
  if (fs.existsSync(DATA)) {
    const day = new Date().toLocaleDateString('sv');
    const copy = path.join(BACKUPS, `${day}.json`);
    if (!fs.existsSync(copy)) fs.copyFileSync(DATA, copy);
    const old = fs.readdirSync(BACKUPS).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().slice(0, -30);
    for (const f of old) fs.unlinkSync(path.join(BACKUPS, f));
  }
  fs.writeFileSync(DATA + '.tmp', JSON.stringify(state, null, 2));
  fs.renameSync(DATA + '.tmp', DATA);
}

let compared = false;
// With Supabase connected it is the source; the local file is a copy for when it can't be reached.
async function load() {
  const local = readLocal();
  if (!cloud.on) return local;
  let remote;
  try { remote = await cloud.read() || await cloud.create(local); } catch (e) {
    console.error(`Supabase: ${e.message}`);
    return { ...local, offline: true };
  }
  const same = JSON.stringify(remote.projects) === JSON.stringify(local.projects);
  if (!compared && !same && local.projects.length) fs.copyFileSync(DATA, path.join(BACKUPS, `before-cloud-${Date.now()}.json`));
  compared = true;
  if (remote.rev !== local.rev || !same) writeLocal(remote);
  return remote;
}

// returns the saved revision, or the newer state when someone else saved first
async function save(rev, projects) {
  if (!cloud.on) {
    const cur = readLocal();
    if (rev !== cur.rev) return { conflict: cur };
    writeLocal({ rev: rev + 1, projects });
    return { rev: rev + 1 };
  }
  let ok;
  try { ok = await cloud.write(rev, projects); } catch (e) {
    console.error(`Supabase: ${e.message}`);
    throw Error('cloud');
  }
  if (!ok) {
    const cur = await load();
    if (cur.offline) throw Error('cloud');
    return { conflict: cur };
  }
  writeLocal({ rev: rev + 1, projects });
  return { rev: rev + 1 };
}

try { readLocal(); } catch (e) {
  console.error(`Couldn't read the data file: ${DATA}\n${e.message}\nEarlier versions: ${BACKUPS}`);
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const json = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  // only from this computer and only from this page
  if (!HOSTS.includes(req.headers.host)) return json(403, { error: 'host' });
  const origin = req.headers.origin;
  if (origin && !HOSTS.some(h => origin === `http://${h}`)) return json(403, { error: 'origin' });

  if (req.method === 'GET' && (req.url === '/' || req.url === '/?web')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(path.join(__dirname, 'index.html')));
  }
  if (req.method === 'GET' && /^\/fonts\/inter_(regular|medium|bold)\.ttf$/.test(req.url)) {
    res.writeHead(200, { 'Content-Type': 'font/ttf', 'Cache-Control': 'max-age=86400' });
    return res.end(fs.readFileSync(path.join(__dirname, req.url)));
  }
  if (req.url === '/api/state' && req.method === 'GET') {
    load().then(s => json(200, s), e => json(500, { error: e.message }));
    return;
  }
  if (req.url === '/api/state' && req.method === 'PUT') {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', async () => {
      try {
        const next = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!Array.isArray(next.projects) || !Number.isInteger(next.rev)) return json(400, { error: 'projects' });
        const r = await save(next.rev, next.projects);
        if (r.conflict) return json(409, r.conflict);
        json(200, { rev: r.rev });
      } catch (e) { json(e.message === 'cloud' ? 502 : 500, { error: e.message }); }
    });
    return;
  }
  if (req.url === '/api/cloud' && req.method === 'GET') {
    if (!cloud.on) return json(200, { state: 'off' });
    cloud.read().then(() => json(200, { state: 'ok' }), e => json(200, { state: 'error', error: e.message }));
    return;
  }
  if (req.url === '/api/ai' && req.method === 'GET') {
    ai.status().then(s => json(200, s), e => json(500, { error: e.message }));
    return;
  }
  if (req.url === '/api/ai/login' && req.method === 'POST') { ai.startLogin(); return json(200, {}); }
  if (req.url === '/api/ai/plan' && req.method === 'POST') {
    const chunks = [], stop = new AbortController();
    res.on('close', () => { if (!res.writableEnded) stop.abort(); });
    req.on('data', c => chunks.push(c));
    req.on('end', async () => {
      try {
        const b = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!String(b.goal || '').trim()) return json(400, { error: 'goal' });
        json(200, await ai.plan(b, stop.signal));
      } catch (e) { if (!res.destroyed) json(502, { error: e.message, code: e.code }); }
    });
    return;
  }
  json(404, { error: 'not found' });
});

server.on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`Port ${PORT} is in use, so the app is probably already running: ${URL_}`);
  openBrowser();
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`App running at ${URL_}\nTo stop: Ctrl+C or close this window`);
  openBrowser();
});

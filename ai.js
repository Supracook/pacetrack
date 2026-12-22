// Plans milestones with the Claude installed on this Mac (your own Claude account, no API key).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function findClaude() {
  const home = os.homedir();
  const fixed = [process.env.CLAUDE_BIN, path.join(home, '.local/bin/claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude'];
  for (const f of fixed) if (f && fs.existsSync(f)) return f;
  // the version that ships with the Claude app, newest first
  const root = path.join(home, 'Library/Application Support/Claude/claude-code');
  const ls = d => { try { return fs.readdirSync(d).map(x => path.join(d, x)); } catch { return []; } };
  const tail = 'claude.app/Contents/MacOS/claude';
  return ls(root).flatMap(v => [path.join(v, tail), ...ls(v).map(h => path.join(h, tail))])
    .filter(f => fs.existsSync(f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || null;
}

function run(args, { input = '', timeout = 20000, signal } = {}) {
  return new Promise((resolve, reject) => {
    const bin = findClaude();
    if (!bin) return reject(Object.assign(Error('missing'), { code: 'missing' }));
    // only the user's own sign-in: inherited Claude variables are not passed on
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/.test(k)));
    const child = spawn(bin, args, { env, cwd: os.tmpdir(), timeout, signal });
    let out = '', err = '';
    child.stdout.setEncoding('utf8').on('data', d => out += d);
    child.stderr.setEncoding('utf8').on('data', d => err += d);
    child.on('error', reject);
    child.on('close', (code, sig) => resolve({ code, sig, out, err }));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

async function status() {
  if (!findClaude()) return { state: 'missing' };
  const r = await run(['auth', 'status']);
  try { return { state: JSON.parse(r.out).loggedIn ? 'ready' : 'login' }; } catch { return { state: 'login' }; }
}

let login = null;
function startLogin() {
  if (login) return;
  // opens Claude's sign-in page in the browser; this app never sees the password
  login = run(['auth', 'login'], { timeout: 5 * 60000 }).catch(() => {}).finally(() => { login = null; });
}

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['name', 'milestones'],
  properties: {
    name: { type: 'string' },
    milestones: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['title', 'detail', 'steps'],
      properties: { title: { type: 'string' }, detail: { type: 'string' }, steps: { type: 'array', items: { type: 'string' } } },
    } },
  },
};
const SYSTEM = `You break one person's goal into milestones for a visual progress line.
Reply in the language the goal is written in, in plain everyday words.
- 4 to 8 milestones, in the order they should happen, ending with the goal itself reached.
- Each milestone is a checkable result, not an activity. Title: at most 6 words.
- detail: one sentence saying how the person will know it is done.
- steps: 2 to 4 short concrete actions.
- Start from where the person is now. Never repeat a milestone they already have; add only what is missing.
- Do not invent dates, prices or facts about the person.
- name: a short name for the goal, at most 5 words.`;

async function plan({ goal, now, existing }, signal) {
  const input = [
    `Goal:\n${goal}`,
    now && `Where I am now, and constraints:\n${now}`,
    existing?.length && `Milestones already on the line:\n${existing.map(m => `- ${m.title}${m.done ? ' (done)' : ''}`).join('\n')}`,
  ].filter(Boolean).join('\n\n');
  const r = await run(['-p', '--model', 'sonnet', '--system-prompt', SYSTEM, '--tools', '', '--strict-mcp-config',
    '--setting-sources', '', '--no-session-persistence', '--output-format', 'json', '--json-schema', JSON.stringify(SCHEMA)],
    { input, timeout: 120000, signal });
  let b;
  try { b = JSON.parse(r.out); } catch { throw Error(r.sig ? 'timeout' : (r.err.trim().slice(0, 300) || 'empty')); }
  if (b.is_error) throw Object.assign(Error(String(b.result || b.subtype).slice(0, 300)), { code: b.api_error === 'no_credential' ? 'login' : undefined });
  let p = b.structured_output;
  if (!p) { try { p = JSON.parse(String(b.result).replace(/^[^{]*/, '').replace(/[^}]*$/, '')); } catch { throw Error('format'); } }
  const s = x => String(x ?? '').trim();
  const milestones = (Array.isArray(p.milestones) ? p.milestones : []).slice(0, 12)
    .map(m => ({ title: s(m.title), detail: s(m.detail), steps: (Array.isArray(m.steps) ? m.steps : []).map(s).filter(Boolean).slice(0, 8) }))
    .filter(m => m.title);
  if (!milestones.length) throw Error('format');
  return { name: s(p.name), milestones };
}

module.exports = { status, startLogin, plan };

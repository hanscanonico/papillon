// Makes a new night each morning, once the midnight analysis is out, and the nights of a month ago that the next three mornings need, if they are missing; then sleeps until the next. It has a container of its own, which works after everybody else on the machine.
// STATE=<folder> node server/nightly.mjs
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { plus } from '../public/world.mjs'; import { AGO } from './fault.mjs'; import { real } from './night.mjs';
const root = path.resolve(import.meta.dirname, '..'), state = process.env.STATE ?? path.join(root, 'work/state'), days = path.join(state, 'days'), wait = ms => new Promise(f => setTimeout(f, ms));
/** changes when the site has been brought up to date */
const version = () => ['server', 'public', 'public/seasons'].flatMap(d => fs.readdirSync(path.join(root, d)).map(f => fs.statSync(path.join(root, d, f)).mtimeMs)).join();
/** the big tables go after eight nights, the small maps after forty, the photographs after two months (they come back if somebody asks); the starts stay, for the links */
function tidy() { const P = path.join(state, 'photos'); if (fs.existsSync(P)) for (const f of fs.readdirSync(P)) if (Date.now() - fs.statSync(path.join(P, f)).mtimeMs > 60 * 864e5) fs.rmSync(path.join(P, f), { force: true }); if (!fs.existsSync(days)) return; const L = fs.readdirSync(days).filter(d => /^\d{4}-\d\d-\d\d$/.test(d)).sort().reverse(); for (const [f, keep] of [['table.bin', 8], ['sea.bin', 40], ['late.bin', 40]]) for (const d of L.slice(keep)) fs.rmSync(path.join(days, d, f), { force: true }); }
const THREADS = +(process.env.THREADS ?? 8), run = (day, late) => new Promise(ok => { const k = spawn(process.execPath, [path.join(root, 'server/night.mjs'), state, day, process.env.WORLDS ?? '100', String(late ? Math.ceil(THREADS / 2) : THREADS)], { stdio: 'inherit' }); k.on('error', () => ok(1)); k.on('exit', ok); }), first = version(), tries = new Map(); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
for (;;) {
  // the analysis of midnight is complete a little after 03:30 UTC. This morning's culprit is looked for in the worlds of thirty days ago, tomorrow's in those of twenty-nine
  const now = new Date(), today = now.toISOString().slice(0, 10), ready = now.getUTCHours() * 60 + now.getUTCMinutes() >= 215, has = (d, f) => fs.existsSync(path.join(days, d, f)), past = [0, 1, 2].map(i => plus(today, i - AGO)), day = [...ready ? [today] : [], ...past].find(d => !has(d, 'night.json') && !(tries.get(d)?.next > Date.now()));
  tidy(); for (const d of [today, plus(today, -1)]) if (has(d, 'start.bin') && !has(d, 'real.bin')) try { await real(state, d); } catch (e) { console.error('the real morning of', d, e.message); }
  if (day) {
    // a night that fails is tried again later and later, and does not keep the others waiting; an analysis that is only late is asked for every five minutes
    const c = await run(day, day !== today); if (c === 0 && has(day, 'night.json')) tries.delete(day); else if (c === 2 && day === today) tries.set(day, { n: 0, next: Date.now() + 300000 }); else { const n = (tries.get(day)?.n ?? 0) + 1; tries.set(day, { n, next: Date.now() + Math.min(1440, 10 * 4 ** (n - 1)) * 60000 }); console.log(day, 'failed', n, 'times'); }
    if (version() === first) continue;
  }
  if (version() !== first) process.exit(0); await wait(60000);
}

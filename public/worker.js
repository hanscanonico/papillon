// Runs one world on the visitor's machine. Every three hours of its time it sends a picture; every day, what the day was like in each square.
import { Air } from './air.mjs'; import { World, Diary, FRAMES } from './world.mjs'; import { readBox } from './pack.mjs';
let world = null, diary = null, turn = 0;
onmessage = async ({ data: m }) => {
  if (m.files) { try { const air = await Air.open(m.files.air), S = new Map(m.files.seasons.map(b => { const x = readBox(b); return [x.head.season, x]; })); world = new World(air, readBox(m.files.ground), readBox(m.files.start), p => S.get(p)); diary = new Diary(air.S); postMessage({ ready: true }); } catch (e) { postMessage({ failed: String(e?.message ?? e) }); } return; }
  const mine = ++turn; if (m.stop) return; world.begin(m.flap ?? null); diary.clear(); const n = m.days * FRAMES, { S } = world;
  for (let k = 1; k <= n; k++) {
    const f = world.frame(), p = new Int16Array(S), rain = new Uint8Array(S), c = new Int8Array(S), t = f.t.slice(); for (let i = 0; i < S; i++) { p[i] = Math.max(-3200, Math.min(3200, Math.round((f.sea[i] - 1013) * 50))); rain[i] = Math.min(255, Math.sqrt(Math.max(0, f.rain[i])) * 40); c[i] = Math.max(-126, Math.min(126, Math.round((f.t[i] - 273.15) * 2))); }
    const o = { turn: m.turn, k, p, rain, c, t }, give = [p.buffer, rain.buffer, c.buffer, t.buffer]; if (diary.add(f)) { o.day = diary.close(); give.push(o.day.buffer); } postMessage(o, give); if (k % 2 === 0) { await new Promise(f => setTimeout(f, 0)); if (mine !== turn) return; }
  }
  postMessage({ turn: m.turn, done: true });
};

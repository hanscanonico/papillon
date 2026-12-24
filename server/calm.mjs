// The computer at home works for others too. The night's work keeps out of their hours, begins only when the rest of the computer is calm, and makes way when it is not.
import fs from 'node:fs';
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, minute = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
/** "03:55-06:45,11:25-12:45", local time, as pairs of minutes of the day */
export const hours = s => s.split(',').filter(Boolean).map(p => p.split('-').map(minute));
/** does work that begins now and lasts so many minutes touch one of those hours? They may go past midnight, and so may the work */
export function taken(quiet, now = new Date(), long = 0) { const t = now.getHours() * 60 + now.getMinutes(); return quiet.some(([a, b]) => { const n = (b - a + 1440) % 1440, since = (t - a + 1440) % 1440; return since < n || 1440 - since <= long; }); }
/** what the whole computer has left, which a container sees too: free memory in MB, and how many programs want a processor. One that does not say is taken to be calm */
export const machine = () => ({ free: +(/MemAvailable:\s+(\d+)/.exec(read('/proc/meminfo'))?.[1] ?? Infinity) / 1024, load: parseFloat(read('/proc/loadavg')) || 0 });
/** calm enough to begin, and too busy to go on: far apart, so that the work does not come and go */
export const calm = (m = machine()) => m.free > 4000 && m.load < 9, busy = (m = machine()) => m.free < 3000 || m.load >= 12;

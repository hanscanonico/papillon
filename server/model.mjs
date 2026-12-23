// The model as visitors run it, kept for good under its own name: a link to an old world must always give the same world.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const pub = path.resolve(import.meta.dirname, '../public'), PARTS = ['air.wasm', 'ground.bin', 'air.mjs', 'pack.mjs', 'world.mjs', 'worker.js', ...fs.readdirSync(path.join(pub, 'seasons')).sort().map(f => 'seasons/' + f)], h = crypto.createHash('sha256');
const FILES = new Map(PARTS.map(f => [f, fs.readFileSync(path.join(pub, f))])); for (const [f, b] of FILES) h.update(f).update(b); export const MODEL = h.digest('hex').slice(0, 12);
/** @returns the folder where it is */
export function keep(state) { const nest = path.join(state, 'models', MODEL), part = `${nest}.${process.pid}`; if (!fs.existsSync(nest)) try { fs.mkdirSync(path.join(part, 'seasons'), { recursive: true }); for (const [f, b] of FILES) fs.writeFileSync(path.join(part, f), b); fs.renameSync(part, nest); } catch (e) { fs.rmSync(part, { recursive: true, force: true }); if (!fs.existsSync(nest)) throw e; } return nest; }

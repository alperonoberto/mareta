// Número de compilación: la hora del último cambio. Siempre crece, así que la app sabe qué versión es más nueva.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const lastCommit = () => { try { return +execSync('git log -1 --format=%ct', { cwd: new URL('..', import.meta.url) }).toString(); } catch { return 0; } };
export const build = +process.env.MARETA_BUILD || lastCommit() || Math.floor(Date.now() / 1000);
export const version = pkg.version;
export const nativo = pkg.mareta.nativo;

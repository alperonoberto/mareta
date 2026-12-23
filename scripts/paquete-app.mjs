// Prepara lo que descargan las apps para actualizarse solas: dist/app/version.json y el paquete con el juego.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build, version, nativo } from './version.mjs';
const dist = new URL('../dist/', import.meta.url), file = `mareta-${build}.zip`;
rmSync(new URL('app', dist), { recursive: true, force: true }); mkdirSync(new URL('app', dist));
execFileSync('zip', ['-qr', '-X', `app/${file}`, '.', '-x', 'app/*'], { cwd: dist });
const zip = readFileSync(new URL(`app/${file}`, dist)), info = { build, version, nativo, file, checksum: createHash('sha256').update(zip).digest('hex'), bytes: zip.length };
writeFileSync(new URL('app/version.json', dist), JSON.stringify(info, null, 2) + '\n'); console.log(info);

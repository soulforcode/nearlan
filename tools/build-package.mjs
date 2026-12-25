// Taşınabilir paketi üretir: paket/Nearlan-win32-x64/ ve paket/Nearlan-<sürüm>-windows.zip
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT, buildApp, pkg } from './packaged-app.mjs';

const out = path.join(ROOT, 'paket');
const { dir, files } = await buildApp(out);
const zip = path.join(out, `Nearlan-beta-v${pkg.version.replace(/\.0$/, '')}-windows.zip`);
await fs.rm(zip, { force: true });
execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', out, path.basename(dir)]);
const buf = await fs.readFile(zip);
console.log(dir, files.length, 'dosya');
console.log(zip, (buf.length / 1e6).toFixed(0), 'MB', createHash('sha256').update(buf).digest('hex'));

// Uçtan uca denemede (yalnız paketlenmemiş uygulamada) gerçek Minecraft sunucusunun ve Mojang'ın yerine geçer: hiçbir şey indirilmez, gerçek sunucu çalışmaz.
import path from 'node:path';
import { ROOT } from './helpers.js';
import { net } from './mc-helpers.js';

const { fetcher, download, text } = net();
export const fake = { fetcher, download, text, guard: path.join(ROOT, 'test', 'fake-mc.cjs'), java: async ({ need }) => `java${need}.exe` };

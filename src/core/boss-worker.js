// boss-book.js'in dosya okuma işini ayrı iş parçacığında yapar; ekran donmaz. Dosyalar yalnız okunur.
import { parentPort } from 'node:worker_threads';
import { bossesOf } from './boss-book.js';

parentPort.on('message', async (file) => parentPort.postMessage(await bossesOf(file).catch(() => [])));

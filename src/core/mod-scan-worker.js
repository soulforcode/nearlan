// mod-scan.js'in dosya okuma işini ayrı iş parçacığında yapar. Dosyalar yalnız okunur, çalıştırılmaz.
import { parentPort } from 'node:worker_threads';
import { scanJar } from './mod-scan.js';

let line = Promise.resolve();
parentPort.on('message', ({ no, file }) => { line = line.then(async () => parentPort.postMessage({ no, value: await scanJar(file) })); });

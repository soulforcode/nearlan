// Uygulamayla gelen basit test sunucusu. Gerçek oyun sunucusu gibi davranır:
// port dinler, "Hazır" yazar, dünya kaydı tutar, "dur" komutuyla düzgün kapanır.
const http = require('node:http');
const dgram = require('node:dgram');
const fs = require('node:fs');
const path = require('node:path');

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const host = arg('dinle', '127.0.0.1');
const port = Number(arg('port', 27100));
const title = arg('baslik', 'Test sunucusu');
const file = path.join(process.cwd(), 'dunya', 'kayit.json');

let world = { ziyaret: 0 };
try { world = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* ilk açılış */ }
const save = () => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(world));
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const web = http.createServer((req, res) => {
  world.ziyaret++;
  console.log(`Oyuncu bağlandı (${world.ziyaret}. ziyaret)`);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Connection', 'close');
  res.end(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>
<body style="font:20px/1.6 system-ui;display:grid;place-items:center;height:90vh;text-align:center">
<div><h1>Bağlandın 🎉</h1><p lang="en">Connected. The room and the virtual network work.</p><p>${esc(title)} sanal ağ üzerinden yanıt veriyor.</p><p>Bu dünyadaki ziyaret sayısı: <b>${world.ziyaret}</b></p></div>`);
});
const udp = dgram.createSocket('udp4');
udp.on('message', (m, r) => { if (m.length <= 64) udp.send(m, r.port, r.address, () => {}); });
const fail = (e) => { console.error('HATA ' + e.message); process.exit(1); };
web.on('error', fail);
udp.on('error', fail);

const stop = () => { save(); console.log('Dünya kaydedildi, kapanıyor.'); process.exit(0); };
let rest = '';
process.stdin.on('data', (d) => {
  rest += d;
  const lines = rest.split(/\r?\n/);
  rest = lines.pop();
  for (const l of lines) {
    if (l === 'dur') stop();
    else if (l === 'kaydet') { save(); console.log('Dünya kaydedildi.'); } else if (l) console.log('Bilinmeyen komut: ' + l);
  }
});
process.stdin.on('end', stop);

web.listen(port, host, () => udp.bind(port, host, () => {
  save();
  console.log(`Hazır: ${host}:${port}`);
}));

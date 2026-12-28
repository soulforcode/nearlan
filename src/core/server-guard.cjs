// Minecraft sunucusunun başındaki küçük bekçi. Nearlan çökerse ya da birden kapatılırsa sunucu hemen ölmesin diye
// ayrı süreçte durur: giriş hattı kapanınca sunucuya "stop" yazar, dünya kaydedilir, zamanında kapanmazsa süreç bitirilir.
const { spawn } = require('node:child_process');

const [wait, program, ...args] = process.argv.slice(2);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env });

// Nearlan gittiyse yazacak yer yoktur; sunucu bundan etkilenmesin.
for (const s of [process.stdout, process.stderr, child.stdin]) s.on('error', () => {});
if (child.pid) process.stdout.write(`nearlan-surec ${child.pid}\n`); // bellek ve yük ölçümü için
child.stdout.on('data', (d) => process.stdout.write(d));
child.stderr.on('data', (d) => process.stderr.write(d));
child.on('error', (e) => { process.stderr.write(`${e.message}\n`); process.exit(127); });
child.on('close', (code) => process.exit(code ?? 1));

let ending = false;
const end = () => {
  if (ending) return;
  ending = true;
  child.stdin.write('\nstop\n');
  setTimeout(() => child.kill(), Number(wait) || 60000);
};
process.stdin.on('data', (d) => child.stdin.write(d));
process.stdin.on('end', end);
process.stdin.on('error', end);

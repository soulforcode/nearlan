// "Neden bağlanamıyorum?": toplanan bilgilerden adım adım sonuç ve tek cümlelik çözüm çıkarır. Hiçbir ayarı değiştirmez.
import { execFile } from 'node:child_process';
import path from 'node:path';

/**
 * f: { internet: bool, meeting: bool, engine: 'hazir'|'yok'|'hata',
 *      room: null | { stage, net, netError, isHost, hostName, hostNet, status, listening, blocked, program, waiting: [ad], reachable, udp, relayed, line: null|'orta'|'kotu', mods: null|bool, oldOwner } }
 * Sonuç: { steps: [{ name, state: iyi|uyari|kotu|atla }], ok, text, fix }. İlk engel sonuç olur; engel yoksa ilk uyarı.
 */
export function explain(f) {
  const steps = [];
  let cause = null, hint = null;
  const add = (name, state, text, fix) => {
    steps.push({ name, state });
    if (state === 'kotu') cause ??= { text, fix };
    if (state === 'uyari') hint ??= { text, fix };
  };

  if (!f.internet && !f.meeting) add('İnternet bağlantın', 'kotu', 'İnternete ulaşılamıyor.', 'Modemini ve kablosuz bağlantını kontrol et.');
  else if (!f.internet) add('İnternet bağlantın', 'uyari', 'Bağlı olduğun ağ, oyunların kullandığı UDP trafiğini engelliyor. Bağlantı yavaş bir yoldan geçer.', 'Okul, yurt ve iş yeri ağlarında olur. Telefonunun internetini paylaşmayı dene.');
  else add('İnternet bağlantın', 'iyi');
  if (f.internet || f.meeting) add('Buluşma sunucusu', f.meeting ? 'iyi' : 'kotu', 'Odaların buluştuğu sunucuya ulaşılamıyor.', 'Birkaç dakika sonra yeniden dene. VPN kullanıyorsan kapatıp dene.');
  add('Sanal ağ dosyaları', f.engine === 'hazir' ? 'iyi' : f.engine === 'yok' ? 'atla' : 'kotu', 'Sanal ağ dosyaları eksik ya da değişmiş.', 'Antivirüs silmiş olabilir. Odaya yeniden girince indirilir.');

  const R = f.room;
  if (!R) return finish('Bu bilgisayarda bir sorun bulunamadı.', 'Kodun doğru olduğunu ve oda sahibinin Nearlan\'ının açık olduğunu kontrol et. İkinizde de son sürüm olsun.');

  add('Oda sahibine bağlantı', R.stage === 'koptu' ? 'kotu' : 'iyi', 'Oda sahibiyle bağlantın koptu.', 'Kendiliğinden yeniden bağlanılıyor. Uzun sürerse odadan çıkıp yeniden gir.');
  if (R.net === 'hazir') add('Sanal ağın', 'iyi');
  else if (R.net === 'kuruluyor' && R.netStep === 'izin') add('Sanal ağın', 'kotu', 'Windows yönetici izni bekleniyor.', 'Görev çubuğunda yanıp sönen kalkan simgesine bas ve “Evet” de ya da “Basit bağlantıyla devam et”e bas.');
  else if (R.net === 'kuruluyor') add('Sanal ağın', 'uyari', 'Sanal ağın hâlâ kuruluyor.', 'Birkaç saniye bekleyip yeniden dene.');
  else if (R.net === 'hata') add('Sanal ağın', 'kotu', R.netError ?? 'Sanal ağ kurulamadı.', 'Yeniden “Hazırım”a bas. Yine olmazsa odadan çıkıp bağlantı türünü “Basit” yap.');
  else add('Sanal ağın', 'kotu', 'Sanal ağa bağlı değilsin.', '“Hazırım”a bas.');

  const open = R.status === 'calisiyor';
  if (open) add('Oyun sunucusu', 'iyi');
  else if (R.status === 'koptu') add('Oyun sunucusu', 'kotu', 'Sunucuyu açan kişinin bağlantısı koptu.', 'Geri dönmesini bekleyin ya da başka birini seçin.');
  else if (!R.hostName) add('Oyun sunucusu', 'kotu', 'Sunucuyu açacak kişi seçilmemiş.', 'Herkes “Hazırım” dedikten sonra oda sahibi listeden birini seçmeli.');
  else if (!R.isHost && R.hostNet !== 'hazir') add('Oyun sunucusu', 'kotu', `${R.hostName} henüz sanal ağa bağlı değil.`, `${R.hostName} kendi ekranında “Hazırım”a basmalı.`);
  else if (R.isHost) add('Oyun sunucusu', 'kotu', 'Sunucun odaya açık değil.', 'Oyunun içinden LAN sunucusu kur. Nearlan bulamazsa portu elle yaz.');
  else add('Oyun sunucusu', 'kotu', `${R.hostName} sunucuyu henüz açmadı.`, `${R.hostName} oyunun içinden LAN sunucusu kurmalı.`);

  if (open && R.isHost) {
    if (R.listening !== null) add('Oyunun yanıtı', R.listening ? 'iyi' : 'kotu', 'Oyunundaki sunucu artık yanıt vermiyor.', 'Oyunda dünyayı yeniden LAN\'a aç.');
    if (R.blocked !== null) add('Windows güvenlik duvarı', R.blocked ? 'kotu' : 'iyi', `Windows güvenlik duvarında ${R.program} için engelleme kuralı var, arkadaşların giremez.`, 'Windows Güvenliği\'nde “Güvenlik duvarı ve ağ koruması → Bir uygulamaya izin ver” bölümünden oyununa izin ver.');
    if (R.waiting.length) add('Arkadaşların', 'uyari', `Henüz sanal ağa bağlı olmayanlar: ${R.waiting.join(', ')}.`, 'Kendi ekranlarında “Hazırım”a basmaları gerekiyor.');
  } else if (open && R.net === 'hazir') {
    if (R.udp) add('Sunucuya ulaşma', 'atla');
    else add('Sunucuya ulaşma', R.reachable ? 'iyi' : 'kotu', `${R.hostName} sunucuyu açmış ama ona ulaşılamıyor.`, `${R.hostName} kendi ekranında “Neden bağlanamıyorum?” düğmesine bassın; sorun büyük olasılıkla onun oyununda ya da güvenlik duvarında.`);
  }
  if (R.mods !== null) add('Minecraft modları', R.mods ? 'iyi' : 'kotu', 'Modların odadaki listeyle aynı değil, oyun seni almayabilir.', '“Modlar” bölümüne girip eşitle.');
  if (R.relayed) add('Bağlantı kalitesi', 'uyari', 'Doğrudan bağlantı kurulamadı, trafik aktarıcıdan geçiyor. Oyun gecikebilir.', 'Mümkünse kabloyla bağlan ya da sunucuyu başka biri açsın.');
  else if (R.line) add('Bağlantı kalitesi', 'uyari', 'Sunucuyu açan kişiyle bağlantın zayıf.', 'Kabloyla bağlan, indirmeleri durdur ya da sunucuyu başka biri açsın.');
  else if (open && !R.isHost) add('Bağlantı kalitesi', 'iyi');
  if (R.oldOwner) add('Nearlan sürümü', 'uyari', 'Oda sahibinin Nearlan sürümü eski.', 'Herkes son sürüme geçerse bütün özellikler çalışır.');
  return finish('Nearlan tarafında bir sorun bulunamadı.', 'Oyuna yine de girilemiyorsa oyun sürümleriniz farklı olabilir. Sunucu listede görünmüyorsa adresi oyuna elle yaz.');

  function finish(text, fix) { return { steps, ok: !cause && !hint, ...(cause ?? hint ?? { text, fix }) }; }
}

/** Kayıt defterindeki güvenlik duvarı kurallarında bu programı gelen bağlantıda engelleyen etkin kural var mı? */
export function hasBlockRule(text, program) {
  const end = `\\${program}`.toLowerCase();
  return text.split(/\r?\n/).some((l) => {
    const f = l.split('|').map((x) => x.trim().toLowerCase());
    return f.includes('action=block') && f.includes('active=true') && f.includes('dir=in') && f.some((x) => x.startsWith('app=') && x.endsWith(end));
  });
}
/** Yalnızca okur; okunamazsa null. */
export const isBlocked = (program) => new Promise((res) => {
  const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
  execFile(exe, ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\FirewallRules'], { windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 8000 }, (e, out) => res(e ? null : hasBlockRule(out, program)));
});

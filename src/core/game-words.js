// Mini oyunların oyun içinde görünen yazıları. Sunucuyu açan kişinin dilinde yazılır; t: i18n.js'in etiketi.
export const gameWords = (t) => {
  const names = { av: () => t`Av`, salgin: () => t`Salgın`, saklambac: () => t`Saklambaç`, bomba: () => t`Bomba`, sumo: () => 'Sumo', tepe: () => t`Tepenin Kralı`, dalga: () => t`Zombi Dalgası`, daralan: () => t`Daralan Alan` };
  const how = { bomba: () => t`Bombayı alan başkasına dokunup vermeli. Son kalan kazanır.`, sumo: () => t`Rakibini platformdan düşür. Ellerin boş olsun.`, tepe: () => t`Altın tepede tek başına en uzun duran kazanır.`, dalga: () => t`Hep birlikte bütün dalgalara dayanın.`, daralan: () => t`Sandıkları bul, sınırın içinde kal. Son kalan kazanır.` };
  return {
    ad: (mode) => names[mode](),
    davet: (mode) => t`${names[mode]()} başlıyor! Katılmak için sohbete "hazırım" yaz.`,
    hazir: (name, n, all) => t`${name} hazır. ${n} / ${all}`,
    vazgec: () => t`Herkes hazır olmadığı için oyun başlamadı.`,
    iptal: () => t`Oyundan vazgeçildi.`,
    olu: (names) => t`Ölüm ekranında: ${names.join(', ')}. Yeniden canlanınca oyun başlayacak.`,
    olmadi: () => t`Oyun başlatılamadı, oyuncuların yeri okunamadı.`,
    disarida: () => t`Oyun başlatılamadı. En az bir kişi normal dünyada olmalı.`,
    durdu: () => t`Oyun durduruldu, herkes eski yerine döndü.`,
    dondu: () => t`Herkes eski yerine döndü.`,
    /** [büyük yazı, altındaki yazı] */
    rol: (mode, hunter, s, name) => (mode === 'saklambac' ? (hunter ? [t`Arayan sensin`, t`${s} saniye bekle, sonra herkesi bul.`] : [t`Saklan!`, t`${s} saniye sonra aranmaya başlayacaksın.`])
      : hunter ? [t`Avcısın`, mode === 'av' ? t`${s} saniye bekle, sonra yakala: ${name}` : t`${s} saniye bekle, sonra herkesi yakala.`] : [t`Kaç!`, mode === 'av' ? t`Avcılar ${s} saniye sonra peşinde.` : t`Yakalanan da avcı olur. Son kalan kazanır.`]),
    basla: () => t`Başladı!`,
    cubukBekle: (mode, s) => (mode === 'saklambac' ? t`Saklanmak için ${s} saniye` : t`Avcılar ${s} saniye sonra başlıyor`),
    cubuk: (mode, runners, left) => (mode === 'saklambac' ? t`${runners.length} kişi saklı, ${left} kaldı` : runners.length === 1 ? t`${runners[0]} kaçıyor, ${left} kaldı` : t`${runners.length} kişi kaçıyor, ${left} kaldı`),
    ipucu: (n) => t`${n} blok`,
    parla: (mode) => (mode === 'saklambac' ? t`Son dakika! Saklananlar duvarların arkasından da parlıyor.` : t`Son dakika! Kaçanlar duvarların arkasından da parlıyor.`),
    yakalandi: (mode, r, hunter) => (!hunter ? t`${r} öldü ve yakalanmış sayıldı.` : mode === 'saklambac' ? t`${hunter} buldu: ${r}` : mode === 'salgin' ? t`${hunter} yakaladı: ${r}. Artık o da avcı!` : t`${hunter} yakaladı: ${r}`),
    cikti: (name) => t`${name} oyundan çıktı.`,
    bitti: (mode, side, win) => (side === 'zombi' ? t`Zombiler kazandı!` : side === 'oyun' ? (win.length ? t`Kazanan: ${win.join(', ')}` : t`Kazanan yok`) : side === 'avci' ? (mode === 'saklambac' ? t`Herkes bulundu!` : t`Avcılar kazandı!`) : t`Kazanan: ${win.join(', ')}`),
    donus: () => t`Birazdan herkes eski yerine dönecek.`,
    hazirOl: () => t`Hazır ol!`,
    anlat: (mode) => how[mode](),
    kuruluyor: (far) => (far ? t`Uzakta bir alan hazırlanıyor. Eşyaların saklanıyor.` : t`Gökyüzünde oyun alanı kuruluyor.`),
    yersiz: () => t`Oyun alanı kurulamadı, herkes eski yerinde.`,
    sinirli: () => t`Bu dünyanın kendi sınırı olduğu için Daralan Alan oynanamıyor.`,
    saklanamadi: () => t`Eşyalar güvenle saklanamadığı için oyun başlamadı. Kimsenin eşyasına dokunulmadı.`,
    esyaBekliyor: (name) => t`${name}, eşyaların güvende ama geri konamadı. Çantanda yer aç, sunucudan çıkıp yeniden gir.`,
    elendi: (name) => t`${name} elendi.`,
    elBosalt: () => t`Elini boşalt, eşya tutan yavaşlar.`,
    bombaSende: () => t`Bomba sende!`,
    bombaAt: () => t`Birine dokun, ona geçsin.`,
    bombaKimde: (name) => t`Bomba artık ${name} kişisinde!`,
    bombaPatladi: (name) => t`Bomba patladı, ${name} elendi!`,
    cubukBomba: (name, s) => t`Bomba: ${name}, ${s} saniye`,
    sumoMac: (a, b) => t`Sıradaki karşılaşma: ${a} ve ${b}`,
    sumoRaunt: (name, score) => t`${name} rakibini düşürdü. Durum: ${score}`,
    tepeKral: (name) => t`Tepenin kralı ${name}!`,
    cubukTepe: (name, n, left) => (name ? t`Kral: ${name}, ${n} puan. ${left} kaldı` : t`Tepe boş. ${left} kaldı`),
    dalgaNo: (n) => t`${n}. dalga`,
    dalgaKac: (n) => t`${n} zombi geliyor.`,
    dalgaBitti: (n, all) => t`${n}. dalga bitti. Toplam: ${all}`,
    dalgaBekle: (n, all) => t`Sıradaki dalga: ${n} / ${all}`,
    cubukDalga: (n, all, left) => t`Dalga ${n} / ${all}, ${left} zombi kaldı`,
    alanDaraliyor: () => t`Alan daralıyor!`,
    yakinSandik: (n) => t`En yakın sandık: ${n} blok`,
    cubukAlan: (n, size, left) => t`${n} kişi kaldı, alan ${size} blok, ${left}`,
    sandik: (x, y, z) => t`Erzak sandığı düştü! Yeri: ${x}, ${y}, ${z}. İlk varan alır.`,
    sandikAlindi: (name) => t`${name} erzak sandığına ilk varan oldu!`,
  };
};
/** Çeviri istenmeyen yerler (testler) için: yazı olduğu gibi. */
export const plain = (s, ...v) => s.reduce((out, x, i) => out + x + (i < v.length ? v[i] : ''), '');

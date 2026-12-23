# Nearlan

Arkadaşlarla aynı evdeymiş gibi yerel ağda oynamak için Windows uygulaması. Bir kişi oda açar, diğerleri kodla katılır. Uygulama bağlantıları ölçer, sunucuyu kimin açmasının iyi olacağını sıralar ve herkesi şifreli bir sanal ağda buluşturur. Modem ayarı gerekmez.

**Beta.** Seçilen kişi sunucuyu oyunun içinden açar, Nearlan bulup yalnızca odadakilere açar. İki ayrı evden Minecraft Java ile oynandı; başka oyunlarla henüz denenmedi.

- [Kullanım](KULLANIM.md)
- [Yeni oyun ekleme](tarifler/TARIF-YAZMA.md)
- [Kullanılan yazılımlar ve lisansları](LISANSLAR.md)

## Nasıl çalışır?

- **Buluşma ve aktarma:** [iroh](https://github.com/n0-computer/iroh). Doğrudan bağlantı kurulamazsa şifreli trafik n0'ın ücretsiz, hız sınırlı aktarıcılarından geçer.
- **Sanal ağ:** [EasyTier](https://github.com/EasyTier/EasyTier). Pakette yoktur; ilk açılışta resmî sürümü iner ve SHA-256 ile doğrulanır.
- **Erişim:** Sanal ağda yalnızca açılan oyunun portları açıktır.
- **Oyunu bulma:** Seçilen kişide, port açmış programlara bakılır (`src/core/game-scan.js`). Sistem ve uzaktan yönetim programları elenir.
- **Minecraft modları:** Modrinth; Fabric, NeoForge ve Forge (`src/core/mods.js`, `src/core/mod-loaders.js`). Forge ve NeoForge'un resmî kurulum programı SHA-256 ile doğrulanır ve geçici klasörde çalışır. Odada yalnızca mod kimlikleri paylaşılır; herkes dosyayı Modrinth'ten kendisi indirir ve SHA-512 ile doğrular.
- **Tarifler:** Oyunlar denetlenen JSON dosyalarıyla eklenir; tarif yalnızca kendi indirdiği ve özeti tutan programı başlatabilir.

## Geliştirme

Node.js 22 ya da üstü gerekir.

```powershell
npm install
npm start
npm test
node araclar/paketle.mjs
```

`araclar/ag-denemesi.mjs` ve `araclar/uctan-uca.mjs` gerçek ağla dener; EasyTier dosyalarını `vendor/easytier` klasöründe bekler.

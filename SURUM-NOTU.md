Artık oyun seçmek yok: oda sahibi kişiyi seçer, o kişi oyunda LAN sunucusunu açar, Nearlan sunucuyu kendisi bulur.

**Odadaki herkes bu sürüme geçmeli;** v0.1 ile aynı odaya girilemez.

**Yenilikler**

- Oyunda açılan sunucu kendiliğinden bulunup odaya açılır, oyun kapanınca kapanır.
- Kişi seçildikten sonra herkes sıradaki işi en üstte görür.
- Herkesin kendi interneti ayrı ölçülür. İki kişi arasındaki gecikme ortak olduğu için bir kez gösterilir.
- Tam yerel ağda oyunların LAN duyuruları odadakilere iletilir; sunucu oyunun LAN listesinde görünebilir.

**Kurulum:** `Nearlan-beta-v0.2-windows.zip` dosyasını indir, tümünü ayıkla, **Nearlan.exe** dosyasını aç. Ayrıntılar [kullanım kılavuzunda](https://github.com/soulforcode/nearlan/blob/main/KULLANIM.md).

**Bilmen gerekenler**

- Bağlanma ve ölçüm v0.1 ile iki ayrı evde çalıştı. Bu sürüm yalnızca tek bilgisayarda, iki ayrı uygulamayla ve basit bağlantıda denendi.
- Gerçek bir oyunla ve oyunların LAN listesiyle henüz denenmedi. Liste boşsa ekrandaki adresi kullan.
- Tam yerel ağda sorun olursa bağlantı türünü **Basit** yap.
- Uygulama imzalı değil; Windows SmartScreen ya da antivirüs uyarı verebilir. Antivirüsünü kapatma.
- İlk odada sanal ağ dosyaları (EasyTier, 40 MB) resmî GitHub sayfasından iner ve doğrulanır.
- Buluşma ve gerekirse aktarma n0'ın ücretsiz sunucularından geçer. IP adresini görürler, içeriği göremezler.
- Windows'un sorduğu güvenlik duvarı izinleri, uygulama kapanınca silinmez. Uygulamanın kendi eklediği kurallar silinir.
- Yalnızca 64 bit Windows. Denendiği sürüm Windows 11.

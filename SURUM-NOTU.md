**Düzeltme:** Tam yerel ağda çıkan “Sanal ağ kurulamadı” hatası ele alındı. Windows bazen sanal kartın sürücüsünü başlatamıyordu.

- Sanal ağ artık zorla değil, düzgün kapatılıyor; önceki karttan kalan kayıtlar temizleniyor.
- Kart yine de başlamazsa Nearlan birkaç kez kendisi yeniden dener.

v0.2 ile aynı odaya girilebilir ama düzeltme yalnızca bu sürümü kullananda geçerlidir; herkesin geçmesi iyi olur. v0.1 ile aynı odaya girilemez.

**Kurulum:** `Nearlan-beta-v0.2.1-windows.zip` dosyasını indir, tümünü ayıkla, **Nearlan.exe** dosyasını aç. Ayrıntılar [kullanım kılavuzunda](https://github.com/soulforcode/nearlan/blob/main/KULLANIM.md).

**Bilmen gerekenler**

- Bağlanma ve ölçüm v0.1 ile iki ayrı evde çalıştı. Bu sürüm yalnızca tek bilgisayarda, iki ayrı uygulamayla denendi; tam yerel ağ da bu şekilde denendi.
- Gerçek bir oyunla ve oyunların LAN listesiyle henüz denenmedi. Liste boşsa ekrandaki adresi kullan.
- Kart hatası son denemelerde kendiliğinden çıkmadı; yeniden deneme bu yüzden gerçek hatayla sınanamadı. Tam yerel ağda sorun olursa bağlantı türünü **Basit** yap.
- Uygulama imzalı değil; Windows SmartScreen ya da antivirüs uyarı verebilir. Antivirüsünü kapatma.
- İlk odada sanal ağ dosyaları (EasyTier, 40 MB) resmî GitHub sayfasından iner ve doğrulanır.
- Buluşma ve gerekirse aktarma n0'ın ücretsiz sunucularından geçer. IP adresini görürler, içeriği göremezler.
- Windows'un sorduğu güvenlik duvarı izinleri, uygulama kapanınca silinmez. Uygulamanın kendi eklediği kurallar silinir.
- Yalnızca 64 bit Windows. Denendiği sürüm Windows 11.

# AynıEv nasıl kullanılır?

Arkadaşlarınla aynı evdeymiş gibi yerel ağda oynamak için. Modem ayarı ve ayrı program gerekmez.

## Kurulum

1. [Sürümler sayfasından](https://github.com/soulforcode/ayniev/releases) zip dosyasını indir. Zip dosyasına sağ tıkla, **Tümünü ayıkla** de.
2. Klasördeki **AyniEv.exe** dosyasını aç.
3. Windows "Bilgisayarınızı korudu" derse: **Ek bilgi → Yine de çalıştır**. Uygulama imzalı olmadığı için çıkar. Zip'i yalnızca bu sayfadan indirdiysen devam et.
4. İlk odada sanal ağ dosyaları iner (40 MB, bir kez).

## Oynamak

1. Bir kişi **Oda aç** der, çıkan kodu arkadaşlarına yollar.
2. Diğerleri kodu yazıp **Odaya katıl** der.
3. Herkes **Hazırım** der. Windows yönetici izni sorarsa **Evet** de.
4. Ölçüm bitince sıralama çıkar. Oda sahibi oyunu ve sunucuyu açacak kişiyi seçer.
5. Seçilen kişi **Sunucuyu aç** der. Herkeste bağlanılacak adres görünür.

Oyun boyunca oda sahibinin ve sunucuyu açan kişinin bilgisayarı açık kalmalı.

## İki bağlantı türü

- **Tam yerel ağ:** Geçici bir ağ kartı kurar, yönetici izni ister. Oda kapanınca kart ve uygulamanın eklediği kurallar silinir.
- **Basit:** İzin istemez. Sunucuya `127.0.0.1` ile başlayan adresten bağlanırsın. Oyunun yerel ağ listesinde sunucu görünmez.

Aynı odada iki tür birlikte kullanılabilir.

## Windows'un sorabileceği şeyler

- **Yönetici izni:** Yalnızca tam yerel ağda, odaya girince ya da hazır verince bir kez.
- **Güvenlik duvarı, "AyniEv" ya da "easytier-core":** **İzin ver** de. AyniEv için iptal edersen ölçüm sana ulaşamayabilir. Bu izinleri Windows tutar, uygulama kapanınca silinmez; istersen Windows Güvenliği'ndeki "Güvenlik duvarı üzerinden bir uygulamaya izin ver" sayfasından kaldırabilirsin.
- **Antivirüs uyarısı:** İmzasız ağ programlarında olabilir. Antivirüsünü kapatma; emin değilsen kullanma.

## Sorun olursa

| Sorun | Ne yapmalı |
|---|---|
| Oda bulunamadı | Kodu kontrol et; oda sahibinin uygulaması açık olmalı. |
| "Aktarıcı üzerinden" yazıyor | Doğrudan bağlantı kurulamamış. Çalışır ama yavaş olabilir. |
| Sunucu açılamadı | Nedeni ekranda yazar, ayrıntı **Sunucu günlüğü** bölümünde. |
| Bağlantı koptu | Bir süre kendiliğinden yeniden dener. Sunucu bu sırada çalışır. |
| Bilgisayar aniden kapandı | Kart kaybolur. Kuralları kalmışsa etkisizdir, tam yerel ağı bir daha açınca silinir. |

## Kayıtlar

Dünyalar ve yedekler `C:\Users\<adın>\AyniEv-Verileri` klasöründedir. Sunucu her açılıp kapandığında yedek alınır, son 10 otomatik yedek saklanır.

**Kaldırmak için** uygulama klasörünü sil. Dünyalarını istemiyorsan `AyniEv-Verileri` klasörünü de sil.

## Güvenlik ve gizlilik

- Trafik şifrelidir. Odadakiler yalnızca seçilen oyunun portlarına ulaşabilir; dosya paylaşımı ve uzak masaüstü kapalıdır. Ölçüm sırasında kısa süre iki geçici port açılır.
- **Kodu bilen odaya girebilir.** Herkese açık yerde paylaşma. Tanımadığın biri girerse **Çıkar** de, sonra yeni bir oda aç.
- Buluşmak için n0 şirketinin ücretsiz iroh sunucuları kullanılır. Doğrudan bağlantı kurulamazsa şifreli trafik de oradan geçer. IP adresini, zamanı ve veri miktarını görürler, içeriği göremezler. Hız sınırı vardır ve kesintisiz çalışma sözü yoktur.
- Bağlantı türünü anlamak için Google ve Cloudflare'in STUN sunucularına sorulur; IP adresini görürler.
- Odadakiler de birbirinin IP adresini görebilir.
- Sonradan eklenen oyun tarifleri senin onayın olmadan çalışmaz. Tarif, internetten program indirip çalıştırabilir; yalnızca güvendiğin kişiden al.

# Nearlan nasıl kullanılır?

Arkadaşlarınla aynı evdeymiş gibi yerel ağda oynamak için. Modem ayarı ve ayrı program gerekmez.

## Kurulum

1. [Sürümler sayfasından](https://github.com/soulforcode/nearlan/releases) zip dosyasını indir. Zip dosyasına sağ tıkla, **Tümünü ayıkla** de.
2. Klasördeki **Nearlan.exe** dosyasını aç.
3. Windows "Bilgisayarınızı korudu" derse: **Ek bilgi → Yine de çalıştır**. Uygulama imzalı olmadığı için çıkar. Zip'i yalnızca bu sayfadan indirdiysen devam et.
4. İlk odada sanal ağ dosyaları iner (40 MB, bir kez).

## Oynamak

1. Bir kişi **Oda aç** der, çıkan kodu arkadaşlarına yollar.
2. Diğerleri kodu yazıp **Odaya katıl** der.
3. Herkes **Hazırım** der. Windows yönetici izni sorarsa **Evet** de.
4. Ölçüm bitince sıralama çıkar. Oda sahibi sunucuyu açacak kişiyi seçer (**Bunu seç**). Oyun seçmek gerekmez.
5. Seçilen kişi oyununu açar ve oyunun içinden LAN sunucusu kurar. Minecraft Java'da: dünyaya gir, **Esc → LAN'a Aç**. Nearlan sunucuyu birkaç saniyede bulup odaya açar.
6. Diğerleri aynı oyunu açar. Tam yerel ağda önce oyunun LAN listesine bakın; sunucu orada yoksa Nearlan'daki adresi oyuna yazın. Minecraft'ta: **Çok Oyunculu → Doğrudan Bağlan**.

Herkeste oyunun ve modların aynı sürümü, ayrıca Nearlan'ın aynı sürümü olmalı. Oyun boyunca oda sahibinin ve sunucuyu açan kişinin bilgisayarı açık kalmalı.

## Sunucu kendiliğinden bulunmazsa

- Oyunun **Bilgisayarında açık bulunanlar** listesinde çıktıysa **Odaya aç** de. Sunucu seçilmeden önce açıldıysa ya da oyun yalnızca UDP kullanıyorsa böyle olur.
- Listede de yoksa **Portu elle yaz** bölümüne oyunun gösterdiği port numarasını gir.
- Oyunun kendisini Nearlan açmaz, kapatmaz ve yedeklemez. **Odaya kapat** yalnızca arkadaşlarının erişimini keser.

## Minecraft için Modlar

Yalnızca Minecraft Java içindir. Diğer oyunlarda bu bölüme girmen gerekmez, oda aynı şekilde çalışır.

1. Ana ekranda **Minecraft için Modlar**'a gir. Mod yükleyiciyi ve sürümünü seç, mod ara ve **Ekle** de. Yükleyici ve gerekli yardımcı modlar da kurulur.
2. Odadayken **Listemi odayla paylaş** de. Arkadaşların **Bak ve eşitle** ile farkları görüp aynı modları kurar. Onaylamadan kimseye bir şey kurulmaz.
3. Minecraft Launcher açıksa kapatıp aç, **Nearlan** profilini seç, oyna. Bilgisayarında olmayan Minecraft sürümünü launcher ilk açılışta indirir.

- Modlar [Modrinth](https://modrinth.com)'ten gelir.
- **Mod yükleyici** modları çalıştıran parçadır: Fabric, NeoForge ya da Forge. Bir mod yalnızca kendi yükleyicisiyle çalışır. Emin değilsen Fabric'te kal; aradığın mod orada yoksa diğerlerine bak. Odadaki herkeste aynısı olmalı, eşitleyince kendiliğinden olur.
- Forge (Minecraft 1.16.1 ve sonrası) ve NeoForge (1.20.2 ve sonrası) ilk modla birlikte kurulur, 1-2 dakika sürebilir. Nearlan resmî kurulum programını indirir, doğrular ve arka planda çalıştırır. Bilgisayarında uygun Java yoksa o da iner (60 MB, bir kez).
- **CurseForge:** Anahtarsız indirme izni vermediği için doğrudan bağlanamaz. Oradan indirdiğin modu (seçtiğin yükleyiciye uygun olmalı) mod klasörüne koyup **Tanınanları listeye al** de. Modrinth'te de olan modlar listeye girer ve eşitlenir; olmayanların arkadaşlarına yalnızca adı gösterilir.
- Başka bir launcher kullanıyorsan **Klasörü değiştir** ile onun Minecraft klasörünü göster ve sürüm listesinden Nearlan'ın ekranda yazdığı sürümü seç.
- Kendi koyduğun mod dosyaları silinmez ve değiştirilmez.
- Eski dünyanı modlarla açmadan önce `saves` klasöründen kopyasını al.
- Modlar bilgisayarında program gibi çalışır. Yalnızca güvendiğin kişilerin listesini eşitle.

## Ölçümler ne anlatır?

- **Aranızdaki gecikme:** İki kişi arasında tek bir yol vardır. Bu yüzden iki kişilik odada bu değer ikinizde de aynıdır.
- **Kendi interneti:** Yalnızca o kişinin hattı. Herkesin internetteki aynı hizmete (Cloudflare) gecikmesi ve kaybı ölçülür.
- **Yükleme:** O kişinin diğerlerine veri gönderme hızı. Sunucuyu açacak kişi için en önemli değerlerden biridir.

## Hamachi'den farkı

Hamachi bilgisayarların bütün portlarını birbirine açabilir. Nearlan yalnızca açılan oyunun portlarını açar; dosya paylaşımı, uzak masaüstü ve diğer programlar kapalı kalır.

## İki bağlantı türü

- **Tam yerel ağ:** Geçici bir ağ kartı kurar, yönetici izni ister. Oda kapanınca kart ve uygulamanın eklediği kurallar silinir.
- **Basit:** İzin istemez. Sunucuya `127.0.0.1` ile başlayan adresten bağlanırsın. Oyunun yerel ağ listesinde sunucu görünmez.

Aynı odada iki tür birlikte kullanılabilir.

## Windows'un sorabileceği şeyler

- **Yönetici izni:** Yalnızca tam yerel ağda, odaya girince ya da hazır verince bir kez.
- **Güvenlik duvarı, "Nearlan" ya da "easytier-core":** **İzin ver** de. Nearlan için iptal edersen ölçüm sana ulaşamayabilir. Bu izinleri Windows tutar, uygulama kapanınca silinmez; istersen Windows Güvenliği'ndeki "Güvenlik duvarı üzerinden bir uygulamaya izin ver" sayfasından kaldırabilirsin.
- **Antivirüs uyarısı:** İmzasız ağ programlarında olabilir. Antivirüsünü kapatma; emin değilsen kullanma.

## Sorun olursa

| Sorun | Ne yapmalı |
|---|---|
| "Uygulama sürümün farklı" yazıyor | Herkes [son sürümü](https://github.com/soulforcode/nearlan/releases) indirsin. |
| Oda bulunamadı | Kodu kontrol et; oda sahibinin uygulaması açık olmalı. |
| "Aktarıcı üzerinden" yazıyor | Doğrudan bağlantı kurulamamış. Çalışır ama yavaş olabilir. |
| Sunucu açılamadı | Nedeni ekranda yazar, ayrıntı **Sunucu günlüğü** bölümünde. |
| Oyundaki sunucuya arkadaşların giremiyor | Sunucuyu açan kişi Windows'un Java (ya da oyun) için sorduğu güvenlik duvarı iznine **İzin ver** demeli. Oyunun sürümü de aynı olmalı. |
| Bağlantı koptu | Bir süre kendiliğinden yeniden dener. Sunucu bu sırada çalışır. |
| Bilgisayar aniden kapandı | Kart kaybolur. Kuralları kalmışsa etkisizdir, tam yerel ağı bir daha açınca silinir. |

## Kayıtlar

Dünyalar ve yedekler `C:\Users\<adın>\Nearlan-Verileri` klasöründedir. Sunucu her açılıp kapandığında yedek alınır, son 10 otomatik yedek saklanır.

**Kaldırmak için** uygulama klasörünü sil. Dünyalarını istemiyorsan `Nearlan-Verileri` klasörünü de sil.

## Güvenlik ve gizlilik

- Trafik şifrelidir. Odadakiler yalnızca seçilen oyunun portlarına ulaşabilir; dosya paylaşımı ve uzak masaüstü kapalıdır. Ölçüm sırasında kısa süre iki geçici port açılır.
- **Kodu bilen odaya girebilir.** Herkese açık yerde paylaşma. Tanımadığın biri girerse **Çıkar** de, sonra yeni bir oda aç.
- Buluşmak için n0 şirketinin ücretsiz iroh sunucuları kullanılır. Doğrudan bağlantı kurulamazsa şifreli trafik de oradan geçer. IP adresini, zamanı ve veri miktarını görürler, içeriği göremezler. Hız sınırı vardır ve kesintisiz çalışma sözü yoktur.
- Bağlantı türünü anlamak ve kendi internetini ölçmek için Google ve Cloudflare'in STUN sunucularına sorulur; IP adresini görürler.
- Oyununu bulmak için, yalnızca sunucuyu açacak kişi seçildiğinde, port açmış programların listesine bakılır. Liste bilgisayarında kalır; odaya yalnızca açılan oyunun adı ve portları gider.
- Mod ararken ve kurarken Modrinth'in ve seçtiğin yükleyicinin (Fabric, NeoForge, Forge) sunucularına bağlanılır. Forge ve NeoForge kurulumu Mojang'ın sunucusundan oyun dosyası, gerekirse Adoptium'dan Java indirir. Listeni paylaşırsan odaya modların kimlikleri, sürümün ve Modrinth'te bulunmayan mod dosyalarının adları gider.
- Odadakiler de birbirinin IP adresini görebilir.
- Sonradan eklenen oyun tarifleri senin onayın olmadan çalışmaz. Tarif, internetten program indirip çalıştırabilir; yalnızca güvendiğin kişiden al.

# Yeni oyun ekleme

Her oyun bir `.json` dosyasıdır. Uygulamadaki **Tarif klasörü** düğmesiyle açılan klasöre koy, **Yenile**'ye bas. Odadaki herkeste aynı dosya olmalı. Eklenen tarif, sunucuyu açacak kişi onaylamadan çalışmaz; dosya değişirse yeniden onay ister.

Aşağıdaki örnek hayalîdir, biçimi gösterir:

```json
{
  "bicim": 1,
  "id": "ornek-oyun",
  "ad": "Örnek Oyun",
  "aciklama": "Kısa açıklama",
  "surumler": [{
    "id": "1.2", "ad": "1.2",
    "indir": [{ "url": "https://ornek.com/server-1.2.zip", "sha256": "64 haneli özet", "boyut": 12345678, "tur": "zip" }]
  }],
  "calistir": { "program": "server.exe", "argumanlar": ["-ip", "{dinle}", "-port", "{port.oyun}", "-players", "{ayar.kisi}"] },
  "hazir": { "metin": "Server started", "bekle": 120 },
  "durdur": { "komut": "stop", "bekle": 30 },
  "yedekOncesi": { "komut": "save", "bekle": 3 },
  "portlar": [{ "ad": "oyun", "port": 25000, "protokol": "udp" }],
  "kayitlar": ["world"],
  "ayarlar": [{ "id": "kisi", "ad": "En çok oyuncu", "tur": "sayi", "enaz": 2, "encok": 10, "varsayilan": 8 }],
  "dosyalar": [{ "yol": "server.cfg", "icerik": "max={ayar.kisi}\n", "hersefer": true }],
  "modlar": { "klasor": "mods", "uzantilar": [".zip"] },
  "baglanti": "{adres}:{port.oyun}",
  "onay": { "metin": "Oyunun koşullarını kabul ediyorum.", "url": "https://ornek.com/kosullar" },
  "gereksinim": { "ramGb": 4 }
}
```

## Alanlar

| Alan | Anlamı |
|---|---|
| `surumler[].indir` | Yalnızca `https`. `sha256` ve bayt olarak `boyut` zorunlu. `tur`: `zip` (açılır) ya da `dosya` (`hedef` adıyla konur; `zip` için `hedef` isteğe bağlı klasördür). |
| `calistir.program` | İndirilenlerin içindeki bir `.exe`. Sistem programları, `.bat` ve betikler çalışmaz. |
| `hazir.metin` | Günlükte bu yazı çıkınca sunucu açık sayılır. |
| `durdur.komut` | Sunucuya yazılan kapatma komutu. `bekle` saniyede kapanmazsa süreç sonlandırılır. |
| `yedekOncesi` | Açıkken yedek almadan önce yazılan kaydetme komutu. |
| `portlar` | 1024–65535. `protokol`: `tcp`, `udp`, `ikisi`. Yalnızca bunlar açılır. `kesif: true`, yerel ağ duyurusu portudur; herkeste açılır. |
| `kayitlar` | Yedeklenecek dosya ve klasörler. |
| `ayarlar[].tur` | `secim` (`secenekler: [{deger, ad}]`), `sayi` (`enaz`, `encok`), `metin`, `ackapa`. |
| `dosyalar` | Başlamadan önce yazılan ayar dosyaları. `hersefer: false` ise yalnızca yoksa yazılır. |
| `modlar` | Modların konacağı klasör. |

Değişkenler: `{dinle}` sunucunun dinleyeceği adres, `{adres}` oyuncuların yazacağı adres, `{surum}`, `{port.ad}`, `{ayar.id}`.

Bilinmeyen bir alan ya da güvenli olmayan bir yol varsa tarif açılmaz, nedeni uygulamada yazar.

Özeti almak için:

```powershell
Get-FileHash .\server-1.2.zip -Algorithm SHA256
```

Not: Java isteyen sunucular (Minecraft gibi) için Java da `indir` listesine zip olarak eklenir ve `program` olarak onun `java.exe` dosyası gösterilir.

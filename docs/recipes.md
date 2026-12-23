# Writing a server recipe

A recipe is a `.json` file that tells Nearlan how to run a dedicated server. You don't need one to play: any game that can start its own LAN server works without a recipe.

In the app, open the recipe folder, put the file there and refresh the list. Everyone in the room needs the same file. A recipe you add doesn't run until the person hosting approves it, and it asks again if the file changes.

The example below is imaginary and shows the format. The field names are Turkish and must stay as they are.

```json
{
  "bicim": 1,
  "id": "example-game",
  "ad": "Example Game",
  "aciklama": "Short description",
  "surumler": [{
    "id": "1.2", "ad": "1.2",
    "indir": [{ "url": "https://example.com/server-1.2.zip", "sha256": "64-digit digest", "boyut": 12345678, "tur": "zip" }]
  }],
  "calistir": { "program": "server.exe", "argumanlar": ["-ip", "{dinle}", "-port", "{port.game}", "-players", "{ayar.players}"] },
  "hazir": { "metin": "Server started", "bekle": 120 },
  "durdur": { "komut": "stop", "bekle": 30 },
  "yedekOncesi": { "komut": "save", "bekle": 3 },
  "portlar": [{ "ad": "game", "port": 25000, "protokol": "udp" }],
  "kayitlar": ["world"],
  "ayarlar": [{ "id": "players", "ad": "Maximum players", "tur": "sayi", "enaz": 2, "encok": 10, "varsayilan": 8 }],
  "dosyalar": [{ "yol": "server.cfg", "icerik": "max={ayar.players}\n", "hersefer": true }],
  "modlar": { "klasor": "mods", "uzantilar": [".zip"] },
  "baglanti": "{adres}:{port.game}",
  "onay": { "metin": "I accept the terms of the game.", "url": "https://example.com/terms" },
  "gereksinim": { "ramGb": 4 }
}
```

## Fields

| Field | Meaning |
|---|---|
| `bicim`, `id`, `ad`, `aciklama` | Format number (always 1), identifier, name, description. |
| `surumler[].indir` | What to download for each version. Only `https`. `sha256` and `boyut` (size in bytes) are required. `tur` is `zip` (extracted) or `dosya` (a single file saved as `hedef`). For `zip`, `hedef` is an optional folder. |
| `calistir` | `program` is an `.exe` from the downloaded files, with its arguments in `argumanlar`. System programs, `.bat` files and scripts can't be run. |
| `hazir` | The server counts as running once `metin` appears in its log. `bekle` is how many seconds to wait. |
| `durdur` | The stop command sent to the server. If it doesn't close within `bekle` seconds, the process is ended. |
| `yedekOncesi` | The save command sent before a backup while the server is running. |
| `portlar` | 1024–65535. `protokol` is `tcp`, `udp` or `ikisi` (both). Only these ports are opened. `kesif: true` marks a LAN discovery port, which is opened for everyone. |
| `kayitlar` | Files and folders to back up. |
| `ayarlar[].tur` | `secim` (a list, `secenekler: [{deger, ad}]`), `sayi` (a number, `enaz` to `encok`), `metin` (text), `ackapa` (on/off). `varsayilan` is the default. |
| `dosyalar` | Settings files written before start. With `hersefer: false`, a file is written only if it doesn't exist. |
| `modlar` | The folder for mods. |
| `baglanti` | The address shown to players. |
| `onay` | Terms the host has to accept first. |
| `gereksinim.ramGb` | Recommended memory. |

Variables: `{dinle}` is the address the server listens on, `{adres}` is the address players type, `{surum}` is the version. `{port.name}` and `{ayar.id}` refer to a port or a setting.

If there is an unknown field or an unsafe path, the recipe doesn't load and the app shows the reason.

To get a digest:

```powershell
Get-FileHash .\server-1.2.zip -Algorithm SHA256
```

For servers that need Java, add Java to `indir` as a zip and point `program` at its `java.exe`.

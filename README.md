<p align="center"><img src="docs/images/banner.png" alt="Nearlan. Host Minecraft for your friends. No port forwarding, no account, free."></p>

<p align="center">
<a href="https://github.com/soulforcode/nearlan/releases/latest"><img src="docs/images/button-download.png" height="48" alt="Download for Windows"></a>&nbsp;
<a href="https://apps.microsoft.com/detail/9PKD8TLXG64R"><img src="docs/images/button-store.png" height="48" alt="Microsoft Store"></a>&nbsp;
<a href="docs/guide/en.md"><img src="docs/images/button-guide.png" height="48" alt="User guide"></a>
</p>

# Nearlan

Open a room, send your friends the code and play together as if you were in the same house. Nearlan runs a Minecraft Java server on one of your PCs and puts everyone on the same encrypted virtual network. It also works as a Hamachi alternative for other LAN games.

https://github.com/user-attachments/assets/0e7af842-46af-4570-97e4-90825c3daee8

## How to play

1. [Download Nearlan](https://github.com/soulforcode/nearlan/releases/latest), extract the zip and open **Nearlan.exe**. Your friends do the same.
2. Open a room and send the link or the code.
3. Nearlan measures everyone's connection and suggests who should host. You decide.
4. Start the server, and everyone joins from Minecraft.

## What you get

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/images/room.png" alt="Nioori's room. A box at the bottom says that Kueii wants to join, with Accept and Decline buttons.">
<h3>Only the people you let in</h3>
Friends join with a link or a code, and you can ask to approve each one. Only the ports of your game are opened. Your files and everything else on your PC stay closed.
</td>
<td width="50%" valign="top">
<img src="docs/images/handover.png" alt="Tera's screen. Nioori has left, and the same world keeps running on Kueii's PC.">
<h3>The server outlives the host</h3>
If the host leaves or loses their connection, the server continues on the PC of a friend who agreed to it beforehand. So does the room.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/images/map.png" alt="A map of the Minecraft world with four friends and a marked place called our house.">
<h3>A live map of your world</h3>
See where your friends are, mark places and get directions, even through the Nether. Nobody needs a mod, and anyone can hide their location.
</td>
<td width="50%" valign="top">
<img src="docs/images/mods.png" alt="The Mods page with categories such as World, Creatures and combat, Gameplay and Building.">
<h3>The same mods for everyone</h3>
Find mods, modpacks, shaders, resource packs and maps, then share your mod list. Friends install what's missing with one click. Works with Fabric, NeoForge and Forge.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/images/panel.png" alt="The Server Panel with each player's health and items, the server's speed and recent events.">
<h3>A server panel without commands</h3>
Players and their items, server speed, world rules, backups and restarts, all with buttons. Take the world back to an earlier moment when something goes wrong.
</td>
<td width="50%" valign="top">
<img src="docs/images/looks.png" alt="The same room in four looks: pink with strawberries, black and yellow, an island, and a purple night sky.">
<h3>Your own look</h3>
Pick a ready-made look or make one with a live preview. Use a picture or a short video as the background, add a frame to your photo, and send your look to friends.
</td>
</tr>
</table>

<details>
<summary><b>Everything else it does</b></summary>
<br>

**In the room**
- Friends list with invitations, room chat, and file sharing up to 4 GB.
- Live connection between everyone, and whose internet is likely causing lag. A warning when the host's PC is struggling.
- Finds out why you can't connect and tells you what to do.
- Your photo, a GIF or a short video as your profile picture, or your Minecraft face.

**Mods**
- 24 categories, sorting and filters, with pictures and a description for each mod.
- If a mod is only on CurseForge, you download it in your browser and Nearlan finds the file, checks it and asks before adding it. You can send those mods to the room from the chat.
- The same goes for maps, shaders and resource packs from CurseForge.
- Install a CurseForge modpack in the CurseForge app, then copy it to Nearlan with one click, with its mods and settings.
- Select several mods in your list, or all of them, and remove them at once.
- Updates with a way back: if the server doesn't open with the new versions, the old ones return.
- Reads crash reports and turns off the mod that most likely caused the crash. Finds missing mods on Modrinth.
- Checks lesser-known mods for signs of malware, and warns about mods that are known to clash.
- Mod settings with switches, recipes, unused mods, and what changed when.

**Server and world**
- A shared world that anyone in the room can host next.
- Open your own world, a map you downloaded or a new world. Maps can run without mods.
- A welcome kit for newcomers, crowded places, who played how much, and the bosses your mods add.
- Prepares the map while nobody plays, and removes far places nobody uses.
- Eight mini games without mods, such as Hunt, Zombie Waves and Sumo. Everyone goes back to their place when a game ends.
- Supply chests that fill with items from the server's own mods, and a recap card when the night is over.
- Helps a player who is stuck in a portal or a wall.

**The app**
- Works in 11 languages, updates itself and keeps running next to the clock so you don't miss invites.

</details>

## Good to know

- Nearlan is a beta for 64-bit Windows, tested on Windows 11. It has been used to play Minecraft Java between two homes. Other games haven't been tried yet.
- Windows asks for administrator permission once, for the virtual network adapter. The adapter is removed when the room closes. **Simple** connection works without it.
- The [Microsoft Store version](https://apps.microsoft.com/detail/9PKD8TLXG64R) has only the Simple connection and never asks for administrator rights. New features arrive there later. People with either version can share a room.
- The people in your room can see your IP address, and so can the free servers that rooms meet through. What you send is encrypted. See [Privacy](docs/privacy.md).
- Something wrong? Choose **Settings → Report a problem** or [open an issue](https://github.com/soulforcode/nearlan/issues).

**Guide in your language:** [English](docs/guide/en.md) · [Türkçe](docs/guide/tr.md) · [Español](docs/guide/es.md) · [Português (Brasil)](docs/guide/pt.md) · [Deutsch](docs/guide/de.md) · [Français](docs/guide/fr.md) · [Italiano](docs/guide/it.md) · [Русский](docs/guide/ru.md) · [日本語](docs/guide/ja.md) · [한국어](docs/guide/ko.md) · [简体中文](docs/guide/zh.md)

<details>
<summary><b>How it works</b></summary>
<br>

- **Meeting and relaying:** [iroh](https://github.com/n0-computer/iroh). If no direct connection is possible, encrypted traffic passes through n0's free, rate-limited relays.
- **Virtual network:** [EasyTier](https://github.com/EasyTier/EasyTier). It isn't in the package. The official release is downloaded on first use and checked with SHA-256.
- **Finding the game:** on the host's computer, Nearlan looks at the programs that have opened a port (`src/core/game-scan.js`). System and remote administration programs are filtered out.
- **Friends, files and worlds:** each installation has its own iroh identity (`src/core/peer.js`). Only friends and people in the same room can connect to it, and only items shared with the room are served.
- **Shared world:** every version carries its history, so Nearlan can tell a newer copy from two copies that were played separately (`src/core/world-info.js`). The previous state is always backed up before a world is replaced.
- **Mods:** the room shares only mod identifiers. Everyone downloads the files from Modrinth and checks them with SHA-512. A mod you downloaded from CurseForge isn't synced; the room sees only its file name (`src/core/hand-mods.js`). It is sent only if you choose to send it from the chat, straight from your PC, and the receiver's Nearlan checks its SHA-512, mod loader and Minecraft version before adding it (`src/core/mod-share.js`). Mods with fewer than 500,000 downloads are also checked for signs of malware on your PC (`src/core/mod-scan.js`). This is a simple check and doesn't replace an antivirus. A missing mod is matched by the mod ID inside the file, not by its name, and nothing is installed until you click (`src/core/mod-finder.js`). The official Forge and NeoForge installers are checked with SHA-256 and run in a temporary folder.
- **Modpacks:** only the settings files and mods in known folders of a pack are used, and programs and scripts are skipped (`src/core/modpack.js`). A settings file you already have is backed up before it is replaced. A pack installed with the CurseForge app is copied from that app's folder, which is only read (`src/core/curse-app.js`). For a CurseForge pack's zip, Nearlan reads the pack's own mod list, installs the newest matching versions from Modrinth and lists what it couldn't find (`src/core/curse-pack.js`).
- **Maps:** only the world's own files are taken out of a downloaded zip, and programs and scripts are skipped (`src/core/found-zip.js`, `src/core/maps.js`). The server plays on a copy.
- **One-click Minecraft server:** the official server comes from Mojang and is checked with the SHA-1 Mojang publishes. If the PC has no suitable Java, the one Minecraft Launcher uses is downloaded from Mojang and every file is checked the same way. The server runs on a copy of the world and listens only on the room's network (`src/core/mc-server.js`).
- **Moving the server:** while people play, only the changed 4 KB blocks of the world go to up to two people who agreed to continue it (`src/core/snapshots.js`). When the host is gone, the next person starts from the last backup, and the old host's server stops as soon as it sees the room again (`src/core/mc-handover.js`).
- **Moving the room:** the room's identity comes from its code, so another member can continue it at the same address (`src/core/session.js`).
- **World map:** the host's computer draws it from the saved region files of the server's world (`src/core/region.js`, `src/core/map-worker.js`), and the others get small PNG tiles directly from the host. A location is sent only if its owner allows it (`src/core/room-map.js`).
- **Making a world smaller:** the time players spent in each part of the world, buildings, marked places and portals decide what stays. A backup is made first (`src/core/world-shrink.js`).
- **Mod settings:** only the value you change is written; the rest of the file, with its comments, stays as it was (`src/core/config-file.js`).
- **World time machine:** each file version is stored once, so a new backup only takes the space of what changed (`src/core/time-machine.js`).
- **Faces:** only the 64 colours of the face are shared, never a picture file or an address (`src/core/face.js`). The skin is looked up at Mojang when you ask for it.
- **Invite links:** a static page in `docs` opens `nearlan://` links. The room code is after the `#`, so it never reaches the web server. The app asks before joining.
- **Updates:** a new version comes from this repository's releases and is checked against the SHA-256 digest GitHub publishes for the file.
- **Server recipes:** optional JSON files that describe how to run a dedicated server. See [Writing a server recipe](docs/recipes.md).

</details>

<details>
<summary><b>Development</b></summary>
<br>

You need Node.js 22 or later.

```powershell
npm install
npm start
npm test
node tools/build-package.mjs
```

`tools/network-test.mjs`, `tools/peer-test.mjs` and `tools/end-to-end.mjs` test over a real network. They expect the EasyTier files in `vendor/easytier`. `tools/mc-server-test.mjs` tries the one-click server with the real Minecraft server and needs you to accept the Minecraft EULA.

The source text of the interface is Turkish and acts as the key. Translations are in `src/ui/languages`. To add a language, add a file there and list it in `src/ui/i18n.js`. `test/i18n.test.js` catches missing translations. Corrections from native speakers are welcome.

</details>

---

[Third-party software and licenses](THIRD-PARTY.md). Nearlan isn't affiliated with Mojang, Microsoft, Modrinth or CurseForge. The people and worlds in the pictures are examples.

<p align="center"><img src="docs/images/banner.png" alt="Nearlan. LAN games with friends, even when they're far away."></p>

# Nearlan

Play LAN games with friends over the internet as if you were in the same house. One person opens a room and the others join with a link or a code. Nearlan measures the connections, suggests who should host, and puts everyone on the same encrypted virtual network. No port forwarding, no account.

Looking for a Hamachi alternative? Nearlan gives you the same kind of virtual LAN, only for the people in your room and only while the room is open.

**[Download for Windows](https://github.com/soulforcode/nearlan/releases)** · **[Microsoft Store](https://apps.microsoft.com/detail/9PKD8TLXG64R)** · [User guide](docs/guide/en.md)

The Microsoft Store version never asks for administrator rights and has only the Simple connection: you join with an address Nearlan shows you. It is updated separately, so new features arrive there later. People with either version can share a room.

**Guide in your language:** [English](docs/guide/en.md) · [Türkçe](docs/guide/tr.md) · [Español](docs/guide/es.md) · [Português (Brasil)](docs/guide/pt.md) · [Deutsch](docs/guide/de.md) · [Français](docs/guide/fr.md) · [Italiano](docs/guide/it.md) · [Русский](docs/guide/ru.md) · [日本語](docs/guide/ja.md) · [한국어](docs/guide/ko.md) · [简体中文](docs/guide/zh.md)

**Beta.** The chosen person starts the server inside the game, and Nearlan finds it and opens it only to the room. For Minecraft Java, Nearlan can also run the server itself. It has been used to play Minecraft Java between two homes. Other games haven't been tried yet.

https://github.com/user-attachments/assets/2255db2f-6f5f-4f62-bcce-707004e8dd08

![A room with three people. The map shows how close everyone's connection is, Minecraft is open to the room, and the chat is open on the right.](docs/images/screenshot.png)

## What it does

- Ranks who should host by latency, packet loss and upload speed. The room owner decides.
- Opens only the ports of the chosen game. File sharing, remote desktop and everything else stay closed.
- Shows the live connection between everyone in the room, and whose internet is likely causing lag. Warns the room when the PC running the server is struggling.
- Has a friends list with invitations, room chat, and file sharing up to 4 GB.
- Finds out why you can't connect and tells you what to do.
- Runs a Minecraft Java server with one click. If the host leaves or loses their connection, the server continues on a friend's PC, and so does the room.
- Draws a live map of the Minecraft world with your friends and the places you mark, for everyone or only for you. Nobody needs a mod, and anyone can hide their location. It shows the way to a place, with the shortcut through the Nether, and can display the direction inside the game.
- Lists the bosses added by the server's mods and who defeated them.
- Shows whose mods match the room's list, and raises the game's memory with one button when there are too many mods for it.
- Gives the person running the one-click server a panel without typing commands: players and their items, server speed, crowded places, world rules, backups, a welcome kit for newcomers and who played how much. It can prepare the map while nobody plays and remove far places nobody uses.
- Updates mods with a way back: if the server doesn't open with the new versions, the old ones return. You can also change mod settings with switches, look up recipes, find unused mods and see what changed when.
- Checks lesser-known mods for signs of malware before installing them, and warns about mods that are known to clash.
- Helps a player who is stuck in a portal or a wall and drops out right after joining.
- Reads Minecraft crash reports and turns off the mod that most likely caused the crash. If a mod is missing, it finds that mod on Modrinth and installs it with one click, or tells you plainly that it can't.
- For Minecraft Java rooms: finds, installs and syncs mods (Fabric, NeoForge, Forge), modpacks, shaders and resource packs. Browse 24 categories, sort and filter, or switch back to the earlier look. If a mod is only on CurseForge, you download it in your browser and Nearlan finds the file, checks it and asks before adding it. You can then send those mods to the room from the chat, and friends add them with one click. Each has a page with pictures and a description, and mods that need other mods show them first. It also hands the shared world over so anyone can host it next, and takes a world back to an earlier moment.
- Opens your Minecraft launcher, lets you make your own modpacks, and shows everyone's Minecraft face in the room.
- Keeps running next to the clock so you don't miss invites, and has a Minecraft theme besides its own. You can also make your own look with a live preview, use a picture or a short video as the background, and send it to friends in the chat.
- Lets you use a photo, a GIF or a short video as your profile picture, with a frame around it.
- Works in 11 languages and updates itself.

## How it works

- **Meeting and relaying:** [iroh](https://github.com/n0-computer/iroh). If no direct connection is possible, encrypted traffic passes through n0's free, rate-limited relays.
- **Virtual network:** [EasyTier](https://github.com/EasyTier/EasyTier). It isn't in the package. The official release is downloaded on first use and checked with SHA-256.
- **Finding the game:** on the host's computer, Nearlan looks at the programs that have opened a port (`src/core/game-scan.js`). System and remote administration programs are filtered out.
- **Friends, files and worlds:** each installation has its own iroh identity (`src/core/peer.js`). Only friends and people in the same room can connect to it, and only items shared with the room are served.
- **Shared world:** every version carries its history, so Nearlan can tell a newer copy from two copies that were played separately (`src/core/world-info.js`). The previous state is always backed up before a world is replaced.
- **Mods:** the room shares only mod identifiers. Everyone downloads the files from Modrinth and checks them with SHA-512. A mod you downloaded from CurseForge isn't synced; the room sees only its file name (`src/core/hand-mods.js`). It is sent only if you choose to send it from the chat, straight from your PC, and the receiver's Nearlan checks its SHA-512, mod loader and Minecraft version before adding it (`src/core/mod-share.js`). Mods with fewer than 500,000 downloads are also checked for signs of malware on your PC (`src/core/mod-scan.js`). This is a simple check and doesn't replace an antivirus. A missing mod is matched by the mod ID inside the file, not by its name, and nothing is installed until you click (`src/core/mod-finder.js`). The official Forge and NeoForge installers are checked with SHA-256 and run in a temporary folder.
- **Modpacks:** only the settings files and mods in known folders of a pack are used, and programs and scripts are skipped (`src/core/modpack.js`). A settings file you already have is backed up before it is replaced.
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

## Development

You need Node.js 22 or later.

```powershell
npm install
npm start
npm test
node tools/build-package.mjs
```

`tools/network-test.mjs`, `tools/peer-test.mjs` and `tools/end-to-end.mjs` test over a real network. They expect the EasyTier files in `vendor/easytier`. `tools/mc-server-test.mjs` tries the one-click server with the real Minecraft server and needs you to accept the Minecraft EULA.

The source text of the interface is Turkish and acts as the key. Translations are in `src/ui/languages`. To add a language, add a file there and list it in `src/ui/i18n.js`. `test/i18n.test.js` catches missing translations. Corrections from native speakers are welcome.

[Third-party software and licenses](THIRD-PARTY.md)

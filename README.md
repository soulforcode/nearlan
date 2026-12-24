<p align="center"><img src="docs/images/banner.png" alt="Nearlan. LAN games with friends, even when they're far away."></p>

# Nearlan

Play LAN games with friends over the internet as if you were in the same house. One person opens a room and the others join with a code. Nearlan measures the connections, suggests who should host, and puts everyone on the same encrypted virtual network. No port forwarding, no account.

Looking for a Hamachi alternative? Nearlan gives you the same kind of virtual LAN, only for the people in your room and only while the room is open.

**[Download for Windows](https://github.com/soulforcode/nearlan/releases)** · [User guide](docs/guide/en.md)

**Guide in your language:** [English](docs/guide/en.md) · [Türkçe](docs/guide/tr.md) · [Español](docs/guide/es.md) · [Português (Brasil)](docs/guide/pt.md) · [Deutsch](docs/guide/de.md) · [Français](docs/guide/fr.md) · [Italiano](docs/guide/it.md) · [Русский](docs/guide/ru.md) · [日本語](docs/guide/ja.md) · [한국어](docs/guide/ko.md) · [简体中文](docs/guide/zh.md)

**Beta.** The chosen person starts the server inside the game, and Nearlan finds it and opens it only to the room. It has been used to play Minecraft Java between two homes. Other games haven't been tried yet.

![A room with three people. The map shows how close everyone's connection is, Minecraft is open to the room, and the list suggests who should host.](docs/images/screenshot.png)

## What it does

- Ranks who should host by latency, packet loss and upload speed. The room owner decides.
- Opens only the ports of the chosen game. File sharing, remote desktop and everything else stay closed.
- Shows the live connection between everyone in the room, and whose internet is likely causing lag.
- Has a friends list with invitations, room chat, and file sharing up to 4 GB.
- For Minecraft Java rooms: finds, installs and syncs mods (Fabric, NeoForge, Forge), and hands the shared world over so anyone can host it next.
- Works in 11 languages and updates itself.

## How it works

- **Meeting and relaying:** [iroh](https://github.com/n0-computer/iroh). If no direct connection is possible, encrypted traffic passes through n0's free, rate-limited relays.
- **Virtual network:** [EasyTier](https://github.com/EasyTier/EasyTier). It isn't in the package. The official release is downloaded on first use and checked with SHA-256.
- **Finding the game:** on the host's computer, Nearlan looks at the programs that have opened a port (`src/core/game-scan.js`). System and remote administration programs are filtered out.
- **Friends, files and worlds:** each installation has its own iroh identity (`src/core/peer.js`). Only friends and people in the same room can connect to it, and only items shared with the room are served.
- **Shared world:** every version carries its history, so Nearlan can tell a newer copy from two copies that were played separately (`src/core/world-info.js`). The previous state is always backed up before a world is replaced.
- **Mods:** the room shares only mod identifiers. Everyone downloads the files from Modrinth and checks them with SHA-512. The official Forge and NeoForge installers are checked with SHA-256 and run in a temporary folder.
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

`tools/network-test.mjs`, `tools/peer-test.mjs` and `tools/end-to-end.mjs` test over a real network. They expect the EasyTier files in `vendor/easytier`.

The source text of the interface is Turkish and acts as the key. Translations are in `src/ui/languages`. To add a language, add a file there and list it in `src/ui/i18n.js`. `test/i18n.test.js` catches missing translations. Corrections from native speakers are welcome.

[Third-party software and licenses](THIRD-PARTY.md)

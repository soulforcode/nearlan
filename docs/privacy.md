# Nearlan privacy policy

Last updated: 29 December 2026. It covers the Microsoft Store version and the version on GitHub.

Nearlan has no accounts, no ads and no analytics. The developer doesn't run a server for it and receives no data from the app.

## What stays on your PC

Your settings, friends list, statistics, world backups and logs are stored in a folder in your user folder: `Nearlan-Store` (Microsoft Store version) or `Nearlan-Verileri` (GitHub version). Uninstalling the app doesn't delete this folder, so your world backups aren't lost. You can delete it yourself at any time.

If you choose **Add from CurseForge** (GitHub version 0.9.1 and later, Microsoft Store version 1.1 and later), Nearlan looks for new `.jar` files in your Downloads folder for up to 30 minutes, or until you stop it. It reads only those files, on your PC.

The mod scan (GitHub version 0.9.5 and later) runs on your PC. Files and results aren't sent anywhere. The results are kept in `tarama.json` in the data folder.

The boss list (version 0.9.6 and later) is read from the mod files and the world on the server's PC. The results are kept in `bosslar.json` in the data folder.

## What the people in your room see

- The name you type and, if you choose one, your Minecraft face or profile photo (photos: GitHub version 0.9.7 and later). The photo is made smaller on your PC first.
- If you use them, your profile frame and your moving photo (version 0.9.8 and later). From a GIF or video you choose, only small pictures of the first 3 seconds are made on your PC and sent; the file itself and its sound aren't.
- When you ask to join a room, the people who can accept requests see your name and picture before you are in.
- Your IP address, because the app connects your computers directly when it can.
- The delay and speed of your connection, and basic information about your PC such as its memory, used to suggest who should host. While you run the server, the room also sees whether your PC is struggling (yes or no), but not why or which programs are open (GitHub version 0.9 and later, Microsoft Store version 1.1 and later).
- Chat messages, and the files, worlds and mod lists you choose to share.
- An interface you made, if you send it to the room chat: its name, colors and choices, and the background picture or video if you added one. The picture is made smaller on your PC first, which also removes details such as where it was taken. From a video, at most 10 seconds without sound are used.
- Your position on the world map, if you play on a server that shows it. You can hide it.
- With **Show in game** on the map, the place you chose goes to the PC running the server, even if only you can see that mark.
- Whether your mods match the room's list, and whether your game has enough memory for them.
- If you play on a server that Nearlan runs, the person running it (and friends they allow) can see your items, position, play time and deaths on that server (GitHub version 0.9.4 and later).
- Places you mark for everyone. Places marked **Only me** stay on your PC.
- If you run a server and change a mod's settings, the changed settings, so friends can use the same ones.

Traffic between room members is encrypted. Your friends can keep what you send them.

## Services the app contacts

These services see your IP address, as with any internet connection. Their own privacy policies apply.

| Service | When | What it is for |
|---|---|---|
| [n0 (iroh)](https://www.iroh.computer) | While the app is open | Finding your friends' computers and, if a direct connection isn't possible, relaying encrypted traffic. n0 can't read it |
| Google and Cloudflare STUN servers | In a room, or when you check your connection | Finding out how your connection is reachable and how fast it answers |
| GitHub | On first use, and for updates in the GitHub version | Downloading the network component EasyTier and new versions |
| Modrinth | When you use mods, modpacks, shaders or resource packs | Searching and downloading. Your search text is sent. For a mod file you downloaded yourself, its checksum is sent to see if Modrinth knows it |
| CurseForge | Only when you choose to open it | It opens in your own browser with your search text, Minecraft version and mod loader. The app itself doesn't contact it |
| Mojang (Microsoft) | When you start a one-click server, install a mod loader or look up a Minecraft name | Downloading the server and Java, and finding the face of the name you typed |
| Discord | Only if you add a webhook address in the settings (GitHub version 0.9.4 and later) | Posting to your channel that your server opened or closed, with its name and the number of players. The room code and player names aren't sent. The address is stored encrypted on your PC |
| Adoptium | Only in GitHub version 0.8 and earlier, when you start a one-click server | Downloading Java |
| Fabric, Forge and NeoForge | When you install that mod loader | Downloading it |

If Discord is open and the option is on, Nearlan tells the Discord app on your PC that you are using Nearlan and how many people are in the room. The room code isn't shared. You can turn this off in the settings.

## Reporting a problem

Nothing is reported automatically. If you use **Report a problem** in the settings (GitHub version 0.9 and later, Microsoft Store version 1.1 and later), the app writes a report on your PC and shows it to you. It contains the app and Windows version, the memory size, the result of the connection check and the last lines of the log. Known names, the room code, IP addresses and folder paths are removed first. The report leaves your PC only if you paste it somewhere yourself, for example into a public GitHub issue.

## Children

Nearlan isn't directed at children and doesn't knowingly collect data about anyone.

## Changes and questions

Changes to this policy appear on this page. For questions, open an issue at [github.com/soulforcode/nearlan](https://github.com/soulforcode/nearlan/issues). Issues are public, so don't include personal information.

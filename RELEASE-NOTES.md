> [!WARNING]
> **This version is not stable.** It passed automated tests, but nobody has used it with friends yet. If you want the safer choice, stay on [v0.5](https://github.com/soulforcode/nearlan/releases/tag/v0.5-beta).
>
> Tried with the real game, but only by an automated test on one PC: joining and playing on a modded server started by Nearlan, moving that server to the other player, the owner's Nearlan being killed during the game (the other player's PC took over in about 80 seconds), and finding a broken mod after a crash. Not tried yet: the same between two homes, large modpacks, and a real internet outage during a game. Keep your own backup of worlds you care about.

To update from v0.5 or v0.6, click **Update** on the home screen. If something breaks, please [open an issue](https://github.com/soulforcode/nearlan/issues).

## New

- **Minecraft server with one click:** the person the room owner picks chooses a world and presses **Start server**. Nearlan downloads the official Minecraft server and Java, installs the room's mods and opens the server only to the room. Nobody has to keep the world open in the game. **Open to LAN** still works as before.
- **The server keeps running:** if the host leaves, the world is saved and the server moves to a friend who agreed to continue it. If the host's internet or PC fails, the server continues after one or two minutes from the last backup. Backups are made every 5 minutes, so the last few minutes can be lost.
- **The room keeps running too:** if the room owner leaves, the room continues with someone else under the same code. To end it, choose **Close for everyone**.
- **Crash helper:** when Minecraft crashes, Nearlan reads the report, shows the mod that most likely caused it and turns it off with one click. You can turn it back on later.

Everyone in the room needs v0.7 for the server and the room to move to someone else. You can still share a room with people on v0.4 to v0.6.

## Install

Download `Nearlan-beta-v0.7-windows.zip`, extract everything and open **Nearlan.exe**. If you have an older version, close it first. Your settings stay. The [user guide](https://github.com/soulforcode/nearlan/blob/main/docs/guide/en.md) is available in 11 languages.

## Good to know

- Windows SmartScreen or your antivirus may warn you, because the app isn't signed. Don't turn off your antivirus.
- 64-bit Windows only. Tested on Windows 11.
- The one-click server is for Minecraft Java. Each person who runs it accepts the [Minecraft EULA](https://aka.ms/MinecraftEULA) in the app first.
- The server runs a copy of your world. Don't open the same world in singleplayer until the server stops.
- The server only moves to people who ticked **Continue on my PC if needed**. If nobody did, it closes and the world stays on the host's PC.
- A world can't move to someone whose connection goes through a relay if more than 100 MB has to be sent.
- If you lose your connection for more than about 90 seconds, you may have to join again with the code.
- The crash helper can guess wrong. Turning a mod off doesn't delete it.
- To close Nearlan completely, right-click its icon next to the clock and choose **Quit**.
- Mods run like programs. Only install packs you trust.
- Native speakers haven't checked the translations yet. Please report anything that sounds wrong.
- Nearlan has been used to play Minecraft Java between two homes. Other games haven't been tried yet.
- Mods and packs come from Modrinth. CurseForge doesn't allow downloads without a key.
- If the virtual network card can't be installed, choose **Simple** as the connection type.
- Rooms meet through n0's free servers, which also relay encrypted traffic when needed. They can see your IP address but not the content. People in your room and your friends can also see your IP address.

https://github.com/user-attachments/assets/2255db2f-6f5f-4f62-bcce-707004e8dd08

> [!WARNING]
> **This version is new and not stable.** It passed automated tests, but nobody has played with friends on it yet.
>
> The new server tools were tested with a stand-in server. Not tried yet: moving a stuck player, pausing mobs and cleaning up items on a real modded server. Keep your own backup of worlds you care about.

To update from v0.5 or later, click **Update** on the home screen. If something breaks, choose **Settings → Report a problem** or [open an issue](https://github.com/soulforcode/nearlan/issues).

## New: mods are checked before they are installed

- **Mod scan:** mods with fewer than 500,000 downloads are checked for signs of malware on your PC before they are installed. This includes files you downloaded from CurseForge yourself and mods from a friend's list.
- **A label on every mod:** **Safe** is a well-known mod that isn't scanned. **Undetected** means nothing known was found. If a file is suspicious, Nearlan says why and asks you. A malicious file is deleted.
- Mods you already have are checked too.
- **Clash warning:** Nearlan warns you when two mods do the same job, when an author says a mod doesn't work with another one, and about a few combinations known to crash servers.

This is a simple check, not an antivirus. **Undetected** is not a guarantee.

## New in the server panel

- **Stuck player:** if someone drops out again and again right after joining, Nearlan offers to move them to their bed or the world spawn. Items, level and bed stay the same.
- **Stop lag before it starts:** when the server slows down, new mobs stop spawning until it recovers. This is on by default.
- **Clean up items on the ground:** above 500 items, players are warned and the items are deleted after 1 minute. Items dropped by dead players are kept. This is off by default, because deleted items don't come back.
- **Restart the server** with one button. Players see a message first.

## Install

Download `Nearlan-beta-v0.9.5-windows.zip`, extract everything and open **Nearlan.exe**. If you have an older version, close it first. Your settings stay. The [user guide](https://github.com/soulforcode/nearlan/blob/main/docs/guide/en.md) is available in 11 languages.

## Good to know

- Windows SmartScreen or your antivirus may warn you, because the app isn't signed. Don't turn off your antivirus.
- 64-bit Windows only. Tested on Windows 11.
- Mods run like programs. Only install mods and packs you trust.
- The one-click server is for Minecraft Java. Each person who runs it accepts the [Minecraft EULA](https://aka.ms/MinecraftEULA) in the app first.
- The server runs a copy of your world. Don't open the same world in singleplayer until the server stops.
- When you look up your face, your Minecraft name is sent to Mojang. Nearlan never asks for your Minecraft account or password.
- Some launchers load mods only from their own folder. Mods installed by Nearlan don't show up there.
- To close Nearlan completely, right-click its icon next to the clock and choose **Quit**.
- Native speakers haven't checked the translations yet. Please report anything that sounds wrong.
- Nearlan has been used to play Minecraft Java between two homes. Other games haven't been tried yet.
- Nearlan isn't connected to CurseForge or Modrinth.
- If the virtual network card can't be installed, choose **Simple** as the connection type.
- Rooms meet through n0's free servers, which also relay encrypted traffic when needed. They can see your IP address but not the content. People in your room and your friends can also see your IP address.

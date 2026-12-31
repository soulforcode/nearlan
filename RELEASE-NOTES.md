https://github.com/user-attachments/assets/0e7af842-46af-4570-97e4-90825c3daee8

This version gives the Server Panel more things to play with: your own chunk numbers, more game rules, a fresh Nether or End, and your server's own name and picture.

**This is a stable version.** The next big one is the full release, v1.0.

**Already have Nearlan?** Click **Update** on the home screen. The person who runs the server needs this version. If something breaks, choose **Settings → Report a problem** or [open an issue](https://github.com/soulforcode/nearlan/issues).

## New

Everything is in **Server Panel → World settings**.

- **Your own chunk numbers:** choose **Custom** and type how far creatures and machines work and how far players see. Nearlan warns you when the numbers may be too much for the server.
- **More game rules, one click each:** one sleeping player is enough for the morning, players can hurt each other, fire spreads, phantoms come.
- **Renew the Nether or the End:** one button deletes only that dimension and Minecraft creates it again, with new ores, chests and fortresses. **Everything built there is deleted too, including houses and chests.** The world is backed up first, and players inside are moved to their bed or the spawn point.
- **Deaths or health in the Tab list:** optional and off by default. It shows each player's death count or health next to their name.
- **Your server's look in Minecraft's list:** your own text, one of 8 colors and a picture. The picture appears only if you add the server to your list in Minecraft; the text also appears in the LAN list.

## Fixed

- After a world was made smaller, a friend who took over the server could still get the deleted places back.
- A file changed twice within the same moment could be missed in a backup.

What changed before that is in the [v0.9.12 notes](https://github.com/soulforcode/nearlan/releases/tag/v0.9.12-beta): a fix for the "Mismatched mod list" message on Forge servers.

## Install

Download `Nearlan-beta-v0.9.13-windows.zip`, extract everything and open **Nearlan.exe**. If you have an older version, close it first. Your settings stay. The [user guide](https://github.com/soulforcode/nearlan/blob/main/docs/guide/en.md) is available in 11 languages.

## Good to know

- The new panel features were tested with a stand-in server, not with a real Minecraft server yet. That includes the Ender Dragon's return after the End is renewed, so try it in a test world first.
- A real pack of 414 mods from the CurseForge app opened in the game and on a real Nearlan server. In v0.9.11 nobody could join that server because of a bug fixed in v0.9.12. Now the right mods are placed on the server, but joining hasn't been tried in the game yet. The CorgiLib fix, the crash steps and the lag check were tested with sample files, not with a real crash or a lagging game yet. Maps were tested with sample files and a stand-in server. Packs for the Quilt loader and data packs aren't supported.
- The directions inside the game and the Xaero waypoint were tested with a stand-in server, not in a real game yet.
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

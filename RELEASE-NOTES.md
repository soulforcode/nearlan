https://github.com/user-attachments/assets/2255db2f-6f5f-4f62-bcce-707004e8dd08

> [!WARNING]
> **This version is new and not stable.** It passed automated tests, but nobody has played with friends on it yet.
>
> The new server tools were tested with a stand-in server and small test worlds. Not tried yet: a real modded server, preparing the map ahead, making a big world smaller, going back after a bad mod update, reading recipes from a large modpack, and posting to a real Discord channel. Keep your own backup of worlds you care about.

To update from v0.5 or later, click **Update** on the home screen. If something breaks, choose **Settings → Report a problem** or [open an issue](https://github.com/soulforcode/nearlan/issues).

## New: a bigger server panel

- **Overview, players, performance, world, backups and log.** See who is online, their items and position, how fast the server runs and what happened today. You can let a friend look without letting them delete anything.
- **Give lost items back:** what a player carried is kept when they die, and you can return it with one click.
- **Lag warning** with an easier setting for the server, and **the most crowded places** shown in red on the map.
- **Frozen server:** if it stops responding, Nearlan tells you and offers to restart it.
- **Who played how much:** play time, deaths and blocks broken, for this week or in total.
- **Welcome kit:** choose the items friends get the first time they join.
- **Prepare the map ahead:** the area around the world is created while nobody is playing.
- **Make the world smaller:** finds far places where almost nobody spent time and shows them on the map. Nothing is deleted until you agree, and the world is backed up first.

## New for mods

- **Safer updates:** the server's world is backed up before mods are updated. If the server doesn't open with the new versions, the old ones come back on their own.
- **Mod settings:** change them with switches and boxes instead of editing files. The previous settings are kept. Friends are asked before the same change is made on their PC.
- **Recipe book:** type an item's name to see how it's made. Recipes are read from your own game and mod files.
- **Unused mods:** lists mods whose blocks, items and creatures don't appear in the world. You decide what to turn off.
- **Change log:** which mod was added, removed or updated, and when.

## New for everyone

- **Marks on the map:** choose **Everyone** or **Only me**. Each person can have 10 marks that everyone sees.
- **Screenshots:** take one in the game and Nearlan offers to send it to the room chat. Nothing is sent on its own.
- **Discord channel:** Nearlan can post when your server opens. The room code and player names are never sent.
- **Checked backups:** each backup shows whether it can really be opened.
- **Storage page** in the settings shows what takes up space and cleans up what isn't needed.
- **Save and shut down the PC** with one button, a simpler home screen, and progress while the server starts.

## Fixed

- If Windows shut down while the server's world was being saved, the leftover copy could stay on the disk and take up several GB.

## Install

Download `Nearlan-beta-v0.9.4-windows.zip`, extract everything and open **Nearlan.exe**. If you have an older version, close it first. Your settings stay. The [user guide](https://github.com/soulforcode/nearlan/blob/main/docs/guide/en.md) is available in 11 languages.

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

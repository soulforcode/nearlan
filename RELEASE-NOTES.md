https://github.com/user-attachments/assets/2255db2f-6f5f-4f62-bcce-707004e8dd08

> [!WARNING]
> **This version is new and not stable.** It passed automated tests, but nobody has played with friends on it yet.
>
> Not tried yet: starting a real server with more than 100 mods from start to finish, and fixing a real world generation clash with Feature Recycler. Keep your own backup of worlds you care about.

To update from v0.5 or later, click **Update** on the home screen. If something breaks, choose **Settings → Report a problem** or [open an issue](https://github.com/soulforcode/nearlan/issues).

## New

- **Missing mods, found for you:** if your mods need another mod that isn't there, Nearlan tells you before you start the game. It also reads the crash report if the game or the server fails to start. One click downloads and installs what is missing.
- If the missing mod isn't on Modrinth for your version, Nearlan says so by name and offers to search CurseForge.
- **World generation clashes:** if the server stops with "Feature order cycle found", Nearlan lists the mods that clash and can add the Feature Recycler mod to the server with one click, if it exists for your version. Your friends don't need to install it.
- **Bigger pictures:** click a mod's picture or icon to enlarge it. Use the arrows to see the rest.

Nearlan never installs a missing mod on its own. It looks inside the file for the exact mod ID before offering it, so a mod with a similar name isn't suggested.

## Fixed

- **Servers that closed because of a missing library:** some libraries are marked "not needed on servers" although other mods require them there. Nearlan now adds them.
- If you turn a mod off on the server, mods that can't run without it are left out too.
- Server starts that failed no longer leave about 1 GB behind each time. Worlds you have played are not touched.
- The same Forge or NeoForge version isn't installed again for every new world.
- A server that crashes but stays open is now closed, and its world is saved.
- Downloads continue after short connection drops.
- Settings, friends and world lists no longer get damaged if the PC shuts down suddenly.
- Less work in the background while you play, and mod files that didn't change aren't read again.
- Cut-off tab names and broken names in narrow windows.

## Install

Download `Nearlan-beta-v0.9.3-windows.zip`, extract everything and open **Nearlan.exe**. If you have an older version, close it first. Your settings stay. The [user guide](https://github.com/soulforcode/nearlan/blob/main/docs/guide/en.md) is available in 11 languages.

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

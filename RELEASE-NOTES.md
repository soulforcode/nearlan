https://github.com/user-attachments/assets/2255db2f-6f5f-4f62-bcce-707004e8dd08

> [!WARNING]
> **This version is new and not stable.** It passed automated tests, but nobody has played with friends on it yet.
>
> Not tried yet: opening real launchers with **Start Minecraft**, the administrator prompt changes on other people's PCs, choosing a skin file by hand, and the lag warning on a PC that is really overloaded. The map and server panel were tried with the official Minecraft server (26.4.1 and 1.21.1), but not in a real game with friends. Keep your own backup of worlds you care about.

To update from v0.5 or later, click **Update** on the home screen. If something breaks, choose **Settings → Report a problem** or [open an issue](https://github.com/soulforcode/nearlan/issues).

## New

- **World map:** open **Map** at the top of a Minecraft room to see your world from above, where your friends are and how far away they are. It covers the Overworld, the Nether and the End, and nobody needs a mod.
- **Marked places:** mark your home, mine or portal, and everyone in the room sees it. The map also shows where you last died.
- **Hide your location:** clear one box and only you can see where you are.
- **Server panel:** while the one-click server is running, the person who runs it can change the difficulty, game mode, time and weather, kick players or make them operators, all with buttons.
- **Lag warning:** if the PC running the server struggles for a while, or the Minecraft server falls behind, the person running it sees what to do and everyone else sees where the lag may be coming from. Friends never see which programs are open.
- **First-run intro:** new users get a few short steps for their name, game and connection, a warning that Windows will ask for permission, and then go straight to opening or joining a room. Someone who arrives through an invite link can join that room in the last step.
- **Report a problem:** a new button in the settings and under **Why can't I connect?** prepares a report you can paste into a GitHub issue or send to a friend. You see it first, names, room codes, IP addresses and folder paths are removed, and nothing is sent automatically.

The map updates when Minecraft saves the world, so it is a little behind. Player locations appear only when Nearlan runs the server. Blocks added by mods can have the wrong colour.

## Fixed

- **Everyone has an official Minecraft account** could turn itself back on after you cleared it, so friends without an account couldn't join the one-click server.
- Nearlan now downloads Java from Mojang, the same place Minecraft Launcher gets it. The site used before is temporarily offline, so people without a suitable Java couldn't start the one-click server or install Forge and NeoForge.

Friends on different versions from v0.4 on can still share a room. The map needs v0.9 on your PC and on the PC that runs the server.

## Install

Download `Nearlan-beta-v0.9-windows.zip`, extract everything and open **Nearlan.exe**. If you have an older version, close it first. Your settings stay. The [user guide](https://github.com/soulforcode/nearlan/blob/main/docs/guide/en.md) is available in 11 languages.

## Good to know

- Windows SmartScreen or your antivirus may warn you, because the app isn't signed. Don't turn off your antivirus.
- 64-bit Windows only. Tested on Windows 11.
- The one-click server is for Minecraft Java. Each person who runs it accepts the [Minecraft EULA](https://aka.ms/MinecraftEULA) in the app first.
- The server runs a copy of your world. Don't open the same world in singleplayer until the server stops.
- When you look up your face, your Minecraft name is sent to Mojang. Nearlan never asks for your Minecraft account or password.
- Some launchers load mods only from their own folder. Mods installed by Nearlan don't show up there.
- To close Nearlan completely, right-click its icon next to the clock and choose **Quit**.
- Mods run like programs. Only install packs you trust.
- Native speakers haven't checked the translations yet. Please report anything that sounds wrong.
- Nearlan has been used to play Minecraft Java between two homes. Other games haven't been tried yet.
- Mods and packs come from Modrinth. CurseForge doesn't allow downloads without a key.
- If the virtual network card can't be installed, choose **Simple** as the connection type.
- Rooms meet through n0's free servers, which also relay encrypted traffic when needed. They can see your IP address but not the content. People in your room and your friends can also see your IP address.

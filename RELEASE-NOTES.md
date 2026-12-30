https://github.com/user-attachments/assets/0e7af842-46af-4570-97e4-90825c3daee8

This version tells you what to do when Minecraft crashes, makes Nearlan faster with big modpacks and fixes the bugs we found while checking the whole app.

**This is a stable version.** The next big one is the full release, v1.0.

**Already have Nearlan?** Click **Update** on the home screen. Everyone in the room should have the same version. If something breaks, choose **Settings → Report a problem** or [open an issue](https://github.com/soulforcode/nearlan/issues).

## When Minecraft crashes

- The crash card now shows up to three steps to try, with a button where Nearlan can do it for you. It knows graphics driver crashes (AMD, NVIDIA and Intel), a full memory, a corrupted settings file, a full disk, and programs that draw over the game, such as Nahimic or RivaTuner.
- If Create's fast drawing (Flywheel) crashes your graphics driver, you can turn it off with one click. The same goes for shaders. You can turn both back on in **Mods**.
- A corrupted settings file is set aside with one click, and the mod writes a new one.
- Nearlan remembers the mods you had when the game last ran well for at least 10 minutes. If new mods break the game, you can go back to that list with one click. Mods that are taken out can be turned back on in **Mods**.
- If the report doesn't point to a mod, the card also lists the mods you added in the last few days.
- If a creature or a machine crashed the world, the card says what it is and where.
- **Ask the room** writes the reason in the chat. The report itself isn't sent.
- If your server crashes while you're playing, Nearlan now says why.

## When Minecraft lags

- **My game is lagging**, at the bottom of **My mods**, checks your free memory, the game's memory, shaders, render distance and graphics driver. It shows up to three steps to try. If you don't have a mod like Sodium or Embeddium yet, it offers the one that fits your version.

## Servers with big modpacks

- CorgiLib and Oh The Trees You'll Grow, used by Oh The Biomes We've Gone, can fill a server's memory until it crashes. Until their authors release a fix, Nearlan corrects the server's own copy of CorgiLib and removes the repeated entries from the world before the server opens. The mods in your game aren't changed.

- Mods that only work on the player's side, such as shader and menu mods, no longer stop the server from opening. If one does, Nearlan leaves it out of the server, tries again and remembers it. Your own game keeps every mod. Mods that add blocks or items are never left out this way, because that would delete them from your world.
- A server that is still loading after 15 minutes is no longer closed, as long as it keeps working.

## Fixed

- Nearlan no longer says that a mod is missing when it's installed. This happened with Fragmentum in some packs.
- If a file disappeared while Nearlan was backing up a running server, the backup could fail, or treat the whole world as deleted for the friends keeping a copy. Both are fixed.
- World backups are now protected if the power goes out or another program is using a file while Nearlan cleans up old ones.
- If Nearlan's window crashes, it now opens again by itself. Your server and room keep running.

## Faster

- Looking for missing mods takes less than half the time. In a pack of 414 mods, it went from 1.7 to 0.7 seconds, and later checks are about four times faster.
- Copying a big pack's mods and settings to the server takes about 10 seconds instead of 26.
- The window is no longer redrawn when nothing has changed.
- Nearlan reads far fewer files while someone is playing on the server.

## Install

Download `Nearlan-beta-v0.9.11-windows.zip`, extract everything and open **Nearlan.exe**. If you have an older version, close it first. Your settings stay. The [user guide](https://github.com/soulforcode/nearlan/blob/main/docs/guide/en.md) is available in 11 languages.

## Good to know

- A real pack of 414 mods from the CurseForge app opened in the game and on a real Nearlan server. Joining that server with the pack hasn't been tested yet. The CorgiLib fix, the crash steps and the lag check were tested with sample files, not with a real crash or a lagging game yet. Maps were tested with sample files and a stand-in server. Packs for the Quilt loader and data packs aren't supported.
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

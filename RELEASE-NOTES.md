https://github.com/user-attachments/assets/2255db2f-6f5f-4f62-bcce-707004e8dd08

> [!WARNING]
> **This version is new and not stable.** It passed automated tests, but nobody has played with friends on it yet.
>
> Not tried yet: sending mods between two homes, and playing with mods sent this way (it was tested with sample mod files on one PC), and starting a large modded server on Turkish Windows with the fix below. Keep your own backup of worlds you care about.

To update from v0.5 or later, click **Update** on the home screen. If something breaks, choose **Settings → Report a problem** or [open an issue](https://github.com/soulforcode/nearlan/issues).

## New

- **Send CurseForge mods from the chat:** press **Send CurseForge mods** and everything you added from CurseForge goes to the room as one card. Your friends press **Download and add all**, and the mods arrive one after another.
- Nearlan checks every file before adding it. It skips mods a friend already has and doesn't add ones that don't fit their loader or Minecraft version. If a mod needs another mod, the card says which.
- A friend who has no mods yet gets your Minecraft version and mod loader automatically. If they have mods, their choice stays.

Mods go straight from your PC to your friends, so stay in the room until they finish. Some authors don't allow others to pass on their files; if you're not sure, don't send those.

Everyone in the room needs v0.9.2 for this. Friends on older versions see only the mod names, and if the room owner has an older version, the mods can't be sent.

## Fixed

- **Modded servers and games on Turkish Windows:** some mods crash when Windows is in Turkish, because Java then turns the letter "I" into "ı". Nearlan now runs the server's Java in English and adds the same setting to its own **Nearlan** profile in Minecraft Launcher. The game's language doesn't change, and Java options you typed yourself stay.
- If a mod keeps a failed server open, Nearlan now notices, closes it and shows the error instead of waiting.

## Install

Download `Nearlan-beta-v0.9.2-windows.zip`, extract everything and open **Nearlan.exe**. If you have an older version, close it first. Your settings stay. The [user guide](https://github.com/soulforcode/nearlan/blob/main/docs/guide/en.md) is available in 11 languages.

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

# How to use Nearlan

**English** · [Türkçe](tr.md) · [Español](es.md) · [Português (Brasil)](pt.md) · [Deutsch](de.md) · [Français](fr.md) · [Italiano](it.md) · [Русский](ru.md) · [日本語](ja.md) · [한국어](ko.md) · [简体中文](zh.md)

Play LAN games with friends as if you were in the same house. No router settings and no other program needed.

## Install

1. Download the zip from the [releases page](https://github.com/soulforcode/nearlan/releases). Right-click it and choose **Extract All**.
2. Open **Nearlan.exe** in the folder.
3. If Windows says it protected your PC, choose **More info → Run anyway**. This appears because the app isn't signed. Continue only if you downloaded the zip from that page.
4. Your first room downloads the virtual network files (40 MB, once).

The app opens in your Windows language. You can change it at the top right. Everyone in a room sees their own language.

## Play

1. Choose **Minecraft** or **Another game**. Mods and world sharing appear only for Minecraft. The rest is the same for every game.
2. One person clicks **Open a room** and sends the code. The others type it and click **Join room**.
3. Everyone clicks **I'm ready**. If Windows asks for administrator permission, choose **Yes**.
4. The app measures the connections and ranks who should host. The room owner decides with **Pick**.
5. The chosen person opens the game and starts a LAN server inside it. In Minecraft Java: enter a world, press **Esc**, then **Open to LAN**. Nearlan finds the server in a few seconds and opens it to the room.
6. The others look at the LAN list in the game. If the server isn't there, type the address Nearlan shows. In Minecraft: **Multiplayer → Direct Connection**.

Everyone needs the same version of the game and its mods. The room owner's computer and the host's computer must stay on.

**If the server isn't found:** look at the programs Nearlan lists on your computer and click **Open to room** next to your game. If it isn't listed, enter the port number the game shows.

## Friends and invitations

Click **Add friend** next to someone in your room. Once they accept, you see each other in the friends list and can use **Invite** instead of sending a code. Both of you need Nearlan open. Removing someone removes you from their list too.

## Chat and files

Open **Chat** at the top of the room. The **＋** button sends a file of up to 4 GB. It goes straight from your computer to the people who download it, so stay in the room until they finish. Files are saved to your Downloads folder and never open by themselves. Be careful with programs, even from people you know.

## Live connection

Each person has a coloured dot: green is good, yellow is fair, red is poor. The sentence below the list tells you whose internet is likely causing the lag. In a room of two it can't always tell the sides apart.

## Mods for Minecraft (Java)

1. Open **Mods for Minecraft** on the home screen, choose the loader and version, search and add. The loader and required helper mods are installed too.
2. In the room, click **Share my list with the room**. Friends use **View and sync** to see the differences and install the same mods. Nothing is installed without their approval.
3. Restart the Minecraft Launcher if it is open, and choose the **Nearlan** profile.

- Mods come from [Modrinth](https://modrinth.com). CurseForge does not allow downloads without a key. Put a mod you downloaded there into the mods folder and click **Add recognized mods to the list**. If it is also on Modrinth, it can be synced.
- If you aren't sure about the loader, stay with Fabric. Forge and NeoForge can take 1–2 minutes to install.
- If you use another launcher, choose its Minecraft folder with **Change folder**.
- Files you added yourself are not deleted. Mods run like programs, so sync only with people you trust.

## Shared world for Minecraft (Java)

This lets someone else open the same world when you are away.

1. In a Minecraft room, find **Shared Minecraft world**, choose your world and click **Share with the room**. Exit the world in the game first.
2. The others get the world once. After that, everyone in the room with **Keep it up to date automatically while I'm in the room** ticked receives the new version when somebody plays and exits the world.
3. Whoever will host opens that world from the Singleplayer list.

- Only one person should play the world at a time. If two people play it separately, Nearlan notices and asks which one to keep. It can't merge them.
- Everyone keeps their own items and position.
- Before a world is replaced, the old state is saved in `Nearlan-Verileri\dunyalar`. The last 3 versions are kept.
- The limit is 3 GB. If the world uses mods, sync the mods too.

## Two connection types

- **Full local network (recommended):** installs a temporary network card and needs administrator permission. The card and the rules added by the app are removed when the room closes.
- **Simple:** needs no permission. You connect to an address starting with `127.0.0.1`, and the server doesn't appear in the game's LAN list.

Both can be used in the same room.

## Updates

When a new version is out, a bar appears on the home screen. Click **Update**. Nearlan downloads the version from GitHub, verifies it, replaces itself and reopens. Your settings, friends and worlds stay. Versions before v0.5 have to be updated by hand once.

## If something goes wrong

| Problem | What to do |
|---|---|
| It says your app version is different | Everyone should install the [latest version](https://github.com/soulforcode/nearlan/releases). |
| The room isn't found | Check the code. The room owner's app must be open. |
| It says the connection goes through a relay | No direct connection was possible. It works but can be slow, and files over 100 MB can't be sent. |
| Friends can't join the game server | The host should choose **Allow** when Windows asks about Java or the game. The game versions must match. |
| The virtual network can't be set up | Choose **Simple** as the connection type. |
| Your antivirus warns you | This can happen with unsigned network programs. Don't turn it off. If you aren't sure, don't use the app. |

## Your data

Settings, friends, backups and logs are in `C:\Users\<name>\Nearlan-Verileri`. To uninstall, delete the app folder. Delete `Nearlan-Verileri` too if you don't need the backups.

## Security and privacy

- Traffic is encrypted. People in the room can reach only the ports of the open game. File sharing, remote desktop and other programs stay closed. During a measurement, two temporary ports open briefly.
- **Anyone with the code can join.** Don't post it publicly. If a stranger joins, click **Remove** and open a new room.
- Rooms meet through n0's free iroh servers, and encrypted traffic passes through them when no direct connection is possible. They see your IP address, the time and the amount of data, not the content. There is no uptime guarantee.
- People in your room and your friends can see your IP address. Friends also see when you are online and whether you are in a room, but not which room.
- Google and Cloudflare servers are asked about your connection type and see your IP address. GitHub is contacted to check for updates.
- To find your game, the list of programs with open ports is checked on the host's computer only. The room receives just the name and ports of the opened game.
- Mods come from Modrinth and the loader's own servers. Forge and NeoForge may also need files from Mojang and Adoptium. Sharing your list tells the room your mods and version.
- Windows keeps the firewall permissions it asked you about. You can remove them in Windows Security.
- Added game recipes don't run without your approval. Accept them only from people you trust.

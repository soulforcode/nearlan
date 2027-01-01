# How to use Nearlan

**English** · [Türkçe](tr.md) · [Español](es.md) · [Português (Brasil)](pt.md) · [Deutsch](de.md) · [Français](fr.md) · [Italiano](it.md) · [Русский](ru.md) · [日本語](ja.md) · [한국어](ko.md) · [简体中文](zh.md)

Play LAN games with friends as if you were in the same house. No router settings and no other program needed.

## Install

1. Download the zip from the [releases page](https://github.com/soulforcode/nearlan/releases). Right-click it and choose **Extract All**.
2. Open **Nearlan.exe** in the folder.
3. If Windows says it protected your PC, choose **More info → Run anyway**. This appears because the app isn't signed. Continue only if you downloaded the zip from that page.
4. Your first room downloads the virtual network files (40 MB, once).

The app opens in your Windows language. You can change it at the top right. Everyone in a room sees their own language.

The first time you open it, a short intro asks for your name, your game and how to connect, then helps you open or join a room. To see it again, choose **Settings → Show the intro again**.

## Play

1. Choose **Minecraft** or **Another game**. Mods and world sharing appear only for Minecraft. The rest is the same for every game.
2. One person clicks **Open a room** and sends the code. The others type it and click **Join room**.
3. Everyone clicks **I'm ready**. If Windows asks for administrator permission, choose **Yes**. If you don't see that window, click the flashing shield icon on the taskbar. You can also choose **Continue with the simple connection**.
4. The app measures the connections and ranks who should host. The room owner decides with **Pick**.
5. The chosen person opens the game and starts a LAN server inside it. In Minecraft Java: enter a world, press **Esc**, then **Open to LAN**. Nearlan finds the server in a few seconds and opens it to the room.
6. The others look at the LAN list in the game. If the server isn't there, type the address Nearlan shows. In Minecraft: **Multiplayer → Direct Connection**.

Everyone needs the same version of the game and its mods. The host's computer must stay on.

**If the server isn't found:** look at the programs Nearlan lists on your computer and click **Open to room** next to your game. If it isn't listed, enter the port number the game shows.

## Friends and invitations

Click **Add friend** next to someone in your room. Once they accept, you see each other in the friends list and can use **Invite** instead of sending a code. Both of you need Nearlan open. Removing someone removes you from their list too.

## Invite link and running in the background

- **Copy invite link** in the room copies a link you can send on Discord or WhatsApp. When a friend clicks it, Nearlan opens and asks before joining. If they don't have Nearlan, the page shows the code and the download.
- Closing the window doesn't close Nearlan. It moves next to the clock, your room stays open and invites still arrive. To close it completely, right-click its icon and choose **Quit**.
- Press **Settings** to change this, start Nearlan with Windows, choose a theme or see your group's statistics. The room owner can also choose an icon for the room.
- If Discord is open on your computer, your profile shows Nearlan, the game and the number of people in the room. The room code and your friends are not shown. To turn this off, clear **Show on my Discord profile** in **Settings**.
- Click the square next to your name to choose your Minecraft face. Type your Minecraft name and press **Find**, pick a ready-made face, or use **Choose skin file…**. The face is shown in the room and in chat. It doesn't change your skin in the game.

## Chat and files

Open **Chat** at the top of the room. The **＋** button sends a file of up to 4 GB. It goes straight from your computer to the people who download it, so stay in the room until they finish. Files are saved to your Downloads folder and never open by themselves. Be careful with programs, even from people you know.

## Live connection

Each person has a coloured dot: green is good, yellow is fair, red is poor. The sentence below the list tells you whose internet is likely causing the lag. In a room of two it can't always tell the sides apart.

If the PC running the server struggles for a while, a warning appears in the room. The person running it sees what they can do: close heavy programs, or hand over a Minecraft server started by Nearlan to someone who is ready. Everyone else only sees that the PC is struggling, not which programs are open.

## Mods for Minecraft (Java)

1. Open **Mods and worlds** on the home screen, choose the loader and version, search and add. The loader and required helper mods are installed too. Click a mod to see its pictures, its description and what is installed with it. If it needs other mods, Nearlan shows them and asks first.
2. In the room, click **Share my list with the room**. Friends use **View and sync** to see the differences and install the same mods. Nothing is installed without their approval.
3. Restart the Minecraft Launcher if it is open, and choose the **Nearlan** profile. **Start Minecraft** opens your launcher.

- The page has two looks: **Modern** (shelves, pictures, 24 categories and filters) and **Legacy** (the earlier page). Switch with the button at the top right or in Settings. In the modern look, the loader, the game version and who needs the mod are under **Filters** on the left. If a mod isn't available for your version, the search tells you which version has it.
- Mods come from [Modrinth](https://modrinth.com). For a mod that is only on CurseForge, click **Add from CurseForge**: the site opens in your browser, you download the file, and Nearlan finds it, checks the loader and Minecraft version, and asks before adding it. These mods don't sync by themselves. In a room, open **Chat** and click **Send CurseForge mods**; your friends get them all with **Download and add all** on the card. Stay in the room until they finish, and don't send mods whose authors don't allow it. Everyone in the room needs the latest version for this.
- **Maps:** choose **Maps** in the menu and pick a type. CurseForge opens in your browser; download the map and click **Add to my maps** when Nearlan finds it. When you start the server, choose **Downloaded map**. Most maps are played without mods: tick **Open without mods**, and everyone opens the game in the map's version. Modpacks, shaders and resource packs from CurseForge work the same way. For a complete modpack, install it in the CurseForge app, then click **Get my CurseForge pack** in Nearlan. To remove many mods at once, click **Select several** in your mod list and then **Remove selected**.
- If you aren't sure about the loader, stay with Fabric. Forge and NeoForge can take 1–2 minutes to install.
- If you use another launcher, choose its Minecraft folder with **Change folder**.
- Files you added yourself are not deleted. Mods run like programs, so sync only with people you trust.
- **Mod scan:** before installing a mod with fewer than 500,000 downloads, Nearlan looks inside the file for signs of malware. **Safe** means a well-known mod (not scanned). **Undetected** means nothing known was found, which is not a guarantee. If a file is suspicious, Nearlan asks you. A malicious file is deleted.
- **Mod tools** are at the bottom of **My mods**: change mod settings, look up recipes, find unused mods and see the change log. **Update mods** backs up the server's world first; if the server doesn't open, the old mods come back.
- **Modpacks:** choose a ready-made pack from Modrinth and Nearlan installs its mods, loader and settings files. If you have a settings file with the same name, it's backed up first. When you share your list, your friends get the same pack.
- **My modpacks:** make your own pack with **Create a modpack** and switch between packs with one click.
- **Shaders** and **Resource packs:** search, add and share them the same way. Shaders need the Iris mod (Oculus on Forge), which Nearlan can add for you. Then select the pack in the game's video settings.

## Shared world for Minecraft (Java)

This lets someone else open the same world when you are away.

1. In a Minecraft room, find **Shared Minecraft world**, choose your world and click **Share with the room**. Exit the world in the game first.
2. The others get the world once. After that, everyone in the room with **Keep it up to date automatically while I'm in the room** ticked receives the new version when somebody plays and exits the world.
3. Whoever will host opens that world from the Singleplayer list.

- Only one person should play the world at a time. If two people play it separately, Nearlan notices and asks which one to keep. It can't merge them.
- Everyone keeps their own items and position.
- Before a world is replaced, the old state is saved in `Nearlan-Verileri\dunyalar`. The last 3 versions are kept.
- The limit is 3 GB. If the world uses mods, sync the mods too.

## Minecraft server with one click (Java)

You don't have to open the world in the game. Nearlan can run the official Minecraft server in the background.

1. The room owner picks who runs the server. That person chooses **Let Nearlan run it** and picks a world or creates a new one.
2. The first time, read and accept the Minecraft EULA, then press **Start server**. Nearlan downloads the official server and Java and installs the room's mods. The first start can take a few minutes.
3. Press **Stop server** when you finish. The world is saved and shared with the room.

- The server uses a copy of the world, so don't open that world in singleplayer meanwhile. Your items come with you.
- If someone plays without a Minecraft account, turn off **Everyone has an official Minecraft account**.
- You can set **RAM for the server** and **Server setting** before the start. If you aren't sure, leave them as they are. The server setting decides how many chunks (16 blocks each) work and are visible: **Smooth** 5 and 8, **Balanced** 8 and 10, **Far view** 10 and 16. With **Custom** you type the numbers yourself. While the server runs, you find it under **Performance** in the server panel; it applies after a restart.
- **Keep the server running:** tick **Continue on my PC if needed**. If the host leaves, the world is saved and the server moves to one of the people who ticked it. If the host's internet or PC fails, it continues after one or two minutes from the last backup. Backups are made every 5 minutes, so the last few minutes can be lost.
- If the room owner leaves, the room continues with someone else under the same code. To end it, choose **Close for everyone**.

## World map and server panel (Java)

**Map** at the top of the room shows the world from above while the Minecraft server is open. Nobody needs a mod.

- Use **Mark a place** to add your home or mine. You choose who sees it: **Everyone** or **Only me** (up to 10 shared marks per person). Click a person or a place to see how far away it is and in which direction.
- The map updates when Minecraft saves the world, so it is a little behind. Blocks added by mods can have the wrong colour.
- Player locations appear only when Nearlan runs the server. To hide yours, clear **Show my location to the room**.
- **Server panel** appears only while the server is running, and only for the person who runs it. It shows the players and their items, server speed, backups and tools for the world. It also changes the difficulty, game mode, time and weather, kicks players and makes them operators, without typing commands.
- **Rules:** in **World settings** you choose, with one click each, whether items stay after death, one sleeping player is enough for the morning, players can hurt each other, creatures damage the world, fire spreads, phantoms come and time moves. In versions before Minecraft 1.21.9, the rule about hurting each other applies after the server restarts.
- **How the server looks in the list:** in **World settings** you choose the text Minecraft shows in its server list, its color and a picture. The picture is cropped to a square. It applies after the server restarts. The text also appears in the LAN list; the picture appears only if you add the server to your list in Minecraft.
- **Tab list (optional, off by default):** in **World settings** you can show each player's death count or health next to their name when someone presses Tab.
- **Renew the Nether or the End:** in **World settings**, under **Maintenance**, one button deletes only that dimension and Minecraft creates it again. Ores, chests and fortresses come back, and the Ender Dragon returns in the End. **Everything built there, including houses and chests, is deleted.** The world is backed up first, and players inside are moved to their bed or the spawn point.
- **If a player drops out right after joining,** the panel offers **Move to a safe place**. Their items, level and bed stay the same. In **Performance** you can pause new mobs when the server slows down (on by default) and clean up items on the ground (off by default; deleted items don't come back).
- **Mini games:** the **Games** tab has eight: Hunt, Infection, Hide and Seek, Bomb, Sumo, King of the Hill, Zombie Waves and Shrinking Zone. No mods are needed. Press **Start** and have everyone type "ready" in the in-game chat. Nobody drops items, and everyone goes back to where they were when the game ends. The arenas in the sky are removed afterwards. In Shrinking Zone everyone starts empty-handed; your items are kept in barrels and given back.
- **Supply chest:** also in the **Games** tab. It drops a chest away from the players and writes its place in the chat. If the server has mods that add loot, the chest uses their items.
- **Tonight's recap:** when the server closes, a card shows how long you played and what each player did.
- **Find your way:** click a mark, a friend or any empty spot on the map. Nearlan shows how far it is and, for far places, the shorter way through the Nether and where to build the portal. **Show in game** writes the direction and distance at the bottom of your own screen while you play on the server. With Xaero's Minimap you also get a waypoint in the chat.
- **Bosses:** if the server's mods add bosses, the panel lists them with who defeated each one. Without such mods the tab doesn't appear.
- **Ready to play?** When a mod list is shared in the room, the member list shows whose mods match. If your game has too little memory for the mods, one button raises it in the Nearlan profile of Minecraft Launcher.

## If Minecraft crashes

Nearlan reads the crash report while it's open and shows the mod that most likely caused it. **Turn this mod off** doesn't delete anything, and you can turn the mod back on in the same place. The guess can be wrong. If it still crashes, look at the new report.

For other crashes, such as a graphics driver error or not enough memory, the card lists what you can try. Where there's a button, Nearlan does it for you. Shaders and Create's fast drawing can be turned back on in **Mods**. **Ask the room** writes the reason in the chat, but doesn't send the report.

If the game ran well before you changed your mods, the card can take you back to that list. If the game lags instead of crashing, open **Mods → My mods → My game is lagging**.

## World time machine

In **Mods and worlds → World backups**, tick **Protect** next to a world. Nearlan backs it up each time you leave the game, and every 20 minutes during long sessions. To go back, leave the world in the game and press **Go back to this** next to a date. The current state is saved first.

- Nearlan must be open for automatic backups.
- The last 8 backups are kept, plus one for each of the last 14 days, up to 10 GB in total.
- If the world is shared with a room, the older state goes to everyone.

## Two connection types

- **Full local network (recommended):** installs a temporary network card and needs administrator permission. The card and the rules added by the app are removed when the room closes.
- **Simple:** needs no permission. You connect to an address starting with `127.0.0.1`, and the server doesn't appear in the game's LAN list.

Both can be used in the same room.

## Updates

When a new version is out, a bar appears on the home screen. Click **Update**. Nearlan downloads the version from GitHub, verifies it, replaces itself and reopens. Your settings, friends and worlds stay. Versions before v0.5 have to be updated by hand once.

## If something goes wrong

| Problem | What to do |
|---|---|
| You can't connect and don't know why | Press **Why can't I connect?**. Nearlan checks the steps in order and tells you what to do. It only looks and changes nothing. |
| It says your app version is different | Everyone should install the [latest version](https://github.com/soulforcode/nearlan/releases). |
| The room isn't found | Check the code. The room owner's app must be open. |
| It says the connection goes through a relay | No direct connection was possible. It works but can be slow, and files over 100 MB can't be sent. |
| Friends can't join the game server | The host should choose **Allow** when Windows asks about Java or the game. The game versions must match. |
| The virtual network can't be set up | Choose **Simple** as the connection type. |
| Your antivirus warns you | This can happen with unsigned network programs. Don't turn it off. If you aren't sure, don't use the app. |
| It still doesn't work | Choose **Settings → Report a problem**. Write what happened, look through the report and send it. Nothing is sent automatically. Known names, the room code, IP addresses and folder paths are removed from the report. |

## Your data

Settings, friends, backups and logs are in `C:\Users\<name>\Nearlan-Verileri`. To uninstall, delete the app folder. Delete `Nearlan-Verileri` too if you don't need the backups.

World backups are in `Nearlan-Verileri\zaman` and can use up to 10 GB.

## Security and privacy

- Traffic is encrypted. People in the room can reach only the ports of the open game. File sharing, remote desktop and other programs stay closed. During a measurement, two temporary ports open briefly.
- **Anyone with the code can join.** Don't post it publicly. If a stranger joins, click **Remove** and open a new room.
- Rooms meet through n0's free iroh servers, and encrypted traffic passes through them when no direct connection is possible. They see your IP address, the time and the amount of data, not the content. There is no uptime guarantee.
- People in your room and your friends can see your IP address. Friends also see when you are online and whether you are in a room, but not which room.
- Google and Cloudflare servers are asked about your connection type and see your IP address. GitHub is contacted to check for updates.
- To find your game, the list of programs with open ports is checked on the host's computer only. The room receives just the name and ports of the opened game.
- Mods come from Modrinth and the loader's own servers. Forge and NeoForge may also need files from Mojang. Sharing your list tells the room your mods and version.
- Windows keeps the firewall permissions it asked you about. You can remove them in Windows Security.
- Added game recipes don't run without your approval. Accept them only from people you trust.
- The invite page is on GitHub. The room code is in the part of the link after `#`, which browsers don't send to GitHub. Anyone who has the link can enter the room.
- So that links can open Nearlan, the `nearlan://` address is registered for your Windows user. You can turn it off in **Settings**.
- When you press **Find** to get your face, your Minecraft name is sent to Mojang. Nearlan never asks for your Minecraft account or password. People in your room receive the face.
- Group statistics stay on your computer and aren't sent to anyone.

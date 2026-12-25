# Pedro Smooth

**Pedro Kicks Back**, the 2012 Boys' Life game, without the lag.

<img src="docs/images/hero.svg" width="720" alt="Animation: the same icon crosses the screen twice. The top one stutters at about 10 frames a second. The bottom one glides at about 60.">

### [⬇ Download for Chrome, Edge and Brave](https://github.com/vviseguy/pedro-smooth/releases/latest/download/pedro-smooth.zip)

The game runs faster on [scoutlife.org](https://scoutlife.org/games/online-games/30016/pedro-kicks-back/) and looks and plays exactly the
same. The speeds above are from one laptop; yours will differ. You need a
computer: Windows, Mac, Linux or Chromebook. Using
[Firefox or Safari](#install-in-firefox-or-safari)?

## Install in Chrome, Edge or Brave

1. Download [pedro-smooth.zip](https://github.com/vviseguy/pedro-smooth/releases/latest/download/pedro-smooth.zip).
2. Unzip it. On Windows, right-click it and choose **Extract All**. On a Mac,
   double-click it.
3. Move the unzipped folder somewhere it can stay, such as Documents.

   > **Important:** if you move or delete this folder later, the extension stops working.

4. In the address bar, type `chrome://extensions` and press Enter.
   In Edge, type `edge://extensions`.
5. Turn on **Developer mode**.

   <img src="docs/images/install-1-developer-mode.png" width="560" alt="The extensions page. The Developer mode switch at the top right is highlighted.">

6. Click **Load unpacked** and choose the folder that contains `manifest.json`.

   <img src="docs/images/install-2-load-unpacked.png" width="560" alt="The extensions page with Developer mode on. The Load unpacked button is highlighted.">

7. **[Play the game!](https://scoutlife.org/games/online-games/30016/pedro-kicks-back/)** If it was already open, refresh the page.

## Install in Firefox or Safari

These use a small free helper add-on that runs scripts.

1. Install the helper:
   [Violentmonkey](https://addons.mozilla.org/firefox/addon/violentmonkey/) for
   Firefox, or [Userscripts](https://github.com/quoid/userscripts#installation)
   for Safari. For Safari, follow its steps to switch it on and allow it on
   scoutlife.org.
2. Open [**pedro-smooth.user.js**](https://github.com/vviseguy/pedro-smooth/releases/latest/download/pedro-smooth.user.js)
   and let the helper install it. If the file just downloads, add it from the
   helper's own menu.
3. [Play the game.](https://scoutlife.org/games/online-games/30016/pedro-kicks-back/)

## Too Much Pedro

Press **Shift+T** on the game page. The page reloads with a wildly overdone blimp
crash. Press it again to go back. Switch before you start a level: reloading
restarts it.

<details>
<summary><strong>Troubleshooting</strong></summary>

- **It is still slow.** If the computer has two graphics chips, Chrome may be using the slow one. In
  Windows: Settings > System > Display > Graphics, choose Chrome, set it to
  **High performance**, then restart Chrome.
- **Nothing changed.** Refresh the game page, and check that Pedro Smooth is
  switched on in the extensions page.
- **Chrome warns about developer mode extensions.** That is normal for
  extensions you add by hand. You can close the message.
- **Anything else?** [Open an issue](https://github.com/vviseguy/pedro-smooth/issues).

</details>

<details>
<summary><strong>How it works</strong></summary>

The game is a Flash file, run by an emulator (Ruffle). As the page loads that
file, the add-on edits it in memory:

- **Collisions.** Every check built a search tree with hundreds of empty boxes.
  The empty ones are no longer made.
- **Text.** Any text that had ever faded was redrawn, unchanged, every frame.
  Now it is redrawn only when something changes.
- **Glowing sparks.** Each one was drawn in its own slow pass. Neighbours are now
  drawn together, in the same order.

It also reuses the emulator's scratch images instead of letting it make new ones.

It asks for no permissions, runs only on the game's page, and contains no part of
the game. If the game file ever changes, it steps aside and the original plays.

"Exactly the same" was checked by comparing 2,939 frames of level 1 against the
original: none differed. Later levels were not compared.

</details>

## License

MIT

---

<sub>A fan project. Not affiliated with Scout Life, Scouting America or Hamumu
Software.</sub>

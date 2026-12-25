# Pedro Smooth

**Pedro Kicks Back**, the 2012 Boys' Life game, without the lag.

This small browser add-on makes the game run faster on
[scoutlife.org](https://scoutlife.org/games/online-games/30016/pedro-kicks-back/).
It looks and plays exactly the same.

You need a computer: Windows, Mac, Linux or Chromebook.

## Install in Chrome, Edge or Brave

1. Download [**pedro-smooth.zip**](https://github.com/vviseguy/pedro-smooth/releases/latest/download/pedro-smooth.zip)
   and unzip it somewhere it can stay.
2. Go to `chrome://extensions` (`edge://extensions` in Edge) and turn on
   **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.
4. [Play the game.](https://scoutlife.org/games/online-games/30016/pedro-kicks-back/)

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

## Still slow?

If the computer has two graphics chips, Chrome may be using the slow one. In
Windows: Settings > System > Display > Graphics, choose Chrome, set it to
**High performance**, then restart Chrome.

## How it works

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

## License

MIT

---

<sub>A fan project. Not affiliated with Scout Life, Scouting America or Hamumu
Software.</sub>

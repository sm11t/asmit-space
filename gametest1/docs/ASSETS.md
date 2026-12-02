# Vault Tumblers: art and sound slots

This is the list of everything the game shows and plays, for the people making
the real art and sound. The game runs today on placeholder SVGs and synthesised
sounds. You replace them one slot at a time. No code changes.

## How a slot works

- Every piece of art or sound is a **slot**. A slot has an id, like `symbol.H1`.
- All slots are listed in `play/assets/manifest.json`.
- Each slot points at one file inside `play/assets/`.
- The game asks for art by slot id. It never uses a file name.
- So: put your file in `play/assets/img/` (or `play/assets/audio/`), and set the
  slot's `"file"` to its path. That is the whole job.

A slot with `"file": null` is optional. The game draws something plain in its
place (or plays a synthesised sound) until you supply a file.

### Dropping in a finished asset

1. Export the file. Use lower-case names with dashes: `symbol-h1.png`.
2. Copy it into `play/assets/img/` (art) or `play/assets/audio/` (sound).
   The `audio` folder does not exist yet. Create it for the first sound.
3. Open `play/assets/manifest.json`. Find the slot by its `"id"`.
4. Set `"file"` to the new path, for example `"img/symbol-h1.png"`.
   If you kept the old file name and type, there is nothing to edit.
5. For a sprite sheet, also set `"frames"`, `"columns"` and `"fps"` (see below).
6. Serve the repo (`python3 -m http.server 8787` from the repo root) and open
   `http://localhost:8787/gametest1/play/index.html`. Look at it in a wide
   window and in a tall, phone-shaped one.
7. Open the browser console. A wrong path shows up there as a 404.

Rules that keep the game approvable on Stake Engine:

- Every file lives inside `play/assets/`. Nothing is loaded from another site.
- No fonts, no trackers, no links to anything outside the folder.
- Keep files small. PNG or WebP for renders, SVG for flat art, MP3 or WAV for sound.

### Sizes

The game is laid out on a 1280 x 720 stage and scaled to the window. The **size**
column below is the pixel size to deliver raster art at. It is about twice the
size the art has on the stage, so it stays sharp on large and high-density
screens. Keep the proportions exactly. SVG art can be any size with the same
proportions.

## Art slots

### Backgrounds and the vault door

| Slot id | What it is | Size (px) | Format | How it is used |
|---|---|---|---|---|
| `bg.landscape` | Backdrop for wide windows | 1920 x 1080 | SVG, PNG, WebP | Fills the whole window behind everything. Scaled to cover, so the edges can be cropped. Keep the centre calm: the door sits on it. Still. |
| `bg.portrait` | Backdrop for tall windows | 1080 x 1920 | SVG, PNG, WebP | Same, for phones held upright. |
| `frame.vault` | The vault door frame around the reels | 1120 x 1120 | SVG, PNG, WebP | Drawn on top of the reels. Must have a **transparent window** for the reels and a dark plate for the message text. Layout below. Still. |
| `reel.backing` | The back of one reel column | 288 x 864 | SVG, PNG, WebP | Sits behind the symbols. Used three times, once per column. Stretched to the column. Still. |
| `logo` | Game logo on its plate | 1200 x 480 | SVG, PNG, WebP | Top left in wide windows, top centre in tall ones. Still. |

**Frame layout.** Think of the frame as a 560 x 560 grid (double every number
for the 1120 px file).

- Reel window, fully transparent: x 54 to 506, y 44 to 476. That is 452 x 432.
- Inside it are three columns, each 144 wide, with a 10 gap between columns.
  Each column shows three symbols, each in a 144 x 144 cell.
- Message plate, dark and plain: x 70 to 490, y 492 to 542. Code writes text on it.
- Line number badges sit on the left border, at x 10 to 44. Keep that strip free of detail.
- The frame's inner edge may cast a shadow onto the reels. That looks good.

### Symbols

One still image per symbol. Two optional extras per symbol.

| Slot id | Symbol | Size (px) | Format | How it is used |
|---|---|---|---|---|
| `symbol.W` | Master Key (wild) | 384 x 384 | SVG, PNG, WebP | Still image in a reel cell. Also shown on the Master Key panel and in the rules. |
| `symbol.H1` | Diamond | 384 x 384 | same | Still image in a reel cell and in the rules. |
| `symbol.H2` | Gold Bar | 384 x 384 | same | same |
| `symbol.H3` | Ruby | 384 x 384 | same | same |
| `symbol.H4` | Emerald | 384 x 384 | same | same |
| `symbol.L1` | Crown Coin | 384 x 384 | same | same |
| `symbol.L2` | Pocket Watch | 384 x 384 | same | same |
| `symbol.L3` | Signet Ring | 384 x 384 | same | same |
| `symbol.L4` | Padlock | 384 x 384 | same | same |
| `symbol.<id>.win` | Win animation for that symbol (optional) | 384 x 384 per frame | PNG or WebP sprite sheet | Loops on a symbol while its line is shown as a win. Without it the still image pulses. |
| `symbol.<id>.blur` | Motion-blurred still (optional) | 384 x 384 | PNG or WebP | Shown in place of the still while the reel moves fast. Without it the still is used. |

How code animates a symbol:

- Reels scroll the symbols straight down. Code moves the image. No frames needed.
- A winning symbol gets a green box behind it and pulses to 110% size.
  Symbols that are not part of the win are dimmed.
- On a Master Key unlock, each symbol on the reel flips around its vertical
  axis and comes back as the Master Key.

Rules for symbol images:

- Square, transparent background.
- The image is drawn 126 px wide inside the 144 px cell.
- Keep the object inside the middle 90% of the image. Leave the outer 5% on
  every side empty, so glows and soft shadows are not cut off.
- Each symbol must be recognisable at 40 px. Check it at that size. Shape and
  colour should both differ from every other symbol. The three gems are the
  risk: keep the diamond pale blue, the ruby red and six-sided, the emerald
  green and tall.
- The Master Key is the most important symbol. Make it the brightest.
- No text baked into a symbol.

### The dial

The dial is three separate layers because code rotates only one of them.

| Slot id | What it is | Size (px) | Format | How it is used |
|---|---|---|---|---|
| `dial.bezel` | Fixed outer ring | 600 x 600 | SVG, PNG, WebP | Does not move. Round, centred, transparent outside the ring. |
| `dial.face` | The rotating face and knob | 520 x 520 | SVG, PNG, WebP | **Code rotates this about its exact centre.** It spins clockwise, slows and stops. Sits inside the bezel. |
| `dial.pointer` | Fixed pointer at the top | 96 x 120 | SVG, PNG, WebP | Does not rotate. Tip points down and touches the face. Code flicks it a few degrees as each stop passes. |

Rules for the dial face:

- Perfectly centred in a square image. If it is off-centre it will wobble.
- Deliver it **without numbers**. Code draws the stops (x1, x2, ...) and the
  dividers between them on the outer ring, because the stop values belong to
  the math and can change.
- Outer ring, from 62% to 100% of the radius: dark and plain, so light numbers
  read on it. The knob goes inside 62%.
- Lighting on the face turns with it. So keep the face evenly lit. Put the
  strong highlights and shadows on the bezel, which stays still.
- If you must bake numbers into the face, add `"drawStops": false` to the
  `dial.face` slot. Then the numbers must match the dial order in
  `play/js/engine.js` (`DIAL`), clockwise from the top, evenly spaced. Expect
  to redo it if the math changes.

### Master Key panel and unlock

| Slot id | What it is | Size (px) | Format | How it is used |
|---|---|---|---|---|
| `fx.key` | The key used in the unlock | 320 x 800 | SVG, PNG, WebP | Upright, bow at the top, bit at the bottom, transparent background. Code drops it over the reel, turns it 90 degrees about its centre, then fades it out. |
| `fx.key.turn` | Rendered key turn (optional) | 320 x 800 per frame | PNG or WebP sprite sheet | If present, it is played once in place of the code-driven turn. Code only fades it in and out. |
| `mode.switch.off` | Master Key switch, off | 264 x 128 | SVG, PNG, WebP | The switch on the Master Key panel. Swapped for the "on" art when pressed. |
| `mode.switch.on` | Master Key switch, on | 264 x 128 | SVG, PNG, WebP | same |
| `mode.plate` | Backing of the Master Key panel (optional) | 600 x 500 | PNG or WebP | Stretched to the panel. Without it code draws a plain plate. |

### HUD buttons

All buttons are square images with the round button filling the square.
Code writes nothing on them, except the rounds left on the autoplay button.

| Slot id | What it is | Size (px) | Format | How it is used |
|---|---|---|---|---|
| `hud.spin.idle` | Spin, ready | 320 x 320 | SVG, PNG, WebP | The large round button. |
| `hud.spin.pressed` | Spin, held down | 320 x 320 | same | Shown while the button is pressed. |
| `hud.spin.disabled` | Spin, not available | 320 x 320 | same | Shown when a press would do nothing. |
| `hud.spin.stop` | Stop | 320 x 320 | same | Shown while a round plays. Pressing it shows the result at once. |
| `hud.spin.play` | Play | 320 x 320 | same | Shown in replay mode in place of Spin. |
| `hud.menu.idle` | Menu | 200 x 200 | same | Opens the rules and settings. |
| `hud.menu.pressed` | Menu, held down (optional) | 200 x 200 | same | Without it the idle art is darkened. |
| `hud.sound.on` | Sound is on | 200 x 200 | same | Toggles with the next one. |
| `hud.sound.off` | Sound is off | 200 x 200 | same | |
| `hud.turbo.off` | Turbo is off | 200 x 200 | same | Toggles with the next one. |
| `hud.turbo.on` | Turbo is on | 200 x 200 | same | |
| `hud.autoplay.idle` | Autoplay, not running | 200 x 200 | same | |
| `hud.autoplay.active` | Autoplay, running | 200 x 200 | same | Code writes the rounds left in the middle. Keep the middle dark and plain. |
| `hud.betMinus.idle` | Lower the bet | 200 x 200 | same | |
| `hud.betMinus.disabled` | Lower the bet, at the lowest (optional) | 200 x 200 | same | Without it the idle art is dimmed. |
| `hud.betPlus.idle` | Raise the bet | 200 x 200 | same | |
| `hud.betPlus.disabled` | Raise the bet, at the highest (optional) | 200 x 200 | same | Without it the idle art is dimmed. |
| `hud.plate` | Backing of the balance, bet and win readouts (optional) | 440 x 144 | PNG or WebP | Stretched to each readout, which differ in width. Keep the corners simple. Without it code draws a plain plate. |

All buttons shrink slightly when pressed. Code does that.

### Win banners and line markers

| Slot id | What it is | Size (px) | Format | How it is used |
|---|---|---|---|---|
| `banner.big` | Banner for a big win | 1800 x 640 | SVG, PNG, WebP | Pops up over the reels. Code writes the title ("Big Win") and counts the amount up on it. |
| `banner.mega` | Banner for a larger win | 1800 x 640 | same | Title "Mega Win". |
| `banner.top` | Banner for the largest wins | 1800 x 640 | same | Title "Vault Cracked". |
| `line.marker` | Line number badge | 96 x 96 | same | Five of them on the left edge of the door. Code writes the line number. |
| `line.marker.active` | Line number badge, lit | 96 x 96 | same | Shown while that line is displayed as a win. |

- On a banner, keep the middle 70% of the width clear for two lines of text.
- If the title is part of your banner art, add `"label": false` to that slot.
  Code then writes only the amount.
- The line drawn across a winning line is made by code. It is not a slot.

## Sprite sheets

A sprite sheet is one image holding every frame of an animation.

- All frames are the same size and are packed with no gaps and no padding.
- Frames run left to right, then top to bottom.
- In the manifest set:
  - `"frames"`: how many frames there are
  - `"columns"`: how many frames are in one row
  - `"fps"`: frames per second
- Example: 24 frames in a 6 x 4 grid at 24 fps is one second.
  `"frames": 24, "columns": 6, "fps": 24`
- Symbol win sheets loop. Make the last frame lead back into the first.
- The first frame should match the still image, so there is no jump.
- Keep a sheet under 4096 px on its longest side.

## Blender renders

The symbols, the key and the dial must look like one set.

**Camera**

- One camera for all nine symbols. Do not move it between symbols.
- Orthographic, or a long lens (85 mm or more), so nothing looks stretched.
- Straight on, or tilted down by at most 15 degrees. Use the same tilt for all.
- The dial face and bezel are rendered straight on, orthographic, with no tilt.
  They have to be true circles.

**Lighting**

- One light rig for every symbol. Save it and reuse it.
- Key light from the upper left. Soft fill from the right. A rim light from behind.
- The same HDRI and the same strength for every render.
- No ground plane and no baked ground shadow. Code draws its own.

**Output**

- Transparent background (Film > Transparent). PNG with alpha, 8-bit, sRGB.
- Square frame. Render at 768 x 768 and scale down to 384 x 384.
- Fit the object inside the middle 90% of the frame. See the symbol rules above.
- Colour management: Standard view, not Filmic, so colours match the UI palette.

**Palette**

- Night navy: `#0b1020`. Brass and gold: `#c9a24b`. Steel greys. Emerald `#1fbf7a` for wins.
- Symbols sit on dark navy reels. Check every render on that colour.

**Optional: win animation for a symbol**

- A short loop, 1 second, 24 frames. A turntable spin or a glint works well.
- Same camera and lights as the still. Frame 1 matches the still.
- Pack it as a sprite sheet (see above) and fill the `symbol.<id>.win` slot.

**Optional: motion blur for a symbol**

- The same still with vertical blur only, about 20% of the image height.
- Fill the `symbol.<id>.blur` slot. It is shown while the reel moves fast.

**The dial, as separate layers**

- Render three files from the same straight-on camera: bezel, face, pointer.
- Bezel: everything that stays still. Hide the face and pointer when you render it.
- Face: everything that turns, the knob included. Centre it exactly on the
  world origin and on the frame centre. No numbers. Even lighting.
- Pointer: only the pointer, tip down.
- Check the face by rotating the image 90 degrees in an image viewer. It should
  still look right, and stay in the same place.

**The key**

- Upright. Bow at the top, bit at the bottom. Transparent background.
- For a rendered turn, animate it turning 90 degrees and pack the frames as the
  `fx.key.turn` sprite sheet.

## Sound slots

Every sound has a synthesised placeholder. A slot with a file plays the file.
Use MP3 or WAV. Mono is fine for short sounds. Leave no silence at the start.

| Slot id | What it is | Length | How it is used |
|---|---|---|---|
| `audio.ambience` | Quiet vault room tone | 10 to 30 s loop | Loops under everything, very low. Must loop without a click. |
| `audio.reelSpin` | Tumblers turning | 1 to 2 s loop | Loops while any reel spins. Must loop without a click. |
| `audio.reelStop` | A tumbler dropping into place | under 0.3 s | Played once as each reel stops, three times a round. |
| `audio.dialTick` | One click of the dial | under 0.05 s | Played every time a stop passes the pointer. Very fast at full speed, so keep it tiny. |
| `audio.dialStop` | The dial settling | under 0.6 s | Played once when the dial stops. |
| `audio.keyTurn` | Key going in and turning | about 0.7 s | Played once at the start of the Master Key unlock. |
| `audio.symbolFlip` | A symbol turning into a Master Key | under 0.3 s | Played three times in quick succession. |
| `audio.lineWin` | A winning line lighting up | under 0.5 s | Played once per winning line. |
| `audio.countTick` | Tick of the win counting up | under 0.05 s | Played rapidly while the win counts up. |
| `audio.winSmall` | Stinger for a small win | about 0.5 s | Win above the bet, under 5x the round's cost. |
| `audio.winMedium` | Stinger for a medium win | about 1 s | Win from 5x the round's cost. |
| `audio.winBig` | Stinger for a banner win | 2 to 3 s | Win from 15x the round's cost. Plays with the banner. |
| `audio.buttonClick` | Any button press | under 0.1 s | |
| `audio.error` | A problem dialog opening | under 0.5 s | |

- Each sound slot has a `"volume"` from 0 to 1. Adjust it there, not in the file.
- Wins no larger than the round's cost play no stinger. That is deliberate.
- The win tiers and timings live in `play/js/config.js`.

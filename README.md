# ループ工房 — Loop Koubou

A browser step sequencer with 16 steps, ten synthesized tracks, and a live waveform. The app runs entirely in the browser. See [DESIGN.md](DESIGN.md) for the v1 specification.

## Run and build

Use Node.js 20.19+ or 22.12+.

```sh
npm ci
npm run dev
npm run build
npm run preview
```

The build type-checks the source and writes the production site to `docs/`.

## Deploy to GitHub Pages

Build the app, include the generated `docs/` files in the deployed branch, and select that branch and the `/docs` folder in the repository’s **Settings → Pages → Build and deployment**. The built assets use relative URLs, so the site works below a repository subpath.

## How to play

1. Press **再生 / Play** to hear **First Loop**, or use **Space** when focus is outside a keyboard-operated control. Playback loops after step 16. Change the tempo from 80 to 160 BPM and use **Swing** to delay alternating sixteenths.
2. Tap a drum cell to turn it on or off. Bass, lead, pluck, pad, and liquid-metal marimba each have three pitch rows, with the highest pitch on top. The **Scale** selector changes the notes displayed in those rows. Choose C major pentatonic (メジャーペンタ), C minor pentatonic (マイナーペンタ), or C chromatic (クロマチック). Tap another pitch in the same column to replace a note, or tap the lit cell again to remove it. Pluck plays a short arpeggio and pad plays a chord from the selected pitch.
3. On a phone, swipe the grid horizontally to reach later steps. The track labels stay visible while the grid scrolls.
4. Choose **First Loop**, **Night Drive**, **Kawaii Pop**, **Minimal Techno**, or **星煎餅ブレイク** from **Preset**. **Randomise** builds a new pattern with kicks on beat starts and notes in the selected scale. 真空ドラム layers filtered noise over a falling sine wave, and 液体金属マリンバ uses FM with a slow pitch wobble. **Clear** removes all notes. Both keep the current tempo, swing, and scale.
5. Choose one of the eight slots, enter a name, then press **Save**. Saving to an occupied slot replaces that slot. Press **Load** to restore its notes, tempo, swing, and scale. Slots persist across reloads in the same browser and site origin. Existing eight-track saves open with both new tracks empty.

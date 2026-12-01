# ループ工房 — Loop Koubou

A browser step-sequencer / loop machine. Anyone can make a catchy loop in
30 seconds, no musical knowledge needed. GitHub Pages, mobile-first.

## Core
- 16-step × 8-track grid. Tracks (all WebAudio-synthesised, no samples):
  kick, snare/clap, closed hat, open hat, bass (saw, follows scale),
  lead (square), pluck (triangle arpeggio voice), pad/chord stab.
- Play/stop, BPM slider 80–160 (default 120), swing control, playhead highlight.
- Scale selector (C major pentatonic default, minor pentatonic, chromatic for
  bass/lead pitch rows): melodic tracks have per-step pitch chosen from the
  scale by tapping a step repeatedly or a small pitch strip — keep it SIMPLE:
  each melodic track is 3 pitch rows (high/mid/low) inside the grid area.
  If that complicates the grid, use: melodic track steps cycle pitch on
  long-press/right-click, short tap toggles on/off. Document the choice in README.
- Preset patterns (at least 4): "First Loop" (friendly starter), "Night Drive",
  "Kawaii Pop", "Minimal Techno" — musically sensible, in-scale.
- Randomise button (musically constrained: kick on beats, in-scale notes),
  Clear button.
- Save/load up to 8 user patterns in localStorage, named slots.
- Visualiser: simple analyser waveform or per-track level meters.
- Keyboard: space = play/stop.
- Nice dark neon UI, Japanese labels with small English subtitles.

## Tech (common to all works in this batch)
- Vite + vanilla TypeScript, build output to `docs/`, ALL paths relative
  (Pages subpath must work), visible boot-error overlay, no runtime network
  calls, responsive at 390px, README (run/build/deploy/how to play).
- Codex: do NOT commit or push. Run `npm run build` until clean.
- Optional: generate ONE og/hero image with imagegen (abstract neon loops,
  no people). If imagegen fails, report exact error and continue without it.

## Acceptance
- [ ] Build passes; grid plays in sync (lookahead scheduling, not setInterval-only)
- [ ] All 8 tracks audible and distinct; presets load and sound musical
- [ ] Pattern save/load persists across reload
- [ ] Works with touch at 390px width

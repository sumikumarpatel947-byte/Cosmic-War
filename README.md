# Stick Heroes: Cosmic War

A fast 2D side-scrolling arena brawler built with **Phaser 3**, **TypeScript**, and **Vite**. Fight through 7 themed multi-tier arenas with raised decks, stepped ledges, bridges, open gap pits, crushing gates, breakable barricades, explosive barrels, med-bays, bounce pads, and an elevated/recessed exit lift.

## Play

```bash
npm install
npm run dev
```

Open the printed local URL (default `http://localhost:5173/`).

## Controls

| Action | Keys |
| --- | --- |
| Move | `A` / `D` |
| Jump | `W` or `Space` |
| Strike | `J` |
| Power | `K` |
| Dash | `L` |

On-screen touch/click controls are also available.

## Build

```bash
npm run build       # tsc && vite build -> dist/
npm run verify:build
npm run preview
```

The production build in `dist/` is fully static (`index.html` + `assets/`) with no external URLs, fonts, or network calls. `stick-heroes-cosmic-war.zip` contains the deployable build with `index.html` at the archive root.

## Features

- 7 thematic arenas, 6 enemy archetypes, and a 3-phase mini-boss every 3 levels.
- Difficulty presets: Casual, Standard, Veteran.
- Five powers: Web-Striker, Frost, Mech, Storm, and Sovereign — all temporarily free (`TEMP-FREE-WEAPONS`).
- Multi-tier terrain with ledge-aware AI, bridge/gap traversal, pit-fall safety respawn, and rim-safe coin drops.
- Environmental hazards: timed spike strips, acid pools, overhead crusher gates, moving platforms, bounce pads.
- Destructible barricades and chain-reacting explosive barrels.
- CrazyGames-ready hooks (`triggerMidgameAd`, `triggerRewardedAd`) and `shcw-save-v1` persistence.

## Project layout

```
index.html            entry page + HUD
src/main.ts           game bootstrap
src/scenes/           PlayScene, title/UI scenes
src/game/             player, enemies, waves, themes/level plans, powers, textures, audio
src/platform/         CrazyGames stub hooks
scripts/verify-build.mjs  build guardrails check
dist/                 production build output
```

# EMBERLIGHT

A pixel-art **card-driven tower defense roguelike** built with TypeScript + Phaser 3 (480×270 base resolution, integer scaling, Sweetie-16 palette). Supports both `en-US` and `zh-CN` locales.

## Core Gameplay & Features

- **4 Distinct Watchers**: Lanternsmith (tower upgrades & elemental synergies), Stormcaller (charge & chain lightning spells), Mistwhisperer (path traps & sigil detonation), and Ironwarden (barricade blocking, shield counterattacks & line-piercing).
- **4-Act Expedition & True Ending**: 11-tier × 7-column non-crossing procedural route map (Acts 1–3) + Act 4 "Heart of Ember" final boss encounter with a 6-part true ending sequence; includes normal battles, elites, bosses, shops, campfires, treasure chests, and 24 branching events.
- **Deep Build Variety**: 110 upgradable cards, 12 tower types, 9 path structures (traps & barricades), 48 relics, 12 elixirs, 31 mist beasts (with 14 enemy abilities and multi-phase bosses), 20 Ascension levels, Daily Mist Tide, Custom Mode, 40 achievements, and a full compendium.
- **Dual-Track Asset Pipeline**: Runs out of the box with zero external art/audio dependencies (procedural pixel placeholders and WebAudio synthesizer), and automatically hot-swaps compliant PNG/OGG assets when placed in `public/assets/`.
- **100% Deterministic Simulation & Checkpoint Protection**: Pure logic in `src/core` with zero DOM/Phaser dependencies, automatic pre-wave checkpoints, and dual-checksum save files to prevent corruption.

## Controls & Shortcuts

| Shortcut | Action |
|---|---|
| `1` – `9` | Select / play corresponding card in hand |
| `Q` / `W` / `E` | Use elixir slot 1–3 |
| `Space` | Start next enemy wave |
| `F` | Toggle battle speed (`1x` / `2x`) |
| `P` / `Esc` | Cancel targeting / open pause menu |
| `U` | Upgrade selected tower |
| `S` | Sell selected tower (confirm within 1.5s) |
| `Tab` | Open deck viewer (draw / discard / exhaust piles) |
| Right Click | Cancel current card or elixir targeting |

## Development & Verification

```bash
npm install                       # Install dependencies
npm run dev                       # Start local dev server (visit /?debug=1 for debug bridge)
npm run check                     # Full gate: typecheck + eslint + vitest + vite build
npm run test:e2e                  # Run all Playwright end-to-end tests
npm run pacing                    # Run headless bot & regenerate docs/PACING.md
npm run build && npm run preview  # Production build & local preview
```

## Project Structure

```text
src/
  core/        # Pure TypeScript simulation & state machines (zero Phaser / DOM / Math.random dependencies)
    config/    # Zod schema validation & cross-table reference checks
    sim/       # Deterministic battle simulation (map, waves, 14 enemy abilities, towers, structures, 40 card effects, hooks, checkpoints)
    waves/     # Procedural wave generator
    run/       # Route map generator & RunManager expedition state machine
    meta/      # Meta progression, mastery, unlock pools, 40 achievements, compendium, daily seeds
    save/      # ProfileV2 checksums, dual backups, v1->v2 migration, data sanitization
    flow/      # GameFlow global page state machine
    bot/       # Headless strategy bot & 30-hour pacing estimator
  data/        # 18 data-driven JSON config tables
  locales/     # en-US and zh-CN localization tables
  render/      # Phaser 3 pixel renderer, WebAudio synth, UI components, 15 scenes & FX director
docs/
  SPEC.md      # Architecture & rules specification
  CONTENT.md   # Full numerical & content tables
  ASSETS.md    # Art & audio replacement specification
  PACING.md    # Headless bot balance & 30-hour pacing report
  BALANCE_LOG.md # Balance tuning log
```

## Art & Audio Replacement

See [docs/ASSETS.md](docs/ASSETS.md). Place sprite sheets matching the frame dimensions and naming conventions into `public/assets/sprites/` or audio files into `public/assets/audio/`, then restart `npm run dev` or rebuild.

## Data Tuning

All numerical parameters live in `src/data/*.json` (automatically validated via `zod` schemas and cross-table checks). After tuning, run `npm run pacing` and `npm run check` to verify archetype win rates and pacing curves.

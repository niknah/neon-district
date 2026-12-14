# NEON DISTRICT — Midnight Circuit

A top-down, neon-soaked street-racing game that runs entirely in the browser. No build step, no external runtime dependencies — just open it and drive.

![style](https://img.shields.io/badge/style-synthwave-5ff5ff) ![tech](https://img.shields.io/badge/tech-Canvas%202D-0b1d27) ![deps](https://img.shields.io/badge/dependencies-none-64e9a5)

## Play it

[Play now](https://niknah.github.io/neon-district/)


## Run it

```bash
cd /mnt/i/tmp/gta
python3 -m http.server 8000
```

Then open **http://localhost:8000**.

> It must be served over HTTP (not opened as `file://`) so the self-hosted fonts and scripts load correctly.

## The race

- 3 laps through the San Verona district at 02:14 AM, in the rain.
- 3 AI rivals with distinct personalities, traffic, checkpoints and a live minimap.
- Nitro, drifting, collisions, damage effects, camera shake, skid marks, spray and rain.
- Chase or north-up camera, best-lap persistence, pause / restart / garage flow.
- Responsive HUD and on-screen controls for touch devices (portrait phones prompt for landscape).

## Controls

| Action | Keyboard |
| --- | --- |
| Throttle | `W` / `↑` |
| Brake / reverse | `S` / `↓` |
| Steer | `A` `D` / `←` `→` |
| Handbrake / drift | `Space` |
| Nitro | `Shift` |
| Camera | `C` |
| Pause | `Esc` / `P` |
| Restart | `R` (while paused / finished) |
| Mute | `M` |

On touch devices: left joystick steers, right pedals handle brake, drift, gas and nitro.

## Project layout

```
index.html            # menu, HUD, overlays
css/style.css         # UI, responsive layout, self-hosted fonts
js/core.js            # math, PRNG, storage, car data, synthesized audio
js/world.js           # procedural city, route, checkpoints, collision index
js/entities.js        # car physics, AI drivers, traffic, particles
js/renderer.js        # base renderer + city ground/roads/route
js/render-city.js     # buildings, signs, props, pedestrians
js/render-cars.js     # vehicle art and menu previews
js/render-hud.js      # rain, gauge, minimap, guidance
js/game.js            # state machine, input, race logic, results
assets/fonts/         # Barlow + Rajdhani woff2
assets/favicon.svg
```

Everything is vanilla HTML/CSS/JS with the Canvas 2D API. Audio is synthesized with the Web Audio API — there are no audio files.

Vibe coded with DeepSeek v4.1 flash free + opencode.

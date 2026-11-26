# Kestrel Run — Valley Circuit

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/ydhikaaa/best-flight-game-20261126-0057/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/ydhikaaa/best-flight-game-20261126-0057/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

An original canvas flight game built for the make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261126-0057).

Take off from Kestrel Field in the K-1 Kestrel, thread all eight sky rings over
the valley — river, coast, town and fields — then bring her home and land on
the strip. Throttle and turn discipline matter: she stalls, fuel burns, and a
hard arrival bends the airframe.

## Play

Open `game/index.html` from any static file server in a desktop browser. The
game loads nothing from the network; every asset is a file under `game/` and
every sound is synthesised live with WebAudio.

| Key | Control |
| --- | --- |
| W / S | Throttle up / down |
| Arrow Up / Down | Pitch (climb / descend) |
| Arrow Left / Right | Bank and turn |
| A / D | Rudder |
| F | Flaps (slower stall, more drag — for landing) |
| P | Pause |
| M | Mute |
| R | Restart the sortie |
| Enter / click | Start, confirm |
| Mouse (hold) | Steer toward the pointer |

## Layout

- `game/` — the game itself: `index.html` plus ES modules under `game/src/`
  (flight model, world, renderer, instruments, sound, input), one job each.
- `screenshots/` — renders of the game taken in a browser; the first is the cover.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

## Run the hand-in locally

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see `LICENSE`.

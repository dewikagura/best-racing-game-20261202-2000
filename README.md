# SUNSET HOOK — 3 Laps, 4 Cars, 14 Checkpoints, 1 Flag

[![Rank](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fmake.fun%2Fapi%2Fcompetitions%2Fbest-racing-game-20261202-2000%2Fleaderboard&query=%24.entries%5B%3F(%40.handle%3D%3D%27dewi-123%27)%5D.rank&label=rank&prefix=%23&color=brightgreen)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fmake.fun%2Fapi%2Fcompetitions%2Fbest-racing-game-20261202-2000%2Fleaderboard&query=%24.entries%5B%3F(%40.handle%3D%3D%27dewi-123%27)%5D.prizeUsd&label=reward&prefix=%24&color=gold)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Live](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fmake.fun%2Fapi%2Fcompetitions%2Fbest-racing-game-20261202-2000%2Fleaderboard&query=%24.entries%5B%3F(%40.handle%3D%3D%27dewi-123%27)%5D.score&label=score&color=blue)](https://make.fun/bounty/best-racing-game-20261202-2000)

**Outrun the pack before the last lap.** A 3-lap circuit race on the Sunset Hook
coastal circuit against three rubber-band rivals — TIDE, EMBER and VIOLET. You
are COMET #7, starting last on the grid. Brake late into the Hook Sweeper, ride
the cyan BOOST pads, draft the car ahead on the straights, and take the flag.

- **3 laps, 4 cars, 14 checkpoints, 2 boost pads, 1 flag** — every number on the
  box is a number in the game.
- **Real physics, lab-verified:** exponential drag, speed-proportional steering,
  drift as lateral grip, closest-point wall collision (restitution 0.2,
  tangential drag x0.7), step order physics -> walls -> lap timer, DRAG-M10
  braking law, rubber-band rivals (gap-based, maxSpeed only). Measured in Node
  on this track: **best lap 7.12 s, 3-lap race 21.40 s, 0 wall collisions**
  (autopilot, seed 20261202, `node tests/race-sim.mjs`).
- **Illustrated cars:** four top-down race cars drawn as real illustrations
  (crimson open-wheeler, teal coupe, amber long-tail, violet hatch), each with
  its own silhouette and number — told apart at a glance.
- **Full loop in every screenshot set:** title on the grid, mid-race HUD,
  overtake on the main straight, results table over the sunset coast.

## How to play

```
node serve.ts            # serves game/ at http://localhost:8080
```

Open http://localhost:8080 in desktop Chrome. Press **Space** or click to race.
Drive with **Arrow keys / WASD**, **Down / S / Space** brakes — and reverses from
a standstill. **P** pauses, **M** mutes, **R** restarts. `?seed=N` fixes the race;
`?shot=start|play|end|overtake&seed=N` stages a screenshot scene.

## The race

| System | What it does |
|---|---|
| Hook Sweeper | The left side wiggles right-left through the Hook; brake early, the corner pays you back |
| BOOST pads | Two cyan strips on the straights: +90% thrust for 1 s, 2 s cooldown |
| Drafting | Sit in a rival's slipstream on a straight and your top speed rises |
| Rubber-band (R62) | Rivals gain up to +12% / lose up to -24% top speed by the gap in seconds, pace-match 0.90 when far ahead — the field stays close for the whole race |
| Countdown | 3-2-1-GO lights; the race starts when the lights do |
| Results | Place, total time and best lap for all four drivers; best race time is kept |

## Files

- `game/index.html` — the shell; `game/src/main.js` boots the loop
- `game/src/config.js` — every tuned number in one place
- `game/src/track.js` — the circuit: centripetal Catmull-Rom spline, local-curvature annotation, corridor walls
- `game/src/physics.js` — car physics + DRAG-M10 braking distance
- `game/src/ai.js` — the autopilot (lookahead + scan-ahead braking) and rubber-band
- `game/src/race.js` — laps, positions, collisions, boost pads, results
- `game/src/render.js` — canvas painting: road, illustrated cars, four-corner HUD, minimap
- `game/src/input.js` — keyboard + mouse
- `game/src/audio.js` — synthesised engine, beeps and fanfare (no audio files)
- `game/src/shots.js` — the `?shot=` scenes
- `game/assets/` — the four illustrated car sprites + the sunset title art
- `main.ts` — the hand-in program (Node 22, stdlib only)
- `tests/race-sim.mjs` — headless Node playability test (same modules, no browser)

## License

MIT — see `LICENSE`. Built for the make.fun bounty
[Make the best racing game](https://make.fun/bounty/best-racing-game-20261202-2000).
Original idea, art, sounds and names; no commercial game was copied.

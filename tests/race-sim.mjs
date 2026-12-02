// Headless playability test: races the real game modules in Node (no browser)
// and reports what the autopilot measures — lap time, wall hits, finish order,
// track geometry. Run: node tests/race-sim.mjs
import { createRandom } from '../game/src/random.js';
import { createTrack, vAllow } from '../game/src/track.js';
import { createRace, stepRace, PHASE_FINISHED } from '../game/src/race.js';
import { autopilotInput } from '../game/src/ai.js';
import { CAR, STEP } from '../game/src/config.js';

const seed = 20261202;
const track = createTrack();
console.log('track length', track.totalLength.toFixed(0), 'px; samples', track.count,
  '; spacing', track.spacing.toFixed(2), 'px; minR', track.minRadius.toFixed(1));
const clear = track.minSelfClearance();
console.log('min self-clearance', clear.min.toFixed(1), 'px at samples', clear.pair,
  '(needs > 120 + 2*12 = 144 to keep the chicane legs apart)');
console.log('vAllow at R=60:', vAllow(60).toFixed(1), 'R=125:', vAllow(125), 'R=200:', vAllow(200));

const race = createRace(track, createRandom(seed));
const player = race.cars.find((c) => c.driver.player);
let steps = 0;
const maxSteps = Math.round(240 / STEP);
const wallByCar = {};
while (race.phase !== PHASE_FINISHED && steps < maxSteps) {
  const events = stepRace(race, autopilotInput(track, player.state, CAR.maxSpeed));
  for (const e of events) {
    if (e.type === 'wall') wallByCar[e.car] = (wallByCar[e.car] || 0) + 1;
    if (e.type === 'lap' && e.car === 'COMET') console.log(`  lap ${e.lap} COMET ${e.time.toFixed(3)}s`);
    if (e.type === 'finish') console.log(`  finish ${e.car} ${e.time.toFixed(3)}s`);
  }
  steps += 1;
}
console.log('steps', steps, 'race time', race.time.toFixed(3), 's; phase', race.phase);
console.log('wall hits by car:', JSON.stringify(wallByCar), 'total', race.wallHitsTotal);
console.log('player laps', player.timer.lap, 'best lap',
  player.timer.bestLap === null ? '—' : player.timer.bestLap.toFixed(3), 's; position', player.position);
if (race.results) {
  for (const r of race.results) {
    console.log(`  P${r.place} ${r.name} time=${r.time === null ? 'DNF' : r.time.toFixed(3)} bestLap=${r.bestLap === null ? '—' : r.bestLap.toFixed(3)}`);
  }
}
const ok =
  race.phase === PHASE_FINISHED &&
  race.wallHitsTotal === 0 &&
  player.timer.bestLap !== null &&
  player.timer.bestLap < 20;
console.log(ok ? 'RACE-SIM PASS' : 'RACE-SIM FAIL');
process.exit(ok ? 0 : 1);

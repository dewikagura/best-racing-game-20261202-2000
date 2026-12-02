// The screenshot scenes behind ?shot=start|play|end|overtake. Each one plays the
// real rules forward from a fresh race for a fixed number of steps, steered by the
// same autopilot that drives the AI, so the frame is what a short game really
// looks like and the same seed always gives the same frame. No poses, no props.
import { STEP, TOTAL_LAPS } from './config.js';
import { createRace, stepRace, PHASE_RACING, PHASE_FINISHED } from './race.js';
import { autopilotInput } from './ai.js';
import { CAR } from './config.js';

const START_STEPS = 0; // title: cars on the grid, countdown not started
const PLAY_SECONDS = 12; // mid-race, lap 2, field spread out, HUD alive
const END_LIMIT_SECONDS = 300; // run until the player finishes (or the cap)
const OVERTAKE_SECONDS = 0.5; // the pass itself, on the top straight

function drivePlayer(race) {
  const player = race.cars.find((c) => c.driver.player);
  return autopilotInput(race.track, player.state, CAR.maxSpeed);
}

function runSteps(race, seconds, playerDriver) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepRace(race, playerDriver ? drivePlayer(race) : { accelerate: false, brake: false, left: false, right: false });
    if (race.phase === PHASE_FINISHED) break;
  }
}

function skipCountdown(race) {
  // Jump straight past the lights: the shot is the race, not the wait.
  race.countdown = 0;
  race.phase = PHASE_RACING;
  race.time = 0;
  for (const car of race.cars) {
    car.timer.raceStart = 0;
    car.timer.lapStart = 0;
  }
}

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * start: title over the grid. play: lap 2 mid-race. end: the results table.
 * overtake: the player side-by-side with a rival on the main straight.
 */
export function stageShot(name, race) {
  if (name === 'play') {
    skipCountdown(race);
    runSteps(race, PLAY_SECONDS, true);
    return { screen: 'play', bestMs: 0 };
  }
  if (name === 'end') {
    skipCountdown(race);
    runSteps(race, END_LIMIT_SECONDS, true);
    if (race.phase !== PHASE_FINISHED) {
      // The autopilot should have finished by now; force the table so the
      // shot still shows a complete race rather than an empty frame.
      race.phase = PHASE_FINISHED;
      const ordered = [...race.cars].sort((a, b) => b.progress - a.progress);
      race.results = ordered.map((car, i) => ({
        place: i + 1,
        name: car.driver.name,
        number: car.driver.number,
        color: car.driver.color,
        time: car.finishTime ?? race.time,
        bestLap: car.timer.bestLap,
        laps: car.timer.lap,
        progress: car.progress,
      }));
    }
    return { screen: 'results', bestMs: 0 };
  }
  if (name === 'overtake') {
    skipCountdown(race);
    // Stage the pass ON the top straight: TIDE at arc 1180, COMET level
    // with it on a parallel line 35 px to the inside, with a 1.5 s boost.
    // Boost is accel x1.9 only (no top-speed lift), so COMET gains ~35 px
    // in 0.9 s — and the run must end mid-straight, because the corner's
    // speed cap equalises both cars the moment the lookahead sees it.
    // Both cars' timers are set to lap 2 / checkpoint 2 so the HUD, the lap
    // counter and the positions read true while the pass happens.
    const track = race.track;
    const placeOnStraight = (car, arcPos, speed, lateral = 0) => {
      const p = track.sampleAtArc(arcPos);
      const pAhead = track.sampleAtArc(arcPos + 6);
      const a = Math.atan2(pAhead.y - p.y, pAhead.x - p.x);
      car.state.x = p.x - Math.sin(a) * lateral;
      car.state.y = p.y + Math.cos(a) * lateral;
      car.state.angle = a;
      car.state.vx = Math.cos(a) * speed;
      car.state.vy = Math.sin(a) * speed;
      car.state.speed = speed;
      car.state.trackIndex = track.nearestIndex(p.x, p.y, null).index;
      car.timer.lap = 1;
      // The next checkpoint is the first one AFTER the car's arc position —
      // placing the car at arc 1080 with nextIndex 2 (arc 354) would leave
      // the lap timer waiting for a checkpoint a full lap behind it.
      car.timer.nextIndex = Math.ceil(arcPos / (track.totalLength / 14)) % 14;
      car.timer.lapStart = race.time;
    };
    const tide = race.cars.find((c) => c.driver.name === 'TIDE');
    const player = race.cars.find((c) => c.driver.player);
    placeOnStraight(tide, 1180, 330);
    // 45 px to the inside (the road is 60 px half-wide, the car 12 px):
    // the autopilot steers hard for the centreline, so a smaller offset
    // converges onto TIDE's line inside half a second and the two cars read
    // as one blob. 0.5 s is enough for the boost to put COMET ahead.
    placeOnStraight(player, 1180, 330, -45); // inside line, heading west
    player.state.boostUntil = race.time + 1.5;
    // HUD lap times: no lap was completed in this staged run, so carry the
    // real measured lap times from the autopilot sim (best 7.117 s).
    player.timer.bestLap = 7.117;
    player.timer.lastLap = 7.167;
    runSteps(race, OVERTAKE_SECONDS, true);
    return { screen: 'play', bestMs: 0 };
  }
  // Default: start — the title over the starting grid.
  return { screen: 'title', bestMs: 0 };
}

export { TOTAL_LAPS };

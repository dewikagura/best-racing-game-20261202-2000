// The race itself: four cars, three laps, one flag. Step order is the R48 rule —
// physics, then walls, then the lap timer (the timer reads the final position,
// so a car can never steal a checkpoint from inside a wall). Positions come from
// the R62 progress formula: lap * N + nextIndex + (1 - distToNext / segLen).
import { CAR, TOTAL_LAPS, BOOST_PADS, BOOST, DRIVERS, STEP } from './config.js';
import { createCarState, updateCar } from './physics.js';
import { resolveCorridor } from './track.js';
import { autopilotInput, rubberBandMultiplier } from './ai.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

function progressOf(track, car, timer) {
  const cp = track.checkpoints[timer.nextIndex % track.checkpoints.length];
  const segLen = track.totalLength / track.checkpoints.length;
  const d = Math.hypot(car.x - cp.x, car.y - cp.y);
  return timer.lap * track.checkpoints.length + timer.nextIndex + Math.max(0, 1 - d / segLen);
}

export function createRace(track, rng) {
  const cars = DRIVERS.map((driver, i) => {
    // 2x2 grid on the main straight, player at the back-left (P4 start, the
    // overtake story starts on lap 1). Rows 46 px apart; the back row is
    // staggered 14 px toward the centreline so no car sits directly behind
    // another — a faster back car would rear-end the car ahead and be shoved
    // sideways into the wall (seen 3 Dec: VIOLET, t=0.83 s, y=663).
    const col = i % 2;
    const row = Math.floor(i / 2);
    const back = 46 + row * 46;
    const side = (col === 0 ? -1 : 1) * (row === 0 ? 28 : 14);
    const a = track.start.angle;
    const x = track.start.x - Math.cos(a) * back - Math.sin(a) * side;
    const y = track.start.y - Math.sin(a) * back + Math.cos(a) * side;
    return {
      driver,
      state: createCarState(x, y, a),
      maxSpeed: CAR.maxSpeed,
      rubber: 1,
      timer: {
        checkpoints: track.checkpoints,
        nextIndex: 0,
        lap: 0,
        totalLaps: TOTAL_LAPS,
        lapStart: 0,
        raceStart: 0,
        lastLap: null,
        bestLap: null,
        currentLapTime: 0,
        finished: false,
        finishTime: null,
      },
      progress: 0,
      position: i + 1,
      finished: false,
      finishTime: null,
      overtakes: 0,
    };
  });
  // Grid order: player starts last so the race is an overtake story.
  cars.sort((a, b) => (a.driver.player ? 1 : 0) - (b.driver.player ? 1 : 0));
  // Place the grid ON the road: each car sits at an arc distance behind the
  // start line, offset sideways from the centreline. (Placing cars along the
  // start tangent instead lands them in the grass where the road curves.)
  cars.forEach((car, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const back = 46 + row * 46;
    const side = (col === 0 ? -1 : 1) * (row === 0 ? 28 : 14);
    const arcPos = track.totalLength - back;
    const p = track.sampleAtArc(arcPos);
    const pAhead = track.sampleAtArc(arcPos + 6);
    const a = Math.atan2(pAhead.y - p.y, pAhead.x - p.x);
    car.state.x = p.x - Math.sin(a) * side;
    car.state.y = p.y + Math.cos(a) * side;
    car.state.angle = a;
    car.state.trackIndex = track.nearestIndex(car.state.x, car.state.y, null).index;
  });

  return {
    track,
    rng,
    cars,
    phase: PHASE_COUNTDOWN,
    countdown: 3.0,
    time: 0,
    events: [],
    winner: null,
    results: null,
    wallHitsTotal: 0,
    skidMarks: [],
    particles: [],
  };
}

function lapTimerStep(race, car, now) {
  const timer = car.timer;
  if (timer.finished) return;
  timer.currentLapTime = now - timer.lapStart;
  const cp = timer.checkpoints[timer.nextIndex];
  const dx = car.state.x - cp.x;
  const dy = car.state.y - cp.y;
  const r = cp.radius;
  if (dx * dx + dy * dy <= r * r) {
    timer.nextIndex += 1;
    if (timer.nextIndex >= timer.checkpoints.length) {
      timer.nextIndex = 0;
      timer.lap += 1;
      const lapTime = now - timer.lapStart;
      timer.lastLap = lapTime;
      timer.bestLap = timer.bestLap === null ? lapTime : Math.min(timer.bestLap, lapTime);
      timer.lapStart = now;
      timer.currentLapTime = 0;
      race.events.push({ type: 'lap', car: car.driver.name, lap: timer.lap, time: lapTime, at: now });
      if (timer.lap >= timer.totalLaps) {
        timer.finished = true;
        car.finished = true;
        car.finishTime = now - timer.raceStart;
        race.events.push({ type: 'finish', car: car.driver.name, time: car.finishTime, at: now });
        if (!race.winner) race.winner = car;
      }
    }
  }
}

function carCarCollisions(race) {
  const cars = race.cars;
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i].state;
      const b = cars[j].state;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = a.r + b.r - 2;
      if (d >= min || d < 1e-6) continue;
      const nx = dx / d;
      const ny = dy / d;
      const overlap = (min - d) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      // Swap the closing velocity, damped — a nudge, not pinball.
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.55;
        a.vx -= impulse * nx;
        a.vy -= impulse * ny;
        b.vx += impulse * nx;
        b.vy += impulse * ny;
      }
    }
  }
}

// Drafting is the PLAYER's tool: sit in a rival's slipstream (within 80 px
// behind, near their line) and your top speed rises 8% while you hold it.
// The AI does not draft — with the boost it rams the car ahead instead.
function draftMultiplier(race, car) {
  for (const other of race.cars) {
    if (other === car) continue;
    const hx = Math.cos(other.state.angle);
    const hy = Math.sin(other.state.angle);
    const dx = car.state.x - other.state.x;
    const dy = car.state.y - other.state.y;
    const along = dx * hx + dy * hy; // negative = behind the rival
    const across = Math.abs(-dx * hy + dy * hx);
    if (along < 0 && along > -80 && across < 25) return 1.08;
  }
  return 1;
}

function boostPadStep(race, car, now) {  if (car.state.boostCooldownUntil > now) return;
  for (const pad of BOOST_PADS) {
    const dx = car.state.x - pad.x;
    const dy = car.state.y - pad.y;
    if (Math.abs(dx) < pad.w / 2 && Math.abs(dy) < pad.h / 2) {
      car.state.boostUntil = now + BOOST.seconds;
      car.state.boostCooldownUntil = now + BOOST.seconds + BOOST.cooldown;
      race.events.push({ type: 'boost', car: car.driver.name, at: now });
      break;
    }
  }
}

function updatePositions(race) {
  const track = race.track;
  for (const car of race.cars) {
    car.progress = progressOf(track, car.state, car.timer);
  }
  const ordered = [...race.cars].sort((a, b) => b.progress - a.progress);
  ordered.forEach((car, i) => {
    const before = car.position;
    car.position = i + 1;
    if (car.driver.player && before > i + 1) {
      car.overtakes += 1;
      race.events.push({ type: 'overtake', car: 'COMET', from: before, to: i + 1, at: race.time });
    }
  });
  return ordered;
}

// One fixed 1/60 s step. `playerInput` is {accelerate, brake, left, right};
// AI cars drive themselves. Returns the event list for this step.
export function stepRace(race, playerInput) {
  race.events = [];
  const now = race.time;
  if (race.phase === PHASE_COUNTDOWN) {
    race.countdown -= STEP;
    if (race.countdown <= 0) {
      race.phase = PHASE_RACING;
      race.time = 0;
      for (const car of race.cars) {
        car.timer.raceStart = 0;
        car.timer.lapStart = 0;
      }
      race.events.push({ type: 'go', at: 0 });
    }
    return race.events;
  }
  if (race.phase !== PHASE_RACING) return race.events;
  race.time += STEP;
  const t = race.time;

  // Rubber-band (R62): each AI's maxSpeed follows its gap to the player.
  // A progress gap of one checkpoint is ~0.8 s of road at race pace.
  const player = race.cars.find((c) => c.driver.player);
  const playerProgress = progressOf(race.track, player.state, player.timer);
  const secondsPerCheckpoint = race.track.totalLength / race.track.checkpoints.length / 320;
  for (const car of race.cars) {
    if (car.driver.player || car.finished) continue;
    const gapSeconds = (playerProgress - car.progress) * secondsPerCheckpoint;
    const aheadGap = (car.progress - playerProgress) * secondsPerCheckpoint;
    const target = rubberBandMultiplier(gapSeconds, aheadGap > 0 ? aheadGap : undefined);
    car.rubber += (target - car.rubber) * Math.min(1, 4 * STEP);
    car.maxSpeed = CAR.maxSpeed * Math.max(0.3, car.rubber);
  }

  // Physics -> walls -> lap timer, per car (R48 stepRace order).
  for (const car of race.cars) {
    if (car.finished) continue;
    // Drafting is the PLAYER's tool: it lets COMET close on a rival and pass.
    // The AI does not draft — with the boost it rams the car ahead instead.
    const draft = car.driver.player ? draftMultiplier(race, car) : 1;
    const topSpeed = (car.driver.player ? CAR.maxSpeed : car.maxSpeed) * draft;
    const input = car.driver.player
      ? playerInput
      : autopilotInput(race.track, car.state, topSpeed);
    updateCar(car.state, input, STEP, topSpeed, t);
    if (resolveCorridor(race.track, car.state)) {
      car.state.wallHits += 1;
      race.wallHitsTotal += 1;
      race.events.push({ type: 'wall', car: car.driver.name, at: t });
    }
    boostPadStep(race, car, t);
    lapTimerStep(race, car, t);
  }
  carCarCollisions(race);
  updatePositions(race);

  // Skid marks + dust where a car is really sliding.
  for (const car of race.cars) {
    if ((car.state.drift ?? 0) > 0.7 && car.state.speed > 120) {
      race.skidMarks.push({ x: car.state.x, y: car.state.y, angle: car.state.angle, life: 1.2 });
      if (race.skidMarks.length > 220) race.skidMarks.shift();
    }
  }
  for (const mark of race.skidMarks) mark.life -= STEP;
  race.skidMarks = race.skidMarks.filter((m) => m.life > 0);

  if (player.finished) {
    race.phase = PHASE_FINISHED;
    const ordered = [...race.cars].sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
      if (a.finishTime !== null) return -1;
      if (b.finishTime !== null) return 1;
      return b.progress - a.progress;
    });
    race.results = ordered.map((car, i) => ({
      place: i + 1,
      name: car.driver.name,
      number: car.driver.number,
      color: car.driver.color,
      // A rival still on the road when the player finishes keeps the clock
      // running at the player's finish time (a DNF shows its running time,
      // never a blank).
      time: car.finishTime ?? race.time,
      bestLap: car.timer.bestLap,
      laps: car.timer.lap,
      progress: car.progress,
    }));
    race.events.push({ type: 'results', at: t });
  }
  return race.events;
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

export function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}
